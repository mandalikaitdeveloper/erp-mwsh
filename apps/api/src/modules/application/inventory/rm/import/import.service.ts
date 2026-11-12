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
import { normalizeSlug } from "../../../../../lib/utils/normalize-slug.js";
import { PAIR_UNIT_LOCKED_OTHERS_MESSAGE, PAIR_UNIT_LOCKED_UNIT_MESSAGE } from "../../shared/pair-invariant.shared.js";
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

export const preview = async (buffer: Buffer, ownerEmail: string): Promise<ResponseRMImportPreviewDTO> => {
    const rawRows = ParseCSV(buffer);
    if (rawRows.length <= 1) {
        throw new BadRequestError("File kosong atau hanya berisi header");
    }

    const headers = rawRows[0]!.map((h) => h.toUpperCase().trim());
    const requiredKeys = [
        RM_IMPORT_HEADERS.barcode,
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
        barcode:  headers.indexOf(RM_IMPORT_HEADERS.barcode),
        name:     headers.indexOf(RM_IMPORT_HEADERS.name),
        category: headers.indexOf(RM_IMPORT_HEADERS.category),
        unit:     headers.indexOf(RM_IMPORT_HEADERS.unit),
        moq:      headers.indexOf(RM_IMPORT_HEADERS.moq),
        minStock: headers.indexOf(RM_IMPORT_HEADERS.minStock),
        leadTime: headers.indexOf(RM_IMPORT_HEADERS.leadTime),
        supplier: headers.indexOf(RM_IMPORT_HEADERS.supplier),
        price:    headers.indexOf(RM_IMPORT_HEADERS.price),
        others: headers.indexOf(RM_IMPORT_HEADERS.others),
        zValue: headers.indexOf(RM_IMPORT_HEADERS.zValue),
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
            [RM_IMPORT_HEADERS.barcode]:  colIdx.barcode  >= 0 ? r[colIdx.barcode]  : "",
            [RM_IMPORT_HEADERS.name]:     colIdx.name     >= 0 ? r[colIdx.name]     : "",
            [RM_IMPORT_HEADERS.category]: colIdx.category >= 0 ? r[colIdx.category] : "",
            [RM_IMPORT_HEADERS.unit]:     colIdx.unit     >= 0 ? r[colIdx.unit]     : "",
            [RM_IMPORT_HEADERS.moq]:      colIdx.moq      >= 0 ? r[colIdx.moq]      : undefined,
            [RM_IMPORT_HEADERS.minStock]: colIdx.minStock >= 0 ? r[colIdx.minStock] : undefined,
            [RM_IMPORT_HEADERS.leadTime]: colIdx.leadTime >= 0 ? r[colIdx.leadTime] : undefined,
            [RM_IMPORT_HEADERS.supplier]: colIdx.supplier >= 0 ? r[colIdx.supplier] : undefined,
            [RM_IMPORT_HEADERS.price]:    colIdx.price    >= 0 ? r[colIdx.price]    : undefined,
            [RM_IMPORT_HEADERS.others]: colIdx.others >= 0 ? r[colIdx.others] : undefined,
            [RM_IMPORT_HEADERS.zValue]: colIdx.zValue >= 0 ? r[colIdx.zValue] : undefined,
        };

        const parsed = RMImportRowSchema.safeParse(rowObj);
        const errors: string[] = [];

        if (!parsed.success) {
            errors.push(...parsed.error.issues.map((iss) => iss.message));
            previewRows.push({
                slug:      rowObj[RM_IMPORT_HEADERS.slug]?.trim() || null,
                barcode:   rowObj[RM_IMPORT_HEADERS.barcode]  ?? "",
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
                errors,
                warnings:  [],
            });
        } else {
            const data = parsed.data;
            previewRows.push({
                // "" (empty cell) must mean "no value" — `??` would keep it and
                // send "" into the supplier/slug DB validation below
                slug:      data[RM_IMPORT_HEADERS.slug]?.trim() || null,
                barcode:   data[RM_IMPORT_HEADERS.barcode],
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
    }

    // Batch-validate supplier codes against DB
    const codesInFile = [
        ...new Set(
            previewRows
                .filter((r) => r.supplier != null)
                .map((r) => r.supplier!)
        ),
    ];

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

    // ── 6-case identity matrix ────────────────────────────────────────────────
    const validForMatrix = previewRows.filter((r) => r.errors.length === 0);
    const slugSet    = new Set(
        validForMatrix.map((r) => r.slug).filter((s): s is string => !!s),
    );
    const barcodeSet = new Set(validForMatrix.map((r) => r.barcode));

    if (slugSet.size > 0 || barcodeSet.size > 0) {
        type ExistingRM = {
            id: string; slug: string; barcode: string | null; deleted_at: Date | null;
            paired_fg: { unit: { slug: string } | null } | null;
        };
        const existing = await prisma.rawMaterial.findMany({
            where: {
                OR: [
                    ...(slugSet.size    > 0 ? [{ slug:    { in: Array.from(slugSet)    } }] : []),
                    ...(barcodeSet.size > 0 ? [{ barcode: { in: Array.from(barcodeSet) } }] : []),
                ],
            },
            select: { id: true, slug: true, barcode: true, deleted_at: true, paired_fg: { select: { unit: { select: { slug: true } } } } },
        });
        const bySlug    = new Map<string, ExistingRM>(existing.map((rm) => [rm.slug, rm]));
        const byBarcode = new Map<string, ExistingRM>(
            existing
                .filter((rm): rm is ExistingRM & { barcode: string } => rm.barcode !== null)
                .map((rm) => [rm.barcode!, rm]),
        );

        for (const pr of validForMatrix) {
            if (pr.slug) {
                const target = bySlug.get(pr.slug);
                if (!target) {
                    // Case 6: SLUG tidak dikenal
                    pr.errors.push(
                        "SLUG tidak dikenal. Hapus nilai SLUG di baris ini lalu upload ulang — sistem akan match by BARCODE.",
                    );
                    continue;
                }
                if (target.barcode !== pr.barcode) {
                    const barcodeOwner = byBarcode.get(pr.barcode);
                    if (barcodeOwner && barcodeOwner.slug !== pr.slug) {
                        // Case 5: barcode ditempati RM lain
                        pr.errors.push("BARCODE sudah dipakai RM lain");
                        continue;
                    }
                    // Case 4: barcode berubah, tujuan bebas
                    pr.warnings.push(`BARCODE berubah dari ${target.barcode ?? "(kosong)"} ke ${pr.barcode}`);
                }
                // Case 3: slug valid + barcode match — no warning (fall-through)
                if (target.deleted_at) pr.warnings.push("RM di trash — akan di-restore saat mode update");
            } else {
                const barcodeOwner = byBarcode.get(pr.barcode);
                if (barcodeOwner) {
                    // Case 1: barcode ada di DB
                    pr.warnings.push("Barcode sudah ada — akan di-update");
                    if (barcodeOwner.deleted_at) pr.warnings.push("RM di trash — akan di-restore saat mode update");
                } else {
                    // Case 2: barcode baru
                    pr.warnings.push("Barcode baru — akan di-create");
                }
            }
        }

        // FG README P12: a row of a paired RM keeps the unit of its paired FG and is not Others.
        for (const pr of validForMatrix) {
            if (pr.errors.length > 0) continue;
            const pairedFg = (pr.slug ? bySlug.get(pr.slug) : byBarcode.get(pr.barcode))?.paired_fg;
            if (!pairedFg) continue;
            const fgUnitSlug = pairedFg.unit?.slug ?? null;
            if (fgUnitSlug === null || normalizeSlug(pr.unit) !== fgUnitSlug) pr.errors.push(PAIR_UNIT_LOCKED_UNIT_MESSAGE);
            if (pr.is_others === true) pr.errors.push(PAIR_UNIT_LOCKED_OTHERS_MESSAGE);
        }
    }

    // ── Intra-file BARCODE dedup ──────────────────────────────────────────────
    const barcodeCounts = new Map<string, number>();
    for (const pr of validForMatrix) {
        if (pr.errors.length > 0) continue;
        barcodeCounts.set(pr.barcode, (barcodeCounts.get(pr.barcode) ?? 0) + 1);
    }
    for (const pr of validForMatrix) {
        if (pr.errors.length > 0) continue;
        if ((barcodeCounts.get(pr.barcode) ?? 0) > 1) {
            pr.errors.push("BARCODE duplikat di file — baris lain memakai BARCODE yang sama");
        }
    }

    // Count AFTER matrix (matrix dapat mengubah errors[])
    const totalCount   = previewRows.length;
    const validCount   = previewRows.filter((r) => r.errors.length === 0).length;
    const invalidCount = totalCount - validCount;

    const importId = crypto.randomUUID();
    const result: ResponseRMImportPreviewDTO = {
        import_id: importId,
        total:     totalCount,
        valid:     validCount,
        invalid:   invalidCount,
        rows:      previewRows,
        createdAt: Date.now(),
    };

    await ImportCacheService.save(PREFIX, importId, result, ownerEmail, 300);
    return result;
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

        if (!canReadFragrance) {
            const rows = cache.rows.filter(row => row.errors.length === 0);
            for (let index = 0; index < rows.length; index += 1000) {
                const batch = rows.slice(index, index + 1000);
                const protectedMaterials = await prisma.rawMaterial.count({ where: { OR: [{ slug: { in: batch.flatMap(row => row.slug ? [row.slug] : []) } }, { barcode: { in: batch.map(row => row.barcode) } }], supplier_materials: { some: { supplier: { is_fragrance: true } } } } });
                const protectedSuppliers = await prisma.supplier.count({ where: { code: { in: batch.flatMap(row => row.supplier ? [row.supplier] : []) }, is_fragrance: true } });
                if (protectedMaterials || protectedSuppliers) throw new ForbiddenError("Tidak memiliki akses untuk mengubah material ini.");
            }
        }
        await enqueueRMImport(importId, mode, actorEmail, canReadFragrance);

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
