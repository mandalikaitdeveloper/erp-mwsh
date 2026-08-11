import { describe, test, expect } from "bun:test";
import { ConflictError } from "../../../lib/errors.js";
import { updateManualRmForecast } from "../../../modules/application/forecast/rm/internal/rm-forecast.mutation.shared.js";
import type { ForecastRmMutationDb } from "../../../modules/application/forecast/rm/internal/rm-forecast.db.shared.js";

function fakeDb(
    overrides: Partial<{ status: "DRAFT" | "ADJUSTED" | "FINALIZED" }> = {},
): ForecastRmMutationDb {
    const status = overrides.status ?? "FINALIZED";
    return {
        rawMaterial: { findFirst: async () => ({ id: "rm-1" }) } as never,
        rawMaterialForecastParam: { upsert: async () => ({}) } as never,
        $transaction: (async (fn: (tx: unknown) => unknown) =>
            fn({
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

    test("succeeds when the period is DRAFT", async () => {
        const result = await updateManualRmForecast(
            fakeDb({ status: "DRAFT" }),
            { rm_slug: "kain-katun", month: 1, year: 2026, final_forecast: 150 },
            "actor@test.local",
        );
        expect(result.message).toContain("berhasil");
    });
});
