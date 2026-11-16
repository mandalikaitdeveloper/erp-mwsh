import type { Prisma } from "@prisma/client";
import { prisma } from "../../../../../../config/prisma.js";
import { normalizeSkuHeader } from "../../../shared/item-import.shared.js";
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
import { isAmbiguousNumberText } from "@erp/shared/lib/ambiguous-number";

const PREFIX = "rm:stock:import";
const MAX_ROWS = 5000;

type RawCell = { sku: string; location: string; qty: string };

// The template writes `'` before an item id that starts with a formula prefix (S18).
// Strip one such `'` so the downloaded template re-imports.
const stripFormulaEscape = (value: string): string => (/^'[=+\-@]/.test(value) ? value.slice(1) : value);

// Items the RM stock import may write: an active RM role, outside Trash (IM2).
const RM_STOCK_ITEM_WHERE: Prisma.ItemWhereInput = { deleted_at: null, rm_detail: { is: { removed_at: null } } };

// IM9 (AB8): an item with the FG role takes whole quantities in every stock write.
const FG_ROLE_WHOLE_QTY_MESSAGE = "QTY harus bilangan bulat untuk barang dengan peran FG";

// Stock opname template: SKU + one column per RM warehouse slug (one row per material).
// The old header BARCODE is read as SKU (IM1b). Every cell sets the GOOD balance; HOLD and REJECT
// change only through their own documents.
function warehouseColumnCells(rawHeaders: string[], dataRows: string[][], knownLocations: Set<string>): RawCell[] {
  const headers = normalizeSkuHeader(rawHeaders);
  const validSlugs = [...knownLocations].join(", ");
  const barcodeIdx = headers.indexOf(RM_STOCK_IMPORT_HEADERS.sku);
  const columns = headers.flatMap((header, index) => (index === barcodeIdx ? [] : [{ slug: header.toLowerCase(), index }]));
  if (barcodeIdx < 0 || columns.length === 0) {
    throw new BadRequestError(`Format file harus SKU diikuti kode gudang RM (${validSlugs})`);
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
      return qty.trim() ? [{ sku: stripFormulaEscape(r[barcodeIdx] ?? ""), location: slug, qty }] : [];
    }),
  );
}

// CSV cell writer (RFC 4180 quoting). A text cell that starts with a formula prefix gets a leading
// apostrophe so a spreadsheet does not run it (S18).
const csvCell = (value: string): string => {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

// Stock opname template: SKU + one empty column per active non-QC RM warehouse,
// one row per active item with the RM role. Re-imports unchanged (empty cell = not counted).
export const template = async (): Promise<Buffer> => {
  const [warehouses, rms] = await Promise.all([
    prisma.warehouse.findMany({
      where: { type: { has: "RAW_MATERIAL" }, deleted_at: null, stock_role: { not: "QC_INCOMING" } },
      select: { slug: true },
      orderBy: { slug: "asc" },
    }),
    prisma.item.findMany({
      where: RM_STOCK_ITEM_WHERE,
      select: { sku: true },
      orderBy: { sku: "asc" },
    }),
  ]);
  const empty = warehouses.map(() => "");
  const lines = [
    [RM_STOCK_IMPORT_HEADERS.sku, ...warehouses.map((w) => w.slug)].map(csvCell).join(","),
    ...rms.map((r) => [csvCell(r.sku), ...empty].join(",")),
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
      [RM_STOCK_IMPORT_HEADERS.sku]: cell.sku,
      [RM_STOCK_IMPORT_HEADERS.location]: cell.location,
      [RM_STOCK_IMPORT_HEADERS.condition]: "GOOD",
      [RM_STOCK_IMPORT_HEADERS.qty]: cell.qty,
    };
    const parsed = RMStockImportRowSchema.safeParse(rowObj);
    if (!parsed.success) {
      return {
        sku: rowObj[RM_STOCK_IMPORT_HEADERS.sku],
        location: rowObj[RM_STOCK_IMPORT_HEADERS.location],
        condition: rowObj[RM_STOCK_IMPORT_HEADERS.condition],
        qty: 0,
        errors: parsed.error.issues.map((i) => i.message),
      };
    }
    return {
      sku: parsed.data[RM_STOCK_IMPORT_HEADERS.sku],
      location: parsed.data[RM_STOCK_IMPORT_HEADERS.location],
      condition: parsed.data[RM_STOCK_IMPORT_HEADERS.condition],
      qty: parsed.data[RM_STOCK_IMPORT_HEADERS.qty],
      // rm-stock BR7: "1.580" and "12,5" have two readings; reject them instead of guessing.
      errors: isAmbiguousNumberText(cell.qty)
        ? [`QTY '${cell.qty.trim()}' ambigu: tulis tanpa pemisah ribuan dan pakai titik untuk desimal (contoh 1580 atau 1.58)`]
        : ([] as string[]),
    };
  });

  const pairKey = (r: { sku: string; location: string; condition: string }) => `${r.sku}|${r.location}|${r.condition}`;
  const pairCounts = new Map<string, number>();
  for (const r of parsedRows) {
    if (r.errors.length === 0) pairCounts.set(pairKey(r), (pairCounts.get(pairKey(r)) ?? 0) + 1);
  }

  // One batch read (D09): only an active item with the RM role takes an RM stock row; the FG role
  // flag drives the whole-number rule (IM9, AB8).
  const skus = [...new Set(parsedRows.map((r) => r.sku).filter(Boolean))];
  const rms = await prisma.item.findMany({
    where: { sku: { in: skus }, ...RM_STOCK_ITEM_WHERE },
    select: { sku: true, fg_detail: { select: { removed_at: true } } },
  });
  const fgRoleBySku = new Map(rms.map((r) => [r.sku, r.fg_detail !== null && r.fg_detail.removed_at === null]));
  const rows: RMStockImportPreviewRow[] = parsedRows.map((r) => {
    const errors = [...r.errors];
    if (errors.length === 0) {
      if ((pairCounts.get(pairKey(r)) ?? 0) > 1)
        errors.push(`Baris duplikat untuk SKU '${r.sku}' di gudang '${r.location}'`);
      const fgRole = fgRoleBySku.get(r.sku);
      if (fgRole === undefined)
        errors.push(`Barang RM dengan SKU '${r.sku}' tidak ditemukan`);
      else if (fgRole && !Number.isInteger(r.qty))
        errors.push(FG_ROLE_WHOLE_QTY_MESSAGE);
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
