import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import {
    applyForecastGroupSeedPlans,
    buildForecastGroupSeedPlans,
    type ForecastGroupSeedPlan,
    type ForecastGroupSeedInput,
} from "../../../../prisma/seed-data/forecast-groups.js";

const TEST_CODE_PREFIX = "FG-SEED-GROUP-";
const TEST_NAME_KEY_PREFIX = "SEED-GROUP-";
const SEED_ACTOR = "seed-group@test.local";

async function cleanup(): Promise<void> {
    await prisma.finishGood.deleteMany({
        where: { code: { startsWith: TEST_CODE_PREFIX } },
    });
    await prisma.forecastGroup.deleteMany({
        where: { name_key: { startsWith: TEST_NAME_KEY_PREFIX } },
    });
}

async function createFinishGood(codeSuffix: string): Promise<string> {
    const code = `${TEST_CODE_PREFIX}${codeSuffix}`;
    const row = await prisma.finishGood.create({
        data: {
            code,
            slug: code.toLowerCase(),
            name: code,
            gender: "UNISEX",
            status: "ACTIVE",
            forecast_param: { create: {} },
        },
    });
    return row.id;
}

beforeEach(cleanup);
afterEach(cleanup);

const fg = (
    code: string,
    name: string,
    categorySlug: string,
    size: number,
): ForecastGroupSeedInput => ({
    code,
    slug: code.toLowerCase(),
    name,
    category_slug: categorySlug,
    category_name: categorySlug,
    size,
    distribution_percentage: 100,
    reference_distribution_percentage: null,
    safety_percentage: 20,
});

describe("buildForecastGroupSeedPlans", () => {
    test("keeps only normalized names with at least two members", () => {
        const plans = buildForecastGroupSeedPlans([
            fg("FG-ROSE-100", "HAMPERS Rose 100", "hampers-parfum", 100),
            fg("FG-ROSE-002", "Rose 2", "parfum", 2),
            fg("FG-ROSE-110", "Rose 110", "parfum", 110),
            fg("FG-MUSK-100", "Musk 100", "parfum", 100),
        ]);

        expect(plans.map((plan) => plan.name_key)).toEqual(["ROSE"]);
        expect(plans[0]?.members).toEqual([
            {
                fg_code: "FG-ROSE-002",
                role: "VIAL",
                mirror_source_fg_code: "FG-ROSE-100",
            },
            {
                fg_code: "FG-ROSE-100",
                role: "MAIN_BOTTLE",
                mirror_source_fg_code: null,
            },
            {
                fg_code: "FG-ROSE-110",
                role: "VIAL",
                mirror_source_fg_code: "FG-ROSE-100",
            },
        ]);
    });

    test("is deterministic regardless of input order", () => {
        const input = [
            fg("FG-B-100", "Beta 100", "parfum", 100),
            fg("FG-B-002", "Beta 2", "parfum", 2),
            fg("FG-A-100", "Alpha 100", "parfum", 100),
            fg("FG-A-002", "Alpha 2", "parfum", 2),
        ];

        expect(buildForecastGroupSeedPlans(input)).toEqual(
            buildForecastGroupSeedPlans([...input].reverse()),
        );
        expect(buildForecastGroupSeedPlans(input).map((plan) => plan.name)).toEqual([
            "ALPHA",
            "BETA",
        ]);
    });
});

