import test from "node:test";
import assert from "node:assert/strict";

import {
  buildCsv,
  escapeCsvCell,
  parseCsv,
} from "../lib/server/catalog/import/csv.js";

test("parseCsv reads BOM, quoted commas, CRLF, and embedded newlines", () => {
  const input =
    "\uFEFFname,address,note\r\n" +
    'Warung A,"Jl. A, No. 1","line one\nline two"\r\n';

  const result = parseCsv(input);

  assert.deepEqual(result.headers, ["name", "address", "note"]);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].rowNumber, 2);
  assert.deepEqual(result.rows[0].cells, [
    "Warung A",
    "Jl. A, No. 1",
    "line one\nline two",
  ]);
});

test("parseCsv detects semicolon and tab delimiters", () => {
  const semicolon = parseCsv("name;address\nWarung A;Jl. A\n");
  assert.deepEqual(semicolon.headers, ["name", "address"]);
  assert.deepEqual(semicolon.rows[0].cells, ["Warung A", "Jl. A"]);

  const tab = parseCsv("name\taddress\nWarung A\tJl. A\n");
  assert.deepEqual(tab.headers, ["name", "address"]);
  assert.deepEqual(tab.rows[0].cells, ["Warung A", "Jl. A"]);
});

test("parseCsv skips fully empty rows and keeps physical row numbers", () => {
  const input = "name,address\n\nWarung A,Jl. A\n\nWarung B,Jl. B\n";
  const result = parseCsv(input);

  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[0].rowNumber, 3);
  assert.equal(result.rows[1].rowNumber, 5);
});

test("parseCsv removes the spreadsheet formula guard apostrophe", () => {
  const result = parseCsv("a,b\n'=1+1,'+2\n");

  assert.deepEqual(result.rows[0].cells, ["=1+1", "+2"]);
});

test("parseCsv handles quoted double quotes", () => {
  const result = parseCsv('a,b\n"quote ""inside""","plain"\n');

  assert.deepEqual(result.rows[0].cells, ['quote "inside"', "plain"]);
});

test("parseCsv returns empty headers and rows for empty input", () => {
  assert.deepEqual(parseCsv(""), { headers: [], rows: [] });
  assert.deepEqual(parseCsv("   \r\n"), { headers: [], rows: [] });
});

test("escapeCsvCell quotes separators and guards formulas", () => {
  assert.equal(escapeCsvCell("plain"), "plain");
  assert.equal(escapeCsvCell("a,b"), '"a,b"');
  assert.equal(escapeCsvCell('a"b'), '"a""b"');
  assert.equal(escapeCsvCell("=1+1"), "'=1+1");
  assert.equal(escapeCsvCell("=1+1", { guardFormula: false }), "=1+1");
});

test("buildCsv escapes cells and round-trips through parseCsv", () => {
  const matrix = [
    ["name", "address", "note"],
    ["Warung A", "Jl. A, No. 1", 'quote "inside"'],
    ["Warung B", "Jl. B", "line one\nline two"],
  ];

  const built = buildCsv(matrix);
  assert.equal(built.includes("\r\n"), true);
  assert.equal(built.includes('"Jl. A, No. 1"'), true);

  const parsed = parseCsv(built);
  assert.deepEqual(parsed.headers, matrix[0]);
  assert.deepEqual(parsed.rows[0].cells, matrix[1]);
  assert.deepEqual(parsed.rows[1].cells, matrix[2]);
});
