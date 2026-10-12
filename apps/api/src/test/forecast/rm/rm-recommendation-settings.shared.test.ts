import { describe, expect, test } from "bun:test";
import {
    applyRecommendationSettings,
    type RmRecommendationSettingDb,
} from "../../../modules/application/forecast/rm/internal/rm-recommendation-settings.shared.js";

function stubDb(rows: Partial<Record<string, { need_horizon: number; open_po_months: number }>>, calls: string[] = []): RmRecommendationSettingDb {
    return {
        rmRecommendationSetting: {
            findUnique: async ({ where }: { where: { group: string } }) => {
                calls.push(where.group);
                const row = rows[where.group];
                return row ? { group: where.group, ...row, updated_by: null, updated_at: new Date() } : null;
            },
        },
    } as unknown as RmRecommendationSettingDb; // reason: only findUnique is exercised by the helper
}

describe("applyRecommendationSettings", () => {
    test("leaves a query without a group untouched and never reads settings", async () => {
        const calls: string[] = [];
        const query = { horizon: 2, po_months: 1, start_month: 1, start_year: 2026 };
        const resolved = await applyRecommendationSettings(stubDb({ FFO: { need_horizon: 9, open_po_months: 4 } }, calls), query);
        expect(resolved).toBe(query);
        expect(calls).toEqual([]);
    });

    test("replaces horizon and po_months with the stored values for the queried group", async () => {
        const resolved = await applyRecommendationSettings(
            stubDb({ FP_IMPORT: { need_horizon: 7, open_po_months: 5 } }),
            { group: "FP_IMPORT", horizon: 2, po_months: 1, search: "oil" },
        );
        expect(resolved).toEqual({ group: "FP_IMPORT", horizon: 7, po_months: 5, search: "oil" });
    });

    test("falls back to 4 / 3 when the group has no stored row", async () => {
        const resolved = await applyRecommendationSettings(stubDb({}), { group: "FFO", horizon: 12, po_months: 12 });
        expect(resolved).toMatchObject({ group: "FFO", horizon: 4, po_months: 3 });
    });
});
