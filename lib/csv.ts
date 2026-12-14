// A cell starting with one of these is evaluated as a formula by Excel, Sheets
// and LibreOffice (e.g. =HYPERLINK(...) to exfiltrate data, or DDE payloads).
const FORMULA_TRIGGER = /^[=+\-@\t\r]/;

export function csvCell(value: unknown) {
  if (value === null || value === undefined) return "";
  let text = value instanceof Date ? value.toISOString() : String(value);
  // Neutralise user-entered text that would run as a formula. Plain numbers
  // (including negatives such as "-120.50") are left untouched.
  if (typeof value === "string" && FORMULA_TRIGGER.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(headers: string[], rows: unknown[][]) {
  return [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
}

export function csvResponse(filename: string, csv: string) {
  return new Response(`﻿${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
