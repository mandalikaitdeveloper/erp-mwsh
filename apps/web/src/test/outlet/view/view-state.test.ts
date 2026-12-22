import { expect, it } from "vitest";
import { currentPeriod, normalizeViewSearch, changeViewQuery, validPage, viewFilterOptions } from "@/features/outlet/view/view-state";
it("Jakarta default period canonicalizes missing/empty query fields", () => {
    expect(currentPeriod(new Date("2026-04-30T18:00:00Z"))).toEqual({ month: 5, year: 2026 });
    expect(normalizeViewSearch({ month: "4", year: "2026", search: " " }, new Date("2026-06-01Z"))).toEqual({ month: 4, year: 2026, page: 1, take: 25, search: undefined });
    expect(() => normalizeViewSearch({ month: 4, year: 2026, date: "2026-05-01" })).toThrow();
});
it("retains URL filter code absent from current period options", () => {
    const options = viewFilterOptions([{ code: "A", name: "Outlet A" }], "OLD");
    expect(options).toContainEqual({ value: "OLD", label: "OLD — Tidak tersedia pada periode ini" });
    expect(viewFilterOptions([{ code: "A", name: null }], "A")).toEqual([{ value: "A", label: "A — Nama tidak tersedia" }]);
});
it("filters reset pagination and period change clears incompatible date", () => {
    const query = { month: 4, year: 2026, page: 8, take: 25, date: "2026-04-01" };
    expect(changeViewQuery(query, { search: "FG" }).page).toBe(1);
    expect(changeViewQuery(query, { month: 5 }).date).toBeUndefined();
    expect(changeViewQuery(query, { page: 2 }).page).toBe(2);
    expect(validPage(8, 26, 25)).toBe(2);
    expect(validPage(8, 0, 25)).toBe(1);
});
it("a URL take outside 1-500 falls back to 25 without a throw; take 500 stays (AC6, BR3)", () => {
    const now = new Date("2026-06-01Z");
    for (const take of ["9999", 9999, "0", 0, "-5", "abc", "501", "2.5"]) {
        expect(normalizeViewSearch({ month: "4", year: "2026", take }, now).take, String(take)).toBe(25);
    }
    expect(normalizeViewSearch({ month: "4", year: "2026", take: "500" }, now).take).toBe(500);
    expect(normalizeViewSearch({ month: "4", year: "2026", take: "250" }, now).take).toBe(250);
});
