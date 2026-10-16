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
export const MAX_CELLS = 50_000;

type RawCell = { barcode: string; location: string; condition: string; qty: string };

// BRIDGE (S02B → S05): a file without CONDITION (old long format or wide format) is read as GOOD.
// S05 rejects such files in preview and carries CONDITION to the worker.
const BRIDGE_DEFAULT_CONDITION = "GOOD";

function longFormatCells(headers: string[], dataRows: string[][], barcodeIdx: number): RawCell[] {
  if (!headers.includes(RM_STOCK_IMPORT_HEADERS.qty)) {
    throw new BadRequestError(`Header wajib '${RM_STOCK_IMPORT_HEADERS.qty}' tidak ditemukan`);
  }
  const locationIdx = headers.indexOf(RM_STOCK_IMPORT_HEADERS.location);
  const qtyIdx = headers.indexOf(RM_STOCK_IMPORT_HEADERS.qty);
  const conditionIdx = headers.indexOf(RM_STOCK_IMPORT_HEADERS.condition);
  // Empty QTY = not counted, same as an empty wide cell.
  return dataRows.flatMap((r) => {
    const qty = r[qtyIdx] ?? "";
    const condition = conditionIdx >= 0 ? (r[conditionIdx] ?? "").trim() : BRIDGE_DEFAULT_CONDITION;
    return qty.trim() ? [{ barcode: r[barcodeIdx] ?? "", location: r[locationIdx] ?? "", condition, qty }] : [];
  });
}

function wideFormatCells(
  headers: string[],
  dataRows: string[][],
  barcodeIdx: number,
  knownLocations: Set<string>,
): RawCell[] {
  const validSlugs = [...knownLocations].join(", ");
  const columns = headers.flatMap((header, index) =>
    index === barcodeIdx ? [] : [{ slug: header.toLowerCase(), index }],
  );
  if (columns.length === 0) {
    throw new BadRequestError(
      `Header harus BARCODE,LOCATION,QTY atau BARCODE diikuti slug gudang RM (${validSlugs})`,
    );
  }
  const seen = new Set<string>();
  for (const { slug } of columns) {
    if (!knownLocations.has(slug)) {
      throw new BadRequestError(`Gudang '${slug}' tidak ditemukan. Slug gudang RM yang valid: ${validSlugs}`);
    }
    if (seen.has(slug)) throw new BadRequestError(`Kolom gudang '${slug}' duplikat`);
    seen.add(slug);
  }
  // Empty cell = not counted; an explicit 0 still sets stock to 0.
  return dataRows.flatMap((r) =>
    columns.flatMap(({ slug, index }) => {
      const qty = r[index] ?? "";
      return qty.trim() ? [{ barcode: r[barcodeIdx] ?? "", location: slug, condition: BRIDGE_DEFAULT_CONDITION, qty }] : [];
    }),
  );
}

export const preview = async (
  buffer: Buffer,
  ownerEmail: string,
): Promise<ResponseRMStockImportPreviewDTO> => {
  const rawRows = ParseCSV(buffer);
  if (rawRows.length <= 1) {
    throw new BadRequestError("File kosong atau hanya berisi header");
  }

  const headers = rawRows[0]!.map((h) => h.toUpperCase().trim());
  if (!headers.includes(RM_STOCK_IMPORT_HEADERS.barcode)) {
    throw new BadRequestError(`Header wajib '${RM_STOCK_IMPORT_HEADERS.barcode}' tidak ditemukan`);
  }

  const dataRows = rawRows.slice(1).filter((r) => r.some((c) => c.trim()));
  if (dataRows.length > MAX_ROWS) {
    throw new PayloadTooLargeError(`File melebihi batas maksimum ${MAX_ROWS} baris`);
  }

  const warehouses = await prisma.warehouse.findMany({
    where: { type: { has: "RAW_MATERIAL" }, deleted_at: null },
    select: { slug: true },
  });
  // Warehouse slugs are always lowercase (normalizeSlug), so CSV codes are lowercased before matching.
  const knownLocations = new Set(warehouses.map((w) => w.slug));

  const barcodeIdx = headers.indexOf(RM_STOCK_IMPORT_HEADERS.barcode);
  // Long format: BARCODE,LOCATION,QTY. Wide format: BARCODE + one column per RM warehouse slug.
  const cells = headers.includes(RM_STOCK_IMPORT_HEADERS.location)
    ? longFormatCells(headers, dataRows, barcodeIdx)
    : wideFormatCells(headers, dataRows, barcodeIdx, knownLocations);
  if (cells.length > MAX_CELLS) {
    throw new PayloadTooLargeError(`File melebihi batas maksimum ${MAX_CELLS} entry`);
  }

  const parsedRows = cells.map((cell) => {
    const rowObj = {
      [RM_STOCK_IMPORT_HEADERS.barcode]: cell.barcode,
      [RM_STOCK_IMPORT_HEADERS.location]: cell.location.toLowerCase(),
      [RM_STOCK_IMPORT_HEADERS.condition]: cell.condition,
      [RM_STOCK_IMPORT_HEADERS.qty]: cell.qty,
    };
    const parsed = RMStockImportRowSchema.safeParse(rowObj);
    if (!parsed.success) {
      return {
        barcode: rowObj[RM_STOCK_IMPORT_HEADERS.barcode],
        location: rowObj[RM_STOCK_IMPORT_HEADERS.location],
        condition: cell.condition,
        qty: 0,
        errors: parsed.error.issues.map((i) => i.message),
      };
    }
    const condition = parsed.data[RM_STOCK_IMPORT_HEADERS.condition];
    return {
      barcode: parsed.data[RM_STOCK_IMPORT_HEADERS.barcode],
      location: parsed.data[RM_STOCK_IMPORT_HEADERS.location],
      condition,
      qty: parsed.data[RM_STOCK_IMPORT_HEADERS.qty],
      // BRIDGE (S02B → S05): the worker posts GOOD only, so other conditions stay invalid.
      errors: condition === "GOOD" ? ([] as string[]) : [`CONDITION ${condition} belum didukung`],
    };
  });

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
      if (!knownBarcodes.has(r.barcode))
        errors.push(`RM dengan BARCODE '${r.barcode}' tidak ditemukan`);
      if (!knownLocations.has(r.location))
        errors.push(`Lokasi '${r.location}' tidak ditemukan`);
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
