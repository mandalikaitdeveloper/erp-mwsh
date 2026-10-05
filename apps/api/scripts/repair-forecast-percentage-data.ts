/**
 * One-off repair for seed-derived forecast percentages in a dev database.
 *
 * `fg.json` holds legacy fractions; older seeds wrote them straight into
 * percentage-point columns, so EDAR `1` meant 1% instead of 100%. This script
 * converts ONLY rows that still equal the original fixture fraction (so
 * user-edited or already-converted rows are untouched), zeroes EDAR for
 * non-eligible FGs, and re-applies the forecast-group seed so Main Bottle and
 * Vial roles are stored.
 *
 * Dry-run by default. Pass `--apply` to write. Always back up first.
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import fgFixture from "../prisma/seed-data/fg.json" with { type: "json" };
import prisma from "../src/config/prisma.js";
import { normalizeSlug } from "../src/lib/utils/normalize-slug.js";
import {
    buildForecastGroupSeedPlans,
    applyForecastGroupSeedPlans,
    previewForecastGroupSeedPlans,
    type ForecastGroupSeedPlan,
    type ForecastGroupSeedPreview,
} from "../prisma/seed-data/forecast-groups.js";
import {
    resolveSeedEdar,
    toNullablePercentagePoints,
    toPercentagePoints,
} from "../prisma/seed-data/forecast-percentages.js";

const SYSTEM_ACTOR = "system@flamboyan.local";

export type SeedRow = {
    code: string;
    status: string;
    edar: number;
    acuan: number | null;
    safety: number;
};

export type PercentageRepair = {
    code: string;
    patch: {
        distribution_percentage?: number;
        reference_distribution_percentage?: number | null;
        safety_percentage?: number;
    };
};

export type PercentageRepairRow = {
    code: string;
    status: string;
    deleted_at: Date | null;
    group_id: string | null;
    group_created_by: string | null;
    distribution_percentage: number;
    reference_distribution_percentage: number | null;
    safety_percentage: number;
};

const approx = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;

export const buildSeedRows = (): SeedRow[] =>
    fgFixture.map((item) => ({
        code: item.code,
        status: item.status,
        edar: item.forecast_param.distribution_percentage,
        acuan: item.forecast_param.reference_distribution_percentage,
        safety: item.forecast_param.safety_percentage,
    }));

export const planPercentageRepairs = (
    seed: SeedRow[],
    dbRows: PercentageRepairRow[],
    actorEmail = SYSTEM_ACTOR,
): PercentageRepair[] => {
    const byCode = new Map(dbRows.map((row) => [row.code, row]));
    const repairs: PercentageRepair[] = [];
    for (const s of seed) {
        const row = byCode.get(s.code);
        if (!row || row.deleted_at || (row.group_id !== null && row.group_created_by !== actorEmail)) continue;
        const edarTarget = resolveSeedEdar(s.edar, row.status);
        const safetyTarget = toPercentagePoints(s.safety);
        const acuanTarget = toNullablePercentagePoints(s.acuan);
        const patch: PercentageRepair["patch"] = {};
        if (approx(row.distribution_percentage, s.edar) && !approx(row.distribution_percentage, edarTarget)) {
            patch.distribution_percentage = edarTarget;
        }
        if (approx(row.safety_percentage, s.safety) && !approx(row.safety_percentage, safetyTarget)) {
            patch.safety_percentage = safetyTarget;
        }
        if (
            s.acuan !== null &&
            row.reference_distribution_percentage !== null &&
            acuanTarget !== null &&
            approx(row.reference_distribution_percentage, s.acuan) &&
            !approx(row.reference_distribution_percentage, acuanTarget)
        ) {
            patch.reference_distribution_percentage = acuanTarget;
        }
        if (Object.keys(patch).length > 0) repairs.push({ code: s.code, patch });
    }
    return repairs;
};

export type PercentageRepairSnapshot = PercentageRepairRow & {
    fg_id: string;
    group_name_key: string | null;
    role: ForecastGroupSeedPreview["changes"][number]["role"];
    mirror_source_fg_id: string | null;
};

export type PercentageRepairReport = {
    applied: boolean;
    percentage_repairs: PercentageRepair[];
    group_changes: ForecastGroupSeedPreview;
    changed_rows: number;
    before: PercentageRepairSnapshot[];
    after: PercentageRepairSnapshot[];
    eligible_role_totals: Array<{ group_name_key: string; role: string; edar: number }>;
};

export type PercentageRepairOptions = {
    apply?: boolean;
    seed?: SeedRow[];
    groupPlans?: ForecastGroupSeedPlan[];
    actorEmail?: string;
};

const readSnapshot = async (
    tx: Prisma.TransactionClient,
    codes: string[],
): Promise<PercentageRepairSnapshot[]> => {
    const rows = await tx.finishGood.findMany({
        where: { code: { in: codes } },
        select: { id: true, code: true, status: true, deleted_at: true,
            forecast_param: { select: {
                distribution_percentage: true, reference_distribution_percentage: true,
                safety_percentage: true, forecast_group_id: true, forecast_role: true,
                mirror_source_fg_id: true,
                forecast_group: { select: { name_key: true, created_by: true } },
            } },
        },
        orderBy: { code: "asc" },
    });
    return rows.flatMap((fg) => {
        const p = fg.forecast_param;
        return p ? [{
            fg_id: fg.id, code: fg.code, status: fg.status, deleted_at: fg.deleted_at,
            group_id: p.forecast_group_id, group_created_by: p.forecast_group?.created_by ?? null,
            group_name_key: p.forecast_group?.name_key ?? null, role: p.forecast_role,
            mirror_source_fg_id: p.mirror_source_fg_id,
            distribution_percentage: Number(p.distribution_percentage),
            reference_distribution_percentage: p.reference_distribution_percentage === null ? null : Number(p.reference_distribution_percentage),
            safety_percentage: Number(p.safety_percentage),
        }] : [];
    });
};

const comparableSnapshot = (row: PercentageRepairSnapshot): string => JSON.stringify([
    row.code, row.status, row.deleted_at, row.group_name_key, row.group_created_by,
    row.role, row.mirror_source_fg_id, row.distribution_percentage,
    row.reference_distribution_percentage, row.safety_percentage,
]);

/** Exact-point checks happen before transaction commit. */
export const verifyPercentageRepairState = (
    expected: PercentageRepairSnapshot[],
    actual: PercentageRepairSnapshot[],
): void => {
    const actualByCode = new Map(actual.map((row) => [row.code, row]));
    if (actual.length !== expected.length) throw new Error("Jumlah baris repair berubah saat verifikasi");
    for (const row of expected) {
        const after = actualByCode.get(row.code);
        if (!after || comparableSnapshot(row) !== comparableSnapshot(after)) {
            throw new Error(`Verifikasi repair gagal untuk ${row.code}`);
        }
    }
};

