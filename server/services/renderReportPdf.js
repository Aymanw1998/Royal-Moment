const { fork } = require("node:child_process");
const path = require("node:path");
// input: { html } - a whole HTML document, built by the caller. Resolves with
// the PDF (A4) as a Buffer. The rendering runs in a worker process of its own
// (no credentials, no database): one worker, kept up between documents so its
// Chrome is not started again for each one, and stopped after idleMs without
// a document. A document that takes longer than timeoutMs fails, and its
// worker is replaced; a worker that dies fails only what it was rendering.
const WORKER = path.join(__dirname, "reportPdfWorker.js");

function createPdfRenderer({ workerPath = WORKER, idleMs = 10 * 60 * 1000, timeoutMs = 100000 } = {}) {
  let child = null, idle = null, nextId = 1;
  const pending = new Map(); // id -> { worker, resolve, reject, timer, signal, abort }

  const settle = (id, error, buffer) => {
    const job = pending.get(id);
    if (!job) return;
    pending.delete(id);
    clearTimeout(job.timer);
    job.signal?.removeEventListener("abort", job.abort);
    if (error) job.reject(error); else job.resolve(buffer);
    if (!pending.size && child) { hold(child, false); clearTimeout(idle); idle = setTimeout(stop, idleMs); idle.unref?.(); }
  };
  // While a document is pending the worker holds this process open; idle, it does not.
  const hold = (worker, on) => { try { if (on) { worker.ref?.(); worker.channel?.ref?.(); } else { worker.unref?.(); worker.channel?.unref?.(); } } catch { /* gone */ } };
  const failAll = (error, worker) => { for (const [id, job] of [...pending]) if (!worker || job.worker === worker) settle(id, error); };

  function stop() {
    clearTimeout(idle);
    const old = child;
    child = null;
    if (old) { try { old.disconnect(); } catch { /* gone */ } old.kill("SIGTERM"); }
  }

  function start() {
    const identity = process.platform !== "win32" && /^\d+$/.test(process.env.PDF_RENDER_UID || "") ? { uid: Number(process.env.PDF_RENDER_UID), ...(/^\d+$/.test(process.env.PDF_RENDER_GID || "") ? { gid: Number(process.env.PDF_RENDER_GID) } : {}) } : {};
    // Credentials are deliberately not inherited by the renderer process.
    const env = Object.fromEntries(["PATH", "SystemRoot", "WINDIR", "TEMP", "TMP", "LANG", "PDF_CHROME_EXECUTABLE"].filter((key) => process.env[key]).map((key) => [key, process.env[key]]));
    const worker = fork(workerPath, [], { ...identity, env, execArgv: [], stdio: ["ignore", "ignore", "ignore", "ipc"] });
    worker.on("message", (message) => {
      if (!message || !pending.has(message.id)) return;
      if (message.ok) settle(message.id, null, Buffer.from(message.pdf || "", "base64"));
      else settle(message.id, Object.assign(new Error("PDF_FAILED"), { code: message.code }));
    });
    const gone = (error) => { if (child === worker) child = null; failAll(error || new Error("PDF_EXIT"), worker); };
    worker.once("error", gone);
    worker.once("exit", () => gone());
    worker.unref?.();
    worker.channel?.unref?.();
    return worker;
  }

  function render(input, signal) {
    return new Promise((resolve, reject) => {
      const html = input?.html;
      if (typeof html !== "string" || !html) return reject(Object.assign(new Error("PDF_BAD_INPUT"), { code: "PDF_BAD_INPUT" }));
      if (signal?.aborted) return reject(new Error("cancelled"));
      clearTimeout(idle);
      if (!child) child = start();
      const id = nextId++;
      const worker = child;
      // Too long: this worker is stuck; what it was rendering fails with it.
      const timer = setTimeout(() => { settle(id, new Error("PDF_TIMEOUT")); if (child === worker) stop(); }, timeoutMs);
      timer.unref?.();
      const abort = () => settle(id, new Error("cancelled"));
      signal?.addEventListener("abort", abort, { once: true });
      pending.set(id, { worker, resolve, reject, timer, signal, abort });
      hold(worker, true);
      try { worker.send({ id, html }); } catch (error) { settle(id, error); }
    });
  }
  render.stop = () => { failAll(new Error("PDF_EXIT")); stop(); };
  return render;
}

let shared;
function renderReportPdf(input, signal) {
  shared = shared || createPdfRenderer();
  return shared(input, signal);
}
module.exports = { renderReportPdf, createPdfRenderer };