describe("applyForecastGroupSeedPlans", () => {
    test("a repeated apply preserves parameter and group timestamps", async () => {
        const id = await createFinishGood("NOOP");
        const plans: ForecastGroupSeedPlan[] = [{
            name: "Noop", name_key: `${TEST_NAME_KEY_PREFIX}NOOP`,
            members: [{ fg_code: `${TEST_CODE_PREFIX}NOOP`, role: "SINGLE", mirror_source_fg_code: null }],
        }];
        await prisma.$transaction((tx) => applyForecastGroupSeedPlans(tx, plans, [`${TEST_CODE_PREFIX}NOOP`], SEED_ACTOR));
        const before = await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { fg_id: id } });
        const groupBefore = await prisma.forecastGroup.findUniqueOrThrow({ where: { name_key: plans[0]!.name_key } });
        await prisma.$transaction((tx) => applyForecastGroupSeedPlans(tx, plans, [`${TEST_CODE_PREFIX}NOOP`], SEED_ACTOR));
        const after = await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { fg_id: id } });
        const groupAfter = await prisma.forecastGroup.findUniqueOrThrow({ where: { name_key: plans[0]!.name_key } });
        expect(after.updated_at).toEqual(before.updated_at);
        expect(groupAfter.updated_at).toEqual(groupBefore.updated_at);
    });
    test("is idempotent and clears only stale seed-owned memberships", async () => {
        const anchorId = await createFinishGood("ANCHOR");
        const mirrorId = await createFinishGood("MIRROR");
        const staleId = await createFinishGood("STALE");
        const nameKey = `${TEST_NAME_KEY_PREFIX}ROSE`;
        const plans: ForecastGroupSeedPlan[] = [{
            name: "Seed Group Rose",
            name_key: nameKey,
            members: [
                { fg_code: `${TEST_CODE_PREFIX}ANCHOR`, role: "MAIN_BOTTLE", mirror_source_fg_code: null },
                { fg_code: `${TEST_CODE_PREFIX}MIRROR`, role: "VIAL", mirror_source_fg_code: `${TEST_CODE_PREFIX}ANCHOR` },
            ],
        }];
        const managedCodes = [
            `${TEST_CODE_PREFIX}ANCHOR`,
            `${TEST_CODE_PREFIX}MIRROR`,
            `${TEST_CODE_PREFIX}STALE`,
        ];

        await prisma.$transaction((tx) =>
            applyForecastGroupSeedPlans(tx, plans, managedCodes, SEED_ACTOR),
        );
        const seedGroup = await prisma.forecastGroup.findUniqueOrThrow({
            where: { name_key: nameKey },
        });
        await prisma.finishGoodForecastParam.update({
            where: { fg_id: staleId },
            data: { forecast_group_id: seedGroup.id, forecast_role: "SINGLE" },
        });

        await prisma.$transaction((tx) =>
            applyForecastGroupSeedPlans(tx, plans, managedCodes, SEED_ACTOR),
        );

        expect(await prisma.forecastGroup.count({ where: { name_key: nameKey } })).toBe(1);
        const params = await prisma.finishGoodForecastParam.findMany({
            where: { fg_id: { in: [anchorId, mirrorId, staleId] } },
            orderBy: { fg_id: "asc" },
        });
        expect(params.find((row) => row.fg_id === anchorId)).toMatchObject({
            forecast_group_id: seedGroup.id,
            forecast_role: "MAIN_BOTTLE",
            mirror_source_fg_id: null,
        });
        expect(params.find((row) => row.fg_id === mirrorId)).toMatchObject({
            forecast_group_id: seedGroup.id,
            forecast_role: "VIAL",
            mirror_source_fg_id: anchorId,
        });
        expect(params.find((row) => row.fg_id === staleId)).toMatchObject({
            forecast_group_id: null,
            forecast_role: null,
            mirror_source_fg_id: null,
        });
    });

    test("does not replace a membership owned by a user-managed group", async () => {
        const protectedId = await createFinishGood("PROTECTED");
        await createFinishGood("NEW");
        const userGroup = await prisma.forecastGroup.create({
            data: {
                name: "User Group",
                name_key: `${TEST_NAME_KEY_PREFIX}USER`,
                created_by: "user@test.local",
                updated_by: "user@test.local",
            },
        });
        await prisma.finishGoodForecastParam.update({
            where: { fg_id: protectedId },
            data: { forecast_group_id: userGroup.id, forecast_role: "SINGLE" },
        });

        const plans: ForecastGroupSeedPlan[] = [{
            name: "Seed Group Protected",
            name_key: `${TEST_NAME_KEY_PREFIX}PROTECTED`,
            members: [
                { fg_code: `${TEST_CODE_PREFIX}PROTECTED`, role: "MAIN_BOTTLE", mirror_source_fg_code: null },
                { fg_code: `${TEST_CODE_PREFIX}NEW`, role: "VIAL", mirror_source_fg_code: `${TEST_CODE_PREFIX}PROTECTED` },
            ],
        }];

        await prisma.$transaction((tx) =>
            applyForecastGroupSeedPlans(
                tx,
                plans,
                [`${TEST_CODE_PREFIX}PROTECTED`, `${TEST_CODE_PREFIX}NEW`],
                SEED_ACTOR,
            ),
        );

        expect(await prisma.finishGoodForecastParam.findUniqueOrThrow({
            where: { fg_id: protectedId },
        })).toMatchObject({
            forecast_group_id: userGroup.id,
            forecast_role: "SINGLE",
        });
    });

    test("rolls back when a planned member cannot be resolved", async () => {
        const nameKey = `${TEST_NAME_KEY_PREFIX}MISSING`;
        const plans: ForecastGroupSeedPlan[] = [{
            name: "Seed Group Missing",
            name_key: nameKey,
            members: [
                { fg_code: `${TEST_CODE_PREFIX}MISSING-A`, role: "MAIN_BOTTLE", mirror_source_fg_code: null },
                { fg_code: `${TEST_CODE_PREFIX}MISSING-B`, role: "VIAL", mirror_source_fg_code: `${TEST_CODE_PREFIX}MISSING-A` },
            ],
        }];

        await expect(prisma.$transaction((tx) =>
            applyForecastGroupSeedPlans(tx, plans, [], SEED_ACTOR),
        )).rejects.toThrow("MISSING-A");
        expect(await prisma.forecastGroup.count({ where: { name_key: nameKey } })).toBe(0);
    });
});
