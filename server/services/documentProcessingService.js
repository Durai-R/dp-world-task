import { fileTypeFromBuffer } from "file-type";
import { Document } from "../models/Document.js";
import { config } from "../config.js";
import { readStoredFile } from "./fileStorageService.js";
import { renderPdfPages } from "./pdfRendererService.js";
import { transcribePage } from "./geminiService.js";
import { extractStructuredData } from "./structuredExtractionService.js";

const activeJobs = new Set();
const acceptedImageTypes = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

export async function validateUpload(buffer) {
  if (!buffer?.length) {
    const error = new Error("The uploaded file is empty.");
    error.status = 400;
    throw error;
  }
  const detected = await fileTypeFromBuffer(buffer);
  if (!detected || (!acceptedImageTypes.has(detected.mime) && detected.mime !== "application/pdf")) {
    const error = new Error("Unsupported or invalid file. Upload a JPEG, PNG, WebP, or PDF.");
    error.status = 415;
    throw error;
  }
  return {
    mimeType: detected.mime,
    extension: detected.mime === "application/pdf" ? "pdf" : acceptedImageTypes.get(detected.mime),
  };
}

export function startProcessing(documentId) {
  const key = String(documentId);
  if (activeJobs.has(key)) return;
  activeJobs.add(key);
  void processDocument(key)
    .catch(async (error) => {
      const safeMessage = error.code?.startsWith("AI_")
        ? error.message
        : error.code === "INVALID_PDF" || error.code === "PDF_TOO_MANY_PAGES"
          ? error.message
        : "Document processing failed. Retry the upload or try a clearer scan.";
      try {
        await Document.findByIdAndUpdate(key, { status: "failed", processingError: safeMessage });
      } catch (persistenceError) {
        console.error("Could not persist document processing failure.", persistenceError);
      }
    })
    .finally(() => activeJobs.delete(key));
}

async function processDocument(documentId) {
  const document = await Document.findById(documentId);
  if (!document || document.status !== "processing") return;
  const buffer = await readStoredFile(document.storageName);
  let pageImages;
  if (document.mimeType === "application/pdf") {
    try {
      pageImages = await renderPdfPages(buffer);
    } catch (error) {
      if (error.status) throw error;
      const invalidPdf = new Error("This PDF is corrupt or could not be rendered. Upload a valid PDF.");
      invalidPdf.status = 400;
      invalidPdf.code = "INVALID_PDF";
      throw invalidPdf;
    }
  } else {
    pageImages = [{ pageNumber: 1, buffer, mimeType: document.mimeType }];
  }
  const pages = [];
  for (const page of pageImages) {
    const text = await transcribePage(page.buffer, page.mimeType ?? "image/png", page.pageNumber);
    if (!text.trim()) throw new Error(`No readable text was transcribed from page ${page.pageNumber}.`);
    pages.push({ pageNumber: page.pageNumber, text });
  }
  const extraction = await extractStructuredData(pages);
  document.pages = pages;
  document.extraction = extraction;
  document.status = "ready";
  document.processingError = "";
  await document.save();
}

export async function recoverInterruptedJobs() {
  const interrupted = await Document.find({ status: "processing" }).select("_id");
  interrupted.forEach(({ _id }) => startProcessing(_id));
}
