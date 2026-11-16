import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { deleteItems, seedItem } from "../../inventory/fg/fg-item.fixture.js";
import type { ForecastGroupSeedPlan } from "../../../../prisma/seed-data/forecast-groups.js";
import {
    buildSeedRows,
    planPercentageRepairs,
    type PercentageRepair,
    repairPercentageData,
    repairPercentageDataInTransaction,
    verifyPercentageRepairState,
} from "../../../../scripts/repair-forecast-percentage-data.js";

const seed = [
    { code: "ACT", status: "ACTIVE", edar: 0.6, acuan: 0.6, safety: 1.25 },
    { code: "PEND", status: "NEW_LAUNCHING", edar: 0.5, acuan: 0.5, safety: 0.05 },
    { code: "EDITED", status: "ACTIVE", edar: 0.4, acuan: 0.4, safety: 0.75 },
];

const dbRows = [
    { code: "ACT", status: "ACTIVE", deleted_at: null, group_id: null, group_created_by: null, distribution_percentage: 0.6, reference_distribution_percentage: 0.6, safety_percentage: 1.25 },
    { code: "PEND", status: "NEW_LAUNCHING", deleted_at: null, group_id: null, group_created_by: null, distribution_percentage: 0.5, reference_distribution_percentage: 0.5, safety_percentage: 0.05 },
    // Already percentage points (user edited) -> must be untouched.
    { code: "EDITED", status: "ACTIVE", deleted_at: null, group_id: null, group_created_by: null, distribution_percentage: 40, reference_distribution_percentage: 40, safety_percentage: 75 },
];

describe("planPercentageRepairs", () => {
    test("uses current eligibility instead of stale fixture status", () => {
        expect(planPercentageRepairs(seed, [{ ...dbRows[0]!, status: "NEW_LAUNCHING" }])[0]?.patch.distribution_percentage).toBe(0);
        expect(planPercentageRepairs(seed, [{ ...dbRows[1]!, status: "ACTIVE" }])[0]?.patch.distribution_percentage).toBe(50);
    });

    test("preserves user-owned assignments and soft-deleted FGs", () => {
        expect(planPercentageRepairs(seed, [{ ...dbRows[0]!, group_id: "user-group", group_created_by: "user@test.local" }])).toEqual([]);
        expect(planPercentageRepairs(seed, [{ ...dbRows[0]!, deleted_at: new Date() }])).toEqual([]);
    });
    test("converts only fixture-scale fractions and zeroes non-eligible EDAR", () => {
        const repairs = planPercentageRepairs(seed, dbRows);
        const byCode = new Map(repairs.map((r) => [r.code, r.patch]));
        expect(byCode.get("ACT")).toEqual({
            distribution_percentage: 60,
            reference_distribution_percentage: 60,
            safety_percentage: 125,
        });
        expect(byCode.get("PEND")).toEqual({
            distribution_percentage: 0,
            reference_distribution_percentage: 50,
            safety_percentage: 5,
        });
        expect(byCode.has("EDITED")).toBe(false);
    });

    test("is idempotent: a second pass over converted rows is a no-op", () => {
        const first = planPercentageRepairs(seed, dbRows);
        const converted = dbRows.map((row) => {
            const patch = first.find((r) => r.code === row.code)?.patch ?? {};
            return { ...row, ...patch };
        });
        expect(planPercentageRepairs(seed, converted)).toEqual([]);
    });

    test("buildSeedRows reads every fixture row", () => {
        const rows: PercentageRepair[] = planPercentageRepairs(buildSeedRows(), []);
        expect(rows).toEqual([]);
        expect(buildSeedRows().length).toBeGreaterThan(0);
    });
});

