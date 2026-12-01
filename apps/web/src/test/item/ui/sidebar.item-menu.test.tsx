// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnchorHTMLAttributes } from "react";
import { getDefaultStore } from "jotai";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import { PERMISSIONS } from "@/shared/permissions";
import { seedRmIssuance } from "../../inventory/issuance/rm/rm-issuance-flag";

const state = vi.hoisted(() => ({ location: { pathname: "/", search: {} as Record<string, unknown> }, permissions: [] as string[] }));
vi.mock("@/features/purchase/po/use.po", () => ({
    usePurchaseSettings: () => ({ poApprovalEnabled: false, isReady: true, isLoading: false, isError: false, refetch: vi.fn() }),
    usePendingApprovalCount: () => ({ count: null, status: "pending" }),
}));
vi.mock("@/features/me/sso/use.sso", () => ({ useSsoApps: () => ({ apps: [], isLoading: false, isError: false }), useActionSso: vi.fn() }));
vi.mock("@/features/forecast/settings/use.settings", () => ({ useGlobalSettings: () => ({ data: { fg_forecast_active: false } }) }));
vi.mock("@/features/warehouse/my-tasks/use.my-tasks", () => ({ useMyTasksCount: () => ({ transfer: null, opname: null, status: "pending" }) }));
vi.mock("@tanstack/react-router", () => ({
    useRouterState: ({ select }: { select: (router: { location: typeof state.location }) => unknown }) => select(state),
    Link: ({ to, search, onClick, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string; search?: Record<string, unknown> }) => {
        const query = new URLSearchParams(Object.entries(search ?? {}).filter(([, value]) => value !== undefined).map(([key, value]) => [key, String(value)])).toString();
        return <a href={`${to}${query ? `?${query}` : ""}`} {...props} onClick={(event) => { event.preventDefault(); onClick?.(event); }} />;
    },
}));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ hasAny: (keys: string[]) => keys.some(key => state.permissions.includes(key)) }),
}));

afterEach(cleanup);
beforeEach(() => {
    state.location = { pathname: "/", search: {} };
    state.permissions = [];
    // The menu reads `account.features.rm_issuance_enabled` from the default jotai store (BR4); it starts false.
    seedRmIssuance(getDefaultStore(), false);
});

describe("AC18 sidebar item menus (BR13)", () => {
    it("shows Finish Goods and hides Raw Material for a user with item:fg:read only", () => {
        state.permissions = [PERMISSIONS.item.fgRead];
        render(<SidebarNav />);
        const finishGoods = screen.getByRole("link", { name: "Finish Goods" });
        expect(finishGoods.getAttribute("href")).toBe("/item/fg");
        expect(screen.queryByRole("link", { name: "Raw Material" })).toBeNull();
    });

    it("shows Raw Material and hides Finish Goods for a user with item:rm:read only", () => {
        state.permissions = [PERMISSIONS.item.rmRead];
        render(<SidebarNav />);
        // L055, N7: a user with the issuance key also sees a "Raw Material" link, so the item menu is found by href.
        expect(screen.getAllByRole("link", { name: "Raw Material" }).map((link) => link.getAttribute("href"))).toEqual(["/item/rm"]);
        expect(screen.queryByRole("link", { name: "Finish Goods" })).toBeNull();
    });

    it("AC25: shows Finish Goods and the old menu as Finished Good (Lama) for item:fg-issuance:read", () => {
        state.permissions = [PERMISSIONS.item.fgIssuanceRead, PERMISSIONS.inventory.fgIssuanceRead];
        state.location = { pathname: "/item/issuance/fg", search: {} };
        render(<SidebarNav />);
        expect(screen.getByRole("link", { name: "Finish Goods" }).getAttribute("href")).toBe("/item/issuance/fg");
        expect(screen.getByRole("link", { name: "Finished Good (Lama)" }).getAttribute("href")).toBe("/inventory/issuance/fg");
        expect(screen.queryByRole("link", { name: "Raw Material" })).toBeNull();
    });

    it("N7: shows both Raw Material links, scoped by href, for a user with both RM keys while the flag is true", () => {
        seedRmIssuance(getDefaultStore(), true);
        state.permissions = [PERMISSIONS.item.rmRead, PERMISSIONS.item.rmIssuanceRead];
        state.location = { pathname: "/item/issuance/rm", search: {} };
        render(<SidebarNav />);
        const hrefs = screen.getAllByRole("link", { name: "Raw Material" }).map((link) => link.getAttribute("href"));
        expect(hrefs.sort()).toEqual(["/item/issuance/rm", "/item/rm"]);
    });

    it("AC11: with FG Forecast active the Issuance group has no Raw Material item and keeps Finish Goods", () => {
        state.permissions = [PERMISSIONS.item.fgIssuanceRead, PERMISSIONS.item.rmIssuanceRead, PERMISSIONS.item.rmRead];
        state.location = { pathname: "/item/issuance/fg", search: {} };
        render(<SidebarNav />);
        const hrefs = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
        expect(hrefs).toContain("/item/issuance/fg");
        expect(hrefs).not.toContain("/item/issuance/rm");
        // The item master menu "Raw Material" (`/item/rm`) is a different menu and stays (item:rm:read).
        expect(hrefs).toContain("/item/rm");
    });

    it("AC11: a user with item:rm-issuance:read only sees no Issuance group while the flag is false", () => {
        state.permissions = [PERMISSIONS.item.rmIssuanceRead];
        render(<SidebarNav />);
        expect(screen.queryByRole("link", { name: "Raw Material" })).toBeNull();
        expect(screen.queryByText("Issuance")).toBeNull();
    });
});
