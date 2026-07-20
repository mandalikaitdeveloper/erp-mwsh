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

const PREFIX = "fg:stock:import";
const MAX_ROWS = 5000;

export const preview = async (
  buffer: Buffer,
  ownerEmail: string,
): Promise<ResponseFGStockImportPreviewDTO> => {
  const rawRows = ParseCSV(buffer);
  if (rawRows.length <= 1) {
    throw new BadRequestError("File kosong atau hanya berisi header");
  }

  const headers = rawRows[0]!.map((h) => h.toUpperCase().trim());
  const expectedKeys = [
    FG_STOCK_IMPORT_HEADERS.code,
    FG_STOCK_IMPORT_HEADERS.location,
    FG_STOCK_IMPORT_HEADERS.qty,
  ];
  for (const key of expectedKeys) {
    if (!headers.includes(key)) {
      throw new BadRequestError(`Header wajib '${key}' tidak ditemukan`);
    }
  }

  const dataRows = rawRows.slice(1).filter((r) => r.some((c) => c.trim()));
  if (dataRows.length > MAX_ROWS) {
    throw new PayloadTooLargeError(`File melebihi batas maksimum ${MAX_ROWS} baris`);
  }

  const colIdx = {
    code: headers.indexOf(FG_STOCK_IMPORT_HEADERS.code),
    location: headers.indexOf(FG_STOCK_IMPORT_HEADERS.location),
    qty: headers.indexOf(FG_STOCK_IMPORT_HEADERS.qty),
  };

  const parsedRows = dataRows.map((r) => {
    const rowObj = {
      [FG_STOCK_IMPORT_HEADERS.code]: r[colIdx.code] ?? "",
      [FG_STOCK_IMPORT_HEADERS.location]: r[colIdx.location] ?? "",
      [FG_STOCK_IMPORT_HEADERS.qty]: r[colIdx.qty] ?? "",
    };
    const parsed = FGStockImportRowSchema.safeParse(rowObj);
    if (!parsed.success) {
      return {
        code: rowObj[FG_STOCK_IMPORT_HEADERS.code],
        location: rowObj[FG_STOCK_IMPORT_HEADERS.location],
        qty: 0,
        errors: parsed.error.issues.map((i) => i.message),
      };
    }
    return {
      code: parsed.data[FG_STOCK_IMPORT_HEADERS.code],
      location: parsed.data[FG_STOCK_IMPORT_HEADERS.location],
      qty: parsed.data[FG_STOCK_IMPORT_HEADERS.qty],
      errors: [] as string[],
    };
  });

  const codes = [...new Set(parsedRows.map((r) => r.code).filter(Boolean))];
  const [fgs, warehouses, outlets] = await Promise.all([
    prisma.finishGood.findMany({
      where: { code: { in: codes }, deleted_at: null },
      select: { code: true },
    }),
    prisma.warehouse.findMany({
      where: { type: { has: "FINISH_GOODS" }, deleted_at: null },
      select: { slug: true },
    }),
    prisma.outlet.findMany({
      where: { deleted_at: null },
      select: { code: true },
    }),
  ]);
  const knownCodes = new Set(fgs.map((f) => f.code));
  const knownLocations = new Set([
    ...warehouses.map((w) => w.slug),
    ...outlets.map((o) => o.code),
  ]);

  const rows: FGStockImportPreviewRow[] = parsedRows.map((r) => {
    const errors = [...r.errors];
    if (errors.length === 0) {
      if (!knownCodes.has(r.code))
        errors.push(`FG dengan CODE '${r.code}' tidak ditemukan`);
      if (!knownLocations.has(r.location))
        errors.push(`Lokasi '${r.location}' tidak ditemukan`);
    }
    return { code: r.code, location: r.location, qty: r.qty, errors };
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
