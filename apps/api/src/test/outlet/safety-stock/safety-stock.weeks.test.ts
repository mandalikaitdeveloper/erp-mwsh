import { expect, test } from "bun:test";
import {
    isWeekIncomplete,
    jakartaToday,
    neighborsNeeded,
    ownedWeeks,
    weeklyTotals,
} from "../../../modules/application/outlet/safety-stock/safety-stock.utils.js";

const starts = (year: number, month: number) => ownedWeeks(year, month).map((week) => week.start);

test("weeks are Monday–Sunday and owned by the month of their Thursday", () => {
    expect(starts(2026, 10)).toEqual(["2026-09-28", "2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26"]);
    expect(ownedWeeks(2026, 10).at(-1)?.end).toBe("2026-11-01");
    expect(starts(2026, 11)).toEqual(["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"]);
    expect(ownedWeeks(2026, 11).at(-1)?.end).toBe("2026-11-29");
});

test("year-boundary and leap-year months own the expected week counts", () => {
    expect(starts(2026, 1)).toEqual(["2025-12-29", "2026-01-05", "2026-01-12", "2026-01-19", "2026-01-26"]);
    expect(starts(2026, 12)).toEqual(["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"]);
    expect(starts(2026, 2)).toEqual(["2026-02-02", "2026-02-09", "2026-02-16", "2026-02-23"]);
    expect(starts(2028, 2)).toEqual(["2028-01-31", "2028-02-07", "2028-02-14", "2028-02-21"]);
    expect(ownedWeeks(2028, 2).at(-1)?.end).toBe("2028-02-27");
});

test("consecutive months tile the calendar without gaps or overlaps", () => {
    const all: Array<{ start: string; end: string }> = [];
    for (let month = 1; month <= 12; month++) all.push(...ownedWeeks(2026, month));
    for (let index = 1; index < all.length; index++) {
        const previousEnd = new Date(`${all[index - 1]!.end}T00:00:00Z`).getTime();
        const currentStart = new Date(`${all[index]!.start}T00:00:00Z`).getTime();
        expect(currentStart - previousEnd).toBe(86_400_000);
    }
});

test("neighbor months are needed only when a owned week crosses the boundary", () => {
    expect(neighborsNeeded(ownedWeeks(2026, 11), 2026, 11)).toEqual({ previous: false, next: false });
    expect(neighborsNeeded(ownedWeeks(2026, 10), 2026, 10)).toEqual({ previous: true, next: true });
    expect(neighborsNeeded(ownedWeeks(2026, 2), 2026, 2)).toEqual({ previous: false, next: true });
    expect(neighborsNeeded(ownedWeeks(2028, 2), 2028, 2)).toEqual({ previous: true, next: false });
});

test("weekly totals include rows inside owned weeks only and keep empty weeks at zero", () => {
    const weeks = ownedWeeks(2026, 11);
    const totals = weeklyTotals(weeks, [
        { date: "2026-11-02", quantity: 4 },
        { date: "2026-11-08", quantity: 1 },
        { date: "2026-11-25", quantity: 2 },
        { date: "2026-11-30", quantity: 99 },
    ]);
    expect(totals).toEqual([5, 0, 0, 2]);
});

test("a week is incomplete when it ends after today or needs a missing neighbor file", () => {
    const weeks = ownedWeeks(2026, 10);
    const base = { year: 2026, month: 10, today: "2026-10-15", missingPrevious: false, missingNext: false };
    expect(isWeekIncomplete(weeks[0]!, base)).toBe(false);
    expect(isWeekIncomplete(weeks[2]!, base)).toBe(true);
    expect(isWeekIncomplete(weeks[0]!, { ...base, today: "2026-10-31", missingPrevious: true })).toBe(true);
    expect(isWeekIncomplete(weeks[4]!, { ...base, today: "2026-12-31", missingNext: true })).toBe(true);
    expect(isWeekIncomplete(weeks[4]!, { ...base, today: "2026-12-31", missingNext: false })).toBe(false);
});

test("Jakarta today uses the Asia/Jakarta calendar date", () => {
    expect(jakartaToday(new Date("2026-10-08T17:30:00Z"))).toBe("2026-10-09");
    expect(jakartaToday(new Date("2026-10-08T16:59:59Z"))).toBe("2026-10-08");
});
