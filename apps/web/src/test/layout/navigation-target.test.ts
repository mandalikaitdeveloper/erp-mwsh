import { describe, expect, it } from "vitest";
import { navigationTarget } from "@/components/layout/navigation-target";
import { applyMyTasksBadges, SIDEBAR_GROUPS, type MyTasksBadgeCounts, type SidebarItemConfig } from "@/components/layout/sidebar.config";

function findItem(items: SidebarItemConfig[], title: string): SidebarItemConfig | undefined {
    for (const item of items) {
        if (item.title === title) return item;
        const child = findItem(item.items ?? [], title);
        if (child) return child;
    }
    return undefined;
}

/** The entry link of a Gudang item after the count badges are applied (BR17, AC22). */
function myTasksLink(title: string, counts: MyTasksBadgeCounts) {
    const item = findItem(applyMyTasksBadges(SIDEBAR_GROUPS, counts).flatMap(group => group.items), title);
    if (!item) throw new Error(`menu item ${title} is missing`);
    return navigationTarget(item, "/", {});
}

describe("Perlu Tindakan Saya entry links (AC22, BR17)", () => {
    it("links Transfer Stok to the my-tasks view when the count is above 0", () => {
        expect(myTasksLink("Transfer Stok", { transfer: 2, opname: null }))
            .toEqual({ to: "/warehouse/transfer", search: { status_group: "my_tasks" } });
    });

    it.each([0, null])("links Transfer Stok without a parameter at count %s", transfer => {
        expect(myTasksLink("Transfer Stok", { transfer, opname: 3 })).toEqual({ to: "/warehouse/transfer", search: undefined });
    });

    it("links Stock Opname to the my-tasks view when the count is above 0", () => {
        expect(myTasksLink("Stock Opname", { transfer: null, opname: 3 }))
            .toEqual({ to: "/warehouse/stock-opname", search: { view: "my_tasks" } });
    });

    it.each([0, null])("links Stock Opname without a parameter at count %s", opname => {
        expect(myTasksLink("Stock Opname", { transfer: 2, opname })).toEqual({ to: "/warehouse/stock-opname", search: undefined });
    });
});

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
