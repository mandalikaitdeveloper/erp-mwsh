import { z } from "zod";
import prisma from "../../../../../config/prisma.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../../../../lib/errors.js";
import {
  decodeRecipeCsvText,
  FGRecipeImportRowSchema,
  RecipeImportIssueSchema,
  ResponseFGRecipeImportPreviewSchema,
  type RecipeImportIssueDTO,
  type RecipeImportPreviewRowDTO,
  type ResponseFGRecipeImportPreviewDTO,
  type RecipeImportModeDTO,
  ResponseEnqueueFGRecipeImportSchema,
  ResponseFGRecipeImportStatusSchema,
  ResponseFGRecipeImportResultSchema,
  type ResponseEnqueueFGRecipeImportDTO,
  type ResponseFGRecipeImportStatusDTO,
  type ResponseFGRecipeImportResultDTO,
} from "@erp/shared/forecast/recipe/import/import.schema";
import { PRODEV_OPEN_FG_MESSAGE, findOpenProdevMemberFgIds } from "../../internal/prodev-member.shared.js";
import { parseRecipeCsv } from "./import-parse.shared.js";
import { redisClient } from "../../../../../config/redis.js";
import { recipeImportQueue, enqueueFGRecipeImport } from "./queue/recipe-import.queue.js";
import { getImportResult } from "./import-result.service.js";
import { OWN_FG_COMPONENT_MESSAGE } from "./import-messages.shared.js";
import { FGRecipeImportJobPayloadSchema, RecipeImportSnapshotSchema, type RecipeImportSnapshotGroupDTO } from "./import.schema.js";
import { RECIPE_IMPORT_CACHE_PREFIX as PREFIX, getRecipeImportSnapshot, saveRecipeImportSnapshot } from "./import-cache.shared.js";

type PreviewRowWork = {
  preview: RecipeImportPreviewRowDTO;
  groupCode: string | null;
  parsed: z.output<typeof FGRecipeImportRowSchema> | null;
};

const normalizedCell =(value: string): string => decodeRecipeCsvText(value).trim();

const issue = (rowNumber: number, message: string): RecipeImportIssueDTO =>
  RecipeImportIssueSchema.parse({ row_number: rowNumber, message });

const addRowIssue = (row: RecipeImportPreviewRowDTO, message: string): RecipeImportIssueDTO => {
  const rowIssue = issue(row.row_number, message);
  row.errors.push(rowIssue);
  return rowIssue;
};

const fingerprint = (value: Pick<ResponseFGRecipeImportPreviewDTO, "groups" | "rows" | "orphan_errors">): string =>
  new Bun.CryptoHasher("sha256")
    .update(JSON.stringify({ groups: value.groups, rows: value.rows, orphan_errors: value.orphan_errors }))
    .digest("hex");

