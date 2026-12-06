import { extractionSchema } from "../validators/documentSchemas.js";
import { extractDocument } from "./geminiService.js";

const dateFieldNames = new Set(["dateOfBirth", "dateOfIssue", "dateOfExpiry"]);

export async function extractStructuredData(pages, extractFromGemini = extractDocument) {
  const extraction = extractionSchema.parse(await extractFromGemini(pages));
  for (const [fieldKey, field] of Object.entries(extraction.fields)) {
    if (dateFieldNames.has(fieldKey)) normalizeDateField(field);
    field.evidence = verifyEvidence(field, pages);
  }
  for (const vehicleClass of extraction.vehicleClasses) {
    vehicleClass.evidence = verifyClassEvidence(vehicleClass, pages);
    normalizeDateField(vehicleClass.issueDate);
    normalizeDateField(vehicleClass.expiryDate);
    vehicleClass.issueDate.evidence = verifyEvidence(vehicleClass.issueDate, pages);
    vehicleClass.expiryDate.evidence = verifyEvidence(vehicleClass.expiryDate, pages);
  }
  extraction.otherInformation.forEach((item) => {
    item.evidence = verifyValueEvidence(item.value, item.evidence, pages);
    if (!item.evidence) item.value = "";
  });
  return extraction;
}

function verifyExcerpt(evidence, pages) {
  if (!evidence) return null;
  const page = pages.find((candidate) => candidate.pageNumber === evidence.pageNumber);
  if (!page || !page.text.includes(evidence.excerpt)) return null;
  return evidence;
}

function verifyEvidence(field, pages) {
  const evidence = verifyExcerpt(field.evidence, pages);
  if (!evidence) {
    field.value = "";
    field.printedValue = "";
    field.evidence = null;
    return null;
  }
  const printedValue = field.printedValue.trim().toLocaleLowerCase();
  if (!printedValue || !evidence.excerpt.toLocaleLowerCase().includes(printedValue)) {
    field.value = "";
    field.printedValue = "";
    field.evidence = null;
    return null;
  }
  if (!field.value.trim() && !field.ambiguous) {
    field.printedValue = "";
    field.evidence = null;
    return null;
  }
  return evidence;
}

function verifyValueEvidence(value, evidence, pages) {
  const verified = verifyExcerpt(evidence, pages);
  if (!verified || !value.trim() || !verified.excerpt.toLocaleLowerCase().includes(value.trim().toLocaleLowerCase())) {
    return null;
  }
  return verified;
}

function verifyClassEvidence(vehicleClass, pages) {
  const evidence = verifyExcerpt(vehicleClass.evidence, pages);
  const excerpt = evidence?.excerpt.toLocaleLowerCase() ?? "";
  const supportsCode = vehicleClass.code.trim()
    && excerpt.includes(vehicleClass.code.trim().toLocaleLowerCase());
  const supportsDescription = vehicleClass.description.trim()
    && excerpt.includes(vehicleClass.description.trim().toLocaleLowerCase());
  if (!evidence || (!supportsCode && !supportsDescription)) {
    vehicleClass.code = "";
    vehicleClass.description = "";
    vehicleClass.qualifiers = "";
    return null;
  }
  return evidence;
}

function normalizeDateField(field) {
  if (!field.value.trim()) return;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(field.value);
  if (!match) {
    field.value = "";
    field.ambiguous = true;
    return;
  }
  const [, year, month, day] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (
    date.getUTCFullYear() !== Number(year)
    || date.getUTCMonth() !== Number(month) - 1
    || date.getUTCDate() !== Number(day)
  ) {
    field.value = "";
    field.ambiguous = true;
  }
}
