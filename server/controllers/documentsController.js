import path from "node:path";
import { Document } from "../models/Document.js";
import { config } from "../config.js";
import { storeUpload, readStoredFile, deleteStoredFile } from "../services/fileStorageService.js";
import { startProcessing, validateUpload } from "../services/documentProcessingService.js";
import { answerQuestion } from "../services/documentQueryService.js";
import { generateReviewedDetailsXlsx } from "../services/reviewExcelService.js";
import { generateReviewedDetailsPdf } from "../services/reviewPdfService.js";
import { chatRequestSchema, reviewRequestSchema } from "../validators/documentSchemas.js";

function serializeDocument(document) {
  return {
    id: String(document._id),
    originalName: document.originalName,
    mimeType: document.mimeType,
    size: document.size,
    status: document.status,
    processingError: document.processingError,
    pages: document.pages,
    extraction: document.extraction,
    review: {
      fields: document.review.fields instanceof Map
        ? Object.fromEntries(document.review.fields)
        : document.review.fields ?? {},
      vehicleClasses: document.review.vehicleClasses,
      savedAt: document.review.savedAt,
    },
    createdAt: document.createdAt,
  };
}

export async function uploadDocument(request, response) {
  if (!request.file) {
    return response.status(400).json({ error: { code: "FILE_REQUIRED", message: "Choose a file to upload." } });
  }
  const detected = await validateUpload(request.file.buffer);
  const { storageName } = await storeUpload(request.file.buffer, detected.extension);
  try {
    const document = await Document.create({
      ownerSession: request.guestSessionId,
      storageName,
      originalName: path.basename(request.file.originalname || `upload.${detected.extension}`).slice(0, 180),
      mimeType: detected.mimeType,
      size: request.file.size,
      status: "processing",
    });
    startProcessing(document._id);
    return response.status(202).json({ id: String(document._id), status: document.status });
  } catch (error) {
    await deleteStoredFile(storageName);
    throw error;
  }
}

export function getDocument(request, response) {
  response.json(serializeDocument(request.document));
}

export async function getDocumentFile(request, response) {
  const buffer = await readStoredFile(request.document.storageName);
  response.set({
    "Content-Type": request.document.mimeType,
    "Content-Length": buffer.length,
    "Content-Disposition": `inline; filename="${encodeURIComponent(request.document.originalName)}"`,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, no-store",
  });
  response.send(buffer);
}

export async function retryDocument(request, response) {
  const document = request.document;
  if (document.status === "processing") {
    return response.status(409).json({ error: { code: "ALREADY_PROCESSING", message: "This document is already processing." } });
  }
  document.status = "processing";
  document.processingError = "";
  document.pages = [];
  document.extraction = { fields: {}, vehicleClasses: [], otherInformation: [] };
  await document.save();
  startProcessing(document._id);
  response.status(202).json({ id: String(document._id), status: document.status });
}

export async function saveReview(request, response) {
  const parsed = reviewRequestSchema.safeParse(request.body);
  if (!parsed.success) {
    return response.status(400).json({
      error: { code: "INVALID_REVIEW", message: "Review data is invalid.", details: parsed.error.issues },
    });
  }
  request.document.review.fields = parsed.data.fields;
  request.document.review.vehicleClasses = parsed.data.vehicleClasses;
  request.document.review.savedAt = new Date();
  await request.document.save();
  response.json({ review: serializeDocument(request.document).review });
}

export async function downloadReview(request, response) {
  const format = request.query.format ?? "pdf";
  if (typeof format !== "string" || !["pdf", "xlsx"].includes(format)) {
    return response.status(400).json({
      error: { code: "UNSUPPORTED_FORMAT", message: "Format must be pdf or xlsx." },
    });
  }
  const review = request.document.review;
  if (!review.savedAt) {
    return response.status(409).json({
      error: { code: "REVIEW_NOT_SAVED", message: "Save your review before downloading the PDF." },
    });
  }
  const isExcel = format === "xlsx";
  const file = isExcel
    ? await generateReviewedDetailsXlsx(review)
    : await generateReviewedDetailsPdf(review);
  response.set({
    "Content-Type": isExcel
      ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      : "application/pdf",
    "Content-Disposition": `attachment; filename="reviewed-licence-details.${format}"`,
    "Cache-Control": "no-store",
    "Access-Control-Expose-Headers": "Content-Disposition",
  });
  response.send(file);
}

export async function chatWithDocument(request, response) {
  const parsed = chatRequestSchema.safeParse(request.body);
  if (!parsed.success) {
    return response.status(400).json({ error: { code: "INVALID_QUESTION", message: "Enter a question of 1–1000 characters." } });
  }
  if (request.document.status !== "ready") {
    return response.status(409).json({ error: { code: "DOCUMENT_NOT_READY", message: "Wait until document processing is complete." } });
  }
  response.json(await answerQuestion(parsed.data.question, request.document.pages));
}

export async function deleteDocument(request, response) {
  await deleteStoredFile(request.document.storageName);
  await request.document.deleteOne();
  response.status(204).end();
}

export function uploadLimitBytes() {
  return config.maxUploadBytes;
}