export const preview = async (
  buffer: Buffer,
  actorEmail: string,
): Promise<ResponseFGRecipeImportPreviewDTO> => {
  const csv = parseRecipeCsv(buffer);
  const groupsByCode = new Map<string, RecipeImportSnapshotGroupDTO>();
  const workRows: PreviewRowWork[] = [];
  const previewRowByNumber = new Map<number, RecipeImportPreviewRowDTO>();
  const orphanErrors: RecipeImportIssueDTO[] = [];

  for (const source of csv.rows) {
    const rawFgCode = source.values["FG SKU"] ?? "";
    const rawBarcode = source.values["RM SKU"] ?? "";
    const normalizedFgCode = normalizedCell(rawFgCode);
    const normalizedBarcode = normalizedCell(rawBarcode);
    const rawDescription = normalizedCell(source.values.DESCRIPTION ?? "");
    const rawQuantity = source.values.QUANTITY ?? "";
    const rawFlag = source.values["USE SIZE CALC"] ?? "";
    const parsed = FGRecipeImportRowSchema.safeParse({
      "FG SKU": rawFgCode,
      DESCRIPTION: source.values.DESCRIPTION ?? "",
      "RM SKU": rawBarcode,
      QUANTITY: rawQuantity,
      "USE SIZE CALC": rawFlag,
    });

    const previewRow: RecipeImportPreviewRowDTO = {
      row_number: source.row_number,
      fg_code: normalizedFgCode,
      rm_barcode: normalizedBarcode,
      description: rawDescription || null,
      quantity_text: rawQuantity,
      use_size_calc_text: rawFlag,
      errors: [],
    };
    previewRowByNumber.set(previewRow.row_number, previewRow);
    const groupable = normalizedFgCode.length > 0 && normalizedFgCode.length <= 255;
    if (!groupable) {
      const message = normalizedFgCode.length > 255
        ? "FG SKU melebihi batas 255 karakter"
        : "FG SKU wajib diisi";
      const orphan = issue(source.row_number, message);
      orphanErrors.push(orphan);
      previewRow.errors.push(orphan);
      workRows.push({ preview: previewRow, groupCode: null, parsed: parsed.success ? parsed.data : null });
      continue;
    }

    let group = groupsByCode.get(normalizedFgCode);
    if (!group) {
      group = {
        fg_code: normalizedFgCode,
        fg_id: null,
        description: parsed.success ? parsed.data.DESCRIPTION ?? null : rawDescription || null,
        row_numbers: [],
        items: [],
        errors: [],
      };
      groupsByCode.set(normalizedFgCode, group);
    }
    group.row_numbers.push(source.row_number);

    if (!parsed.success) {
      for (const validationIssue of parsed.error.issues) {
        const rowIssue = addRowIssue(previewRow, validationIssue.message);
        group.errors.push(rowIssue);
      }
    }
    const normalizedDescription = parsed.success ? parsed.data.DESCRIPTION ?? null : rawDescription || null;
    if (group.row_numbers.length > 1 && group.description !== normalizedDescription) {
      const message = `Deskripsi untuk FG '${normalizedFgCode}' harus sama pada semua baris`;
      if (!group.errors.some((groupIssue) => groupIssue.message === message)) {
        group.errors.push(...group.row_numbers.flatMap((rowNumber) => {
          const affectedRow = previewRowByNumber.get(rowNumber);
          return affectedRow ? [addRowIssue(affectedRow, message)] : [];
        }));
      }
    }
    workRows.push({ preview: previewRow, groupCode: normalizedFgCode, parsed: parsed.success ? parsed.data : null });
  }

  const fgCodes = [...groupsByCode.keys()];
  const barcodes = [...new Set(workRows.map((row) => row.preview.rm_barcode).filter((barcode) => barcode.length > 0))];
  const [finishGoods, materials] = await Promise.all([
    fgCodes.length > 0
      ? prisma.item.findMany({ where: { sku: { in: fgCodes }, deleted_at: null, fg_detail: { is: { removed_at: null } } }, select: { id: true, sku: true } })
      : Promise.resolve([]),
    barcodes.length > 0
      ? prisma.item.findMany({
          where: { sku: { in: barcodes }, deleted_at: null, is_others: false, rm_detail: { is: { removed_at: null } } },
          select: { id: true, sku: true },
        })
      : Promise.resolve([]),
  ]);
  const finishGoodByCode = new Map(finishGoods.map((fg) => [fg.sku, fg]));
  // Preview takes no row lock: execute re-checks under the FG lock (BR12, SEC-05).
  const openMemberIds = await findOpenProdevMemberFgIds(prisma, finishGoods.map((fg) => fg.id));
  const materialByBarcode = new Map(materials.map((material) => [material.sku, material] as const));

  for (const group of groupsByCode.values()) {
    const finishGood = finishGoodByCode.get(group.fg_code);
    if (!finishGood) {
      group.errors.push(...group.row_numbers.map((rowNumber) => {
        const row = previewRowByNumber.get(rowNumber);
        const rowIssue = issue(rowNumber, `FG dengan SKU '${group.fg_code}' tidak ditemukan`);
        if (row) row.errors.push(rowIssue);
        return rowIssue;
      }));
    } else {
      group.fg_id = finishGood.id;
      if (openMemberIds.has(finishGood.id)) {
        group.errors.push(...group.row_numbers.map((rowNumber) => {
          const row = previewRowByNumber.get(rowNumber);
          const rowIssue = issue(rowNumber, PRODEV_OPEN_FG_MESSAGE);
          if (row) row.errors.push(rowIssue);
          return rowIssue;
        }));
      }
    }
  }

  for (const row of workRows) {
    if (!row.groupCode) continue;
    const group = groupsByCode.get(row.groupCode);
    if (!group) continue;
    if (row.preview.rm_barcode.length === 0) continue;
    const material = materialByBarcode.get(row.preview.rm_barcode);
    if (!material) {
      const rowIssue = addRowIssue(row.preview, `RM dengan SKU '${row.preview.rm_barcode}' tidak ditemukan atau tidak valid`);
      group.errors.push(rowIssue);
      continue;
    }
    // IM14: a recipe item is never the recipe's own FG item.
    if (group.fg_id !== null && material.id === group.fg_id) {
      group.errors.push(addRowIssue(row.preview, OWN_FG_COMPONENT_MESSAGE));
      continue;
    }
    if (!row.parsed) continue;
    group.items.push({
      rm_id: material.id,
      rm_barcode: row.preview.rm_barcode,
      quantity: row.parsed.QUANTITY,
      use_size_calc: row.parsed["USE SIZE CALC"],
      row_number: row.preview.row_number,
    });
  }

  const groups = [...groupsByCode.values()];
  const rows = workRows.map((row) => row.preview);
  const validFg = groups.filter((group) => group.errors.length === 0 && group.items.length > 0).length;
  const importId = crypto.randomUUID();
  const result = RecipeImportSnapshotSchema.parse({
    import_id: importId,
    payload_hash: "0".repeat(64),
    total_fg: groups.length,
    total_rows: rows.length,
    valid_fg: validFg,
    invalid_fg: groups.length - validFg,
    orphan_rows: orphanErrors.length,
    rows,
    groups,
    orphan_errors: orphanErrors,
  });
  result.payload_hash = fingerprint(result);
  await saveRecipeImportSnapshot(result, actorEmail);
  return ResponseFGRecipeImportPreviewSchema.parse(result);
};

