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
export const MAX_CELLS = 50_000;

type RawCell = { code: string; location: string; condition: string; qty: string };

// BRIDGE (S02B → S05): a file without CONDITION (old long format or wide format) is read as GOOD.
// S05 rejects such files in preview and carries CONDITION to the worker.
const BRIDGE_DEFAULT_CONDITION = "GOOD";

function longFormatCells(headers: string[], dataRows: string[][], codeIdx: number): RawCell[] {
  if (!headers.includes(FG_STOCK_IMPORT_HEADERS.qty)) {
    throw new BadRequestError(`Header wajib '${FG_STOCK_IMPORT_HEADERS.qty}' tidak ditemukan`);
  }
  const locationIdx = headers.indexOf(FG_STOCK_IMPORT_HEADERS.location);
  const qtyIdx = headers.indexOf(FG_STOCK_IMPORT_HEADERS.qty);
  const conditionIdx = headers.indexOf(FG_STOCK_IMPORT_HEADERS.condition);
  // Empty QTY = not counted, same as an empty wide cell.
  return dataRows.flatMap((r) => {
    const qty = r[qtyIdx] ?? "";
    const condition = conditionIdx >= 0 ? (r[conditionIdx] ?? "").trim() : BRIDGE_DEFAULT_CONDITION;
    return qty.trim() ? [{ code: r[codeIdx] ?? "", location: r[locationIdx] ?? "", condition, qty }] : [];
  });
}

function wideFormatCells(
  headers: string[],
  dataRows: string[][],
  codeIdx: number,
  locationByUpper: Map<string, string>,
  ambiguous: Set<string>,
): RawCell[] {
  const columns = headers.flatMap((header, index) => (index === codeIdx ? [] : [{ header, index }]));
  if (columns.length === 0) {
    throw new BadRequestError(
      "Header harus CODE,LOCATION,QTY atau CODE diikuti slug gudang FG / kode outlet",
    );
  }
  const seen = new Set<string>();
  const resolved = columns.map(({ header, index }) => {
    if (ambiguous.has(header)) throw new BadRequestError(`Lokasi '${header}' ambigu`);
    const location = locationByUpper.get(header);
    if (!location) {
      throw new BadRequestError(`Lokasi '${header}' tidak ditemukan (gunakan slug gudang FG atau kode outlet)`);
    }
    if (seen.has(location)) throw new BadRequestError(`Kolom lokasi '${header}' duplikat`);
    seen.add(location);
    return { location, index };
  });
  // Empty cell = not counted; an explicit 0 still sets stock to 0.
  return dataRows.flatMap((r) =>
    resolved.flatMap(({ location, index }) => {
      const qty = r[index] ?? "";
      return qty.trim() ? [{ code: r[codeIdx] ?? "", location, condition: BRIDGE_DEFAULT_CONDITION, qty }] : [];
    }),
  );
}

export const preview = async (
  buffer: Buffer,
  ownerEmail: string,
): Promise<ResponseFGStockImportPreviewDTO> => {
  const rawRows = ParseCSV(buffer);
  if (rawRows.length <= 1) {
    throw new BadRequestError("File kosong atau hanya berisi header");
  }

  const headers = rawRows[0]!.map((h) => h.toUpperCase().trim());
  if (!headers.includes(FG_STOCK_IMPORT_HEADERS.code)) {
    throw new BadRequestError(`Header wajib '${FG_STOCK_IMPORT_HEADERS.code}' tidak ditemukan`);
  }

  const dataRows = rawRows.slice(1).filter((r) => r.some((c) => c.trim()));
  if (dataRows.length > MAX_ROWS) {
    throw new PayloadTooLargeError(`File melebihi batas maksimum ${MAX_ROWS} baris`);
  }

  const [warehouses, outlets] = await Promise.all([
    prisma.warehouse.findMany({
      where: { type: { has: "FINISH_GOODS" }, deleted_at: null },
      select: { slug: true },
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
  // Warehouse slugs are lowercase and outlet codes uppercase, so CSV location codes match
  // case-insensitively and rows carry the stored form.
  const locationByUpper = new Map<string, string>();
  const ambiguous = new Set<string>();
  for (const location of knownLocations) {
    const key = location.toUpperCase();
    if (locationByUpper.has(key)) ambiguous.add(key);
    locationByUpper.set(key, location);
  }
  const canonicalLocation = (value: string) =>
    ambiguous.has(value.toUpperCase()) ? value : (locationByUpper.get(value.toUpperCase()) ?? value);

  const codeIdx = headers.indexOf(FG_STOCK_IMPORT_HEADERS.code);
  // Long format: CODE,LOCATION,QTY. Wide format: CODE + one column per FG warehouse slug / outlet code.
  const cells = headers.includes(FG_STOCK_IMPORT_HEADERS.location)
    ? longFormatCells(headers, dataRows, codeIdx)
    : wideFormatCells(headers, dataRows, codeIdx, locationByUpper, ambiguous);
  if (cells.length > MAX_CELLS) {
    throw new PayloadTooLargeError(`File melebihi batas maksimum ${MAX_CELLS} entry`);
  }

  const parsedRows = cells.map((cell) => {
    const rowObj = {
      [FG_STOCK_IMPORT_HEADERS.code]: cell.code,
      [FG_STOCK_IMPORT_HEADERS.location]: canonicalLocation(cell.location),
      [FG_STOCK_IMPORT_HEADERS.condition]: cell.condition,
      [FG_STOCK_IMPORT_HEADERS.qty]: cell.qty,
    };
    const parsed = FGStockImportRowSchema.safeParse(rowObj);
    if (!parsed.success) {
      return {
        code: rowObj[FG_STOCK_IMPORT_HEADERS.code],
        location: rowObj[FG_STOCK_IMPORT_HEADERS.location],
        condition: cell.condition,
        qty: 0,
        errors: parsed.error.issues.map((i) => i.message),
      };
    }
    const condition = parsed.data[FG_STOCK_IMPORT_HEADERS.condition];
    return {
      code: parsed.data[FG_STOCK_IMPORT_HEADERS.code],
      location: parsed.data[FG_STOCK_IMPORT_HEADERS.location],
      condition,
      qty: parsed.data[FG_STOCK_IMPORT_HEADERS.qty],
      // BRIDGE (S02B → S05): the worker posts GOOD only, so other conditions stay invalid.
      errors: condition === "GOOD" ? ([] as string[]) : [`CONDITION ${condition} belum didukung`],
    };
  });

  const codes = [...new Set(parsedRows.map((r) => r.code).filter(Boolean))];
  const fgs = await prisma.finishGood.findMany({
    where: { code: { in: codes }, deleted_at: null },
    select: { code: true },
  });
  const knownCodes = new Set(fgs.map((f) => f.code));

  const rows: FGStockImportPreviewRow[] = parsedRows.map((r) => {
    const errors = [...r.errors];
    if (errors.length === 0) {
      if (!knownCodes.has(r.code))
        errors.push(`FG dengan CODE '${r.code}' tidak ditemukan`);
      if (!knownLocations.has(r.location))
        errors.push(`Lokasi '${r.location}' tidak ditemukan`);
    }
    return { code: r.code, location: r.location, condition: r.condition, qty: r.qty, errors };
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
