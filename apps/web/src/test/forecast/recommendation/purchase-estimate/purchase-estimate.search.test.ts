import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parsePurchaseEstimateSearch } from "@/features/forecast/recommendation/purchase-estimate/purchase-estimate.search";

const PROJECTION = "3e2c7f5b-8a9d-4eaf-b0c1-324d5e6f7081";

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-15T10:00:00+07:00"));
});
afterEach(() => {
    vi.useRealTimers();
});

describe("purchase estimate search (AC3, AB2 client)", () => {
    it("AC3: no params on 2027-01-15 WIB gives January 2027, RM_GROUP, FFO", () => {
        expect(parsePurchaseEstimateSearch({})).toEqual({ month: 1, year: 2027, kind: "RM_GROUP", key: "FFO" });
    });

    it("reads the month in WIB, not in UTC", () => {
        vi.setSystemTime(new Date("2026-12-31T20:00:00Z"));
        expect(parsePurchaseEstimateSearch({})).toMatchObject({ month: 1, year: 2027 });
    });

    it("keeps valid params", () => {
        expect(parsePurchaseEstimateSearch({ month: 6, year: 2028, kind: "RM_GROUP", key: "FP_LOCAL" })).toEqual({ month: 6, year: 2028, kind: "RM_GROUP", key: "FP_LOCAL" });
        expect(parsePurchaseEstimateSearch({ month: "6", year: "2028", kind: "PRODEV", key: PROJECTION })).toEqual({ month: 6, year: 2028, kind: "PRODEV", key: PROJECTION });
        expect(parsePurchaseEstimateSearch({ kind: "DISCONTINUE", key: "DISCONTINUE" })).toEqual({ month: 1, year: 2027, kind: "DISCONTINUE", key: "DISCONTINUE" });
    });

    it("AB2: month 13 falls back to the current month and keeps the other params", () => {
        expect(parsePurchaseEstimateSearch({ month: 13, year: 2028, key: "FP_LOCAL" })).toEqual({ month: 1, year: 2028, kind: "RM_GROUP", key: "FP_LOCAL" });
    });

    it("AB2: an unknown kind falls back to the default unit", () => {
        expect(parsePurchaseEstimateSearch({ kind: "OTHER", key: "FFO", month: 5 })).toEqual({ month: 5, year: 2027, kind: "RM_GROUP", key: "FFO" });
    });

    it("AB2: a key that does not fit the kind falls back to the default unit", () => {
        expect(parsePurchaseEstimateSearch({ kind: "PRODEV", key: "FFO", month: 5 })).toEqual({ month: 5, year: 2027, kind: "RM_GROUP", key: "FFO" });
        expect(parsePurchaseEstimateSearch({ kind: "RM_GROUP", key: "NOPE", month: 5 })).toEqual({ month: 5, year: 2027, kind: "RM_GROUP", key: "FFO" });
        expect(parsePurchaseEstimateSearch({ kind: "DISCONTINUE", key: "FFO" })).toEqual({ month: 1, year: 2027, kind: "RM_GROUP", key: "FFO" });
    });

    it("drops a param the page does not know", () => {
        expect(parsePurchaseEstimateSearch({ page: 2, search: "x" })).toEqual({ month: 1, year: 2027, kind: "RM_GROUP", key: "FFO" });
    });
});
