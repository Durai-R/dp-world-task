import mongoose from "mongoose";

const evidenceSchema = new mongoose.Schema(
  {
    pageNumber: { type: Number, min: 1, required: true },
    excerpt: { type: String, required: true },
  },
  { _id: false },
);

const extractedFieldSchema = new mongoose.Schema(
  {
    value: { type: String, default: "" },
    printedValue: { type: String, default: "" },
    evidence: { type: evidenceSchema, default: null },
    ambiguous: { type: Boolean, default: false },
  },
  { _id: false },
);

const vehicleClassSchema = new mongoose.Schema(
  {
    code: { type: String, default: "" },
    description: { type: String, default: "" },
    qualifiers: { type: String, default: "" },
    issueDate: { type: extractedFieldSchema, default: () => ({}) },
    expiryDate: { type: extractedFieldSchema, default: () => ({}) },
    evidence: { type: evidenceSchema, default: null },
  },
  { _id: false },
);

const pageSchema = new mongoose.Schema(
  {
    pageNumber: { type: Number, required: true },
    text: { type: String, required: true },
  },
  { _id: false },
);

const documentSchema = new mongoose.Schema(
  {
    ownerSession: { type: String, required: true, index: true },
    storageName: { type: String, required: true, unique: true },
    originalName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    status: { type: String, enum: ["processing", "ready", "failed"], default: "processing" },
    processingError: { type: String, default: "" },
    pages: { type: [pageSchema], default: [] },
    extraction: {
      fields: { type: Map, of: extractedFieldSchema, default: () => new Map() },
      vehicleClasses: { type: [vehicleClassSchema], default: [] },
      otherInformation: {
        type: [
          new mongoose.Schema(
            { label: String, value: String, evidence: evidenceSchema },
            { _id: false },
          ),
        ],
        default: [],
      },
    },
    review: {
      fields: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
      vehicleClasses: { type: [mongoose.Schema.Types.Mixed], default: [] },
      savedAt: { type: Date, default: null },
    },
  },
  { timestamps: true, minimize: false },
);

export const Document = mongoose.models.Document ?? mongoose.model("Document", documentSchema);
