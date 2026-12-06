import test from "node:test";
import assert from "node:assert/strict";
import { validateUpload } from "./documentProcessingService.js";
import { answerQuestion, retrieveChunks } from "./documentQueryService.js";
import { renderPdfPages } from "./pdfRendererService.js";
import { extractStructuredData } from "./structuredExtractionService.js";
import { reviewRequestSchema } from "../validators/documentSchemas.js";
import { sanitizeProviderError } from "./geminiService.js";
import { downloadReview, saveReview } from "../controllers/documentsController.js";
import { Document } from "../models/Document.js";
import { generateReviewedDetailsPdf } from "./reviewPdfService.js";
import { generateReviewedDetailsXlsx } from "./reviewExcelService.js";
import ExcelJS from "exceljs";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { loadOwnedDocument } from "../middleware/documentOwnership.js";

function minimalPdf() {
  const stream = "BT /F1 14 Tf 50 700 Td (Test page) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  let contents = "%PDF-1.4\n";
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(contents));
    contents += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(contents);
  contents += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) {
    contents += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  contents += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(contents);
}

test("upload validation accepts detected PDFs and rejects empty or unsupported bytes", async () => {
  const validPdf = await validateUpload(minimalPdf());
  assert.equal(validPdf.mimeType, "application/pdf");
  assert.equal(validPdf.extension, "pdf");
  const jpeg = await validateUpload(Buffer.from([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0]));
  assert.equal(jpeg.mimeType, "image/jpeg");
  const png = Buffer.alloc(33);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(png);
  png.writeUInt32BE(13, 8);
  png.write("IHDR", 12);
  png.writeUInt32BE(1, 16);
  png.writeUInt32BE(1, 20);
  png[24] = 8;
  png[25] = 2;
  const validPng = await validateUpload(png);
  assert.equal(validPng.mimeType, "image/png");
  const webp = Buffer.alloc(32);
  webp.write("RIFF", 0);
  webp.writeUInt32LE(24, 4);
  webp.write("WEBP", 8);
  webp.write("VP8 ", 12);
  webp.writeUInt32LE(12, 16);
  const validWebp = await validateUpload(webp);
  assert.equal(validWebp.mimeType, "image/webp");
  await assert.rejects(() => validateUpload(Buffer.alloc(0)), /empty/);
  await assert.rejects(() => validateUpload(Buffer.from("not a document")), /Unsupported or invalid file/);
});

