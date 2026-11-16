import { describe, test, expect } from "bun:test";
import { ConflictError, NotFoundError } from "../../../lib/errors.js";
import {
    updateManualRmForecast,
    updateSafetyRatioRm,
    upsertSafetyPercentageRm,
} from "../../../modules/application/forecast/rm/internal/rm-forecast.mutation.shared.js";
import type { ForecastRmMutationDb } from "../../../modules/application/forecast/rm/internal/rm-forecast.db.shared.js";

const mutationDelegates = { $executeRaw: async () => 1 };

type SqlArg = TemplateStringsArray | { sql: string; values: unknown[] };
type FakeRm = { id: string; is_others: boolean } | null;

/**
 * Answers the item resolution and item lock statements (lib/item-lock.ts, N3) for one RM and gives every
 * other statement the `otherwise` rows. The planning writers lock the item before they read its role.
 */
const itemAwareQueryRaw = (rm: FakeRm, otherwise: unknown[]) => async (arg: SqlArg, ...rest: unknown[]) => {
    const text = Array.isArray(arg) ? (arg as TemplateStringsArray).join("?") : (arg as { sql: string }).sql;
    if (text.includes("FROM items i WHERE i.slug")) {
        const slugs = (Array.isArray(arg) ? rest[0] : (arg as { values: unknown[] }).values[0]) as string[];
        return rm ? slugs.map((slug) => ({ slug, id: rm.id, canonical: true })) : [];
    }
    if (text.includes("SELECT id FROM items WHERE id IN")) return rm ? [{ id: rm.id }] : [];
    if (text.includes("LEFT JOIN finish_good_details")) {
        return rm ? [{ id: rm.id, status: "ACTIVE", deleted_at: null, is_others: rm.is_others, fg_role: false, rm_role: true }] : [];
    }
    return otherwise;
};

function fakeDb(
    overrides: Partial<{ status: "DRAFT" | "ADJUSTED" | "FINALIZED" }> = {},
): ForecastRmMutationDb {
    const status = overrides.status ?? "FINALIZED";
    return {
        item: {} as never,
        rawMaterialForecastParam: { upsert: async () => ({}) } as never,
        $transaction: (async (fn: (tx: unknown) => unknown) =>
            fn({
                ...mutationDelegates,
                $queryRaw: itemAwareQueryRaw({ id: "rm-1", is_others: false }, [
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
    item: {} as never,
    rawMaterialForecastParam: { upsert: async () => ({}) } as never,
    $transaction: (async (fn: (tx: unknown) => unknown) => fn({
        $queryRaw: itemAwareQueryRaw({ id: "rm-others-1", is_others: true }, existingRow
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
                $queryRaw: itemAwareQueryRaw({ id: "rm-others-1", is_others: true }, []),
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
                $queryRaw: itemAwareQueryRaw({ id: "rm-others-1", is_others: true }, []),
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
        const db = {
            item: {} as never,
            rawMaterialForecastParam: {} as never,
            $transaction: (async (fn: (tx: unknown) => unknown) => fn({
                $queryRaw: itemAwareQueryRaw({ id: "rm-others-1", is_others: true }, []),
                rawMaterialForecastParam: {
                    upsert: async (args: { where: unknown; create: unknown; update: unknown }) => {
                        captured.value = args;
                        return {};
                    },
                },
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

    test("throws 404 ITEM_NOT_FOUND for a missing RM item", async () => {
        const db = {
            item: {} as never,
            rawMaterialForecastParam: {} as never,
            $transaction: (async (fn: (tx: unknown) => unknown) => fn({
                $queryRaw: itemAwareQueryRaw(null, []),
                rawMaterialForecastParam: { upsert: async () => ({}) },
            })) as never,
        } satisfies ForecastRmMutationDb;

        const failure = await upsertSafetyPercentageRm(
            db,
            { rm_slug: "tidak-ada", safety_percentage: 25 },
            "actor@test.local",
        ).catch((error: unknown) => error);

        expect(failure).toBeInstanceOf(NotFoundError);
        expect(failure).toMatchObject({ statusCode: 404, code: "ITEM_NOT_FOUND" });
    });
});
