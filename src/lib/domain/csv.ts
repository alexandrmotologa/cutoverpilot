export const MAX_CSV_BYTES = 5 * 1024 * 1024;
export const MAX_CSV_ROWS = 2500;

export type CsvDelimiter = "," | ";" | "\t";

export interface ParsedCsvResult {
  delimiter: CsvDelimiter;
  headers: string[];
  rows: Array<Record<string, string>>;
  byteSize: number;
  warnings: string[];
}

export function detectDelimiter(sampleText: string): CsvDelimiter {
  const firstLines = sampleText
    .replace(/^\uFEFF/, "")
    .split(/\r\n|\n|\r/)
    .slice(0, 5)
    .filter((l) => l.trim().length > 0);

  if (firstLines.length === 0) return ",";

  const candidates: CsvDelimiter[] = [",", ";", "\t"];
  let bestDelimiter: CsvDelimiter = ",";
  let bestScore = -1;

  for (const delim of candidates) {
    const counts = firstLines.map((line) => {
      let inQuotes = false;
      let count = 0;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') {
            i++;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (ch === delim && !inQuotes) {
          count++;
        }
      }
      return count;
    });

    const headerCount = counts[0] ?? 0;
    if (headerCount === 0) continue;

    const consistentRows = counts.filter((c) => c === headerCount).length;
    const score = consistentRows * 100 + headerCount;
    if (score > bestScore) {
      bestScore = score;
      bestDelimiter = delim;
    }
  }

  return bestDelimiter;
}

export function parseCsvMatrix(text: string, delimiter: CsvDelimiter): string[][] {
  const clean = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      continue;
    }

    if (ch === delimiter) {
      row.push(cell);
      cell = "";
      continue;
    }

    if (ch === "\r") {
      if (clean[i + 1] === "\n") {
        i++;
      }
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      continue;
    }

    if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      continue;
    }

    cell += ch;
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

function deduplicateHeaders(rawHeaders: string[]): {
  headers: string[];
  hadDuplicates: boolean;
} {
  const seen = new Map<string, number>();
  let hadDuplicates = false;
  const headers = rawHeaders.map((raw, idx) => {
    const base = raw.trim() || `column_${idx + 1}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    if (count === 0) return base;
    hadDuplicates = true;
    return `${base} (${count + 1})`;
  });
  return { headers, hadDuplicates };
}

export function parseCsvText(rawText: string): ParsedCsvResult {
  const byteSize = new TextEncoder().encode(rawText).byteLength;
  if (byteSize > MAX_CSV_BYTES) {
    throw new Error(
      `CSV payload exceeds the 5 MB limit (${(byteSize / (1024 * 1024)).toFixed(2)} MB).`
    );
  }

  const trimmed = rawText.replace(/^\uFEFF/, "").trim();
  if (!trimmed) {
    throw new Error("CSV file is empty.");
  }

  const delimiter = detectDelimiter(trimmed);
  const matrix = parseCsvMatrix(trimmed, delimiter);
  if (matrix.length === 0) {
    throw new Error("CSV file contains no readable header row.");
  }
  if (matrix.length === 1) {
    throw new Error("CSV file contains headers but zero data rows.");
  }

  const dataRowCount = matrix.length - 1;
  if (dataRowCount > MAX_CSV_ROWS) {
    throw new Error(
      `CSV payload contains ${dataRowCount} rows, exceeding the 2,500-row per-entity limit.`
    );
  }

  const warnings: string[] = [];
  const { headers, hadDuplicates } = deduplicateHeaders(matrix[0]);
  if (hadDuplicates) {
    warnings.push("Duplicate column headers were renamed automatically.");
  }

  let raggedCount = 0;
  const rows: Array<Record<string, string>> = [];

  for (let r = 1; r < matrix.length; r++) {
    const cells = matrix[r];
    if (cells.length !== headers.length) {
      raggedCount++;
    }
    const record: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      record[headers[c]] = (cells[c] ?? "").trim();
    }
    rows.push(record);
  }

  if (raggedCount > 0) {
    warnings.push(
      `${raggedCount} row(s) had column count mismatches and were aligned to the header schema.`
    );
  }

  return {
    delimiter,
    headers,
    rows,
    byteSize,
    warnings,
  };
}

const E164_REGEX = /^\+[1-9]\d{7,14}$/;
const PURE_SIGNED_NUMBER_REGEX = /^-\d+(\.\d+)?$/;

export function neutralizeCsvCell(
  value: string,
  strictFormulaNeutralization = true
): string {
  if (!value) return "";
  const first = value[0];
  if (first === "=" || first === "@" || first === "\t" || first === "\r") {
    return `'${value}`;
  }
  if (first === "+" || first === "-") {
    if (!strictFormulaNeutralization) {
      if (E164_REGEX.test(value) || PURE_SIGNED_NUMBER_REGEX.test(value)) {
        return value;
      }
    }
    return `'${value}`;
  }
  return value;
}

export function escapeCsvCell(value: string): string {
  if (
    value.includes('"') ||
    value.includes(",") ||
    value.includes("\n") ||
    value.includes("\r") ||
    value.includes(";")
  ) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function serializeCsv(
  headers: string[],
  rows: Array<Record<string, string>>,
  options?: { strictFormulaNeutralization?: boolean }
): string {
  const strict = options?.strictFormulaNeutralization ?? true;
  const headerLine = headers
    .map((h) => escapeCsvCell(neutralizeCsvCell(h, strict)))
    .join(",");
  const dataLines = rows.map((row) =>
    headers
      .map((h) => escapeCsvCell(neutralizeCsvCell(row[h] ?? "", strict)))
      .join(",")
  );
  return [headerLine, ...dataLines].join("\n");
}
