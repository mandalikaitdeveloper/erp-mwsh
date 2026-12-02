import { parse } from "csv-parse/sync";
import { DecodeCsv, DetectCsvDelimiter } from "../../../../../lib/csv.js";
import { BadRequestError, PayloadTooLargeError } from "../../../../../lib/errors.js";
import { FG_RECIPE_IMPORT_REQUIRED_HEADERS } from "@erp/shared/forecast/recipe/import/import.schema";

export const RECIPE_IMPORT_MAX_BYTES = 10 * 1024 * 1024;
export const RECIPE_IMPORT_MAX_ROWS = 50_000;

export type ParsedRecipeCsvRow = {
  row_number: number;
  values: Record<string, string>;
};

export type ParsedRecipeCsv = {
  headers: string[];
  rows: ParsedRecipeCsvRow[];
};

type PhysicalRecipeRecord = { cells: string[]; row_number: number };

/**
 * Parse the UTF-8 bytes of the decoded text. Each record gets the physical line where it starts.
 * Same pattern as ParseCSV (lib/csv.ts): count line breaks in the consumed slice of each record.
 */
const parsePhysicalRecipeRecords = (text: string): PhysicalRecipeRecord[] => {
  const utf8 = Buffer.from(text, "utf8");
  const records: PhysicalRecipeRecord[] = [];
  let nextLine = 1;
  let previousOffset = 0;
  let previousEmptyLines = 0;
  parse(utf8, {
    delimiter: DetectCsvDelimiter(text),
    trim: false,
    skip_empty_lines: true,
    max_record_size: 102_400,
    on_record: (cells: string[], info) => {
      const row_number = nextLine + info.empty_lines - previousEmptyLines;
      const consumed = utf8.subarray(previousOffset, info.bytes).toString("utf8");
      nextLine += consumed.match(/\r\n|\r|\n/g)?.length ?? 0;
      previousOffset = info.bytes;
      previousEmptyLines = info.empty_lines;
      records.push({ cells, row_number });
      return cells;
    },
  });
  return records;
};

export const parseRecipeCsv = (buffer: Buffer): ParsedRecipeCsv => {
  if (buffer.byteLength > RECIPE_IMPORT_MAX_BYTES) {
    throw new PayloadTooLargeError("Ukuran file maksimal 10 MiB");
  }

  let records: PhysicalRecipeRecord[];
  try {
    records = parsePhysicalRecipeRecords(DecodeCsv(buffer));
  } catch {
    throw new BadRequestError("Format CSV tidak valid");
  }
  const headers = records[0]?.cells;
  if (!headers || headers.length === 0) throw new BadRequestError("File kosong atau hanya berisi header");
  if (new Set(headers).size !== headers.length) throw new BadRequestError("Header CSV duplikat");
  for (const header of FG_RECIPE_IMPORT_REQUIRED_HEADERS) {
    if (!headers.includes(header)) throw new BadRequestError(`Header wajib '${header}' tidak ditemukan`);
  }

  const nonEmptyRecords = records.slice(1).flatMap(({ cells, row_number }) =>
    cells.some((cell) => cell.trim().length > 0)
      ? [{ row_number, values: Object.fromEntries(headers.map((header, column) => [header, cells[column] ?? ""])) }]
      : [],
  );
  if (nonEmptyRecords.length > RECIPE_IMPORT_MAX_ROWS) {
    throw new PayloadTooLargeError(`File melebihi batas maksimum ${RECIPE_IMPORT_MAX_ROWS} baris`);
  }
  if (nonEmptyRecords.length === 0) throw new BadRequestError("File kosong atau hanya berisi header");

  return { headers, rows: nonEmptyRecords };
};
