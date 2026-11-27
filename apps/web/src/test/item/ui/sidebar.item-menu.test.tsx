// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnchorHTMLAttributes } from "react";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import { PERMISSIONS } from "@/shared/permissions";

const state = vi.hoisted(() => ({ location: { pathname: "/", search: {} as Record<string, unknown> }, permissions: [] as string[] }));
vi.mock("@/features/purchase/po/use.po", () => ({
    usePurchaseSettings: () => ({ poApprovalEnabled: false, isReady: true, isLoading: false, isError: false, refetch: vi.fn() }),
    usePendingApprovalCount: () => ({ count: null, status: "pending" }),
}));
vi.mock("@/features/me/sso/use.sso", () => ({ useSsoApps: () => ({ apps: [], isLoading: false, isError: false }), useActionSso: vi.fn() }));
vi.mock("@/features/forecast/settings/use.settings", () => ({ useGlobalSettings: () => ({ data: { fg_forecast_active: false } }) }));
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
beforeEach(() => { state.location = { pathname: "/", search: {} }; state.permissions = []; });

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
        expect(screen.getByRole("link", { name: "Raw Material" }).getAttribute("href")).toBe("/item/rm");
        expect(screen.queryByRole("link", { name: "Finish Goods" })).toBeNull();
    });
});