export const buildFixtureGroupPlans = (): ForecastGroupSeedPlan[] => buildForecastGroupSeedPlans(
    fgFixture.map((item) => ({
        code: item.code, slug: item.slug, name: item.name,
        category_slug: normalizeSlug(item.category), category_name: item.category,
        size: item.size ?? 0,
        distribution_percentage: resolveSeedEdar(item.forecast_param.distribution_percentage, item.status),
        reference_distribution_percentage: toNullablePercentagePoints(item.forecast_param.reference_distribution_percentage),
        safety_percentage: toPercentagePoints(item.forecast_param.safety_percentage),
    })),
);

/** Caller owns the transaction; parameter, group and verification failures roll back together. */
export async function repairPercentageDataInTransaction(
    tx: Prisma.TransactionClient,
    options: PercentageRepairOptions = {},
): Promise<PercentageRepairReport> {
    const actorEmail = options.actorEmail ?? SYSTEM_ACTOR;
    const seed = options.seed ?? buildSeedRows();
    const plans = options.groupPlans ?? buildFixtureGroupPlans();
    const codes = seed.map((row) => row.code);
    const scopedCodes = new Set(codes);
    for (const plan of plans) {
        for (const member of plan.members) {
            if (!scopedCodes.has(member.fg_code) ||
                (member.mirror_source_fg_code && !scopedCodes.has(member.mirror_source_fg_code))) {
                throw new Error(`Forecast Group keluar dari scope fixture: ${member.fg_code}`);
            }
        }
    }
    // Lock current status and assignments before deriving eligibility and ownership.
    await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM finish_goods WHERE code = ANY(${codes}::text[]) ORDER BY id FOR UPDATE
    `;
    await tx.$queryRaw<Array<{ fg_id: string }>>`
        SELECT p.fg_id FROM finish_good_forecast_params p
        JOIN finish_goods f ON f.id = p.fg_id
        WHERE f.code = ANY(${codes}::text[]) ORDER BY p.fg_id FOR UPDATE OF p
    `;
    await tx.$queryRaw<Array<{ id: string }>>`
        SELECT g.id FROM forecast_groups g
        WHERE g.id IN (SELECT p.forecast_group_id FROM finish_good_forecast_params p
            JOIN finish_goods f ON f.id = p.fg_id WHERE f.code = ANY(${codes}::text[]))
        ORDER BY g.id FOR UPDATE
    `;
    const before = await readSnapshot(tx, codes);
    const percentageRepairs = planPercentageRepairs(seed, before, actorEmail);
    const groupChanges = await previewForecastGroupSeedPlans(tx, plans, codes, actorEmail);
    const patchByCode = new Map(percentageRepairs.map((row) => [row.code, row.patch]));
    const assignmentByCode = new Map(groupChanges.changes.map((row) => [row.fgCode, row]));
    const expected = before.map((row) => {
        const assignment = assignmentByCode.get(row.code);
        return { ...row, ...patchByCode.get(row.code), ...(assignment ? {
            group_id: assignment.groupId,
            group_name_key: assignment.groupNameKey,
            group_created_by: assignment.groupNameKey ? actorEmail : null,
            role: assignment.role, mirror_source_fg_id: assignment.mirrorSourceFgId,
        } : {}) };
    });
    let after = expected;
    if (options.apply) {
        if (percentageRepairs.length > 0) {
            const idByCode = new Map(before.map((row) => [row.code, row.fg_id]));
            await tx.$executeRaw`
                UPDATE finish_good_forecast_params p
                SET distribution_percentage = COALESCE(v.edar, p.distribution_percentage),
                    reference_distribution_percentage = COALESCE(v.acuan, p.reference_distribution_percentage),
                    safety_percentage = COALESCE(v.safety, p.safety_percentage),
                    updated_at = NOW()
                FROM (SELECT * FROM unnest(
                    ${percentageRepairs.map((row) => idByCode.get(row.code)!)}::text[],
                    ${percentageRepairs.map((row) => row.patch.distribution_percentage ?? null)}::numeric[],
                    ${percentageRepairs.map((row) => row.patch.reference_distribution_percentage ?? null)}::numeric[],
                    ${percentageRepairs.map((row) => row.patch.safety_percentage ?? null)}::numeric[]
                )) AS v(fg_id, edar, acuan, safety)
                WHERE p.fg_id = v.fg_id
            `;
        }
        await applyForecastGroupSeedPlans(tx, plans, codes, actorEmail);
        after = await readSnapshot(tx, codes);
        verifyPercentageRepairState(expected, after);
    }
    const totals = new Map<string, { group_name_key: string; role: string; edar: number }>();
    const groupNameKeys = [...new Set(after.flatMap((row) => row.group_name_key ? [row.group_name_key] : []))];
    const groupMembers = await tx.finishGood.findMany({
        where: { forecast_param: { is: { forecast_group: { is: { name_key: { in: groupNameKeys } } } } } },
        select: { code: true },
    });
    // Totals include untouched non-fixture members of affected groups as well.
    const totalRows = new Map((await readSnapshot(tx, groupMembers.map((row) => row.code))).map((row) => [row.code, row]));
    for (const row of after) totalRows.set(row.code, row);
    for (const row of totalRows.values()) {
        if (row.deleted_at || !row.group_name_key || !row.role || resolveSeedEdar(1, row.status) === 0) continue;
        const key = `${row.group_name_key}:${row.role}`;
        const entry = totals.get(key) ?? { group_name_key: row.group_name_key, role: row.role, edar: 0 };
        entry.edar = Math.round((entry.edar + row.distribution_percentage) * 100) / 100;
        totals.set(key, entry);
    }
    return {
        applied: options.apply ?? false, percentage_repairs: percentageRepairs, group_changes: groupChanges,
        changed_rows: new Set([...percentageRepairs.map((row) => row.code), ...groupChanges.changes.map((row) => row.fgCode)]).size,
        before, after, eligible_role_totals: [...totals.values()],
    };
}

export const repairPercentageData = (
    client: PrismaClient,
    options: PercentageRepairOptions = {},
): Promise<PercentageRepairReport> => client.$transaction(
    (tx) => repairPercentageDataInTransaction(tx, options),
    { timeout: 120_000 },
);

const main = async (): Promise<void> => {
    try {
        const report = await repairPercentageData(prisma, { apply: process.argv.includes("--apply") });
        console.log(JSON.stringify(report, null, 2));
    } finally {
        await prisma.$disconnect();
    }
};

if (import.meta.main) await main();
