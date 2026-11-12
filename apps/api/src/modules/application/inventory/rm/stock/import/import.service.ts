import { prisma } from "../../../../../../config/prisma.js";
import { redisClient } from "../../../../../../config/redis.js";
import { ImportCacheService } from "../../../../../../lib/utils/import.cache.js";
import { ParseCSV } from "../../../../../../lib/csv.js";
import {
  BadRequestError,
  NotFoundError,
  ConflictError,
  PayloadTooLargeError,
} from "../../../../../../lib/errors.js";
import {
  enqueueRMStockImport,
  rmStockImportQueue,
} from "./queue/rm-stock-import.queue.js";
import {
  RM_STOCK_IMPORT_HEADERS,
  RMStockImportRowSchema,
  type RMStockImportPreviewRow,
  type ResponseRMStockImportPreviewDTO,
  type ResponseEnqueueRMStockImportDTO,
  type ResponseRMStockImportStatusDTO,
  type ImportJobState,
} from "./import.schema.js";
import { parsePeriodMonth, assertWithinCorrectionWindow } from "../stock.service.js";

const PREFIX = "rm:stock:import";
const MAX_ROWS = 5000;

type RawCell = { barcode: string; location: string; qty: string };

// A dot followed by groups of exactly three digits ("1.580", "12.345.678") is a thousands separator
// in Indonesian spreadsheets, but sanitizeNumber reads it as a decimal (1.58). Reject it instead of guessing.
const THOUSANDS_DOT = /^\s*\d{1,3}(?:\.\d{3})+\s*$/;

