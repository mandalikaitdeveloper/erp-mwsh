// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AnchorHTMLAttributes } from "react";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import { PERMISSIONS } from "@/shared/permissions";

vi.mock("@tanstack/react-router", () => ({
    useRouterState: () => "/",
    Link: ({ to, onClick, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) => <a href={to} {...props} onClick={(event) => { event.preventDefault(); onClick?.(event); }} />,
}));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ hasAny: (keys: string[]) => keys.includes(PERMISSIONS.inventory.fgStockRead) }),
}));
afterEach(cleanup);

describe("collapsed sidebar navigation", () => {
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
