// Shows a PDF in a new tab. Call it straight from the click: the tab is opened
// at once, while the click still counts, and gets the PDF when it is ready. A
// browser that opens no tab gets the file as a download.
// load: () => Promise<Blob>. A failure closes the tab and rejects.
export async function openPdf(load, filename) {
  const tab = window.open("", "_blank");
  try {
    const blob = await load();
    if (!tab) return saveFile(blob, filename);
    tab.location = URL.createObjectURL(blob) + "#view=FitH"; // fitted to the width, not the viewer's own guess
  } catch (err) {
    tab?.close();
    throw err;
  }
}

export function saveFile(blob, filename) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
}
