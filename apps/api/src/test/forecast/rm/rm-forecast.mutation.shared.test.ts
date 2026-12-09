import { afterEach, beforeEach, describe, test, expect } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { deleteForecastRmByPeriod } from "../../../modules/application/forecast/rm/internal/rm-forecast.reset.shared.js";
import { finalizeForecastRmPeriod, unfinalizeForecastRmPeriod } from "../../../modules/application/forecast/rm/internal/rm-forecast.mutation.shared.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";
import { ConflictError, NotFoundError } from "../../../lib/errors.js";
import {
    updateManualRmForecast,
    updateSafetyRatioRm,
    upsertSafetyPercentageRm,
} from "../../../modules/application/forecast/rm/internal/rm-forecast.mutation.shared.js";
import type { ForecastRmMutationDb } from "../../../modules/application/forecast/rm/internal/rm-forecast.db.shared.js";

const mutationDelegates = { $executeRaw: async () => 1 };
// BE-SEC-04, D14: the write guard reads the mode with `FOR SHARE` through the transaction client. These fakes run
// while FG Forecast is inactive, so no write is excluded. Every other raw query returns `rows`.
const queryRawWithMode = (rows: unknown[]) => async (strings: TemplateStringsArray): Promise<unknown[]> =>
    strings.join(" ").includes("forecast_settings") ? [{ fg_forecast_active: false }] : rows;

function fakeDb(
    overrides: Partial<{ status: "DRAFT" | "ADJUSTED" | "FINALIZED" }> = {},
): ForecastRmMutationDb {
    const status = overrides.status ?? "FINALIZED";
    return {
        rawMaterial: { findFirst: async () => ({ id: "rm-1", is_others: false }) } as never,
        rawMaterialForecastParam: { upsert: async () => ({}) } as never,
        $transaction: (async (fn: (tx: unknown) => unknown) =>
            fn({
                ...mutationDelegates,
                rawMaterial: { findFirst: async () => ({ id: "rm-1", is_others: false }) },
                $queryRaw: queryRawWithMode([
                    {
                        base_forecast: 100,
                        additional_ratio: 0,
                        is_actionable: true,
                        status,
                    },
                ]),
                rMSafetyStock: {
                    findFirst: async () => null,
                    updateMany: async () => ({ count: 1 }),
                },
                rMForecast: {
                    updateMany: async () => ({
                        count: status === "FINALIZED" ? 0 : 1,
                    }),
                },
            })) as never,
    };
}

describe("updateManualRmForecast — FINALIZED lock", () => {
    test("rejects with ConflictError when the period is already FINALIZED", async () => {
        await expect(
            updateManualRmForecast(
                fakeDb({ status: "FINALIZED" }),
                { rm_slug: "kain-katun", month: 1, year: 2026, final_forecast: 150 },
                "actor@test.local",
            ),
        ).rejects.toBeInstanceOf(ConflictError);
    });

    test("succeeds when the period is DRAFT", async () => {
        const result = await updateManualRmForecast(
            fakeDb({ status: "DRAFT" }),
            { rm_slug: "kain-katun", month: 1, year: 2026, final_forecast: 150 },
            "actor@test.local",
        );
        expect(result.message).toContain("berhasil");
    });
});

type CapturedOthersForecast = {
    month: number;
    year: number;
    base_forecast: number;
    final_forecast: number;
    is_actionable: boolean;
    status: string;
};

const fakeOthersDb = (
    captured: CapturedOthersForecast[],
    existingRow = false,
    existingPeriods: ReadonlyMap<string, "DRAFT" | "ADJUSTED" | "FINALIZED"> = new Map(),
): ForecastRmMutationDb => ({
    rawMaterial: {
        findFirst: async () => ({ id: "rm-others-1", is_others: true }),
    } as never,
    rawMaterialForecastParam: { upsert: async () => ({}) } as never,
    $transaction: (async (fn: (tx: unknown) => unknown) => fn({
        rawMaterial: { findFirst: async () => ({ id: "rm-others-1", is_others: true }) },
        $queryRaw: queryRawWithMode(existingRow
            ? [{ base_forecast: 100, additional_ratio: 0, is_actionable: true, status: "DRAFT" }]
            : []),
        rMSafetyStock: {
            findFirst: async () => null,
            findUnique: async () => null,
            upsert: async () => ({}),
            updateMany: async () => ({ count: 1 }),
        },
        rMForecast: {
            findMany: async () => Array.from(existingPeriods, ([key, status]) => {
                const [year, month] = key.split("|").map(Number);
                return { year, month, status };
            }),
            updateMany: async () => ({ count: existingRow ? 1 : 0 }),
            findUnique: async (args: { where: { rm_id_month_year: { month: number; year: number } } }) => {
                if (existingRow) return { status: "DRAFT" };
                const key = `${args.where.rm_id_month_year.year}|${args.where.rm_id_month_year.month}`;
                const status = existingPeriods.get(key);
                return status ? { status } : null;
            },
            create: async (args: { data: CapturedOthersForecast }) => {
                captured.push(args.data);
                return {};
            },
        },
    })) as never,
});