test("PDF renderer converts a valid page to an image and rejects malformed PDFs", async () => {
  const pages = await renderPdfPages(minimalPdf());
  assert.equal(pages.length, 1);
  assert.deepEqual([...pages[0].buffer.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  await assert.rejects(() => renderPdfPages(Buffer.from("%PDF-corrupt")));
});

test("retrieval keeps nearby licence table headings and rows together", () => {
  const page = {
    pageNumber: 1,
    text: "Authorisation to Drive\nValid for Class of Vehicle | DOI | Valid Till\nLMV | 16-06-2019 | 15-06-2034\nMCWG | 16-06-2019 | 15-06-2034",
  };
  const chunks = retrieveChunks([page], "What is the class expiry date?");
  assert.equal(chunks.length, 1);
  assert.match(chunks[0].text, /Valid for Class of Vehicle/);
  assert.match(chunks[0].text, /MCWG \| 16-06-2019/);
});

test("Q&A returns only answers with verbatim supporting citations", async () => {
  const pages = [{ pageNumber: 2, text: "Driving Licence No.: DL-0042\nValid Till: 09-04-2038" }];
  const supported = await answerQuestion("What is the licence number?", pages, async () => ({
    answer: "DL-0042",
    citations: [{ pageNumber: 2, excerpt: "Driving Licence No.: DL-0042" }],
    notFound: false,
  }));
  assert.deepEqual(supported, {
    answer: "DL-0042",
    citations: [{ pageNumber: 2, excerpt: "Driving Licence No.: DL-0042" }],
    notFound: false,
  });

  const unsupported = await answerQuestion("What is the licence number?", pages, async () => ({
    answer: "DL-9999",
    citations: [{ pageNumber: 2, excerpt: "Driving Licence No.: DL-0042" }],
    notFound: false,
  }));
  assert.equal(unsupported.notFound, true);
  assert.equal(unsupported.answer, "I couldn't find that information in the uploaded document.");

  const missing = await answerQuestion("What is the person's eye colour?", pages, async () => {
    return { answer: "", citations: [], notFound: true };
  });
  assert.equal(missing.notFound, true);
  assert.equal(missing.answer, "I couldn't find that information in the uploaded document.");
});

test("expiry questions understand the Valid Till label when Gemini misses it", async () => {
  const pages = [{
    pageNumber: 1,
    text: "Name: A Driver\nValid Till: 09-04-2038",
  }];
  const result = await answerQuestion("What is the licence expiry date?", pages, async () => ({
    answer: "",
    citations: [],
    notFound: true,
  }));
  assert.equal(result.notFound, false);
  assert.equal(result.answer, "09-04-2038");
  assert.deepEqual(result.citations, [{
    pageNumber: 1,
    excerpt: "Valid Till: 09-04-2038",
  }]);
});

test("expiry questions preserve class-specific dates from a labelled table", async () => {
  const pages = [{
    pageNumber: 1,
    text: "Valid for Class of Vehicle | DOI | Valid Till\nLMV | 16-06-2019 | 15-06-2034\nMCWG | 16-06-2019 | 15-06-2034",
  }];
  const result = await answerQuestion("What are the licence expiry dates?", pages, async () => ({
    answer: "",
    citations: [],
    notFound: true,
  }));
  assert.equal(result.answer, "LMV: 15-06-2034; MCWG: 15-06-2034");
  assert.deepEqual(result.citations.map(({ excerpt }) => excerpt), [
    "LMV | 16-06-2019 | 15-06-2034",
    "MCWG | 16-06-2019 | 15-06-2034",
  ]);
});

test("short documents retain all pages in the retrieval context", () => {
  const chunks = retrieveChunks([
    { pageNumber: 1, text: "Name: A Person" },
    { pageNumber: 2, text: "Licence expires 2030-01-01" },
  ], "expiry date");
  assert.deepEqual(chunks.map(({ pageNumber }) => pageNumber), [1, 2]);
});

test("retrieval advances past an oversized single line", () => {
  const chunks = retrieveChunks([{ pageNumber: 1, text: `${"unrelated ".repeat(220)}\nLicence No.: 1234` }], "licence number");
  assert.ok(chunks.length > 0);
  assert.ok(chunks[0].text.length <= 12_000);
});

test("structured extraction drops unsupported evidence and flags ambiguous dates", async () => {
  const blankField = () => ({ value: "", printedValue: "", evidence: null, ambiguous: false });
  const fields = Object.fromEntries([
    "fullName", "licenseNumber", "dateOfBirth", "dateOfIssue", "dateOfExpiry",
    "fullAddress", "issuingAuthority", "bloodGroup", "restrictions", "relatedPersonName",
    "endorsements", "additionalValidityDates",
  ].map((key) => [key, blankField()]));
  fields.fullName = {
    value: "Fictional Person",
    printedValue: "Fictional Person",
    evidence: { pageNumber: 1, excerpt: "Name: Fictional Person" },
    ambiguous: false,
  };
  fields.dateOfExpiry = {
    value: "15/06/2034",
    printedValue: "15/06/2034",
    evidence: { pageNumber: 1, excerpt: "Valid Till: 15/06/2034" },
    ambiguous: false,
  };
  fields.licenseNumber = {
    value: "9999",
    printedValue: "9999",
    evidence: { pageNumber: 3, excerpt: "Licence No.: 9999" },
    ambiguous: false,
  };
  const extraction = await extractStructuredData(
    [{ pageNumber: 1, text: "Name: Fictional Person\nValid Till: 15/06/2034\nLicence No.: 9999" }],
    async () => ({ fields, vehicleClasses: [], otherInformation: [] }),
  );
  assert.equal(extraction.fields.fullName.value, "Fictional Person");
  assert.equal(extraction.fields.dateOfExpiry.value, "");
  assert.equal(extraction.fields.dateOfExpiry.ambiguous, true);
  assert.equal(extraction.fields.dateOfExpiry.evidence.excerpt, "Valid Till: 15/06/2034");
  assert.equal(extraction.fields.licenseNumber.value, "");
  assert.equal(extraction.fields.licenseNumber.evidence, null);
});

test("review validation accepts cleared dates and rejects malformed or impossible dates", () => {
  const base = { fields: { dateOfExpiry: "" }, vehicleClasses: [] };
  assert.equal(reviewRequestSchema.safeParse(base).success, true);
  assert.equal(reviewRequestSchema.safeParse({
    fields: { dateOfExpiry: "2034-02-29" },
    vehicleClasses: [],
  }).success, false);
  assert.equal(reviewRequestSchema.safeParse({
    fields: { dateOfExpiry: "2034-06-15" },
    vehicleClasses: [{ code: "A", description: "", qualifiers: "", issueDate: "", expiryDate: "15/06/2034" }],
  }).success, false);
});

test("review save accepts numbered other-information fields", async () => {
  const fields = {
    dateOfBirth: "1990-08-12",
    dateOfIssue: "2019-06-16",
    dateOfExpiry: "2034-06-15",
    "otherInformation.0": "Form 7",
    "otherInformation.1": "Rule 16 (2)",
  };
  const vehicleClasses = [{
    code: "LMV",
    description: "",
    qualifiers: "",
    issueDate: "2019-06-16",
    expiryDate: "2034-06-15",
  }];
  const document = new Document({
    ownerSession: "test-session",
    storageName: "test-file",
    originalName: "test.pdf",
    mimeType: "application/pdf",
    size: 1,
  });
  let saved = false;
  document.save = async () => {
    await document.validate();
    saved = true;
    return document;
  };
  let responseBody;

  await saveReview(
    { body: { fields, vehicleClasses }, document },
    { json: (body) => { responseBody = body; } },
  );

  assert.equal(saved, true);
  assert.deepEqual(responseBody.review.fields, fields);
  assert.deepEqual(responseBody.review.vehicleClasses, vehicleClasses);
});

test("review download requires a saved review and returns an attachment", async () => {
  let statusCode;
  let errorBody;
  const missingReviewResponse = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(body) {
      errorBody = body;
    },
  };
  await downloadReview({ query: {}, document: { review: { savedAt: null } } }, missingReviewResponse);
  assert.equal(statusCode, 409);
  assert.match(errorBody.error.message, /save your review/i);

  const headers = {};
  let pdfBuffer;
  const savedReviewResponse = {
    set(values) {
      Object.assign(headers, values);
      return this;
    },
    send(buffer) {
      pdfBuffer = buffer;
    },
  };
  await downloadReview({
    query: {},
    document: {
      review: {
        savedAt: new Date(),
        fields: { fullName: "Reviewed Name" },
        vehicleClasses: [],
      },
    },
  }, savedReviewResponse);
  assert.equal(headers["Content-Type"], "application/pdf");
  assert.equal(headers["Content-Disposition"], 'attachment; filename="reviewed-licence-details.pdf"');
  assert.equal(headers["Cache-Control"], "no-store");
  assert.equal(headers["Access-Control-Expose-Headers"], "Content-Disposition");
  assert.equal(pdfBuffer.subarray(0, 5).toString(), "%PDF-");

  const excelHeaders = {};
  let excelBuffer;
  await downloadReview({
    query: { format: "xlsx" },
    document: {
      review: {
        savedAt: new Date(),
        fields: { fullName: "Reviewed Name" },
        vehicleClasses: [],
      },
    },
  }, {
    set(values) {
      Object.assign(excelHeaders, values);
      return this;
    },
    send(buffer) {
      excelBuffer = buffer;
    },
  });
  assert.equal(excelHeaders["Content-Type"], "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  assert.equal(excelHeaders["Content-Disposition"], 'attachment; filename="reviewed-licence-details.xlsx"');
  assert.ok(excelBuffer.subarray(0, 2).equals(Buffer.from("PK")));

  let unsupportedStatus;
  let unsupportedBody;
  await downloadReview({ query: { format: "csv" }, document: { review: { savedAt: new Date() } } }, {
    status(code) {
      unsupportedStatus = code;
      return this;
    },
    json(body) {
      unsupportedBody = body;
    },
  });
  assert.equal(unsupportedStatus, 400);
  assert.equal(unsupportedBody.error.code, "UNSUPPORTED_FORMAT");
});

test("review download ownership returns 404 for another guest session", async () => {
  const originalFindOne = Document.findOne;
  const documentId = "507f1f77bcf86cd799439011";
  Document.findOne = async (filter) => {
    assert.deepEqual(filter, { _id: documentId, ownerSession: "different-session" });
    return null;
  };
  let statusCode;
  let errorBody;
  try {
    await loadOwnedDocument(
      { params: { id: documentId }, guestSessionId: "different-session" },
      {
        status(code) {
          statusCode = code;
          return this;
        },
        json(body) {
          errorBody = body;
        },
      },
      () => assert.fail("next should not be called for a document outside the session"),
    );
  } finally {
    Document.findOne = originalFindOne;
  }
  assert.equal(statusCode, 404);
  assert.equal(errorBody.error.code, "NOT_FOUND");
});

test("reviewed-details PDF and Excel preserve the same saved corrections", async () => {
  const longAddress = ["42 Sample Road", ...Array.from(
    { length: 60 },
    (_, index) => `Address line ${index + 1}`,
  )].join("\n");
  const review = {
    fields: {
      fullName: "Corrected Name",
      licenseNumber: "0000123456789",
      dateOfBirth: "1990-08-12",
      dateOfIssue: "2019-06-16",
      dateOfExpiry: "",
      fullAddress: longAddress,
      issuingAuthority: "RTO, Pune",
      bloodGroup: "O+",
      "otherInformation.0": "Form 7",
      "otherInformation.1": "",
    },
    vehicleClasses: [
      { code: "0007", description: "Light motor vehicle", qualifiers: "Transport", issueDate: "2019-06-16", expiryDate: "2034-06-15" },
      { code: "LMV", description: "", qualifiers: "", issueDate: "2019-06-16", expiryDate: "2034-06-15" },
      { code: "MCWG", description: "Motorcycle", qualifiers: "", issueDate: "", expiryDate: "2034-06-15" },
    ],
    pages: [{ text: "OCR source must not appear" }],
    chatHistory: ["Chat history must not appear"],
  };
  const pdfBuffer = await generateReviewedDetailsPdf(review);
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(pdfBuffer) }).promise;
  const pageTexts = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    pageTexts.push(content.items.map((item) => item.str).join("\n"));
  }
  await pdf.destroy();
  const text = pageTexts.join("\n");

  assert.ok(pageTexts.length > 1);
  for (const value of [
    "Reviewed Licence Details",
    "Corrected Name",
    "0000123456789",
    "42 Sample Road",
    "Address line 60",
    "0007",
    "LMV",
    "MCWG",
    "Transport",
    "2019-06-16",
    "2034-06-15",
    "O+",
    "Additional information 1",
    "Form 7",
    "—",
  ]) {
    assert.ok(text.includes(value), `Expected PDF to contain ${value}`);
  }
  assert.doesNotMatch(text, /OCR source must not appear|Chat history must not appear/);

  const xlsxBuffer = await generateReviewedDetailsXlsx(review);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(xlsxBuffer);
  assert.deepEqual(workbook.worksheets.map((sheet) => sheet.name), ["Licence Details", "Vehicle Classes"]);
  const detailsSheet = workbook.getWorksheet("Licence Details");
  assert.deepEqual(detailsSheet.getRow(1).values.slice(1), ["Field", "Value"]);
  const detailsByField = new Map(
    detailsSheet.getRows(2, detailsSheet.rowCount - 1).map((row) => [row.getCell(1).value, row.getCell(2).value]),
  );
  assert.equal(detailsByField.get("Full name"), "Corrected Name");
  assert.equal(detailsByField.get("Licence number"), "0000123456789");
  assert.equal(detailsByField.get("Address"), longAddress);
  assert.equal(detailsByField.get("Expiry date"), "—");
  assert.equal(detailsByField.get("Additional information 1"), "Form 7");
  assert.equal(detailsSheet.getCell(3, 2).numFmt, "@");

  const classesSheet = workbook.getWorksheet("Vehicle Classes");
  assert.equal(classesSheet.rowCount, 4);
  assert.deepEqual(classesSheet.getRow(1).values.slice(1), [
    "Class Code", "Description", "Qualifiers", "Issue Date", "Expiry Date",
  ]);
  assert.equal(classesSheet.getCell(2, 1).value, "0007");
  assert.equal(typeof classesSheet.getCell(2, 1).value, "string");
  assert.equal(classesSheet.getCell(2, 1).numFmt, "@");
  assert.equal(classesSheet.getCell(2, 3).value, "Transport");
  assert.equal(classesSheet.getCell(4, 1).value, "MCWG");
});

test("Gemini credential errors are actionable without exposing provider details", () => {
  const error = sanitizeProviderError({
    status: 400,
    message: '{"reason":"API_KEY_INVALID","key":"sensitive-value"}',
  });
  assert.equal(error.code, "AI_INVALID_API_KEY");
  assert.equal(error.status, 503);
  assert.match(error.message, /Replace GEMINI_API_KEY/);
  assert.doesNotMatch(error.message, /sensitive-value|API_KEY_INVALID/);

  const unavailableModel = sanitizeProviderError({ status: 404, message: "provider detail" });
  assert.equal(unavailableModel.code, "AI_MODEL_UNAVAILABLE");
  assert.match(unavailableModel.message, /GEMINI_MODEL/);
});