describe.skipIf(process.env.ARCH_ONLY === "1")("repairPercentageData real DB", () => {
    const PREFIX = "FG-PCT-REPAIR-";
    const ACTOR = "repair@test.local";
    const nameKey = `${PREFIX}GROUP`;
    const repairSeed = [{ code: `${PREFIX}A`, status: "ACTIVE", edar: 1, acuan: 0.6, safety: 0.2 }];
    const plans: ForecastGroupSeedPlan[] = [{ name: "Repair", name_key: nameKey,
        members: [{ fg_code: `${PREFIX}A`, role: "MAIN_BOTTLE" }] }];
    const options = { seed: repairSeed, groupPlans: plans, actorEmail: ACTOR };
    const cleanup = async (): Promise<void> => {
        await deleteItems({ sku: { startsWith: PREFIX } });
        await prisma.forecastGroup.deleteMany({ where: { name_key: { startsWith: PREFIX } } });
    };
    beforeEach(cleanup);
    afterEach(cleanup);
    const createFg = async (suffix = "A", status: "ACTIVE" | "NEW_LAUNCHING" = "ACTIVE"): Promise<string> => {
        const fg = await seedItem({
            sku: `${PREFIX}${suffix}`, slug: `${PREFIX}${suffix}`.toLowerCase(), name: "Repair",
            roles: ["FG"], status, forecastParam: false,
        });
        await prisma.finishGoodForecastParam.create({ data: {
            fg_id: fg.id, distribution_percentage: 1, reference_distribution_percentage: 0.6, safety_percentage: 0.2,
        } });
        return fg.id;
    };

    test("dry-run previews parameter and group writes; repeat apply writes nothing", async () => {
        const id = await createFg();
        const initial = await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { fg_id: id } });
        const preview = await repairPercentageData(prisma, options);
        expect(preview.changed_rows).toBe(1);
        expect(preview.group_changes.createGroups).toHaveLength(1);
        expect(preview.group_changes.changes).toHaveLength(1);
        expect(preview.after[0]).toMatchObject({ distribution_percentage: 100, role: "MAIN_BOTTLE" });
        expect(await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { fg_id: id } })).toEqual(initial);
        expect(await prisma.forecastGroup.count({ where: { name_key: nameKey } })).toBe(0);
        const applied = await repairPercentageData(prisma, { ...options, apply: true });
        expect(applied.percentage_repairs).toEqual(preview.percentage_repairs);
        expect(applied.group_changes).toEqual(preview.group_changes);
        expect(applied.eligible_role_totals).toEqual([{ group_name_key: nameKey, role: "MAIN_BOTTLE", edar: 100 }]);
        const param = await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { fg_id: id } });
        const group = await prisma.forecastGroup.findUniqueOrThrow({ where: { name_key: nameKey } });
        const repeat = await repairPercentageData(prisma, { ...options, apply: true });
        expect(repeat.changed_rows).toBe(0);
        expect(repeat.group_changes).toEqual({ createGroups: [], changes: [] });
        expect(await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { fg_id: id } })).toEqual(param);
        expect(await prisma.forecastGroup.findUniqueOrThrow({ where: { name_key: nameKey } })).toEqual(group);
    });

    test("uses current status in both transition directions", async () => {
        await createFg("A", "NEW_LAUNCHING");
        await createFg("B", "ACTIVE");
        const report = await repairPercentageData(prisma, { ...options, apply: true,
            seed: [...repairSeed, { ...repairSeed[0]!, code: `${PREFIX}B`, status: "NEW_LAUNCHING" }], groupPlans: [] });
        expect(report.after.find((row) => row.code.endsWith("A"))?.distribution_percentage).toBe(0);
        expect(report.after.find((row) => row.code.endsWith("B"))?.distribution_percentage).toBe(100);
    });

    test("preserves user-owned assignments, non-fixture FGs and individually edited fields", async () => {
        const id = await createFg();
        const outsider = await createFg("OUTSIDE");
        const edited = await createFg("EDITED");
        const userGroup = await prisma.forecastGroup.create({ data: { name: "User", name_key: `${PREFIX}USER`, created_by: "user@test.local" } });
        await prisma.finishGoodForecastParam.update({ where: { fg_id: id }, data: { forecast_group_id: userGroup.id, forecast_role: "SINGLE" } });
        await prisma.finishGoodForecastParam.update({ where: { fg_id: edited }, data: { distribution_percentage: 88, safety_percentage: 20 } });
        const protectedBefore = await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { fg_id: id } });
        const outsiderBefore = await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { fg_id: outsider } });
        const result = await repairPercentageData(prisma, { ...options, apply: true,
            seed: [...repairSeed, { ...repairSeed[0]!, code: `${PREFIX}EDITED` }] });
        expect(result.percentage_repairs).toEqual([{ code: `${PREFIX}EDITED`, patch: { reference_distribution_percentage: 60 } }]);
        expect(await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { fg_id: id } })).toEqual(protectedBefore);
        expect(await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { fg_id: outsider } })).toEqual(outsiderBefore);
        const editedAfter = await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { fg_id: edited } });
        expect(Number(editedAfter.distribution_percentage)).toBe(88);
        expect(Number(editedAfter.safety_percentage)).toBe(20);
    });

    test("a group write failure rolls back parameter conversion", async () => {
        const id = await createFg();
        const before = await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { fg_id: id } });
        await expect(repairPercentageData(prisma, { ...options, apply: true,
            groupPlans: [{ ...plans[0]!, name: "X".repeat(101) }] })).rejects.toThrow();
        expect(await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { fg_id: id } })).toEqual(before);
        expect(await prisma.forecastGroup.count({ where: { name_key: nameKey } })).toBe(0);
    });

    test("verification failure rolls back parameters and assignments", async () => {
        const id = await createFg();
        const before = await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { fg_id: id } });
        await expect(prisma.$transaction(async (tx) => {
            const report = await repairPercentageDataInTransaction(tx, { ...options, apply: true });
            verifyPercentageRepairState(report.after.map((row) => ({ ...row, safety_percentage: 999 })), report.after);
        })).rejects.toThrow("Verifikasi repair gagal");
        expect(await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { fg_id: id } })).toEqual(before);
        expect(await prisma.forecastGroup.count({ where: { name_key: nameKey } })).toBe(0);
    });
});