describe("updateManualRmForecast — Others", () => {
    test("creates a target row when an Others RM has no forecast row", async () => {
        const captured: CapturedOthersForecast[] = [];
        const result = await updateManualRmForecast(
            fakeOthersDb(captured),
            { rm_slug: "box-kemasan", month: 3, year: 2026, final_forecast: 250 },
            "actor@test.local",
        );
        const target = captured.find((row) => row.month === 3 && row.year === 2026);
        expect(result.message).toContain("berhasil");
        expect(target?.base_forecast).toBe(250);
        expect(target?.final_forecast).toBe(250);
        expect(target?.is_actionable).toBe(true);
        expect(target?.status).toBe("ADJUSTED");
    });

    test("propagates a base edit through the next 11 months", async () => {
        const captured: CapturedOthersForecast[] = [];
        await updateManualRmForecast(
            fakeOthersDb(captured),
            { rm_slug: "box-kemasan", month: 3, year: 2026, final_forecast: 250 },
            "actor@test.local",
        );
        expect(captured).toHaveLength(12);
        expect(captured.filter((row) => row.status === "DRAFT")).toHaveLength(11);
        expect(captured.every((row) => row.base_forecast === 250)).toBe(true);
    });

    test("skips Others periods already ADJUSTED or FINALIZED during propagation", async () => {
        const captured: CapturedOthersForecast[] = [];
        const existingPeriods = new Map([
            ["2026|4", "ADJUSTED" as const],
            ["2026|5", "FINALIZED" as const],
        ]);
        await updateManualRmForecast(
            fakeOthersDb(captured, false, existingPeriods),
            { rm_slug: "box-kemasan", month: 3, year: 2026, final_forecast: 250 },
            "actor@test.local",
        );
        expect(captured).toHaveLength(10);
        expect(captured.some((row) => row.month === 4)).toBe(false);
        expect(captured.some((row) => row.month === 5)).toBe(false);
    });

    test("rejects a concurrent FINALIZED target instead of overwriting it", async () => {
        const captured: CapturedOthersForecast[] = [];
        const db = fakeOthersDb(captured);
        const raceDb = {
            ...db,
            $transaction: (async (fn: (tx: unknown) => unknown) => fn({
                ...mutationDelegates,
                rawMaterial: { findFirst: async () => ({ id: "rm-others-1", is_others: true }) },
                $queryRaw: queryRawWithMode([]),
                rawMaterialForecastParam: { upsert: async () => ({}) },
                rMSafetyStock: { findFirst: async () => null, findUnique: async () => null, upsert: async () => ({}) },
                rMForecast: {
                    updateMany: async () => ({ count: 0 }),
                    findUnique: async () => ({ status: "FINALIZED" }),
                    create: async () => ({}),
                    findMany: async () => [],
                },
            })) as never,
        } satisfies ForecastRmMutationDb;
        await expect(
            updateManualRmForecast(
                raceDb,
                { rm_slug: "box-kemasan", month: 3, year: 2026, final_forecast: 250 },
                "actor@test.local",
            ),
        ).rejects.toBeInstanceOf(ConflictError);
        expect(captured).toHaveLength(0);
    });

    test("rejects a concurrent FINALIZED target in safety ratio update", async () => {
        const db = {
            ...fakeOthersDb([]),
            $transaction: (async (fn: (tx: unknown) => unknown) => fn({
                ...mutationDelegates,
                rawMaterial: { findFirst: async () => ({ id: "rm-others-1", is_others: true }) },
                $queryRaw: queryRawWithMode([]),
                rMSafetyStock: { findUnique: async () => null, upsert: async () => ({}) },
                rMForecast: {
                    updateMany: async () => ({ count: 0 }),
                    findUnique: async () => ({ status: "FINALIZED" }),
                    create: async () => ({}),
                },
            })) as never,
        } satisfies ForecastRmMutationDb;
        await expect(
            updateSafetyRatioRm(
                db,
                { rm_slug: "box-kemasan", month: 3, year: 2026, add_ss_ratio: 10 },
                "actor@test.local",
            ),
        ).rejects.toBeInstanceOf(ConflictError);
    });

});

