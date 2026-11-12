import { redisClient } from "../../../../../config/redis.js";
import { prisma } from "../../../../../config/prisma.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import { ParseCSV } from "../../../../../lib/csv.js";
import { BadRequestError, NotFoundError, ConflictError } from "../../../../../lib/errors.js";
import { enqueueFGImport, fgImportQueue } from "./queue/import.queue.js";
import { normalizeSlug } from "../../../../../lib/utils/normalize-slug.js";
import { PAIR_UNIT_LOCKED_UNIT_MESSAGE } from "../../shared/pair-invariant.shared.js";
import {
    FGImportRowSchema,
    type FGImportPreviewRow,
    type ResponseFGImportPreviewDTO,
    type ResponseEnqueueFGImportDTO,
    type ResponseFGImportStatusDTO,
    type ImportJobState,
} from "./import.schema.js";

const PREFIX = "fg:import";

export const preview = async (buffer: Buffer, ownerEmail: string): Promise<ResponseFGImportPreviewDTO> => {
    const rawRows = ParseCSV(buffer);
    if (rawRows.length <= 1) {
        throw new BadRequestError("File kosong atau hanya berisi header");
    }

    const headers = rawRows[0]!.map((h) => h.toUpperCase().trim());
    const expectedKeys = ["CODE", "NAME", "GENDER", "SIZE"];
    for (const key of expectedKeys) {
        if (!headers.includes(key)) {
            throw new BadRequestError(`Header wajib '${key}' tidak ditemukan`);
        }
    }

    const colIdx = {
        slug:         headers.indexOf("SLUG"),
        code:         headers.indexOf("CODE"),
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

    const dataRows = rawRows.slice(1);
    const previewRows: FGImportPreviewRow[] = [];

    for (const r of dataRows) {
        if (r.every((c) => !c.trim())) continue;

        const rowObj = {
            SLUG:         colIdx.slug >= 0 ? r[colIdx.slug] : undefined,
            CODE:         colIdx.code >= 0 ? (r[colIdx.code] ?? "").replace(/^'/, "") : "",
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
        const errors: string[] = [];

        if (!parsed.success) {
            errors.push(...parsed.error.issues.map((iss) => iss.message));
            previewRows.push({
                code: rowObj.CODE ?? "",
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
                errors,
                warnings: [],
            });
        } else {
            const data = parsed.data;
            previewRows.push({
                code: data.CODE,
                name: data.NAME,
                gender: data.GENDER,
                size: data.SIZE!,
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
    }

    // --- Decision matrix: slug matching (spec §3) ---
    const validRows = previewRows.filter((r) => r.errors.length === 0);
    const slugSet = new Set(validRows.map((r) => r.slug).filter((s): s is string => !!s));
    const codeSet = new Set(validRows.map((r) => r.code));

    type ExistingFG = { id: string; slug: string; code: string; deleted_at: Date | null };
    let bySlug = new Map<string, ExistingFG>();
    let byCode = new Map<string, ExistingFG>();

    if (codeSet.size > 0 || slugSet.size > 0) {
        const existing = await prisma.finishGood.findMany({
            where: {
                OR: [
                    ...(slugSet.size > 0 ? [{ slug: { in: Array.from(slugSet) } }] : []),
                    ...(codeSet.size > 0 ? [{ code: { in: Array.from(codeSet) } }] : []),
                ],
            },
            select: { id: true, slug: true, code: true, deleted_at: true },
        });
        bySlug = new Map(existing.map((fg) => [fg.slug, fg]));
        byCode = new Map(existing.map((fg) => [fg.code, fg]));
    }

    for (const pr of validRows) {
        if (pr.slug) {
            const target = bySlug.get(pr.slug);
            if (!target) {
                // Case 6: slug tidak dikenal
                pr.errors.push(
                    "SLUG tidak dikenal. Hapus nilai SLUG di baris ini lalu upload ulang — sistem akan match by CODE. Slug benar dari DB otomatis dipakai saat export & sheet sync berikutnya.",
                );
                continue;
            }
            if (target.code !== pr.code) {
                // Case 4 or 5
                const codeOwner = byCode.get(pr.code);
                if (codeOwner && codeOwner.slug !== pr.slug) {
                    // Case 5: code dipakai FG lain
                    pr.errors.push("CODE sudah dipakai produk lain");
                    continue;
                }
                // CODE is immutable when the row is matched by its stable SLUG.
                pr.errors.push(`CODE tidak boleh diubah dari ${target.code} ke ${pr.code}`);
                continue;
            }
            // Case 3: slug valid + code match — no warning
            if (target.deleted_at) pr.warnings.push("FG di trash — akan di-restore saat mode update");
        } else {
            // SLUG kosong — jalur CODE (behavior lama)
            const codeOwner = byCode.get(pr.code);
            if (codeOwner) {
                // Case 1: code ada di DB
                pr.warnings.push("Kode sudah ada di DB — akan di-update");
                if (codeOwner.deleted_at) pr.warnings.push("FG di trash — akan di-restore saat mode update");
            } else {
                // Case 2: code baru
                pr.warnings.push("Kode baru — akan di-create");
            }
        }
    }

    // FG README P12: a row of a paired FG keeps the unit of its paired RM (one query for the file, D09).
    const matchedIds = validRows.flatMap((pr) => {
        const target = pr.slug ? bySlug.get(pr.slug) : byCode.get(pr.code);
        return target && pr.errors.length === 0 ? [target.id] : [];
    });
    if (matchedIds.length > 0) {
        const pairs = await prisma.rawMaterial.findMany({
            where: { paired_fg_id: { in: matchedIds } },
            select: { paired_fg_id: true, unit: { select: { slug: true } } },
        });
        const rmUnitByFgId = new Map(pairs.map((rm) => [rm.paired_fg_id, rm.unit?.slug ?? null]));
        for (const pr of validRows) {
            const target = pr.slug ? bySlug.get(pr.slug) : byCode.get(pr.code);
            if (!target || pr.errors.length > 0 || !rmUnitByFgId.has(target.id)) continue;
            const rmUnitSlug = rmUnitByFgId.get(target.id);
            if (!pr.uom?.trim() || rmUnitSlug === null || normalizeSlug(pr.uom) !== rmUnitSlug) pr.errors.push(PAIR_UNIT_LOCKED_UNIT_MESSAGE);
        }
    }

    // Duplikasi CODE intra-file: dedupe worker (key = slug ?? code) tidak menangkap
    // dua baris ber-key beda yang menulis CODE sama → bentrok P2002 saat eksekusi
    const keysByCode = new Map<string, Set<string>>();
    for (const pr of validRows) {
        const keys = keysByCode.get(pr.code) ?? new Set<string>();
        keys.add(pr.slug ?? pr.code);
        keysByCode.set(pr.code, keys);
    }
    for (const pr of validRows) {
        if ((keysByCode.get(pr.code)?.size ?? 0) > 1) {
            if (!pr.errors.includes("CODE duplikat di file — baris lain memakai CODE yang sama")) {
                pr.errors.push("CODE duplikat di file — baris lain memakai CODE yang sama");
            }
        }
    }

    // Count AFTER matrix (matrix can add errors → row becomes invalid)
    const totalCount = previewRows.length;
    const validCount = previewRows.filter((r) => r.errors.length === 0).length;
    const invalidCount = totalCount - validCount;

    const importId = crypto.randomUUID();
    const result: ResponseFGImportPreviewDTO = {
        import_id: importId,
        total: totalCount,
        valid: validCount,
        invalid: invalidCount,
        rows: previewRows,
        createdAt: Date.now(),
    };

    await ImportCacheService.save(PREFIX, importId, result, ownerEmail, 300);
    return result;
};

export const getPreview = async (importId: string, requesterEmail: string): Promise<ResponseFGImportPreviewDTO> => {
    const cache = await ImportCacheService.get<ResponseFGImportPreviewDTO>(PREFIX, importId, requesterEmail);
    if (!cache) {
        throw new NotFoundError("Sesi import tidak ditemukan atau sudah kadaluwarsa");
    }
    return cache;
};

export const execute = async (
    importId: string,
    mode: "skip" | "update",
    actorEmail: string,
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

        await enqueueFGImport(importId, mode, actorEmail);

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
