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
import { Client } from "pg";
import fgFixture from "../prisma/seed-data/fg.json" with { type: "json" };
import { env } from "../src/config/env.js";
import prisma from "../src/config/prisma.js";
import { normalizeSlug } from "../src/lib/utils/normalize-slug.js";
import {
    buildForecastGroupSeedPlans,
    applyForecastGroupSeedPlans,
} from "../prisma/seed-data/forecast-groups.js";
import {
    resolveSeedEdar,
    toNullablePercentagePoints,
    toPercentagePoints,
} from "../prisma/seed-data/forecast-percentages.js";

const SYSTEM_ACTOR = "system@flamboyan.local";

type SeedRow = {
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

const approx = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;

export const buildSeedRows = (): SeedRow[] =>
    (fgFixture as Array<{
        code: string; status: string;
        forecast_param: { distribution_percentage: number; reference_distribution_percentage: number | null; safety_percentage: number };
    }>).map((item) => ({
        code: item.code,
        status: item.status,
        edar: item.forecast_param.distribution_percentage,
        acuan: item.forecast_param.reference_distribution_percentage,
        safety: item.forecast_param.safety_percentage,
    }));

export const planPercentageRepairs = (
    seed: SeedRow[],
    dbRows: Array<{
        code: string;
        distribution_percentage: number;
        reference_distribution_percentage: number | null;
        safety_percentage: number;
    }>,
): PercentageRepair[] => {
    const byCode = new Map(dbRows.map((row) => [row.code, row]));
    const repairs: PercentageRepair[] = [];
    for (const s of seed) {
        const row = byCode.get(s.code);
        if (!row) continue;
        const edarTarget = resolveSeedEdar(s.edar, s.status);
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

const main = async (): Promise<void> => {
    const apply = process.argv.includes("--apply");
    const client = new Client({ connectionString: env.DATABASE_URL });
    await client.connect();
    try {
        const seed = buildSeedRows();
        const codes = seed.map((s) => s.code);
        const { rows } = await client.query<{
            code: string; distribution_percentage: string; reference_distribution_percentage: string | null; safety_percentage: string;
        }>(
            `SELECT f.code, p.distribution_percentage, p.reference_distribution_percentage, p.safety_percentage
             FROM finish_good_forecast_params p
             JOIN finish_goods f ON f.id = p.fg_id
             WHERE f.code = ANY($1)`,
            [codes],
        );
        const dbRows = rows.map((r) => ({
            code: r.code,
            distribution_percentage: Number(r.distribution_percentage),
            reference_distribution_percentage:
                r.reference_distribution_percentage === null ? null : Number(r.reference_distribution_percentage),
            safety_percentage: Number(r.safety_percentage),
        }));
        const repairs = planPercentageRepairs(seed, dbRows);
        console.log(`${apply ? "APPLY" : "DRY-RUN"}: ${repairs.length} row(s) need repair of ${dbRows.length} seed row(s).`);
        if (!apply) {
            for (const r of repairs.slice(0, 20)) console.log("  ", r.code, JSON.stringify(r.patch));
            return;
        }
        await client.query("BEGIN");
        for (const r of repairs) {
            await client.query(
                `UPDATE finish_good_forecast_params p
                 SET distribution_percentage = COALESCE($2, p.distribution_percentage),
                     reference_distribution_percentage = COALESCE($3, p.reference_distribution_percentage),
                     safety_percentage = COALESCE($4, p.safety_percentage),
                     updated_at = NOW()
                 FROM finish_goods f
                 WHERE p.fg_id = f.id AND f.code = $1`,
                [
                    r.code,
                    r.patch.distribution_percentage ?? null,
                    r.patch.reference_distribution_percentage ?? null,
                    r.patch.safety_percentage ?? null,
                ],
            );
        }
        await client.query("COMMIT");
        console.log(`APPLIED: ${repairs.length} row(s) updated.`);

        // Re-apply the forecast-group seed so Main Bottle and Vial roles are stored.
        const fgs = fgFixture as Array<{
            code: string; slug: string; name: string; category: string; size: number | null; status: string;
            forecast_param: { distribution_percentage: number; reference_distribution_percentage: number | null; safety_percentage: number };
        }>;
        const plans = buildForecastGroupSeedPlans(
            fgs.map((item) => ({
                code: item.code,
                slug: item.slug,
                name: item.name,
                category_slug: normalizeSlug(item.category),
                category_name: item.category,
                size: item.size ?? 0,
                distribution_percentage: resolveSeedEdar(item.forecast_param.distribution_percentage, item.status),
                reference_distribution_percentage: toNullablePercentagePoints(item.forecast_param.reference_distribution_percentage),
                safety_percentage: toPercentagePoints(item.forecast_param.safety_percentage),
            })),
        );
        await prisma.$transaction(
            (tx) => applyForecastGroupSeedPlans(tx, plans, fgs.map((f) => f.code), SYSTEM_ACTOR),
            { timeout: 120_000 },
        );
        console.log(`APPLIED: forecast groups re-seeded (${plans.length} group(s)).`);
    } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw error;
    } finally {
        await client.end();
        await prisma.$disconnect();
    }
};

if (import.meta.main) {
    await main();
}
