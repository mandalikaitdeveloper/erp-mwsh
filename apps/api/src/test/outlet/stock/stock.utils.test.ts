import { expect, test } from "bun:test";
import { formatPeriodMonth, likePattern, resolvePeriodMonth } from "../../../modules/application/outlet/stock/stock.utils.js";

test("resolvePeriodMonth returns the UTC first day of the given or current month", () => {
    expect(resolvePeriodMonth("2026-10").toISOString()).toBe("2026-10-01T00:00:00.000Z");
    expect(resolvePeriodMonth(undefined, new Date("2026-12-31T23:30:00.000Z")).toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(formatPeriodMonth(new Date("2026-03-01T00:00:00.000Z"))).toBe("2026-03");
});

test("likePattern escapes LIKE wildcards and the escape character", () => {
    expect(likePattern("50%")).toBe("%50\\%%");
    expect(likePattern("a_b")).toBe("%a\\_b%");
    expect(likePattern("c\\d")).toBe("%c\\\\d%");
});

test("resolvePeriodMonth and formatPeriodMonth keep years 0000-0099 literal", () => {
    const date = resolvePeriodMonth("0050-03");
    expect(date.toISOString()).toBe("0050-03-01T00:00:00.000Z");
    expect(formatPeriodMonth(date)).toBe("0050-03");
});
