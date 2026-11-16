import { parse } from "csv-parse/sync";
import { z } from "zod";
import { BadRequestError, PayloadTooLargeError } from "../../../../../lib/errors.js";
import { FG_RECIPE_IMPORT_HEADER_ALIASES, FG_RECIPE_IMPORT_REQUIRED_HEADERS } from "@erp/shared/forecast/recipe/import/import.schema";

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

const aliasOf = (header: string): string | undefined =>
  Object.entries(FG_RECIPE_IMPORT_HEADER_ALIASES).find(([alias]) => alias === header)?.[1];

export const parseRecipeCsv = (buffer: Buffer): ParsedRecipeCsv => {
  if (buffer.byteLength > RECIPE_IMPORT_MAX_BYTES) {
    throw new PayloadTooLargeError("Ukuran file maksimal 10 MiB");
  }

  let rawRecords: unknown;
  try {
    rawRecords = parse(buffer, {
      bom: true,
      trim: false,
      skip_empty_lines: true,
      max_record_size: 102_400,
    });
  } catch {
    throw new BadRequestError("Format CSV tidak valid");
  }

  let records: string[][];
  try {
    records = z.array(z.array(z.string())).parse(rawRecords);
  } catch {
    throw new BadRequestError("Format CSV tidak valid");
  }
  const rawHeaders = records[0];
  if (!rawHeaders || rawHeaders.length === 0) throw new BadRequestError("File kosong atau hanya berisi header");
  // IM1b: "FG CODE" and "RM BARCODE" are aliases of "FG SKU" and "RM SKU". A file with both is ambiguous.
  const headers = rawHeaders.map((header) => aliasOf(header) ?? header);
  if (new Set(headers).size !== headers.length) throw new BadRequestError("Header CSV duplikat");
  for (const header of FG_RECIPE_IMPORT_REQUIRED_HEADERS) {
    if (!headers.includes(header)) throw new BadRequestError(`Header wajib '${header}' tidak ditemukan`);
  }

  const nonEmptyRecords = records.slice(1).flatMap((record, index) =>
    record.some((cell) => cell.trim().length > 0)
      ? [{ row_number: index + 2, values: Object.fromEntries(headers.map((header, column) => [header, record[column] ?? ""])) }]
      : [],
  );
  if (nonEmptyRecords.length > RECIPE_IMPORT_MAX_ROWS) {
    throw new PayloadTooLargeError(`File melebihi batas maksimum ${RECIPE_IMPORT_MAX_ROWS} baris`);
  }
  if (nonEmptyRecords.length === 0) throw new BadRequestError("File kosong atau hanya berisi header");

  return { headers, rows: nonEmptyRecords };
};
