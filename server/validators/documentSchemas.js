import { z } from "zod";

export const evidenceSchema = z.object({
  pageNumber: z.number().int().positive(),
  excerpt: z.string().min(1).max(1200),
});

export const extractedFieldSchema = z.object({
  value: z.string().max(500),
  printedValue: z.string().max(500),
  evidence: evidenceSchema.nullable(),
  ambiguous: z.boolean(),
});

const dateFieldSchema = extractedFieldSchema;

export const extractionSchema = z.object({
  fields: z.object({
    fullName: extractedFieldSchema,
    licenseNumber: extractedFieldSchema,
    dateOfBirth: dateFieldSchema,
    dateOfIssue: dateFieldSchema,
    dateOfExpiry: dateFieldSchema,
    fullAddress: extractedFieldSchema,
    issuingAuthority: extractedFieldSchema,
    bloodGroup: extractedFieldSchema,
    restrictions: extractedFieldSchema,
    relatedPersonName: extractedFieldSchema,
    endorsements: extractedFieldSchema,
    additionalValidityDates: extractedFieldSchema,
  }),
  vehicleClasses: z.array(
    z.object({
      code: z.string().max(100),
      description: z.string().max(300),
      qualifiers: z.string().max(300),
      issueDate: dateFieldSchema,
      expiryDate: dateFieldSchema,
      evidence: evidenceSchema.nullable(),
    }),
  ).max(100),
  otherInformation: z.array(
    z.object({
      label: z.string().max(120),
      value: z.string().max(500),
      evidence: evidenceSchema.nullable(),
    }),
  ).max(100),
});

export const reviewRequestSchema = z.object({
  fields: z.record(z.string(), z.string().max(2000)),
  vehicleClasses: z.array(
    z.object({
      code: z.string().max(100),
      description: z.string().max(300),
      qualifiers: z.string().max(300),
      issueDate: z.string().max(100),
      expiryDate: z.string().max(100),
    }),
  ).max(100),
}).strict().superRefine((review, context) => {
  const dateKeys = ["dateOfBirth", "dateOfIssue", "dateOfExpiry"];
  const entries = [
    ...dateKeys.map((key) => ({ path: ["fields", key], value: review.fields[key] })),
    ...review.vehicleClasses.flatMap((vehicle, index) => [
      { path: ["vehicleClasses", index, "issueDate"], value: vehicle.issueDate },
      { path: ["vehicleClasses", index, "expiryDate"], value: vehicle.expiryDate },
    ]),
  ];
  entries.forEach(({ path, value }) => {
    if (value && !isIsoDate(value)) {
      context.addIssue({ code: "custom", path, message: "Enter a valid date in YYYY-MM-DD format or leave it blank." });
    }
  });
});

export const chatRequestSchema = z.object({
  question: z.string().trim().min(1).max(1000),
}).strict();

export const chatResponseSchema = z.object({
  answer: z.string().max(1200),
  citations: z.array(
    z.object({
      pageNumber: z.number().int().positive(),
      excerpt: z.string().min(1).max(1200),
    }),
  ).max(5),
  notFound: z.boolean(),
});

export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid document ID");

function isIsoDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [, year, month, day] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return date.getUTCFullYear() === Number(year)
    && date.getUTCMonth() === Number(month) - 1
    && date.getUTCDate() === Number(day);
}
