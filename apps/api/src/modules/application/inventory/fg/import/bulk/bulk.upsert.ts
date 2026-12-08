import { Prisma } from "@prisma/client";
import { generateUniqueFGSlugs } from "../../../../../../lib/fg-slug.js";
import { PRODEV_OPEN_FG_MESSAGE, findOpenProdevMemberFgIds } from "../../../shared/prodev-member.shared.js";
import { PAIR_UNIT_LOCKED_UNIT_MESSAGE, lockPairsForImport } from "../../../shared/pair-invariant.shared.js";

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
export type SkippedFGRow = { code: string; reason: string };
export type RestoredPairedRM = { id: string; slug: string; barcode: string | null; fg_code: string };
export type BulkUpsertFGResult = { saved: UpsertedRow[]; skipped: SkippedFGRow[]; revived: UpsertedRow[]; restoredRms: RestoredPairedRM[] };

/**
 * Update mode only: lock the FG rows the chunk updates (id order, BR19), then split off the rows of an
 * OPEN Prodev member (BR12). The guard filters and never throws, so the other rows still save (plan N11).
 * Also returns the ids of the locked FG rows in trash: the upsert revives them (FG README T7).
 */
const splitOpenProdevMembers = async (
    tx: Prisma.TransactionClient,
    rows: BulkFGRow[],
): Promise<{ allowed: BulkFGRow[]; skipped: SkippedFGRow[]; trashedFgIds: Set<string> }> => {
    const slugs = rows.flatMap((row) => (row.slug != null ? [row.slug] : []));
    const codes = rows.filter((row) => row.slug == null).map((row) => row.code);
    const conditions: Prisma.Sql[] = [];
    if (slugs.length > 0) conditions.push(Prisma.sql`slug IN (${Prisma.join(slugs)})`);
    if (codes.length > 0) conditions.push(Prisma.sql`code IN (${Prisma.join(codes)})`);
    if (conditions.length === 0) return { allowed: rows, skipped: [], trashedFgIds: new Set() };
    const locked = await tx.$queryRaw<Array<{ id: string; slug: string; code: string; deleted_at: Date | null }>>(Prisma.sql`
        SELECT id, slug, code, deleted_at FROM "finish_goods" WHERE ${Prisma.join(conditions, " OR ")} ORDER BY id FOR UPDATE
    `);
    const trashedFgIds = new Set(locked.filter((fg) => fg.deleted_at !== null).map((fg) => fg.id));
    const openIds = await findOpenProdevMemberFgIds(tx, locked.map((fg) => fg.id));
    if (openIds.size === 0) return { allowed: rows, skipped: [], trashedFgIds };
    const blocked = locked.filter((fg) => openIds.has(fg.id));
    const blockedSlugs = new Set(blocked.map((fg) => fg.slug));
    const blockedCodes = new Set(blocked.map((fg) => fg.code));
    const isBlocked = (row: BulkFGRow) => (row.slug != null ? blockedSlugs.has(row.slug) : blockedCodes.has(row.code));
    return {
        allowed: rows.filter((row) => !isBlocked(row)),
        skipped: rows.filter(isBlocked).map((row) => ({ code: row.code, reason: PRODEV_OPEN_FG_MESSAGE })),
        trashedFgIds,
    };
};

/**
 * Update mode only (FG README T7): restore the trashed paired RM of each FG that the upsert revived, as the FG
 * restore does (T4). `splitPairUnitChanges` already locked these RM rows after the FG rows (P13).
 */
const restorePairedRmsOfRevivedFGs = async (
    tx: Prisma.TransactionClient,
    revived: UpsertedRow[],
    actor: string,
): Promise<RestoredPairedRM[]> => {
    if (revived.length === 0) return [];
    const rms = await tx.rawMaterial.findMany({
        where: { paired_fg_id: { in: revived.map((fg) => fg.id) }, deleted_at: { not: null } },
        select: { id: true, slug: true, barcode: true, paired_fg_id: true },
        orderBy: { id: "asc" },
    });
    if (rms.length === 0) return [];
    await tx.rawMaterial.updateMany({
        where: { id: { in: rms.map((rm) => rm.id) } },
        data: { deleted_at: null, updated_by: actor },
    });
    const codeByFgId = new Map(revived.map((fg) => [fg.id, fg.code]));
    return rms.map((rm) => ({ id: rm.id, slug: rm.slug, barcode: rm.barcode, fg_code: codeByFgId.get(rm.paired_fg_id!)! }));
};

