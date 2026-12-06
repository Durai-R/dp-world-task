import { Router } from "express";
import multer from "multer";
import { rateLimit } from "express-rate-limit";
import {
  chatWithDocument,
  deleteDocument,
  downloadReview,
  getDocument,
  getDocumentFile,
  retryDocument,
  saveReview,
  uploadDocument,
  uploadLimitBytes,
} from "../controllers/documentsController.js";
import { loadOwnedDocument } from "../middleware/documentOwnership.js";

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: uploadLimitBytes(), files: 1, fields: 0 },
});
const chatLimiter = rateLimit({
  windowMs: 60_000,
  limit: 12,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});
const uploadLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 8,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});

router.post("/", uploadLimiter, upload.single("file"), uploadDocument);
router.get("/:id", loadOwnedDocument, getDocument);
router.get("/:id/file", loadOwnedDocument, getDocumentFile);
router.get("/:id/review/download", loadOwnedDocument, downloadReview);
router.post("/:id/retry", loadOwnedDocument, retryDocument);
router.patch("/:id/review", loadOwnedDocument, saveReview);
router.post("/:id/chat", chatLimiter, loadOwnedDocument, chatWithDocument);
router.delete("/:id", loadOwnedDocument, deleteDocument);

export default router;
