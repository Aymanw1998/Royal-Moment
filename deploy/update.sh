#!/usr/bin/env bash
# Pull the latest code, install, build the system site and restart the server.
# Run on the server from the project folder:  bash deploy/update.sh
#
# Any failure stops the whole update at once and says where: which part,
# which step, and what state the site is left in.
set -Eeuo pipefail

cd "$(dirname "$0")/.."

# The pm2 process of this system, and the port the server listens on unless
# server/config/.env says otherwise.
APP_NAME="${APP_NAME:-royal-moment}"
DEFAULT_PORT=5001

CURRENT_PART="Code"
CURRENT_STEP="Starting"
SITE_STATE="The site was not changed: the previous version keeps working."
FAILURE_HINT="The output of the failed command is above this message."

# step <part> <what>
step() {
  CURRENT_PART="$1"
  CURRENT_STEP="$2"
  echo "==> [$1] $2"
}

on_failure() {
  local code="$1" line="$2" command="$3"
  trap - ERR
  set +e
  {
    echo
    echo "=================================================="
    echo "!! UPDATE STOPPED: something failed"
    echo "   Server: $(hostname 2>/dev/null || echo unknown)"
    echo "   Part: $CURRENT_PART"
    echo "   Step: $CURRENT_STEP"
    echo "   Command: $command"
    echo "   Exit code: $code (line $line of deploy/update.sh)"
    echo "   State: $SITE_STATE"
    echo "   $FAILURE_HINT"
    echo "=================================================="
  } >&2
  exit "$code"
}
trap 'on_failure "$?" "$LINENO" "$BASH_COMMAND"' ERR

# Pull only when the project has a remote to pull from.
if [ -z "${UPDATE_RESTARTED:-}" ]; then
  if [ -n "$(git remote)" ]; then
    step "Code" "git pull"
    git pull --ff-only
    # bash keeps running the copy of this script it started with: run the
    # version just pulled, so new steps take effect on this same update.
    UPDATE_RESTARTED=1 exec bash deploy/update.sh "$@"
  fi
  echo "==> [Code] No git remote: using the code already in this folder"
fi

step "Server" "Installing packages"
npm ci --omit=dev --prefix server

# Built aside, so a failed build leaves the site as it was; no source maps.
step "System" "Installing packages"
npm ci --prefix apps/system
step "System" "Building"
rm -rf apps/system/build.new
CI=false GENERATE_SOURCEMAP=false BUILD_PATH=build.new npm run build --prefix apps/system
test -f apps/system/build.new/index.html

SITE_STATE="The swap stopped midway. Check the apps/system/build folder."
step "System" "Moving the new build into place"
rm -rf apps/system/build.old
if [ -d apps/system/build ]; then mv apps/system/build apps/system/build.old; fi
mv apps/system/build.new apps/system/build
rm -rf apps/system/build.old

# The site's packages are needed only to build it; the next update installs
# them again. The server's own packages (server/node_modules) stay.
SITE_STATE="The new version of the site is in place; the server was not restarted yet."
step "System" "Removing the build-only packages"
rm -rf apps/system/node_modules
npm cache clean --force >/dev/null 2>&1 || echo "==> Note: npm cache was not cleaned"

SITE_STATE="The new version of the site is already in place, but the server may be down or running the previous code."
FAILURE_HINT="For details: pm2 logs $APP_NAME"
step "Server" "Restarting"
if pm2 describe "$APP_NAME" >/dev/null 2>&1; then
  pm2 reload "$APP_NAME" --update-env
else
  NODE_ENV=production pm2 start server.js --name "$APP_NAME" --cwd server --time --max-memory-restart 700M
fi
pm2 save

# Settings from the server's own file; a missing one is simply empty.
setting() {
  (grep -E "^$1=" server/config/.env 2>/dev/null || true) | tail -n 1 | cut -d= -f2- | tr -d '\r"'
}
PORT="$(setting PORT)"
PORT="${PORT:-$DEFAULT_PORT}"

# A freshly restarted server needs a moment: asked a few times before giving up.
server_answers() {
  local tries=15
  while [ "$tries" -gt 0 ]; do
    if curl -fsS -o /dev/null "http://127.0.0.1:$PORT/api/health"; then return 0; fi
    tries=$((tries - 1))
    sleep 2
  done
  return 1
}

step "Server" "Checking the process is running"
sleep 3
pm2 describe "$APP_NAME" | grep online >/dev/null

step "Server" "Checking the server answers on port $PORT (/api/health)"
server_answers

SITE_STATE="The server is up on the new version, but the site is not answering properly."
step "System" "Checking the site answers"
SYSTEM_HOST="$(setting SYSTEM_HOST)"
if [ -z "$SYSTEM_HOST" ]; then
  curl -fsS -o /dev/null -H "Accept: text/html" "http://127.0.0.1:$PORT/"
else
  curl -fsS -o /dev/null -H "Accept: text/html" -H "Host: $SYSTEM_HOST" "http://127.0.0.1:$PORT/"
fi

echo "==> Done. Logs: pm2 logs $APP_NAME"
