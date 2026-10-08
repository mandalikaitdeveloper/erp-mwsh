import { describe, expect, it } from "vitest";
import { buildIssuanceReportRequest as fg, buildIssuanceRekapReportRequest as fgRekap } from "@/features/inventory/issuance/fg/use.issuance";
import { buildIssuanceReportRequest as rm, buildIssuanceRekapReportRequest as rmRekap } from "@/features/inventory/issuance/rm/use.issuance";

describe("issuance report snapshots", () => {
    for (const [name, build] of [["FG", fg], ["RM", rm]] as const) {
        it(`${name} ALL removes pagination and excludes selection`, () => {
            expect(build({ page: 2, take: 25, search: "rose", sortOrder: "asc" }, "ALL", ["a", "b"])).toEqual({ scope: "ALL", query: { search: "rose", sortBy: "total_qty", sortOrder: "asc" } });
        });
        it(`${name} SELECTED includes off-page IDs`, () => {
            const result = build({ page: 3, take: 25 }, "SELECTED", ["a", "b", "a"]);
            expect(result.scope === "SELECTED" ? result.selected_ids : []).toEqual(["a", "b"]);
        });
    }
    for (const [name, build] of [["FG", fgRekap], ["RM", rmRekap]] as const) {
        it(`${name} rekap preserves period and ordering`, () => {
            expect(build({ year: 2026, month: 10, page: 2, take: 25, sortOrder: "asc" }, "ALL", [])).toEqual({ scope: "ALL", query: { year: 2026, month: 10, sortBy: "total_qty", sortOrder: "asc" } });
        });
        it(`${name} rekap rejects invalid period`, () => expect(() => build({ year: 2026, month: 0 }, "ALL", [])).toThrow());
    }
    it("visible columns keep their order and omit selection and action tools", () => {
        expect(fg({ page: 1, take: 25 }, "ALL", [], ["select", "total_qty", "fg_name", "actions"]).columns).toEqual(["total_qty", "fg_name"]);
    });

});
