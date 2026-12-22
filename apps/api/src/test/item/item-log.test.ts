import { describe, expect, test } from "bun:test";
import {
    ACTIVITY_DESCRIPTION_MAX,
    describeBulkOthers,
    describeBulkStatus,
    describeCleanTrash,
    describeItemUpdate,
} from "../../modules/application/item/item-log.service.js";
import { REPORT_TX_MAX_WAIT_MS, REPORT_TX_TIMEOUT_MS } from "../../lib/table-report.js";

// T13 F4 (S02): a bulk description stays within the 255-character column and keeps its count.

const skus = (count: number) => Array.from({ length: count }, (_, index) => `ITEM-SKU-${String(index).padStart(4, "0")}`);

describe("item update description (qc special-test-required BR3, AC4)", () => {
    const base = {
        id: "i1", sku: "RM-01", type: "RM", name: "Botol", category: { id: 1, slug: "c", name: "Botol" }, unit: "PCS",
        status: "ACTIVE", description: null, size: null, gender: null, min_stock: null, is_others: false,
        unit_conversion: null, plan_purchase: false, special_test_required: false, version: 1, updated_by: null,
        created_at: new Date(0), updated_at: new Date(0), deleted_at: null,
    } as const;

    test("names the flag with its old and new value", () => {
        const text = describeItemUpdate(base, { ...base, special_test_required: true, version: 2 });

        expect(text).toBe('Updated RM item "RM-01": special_test_required false -> true');
    });

    test("an unchanged flag adds no entry", () => {
        expect(describeItemUpdate(base, { ...base, version: 2 })).toBe('Updated RM item "RM-01": no field changed');
    });
});

describe("report transaction bounds (T13 F6, S22)", () => {
    test("wait plus run stays below the 60 s request timeout", () => {
        expect(REPORT_TX_MAX_WAIT_MS + REPORT_TX_TIMEOUT_MS).toBeLessThan(60_000);
    });
});

describe("bulk activity descriptions", () => {
    test("60 SKUs fit in 255 characters with the count and 'dan N lainnya'", () => {
        const list = skus(60);
        const descriptions = [
            describeCleanTrash("FG", 60, list),
            describeBulkStatus("RM", "DISCONTINUE", list),
            describeBulkOthers("FG", true, list),
        ];
        expect(descriptions[0]).toStartWith("Cleaned 60 FG items from Trash: ");
        expect(descriptions[1]).toStartWith("Set status DISCONTINUE on 60 RM items: ");
        expect(descriptions[2]).toStartWith("Set Others on on 60 FG items: ");
        for (const description of descriptions) {
            expect(description.length).toBeLessThanOrEqual(ACTIVITY_DESCRIPTION_MAX);
            const shown = description.match(/"ITEM-SKU-/g)?.length ?? 0;
            expect(shown).toBeGreaterThan(5);
            expect(description).toEndWith(` dan ${60 - shown} lainnya`);
            expect(description).toContain(`"${list[0]}"`);
        }
    });

    test("a Clean Trash description names the count of each skip reason, stock included", () => {
        expect(describeCleanTrash("RM", 1, ["A-1"], { issuance: 1, stock: 0, recipe: 1, component: 0, forecast: 0, purchase: 0 })).toBe(
            'Cleaned 1 RM items from Trash, skipped 2 (issuance 1, stock 0, recipe 1, component 0): "A-1"',
        );
        expect(describeCleanTrash("RM", 1, ["A-1"], { issuance: 0, stock: 2, recipe: 0, component: 1, forecast: 0, purchase: 0 })).toBe(
            'Cleaned 1 RM items from Trash, skipped 3 (issuance 0, stock 2, recipe 0, component 1): "A-1"',
        );
    });

    test("a Clean Trash description names the forecast skip only when it is above 0 (S8)", () => {
        expect(describeCleanTrash("FG", 0, [], { issuance: 0, stock: 0, recipe: 0, component: 0, forecast: 2, purchase: 0 })).toBe(
            "Cleaned 0 FG items from Trash, skipped 2 (issuance 0, stock 0, recipe 0, component 0, forecast 2)",
        );
    });

    test("a short list names every SKU and has no suffix", () => {
        expect(describeCleanTrash("RM", 2, ["A-1", "B-2"])).toBe('Cleaned 2 RM items from Trash: "A-1", "B-2"');
        expect(describeCleanTrash("RM", 0, [])).toBe("Cleaned 0 RM items from Trash");
    });

    test("a SKU that does not fit is left to the count", () => {
        const description = describeBulkStatus("FG", "ACTIVE", ["X".repeat(300), "Y"]);
        expect(description.length).toBeLessThanOrEqual(ACTIVITY_DESCRIPTION_MAX);
        expect(description).toEndWith(" dan 2 lainnya");
    });
});
