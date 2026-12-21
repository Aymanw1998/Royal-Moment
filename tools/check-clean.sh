#!/usr/bin/env bash
# Stage 0 exit check (docs/superpowers/specs/2026-12-21-royal-moment-design.md, "שלב 0"):
# no trace of the old system is left in server/ or apps/system/.
# Prints every line it catches, then CLEAN (exit 0) or NOT CLEAN: <n> lines (exit 1).
# Run from anywhere:  bash tools/check-clean.sh
set -uo pipefail
cd "$(dirname "$0")/.."

# Lines whose only catch is one of these legitimate words are not reported.
# Add a word here only with a comment saying why; never shorten the patterns below.
ALLOWED=(
  "createTransport"   # nodemailer's API (matches "sport")
  "transport"         # nodemailer's mail transport (matches "sport")
)

WORDS='tamheed|تمهيد|student|lesson|attendance|vehicle|sport|nasheed|guide|passkey|webauthn|anthropic|drive|requireIt|/api/it\b'
# The spec's \bit[A-Z_] means identifiers such as itHost or IT_HOST. Under -i it
# would also catch every "item", "its" and "itself", so it is checked with case.
CASE_WORDS='isIT|\bit[A-Z_]|\bIT(_|\b)'
PATHS=(-- server apps/system ':!**/package-lock.json')

# A line is allowed when, after removing every allowed word, the pattern no longer matches.
# One perl pass (a grep per line is far too slow on Windows).
allowed_re=$(IFS='|'; echo "${ALLOWED[*]}")
words_hits=$(git grep -nIiE "$WORDS|$CASE_WORDS" "${PATHS[@]}" | ALLOWED_RE="$allowed_re" WORDS_RE="$WORDS" CASE_RE="$CASE_WORDS" perl -CSD -ne '
  my ($file, $no, $text) = /^([^:]*):(\d+):(.*)$/s or next;
  (my $rest = $text) =~ s/$ENV{ALLOWED_RE}//gi;
  print if $rest =~ /$ENV{WORDS_RE}/i or $rest =~ /$ENV{CASE_RE}/;
')
arabic_hits=$(git grep -nIP "[\x{0600}-\x{06FF}]" "${PATHS[@]}")

hits=0
for block in "$words_hits" "$arabic_hits"; do
  [ -z "$block" ] && continue
  printf '%s\n' "$block"
  hits=$((hits + $(printf '%s\n' "$block" | wc -l)))
done

if [ "$hits" -eq 0 ]; then
  echo "CLEAN"
  exit 0
fi
echo "NOT CLEAN: $hits lines"
exit 1