export const getPreview = async (
  importId: string,
  requesterEmail: string,
): Promise<ResponseFGRecipeImportPreviewDTO> => {
  const cached = await getRecipeImportSnapshot(importId, requesterEmail);
  if (!cached) throw new NotFoundError("Sesi import tidak ditemukan atau sudah kedaluwarsa");
  return ResponseFGRecipeImportPreviewSchema.parse(cached);
};

const stateFor = (state: string): "queued" | "active" | "completed" | "failed" | null => {
  if (["waiting", "delayed", "waiting-children", "prioritized"].includes(state)) return "queued";
  if (state === "active" || state === "completed" || state === "failed") return state;
  return null;
};

const requestMarkerKey = (importId: string): string => `${PREFIX}:request:${importId}`;
const lockKey = (importId: string): string => `${PREFIX}:lock:${importId}`;
const RequestMarkerSchema = z.object({ actor_email: z.string().email(), mode: z.enum(["replace", "append"]), payload_hash: z.string().length(64) });

const ownedRequestMarker = async (importId: string, actorEmail: string): Promise<boolean> => {
  const raw = await redisClient.get(requestMarkerKey(importId));
  if (!raw) return false;
  try {
    const marker = RequestMarkerSchema.safeParse(JSON.parse(raw));
    return marker.success && marker.data.actor_email === actorEmail;
  } catch { return false; }
};

const requireOwnedSession = async (importId: string, actorEmail: string): Promise<void> => {
  const cached = await ImportCacheService.get<unknown>(PREFIX, importId, actorEmail);
  if (!cached && !await ownedRequestMarker(importId, actorEmail)) {
    throw new NotFoundError("Sesi import tidak ditemukan atau sudah kedaluwarsa");
  }
};

const retainedJobResponse = async (
  importId: string,
  actorEmail: string,
  mode: RecipeImportModeDTO,
): Promise<ResponseEnqueueFGRecipeImportDTO | null> => {
  const job = await recipeImportQueue.getJob(importId);
  if (!job) return null;
  const payload = FGRecipeImportJobPayloadSchema.parse(job.data);
  if (payload.actor_email !== actorEmail) throw new NotFoundError("Sesi import tidak ditemukan");
  if (payload.mode !== mode) throw new ConflictError("Mode import berbeda dari permintaan sebelumnya");
  const state = stateFor(await job.getState());
  if (!state) throw new NotFoundError("Sesi import tidak ditemukan");
  if (state === "failed") throw new BadRequestError("Import gagal dan tidak dapat dijalankan ulang; unggah file baru");
  return ResponseEnqueueFGRecipeImportSchema.parse({ import_id: importId, state });
};

