import { Prisma } from "@prisma/client";
import type { PrismaClient } from "@prisma/client";
import type { ImportMode, SupplierImportPreviewRow } from "../import.schema.js";

export function chunkArray<T>(arr: T[], size: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < arr.length; i += size) {
        chunks.push(arr.slice(i, i + size));
    }
    return chunks;
}

export type BulkSupplierRow = Omit<SupplierImportPreviewRow, "errors" | "warnings"> & {
    code: string;   // guaranteed non-null; worker resolves before calling bulk
    slug: string;   // guaranteed non-null; worker resolves before calling bulk
};

export type UpsertedSupplier = { id: number; slug: string; op: "insert" | "update" };

export type BulkUpsertSupplierResult = {
    upserted:      UpsertedSupplier[];
    skipped:       number;
    restored:      number;
    chunkWarnings: string[];
};

export async function bulkUpsertSuppliers(
    db: PrismaClient | Prisma.TransactionClient,
    chunk: BulkSupplierRow[],
    mode: ImportMode,
    isFragrance: boolean,
): Promise<BulkUpsertSupplierResult> {
    if (chunk.length === 0) {
        return { upserted: [], skipped: 0, restored: 0, chunkWarnings: [] };
    }

    const now = new Date();

    if (mode === "update") {
        const slugs = chunk.map((r) => r.slug);
        const softDeleted = await db.$queryRaw<Array<{ slug: string }>>`
            SELECT slug FROM suppliers
            WHERE slug IN (${Prisma.join(slugs)}) AND deleted_at IS NOT NULL
        `;
        const softDeletedSet = new Set(softDeleted.map((r) => r.slug));

        const values = chunk.map((r) =>
            Prisma.sql`(
                ${r.code},
                ${r.name},
                ${r.slug},
                ${r.addresses ?? null},
                ${r.country ?? null},
                ${r.phone ?? null},
                CAST(${r.source} AS "SupplierSource"),
                CAST(${r.currency} AS "SupplierCurrency"),
                ${isFragrance},
                ${"SYSTEM_IMPORT"},
                ${now},
                ${now}
            )`,
        );

        const rawResult = await db.$queryRaw<Array<{ id: number; slug: string; is_insert: boolean }>>`
            INSERT INTO suppliers
                (code, name, slug, addresses, country, phone, source, currency, is_fragrance, updated_by, created_at, updated_at)
            VALUES ${Prisma.join(values)}
            ON CONFLICT (slug) DO UPDATE SET
                name         = EXCLUDED.name,
                country      = EXCLUDED.country,
                addresses    = EXCLUDED.addresses,
                source       = EXCLUDED.source,
                currency     = EXCLUDED.currency,
                is_fragrance = EXCLUDED.is_fragrance,
                updated_by   = EXCLUDED.updated_by,
                updated_at   = EXCLUDED.updated_at,
                deleted_at   = NULL
            RETURNING id, slug, (xmax = 0) AS is_insert
        `;

        const chunkWarnings: string[] = [];
        let restored = 0;
        const upserted: UpsertedSupplier[] = rawResult.map((row) => {
            const isInsert = Boolean(row.is_insert);
            if (!isInsert && softDeletedSet.has(row.slug)) {
                restored++;
                chunkWarnings.push(`Supplier "${row.slug}" dipulihkan dari trash`);
            }
            return { id: row.id, slug: row.slug, op: isInsert ? "insert" : "update" };
        });

        return { upserted, skipped: 0, restored, chunkWarnings };
    }

    // mode === "skip"
    const values = chunk.map((r) =>
        Prisma.sql`(
            ${r.code},
            ${r.name},
            ${r.slug},
            ${r.addresses ?? null},
            ${r.country ?? null},
            ${r.phone ?? null},
            CAST(${r.source} AS "SupplierSource"),
            CAST(${r.currency} AS "SupplierCurrency"),
            ${isFragrance},
            ${"SYSTEM_IMPORT"},
            ${now},
            ${now}
        )`,
    );

    const rawResult = await db.$queryRaw<Array<{ id: number; slug: string }>>`
        INSERT INTO suppliers
            (code, name, slug, addresses, country, phone, source, currency, is_fragrance, updated_by, created_at, updated_at)
        VALUES ${Prisma.join(values)}
        ON CONFLICT (slug) DO NOTHING
        RETURNING id, slug
    `;

    const upserted: UpsertedSupplier[] = rawResult.map((row) => ({
        id:   row.id,
        slug: row.slug,
        op:   "insert",
    }));

    return { upserted, skipped: chunk.length - upserted.length, restored: 0, chunkWarnings: [] };
}
