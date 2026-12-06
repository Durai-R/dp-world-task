import { Document } from "../models/Document.js";
import { objectIdSchema } from "../validators/documentSchemas.js";

export async function loadOwnedDocument(request, response, next) {
  const parsedId = objectIdSchema.safeParse(request.params.id);
  if (!parsedId.success) {
    return response.status(400).json({ error: { code: "INVALID_ID", message: "Invalid document ID." } });
  }
  const document = await Document.findOne({
    _id: parsedId.data,
    ownerSession: request.guestSessionId,
  });
  if (!document) {
    return response.status(404).json({ error: { code: "NOT_FOUND", message: "Document not found." } });
  }
  request.document = document;
  next();
}
