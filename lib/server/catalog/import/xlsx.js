import { CatalogServiceError } from "../errors.js";

export const XLSX_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function loadExcelJs() {
  const excelModule = await import("exceljs");
  return excelModule.default ?? excelModule;
}

function cellToText(value) {
  if (value === null || value === undefined) {
    return "";
  }

  if (typeof value === "string") {
    return value;
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Array.isArray(value.richText)) {
    return value.richText.map((part) => part.text ?? "").join("");
  }

  if (value.text !== undefined) {
    return String(value.text ?? "");
  }

  if (value.result !== undefined) {
    return String(value.result ?? "");
  }

  if (value.hyperlink !== undefined) {
    return String(value.hyperlink ?? "");
  }

  return String(value);
}

export async function parseXlsx(buffer, { maxRows = 5000 } = {}) {
  const ExcelJS = await loadExcelJs();
  const workbook = new ExcelJS.Workbook();

  try {
    await workbook.xlsx.load(buffer);
  } catch (error) {
    throw new CatalogServiceError("File XLSX tidak dapat dibaca", {
      code: "INVALID_IMPORT_FILE",
      status: 400,
      cause: error,
    });
  }

  const worksheet = workbook.worksheets[0];

  if (!worksheet) {
    return { headers: [], rows: [] };
  }

  const headerRow = worksheet.getRow(1);
  const columnCount = Math.max(headerRow.cellCount, worksheet.columnCount ?? 0);
  const headers = [];

  for (let column = 1; column <= columnCount; column += 1) {
    headers.push(cellToText(headerRow.getCell(column).value).trim());
  }

  const rows = [];
  const rowCount = Math.min(worksheet.rowCount ?? 0, maxRows + 1);

  for (let rowIndex = 2; rowIndex <= rowCount; rowIndex += 1) {
    const row = worksheet.getRow(rowIndex);
    const cells = [];

    for (let column = 1; column <= headers.length; column += 1) {
      cells.push(cellToText(row.getCell(column).value));
    }

    if (cells.every((cell) => String(cell ?? "").trim() === "")) {
      continue;
    }

    rows.push({ rowNumber: rowIndex, cells });
  }

  return { headers, rows };
}

export async function buildXlsx(headers, matrixRows, sheetName = "Template") {
  const ExcelJS = await loadExcelJs();
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet(sheetName);

  worksheet.addRow(headers);

  for (const row of matrixRows) {
    worksheet.addRow(
      row.map((cell) => {
        if (cell === null || cell === undefined) {
          return "";
        }

        if (typeof cell === "number" || typeof cell === "boolean") {
          return cell;
        }

        return String(cell);
      })
    );
  }

  worksheet.getRow(1).font = { bold: true };
  worksheet.views = [{ state: "frozen", ySplit: 1 }];

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
