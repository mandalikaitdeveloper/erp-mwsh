import type { Prisma } from "@prisma/client";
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
  enqueueFGStockImport,
  fgStockImportQueue,
} from "./queue/fg-stock-import.queue.js";
import {
  FG_STOCK_IMPORT_HEADERS,
  FGStockImportRowSchema,
  type FGStockImportPreviewRow,
  type ResponseFGStockImportPreviewDTO,
  type ResponseEnqueueFGStockImportDTO,
  type ResponseFGStockImportStatusDTO,
  type ImportJobState,
} from "./import.schema.js";
import { parsePeriodMonth, assertWithinCorrectionWindow } from "../stock.service.js";
import { isAmbiguousNumberText } from "@erp/shared/lib/ambiguous-number";
import { normalizeSkuHeader } from "../../../shared/item-import.shared.js";

const PREFIX = "fg:stock:import";
const MAX_ROWS = 5000;

type RawCell = { sku: string; location: string; qty: string };

// The template writes `'` before an item id that starts with a formula prefix (S18).
// Strip one such `'` so the downloaded template re-imports.
const stripFormulaEscape = (value: string): string => (/^'[=+\-@]/.test(value) ? value.slice(1) : value);

// Items the FG stock import may write: an active FG role, outside Trash (IM2).
const FG_STOCK_ITEM_WHERE: Prisma.ItemWhereInput = { deleted_at: null, fg_detail: { is: { removed_at: null } } };

// Stock opname template: SKU + one column per FG warehouse slug or outlet code (one row per item).
// The old header CODE is read as SKU (IM1b). Every cell sets the GOOD balance; REJECT changes only
// through its own documents.
function locationColumnCells(
  rawHeaders: string[],
  dataRows: string[][],
  locationByUpper: Map<string, string>,
  ambiguous: Set<string>,
): RawCell[] {
  const headers = normalizeSkuHeader(rawHeaders);
  const codeIdx = headers.indexOf(FG_STOCK_IMPORT_HEADERS.sku);
  const columns = headers.flatMap((header, index) => (index === codeIdx ? [] : [{ header, index }]));
  if (codeIdx < 0 || columns.length === 0) {
    throw new BadRequestError("Format file harus SKU diikuti kode gudang FG / kode outlet");
  }
  const seen = new Set<string>();
  const resolved = columns.map(({ header, index }) => {
    if (ambiguous.has(header)) throw new BadRequestError(`Lokasi '${header}' ambigu`);
    const location = locationByUpper.get(header);
    if (!location) {
      throw new BadRequestError(`Lokasi '${header}' tidak ditemukan (gunakan kode gudang FG atau kode outlet)`);
    }
    if (seen.has(location)) throw new BadRequestError(`Kolom lokasi '${header}' duplikat`);
    seen.add(location);
    return { location, index };
  });
  // Empty cell = not counted; an explicit 0 sets the GOOD balance to 0.
  return dataRows.flatMap((r) =>
    resolved.flatMap(({ location, index }) => {
      const qty = r[index] ?? "";
      return qty.trim() ? [{ sku: stripFormulaEscape(r[codeIdx] ?? ""), location, qty }] : [];
    }),
  );
}

// CSV cell writer (RFC 4180 quoting). A text cell that starts with a formula prefix gets a leading
// apostrophe so a spreadsheet does not run it (S18).
const csvCell = (value: string): string => {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

// Stock opname template: SKU + one empty column per active non-QC FG warehouse (no outlets),
// one row per active item with the FG role. Re-imports unchanged (empty cell = not counted).
export const template = async (): Promise<Buffer> => {
  const [warehouses, fgs] = await Promise.all([
    prisma.warehouse.findMany({
      where: { type: { has: "FINISH_GOODS" }, deleted_at: null, stock_role: { not: "QC_INCOMING" } },
      select: { slug: true },
      orderBy: { slug: "asc" },
    }),
    prisma.item.findMany({
      where: FG_STOCK_ITEM_WHERE,
      select: { sku: true },
      orderBy: { sku: "asc" },
    }),
  ]);
  const empty = warehouses.map(() => "");
  const lines = [
    [FG_STOCK_IMPORT_HEADERS.sku, ...warehouses.map((w) => w.slug)].map(csvCell).join(","),
    ...fgs.map((f) => [csvCell(f.sku), ...empty].join(",")),
  ];
  return Buffer.from(`﻿${lines.join("\r\n")}\r\n`, "utf8");
};

export const preview = async (
  buffer: Buffer,
  ownerEmail: string,
): Promise<ResponseFGStockImportPreviewDTO> => {
  const rawRows = ParseCSV(buffer);
  if (rawRows.length <= 1) {
    throw new BadRequestError("File kosong atau hanya berisi header");
  }

  const headers = rawRows[0]!.map((h) => h.toUpperCase().trim());
  const dataRows = rawRows.slice(1).filter((r) => r.some((c) => c.trim()));
  if (dataRows.length > MAX_ROWS) {
    throw new PayloadTooLargeError(`File melebihi batas maksimum ${MAX_ROWS} baris`);
  }

  const [warehouses, outlets] = await Promise.all([
    prisma.warehouse.findMany({
      where: { type: { has: "FINISH_GOODS" }, deleted_at: null },
      select: { slug: true, stock_role: true },
    }),
    prisma.outlet.findMany({
      where: { deleted_at: null },
      select: { code: true },
    }),
  ]);
  const knownLocations = new Set([
    ...warehouses.map((w) => w.slug),
    ...outlets.map((o) => o.code),
  ]);
  // QC balances change only through QC documents (spec §7.1).
  const qcLocations = new Set(warehouses.filter((w) => w.stock_role === "QC_INCOMING").map((w) => w.slug));
  // Warehouse slugs are lowercase and outlet codes uppercase, so CSV location codes match
  // case-insensitively and rows carry the stored form.
  const locationByUpper = new Map<string, string>();
  const ambiguous = new Set<string>();
  for (const location of knownLocations) {
    const key = location.toUpperCase();
    if (locationByUpper.has(key)) ambiguous.add(key);
    locationByUpper.set(key, location);
  }
  const cells = locationColumnCells(headers, dataRows, locationByUpper, ambiguous);

  const parsedRows = cells.map((cell) => {
    const rowObj = {
      [FG_STOCK_IMPORT_HEADERS.sku]: cell.sku,
      [FG_STOCK_IMPORT_HEADERS.location]: cell.location,
      [FG_STOCK_IMPORT_HEADERS.condition]: "GOOD",
      [FG_STOCK_IMPORT_HEADERS.qty]: cell.qty,
    };
    const parsed = FGStockImportRowSchema.safeParse(rowObj);
    if (!parsed.success) {
      return {
        sku: rowObj[FG_STOCK_IMPORT_HEADERS.sku],
        location: rowObj[FG_STOCK_IMPORT_HEADERS.location],
        condition: rowObj[FG_STOCK_IMPORT_HEADERS.condition],
        qty: 0,
        errors: parsed.error.issues.map((i) => i.message),
      };
    }
    return {
      sku: parsed.data[FG_STOCK_IMPORT_HEADERS.sku],
      location: parsed.data[FG_STOCK_IMPORT_HEADERS.location],
      condition: parsed.data[FG_STOCK_IMPORT_HEADERS.condition],
      qty: parsed.data[FG_STOCK_IMPORT_HEADERS.qty],
      // rm-stock BR7: "1.000" and "12,5" have two readings; reject them instead of guessing.
      errors: isAmbiguousNumberText(cell.qty)
        ? [`QTY '${cell.qty.trim()}' ambigu: tulis angka bulat tanpa pemisah ribuan (contoh 1000)`]
        : ([] as string[]),
    };
  });

  const pairKey = (r: { sku: string; location: string; condition: string }) => `${r.sku}|${r.location}|${r.condition}`;
  const pairCounts = new Map<string, number>();
  for (const r of parsedRows) {
    if (r.errors.length === 0) pairCounts.set(pairKey(r), (pairCounts.get(pairKey(r)) ?? 0) + 1);
  }

  // One batch read (D09): only an active item with the FG role takes an FG stock row.
  const skus = [...new Set(parsedRows.map((r) => r.sku).filter(Boolean))];
  const fgs = await prisma.item.findMany({
    where: { sku: { in: skus }, ...FG_STOCK_ITEM_WHERE },
    select: { sku: true },
  });
  const knownCodes = new Set(fgs.map((f) => f.sku));

  const rows: FGStockImportPreviewRow[] = parsedRows.map((r) => {
    const errors = [...r.errors];
    if (errors.length === 0) {
      if ((pairCounts.get(pairKey(r)) ?? 0) > 1)
        errors.push(`Baris duplikat untuk SKU '${r.sku}' di lokasi '${r.location}'`);
      if (!knownCodes.has(r.sku))
        errors.push(`Barang FG dengan SKU '${r.sku}' tidak ditemukan`);
      if (!knownLocations.has(r.location))
        errors.push(`Lokasi '${r.location}' tidak ditemukan`);
      else if (qcLocations.has(r.location))
        errors.push(`Lokasi '${r.location}' adalah gudang QC_INCOMING; saldonya hanya berubah melalui dokumen QC`);
    }
    return { sku: r.sku, location: r.location, condition: r.condition, qty: r.qty, errors };
  });

  const valid = rows.filter((r) => r.errors.length === 0).length;
  const invalid = rows.length - valid;
  const importId = crypto.randomUUID();
  const createdAt = Date.now();

  const payload: ResponseFGStockImportPreviewDTO = {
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
): Promise<ResponseFGStockImportPreviewDTO> => {
  const cache = await ImportCacheService.get<ResponseFGStockImportPreviewDTO>(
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
): Promise<ResponseEnqueueFGStockImportDTO> => {
  const targetMonth = parsePeriodMonth(periodMonth);
  assertWithinCorrectionWindow(targetMonth);

  const lockKey = `${PREFIX}:lock:${importId}`;
  const locked = await redisClient.set(lockKey, "1", "EX", 1800, "NX");
  if (!locked) {
    throw new ConflictError("Proses import sedang berjalan");
  }

  try {
    const cache = await ImportCacheService.get<ResponseFGStockImportPreviewDTO>(
      PREFIX,
      importId,
      actorEmail,
    );
    if (!cache || cache.valid <= 0) {
      throw new BadRequestError(
        "Data preview tidak valid atau sudah kadaluarsa",
      );
    }

    await enqueueFGStockImport(importId, actorEmail, periodMonth);

    return { import_id: importId, jobId: importId, state: "queued" };
  } catch (err) {
    await redisClient.del(lockKey);
    throw err;
  }
};

export const getStatus = async (
  importId: string,
  requesterEmail: string,
): Promise<ResponseFGStockImportStatusDTO> => {
  const job = await fgStockImportQueue.getJob(importId);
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
