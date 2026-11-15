import { describe, expect, it } from "vitest";
import { SIDEBAR_GROUPS, filterSidebarGroups, type SidebarGroupConfig, type SidebarItemConfig } from "@/components/layout/sidebar.config";
import { PERMISSIONS } from "@/shared/permissions";

const titles = (groups: SidebarGroupConfig[]): string[] => {
    const out: string[] = [];
    const walk = (items: SidebarItemConfig[]) => items.forEach((item) => { if (item.title) out.push(item.title); if (item.items) walk(item.items); });
    groups.forEach((group) => walk(group.items));
    return out;
};

const canOnly = (keys: string[]) => (perm: string | string[]) => (Array.isArray(perm) ? perm : [perm]).some((key) => keys.includes(key));

describe("Purchase menu entry Barang Umum (IM24)", () => {
    const purchasing = SIDEBAR_GROUPS.find((group) => group.label === "Purchasing");
    const entry = purchasing?.items.find((item) => item.title === "Barang Umum");

    it("links /purchase/general-items and is gated by inventory:item:read", () => {
        expect(entry).toMatchObject({ url: "/purchase/general-items", perm: PERMISSIONS.inventory.itemRead });
    });

    it("shows for a user with the read key and hides without it", () => {
        expect(titles(filterSidebarGroups(SIDEBAR_GROUPS, canOnly([PERMISSIONS.inventory.itemRead])))).toContain("Barang Umum");
        expect(titles(filterSidebarGroups(SIDEBAR_GROUPS, canOnly([PERMISSIONS.inventory.fgRead])))).not.toContain("Barang Umum");
    });
});
