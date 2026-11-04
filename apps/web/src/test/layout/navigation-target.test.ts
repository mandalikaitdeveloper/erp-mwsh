import { describe, expect, it } from "vitest";
import { navigationTarget } from "@/components/layout/navigation-target";

describe("navigation destinations", () => {
    it("keeps purchase redirects and ordinary destinations unchanged", () => {
        for (const to of ["/", "/me", "/settings", "/purchase/draft/import", "/purchase/po/fragrance"]) {
            expect(navigationTarget({ url: to }, "/inventory/fg", { page: 8 })).toEqual({ to, search: undefined });
        }
    });

    it.each(["FFO", "FP_IMPORT", "FP_LOCAL", "TESTER"] as const)("opens the requested RM group %s", group => {
        expect(navigationTarget({ url: "/forecast/rm", rmPlanningGroup: group }, "/inventory/rm", {})).toEqual({
            to: "/forecast/rm", search: { group, page: 1, sortBy: undefined, sortOrder: "desc" },
        });
    });

    it("preserves RM context and resets the page when switching groups", () => {
        const target = navigationTarget({ url: "/forecast/rm", rmPlanningGroup: "TESTER" }, "/forecast/rm", {
            group: "FFO", start_month: 10, start_year: 2026, page: 4, sortBy: "code", sortOrder: "asc",
        });
        expect(target?.search).toMatchObject({ group: "TESTER", start_month: 10, start_year: 2026, page: 1, sortOrder: "desc" });
        expect(target?.search).toHaveProperty("sortBy", undefined);
    });

    it("clears the RM group when opening the master view", () => {
        expect(navigationTarget({ url: "/forecast/rm", rmPlanningGroup: "ALL" }, "/forecast/rm", { group: "FFO" })?.search)
            .toMatchObject({ group: undefined, page: 1, sortOrder: "asc" });
    });

    it("preserves valid recipe horizons but rejects invalid context", () => {
        expect(navigationTarget({ url: "/forecast/recipe" }, "/forecast", { horizon: 12 })?.search).toEqual({ horizon: 12 });
        expect(navigationTarget({ url: "/forecast/recipe" }, "/forecast/others", { horizon: 13 })?.search).toEqual({});
        expect(navigationTarget({ url: "/forecast/recipe" }, "/me", { horizon: 12 })?.search).toBeUndefined();
    });

    it.each([undefined, "https://example.com", "//example.com", "javascript:alert(1)"])("rejects a missing or external destination %s", url => {
        expect(navigationTarget({ url }, "/", {})).toBeNull();
    });
});
