import prisma from "../../../../../config/prisma.js";
import { redisClient } from "../../../../../config/redis.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import { ParseCSV } from "../../../../../lib/csv.js";
import {
    BadRequestError,
    NotFoundError,
    ConflictError,
    PayloadTooLargeError,
    ForbiddenError,
} from "../../../../../lib/errors.js";
import { enqueueRMImport, rmImportQueue } from "./queue/rm-import.queue.js";
import {
    IMPORT_ROW_MESSAGE,
    decideImportRow,
    matchImportRows,
    normalizeSkuHeader,
    readFragranceLinkedItems,
    readImportTargets,
    readRegisteredSkus,
    type ImportActorKey,
} from "../../shared/item-import.shared.js";
import {
    RM_IMPORT_HEADERS,
    RMImportRowSchema,
    type RMImportPreviewRow,
    type ResponseRMImportPreviewDTO,
    type ResponseEnqueueRMImportDTO,
    type ResponseRMImportStatusDTO,
    type ImportJobState,
} from "./import.schema.js";

const PREFIX = "rm:import";
export const IMPORT_MAX_ROWS = 10_000;

const SKU_DUPLICATE = "SKU duplikat di file — baris lain memakai SKU yang sama";

export const preview = async (buffer: Buffer, ownerEmail: string): Promise<ResponseRMImportPreviewDTO> => {
    const rawRows = ParseCSV(buffer);
    if (rawRows.length <= 1) {
        throw new BadRequestError("File kosong atau hanya berisi header");
    }

    // IM1b: "SKU", or the old header "BARCODE" as its alias.
    const headers = normalizeSkuHeader(rawRows[0]!.map((h) => h.toUpperCase().trim()));
    const requiredKeys = [
        RM_IMPORT_HEADERS.sku,
        RM_IMPORT_HEADERS.name,
        RM_IMPORT_HEADERS.category,
        RM_IMPORT_HEADERS.unit,
    ];
    for (const key of requiredKeys) {
        if (!headers.includes(key)) {
            throw new BadRequestError(`Header wajib '${key}' tidak ditemukan`);
        }
    }

    const colIdx = {
        slug:     headers.indexOf(RM_IMPORT_HEADERS.slug),
        sku:      headers.indexOf(RM_IMPORT_HEADERS.sku),
        name:     headers.indexOf(RM_IMPORT_HEADERS.name),
        category: headers.indexOf(RM_IMPORT_HEADERS.category),
        unit:     headers.indexOf(RM_IMPORT_HEADERS.unit),
        moq:      headers.indexOf(RM_IMPORT_HEADERS.moq),
        minStock: headers.indexOf(RM_IMPORT_HEADERS.minStock),
        leadTime: headers.indexOf(RM_IMPORT_HEADERS.leadTime),
        supplier: headers.indexOf(RM_IMPORT_HEADERS.supplier),
        price:    headers.indexOf(RM_IMPORT_HEADERS.price),
        others:   headers.indexOf(RM_IMPORT_HEADERS.others),
        zValue:   headers.indexOf(RM_IMPORT_HEADERS.zValue),
    };

    const dataRows = rawRows.slice(1);
    if (dataRows.length > IMPORT_MAX_ROWS) {
        throw new PayloadTooLargeError(`Maksimal data import adalah ${IMPORT_MAX_ROWS} baris`);
    }

    const previewRows: RMImportPreviewRow[] = [];

    for (const r of dataRows) {
        if (r.every((c) => !c.trim())) continue;

        const rowObj = {
            [RM_IMPORT_HEADERS.slug]:     colIdx.slug     >= 0 ? r[colIdx.slug]     : undefined,
            [RM_IMPORT_HEADERS.sku]:      colIdx.sku      >= 0 ? r[colIdx.sku]      : "",
            [RM_IMPORT_HEADERS.name]:     colIdx.name     >= 0 ? r[colIdx.name]     : "",
            [RM_IMPORT_HEADERS.category]: colIdx.category >= 0 ? r[colIdx.category] : "",
            [RM_IMPORT_HEADERS.unit]:     colIdx.unit     >= 0 ? r[colIdx.unit]     : "",
            [RM_IMPORT_HEADERS.moq]:      colIdx.moq      >= 0 ? r[colIdx.moq]      : undefined,
            [RM_IMPORT_HEADERS.minStock]: colIdx.minStock >= 0 ? r[colIdx.minStock] : undefined,
            [RM_IMPORT_HEADERS.leadTime]: colIdx.leadTime >= 0 ? r[colIdx.leadTime] : undefined,
            [RM_IMPORT_HEADERS.supplier]: colIdx.supplier >= 0 ? r[colIdx.supplier] : undefined,
            [RM_IMPORT_HEADERS.price]:    colIdx.price    >= 0 ? r[colIdx.price]    : undefined,
            [RM_IMPORT_HEADERS.others]:   colIdx.others   >= 0 ? r[colIdx.others]   : undefined,
            [RM_IMPORT_HEADERS.zValue]:   colIdx.zValue   >= 0 ? r[colIdx.zValue]   : undefined,
        };

        const parsed = RMImportRowSchema.safeParse(rowObj);
        if (!parsed.success) {
            previewRows.push({
                slug:      rowObj[RM_IMPORT_HEADERS.slug]?.trim() || null,
                sku:       rowObj[RM_IMPORT_HEADERS.sku]      ?? "",
                name:      rowObj[RM_IMPORT_HEADERS.name]     ?? "",
                category:  rowObj[RM_IMPORT_HEADERS.category] ?? "",
                unit:      rowObj[RM_IMPORT_HEADERS.unit]     ?? "",
                min_buy:   0,
                min_stock: 0,
                lead_time: 0,
                supplier:  rowObj[RM_IMPORT_HEADERS.supplier] || null,
                price:     0,
                is_others: undefined,
                z_value:   undefined,
                errors:    parsed.error.issues.map((iss) => iss.message),
                warnings:  [],
            });
            continue;
        }
        const data = parsed.data;
        previewRows.push({
            // "" (empty cell) must mean "no value" — `??` would keep it and
            // send "" into the supplier/slug DB validation below
            slug:      data[RM_IMPORT_HEADERS.slug]?.trim() || null,
            sku:       data[RM_IMPORT_HEADERS.sku],
            name:      data[RM_IMPORT_HEADERS.name],
            category:  data[RM_IMPORT_HEADERS.category],
            unit:      data[RM_IMPORT_HEADERS.unit],
            min_buy:   data[RM_IMPORT_HEADERS.moq],
            min_stock: data[RM_IMPORT_HEADERS.minStock],
            lead_time: data[RM_IMPORT_HEADERS.leadTime],
            supplier:  data[RM_IMPORT_HEADERS.supplier] || null,
            price:     data[RM_IMPORT_HEADERS.price],
            is_others: data[RM_IMPORT_HEADERS.others],
            z_value:   data[RM_IMPORT_HEADERS.zValue],
            errors:    [],
            warnings:  [],
        });
    }

    // Batch-validate supplier codes against DB
    const codesInFile = [...new Set(previewRows.flatMap((r) => (r.supplier != null ? [r.supplier] : [])))];
    if (codesInFile.length > 0) {
        const found = await prisma.supplier.findMany({
            where:  { code: { in: codesInFile } },
            select: { code: true, deleted_at: true },
        });
        const activeSet  = new Set(found.filter((s) => s.deleted_at === null).map((s) => s.code));
        const deletedSet = new Set(found.filter((s) => s.deleted_at !== null).map((s) => s.code));

        for (const row of previewRows) {
            if (row.supplier == null) continue;
            if (deletedSet.has(row.supplier)) {
                row.errors.push(`Supplier code "${row.supplier}" sudah dihapus, restore dulu via halaman Supplier`);
            } else if (!activeSet.has(row.supplier)) {
                row.errors.push(`Supplier code "${row.supplier}" tidak ditemukan di sistem`);
            }
        }
    }

    await annotateRows(previewRows.filter((r) => r.errors.length === 0));

    // Count AFTER matrix (matrix dapat mengubah errors[])
    const totalCount   = previewRows.length;
    const validCount   = previewRows.filter((r) => r.errors.length === 0).length;

    const importId = crypto.randomUUID();
    const result: ResponseRMImportPreviewDTO = {
        import_id: importId,
        total:     totalCount,
        valid:     validCount,
        invalid:   totalCount - validCount,
        rows:      previewRows,
        createdAt: Date.now(),
    };

    await ImportCacheService.save(PREFIX, importId, result, ownerEmail, 300);
    return result;
};