describe("upsertSafetyPercentageRm", () => {
    test("upserts the RM forecast parameter", async () => {
        const captured: { value: { where: unknown; create: unknown; update: unknown } | null } = { value: null };
        const rawMaterialForecastParam = {
            upsert: async (args: { where: unknown; create: unknown; update: unknown }) => {
                captured.value = args;
                return {};
            },
        };
        const db = {
            rawMaterial: { findFirst: async () => ({ id: "rm-others-1", is_others: true }) } as never,
            rawMaterialForecastParam: rawMaterialForecastParam as never,
            $transaction: (async (fn: (tx: unknown) => unknown) => fn({
                rawMaterial: { findFirst: async () => ({ id: "rm-others-1", is_others: true }) },
                rawMaterialForecastParam,
                $queryRaw: queryRawWithMode([]),
            })) as never,
        } satisfies ForecastRmMutationDb;

        const result = await upsertSafetyPercentageRm(
            db,
            { rm_slug: "box-kemasan", safety_percentage: 25 },
            "actor@test.local",
        );

        expect(result.message).toContain("berhasil");
        if (captured.value === null) throw new Error("upsert was not captured");
        expect(captured.value).toEqual({
            where: { rm_id: "rm-others-1" },
            create: { rm_id: "rm-others-1", safety_percentage: 25 },
            update: { safety_percentage: 25 },
        });
    });

    test("throws NotFoundError for a missing RM", async () => {
        const db = {
            rawMaterial: { findFirst: async () => null } as never,
            rawMaterialForecastParam: { upsert: async () => ({}) } as never,
            $transaction: (async (fn: (tx: unknown) => unknown) => fn({
                rawMaterial: { findFirst: async () => null },
                rawMaterialForecastParam: { upsert: async () => ({}) },
                $queryRaw: queryRawWithMode([]),
            })) as never,
        } satisfies ForecastRmMutationDb;

        await expect(
            upsertSafetyPercentageRm(
                db,
                { rm_slug: "tidak-ada", safety_percentage: 25 },
                "actor@test.local",
            ),
        ).rejects.toBeInstanceOf(NotFoundError);
    });
});

