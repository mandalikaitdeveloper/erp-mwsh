import { describe, expect, it } from "vitest";
import { SIDEBAR_GROUPS, filterSidebarGroups, isPathActive, type SidebarItemConfig } from "@/components/layout/sidebar.config";
import { PERMISSIONS } from "@/shared/permissions";

const URL = "/forecast/discontinue";

const leaves = (items: SidebarItemConfig[]): SidebarItemConfig[] =>
    items.flatMap((item) => [...(item.url ? [item] : []), ...leaves(item.items ?? [])]);

const discontinueLeaves = (groups: typeof SIDEBAR_GROUPS) => groups.flatMap((group) => leaves(group.items)).filter((item) => item.url === URL);

describe("Forecast Discontinue sidebar entry", () => {
    it("has one entry gated by the forecast RM read key", () => {
        const entries = discontinueLeaves(SIDEBAR_GROUPS);

        expect(entries).toHaveLength(1);
        expect(entries[0]?.perm).toBe(PERMISSIONS.forecastRm.read);
    });

    it("shows for a user with the read key and hides without it", () => {
        const allowed = filterSidebarGroups(SIDEBAR_GROUPS, (perm) => [perm].flat().includes(PERMISSIONS.forecastRm.read));
        const denied = filterSidebarGroups(SIDEBAR_GROUPS, () => false);

        expect(discontinueLeaves(allowed)).toHaveLength(1);
        expect(discontinueLeaves(denied)).toHaveLength(0);
    });

    it("does not keep Forecast FG (/forecast) active on the Discontinue page", () => {
        expect(isPathActive(URL, "/forecast")).toBe(false);
        expect(isPathActive(URL, URL)).toBe(true);
    });
});