export const execute = async (
  importId: string,
  actorEmail: string,
  mode: RecipeImportModeDTO,
): Promise<ResponseEnqueueFGRecipeImportDTO> => {
  const initial = await retainedJobResponse(importId, actorEmail, mode);
  if (initial) return initial;
  await requireOwnedSession(importId, actorEmail);
  if (await ownedRequestMarker(importId, actorEmail)) {
    throw new ConflictError("Import sudah pernah dijalankan; unggah file baru untuk operasi berikutnya");
  }

  const token = crypto.randomUUID();
  const lock = lockKey(importId);
  const acquired = await redisClient.set(lock, token, "EX", 60, "NX");
  if (acquired !== "OK") throw new ConflictError("Import sedang diproses oleh permintaan lain");

  try {
    const raced = await retainedJobResponse(importId, actorEmail, mode);
    if (raced) return raced;
    await requireOwnedSession(importId, actorEmail);
    if (await ownedRequestMarker(importId, actorEmail)) {
      throw new ConflictError("Import sudah pernah dijalankan; unggah file baru untuk operasi berikutnya");
    }
    const previewResult = await getRecipeImportSnapshot(importId, actorEmail);
    if (!previewResult) throw new NotFoundError("Sesi import tidak ditemukan atau sudah kedaluwarsa");
    if (previewResult.valid_fg === 0) throw new BadRequestError("Tidak ada grup FG valid untuk diimpor");

    const marker = { actor_email: actorEmail, mode, payload_hash: previewResult.payload_hash };
    const markerRaw = JSON.stringify(marker);
    const markerSet = await redisClient.set(requestMarkerKey(importId), markerRaw, "EX", 3_600, "NX");
    if (markerSet !== "OK") {
      let existing: unknown;
      try {
        existing = JSON.parse((await redisClient.get(requestMarkerKey(importId))) ?? "null");
      } catch {
        throw new ConflictError("Permintaan import sebelumnya tidak valid");
      }
      if (JSON.stringify(existing) !== markerRaw) throw new ConflictError("Permintaan import berbeda dari permintaan sebelumnya");
    }

    const payload = FGRecipeImportJobPayloadSchema.parse({
      import_id: importId,
      actor_email: actorEmail,
      mode,
      payload_hash: previewResult.payload_hash,
      total_fg: previewResult.total_fg,
      total_rows: previewResult.total_rows,
      orphan_rows: previewResult.orphan_rows,
      orphan_errors: previewResult.orphan_errors,
    });
    await ImportCacheService.extendTTL(PREFIX, importId, 3_600);
    await enqueueFGRecipeImport(payload);
    return ResponseEnqueueFGRecipeImportSchema.parse({ import_id: importId, state: "queued" });
  } finally {
    await redisClient.eval(
      "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end",
      1,
      lock,
      token,
    );
  }
};

export const getStatus = async (importId: string, actorEmail: string): Promise<ResponseFGRecipeImportStatusDTO> => {
  const job = await recipeImportQueue.getJob(importId);
  if (!job) throw new NotFoundError("Sesi import tidak ditemukan");
  const payload = FGRecipeImportJobPayloadSchema.parse(job.data);
  if (payload.actor_email !== actorEmail) throw new NotFoundError("Sesi import tidak ditemukan");

  const state = stateFor(await job.getState());
  if (!state) throw new NotFoundError("Sesi import tidak ditemukan");
  let result: ResponseFGRecipeImportResultDTO;
  if (state === "completed") {
    try {
      result = ResponseFGRecipeImportResultSchema.parse(job.returnvalue);
    } catch {
      throw new ConflictError("Hasil import selesai tidak valid");
    }
  } else {
    result = await getImportResult(payload);
  }
  const progress = state === "completed"
    ? 100
    : payload.total_fg === 0
      ? 0
      : Math.min(99, Math.floor((result.groups.length / payload.total_fg) * 100));

  return ResponseFGRecipeImportStatusSchema.parse({
    import_id: importId,
    state,
    progress,
    attempts_made: job.attemptsMade,
    failed_reason: state === "failed" ? "Import gagal diproses; periksa hasil parsial dan unggah file baru bila perlu" : null,
    result,
  });
};
