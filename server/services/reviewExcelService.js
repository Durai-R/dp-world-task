import ExcelJS from "exceljs";
import { displayReviewedValue, getReviewedDetailRows } from "./reviewDetails.js";

function styleHeader(row) {
  row.font = { bold: true, color: { argb: "FF143D30" } };
  row.alignment = { vertical: "middle" };
}

export async function generateReviewedDetailsXlsx(review) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Document Intelligence";

  const detailsSheet = workbook.addWorksheet("Licence Details");
  detailsSheet.columns = [
    { header: "Field", key: "field", width: 32 },
    { header: "Value", key: "value", width: 64 },
  ];
  detailsSheet.getRow(1).eachCell(styleHeader);
  detailsSheet.views = [{ state: "frozen", ySplit: 1 }];
  const { primary, additional } = getReviewedDetailRows(review.fields);
  for (const { label, value } of [...primary, ...additional]) {
    const row = detailsSheet.addRow({
      field: label,
      value: displayReviewedValue(value),
    });
    row.getCell(2).numFmt = "@";
    row.getCell(2).alignment = { vertical: "top", wrapText: true };
  }
  detailsSheet.getColumn(2).alignment = { vertical: "top", wrapText: true };
  detailsSheet.autoFilter = "A1:B1";

  const classesSheet = workbook.addWorksheet("Vehicle Classes");
  classesSheet.columns = [
    { header: "Class Code", key: "code", width: 18, style: { numFmt: "@" } },
    { header: "Description", key: "description", width: 32 },
    { header: "Qualifiers", key: "qualifiers", width: 32 },
    { header: "Issue Date", key: "issueDate", width: 18, style: { numFmt: "@" } },
    { header: "Expiry Date", key: "expiryDate", width: 18, style: { numFmt: "@" } },
  ];
  classesSheet.getRow(1).eachCell(styleHeader);
  classesSheet.views = [{ state: "frozen", ySplit: 1 }];
  for (const vehicle of review.vehicleClasses ?? []) {
    const row = classesSheet.addRow({
      code: displayReviewedValue(vehicle.code),
      description: displayReviewedValue(vehicle.description),
      qualifiers: displayReviewedValue(vehicle.qualifiers),
      issueDate: displayReviewedValue(vehicle.issueDate),
      expiryDate: displayReviewedValue(vehicle.expiryDate),
    });
    row.eachCell((cell) => {
      cell.alignment = { vertical: "top", wrapText: true };
    });
    row.getCell(1).numFmt = "@";
  }
  classesSheet.autoFilter = "A1:E1";

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
