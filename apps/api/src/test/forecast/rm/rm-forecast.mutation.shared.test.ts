import { describe, test, expect } from "bun:test";
import { ConflictError, NotFoundError } from "../../../lib/errors.js";
import {
    updateManualRmForecast,
    updateSafetyRatioRm,
    upsertSafetyPercentageRm,
} from "../../../modules/application/forecast/rm/internal/rm-forecast.mutation.shared.js";
import type { ForecastRmMutationDb } from "../../../modules/application/forecast/rm/internal/rm-forecast.db.shared.js";

// Legacy engine fixtures have no immutable archive. Still exercise the real
// production guard and gate ordering instead of mocking/bypassing it.
const noArchiveDelegates = {
    $executeRaw: async () => 1,
    forecastPeriodGate: { upsert: async () => ({ revision: 1n }) },
    forecastArchive: { findFirst: async () => null },
};

function fakeDb(
    overrides: Partial<{ status: "DRAFT" | "ADJUSTED" | "FINALIZED"; archived: boolean }> = {},
): ForecastRmMutationDb {
    const status = overrides.status ?? "FINALIZED";
    return {
        rawMaterial: { findFirst: async () => ({ id: "rm-1", is_others: false }) } as never,
        rawMaterialForecastParam: { upsert: async () => ({}) } as never,
        $transaction: (async (fn: (tx: unknown) => unknown) =>
            fn({
                ...noArchiveDelegates,
                forecastArchive: { findFirst: async () => overrides.archived ? { id: "saved-rm-anchor" } : null },
                $queryRaw: async () => [
                    {
                        base_forecast: 100,
                        additional_ratio: 0,
                        is_actionable: true,
                        status,
                    },
                ],
                rMSafetyStock: {
                    findFirst: async () => null,
                    updateMany: async () => ({ count: 1 }),
                },
                rMStock: { aggregate: async () => ({ _sum: { qty: 0 } }) },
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

    test("rejects an archived anchor even when the engine fixture is DRAFT", async () => {
        await expect(updateManualRmForecast(
            fakeDb({ status: "DRAFT", archived: true }),
            { rm_slug: "kain-katun", month: 1, year: 2026, final_forecast: 150 },
            "actor@test.local",
        )).rejects.toMatchObject({ code: "FORECAST_PERIOD_FINALIZED" });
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
        forecastPeriodGate: { upsert: async () => { throw new Error("RM Others must not use regular archive gates"); } },
        forecastArchive: { findFirst: async () => { throw new Error("RM Others must not read regular archives"); } },
        $queryRaw: async () => existingRow
            ? [{ base_forecast: 100, additional_ratio: 0, is_actionable: true, status: "DRAFT" }]
            : [],
        rMSafetyStock: {
            findFirst: async () => null,
            findUnique: async () => null,
            upsert: async () => ({}),
            updateMany: async () => ({ count: 1 }),
        },
        rMStock: { aggregate: async () => ({ _sum: { qty: 0 } }) },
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
                ...noArchiveDelegates,
                        $queryRaw: async () => [],
                rawMaterialForecastParam: { upsert: async () => ({}) },
                rMSafetyStock: { findFirst: async () => null, findUnique: async () => null, upsert: async () => ({}) },
                rMStock: { aggregate: async () => ({ _sum: { qty: 0 } }) },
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
                ...noArchiveDelegates,
                        $queryRaw: async () => [],
                rMSafetyStock: { findUnique: async () => null, upsert: async () => ({}) },
                rMStock: { aggregate: async () => ({ _sum: { qty: 0 } }) },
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
        const db = {
            rawMaterial: { findFirst: async () => ({ id: "rm-others-1" }) } as never,
            rawMaterialForecastParam: {
                upsert: async (args: { where: unknown; create: unknown; update: unknown }) => {
                    captured.value = args;
                    return {};
                },
            } as never,
            $transaction: (async () => undefined) as never,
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
            $transaction: (async () => undefined) as never,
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
