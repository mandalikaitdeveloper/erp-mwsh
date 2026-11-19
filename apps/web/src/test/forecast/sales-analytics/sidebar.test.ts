import { describe, expect, it } from "vitest";
import { SIDEBAR_GROUPS, filterSidebarGroups, isPathActive, type SidebarItemConfig } from "@/components/layout/sidebar.config";
import { PERMISSIONS } from "@/shared/permissions";

const URL = "/forecast/sales-analytics";

const leaves = (items: SidebarItemConfig[]): SidebarItemConfig[] =>
    items.flatMap((item) => [...(item.url ? [item] : []), ...leaves(item.items ?? [])]);

const analyticsLeaves = (groups: typeof SIDEBAR_GROUPS) => groups.flatMap((group) => leaves(group.items)).filter((item) => item.url === URL);

describe("Forecast Sales Analytics sidebar entry", () => {
    it("has one entry titled Sales Analytics gated by the forecast read key", () => {
        const entries = analyticsLeaves(SIDEBAR_GROUPS);

        expect(entries).toHaveLength(1);
        expect(entries[0]?.title).toBe("Sales Analytics");
        expect(entries[0]?.perm).toBe(PERMISSIONS.forecast.read);
    });

    it("sits in PPIC → Forecast FG right after Forecast Others", () => {
        const ppic = SIDEBAR_GROUPS.find((group) => group.label === "PPIC");
        const forecastFg = ppic?.items.find((item) => item.title === "Forecast FG");
        const titles = forecastFg?.items?.map((item) => item.title);

        expect(titles?.indexOf("Sales Analytics")).toBe((titles?.indexOf("Forecast Others") ?? -2) + 1);
    });

    it("shows for a user with the read key and hides without it", () => {
        const allowed = filterSidebarGroups(SIDEBAR_GROUPS, (perm) => [perm].flat().includes(PERMISSIONS.forecast.read));
        const denied = filterSidebarGroups(SIDEBAR_GROUPS, () => false);

        expect(analyticsLeaves(allowed)).toHaveLength(1);
        expect(analyticsLeaves(denied)).toHaveLength(0);
    });

    it("does not keep Forecast FG (/forecast) active on the Sales Analytics page", () => {
        expect(isPathActive(URL, "/forecast")).toBe(false);
        expect(isPathActive(URL, URL)).toBe(true);
    });
});
