import { describe, expect, it } from "vitest";
import { SIDEBAR_GROUPS, filterSidebarGroups, type PermPredicate, type SidebarItemConfig } from "@/components/layout/sidebar.config";
import { PERMISSIONS } from "@/shared/permissions";

const TRACKING_READ = PERMISSIONS.purchase.trackingRead;
const PO_READ = PERMISSIONS.purchase.importRead;

describe("Pelacakan PO menu item (AC15)", () => {
    const canFrom = (permissions: string[]): PermPredicate => (perm) => {
        const keys = Array.isArray(perm) ? perm : [perm];
        return keys.some((key) => permissions.includes(key));
    };
    const titles = (permissions: string[]): string[] => {
        const found: string[] = [];
        const walk = (items: SidebarItemConfig[]) => {
            for (const item of items) {
                if (item.title) found.push(item.title);
                if (item.items) walk(item.items);
            }
        };
        filterSidebarGroups(SIDEBAR_GROUPS, canFrom(permissions)).forEach((group) => walk(group.items));
        return found;
    };

    it("hides the menu from a PO reader alone and from a tracking reader alone", () => {
        expect(titles([PO_READ])).not.toContain("Pelacakan PO");
        expect(titles([TRACKING_READ])).not.toContain("Pelacakan PO");
    });

    it("shows the menu for tracking read plus any category read", () => {
        expect(titles([TRACKING_READ, PERMISSIONS.purchase.localRead])).toContain("Pelacakan PO");
        expect(titles([TRACKING_READ, PERMISSIONS.purchase.fragranceRead])).toContain("Pelacakan PO");
    });

    it("links to the list report with the tracking read key as an extra requirement", () => {
        const purchasing = SIDEBAR_GROUPS.find((group) => group.label === "Purchasing");
        const item = purchasing?.items.find((entry) => entry.title === "Pelacakan PO");
        expect(item?.url).toBe("/purchase/tracking");
        expect(item?.allOf).toEqual([TRACKING_READ]);
    });
});