/**
 * The item matrix of the preview (no lock; the worker decides again under the item lock with the actor's
 * keys). A slug matches the RM menu (canonical, then RM legacy slug); without a slug the SKU matches any
 * item. A slug row may change the SKU only while the item never had the FG role (IM1a) and the new SKU is
 * not reserved (IM1). A general item is refused (AB18).
 */
const annotateRows = async (validRows: RMImportPreviewRow[]): Promise<void> => {
    if (validRows.length === 0) return;
    const idOf = await matchImportRows(prisma, validRows, "RM");
    const targets = await readImportTargets(prisma, validRows.flatMap((row) => idOf(row) ?? []));
    const skuOwners = await matchImportRows(prisma, validRows.map((row) => ({ slug: null, sku: row.sku })), "RM");
    const registered = await readRegisteredSkus(prisma, validRows.map((row) => row.sku));

    for (const pr of validRows) {
        const id = idOf(pr);
        const target = id ? targets.get(id) : undefined;
        if (pr.slug && !target) {
            pr.errors.push("SLUG tidak dikenal. Hapus nilai SLUG di baris ini lalu upload ulang — sistem akan match by SKU.");
            continue;
        }
        if (target && target.sku !== pr.sku) {
            const owner = skuOwners({ slug: null, sku: pr.sku });
            if (owner && owner !== target.id) pr.errors.push("SKU sudah dipakai barang lain");
            else if (target.fg_row) pr.errors.push(IMPORT_ROW_MESSAGE.skuLocked);
            else if (registered.has(pr.sku)) pr.errors.push(IMPORT_ROW_MESSAGE.skuTaken);
            else pr.warnings.push(`SKU berubah dari ${target.sku} ke ${pr.sku}`);
            if (pr.errors.length > 0) continue;
        }
        if (!target && registered.has(pr.sku)) {
            pr.errors.push(IMPORT_ROW_MESSAGE.skuTaken);
            continue;
        }
        const decision = decideImportRow("RM", target, "update");
        if (decision.kind === "error") {
            pr.errors.push(decision.reason);
            continue;
        }
        if (decision.kind === "create") pr.warnings.push("SKU baru — akan di-create");
        else if (decision.kind === "update") {
            // A slug match is the exact row of an export: no warning, as before.
            if (!pr.slug) pr.warnings.push("SKU sudah ada — akan di-update");
            if (decision.addRole) pr.warnings.push("Barang belum punya peran RM — peran RM akan ditambahkan");
            if (decision.revive) pr.warnings.push("Barang di trash — akan di-restore saat mode update");
        }
    }

    // Intra-file SKU dedup
    const skuCounts = new Map<string, number>();
    for (const pr of validRows) {
        if (pr.errors.length > 0) continue;
        skuCounts.set(pr.sku, (skuCounts.get(pr.sku) ?? 0) + 1);
    }
    for (const pr of validRows) {
        if (pr.errors.length === 0 && (skuCounts.get(pr.sku) ?? 0) > 1) pr.errors.push(SKU_DUPLICATE);
    }
};

