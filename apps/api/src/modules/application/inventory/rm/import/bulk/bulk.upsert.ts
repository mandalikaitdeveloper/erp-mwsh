import { Prisma, type PrismaClient } from "@prisma/client";
import { normalizeSlug } from "../../../../../../lib/utils/normalize-slug.js";
import { ForbiddenError } from "../../../../../../lib/errors.js";
import { SUPPLIER_CATEGORY, takeDomainLock } from "../../../../../../lib/locks.js";
import type { ImportMode, RMImportPreviewRow } from "../import.schema.js";
import { assertPairConsistent, lockPairsForImport } from "../../../shared/pair-invariant.shared.js";

export function chunkArray<T>(arr: T[], size: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < arr.length; i += size) {
        chunks.push(arr.slice(i, i + size));
    }
    return chunks;
}

type UpsertedRM = { id: string; barcode: string; op: "insert" | "update" };

type BulkDbClient = PrismaClient | Prisma.TransactionClient;

async function lockRawMaterials(db: BulkDbClient, rmIds: readonly string[]): Promise<void> {
    const sortedIds = [...new Set(rmIds)].sort();
    if (sortedIds.length === 0) return;
    await db.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM raw_materials
        WHERE id IN (${Prisma.join(sortedIds)})
        ORDER BY id
        FOR UPDATE
    `;
}

// WHY: PO's lockDraftResources locks Supplier before RM. The later multi-row
// INSERT INTO supplier_materials (bulkUpsertSupplierMaterials) implicitly takes
// a FOR KEY SHARE lock on its referenced supplier row via the FK constraint —
// if RM were locked first, that implicit lock would invert PO's order and
// deadlock against a concurrent createDraft. Lock suppliers first here too.
async function lockSuppliers(db: BulkDbClient, supplierIds: readonly number[]): Promise<void> {
    const sortedIds = [...new Set(supplierIds)].sort((a, b) => a - b);
    if (sortedIds.length === 0) return;
    await db.$queryRaw<Array<{ id: number }>>`
        SELECT id FROM suppliers
        WHERE id IN (${Prisma.join(sortedIds)})
        ORDER BY id
        FOR UPDATE
    `;
}

async function lockSupplierMaterialPhase(db: BulkDbClient, rmIds: readonly string[]): Promise<void> {
    const sortedIds = [...new Set(rmIds)].sort();
    if (sortedIds.length === 0) return;

    // WHY: PO locks every RM first and then every SupplierMaterial in this exact
    // order; imports must use the same protocol or reverse input can deadlock it.
    await lockRawMaterials(db, sortedIds);
    await db.$queryRaw<Array<{ id: number }>>`
        SELECT id FROM supplier_materials
        WHERE raw_material_id IN (${Prisma.join(sortedIds)})
        ORDER BY raw_material_id, id
        FOR UPDATE
    `;
}

export type BulkUpsertRMResult = {
    upserted:      UpsertedRM[];
    skipped:       number;
    restored:      number;
    chunkWarnings: string[];
};

export async function bulkUpsertRawMaterials(
    db: PrismaClient | Prisma.TransactionClient,
    chunk: RMImportPreviewRow[],
    mode: ImportMode,
    categoryMap: Record<string, number>,
    unitMap: Record<string, number>,
    actorEmail: string,
    supplierMap: Record<string, number> = {},
    canReadFragrance = true,
): Promise<BulkUpsertRMResult> {
    if (chunk.length === 0) return { upserted: [], skipped: 0, restored: 0, chunkWarnings: [] };

    const now          = new Date();
    let slugRows       = chunk.filter((r) => r.slug != null);
    let barcodeRows    = chunk.filter((r) => r.slug == null);
    const upserted:      UpsertedRM[] = [];
    const chunkWarnings: string[]     = [];
    let restored = 0;

    const supplierIds = [...new Set(
        chunk.map((r) => (r.supplier != null ? supplierMap[r.supplier] : undefined)).filter((id): id is number => id != null),
    )];
    // BR18: the first statement of the worker chunk transaction (rm-import.worker.ts calls this
    // function first in it). A chunk with a supplier rewrites the preferred link.
    if (supplierIds.length > 0) await takeDomainLock(db, SUPPLIER_CATEGORY);
    await lockSuppliers(db, supplierIds);

    const phaseUExisting = mode === "update" && slugRows.length > 0
        ? await db.$queryRaw<Array<{ id: string; slug: string; deleted_at: Date | null }>>`
            SELECT id, slug, deleted_at FROM raw_materials
            WHERE slug IN (${Prisma.join(slugRows.map((r) => r.slug!))})
        `
        : [];
    const phaseIExisting = barcodeRows.length > 0
        ? await db.$queryRaw<Array<{ id: string; barcode: string; deleted_at: Date | null }>>`
            SELECT id, barcode, deleted_at FROM raw_materials
            WHERE barcode IN (${Prisma.join(barcodeRows.map((r) => r.barcode))})
        `
        : [];

    // FG README P12, P13 (update mode): after the supplier locks, lock the paired FG rows, then the RM rows,
    // and skip a row that would give a paired RM another unit or set it to Others. The other rows continue.
    let pairSkipped = 0;
    if (mode === "update") {
        const idBySlug    = new Map(phaseUExisting.map((row) => [row.slug, row.id]));
        const idByBarcode = new Map(phaseIExisting.map((row) => [row.barcode, row.id]));
        const pairs = await lockPairsForImport(db, { fgIds: [], rmIds: [...idBySlug.values(), ...idByBarcode.values()] });
        const pairByRmId = new Map(pairs.map((pair) => [pair.rm_id, pair]));
        const pairError = (row: RMImportPreviewRow): string | null => {
            const id = row.slug != null ? idBySlug.get(row.slug) : idByBarcode.get(row.barcode);
            const pair = id === undefined ? undefined : pairByRmId.get(id);
            if (!pair) return null;
            try {
                assertPairConsistent({ fg_unit_id: pair.fg_unit_id, rm_unit_id: unitMap[row.unit] ?? null, rm_is_others: row.is_others ?? pair.rm_is_others });
                return null;
            } catch (err) {
                return err instanceof Error ? err.message : String(err);
            }
        };
        const keep = (row: RMImportPreviewRow): boolean => {
            const error = pairError(row);
            if (error === null) return true;
            pairSkipped += 1;
            chunkWarnings.push(`Baris ${row.slug != null ? `SLUG ${row.slug}` : `BARCODE ${row.barcode}`} dilewati: ${error}`);
            return false;
        };
        slugRows = slugRows.filter(keep);
        barcodeRows = barcodeRows.filter(keep);
    }

    // Lock all existing affected RMs once, globally sorted, before either
    // multi-row UPDATE or ON CONFLICT update can mutate them. New RMs have no
    // row to lock yet and are locked after INSERT by the SupplierMaterial phase.
    await lockRawMaterials(db, [
        ...phaseUExisting.map((row) => row.id),
        ...phaseIExisting.map((row) => row.id),
    ]);
    if (!canReadFragrance) {
        const protectedMaterials = await db.supplierMaterial.count({ where: { raw_material_id: { in: [...phaseUExisting.map(row => row.id), ...phaseIExisting.map(row => row.id)] }, supplier: { is_fragrance: true } } });
        const protectedSuppliers = await db.supplier.count({ where: { id: { in: supplierIds }, is_fragrance: true } });
        if (protectedMaterials || protectedSuppliers) throw new ForbiddenError("Tidak memiliki akses untuk mengubah material ini.");
    }

    // ── Phase U — rows with slug; mode=update only ───────────────────────────
    if (mode === "update" && slugRows.length > 0) {
        const phaseUDeletedSet = new Set(
            phaseUExisting.filter((r) => r.deleted_at !== null).map((r) => r.slug),
        );

        const updateValues = slugRows.map((r) =>
            Prisma.sql`(
                ${r.slug!},
                ${r.barcode},
                ${r.name},
                ${r.min_stock},
                ${unitMap[r.unit] ?? null},
                ${categoryMap[r.category] ?? null},
                ${r.is_others ?? null},
                ${actorEmail}
            )`,
        );

        const phaseUResult = await db.$queryRaw<
            Array<{ id: string; barcode: string; slug: string }>
        >`
            UPDATE raw_materials SET
                barcode               = CAST(v.barcode AS VARCHAR(50)),
                name                  = v.name,
                min_stock             = CAST(v.min_stock AS NUMERIC),
                unit_id               = CAST(v.unit_id AS INTEGER),
                raw_mat_categories_id = CAST(v.cat_id AS INTEGER),
                is_others             = COALESCE(CAST(v.is_others AS BOOLEAN), raw_materials.is_others),
                updated_by            = v.updated_by,
                updated_at            = NOW() AT TIME ZONE 'UTC',
                deleted_at            = NULL
            FROM (VALUES ${Prisma.join(updateValues)})
                AS v(slug, barcode, name, min_stock, unit_id, cat_id, is_others, updated_by)
            WHERE raw_materials.slug = v.slug
            RETURNING raw_materials.id, raw_materials.barcode, raw_materials.slug
        `;

        for (const row of phaseUResult) {
            if (phaseUDeletedSet.has(row.slug)) {
                restored++;
                chunkWarnings.push(`Raw material "${row.barcode}" dipulihkan dari trash`);
            }
            upserted.push({ id: row.id, barcode: row.barcode, op: "update" });
        }
    }
    // mode=skip + slug rows: dilewati seluruhnya (slug rows = existing; skip = don't touch existing)

    // ── Phase I — rows without slug ───────────────────────────────────────────
    if (barcodeRows.length > 0) {
        const phaseIExistingMap = new Map(
            phaseIExisting.map((r) => [r.barcode, r.deleted_at]),
        );

        const insertValues = barcodeRows.map((r) =>
            Prisma.sql`(
                ${crypto.randomUUID()},
                ${r.barcode},
                ${`${normalizeSlug(r.name).slice(0, 200)}-${normalizeSlug(r.barcode)}`},
                ${r.name},
                ${r.min_stock},
                ${unitMap[r.unit] ?? null},
                ${categoryMap[r.category] ?? null},
                ${r.is_others ?? false},
                ${actorEmail},
                ${now},
                ${now}
            )`,
        );
        const forecastUpdateValues = barcodeRows.map((r) =>
            Prisma.sql`(${r.barcode}, ${r.is_others ?? null})`,
        );

        if (mode === "update") {
            const phaseIResult = await db.$queryRaw<Array<{ id: string; barcode: string }>>`
                INSERT INTO raw_materials
                    (id, barcode, slug, name, min_stock, unit_id, raw_mat_categories_id, is_others, updated_by, created_at, updated_at)
                VALUES ${Prisma.join(insertValues)}
                ON CONFLICT (barcode) DO UPDATE SET
                    name                  = EXCLUDED.name,
                    min_stock             = EXCLUDED.min_stock,
                    unit_id               = EXCLUDED.unit_id,
                    raw_mat_categories_id = EXCLUDED.raw_mat_categories_id,
                    is_others             = COALESCE(
                        (SELECT CAST(f.is_others AS BOOLEAN)
                         FROM (VALUES ${Prisma.join(forecastUpdateValues)}) AS f(barcode, is_others)
                         WHERE CAST(f.barcode AS VARCHAR(50)) = EXCLUDED.barcode),
                        raw_materials.is_others
                    ),
                    updated_by            = EXCLUDED.updated_by,
                    updated_at            = NOW() AT TIME ZONE 'UTC',
                    deleted_at            = NULL
                RETURNING id, barcode
            `;

            for (const row of phaseIResult) {
                const prevDeletedAt = phaseIExistingMap.get(row.barcode);
                if (prevDeletedAt === undefined) {
                    upserted.push({ id: row.id, barcode: row.barcode, op: "insert" });
                } else if (prevDeletedAt !== null) {
                    restored++;
                    chunkWarnings.push(`Raw material "${row.barcode}" dipulihkan dari trash`);
                    upserted.push({ id: row.id, barcode: row.barcode, op: "update" });
                } else {
                    upserted.push({ id: row.id, barcode: row.barcode, op: "update" });
                }
            }
        } else {
            // mode=skip — only insert brand-new barcodes
            const phaseIResult = await db.$queryRaw<Array<{ id: string; barcode: string }>>`
                INSERT INTO raw_materials
                    (id, barcode, slug, name, min_stock, unit_id, raw_mat_categories_id, is_others, updated_by, created_at, updated_at)
                VALUES ${Prisma.join(insertValues)}
                ON CONFLICT (barcode) DO NOTHING
                RETURNING id, barcode
            `;

            for (const row of phaseIResult) {
                upserted.push({ id: row.id, barcode: row.barcode, op: "insert" });
            }
        }
    }

    // skipped: barcodeRows not in RETURNING (mode=skip) + slugRows entirely skipped (mode=skip)
    const phaseUSkipped    = mode === "skip" ? slugRows.length : 0;
    const phaseIInserted   = upserted.filter((u) => barcodeRows.some((r) => r.barcode === u.barcode)).length;
    const phaseISkipped    = mode === "skip" ? barcodeRows.length - phaseIInserted : 0;
    const skipped          = phaseUSkipped + phaseISkipped + pairSkipped;

    return { upserted, skipped, restored, chunkWarnings };
}

export async function bulkUpsertSupplierMaterials(
    db: PrismaClient | Prisma.TransactionClient,
    upserted: UpsertedRM[],
    chunk: RMImportPreviewRow[],
    supplierMap: Record<string, number>,
): Promise<void> {
    if (upserted.length === 0) return;

    const rowMap = new Map(chunk.map((r) => [r.barcode, r]));

    // Only process upserted rows that have a supplier
    const withSupplier = upserted.filter((u) => {
        const row = rowMap.get(u.barcode);
        return row?.supplier != null && supplierMap[row.supplier] != null;
    });

    if (withSupplier.length === 0) return;

    const rmIds = [...new Set(withSupplier.map((u) => u.id))].sort();

    await lockSupplierMaterialPhase(db, rmIds);

    // Reset is_preferred for all supplier materials of these RMs
    await db.$executeRaw`
        UPDATE supplier_materials
        SET is_preferred = FALSE
        WHERE raw_material_id IN (${Prisma.join(rmIds)})
    `;

    // BR5: the file has no CURRENCY column. A new link takes the supplier
    // currency; an existing link keeps its stored currency, so the conflict
    // update does not set it.
    const now = new Date();
    const smValues = withSupplier.map((u) => {
        const row = rowMap.get(u.barcode)!;
        const supplierId = supplierMap[row.supplier!]!;
        return Prisma.sql`(
            ${supplierId},
            ${u.id},
            ${row.price},
            (SELECT s.currency FROM suppliers s WHERE s.id = ${supplierId}),
            ${row.min_buy},
            ${row.lead_time},
            TRUE,
            ${now},
            ${now}
        )`;
    });

    await db.$executeRaw`
        INSERT INTO supplier_materials
            (supplier_id, raw_material_id, unit_price, currency, min_buy, lead_time, is_preferred, created_at, updated_at)
        VALUES ${Prisma.join(smValues)}
        ON CONFLICT (supplier_id, raw_material_id) DO UPDATE SET
            unit_price   = EXCLUDED.unit_price,
            min_buy      = EXCLUDED.min_buy,
            lead_time    = EXCLUDED.lead_time,
            is_preferred = TRUE,
            updated_at   = NOW() AT TIME ZONE 'UTC'
    `;
}

// z_value lives on raw_material_forecast_params (1:1 via rm_id), not on
// raw_materials itself — a row is only touched when the import cell was
// actually filled in, same "only if present" contract create()/update()
// use for the single-record form path (rm.service.ts).
export async function bulkUpsertRMForecastParams(
    db: PrismaClient | Prisma.TransactionClient,
    upserted: UpsertedRM[],
    chunk: RMImportPreviewRow[],
): Promise<void> {
    if (upserted.length === 0) return;

    const rowMap = new Map(chunk.map((r) => [r.barcode, r]));

    const withZValue = upserted.filter((u) => {
        const row = rowMap.get(u.barcode);
        return row?.z_value != null;
    });

    if (withZValue.length === 0) return;

    const now = new Date();
    const paramValues = withZValue.map((u) => {
        const row = rowMap.get(u.barcode)!;
        return Prisma.sql`(${u.id}, ${row.z_value}, ${now}, ${now})`;
    });

    await db.$executeRaw`
        INSERT INTO raw_material_forecast_params (rm_id, z_value, created_at, updated_at)
        VALUES ${Prisma.join(paramValues)}
        ON CONFLICT (rm_id) DO UPDATE SET
            z_value    = EXCLUDED.z_value,
            updated_at = NOW() AT TIME ZONE 'UTC'
    `;
}
