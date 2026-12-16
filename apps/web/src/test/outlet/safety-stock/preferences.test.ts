import { expect, it } from "vitest";
import { withListWindow } from "@erp/shared/lib/boundary";
import { QueryOutletSafetyStockEchoFieldsSchema } from "@erp/shared/outlet/safety-stock/safety-stock.schema";
import { readPreferences, writePreferences, SAFETY_STOCK_PREFS_KEY, DEFAULT_SAFETY_STOCK_PREFS } from "@/features/outlet/safety-stock/safety-stock-preferences";

const storageWith = (value: string | null) => ({ getItem: () => value, setItem: () => {} });

it("returns defaults for missing, malformed or out-of-contract stored values", () => {
    expect(readPreferences(storageWith(null))).toEqual(DEFAULT_SAFETY_STOCK_PREFS);
    expect(readPreferences(storageWith("{"))).toEqual(DEFAULT_SAFETY_STOCK_PREFS);
    expect(readPreferences(storageWith(JSON.stringify({ service_level: 82, status: ["ACTIVE"], include_others: true })))).toEqual(DEFAULT_SAFETY_STOCK_PREFS);
    expect(readPreferences(storageWith(JSON.stringify({ service_level: 95, status: ["BOGUS"], include_others: true })))).toEqual(DEFAULT_SAFETY_STOCK_PREFS);
    expect(readPreferences(storageWith(JSON.stringify({ service_level: "95", status: ["ACTIVE"], include_others: true })))).toEqual(DEFAULT_SAFETY_STOCK_PREFS);
});

it("restores a valid selection and never stores a free Z value", () => {
    const stored = { service_level: 95, status: ["NEW_LAUNCHING", "DISCONTINUE"], category_slug: ["food"], include_others: false };
    expect(readPreferences(storageWith(JSON.stringify(stored)))).toEqual(stored);
    let written = "";
    writePreferences({ ...DEFAULT_SAFETY_STOCK_PREFS, service_level: 99 }, { setItem: (_key, value) => { written = value; } });
    expect(JSON.parse(written)).toEqual({ service_level: 99, status: ["ACTIVE"], include_others: true });
    expect(written).not.toContain("z_value");
});

it("storage that throws never blocks the page", () => {
    const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(readPreferences(broken)).toEqual(DEFAULT_SAFETY_STOCK_PREFS);
    expect(() => writePreferences(DEFAULT_SAFETY_STOCK_PREFS, broken)).not.toThrow();
    expect(SAFETY_STOCK_PREFS_KEY).toBe("outlet.sales-safety-stock.prefs.v2");
});

it("a selection saved under the v1 key, with FAVOURITE, is not read; the default applies (BR8, AC11)", () => {
    const v1 = JSON.stringify({ service_level: 95, status: ["ACTIVE", "FAVOURITE"], include_others: false });
    const store = new Map<string, string>([["outlet.sales-safety-stock.prefs.v1", v1]]);
    const storage = { getItem: (key: string) => store.get(key) ?? null };
    expect(readPreferences(storage)).toEqual(DEFAULT_SAFETY_STOCK_PREFS);
    expect(DEFAULT_SAFETY_STOCK_PREFS).toEqual({ service_level: 80, status: ["ACTIVE"], include_others: true });
    // A FAVOURITE value under the v2 key is out of contract and also falls back to the default.
    expect(readPreferences(storageWith(v1))).toEqual(DEFAULT_SAFETY_STOCK_PREFS);
});

it("derives from the unrefined fields schema, because a window-wrapped schema refuses .pick (ADR 0013)", () => {
    const wrapped = withListWindow(QueryOutletSafetyStockEchoFieldsSchema);
    expect(() => wrapped.pick({ service_level: true, status: true })).toThrow();
    const stored = { service_level: 95, status: ["ACTIVE"], include_others: true };
    expect(readPreferences(storageWith(JSON.stringify(stored)))).toEqual(stored);
});
