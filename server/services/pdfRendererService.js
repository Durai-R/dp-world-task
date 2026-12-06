import { createCanvas } from "@napi-rs/canvas";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { config } from "../config.js";

export async function renderPdfPages(buffer) {
  const task = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    isEvalSupported: false,
  });
  const pdf = await task.promise;
  if (pdf.numPages > config.maxPdfPages) {
    await pdf.destroy();
    const error = new Error(`PDFs may contain at most ${config.maxPdfPages} pages.`);
    error.status = 413;
    error.code = "PDF_TOO_MANY_PAGES";
    throw error;
  }

  const pages = [];
  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1.8 });
      if (viewport.width > 6000 || viewport.height > 6000 || viewport.width * viewport.height > 20_000_000) {
        throw new Error("A PDF page is too large to process safely.");
      }
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      const context = canvas.getContext("2d");
      await page.render({ canvasContext: context, viewport }).promise;
      pages.push({ pageNumber, buffer: canvas.toBuffer("image/png") });
      page.cleanup();
    }
  } finally {
    await pdf.destroy();
  }
  return pages;
}
