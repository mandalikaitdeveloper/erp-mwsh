import { redisClient } from "../../../../../config/redis.js";
import { prisma } from "../../../../../config/prisma.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import { ParseCSV } from "../../../../../lib/csv.js";
import { BadRequestError, NotFoundError, ConflictError } from "../../../../../lib/errors.js";
import { enqueueFGImport, fgImportQueue } from "./queue/import.queue.js";
import {
    IMPORT_ROW_MESSAGE,
    decideImportRow,
    matchImportRows,
    normalizeSkuHeader,
    readImportTargets,
    readRegisteredSkus,
    type ImportActorKey,
} from "../../shared/item-import.shared.js";
import {
    FGImportRowSchema,
    type FGImportPreviewRow,
    type ResponseFGImportPreviewDTO,
    type ResponseEnqueueFGImportDTO,
    type ResponseFGImportStatusDTO,
    type ImportJobState,
} from "./import.schema.js";

const PREFIX = "fg:import";

const SKU_DUPLICATE = "SKU duplikat di file — baris lain memakai SKU yang sama";

export const preview = async (buffer: Buffer, ownerEmail: string): Promise<ResponseFGImportPreviewDTO> => {
    const rawRows = ParseCSV(buffer);
    if (rawRows.length <= 1) {
        throw new BadRequestError("File kosong atau hanya berisi header");
    }

    // IM1b: "SKU", or the old header "CODE" as its alias.
    const headers = normalizeSkuHeader(rawRows[0]!.map((h) => h.toUpperCase().trim()));
    const expectedKeys = ["SKU", "NAME", "GENDER", "SIZE"];
    for (const key of expectedKeys) {
        if (!headers.includes(key)) {
            throw new BadRequestError(`Header wajib '${key}' tidak ditemukan`);
        }
    }

    const colIdx = {
        slug:         headers.indexOf("SLUG"),
        sku:          headers.indexOf("SKU"),
        safety:       headers.indexOf("SAFETY"),
        name:         headers.indexOf("NAME"),
        category:     headers.indexOf("CATEGORY"),
        gender:       headers.indexOf("GENDER"),
        size:         headers.indexOf("SIZE"),
        uom:          headers.indexOf("UOM"),
        distribution: headers.indexOf("DISTRIBUTION"),
        others:       headers.indexOf("OTHERS"),
        zValue:       headers.indexOf("Z VALUE"),
        leadTime:     headers.indexOf("LEAD TIME"),
    };

    const previewRows: FGImportPreviewRow[] = [];

    for (const r of rawRows.slice(1)) {
        if (r.every((c) => !c.trim())) continue;

        const rowObj = {
            SLUG:         colIdx.slug >= 0 ? r[colIdx.slug] : undefined,
            SKU:          colIdx.sku >= 0 ? (r[colIdx.sku] ?? "").replace(/^'/, "") : "",
            SAFETY:       colIdx.safety >= 0 ? r[colIdx.safety] : undefined,
            NAME:         colIdx.name >= 0 ? r[colIdx.name] : "",
            CATEGORY:     colIdx.category >= 0 ? r[colIdx.category] : undefined,
            GENDER:       colIdx.gender >= 0 ? r[colIdx.gender] : undefined,
            SIZE:         colIdx.size >= 0 ? r[colIdx.size] : undefined,
            UOM:          colIdx.uom >= 0 ? r[colIdx.uom] : undefined,
            DISTRIBUTION: colIdx.distribution >= 0 ? r[colIdx.distribution] : undefined,
            OTHERS:       colIdx.others >= 0 ? r[colIdx.others] : undefined,
            "Z VALUE":    colIdx.zValue >= 0 ? r[colIdx.zValue] : undefined,
            "LEAD TIME":  colIdx.leadTime >= 0 ? r[colIdx.leadTime] : undefined,
        };

        const parsed = FGImportRowSchema.safeParse(rowObj);
        if (!parsed.success) {
            previewRows.push({
                sku: rowObj.SKU ?? "",
                name: rowObj.NAME ?? "",
                gender: "UNISEX",
                size: 0,
                category: null,
                uom: null,
                distribution_percentage: 0,
                safety_percentage: 0,
                is_others: undefined,
                z_value: null,
                lead_time: null,
                slug: rowObj.SLUG?.trim() || null,
                errors: parsed.error.issues.map((iss) => iss.message),
                warnings: [],
            });
            continue;
        }
        const data = parsed.data;
        previewRows.push({
            sku: data.SKU,
            name: data.NAME,
            gender: data.GENDER,
            size: data.SIZE,
            category: data.CATEGORY ?? null,
            uom: data.UOM ?? null,
            distribution_percentage: data.DISTRIBUTION ?? 0,
            safety_percentage: data.SAFETY ?? 0,
            is_others: data.OTHERS,
            z_value: data["Z VALUE"] ?? null,
            lead_time: data["LEAD TIME"] ?? null,
            slug: data.SLUG?.trim() || null,
            errors: [],
            warnings: [],
        });
    }

    await annotateRows(previewRows.filter((r) => r.errors.length === 0));

    // Count AFTER the matrix: it can add errors.
    const totalCount = previewRows.length;
    const validCount = previewRows.filter((r) => r.errors.length === 0).length;

    const importId = crypto.randomUUID();
    const result: ResponseFGImportPreviewDTO = {
        import_id: importId,
        total: totalCount,
        valid: validCount,
        invalid: totalCount - validCount,
        rows: previewRows,
        createdAt: Date.now(),
    };

    await ImportCacheService.save(PREFIX, importId, result, ownerEmail, 300);
    return result;
};

/**
 * The item matrix of the preview (no lock; the worker decides again under the item lock with the actor's
 * keys): a slug matches the FG menu (canonical, then FG legacy slug); without a slug the SKU matches any
 * item. The SKU of a matched item never changes through FG import (IM1a); a general item is refused (AB18).
 */
const annotateRows = async (validRows: FGImportPreviewRow[]): Promise<void> => {
    if (validRows.length === 0) return;
    const idOf = await matchImportRows(prisma, validRows, "FG");
    const targets = await readImportTargets(prisma, validRows.flatMap((row) => idOf(row) ?? []));
    const skuOwners = await matchImportRows(prisma, validRows.map((row) => ({ slug: null, sku: row.sku })), "FG");
    const registered = await readRegisteredSkus(prisma, validRows.filter((row) => !idOf(row)).map((row) => row.sku));

    for (const pr of validRows) {
        const id = idOf(pr);
        const target = id ? targets.get(id) : undefined;
        if (pr.slug && !target) {
            pr.errors.push("SLUG tidak dikenal. Hapus nilai SLUG di baris ini lalu upload ulang — sistem akan match by SKU.");
            continue;
        }
        if (target && target.sku !== pr.sku) {
            const owner = skuOwners({ slug: null, sku: pr.sku });
            pr.errors.push(owner && owner !== target.id ? "SKU sudah dipakai barang lain" : `SKU tidak boleh diubah dari ${target.sku} ke ${pr.sku}`);
            continue;
        }
        if (!target && registered.has(pr.sku)) {
            pr.errors.push(IMPORT_ROW_MESSAGE.skuTaken);
            continue;
        }
        const decision = decideImportRow("FG", target, "update");
        if (decision.kind === "error") {
            pr.errors.push(decision.reason);
            continue;
        }
        if (decision.kind === "create") pr.warnings.push("SKU baru — akan di-create");
        else if (decision.kind === "update") {
            // A slug match is the exact row of an export: no warning, as before.
            if (!pr.slug) pr.warnings.push("SKU sudah ada — akan di-update");
            if (decision.addRole) pr.warnings.push("Barang belum punya peran FG — peran FG akan ditambahkan");
            if (decision.revive) pr.warnings.push("Barang di trash — akan di-restore saat mode update");
        }
    }

    // Two rows with other keys that write one SKU would collide at execute.
    const keysBySku = new Map<string, Set<string>>();
    for (const pr of validRows) {
        const keys = keysBySku.get(pr.sku) ?? new Set<string>();
        keys.add(pr.slug ?? pr.sku);
        keysBySku.set(pr.sku, keys);
    }
    for (const pr of validRows) {
        if ((keysBySku.get(pr.sku)?.size ?? 0) > 1 && !pr.errors.includes(SKU_DUPLICATE)) pr.errors.push(SKU_DUPLICATE);
    }
};

export const getPreview = async (importId: string, requesterEmail: string): Promise<ResponseFGImportPreviewDTO> => {
    const cache = await ImportCacheService.get<ResponseFGImportPreviewDTO>(PREFIX, importId, requesterEmail);
    if (!cache) {
        throw new NotFoundError("Sesi import tidak ditemukan atau sudah kadaluwarsa");
    }
    return cache;
};

/** `actorKeys`: the keys of ITEM_IMPORT_ACTOR_KEYS the actor holds; the worker checks each row with them (IM5). */
export const execute = async (
    importId: string,
    mode: "skip" | "update",
    actorEmail: string,
    actorKeys: readonly ImportActorKey[] = [],
): Promise<ResponseEnqueueFGImportDTO> => {
    const lockKey = `${PREFIX}:lock:${importId}`;
    const locked = await redisClient.set(lockKey, "1", "EX", 1800, "NX");
    if (!locked) {
        throw new ConflictError("Proses import sedang berjalan");
    }

    try {
        const cache = await ImportCacheService.get<ResponseFGImportPreviewDTO>(PREFIX, importId, actorEmail);
        if (!cache || cache.valid <= 0) {
            throw new BadRequestError("Data preview tidak valid atau sudah kadaluwarsa");
        }

        await enqueueFGImport(importId, mode, actorEmail, actorKeys);

        return {
            import_id: importId,
            jobId: importId,
            state: "queued",
        };
    } catch (err) {
        await redisClient.del(lockKey);
        throw err;
    }
};

export const getStatus = async (importId: string, requesterEmail: string): Promise<ResponseFGImportStatusDTO> => {
    const job = await fgImportQueue.getJob(importId);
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
