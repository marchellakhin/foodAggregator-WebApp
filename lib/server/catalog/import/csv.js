function detectDelimiter(text) {
  const firstLineEnd = text.indexOf("\n");
  const firstLine = firstLineEnd === -1 ? text : text.slice(0, firstLineEnd);
  const candidates = [",", ";", "\t"];
  let best = ",";
  let bestCount = -1;

  for (const candidate of candidates) {
    let count = 0;
    let inQuotes = false;

    for (let index = 0; index < firstLine.length; index += 1) {
      const char = firstLine[index];

      if (char === '"') {
        if (inQuotes && firstLine[index + 1] === '"') {
          index += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (!inQuotes && char === candidate) {
        count += 1;
      }
    }

    if (count > bestCount) {
      best = candidate;
      bestCount = count;
    }
  }

  return best;
}

function stripFormulaGuard(value) {
  if (
    typeof value === "string" &&
    value.length > 1 &&
    value[0] === "'" &&
    ["=", "+", "-", "@"].includes(value[1])
  ) {
    return value.slice(1);
  }

  return value;
}

/**
 * Parser CSV RFC 4180 sederhana dengan dukungan kutip, baris baru di dalam
 * kutip, BOM, CRLF, serta deteksi delimiter `,`, `;`, atau tab.
 *
 * @returns {{ headers: string[], rows: Array<{ rowNumber: number, cells: string[] }> }}
 */
export function parseCsv(input) {
  let text = String(input ?? "");

  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }

  if (text.trim().length === 0) {
    return { headers: [], rows: [] };
  }

  const delimiter = detectDelimiter(text);
  const matrix = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  const pushField = () => {
    row.push(stripFormulaGuard(field));
    field = "";
  };

  const pushRow = () => {
    pushField();
    matrix.push(row);
    row = [];
  };

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];

    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }

      continue;
    }

    if (char === '"') {
      inQuotes = true;
      continue;
    }

    if (char === delimiter) {
      pushField();
      continue;
    }

    if (char === "\n") {
      pushRow();
      continue;
    }

    if (char === "\r") {
      if (text[index + 1] === "\n") {
        index += 1;
      }

      pushRow();
      continue;
    }

    field += char;
  }

  if (field.length > 0 || row.length > 0) {
    pushRow();
  }

  if (matrix.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = matrix[0].map((header) => String(header ?? "").trim());
  const rows = [];

  for (let index = 1; index < matrix.length; index += 1) {
    const cells = matrix[index];
    const isEmptyRow = cells.every((cell) => String(cell ?? "").trim() === "");

    if (isEmptyRow) {
      continue;
    }

    rows.push({
      rowNumber: index + 1,
      cells: cells.map((cell) => String(cell ?? "")),
    });
  }

  return { headers, rows };
}

export function escapeCsvCell(value, { guardFormula = true } = {}) {
  let text = value === null || value === undefined ? "" : String(value);

  if (
    guardFormula &&
    text.length > 0 &&
    ["=", "+", "-", "@"].includes(text[0])
  ) {
    text = `'${text}`;
  }

  if (/[",\r\n;]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }

  return text;
}

export function buildCsv(matrix, { guardFormula = true } = {}) {
  return matrix
    .map((row) =>
      row
        .map((cell) => escapeCsvCell(cell, { guardFormula }))
        .join(",")
    )
    .join("\r\n");
}