export const getPreview = async (importId: string, requesterEmail: string): Promise<ResponseRMImportPreviewDTO> => {
    const cache = await ImportCacheService.get<ResponseRMImportPreviewDTO>(PREFIX, importId, requesterEmail);
    if (!cache) {
        throw new NotFoundError("Sesi import tidak ditemukan atau sudah kadaluwarsa");
    }
    return cache;
};

export const execute = async (
    importId: string,
    mode: "skip" | "update",
    actorEmail: string,
    canReadFragrance = true,
    canWriteForecast = true,
    actorKeys: readonly ImportActorKey[] = [],
): Promise<ResponseEnqueueRMImportDTO> => {
    const lockKey = `${PREFIX}:lock:${importId}`;
    // Lock TTL 1800s: worker can run up to 30 min; lock released explicitly on completion/failure.
    const locked = await redisClient.set(lockKey, "1", "EX", 1800, "NX");
    if (!locked) {
        throw new ConflictError("Proses import sedang berjalan");
    }

    try {
        const cache = await ImportCacheService.get<ResponseRMImportPreviewDTO>(PREFIX, importId, actorEmail);
        if (!cache || cache.valid <= 0) {
            throw new BadRequestError("Data preview tidak valid atau sudah kadaluwarsa");
        }

        if (!canWriteForecast && cache.rows.some(row => row.errors.length === 0 && row.z_value != null)) {
            throw new ForbiddenError("Akses ditolak: perubahan Z-value membutuhkan permission inventory:rm-forecast:write");
        }

        // IM19: early refusal; the worker checks every row again under the item lock.
        if (!canReadFragrance) {
            const rows = cache.rows.filter(row => row.errors.length === 0);
            for (let index = 0; index < rows.length; index += 1000) {
                const batch = rows.slice(index, index + 1000);
                const idOf = await matchImportRows(prisma, batch, "RM");
                const linked = await readFragranceLinkedItems(prisma, batch.flatMap((row) => idOf(row) ?? []));
                const protectedSuppliers = await prisma.supplier.count({ where: { code: { in: batch.flatMap(row => row.supplier ? [row.supplier] : []) }, is_fragrance: true } });
                if (linked.size > 0 || protectedSuppliers) throw new ForbiddenError("Tidak memiliki akses untuk mengubah material ini.");
            }
        }
        await enqueueRMImport(importId, mode, actorEmail, canReadFragrance, actorKeys);

        return {
            import_id: importId,
            jobId:     importId,
            state:     "queued",
        };
    } catch (err) {
        await redisClient.del(lockKey);
        throw err;
    }
};

export const getStatus = async (importId: string, requesterEmail: string): Promise<ResponseRMImportStatusDTO> => {
    const job = await rmImportQueue.getJob(importId);
    if (!job || job.data.actorEmail !== requesterEmail) {
        throw new NotFoundError("Job import tidak ditemukan");
    }

    const state        = (await job.getState()) as ImportJobState;
    const progress     = Number(job.progress ?? 0);
    const result       = job.returnvalue;
    const failedReason = job.failedReason;
    const attemptsMade = job.attemptsMade;

    return {
        import_id: importId,
        state,
        progress,
        ...(result        && { result }),
        ...(failedReason  && { failedReason }),
        ...(attemptsMade !== undefined && { attemptsMade }),
    };
};