// BR3, BR20: finalize, unfinalize, and period delete touch item rows only. An old RM row and an item row share the table and
// the period 2027-01; the old row never changes. The old row is not an item, so no test reads it through the item readers.
describe("finalize, unfinalize, and period delete with an old RM row and an item row (BR3, BR20)", () => {
    const fixture = itemPlanningFixture("RMMS-");
    const PERIOD = { month: 1, year: 2027 };
    const ACTOR = "rm-mutation-shared@test.local";
    const forecastFor = new Date(Date.UTC(2027, 0, 1));
    let itemId = "";
    let oldRmId = "";

    const rowOf = (owner: { item_id: string } | { rm_id: string }) => prisma.rMForecast.findFirstOrThrow({ where: { ...owner, ...PERIOD } });
    const common = { ...PERIOD, base_forecast: new Prisma.Decimal(10), final_forecast: new Prisma.Decimal(10), forecast_for: forecastFor, generated_in: forecastFor };

    async function cleanup() {
        await prisma.rMForecast.deleteMany({ where: { rm_id: { startsWith: "rmms-old" } } });
        await prisma.rMSafetyStock.deleteMany({ where: { rm_id: { startsWith: "rmms-old" } } });
        await prisma.rawMaterial.deleteMany({ where: { id: { startsWith: "rmms-old" } } });
        await prisma.rmForecastBuffer.deleteMany({ where: { name: { startsWith: "RMMS" } } });
        await fixture.cleanup();
    }

    beforeEach(async () => {
        await cleanup();
        await fixture.pinSetting();
        itemId = (await fixture.createRm({ sku: "RMMS-R1" })).id;
        oldRmId = (await prisma.rawMaterial.create({ data: { id: "rmms-old", slug: "rmms-old", name: "RM old" } })).id;
        await prisma.rMForecast.create({ data: { ...common, item_id: itemId, item_type: "RM", status: "DRAFT" } });
        await prisma.rMForecast.create({ data: { ...common, rm_id: oldRmId, status: "DRAFT" } });
        await prisma.rMSafetyStock.create({ data: { ...PERIOD, item_id: itemId, item_type: "RM", mean_absolute_error: 1, safety_stock_quantity: 3, safety_stock_ratio: 5, z_value_used: 1.65 } });
        await prisma.rMSafetyStock.create({ data: { ...PERIOD, rm_id: oldRmId, mean_absolute_error: 1, safety_stock_quantity: 3, safety_stock_ratio: 5, z_value_used: 1.65 } });
    });
    afterEach(async () => {
        await cleanup();
        await fixture.restoreSetting();
    });

    test("finalize finalizes the item row only and counts one", async () => {
        const result = await finalizeForecastRmPeriod(prisma, PERIOD, ACTOR);

        expect(result.count).toBe(1);
        expect((await rowOf({ item_id: itemId })).status).toBe("FINALIZED");
        expect((await rowOf({ rm_id: oldRmId })).status).toBe("DRAFT");
    });

    test("unfinalize reopens the item row only", async () => {
        await prisma.rMForecast.updateMany({ where: { ...PERIOD }, data: { status: "FINALIZED" } });

        const result = await unfinalizeForecastRmPeriod(prisma, PERIOD, ACTOR);

        expect(result.count).toBe(1);
        expect((await rowOf({ item_id: itemId })).status).toBe("DRAFT");
        expect((await rowOf({ rm_id: oldRmId })).status).toBe("FINALIZED");
    });

    test("period delete removes the item forecast and safety rows only, and counts only the item row", async () => {
        const result = await deleteForecastRmByPeriod(prisma, PERIOD, ACTOR);

        expect(result).toMatchObject({ forecast: 1, safety_stock: 1, skipped_count: 0 });
        expect(await prisma.rMForecast.count({ where: { item_id: itemId, ...PERIOD } })).toBe(0);
        expect(await prisma.rMSafetyStock.count({ where: { item_id: itemId, ...PERIOD } })).toBe(0);
        expect(await prisma.rMForecast.count({ where: { rm_id: oldRmId, ...PERIOD } })).toBe(1);
        expect(await prisma.rMSafetyStock.count({ where: { rm_id: oldRmId, ...PERIOD } })).toBe(1);
    });

    test("period delete keeps a FINALIZED item row and reports it as skipped; the old row still stays", async () => {
        await prisma.rMForecast.updateMany({ where: { item_id: itemId, ...PERIOD }, data: { status: "FINALIZED" } });

        const result = await deleteForecastRmByPeriod(prisma, PERIOD, ACTOR);

        expect(result).toMatchObject({ forecast: 0, skipped_count: 1 });
        expect(await prisma.rMForecast.count({ where: { item_id: itemId, ...PERIOD } })).toBe(1);
        expect(await prisma.rMForecast.count({ where: { rm_id: oldRmId, ...PERIOD } })).toBe(1);
    });

    test("an old RM Work Order of the period never blocks the item period delete", async () => {
        // The allocation guard reads item Work Orders only (BR3); an old Work Order of the same period is not read.
        await prisma.rMWorkOrder.create({ data: { rm_id: oldRmId, ...PERIOD, quantity: 5, created_by: ACTOR } });
        try {
            const result = await deleteForecastRmByPeriod(prisma, PERIOD, ACTOR);
            expect(result.forecast).toBe(1);
        } finally {
            await prisma.rMWorkOrder.deleteMany({ where: { rm_id: oldRmId } });
        }
    });

    test("finalize stores the active buffer percentage on the item row only", async () => {
        await prisma.rmForecastBuffer.create({ data: { name: "RMMS Normal", name_key: "rmms normal", percentage: 15, is_active: true, created_by: "t", updated_by: "t" } });

        await finalizeForecastRmPeriod(prisma, PERIOD, ACTOR);

        expect((await rowOf({ item_id: itemId })).buffer_percentage_snapshot?.toNumber()).toBe(15);
        expect((await rowOf({ rm_id: oldRmId })).buffer_percentage_snapshot).toBeNull();
    });
});
