import PDFDocument from "pdfkit";
import { displayReviewedValue, getReviewedDetailRows } from "./reviewDetails.js";

function ensureSpace(pdf, height) {
  if (pdf.y + height > pdf.page.height - pdf.page.margins.bottom) pdf.addPage();
}

function addSectionHeading(pdf, title) {
  ensureSpace(pdf, 34);
  pdf.moveDown(0.5);
  pdf.font("Helvetica-Bold").fontSize(12).fillColor("#17634d").text(title);
  pdf.moveDown(0.25);
}

function addField(pdf, label, value) {
  ensureSpace(pdf, 46);
  const width = pdf.page.width - pdf.page.margins.left - pdf.page.margins.right;
  pdf.font("Helvetica-Bold").fontSize(9).fillColor("#56645c").text(label, { width });
  pdf.font("Helvetica").fontSize(10).fillColor("#1d2923")
    .text(displayReviewedValue(value), { width, lineGap: 2 });
  pdf.moveDown(0.55);
}

export function generateReviewedDetailsPdf(review) {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({ size: "A4", margin: 52 });
    const chunks = [];
    pdf.on("data", (chunk) => chunks.push(chunk));
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
    pdf.on("error", reject);

    const { primary, additional } = getReviewedDetailRows(review.fields);
    pdf.font("Helvetica-Bold").fontSize(20).fillColor("#143d30")
      .text("Reviewed Licence Details");

    addSectionHeading(pdf, "Licence details");
    primary.forEach(({ label, value }) => addField(pdf, label, value));

    addSectionHeading(pdf, "Vehicle classes");
    const vehicleClasses = review.vehicleClasses ?? [];
    if (vehicleClasses.length === 0) {
      addField(pdf, "Vehicle classes", "—");
    } else {
      vehicleClasses.forEach((vehicle, index) => {
        addSectionHeading(pdf, `Class ${index + 1}`);
        addField(pdf, "Class code", vehicle.code);
        addField(pdf, "Description", vehicle.description);
        addField(pdf, "Qualifiers", vehicle.qualifiers);
        addField(pdf, "Issue date", vehicle.issueDate);
        addField(pdf, "Expiry date", vehicle.expiryDate);
      });
    }

    if (additional.length > 0) {
      addSectionHeading(pdf, "Additional reviewed details");
      additional.forEach(({ label, value }) => addField(pdf, label, value));
    }

    pdf.end();
  });
}