// The template writes `'` before an item id that starts with a formula prefix (S18).
// Strip one such `'` so the downloaded template re-imports.
const stripFormulaEscape = (value: string): string => (/^'[=+\-@]/.test(value) ? value.slice(1) : value);

// Stock opname template: BARCODE + one column per RM warehouse slug (one row per material).
// Every cell sets the GOOD balance; HOLD and REJECT change only through their own documents.
function warehouseColumnCells(headers: string[], dataRows: string[][], knownLocations: Set<string>): RawCell[] {
  const validSlugs = [...knownLocations].join(", ");
  const barcodeIdx = headers.indexOf(RM_STOCK_IMPORT_HEADERS.barcode);
  const columns = headers.flatMap((header, index) => (index === barcodeIdx ? [] : [{ slug: header.toLowerCase(), index }]));
  if (barcodeIdx < 0 || columns.length === 0) {
    throw new BadRequestError(`Format file harus BARCODE diikuti kode gudang RM (${validSlugs})`);
  }
  const seen = new Set<string>();
  for (const { slug } of columns) {
    if (!knownLocations.has(slug)) {
      throw new BadRequestError(`Gudang '${slug}' tidak ditemukan. Kode gudang RM yang valid: ${validSlugs}`);
    }
    if (seen.has(slug)) throw new BadRequestError(`Kolom gudang '${slug}' duplikat`);
    seen.add(slug);
  }
  // Empty cell = not counted; an explicit 0 sets the GOOD balance to 0.
  return dataRows.flatMap((r) =>
    columns.flatMap(({ slug, index }) => {
      const qty = r[index] ?? "";
      return qty.trim() ? [{ barcode: stripFormulaEscape(r[barcodeIdx] ?? ""), location: slug, qty }] : [];
    }),
  );
}

// CSV cell writer (RFC 4180 quoting). A text cell that starts with a formula prefix gets a leading
// apostrophe so a spreadsheet does not run it (S18).
const csvCell = (value: string): string => {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

// Stock opname template: BARCODE + one empty column per active non-QC RM warehouse,
// one row per active Raw Material with a barcode. Re-imports unchanged (empty cell = not counted).
export const template = async (): Promise<Buffer> => {
  const [warehouses, rms] = await Promise.all([
    prisma.warehouse.findMany({
      where: { type: { has: "RAW_MATERIAL" }, deleted_at: null, stock_role: { not: "QC_INCOMING" } },
      select: { slug: true },
      orderBy: { slug: "asc" },
    }),
    prisma.rawMaterial.findMany({
      where: { deleted_at: null, barcode: { not: null } },
      select: { barcode: true },
      orderBy: { barcode: "asc" },
    }),
  ]);
  const empty = warehouses.map(() => "");
  const lines = [
    [RM_STOCK_IMPORT_HEADERS.barcode, ...warehouses.map((w) => w.slug)].map(csvCell).join(","),
    ...rms.map((r) => [csvCell(r.barcode ?? ""), ...empty].join(",")),
  ];
  return Buffer.from(`﻿${lines.join("\r\n")}\r\n`, "utf8");
};

export const preview = async (
  buffer: Buffer,
  ownerEmail: string,
): Promise<ResponseRMStockImportPreviewDTO> => {
  const rawRows = ParseCSV(buffer);
  if (rawRows.length <= 1) {
    throw new BadRequestError("File kosong atau hanya berisi header");
  }

  const headers = rawRows[0]!.map((h) => h.toUpperCase().trim());
  const dataRows = rawRows.slice(1).filter((r) => r.some((c) => c.trim()));
  if (dataRows.length > MAX_ROWS) {
    throw new PayloadTooLargeError(`File melebihi batas maksimum ${MAX_ROWS} baris`);
  }

  const warehouses = await prisma.warehouse.findMany({
    where: { type: { has: "RAW_MATERIAL" }, deleted_at: null },
    select: { slug: true, stock_role: true },
  });
  // Warehouse slugs are always lowercase (normalizeSlug), so CSV header codes are lowercased before matching.
  const knownLocations = new Set(warehouses.map((w) => w.slug));
  // QC balances change only through QC documents (spec §7.1).
  const qcLocations = new Set(warehouses.filter((w) => w.stock_role === "QC_INCOMING").map((w) => w.slug));
  const cells = warehouseColumnCells(headers, dataRows, knownLocations);

  const parsedRows = cells.map((cell) => {
    const rowObj = {
      [RM_STOCK_IMPORT_HEADERS.barcode]: cell.barcode,
      [RM_STOCK_IMPORT_HEADERS.location]: cell.location,
      [RM_STOCK_IMPORT_HEADERS.condition]: "GOOD",
      [RM_STOCK_IMPORT_HEADERS.qty]: cell.qty,
    };
    const parsed = RMStockImportRowSchema.safeParse(rowObj);
    if (!parsed.success) {
      return {
        barcode: rowObj[RM_STOCK_IMPORT_HEADERS.barcode],
        location: rowObj[RM_STOCK_IMPORT_HEADERS.location],
        condition: rowObj[RM_STOCK_IMPORT_HEADERS.condition],
        qty: 0,
        errors: parsed.error.issues.map((i) => i.message),
      };
    }
    return {
      barcode: parsed.data[RM_STOCK_IMPORT_HEADERS.barcode],
      location: parsed.data[RM_STOCK_IMPORT_HEADERS.location],
      condition: parsed.data[RM_STOCK_IMPORT_HEADERS.condition],
      qty: parsed.data[RM_STOCK_IMPORT_HEADERS.qty],
      errors: THOUSANDS_DOT.test(cell.qty)
        ? [`QTY '${cell.qty.trim()}' ambigu: tulis tanpa pemisah ribuan (contoh 1580) atau desimal maksimal 2 digit (contoh 1.58)`]
        : ([] as string[]),
    };
  });

  const pairKey = (r: { barcode: string; location: string; condition: string }) => `${r.barcode}|${r.location}|${r.condition}`;
  const pairCounts = new Map<string, number>();
  for (const r of parsedRows) {
    if (r.errors.length === 0) pairCounts.set(pairKey(r), (pairCounts.get(pairKey(r)) ?? 0) + 1);
  }

  const barcodes = [
    ...new Set(parsedRows.map((r) => r.barcode).filter(Boolean)),
  ];
  const rms = await prisma.rawMaterial.findMany({
    where: { barcode: { in: barcodes }, deleted_at: null },
    select: { barcode: true },
  });
  const knownBarcodes = new Set(
    rms.map((r) => r.barcode).filter((b): b is string => b !== null),
  );
  const rows: RMStockImportPreviewRow[] = parsedRows.map((r) => {
    const errors = [...r.errors];
    if (errors.length === 0) {
      if ((pairCounts.get(pairKey(r)) ?? 0) > 1)
        errors.push(`Baris duplikat untuk BARCODE '${r.barcode}' di gudang '${r.location}'`);
      if (!knownBarcodes.has(r.barcode))
        errors.push(`RM dengan BARCODE '${r.barcode}' tidak ditemukan`);
      if (!knownLocations.has(r.location))
        errors.push(`Lokasi '${r.location}' tidak ditemukan`);
      else if (qcLocations.has(r.location))
        errors.push(`Lokasi '${r.location}' adalah gudang QC_INCOMING; saldonya hanya berubah melalui dokumen QC`);
    }
    return { barcode: r.barcode, location: r.location, condition: r.condition, qty: r.qty, errors };
  });

  const valid = rows.filter((r) => r.errors.length === 0).length;
  const invalid = rows.length - valid;
  const importId = crypto.randomUUID();
  const createdAt = Date.now();

  const payload: ResponseRMStockImportPreviewDTO = {
    import_id: importId,
    total: rows.length,
    valid,
    invalid,
    createdAt,
    rows,
  };
  await ImportCacheService.save(PREFIX, importId, payload, ownerEmail);

  return payload;
};

export const getPreview = async (
  importId: string,
  requesterEmail: string,
): Promise<ResponseRMStockImportPreviewDTO> => {
  const cache = await ImportCacheService.get<ResponseRMStockImportPreviewDTO>(
    PREFIX,
    importId,
    requesterEmail,
  );
  if (!cache)
    throw new NotFoundError(
      "Import preview tidak ditemukan atau sudah kadaluarsa",
    );
  return cache;
};

export const execute = async (
  importId: string,
  actorEmail: string,
  periodMonth: string,
): Promise<ResponseEnqueueRMStockImportDTO> => {
  const targetMonth = parsePeriodMonth(periodMonth);
  assertWithinCorrectionWindow(targetMonth);

  const lockKey = `${PREFIX}:lock:${importId}`;
  const locked = await redisClient.set(lockKey, "1", "EX", 1800, "NX");
  if (!locked) {
    throw new ConflictError("Proses import sedang berjalan");
  }

  try {
    const cache = await ImportCacheService.get<ResponseRMStockImportPreviewDTO>(
      PREFIX,
      importId,
      actorEmail,
    );
    if (!cache || cache.valid <= 0) {
      throw new BadRequestError(
        "Data preview tidak valid atau sudah kadaluarsa",
      );
    }

    await enqueueRMStockImport(importId, actorEmail, periodMonth);

    return { import_id: importId, jobId: importId, state: "queued" };
  } catch (err) {
    await redisClient.del(lockKey);
    throw err;
  }
};

export const getStatus = async (
  importId: string,
  requesterEmail: string,
): Promise<ResponseRMStockImportStatusDTO> => {
  const job = await rmStockImportQueue.getJob(importId);
  if (!job || job.data.actorEmail !== requesterEmail) {
    throw new NotFoundError("Job import tidak ditemukan");
  }

  const state = (await job.getState()) as ImportJobState;
  const progress = Number(job.progress ?? 0);
  const result = job.returnvalue;
  const failedReason = job.failedReason;
  const attemptsMade = job.attemptsMade;

  return {
    import_id: importId,
    state,
    progress,
    ...(result && { result }),
    ...(failedReason && { failedReason }),
    ...(attemptsMade !== undefined && { attemptsMade }),
  };
};
