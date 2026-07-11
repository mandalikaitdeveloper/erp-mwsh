import { prisma } from "../../../../../config/prisma.js";
import { redisClient } from "../../../../../config/redis.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import { ParseCSV } from "../../../../../lib/csv.js";
import {
    BadRequestError,
    NotFoundError,
    ConflictError,
    PayloadTooLargeError,
} from "../../../../../lib/errors.js";
import {
    enqueueSupplierFragranceImport,
    supplierFragranceImportQueue,
} from "./queue/supplier-fragrance-import.queue.js";
import {
    SUPPLIER_IMPORT_HEADERS,
    SupplierImportRowSchema,
    type SupplierImportPreviewRow,
    type ResponseSupplierImportPreviewDTO,
    type ResponseEnqueueSupplierImportDTO,
    type ResponseSupplierImportStatusDTO,
    type ImportMode,
    type ImportJobState,
} from "./import.schema.js";
import { normalizeSlug } from "../../../../../lib/utils/normalize-slug.js";

const PREFIX = "supplier:fragrance:import";
export const IMPORT_MAX_ROWS = 10_000;

export const preview = async (buffer: Buffer, ownerEmail: string): Promise<ResponseSupplierImportPreviewDTO> => {
    const rawRows = ParseCSV(buffer);
    if (rawRows.length <= 1) {
        throw new BadRequestError("File kosong atau hanya berisi header");
    }

    const headers = rawRows[0]!.map((h) => h.toUpperCase().trim());
    if (!headers.includes(SUPPLIER_IMPORT_HEADERS.name)) {
        throw new BadRequestError("Header wajib 'NAME' tidak ditemukan");
    }

    const colIdx = {
        slug:      headers.indexOf(SUPPLIER_IMPORT_HEADERS.slug),
        code:      headers.indexOf(SUPPLIER_IMPORT_HEADERS.code),
        name:      headers.indexOf(SUPPLIER_IMPORT_HEADERS.name),
        country:   headers.indexOf(SUPPLIER_IMPORT_HEADERS.country),
        phone:     headers.indexOf(SUPPLIER_IMPORT_HEADERS.phone),
        currency:  headers.indexOf(SUPPLIER_IMPORT_HEADERS.currency),
        source:    headers.indexOf(SUPPLIER_IMPORT_HEADERS.source),
        addresses: headers.indexOf(SUPPLIER_IMPORT_HEADERS.addresses),
    };

    const dataRows = rawRows.slice(1);
    if (dataRows.length > IMPORT_MAX_ROWS) {
        throw new PayloadTooLargeError(`Maksimal data import adalah ${IMPORT_MAX_ROWS} baris`);
    }

    const previewRows: SupplierImportPreviewRow[] = [];

    for (const r of dataRows) {
        if (r.every((c) => !c.trim())) continue;

        const rowObj = {
            [SUPPLIER_IMPORT_HEADERS.slug]:      colIdx.slug      >= 0 ? r[colIdx.slug]      : undefined,
            [SUPPLIER_IMPORT_HEADERS.code]:      colIdx.code      >= 0 ? r[colIdx.code]      : undefined,
            [SUPPLIER_IMPORT_HEADERS.name]:      colIdx.name      >= 0 ? r[colIdx.name]      : "",
            [SUPPLIER_IMPORT_HEADERS.country]:   colIdx.country   >= 0 ? r[colIdx.country]   : undefined,
            [SUPPLIER_IMPORT_HEADERS.phone]:     colIdx.phone     >= 0 ? r[colIdx.phone]     : undefined,
            [SUPPLIER_IMPORT_HEADERS.currency]:  colIdx.currency  >= 0 ? r[colIdx.currency]  : undefined,
            [SUPPLIER_IMPORT_HEADERS.source]:    colIdx.source    >= 0 ? r[colIdx.source]    : undefined,
            [SUPPLIER_IMPORT_HEADERS.addresses]: colIdx.addresses  >= 0 ? r[colIdx.addresses]  : undefined,
        };

        const parsed = SupplierImportRowSchema.safeParse(rowObj);
        const errors: string[] = [];

        if (!parsed.success) {
            errors.push(...parsed.error.issues.map((iss) => iss.message));
            previewRows.push({
                slug:      rowObj[SUPPLIER_IMPORT_HEADERS.slug]      || null,
                code:      rowObj[SUPPLIER_IMPORT_HEADERS.code]      || null,
                name:      rowObj[SUPPLIER_IMPORT_HEADERS.name]      ?? "",
                country:   rowObj[SUPPLIER_IMPORT_HEADERS.country]   || null,
                phone:     rowObj[SUPPLIER_IMPORT_HEADERS.phone]     || null,
                currency:  "IDR",
                source:    "LOCAL",
                addresses: rowObj[SUPPLIER_IMPORT_HEADERS.addresses] || null,
                errors,
                warnings:  [],
            });
        } else {
            const data = parsed.data;
            previewRows.push({
                slug:      data[SUPPLIER_IMPORT_HEADERS.slug]      ?? null,
                code:      data[SUPPLIER_IMPORT_HEADERS.code]      ?? null,
                name:      data[SUPPLIER_IMPORT_HEADERS.name],
                country:   data[SUPPLIER_IMPORT_HEADERS.country]   ?? null,
                phone:     data[SUPPLIER_IMPORT_HEADERS.phone]     ?? null,
                currency:  data[SUPPLIER_IMPORT_HEADERS.currency]  ?? "IDR",
                source:    data[SUPPLIER_IMPORT_HEADERS.source]    ?? "LOCAL",
                addresses: data[SUPPLIER_IMPORT_HEADERS.addresses] ?? null,
                errors:    [],
                warnings:  [],
            });
        }
    }

    // In-file duplicate detection
    const seenSlugs = new Set<string>();
    const seenPhones = new Set<string>();

    for (const row of previewRows) {
        if (row.slug) {
            const lowerSlug = row.slug.toLowerCase();
            if (seenSlugs.has(lowerSlug)) {
                row.errors.push("Slug duplikat di dalam file import ini");
            } else {
                seenSlugs.add(lowerSlug);
            }
        }
        if (row.phone) {
            if (seenPhones.has(row.phone)) {
                row.errors.push("Nomor telepon duplikat di dalam file import ini");
            } else {
                seenPhones.add(row.phone);
            }
        }
    }

    // DB validation for existing fragrance phones with different slug
    const phonesInFile = [
        ...new Set(
            previewRows
                .filter((r) => r.phone != null && r.errors.length === 0)
                .map((r) => r.phone!)
        ),
    ];

    if (phonesInFile.length > 0) {
        const existingSuppliers = await prisma.supplier.findMany({
            where: {
                phone: { in: phonesInFile },
                is_fragrance: true,
                deleted_at: null,
            },
            select: { phone: true, slug: true },
        });
        const phoneToSlugMap = new Map<string, string>();
        for (const s of existingSuppliers) {
            if (s.phone) phoneToSlugMap.set(s.phone, s.slug);
        }

        for (const row of previewRows) {
            if (!row.phone) continue;
            const existingSlug = phoneToSlugMap.get(row.phone);
            if (existingSlug && existingSlug !== row.slug) {
                row.errors.push(`Nomor telepon sudah digunakan oleh supplier fragrance lain (${existingSlug})`);
            }
        }
    }

    // ── DB slug matrix ────────────────────────────────────────────────────────
    const allSlugsFromFile = [
        ...new Set(
            previewRows
                .filter((r) => r.errors.length === 0 && r.slug)
                .map((r) => r.slug!.toLowerCase()),
        ),
    ];
    const rowsWithoutSlug = previewRows.filter((r) => r.errors.length === 0 && !r.slug);
    const allDerivedSlugs = [...new Set(rowsWithoutSlug.map((r) => normalizeSlug(r.name)))];
    const codesForNewRows = [...new Set(rowsWithoutSlug.filter((r) => r.code).map((r) => r.code!))];

    type ExistingRow = { slug: string; deleted_at: Date | null };
    const [existingBySlugs, existingByDerived, existingCodes] = await Promise.all([
        allSlugsFromFile.length > 0
            ? prisma.supplier.findMany({
                  where:  { slug: { in: allSlugsFromFile }, is_fragrance: true },
                  select: { slug: true, deleted_at: true },
              })
            : ([] as ExistingRow[]),
        allDerivedSlugs.length > 0
            ? prisma.supplier.findMany({
                  where:  { slug: { in: allDerivedSlugs }, is_fragrance: true },
                  select: { slug: true, deleted_at: true },
              })
            : ([] as ExistingRow[]),
        codesForNewRows.length > 0
            ? prisma.supplier.findMany({
                  where:  { code: { in: codesForNewRows }, is_fragrance: true },
                  select: { code: true },
              })
            : ([] as { code: string }[]),
    ]);

    const slugInDB     = new Map(existingBySlugs.map((s) => [s.slug.toLowerCase(), s]));
    const derivedInDB  = new Map(existingByDerived.map((s) => [s.slug.toLowerCase(), s]));
    const codesTakenDB = new Set(existingCodes.map((s) => s.code));

    for (const row of previewRows) {
        if (row.errors.length > 0) continue;

        if (row.slug) {
            const found = slugInDB.get(row.slug.toLowerCase());
            if (!found) {
                row.errors.push(
                    "SLUG tidak dikenal. Hapus nilai SLUG di baris ini lalu upload ulang — " +
                    "sistem akan match by NAME. Slug benar dari DB otomatis dipakai saat " +
                    "export & sheet sync berikutnya.",
                );
            } else if (found.deleted_at !== null) {
                row.warnings.push("Supplier di trash — akan di-restore saat mode update");
            }
        } else {
            const derivedSlug = normalizeSlug(row.name);
            const found = derivedInDB.get(derivedSlug.toLowerCase());
            if (!found) {
                row.warnings.push("Supplier baru — akan di-create");
                if (row.code && codesTakenDB.has(row.code)) {
                    row.errors.push("CODE sudah digunakan supplier lain");
                }
            } else {
                row.warnings.push("Supplier akan di-update");
                if (found.deleted_at !== null) {
                    row.warnings.push("Supplier di trash — akan di-restore saat mode update");
                }
            }
        }
    }
    // ── end DB slug matrix ─────────────────────────────────────────────────────

    const totalCount   = previewRows.length;
    const validCount   = previewRows.filter((r) => r.errors.length === 0).length;
    const invalidCount = totalCount - validCount;

    const importId = crypto.randomUUID();
    const result: ResponseSupplierImportPreviewDTO = {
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

export const getPreview = async (importId: string, requesterEmail: string): Promise<ResponseSupplierImportPreviewDTO> => {
    const cache = await ImportCacheService.get<ResponseSupplierImportPreviewDTO>(PREFIX, importId, requesterEmail);
    if (!cache) {
        throw new NotFoundError("Sesi import tidak ditemukan atau sudah kadaluwarsa");
    }
    return cache;
};

export const execute = async (
    importId: string,
    mode: ImportMode,
    actorEmail: string,
): Promise<ResponseEnqueueSupplierImportDTO> => {
    const lockKey = `${PREFIX}:lock:${importId}`;
    const locked = await redisClient.set(lockKey, "1", "EX", 1800, "NX");
    if (!locked) {
        throw new ConflictError("Proses import sedang berjalan");
    }

    try {
        const cache = await ImportCacheService.get<ResponseSupplierImportPreviewDTO>(PREFIX, importId, actorEmail);
        if (!cache || cache.valid <= 0) {
            throw new BadRequestError("Data preview tidak valid atau sudah kadaluwarsa");
        }

        await enqueueSupplierFragranceImport(importId, mode, actorEmail);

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

export const getStatus = async (importId: string, requesterEmail: string): Promise<ResponseSupplierImportStatusDTO> => {
    const job = await supplierFragranceImportQueue.getJob(importId);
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
