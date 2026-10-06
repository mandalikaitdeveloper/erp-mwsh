// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnchorHTMLAttributes } from "react";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import { PERMISSIONS } from "@/shared/permissions";

const state = vi.hoisted(() => ({ location: { pathname: "/", search: {} as Record<string, unknown> }, permissions: [] as string[] }));
vi.mock("@tanstack/react-router", () => ({
    useRouterState: ({ select }: { select: (router: { location: typeof state.location }) => unknown }) => select(state),
    Link: ({ to, search, onClick, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string; search?: { horizon?: number } }) => <a href={`${to}${search?.horizon ? `?horizon=${search.horizon}` : ""}`} {...props} onClick={(event) => { event.preventDefault(); onClick?.(event); }} />,
}));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ hasAny: (keys: string[]) => keys.some(key => state.permissions.includes(key)) }),
}));
afterEach(cleanup);
beforeEach(() => { state.location = { pathname: "/", search: {} }; state.permissions = [PERMISSIONS.inventory.fgStockRead]; });

describe("collapsed sidebar navigation", () => {
    it.each([1, 4, 12])("passes Forecast horizon %s into Recipes navigation", horizon => {
        state.location = { pathname: "/forecast", search: { horizon, start_year: 2020, start_month: 1 } };
        state.permissions = [PERMISSIONS.forecastRecipe.read];
        render(<SidebarNav />);
        fireEvent.click(screen.getByRole("button", { name: "Forecast FG" }));
        expect(screen.getByRole("link", { name: "Resep (BOM)" }).getAttribute("href")).toBe(`/forecast/recipe?horizon=${horizon}`);
    });
    it("does not forward an invalid Forecast horizon", () => {
        state.location = { pathname: "/forecast/others", search: { horizon: 13 } };
        state.permissions = [PERMISSIONS.forecastRecipe.read];
        render(<SidebarNav />);
        fireEvent.click(screen.getByRole("button", { name: "Forecast FG" }));
        expect(screen.getByRole("link", { name: "Resep (BOM)" }).getAttribute("href")).toBe("/forecast/recipe");
    });
    it("opens nested navigation filtered by permission and closes after choosing a link", () => {
        const onNavigate = vi.fn();
        render(<SidebarNav collapsed onNavigate={onNavigate} />);
        fireEvent.click(screen.getByRole("button", { name: "Inventory" }));
        expect(screen.getByRole("dialog")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Produk Jadi (FG)" }));
        expect(screen.queryByText("Bahan Baku (RM)")).toBeNull();
        expect(screen.getByText("Stok FG")).toBeTruthy();
        expect(screen.queryByText("Import Stok FG")).toBeNull();
        fireEvent.click(screen.getByRole("link", { name: "Stok FG" }));
        expect(onNavigate).toHaveBeenCalledOnce();
        expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("closes the flyout with Escape and returns focus to its trigger", async () => {
        render(<SidebarNav collapsed />);
        const trigger = screen.getByRole("button", { name: "Inventory" });
        fireEvent.click(trigger);
        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
        expect(screen.queryByRole("dialog")).toBeNull();
        await waitFor(() => expect(document.activeElement).toBe(trigger));
    });
});
