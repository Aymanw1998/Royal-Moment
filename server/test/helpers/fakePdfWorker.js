// Stands in for services/reportPdfWorker.js: answers each { id, html } with
// a "PDF" that is "<pid>:<html>". html "slow" waits 1 s, "die" exits mid-job.
process.on("message", (message) => {
  if (message.html === "die") process.exit(1);
  const answer = () => process.send({ id: message.id, ok: true, pdf: Buffer.from(`${process.pid}:${message.html}`).toString("base64") });
  if (message.html === "slow") setTimeout(answer, 1000); else answer();
});
process.on("disconnect", () => process.exit(0));