/**
 * Update mode only (FG README P12, P13): lock the paired RM of the chunk FG after the FG rows, then split off
 * the rows that would give a paired FG another unit than its RM. The other rows still save.
 */
const splitPairUnitChanges = async (
    tx: Prisma.TransactionClient,
    rows: BulkFGRow[],
): Promise<{ allowed: BulkFGRow[]; skipped: SkippedFGRow[] }> => {
    const slugs = rows.flatMap((row) => (row.slug != null ? [row.slug] : []));
    const codes = rows.filter((row) => row.slug == null).map((row) => row.code);
    if (slugs.length === 0 && codes.length === 0) return { allowed: rows, skipped: [] };
    const existing = await tx.finishGood.findMany({
        where: { OR: [...(slugs.length > 0 ? [{ slug: { in: slugs } }] : []), ...(codes.length > 0 ? [{ code: { in: codes } }] : [])] },
        select: { id: true, slug: true, code: true },
    });
    const pairs = await lockPairsForImport(tx, { fgIds: existing.map((fg) => fg.id), rmIds: [] });
    if (pairs.length === 0) return { allowed: rows, skipped: [] };
    const rmUnitByFgId = new Map(pairs.map((pair) => [pair.fg_id, pair.rm_unit_id]));
    const idBySlug = new Map(existing.map((fg) => [fg.slug, fg.id]));
    const idByCode = new Map(existing.map((fg) => [fg.code, fg.id]));
    const breaksPair = (row: BulkFGRow): boolean => {
        const id = row.slug != null ? idBySlug.get(row.slug) : idByCode.get(row.code);
        if (id === undefined || !rmUnitByFgId.has(id)) return false;
        const rmUnitId = rmUnitByFgId.get(id);
        return row.unit_id === null || rmUnitId === null || row.unit_id !== rmUnitId;
    };
    return {
        allowed: rows.filter((row) => !breaksPair(row)),
        skipped: rows.filter(breaksPair).map((row) => ({ code: row.code, reason: PAIR_UNIT_LOCKED_UNIT_MESSAGE })),
    };
};

export async function bulkUpsertFG(
    tx: Prisma.TransactionClient,
    input: BulkFGRow[],
    mode: "skip" | "update",
): Promise<BulkUpsertFGResult> {
    if (input.length === 0) return { saved: [], skipped: [], revived: [], restoredRms: [] };
    const prodev = mode === "update" ? await splitOpenProdevMembers(tx, input) : { allowed: input, skipped: [], trashedFgIds: new Set<string>() };
    const pairCheck = mode === "update" ? await splitPairUnitChanges(tx, prodev.allowed) : { allowed: prodev.allowed, skipped: [] };
    const rows = pairCheck.allowed;
    const skipped = [...prodev.skipped, ...pairCheck.skipped];
    if (rows.length === 0) return { saved: [], skipped, revived: [], restoredRms: [] };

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
        // One read of the taken slugs for every new code row, in row order (D09, L145).
        const newRows = codeRows.filter((row) => !existingByCode.has(row.code));
        const newSlugs = await generateUniqueFGSlugs(tx, newRows.map((row) => row.name), reservedSlugs);
        let next = 0;
        const codeRowsWithSlugs = codeRows.map((row) => {
            const slug = existingByCode.get(row.code) ?? newSlugs[next++];
            if (slug === undefined) throw new Error("generateUniqueFGSlugs returned fewer slugs than names");
            return { row, slug };
        });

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

    if (upserted.length === 0) return { saved: [], skipped, revived: [], restoredRms: [] };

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

    // Every row of one call comes from one import job, so they share one actor.
    const revived = upserted.filter((fg) => prodev.trashedFgIds.has(fg.id));
    const restoredRms = await restorePairedRmsOfRevivedFGs(tx, revived, rows[0]!.updated_by);

    return { saved: upserted, skipped, revived, restoredRms };
}
