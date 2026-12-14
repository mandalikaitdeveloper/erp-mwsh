// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { SIDEBAR_GROUPS, filterSidebarGroups, type PermPredicate, type SidebarItemConfig } from "@/components/layout/sidebar.config";
import { Gauge, Truck } from "lucide-react";
import { PERMISSIONS } from "@/shared/permissions";
import { createElement, type ReactNode } from "react";
import { renderHook } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import type { AuthUser } from "@/features/auth/auth.schema";
import { testUser } from "./render-with-store";

const TRACKING_READ = PERMISSIONS.purchase.trackingRead;
const PO_READ = PERMISSIONS.purchase.importRead;

describe("PO Tracking menu item (AC15)", () => {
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

    it("AC22: the Purchasing menu item reads PO Tracking", () => {
        expect(titles([TRACKING_READ, PERMISSIONS.purchase.localRead])).toContain("PO Tracking");
    });

    it("hides the menu from a PO reader alone and from a tracking reader alone", () => {
        expect(titles([PO_READ])).not.toContain("PO Tracking");
        expect(titles([TRACKING_READ])).not.toContain("PO Tracking");
    });

    const leafFor = (permissions: string[], isSystem = false) => {
        const can: PermPredicate = isSystem ? () => true : canFrom(permissions);
        const purchasing = filterSidebarGroups(SIDEBAR_GROUPS, can).find((group) => group.label === "Purchasing");
        return purchasing?.items.find((entry) => entry.title === "PO Tracking");
    };

    it.each([
        ["Fragrance", PERMISSIONS.purchase.fragranceRead],
        ["Impor", PERMISSIONS.purchase.importRead],
        ["Lokal", PERMISSIONS.purchase.localRead],
    ])("opens /purchase/tracking for tracking read plus the %s category read (AC20)", (_name, category) => {
        expect(leafFor([TRACKING_READ, category])?.url).toBe("/purchase/tracking");
    });

    it("hides the item for a category reader without tracking read, and for tracking read with the write grant only", () => {
        for (const category of [PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.localRead]) {
            expect(leafFor([category])).toBeUndefined();
        }
        expect(leafFor([PERMISSIONS.purchase.trackingWrite, PERMISSIONS.purchase.importRead])).toBeUndefined();
    });

    it("shows the item for the system position", () => {
        expect(leafFor([], true)?.url).toBe("/purchase/tracking");
    });

    it("uses the real permission hook: a system account with no grants sees the item, a plain account with none does not", () => {
        const visible = (user: AuthUser): boolean => {
            const store = createStore();
            store.set(currentUserAtom, user);
            const wrapper = ({ children }: { children: ReactNode }) => createElement(Provider, { store }, children);
            const { result } = renderHook(() => usePermissions(), { wrapper });
            // The same predicate the shell builds in use.navigation.ts, on the hook's own `hasAny`.
            const can: PermPredicate = (perm) => result.current.hasAny(Array.isArray(perm) ? perm : [perm]);
            const purchasing = filterSidebarGroups(SIDEBAR_GROUPS, can).find((group) => group.label === "Purchasing");
            return purchasing?.items.some((entry) => entry.title === "PO Tracking") ?? false;
        };
        expect(visible(testUser([], { is_system: true }))).toBe(true);
        expect(visible(testUser([]))).toBe(false);
    });

    it("shows the menu for tracking read plus any category read", () => {
        expect(titles([TRACKING_READ, PERMISSIONS.purchase.localRead])).toContain("PO Tracking");
        expect(titles([TRACKING_READ, PERMISSIONS.purchase.fragranceRead])).toContain("PO Tracking");
    });

    it("links to the list report with the tracking read key as an extra requirement", () => {
        const purchasing = SIDEBAR_GROUPS.find((group) => group.label === "Purchasing");
        const item = purchasing?.items.find((entry) => entry.title === "PO Tracking");
        expect(item?.url).toBe("/purchase/tracking");
        expect(item?.allOf).toEqual([TRACKING_READ]);
    });
});

describe("PO Delivery menu item (BR28)", () => {
    const canFrom = (permissions: string[]): PermPredicate => (perm) => {
        const keys = Array.isArray(perm) ? perm : [perm];
        return keys.some((key) => permissions.includes(key));
    };
    const purchasingItems = (permissions: string[], isSystem = false) => {
        const can: PermPredicate = isSystem ? () => true : canFrom(permissions);
        return filterSidebarGroups(SIDEBAR_GROUPS, can).find((group) => group.label === "Purchasing")?.items ?? [];
    };

    it("is a second entry of the Purchase menu that opens /purchase/delivery, next to PO Tracking", () => {
        const items = purchasingItems([TRACKING_READ, PERMISSIONS.purchase.localRead]);
        const titles = items.map((item) => item.title);
        expect(titles.indexOf("PO Delivery")).toBe(titles.indexOf("PO Tracking") + 1);
        expect(items.find((item) => item.title === "PO Delivery")?.url).toBe("/purchase/delivery");
    });

    it("uses the same gate as PO Tracking: tracking read plus a category read", () => {
        const purchasing = SIDEBAR_GROUPS.find((group) => group.label === "Purchasing");
        const tracking = purchasing?.items.find((entry) => entry.title === "PO Tracking");
        const deliveryItem = purchasing?.items.find((entry) => entry.title === "PO Delivery");
        expect(deliveryItem?.perm).toEqual(tracking?.perm);
        expect(deliveryItem?.allOf).toEqual(tracking?.allOf);
        expect(deliveryItem?.allOf).toEqual([TRACKING_READ]);
    });

    it.each([
        ["a PO reader alone", [PO_READ]],
        ["a tracking reader alone", [TRACKING_READ]],
        ["tracking write with a category read but no tracking read", [PERMISSIONS.purchase.trackingWrite, PO_READ]],
    ])("hides the item from %s", (_name, permissions) => {
        expect(purchasingItems(permissions).some((item) => item.title === "PO Delivery")).toBe(false);
    });

    it.each([
        ["Fragrance", PERMISSIONS.purchase.fragranceRead],
        ["Impor", PERMISSIONS.purchase.importRead],
        ["Lokal", PERMISSIONS.purchase.localRead],
    ])("shows the item for tracking read plus the %s category read", (_name, category) => {
        expect(purchasingItems([TRACKING_READ, category]).some((item) => item.title === "PO Delivery")).toBe(true);
    });

    it("shows the item for the system position", () => {
        expect(purchasingItems([], true).some((item) => item.title === "PO Delivery")).toBe(true);
    });
});

describe("PO Tracking and PO Delivery sidebar icons (IP-AC11)", () => {
    const entries = (): SidebarItemConfig[] => {
        const found: SidebarItemConfig[] = [];
        const walk = (items: SidebarItemConfig[]) => {
            for (const item of items) {
                found.push(item);
                if (item.items) walk(item.items);
            }
        };
        SIDEBAR_GROUPS.forEach((group) => walk(group.items));
        return found;
    };
    const byTitle = (title: string) => entries().find((entry) => entry.title === title);

    it("PO Tracking uses Gauge and PO Delivery uses Truck", () => {
        expect(byTitle("PO Tracking")?.icon).toBe(Gauge);
        expect(byTitle("PO Delivery")?.icon).toBe(Truck);
    });

    it("no other entry uses the icon of PO Tracking or PO Delivery", () => {
        const others = entries().filter((entry) => entry.title !== "PO Tracking" && entry.title !== "PO Delivery");
        expect(others.some((entry) => entry.icon === Gauge)).toBe(false);
        expect(others.some((entry) => entry.icon === Truck)).toBe(false);
    });
});
