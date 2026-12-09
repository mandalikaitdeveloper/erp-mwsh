import { describe, expect, it } from "vitest";
import { rmPlanningNavigation, rmPlanningGroupActive, rmMasterRedirectGroup } from "@/features/forecast/rm/planning-navigation";

describe("RM group navigation", () => {
    it("redirects only the master view when FG Forecast is active", () => {
        expect(rmMasterRedirectGroup(undefined, true)).toBe("FFO");
        expect(rmMasterRedirectGroup(undefined, false)).toBeUndefined();
        for (const group of ["FFO", "FP_IMPORT", "FP_LOCAL", "TESTER"] as const) expect(rmMasterRedirectGroup(group, true)).toBeUndefined();
    });
    it("preserves RM period and filters while resetting pagination", () => {
        expect(rmPlanningNavigation("/forecast/rm", { start_year: 2026, start_month: 10, horizon: 4, visibility: "HIDDEN", page: 8 }, "FP_IMPORT"))
            .toMatchObject({ start_year: 2026, start_month: 10, horizon: 4, visibility: "HIDDEN", page: 1, group: "FP_IMPORT" });
        expect(rmPlanningNavigation("/forecast/rm", { start_year: 2026, start_month: 10, horizon: 4, visibility: "HIDDEN", page: 8 }, "TESTER"))
            .toMatchObject({ start_year: 2026, start_month: 10, horizon: 4, visibility: "HIDDEN", page: 1, group: "TESTER" });
    });
    it("Recommendation Sementara keeps its period and filters between groups", () => {
        expect(rmPlanningNavigation("/forecast/rm-tmp", { start_year: 2026, start_month: 10, visibility: "HIDDEN", page: 8 }, "FP_LOCAL"))
            .toMatchObject({ start_year: 2026, start_month: 10, visibility: "HIDDEN", page: 1, group: "FP_LOCAL" });
    });
    it("clears group for Semua RM and does not forward unrelated route filters", () => {
        expect(rmPlanningNavigation("/forecast/rm", { group: "FFO" }, "ALL").group).toBeUndefined();
        expect(rmPlanningNavigation("/suppliers", { search: "supplier", page: 9 }, "FP_LOCAL"))
            .toEqual({ group: "FP_LOCAL", page: 1, sortBy: undefined, sortOrder: "desc" });
    });
    it.each(["FFO", "FP_IMPORT", "FP_LOCAL", "TESTER"] as const)("highlights only current %s group", group => {
        expect(rmPlanningGroupActive({ group }, group)).toBe(true);
        expect(rmPlanningGroupActive({ group }, "ALL")).toBe(false);
    });
    it("highlights Semua RM without group", () => {
        expect(rmPlanningGroupActive({}, "ALL")).toBe(true);
        expect(rmPlanningGroupActive({}, "FFO")).toBe(false);
    });
});
