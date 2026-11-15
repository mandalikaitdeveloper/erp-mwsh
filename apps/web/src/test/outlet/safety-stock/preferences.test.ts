import { expect, it } from "vitest";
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

it("IM3: a stored selection with a removed status (FAVOURITE, PENDING) falls back to the defaults", () => {
    expect(readPreferences(storageWith(JSON.stringify({ service_level: 95, status: ["ACTIVE", "FAVOURITE"], include_others: true })))).toEqual(DEFAULT_SAFETY_STOCK_PREFS);
    expect(readPreferences(storageWith(JSON.stringify({ service_level: 95, status: ["PENDING"], include_others: true })))).toEqual(DEFAULT_SAFETY_STOCK_PREFS);
});

it("storage that throws never blocks the page", () => {
    const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(readPreferences(broken)).toEqual(DEFAULT_SAFETY_STOCK_PREFS);
    expect(() => writePreferences(DEFAULT_SAFETY_STOCK_PREFS, broken)).not.toThrow();
    expect(SAFETY_STOCK_PREFS_KEY).toBe("outlet.sales-safety-stock.prefs.v1");
});
