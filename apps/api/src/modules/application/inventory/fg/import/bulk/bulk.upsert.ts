import { Prisma } from "@prisma/client";
import { generateUniqueFGSlug } from "../../fg.utils.js";

export function chunkArray<T>(arr: T[], size: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < arr.length; i += size) {
        chunks.push(arr.slice(i, i + size));
    }
    return chunks;
}

export type BulkFGRow = {
    slug: string | null;
    code: string;
    name: string;
    gender: "UNISEX" | "MEN" | "WOMEN";
    category_id: number | null;
    size_id: number;
    unit_id: number | null;
    safety_percentage: number;
    distribution_percentage: number;
    is_others: boolean | undefined;
    z_value: number | null;
    lead_time: number | null;
    updated_by: string;
};

type UpsertedRow = { id: string; code: string; slug: string };

export async function bulkUpsertFG(
    tx: Prisma.TransactionClient,
    rows: BulkFGRow[],
    mode: "skip" | "update",
): Promise<UpsertedRow[]> {
    if (rows.length === 0) return [];

    const now = new Date();
    const slugRows = rows.filter((r) => r.slug != null);
    const codeRows = rows.filter((r) => r.slug == null);
    const reservedSlugs = new Set<string>();

    const upserted: UpsertedRow[] = [];

    // Fase U — match by slug (key pasti). mode=skip → slug rows dilewati (inherently update).
    if (mode === "update" && slugRows.length > 0) {
        const updateValues = slugRows.map(
            (row) =>
                Prisma.sql`(
                ${row.slug},
                ${row.code},
                ${row.name},
                ${row.gender},
                ${row.category_id},
                ${row.size_id},
                ${row.unit_id},
                ${row.is_others ?? null},
                ${row.updated_by}
            )`,
        );
        const updatedRows = await tx.$queryRaw<UpsertedRow[]>`
            UPDATE finish_goods SET
                name        = v.name,
                gender      = CAST(v.gender AS "GENDER"),
                category_id = CAST(v.category_id AS INTEGER),
                size_id     = CAST(v.size_id AS INTEGER),
                unit_id     = CAST(v.unit_id AS INTEGER),
                is_others   = COALESCE(CAST(v.is_others AS BOOLEAN), finish_goods.is_others),
                updated_by  = v.updated_by,
                updated_at  = NOW() AT TIME ZONE 'UTC',
                deleted_at  = NULL
            FROM (VALUES ${Prisma.join(updateValues)})
                AS v(slug, code, name, gender, category_id, size_id, unit_id, is_others, updated_by)
            WHERE finish_goods.slug = v.slug
            RETURNING finish_goods.id, finish_goods.code, finish_goods.slug
        `;
        upserted.push(...updatedRows);
    }

    // Fase I — jalur CODE (behavior lama, slug generate saat insert saja)
    if (codeRows.length > 0) {
        const existingByCode = new Map(
            (await tx.finishGood.findMany({
                where: { code: { in: codeRows.map((row) => row.code) } },
                select: { code: true, slug: true },
            })).map((row) => [row.code, row.slug]),
        );
        const codeRowsWithSlugs: Array<{ row: BulkFGRow; slug: string }> = [];
        for (const row of codeRows) {
            const existingSlug = existingByCode.get(row.code);
            const slug = existingSlug ?? await generateUniqueFGSlug(tx, row.name, reservedSlugs);
            codeRowsWithSlugs.push({ row, slug });
        }

        const fgValues = codeRowsWithSlugs.map(({ row, slug }) =>
            Prisma.sql`(
                ${crypto.randomUUID()},
                ${row.code},
                ${slug},
                ${row.name},
                CAST(${row.gender} AS "GENDER"),
                ${row.category_id},
                ${row.size_id},
                ${row.unit_id},
                ${row.is_others ?? false},
                ${row.updated_by},
                ${now},
                ${now}
            )`,
        );
        const forecastEligibilityValues = codeRowsWithSlugs.map(({ row }) =>
            Prisma.sql`(${row.code}, ${row.is_others ?? null})`,
        );

        if (mode === "update") {
            const res = await tx.$queryRaw<UpsertedRow[]>`
                INSERT INTO finish_goods
                    (id, code, slug, name, gender, category_id, size_id, unit_id, is_others, updated_by, created_at, updated_at)
                VALUES ${Prisma.join(fgValues)}
                ON CONFLICT (code) DO UPDATE SET
                    name        = EXCLUDED.name,
                    gender      = EXCLUDED.gender,
                    category_id = EXCLUDED.category_id,
                    size_id     = EXCLUDED.size_id,
                    unit_id     = EXCLUDED.unit_id,
                    is_others   = COALESCE(
                        (SELECT CAST(f.is_others AS BOOLEAN)
                         FROM (VALUES ${Prisma.join(forecastEligibilityValues)}) AS f(code, is_others)
                         WHERE CAST(f.code AS VARCHAR(100)) = EXCLUDED.code),
                        finish_goods.is_others
                    ),
                    updated_by  = EXCLUDED.updated_by,
                    updated_at  = NOW() AT TIME ZONE 'UTC',
                    deleted_at  = NULL
                RETURNING id, code, slug
            `;
            upserted.push(...res);
        } else {
            const res = await tx.$queryRaw<UpsertedRow[]>`
                INSERT INTO finish_goods
                    (id, code, slug, name, gender, category_id, size_id, unit_id, is_others, updated_by, created_at, updated_at)
                VALUES ${Prisma.join(fgValues)}
                ON CONFLICT (code) DO NOTHING
                RETURNING id, code, slug
            `;
            upserted.push(...res);
        }
    }

    if (upserted.length === 0) return [];

    // Pass 2: finish_good_forecast_params — rowsByCode memuat SEMUA rows (slug + code path)
    const rowsByCode = new Map(rows.map((r) => [r.code, r]));
    const rowsBySlug = new Map(rows.filter((r) => r.slug).map((r) => [r.slug!, r]));
    const forecastValues = upserted.map(({ id: fgId, code, slug }) => {
        const row = rowsByCode.get(code) ?? rowsBySlug.get(slug);
        if (!row) throw new Error(`Baris import FG tidak ditemukan untuk ${slug}`);
        return Prisma.sql`(
            ${fgId},
            ${row.safety_percentage},
            ${row.distribution_percentage},
            ${row.z_value},
            ${row.lead_time},
            ${now},
            ${now}
        )`;
    });

    await tx.$executeRaw`
        INSERT INTO finish_good_forecast_params
            (fg_id, safety_percentage, distribution_percentage, z_value, lead_time, created_at, updated_at)
        VALUES ${Prisma.join(forecastValues)}
        ON CONFLICT (fg_id) DO UPDATE SET
            safety_percentage       = EXCLUDED.safety_percentage,
            distribution_percentage = EXCLUDED.distribution_percentage,
            z_value   = COALESCE(EXCLUDED.z_value,   finish_good_forecast_params.z_value),
            lead_time = COALESCE(EXCLUDED.lead_time,  finish_good_forecast_params.lead_time),
            updated_at = NOW() AT TIME ZONE 'UTC'
    `;

    return upserted;
}
