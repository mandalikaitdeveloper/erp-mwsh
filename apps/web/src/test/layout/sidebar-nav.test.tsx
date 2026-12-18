// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnchorHTMLAttributes } from "react";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import { PERMISSIONS } from "@/shared/permissions";

const state = vi.hoisted(() => ({ location: { pathname: "/", search: {} as Record<string, unknown> }, permissions: [] as string[], fgActive: false, approvalEnabled: true, approvalReady: true, pending: 0 as number | null, myTasks: { transfer: null, opname: null } as { transfer: number | null; opname: number | null } }));
vi.mock("@/features/purchase/po/use.po", () => ({
    usePurchaseSettings: () => ({ poApprovalEnabled: state.approvalEnabled, isReady: state.approvalReady, isLoading: false, isError: false, refetch: vi.fn() }),
    usePendingApprovalCount: (enabled: boolean) => ({ count: enabled && state.pending !== null ? state.pending : null, status: state.pending === null ? "pending" : "success" }),
}));
vi.mock("@/features/warehouse/my-tasks/use.my-tasks", () => ({
    useMyTasksCount: () => ({ ...state.myTasks, status: state.myTasks.transfer === null && state.myTasks.opname === null ? "pending" : "success" }),
}));
vi.mock("@/features/me/sso/use.sso", () => ({ useSsoApps: () => ({ apps: [], isLoading: false, isError: false }), useActionSso: vi.fn() }));
vi.mock("@/features/forecast/settings/use.settings", () => ({ useGlobalSettings: () => ({ data: { fg_forecast_active: state.fgActive } }) }));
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
beforeEach(() => { state.location = { pathname: "/", search: {} }; state.permissions = [PERMISSIONS.warehouse.itemStockFgRead]; state.fgActive = false; state.approvalEnabled = true; state.approvalReady = true; state.pending = 0; });

describe("collapsed sidebar navigation", () => {
    it("removes master but keeps recommendations when FG activates", () => {
        state.location = { pathname: "/forecast/rm", search: { group: "FFO" } };
        state.permissions = [PERMISSIONS.forecastRm.read];
        const view = render(<SidebarNav />);
        expect(screen.getByRole("link", { name: "Master RM" })).toBeTruthy();
        state.fgActive = true;
        view.rerender(<SidebarNav />);
        expect(screen.queryByRole("link", { name: "Master RM" })).toBeNull();
        for (const name of ["FFO", "FP Import", "FP Local"]) expect(screen.getByRole("link", { name })).toBeTruthy();
    });
    it("QA Q5 renders the two recommendation branches without a duplicate React key", () => {
        // With FG forecast active, "Forecast RM" reads "Rekomendasi" and "Sementara" reads "Rekomendasi Sementara" on staging
        // (sidebar.config.ts); the sibling key still joins the index (main PR #857, L545).
        state.location = { pathname: "/forecast/rm", search: { group: "FFO" } };
        state.permissions = [PERMISSIONS.forecastRm.read, PERMISSIONS.forecast.read];
        state.fgActive = true;
        const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
        try {
            render(<SidebarNav />);
            expect(screen.getByText("Rekomendasi")).toBeTruthy();
            expect(screen.getByText("Rekomendasi Sementara")).toBeTruthy();
            const duplicateKeys = consoleError.mock.calls.filter((call) => String(call[0]).includes("two children with the same key"));
            expect(duplicateKeys).toEqual([]);
        } finally {
            consoleError.mockRestore();
        }
    });
    it("splits RM sidebar groups and highlights only the selected group", () => {
        state.location = { pathname: "/forecast/rm", search: { group: "FP_IMPORT", start_year: 2026, start_month: 10, page: 4 } };
        state.permissions = [PERMISSIONS.forecastRm.read];
        render(<SidebarNav />);
        const selected = screen.getByRole("link", { name: "FP Import" });
        expect(selected.getAttribute("aria-current")).toBe("page");
        const query = new URL(selected.getAttribute("href")!, "http://localhost").searchParams;
        expect(query.get("group")).toBe("FP_IMPORT");
        expect(query.get("page")).toBe("1");
        expect(query.get("start_month")).toBe("10");
        for (const name of ["Master RM", "FFO", "FP Local"]) {
            expect(screen.getByRole("link", { name }).getAttribute("aria-current")).toBeNull();
        }
        expect(new URL(screen.getByRole("link", { name: "Master RM" }).getAttribute("href")!, "http://localhost").searchParams.has("group")).toBe(false);
    });
    it("opens nested navigation filtered by permission and closes after choosing a link", () => {
        const onNavigate = vi.fn();
        state.permissions = [PERMISSIONS.item.fgIssuanceRead];
        render(<SidebarNav collapsed onNavigate={onNavigate} />);
        expect(screen.queryByRole("button", { name: /^Gudang$/ })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Issuance" }));
        expect(screen.getByRole("dialog")).toBeTruthy();
        expect(screen.queryByText("Channel")).toBeNull();
        expect(screen.getByText("Finish Goods")).toBeTruthy();
        fireEvent.click(screen.getByRole("link", { name: "Finish Goods" }));
        expect(onNavigate).toHaveBeenCalledOnce();
        expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("closes the flyout with Escape and returns focus to its trigger", async () => {
        state.permissions = [PERMISSIONS.item.fgIssuanceRead];
        render(<SidebarNav collapsed />);
        const trigger = screen.getByRole("button", { name: "Issuance" });
        fireEvent.click(trigger);
        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
        expect(screen.queryByRole("dialog")).toBeNull();
        await waitFor(() => expect(document.activeElement).toBe(trigger));
    });
});

describe("purchase navigation after the old category routes redirect to /purchase/po", () => {
    it.each([
        [{ category: "IMPORT", status: "DRAFT" }],
        [{ category: "IMPORT" }],
        [{ category: "FRAGRANCE", status: "PENDING_APPROVAL" }],
        [{ category: "IMPORT", status: "ORDERED" }],
        [{ category: "LOCAL", status: "CANCELLED" }],
    ] as const)("marks the one Pesanan Pembelian item active for %o", (search) => {
        state.location = { pathname: "/purchase/po", search };
        state.permissions = [PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.localRead];
        render(<SidebarNav />);
        const current = screen.getAllByRole("link").filter((link) => link.getAttribute("aria-current") === "page");
        expect(current.map((link) => link.getAttribute("href"))).toEqual(["/purchase/po"]);
    });
});

describe("menu badge of Perlu Tindakan Saya (AC22, BR17)", () => {
    const readBoth = () => { state.permissions = [PERMISSIONS.warehouse.transferRead, PERMISSIONS.warehouse.opnameRead]; };
    const renderOpenGudang = () => {
        render(<SidebarNav />);
        fireEvent.click(screen.getByRole("button", { name: /^Gudang$/ }));
    };
    it("AC22 shows the badge 1 on Transfer Stok", () => {
        readBoth();
        state.myTasks = { transfer: 1, opname: null };
        renderOpenGudang();
        expect(screen.getByRole("link", { name: /Transfer Stok/ }).textContent).toContain("1");
    });
    it("AC22 shows no badge on Transfer Stok at count 0", () => {
        readBoth();
        state.myTasks = { transfer: 0, opname: 0 };
        renderOpenGudang();
        expect(screen.getByRole("link", { name: /Transfer Stok/ }).textContent).toBe("Transfer Stok");
    });
    it("AC22 shows no badge while the count loads or fails", () => {
        readBoth();
        state.myTasks = { transfer: null, opname: null };
        renderOpenGudang();
        expect(screen.getByRole("link", { name: /Transfer Stok/ }).textContent).toBe("Transfer Stok");
        expect(screen.getByRole("link", { name: /Stock Opname/ }).textContent).toBe("Stock Opname");
    });
    it("AC22 shows the opname count on Stock Opname", () => {
        readBoth();
        state.myTasks = { transfer: null, opname: 2 };
        renderOpenGudang();
        expect(screen.getByRole("link", { name: /Stock Opname/ }).textContent).toContain("2");
    });
    it("AC22 links Transfer Stok to the my-tasks view at count above 0", () => {
        readBoth();
        state.myTasks = { transfer: 1, opname: null };
        renderOpenGudang();
        expect(screen.getByRole("link", { name: /Transfer Stok/ }).getAttribute("href")).toBe("/warehouse/transfer?status_group=my_tasks");
    });
    it("AC22 links Transfer Stok without a parameter at count 0", () => {
        readBoth();
        state.myTasks = { transfer: 0, opname: null };
        renderOpenGudang();
        expect(screen.getByRole("link", { name: /Transfer Stok/ }).getAttribute("href")).toBe("/warehouse/transfer");
    });
    it("AC22 links Stock Opname to the my-tasks view at count above 0", () => {
        readBoth();
        state.myTasks = { transfer: null, opname: 2 };
        renderOpenGudang();
        expect(screen.getByRole("link", { name: /Stock Opname/ }).getAttribute("href")).toBe("/warehouse/stock-opname?view=my_tasks");
    });
    it("AC22 links Stock Opname without a parameter while the count loads", () => {
        readBoth();
        state.myTasks = { transfer: null, opname: null };
        renderOpenGudang();
        expect(screen.getByRole("link", { name: /Stock Opname/ }).getAttribute("href")).toBe("/warehouse/stock-opname");
    });
});

describe("Gudang › Stok Item links (N16, BR33, FS01)", () => {
    it("shows Stok Finish Goods with its link to the FG screen for the FG read key", () => {
        state.permissions = [PERMISSIONS.warehouse.itemStockFgRead];
        render(<SidebarNav />);
        fireEvent.click(screen.getByRole("button", { name: /^Gudang$/ }));
        expect(screen.getByRole("link", { name: "Stok Finish Goods" }).getAttribute("href")).toBe("/warehouse/stock/fg");
        expect(screen.queryByRole("link", { name: "Stok Raw Material" })).toBeNull();
    });
    it("shows no Stok Item link for the write key alone", () => {
        state.permissions = [PERMISSIONS.warehouse.itemStockFgWrite];
        render(<SidebarNav />);
        expect(screen.queryByRole("button", { name: /^Gudang$/ })).toBeNull();
    });
});

describe("approval inbox visibility (AC18, BR14)", () => {
    const approver = () => { state.permissions = [PERMISSIONS.purchase.localApprove, PERMISSIONS.purchase.localRead]; };
    it("shows the inbox once the read confirms approval is active, even with nothing pending", () => {
        approver();
        render(<SidebarNav />);
        expect(screen.getByRole("link", { name: /Approval PO/ })).toBeTruthy();
    });
    it("hides the inbox when approval is off, even with pending POs (AC18)", () => {
        approver();
        state.approvalEnabled = false;
        state.pending = 3;
        render(<SidebarNav />);
        expect(screen.queryByRole("link", { name: /Approval PO/ })).toBeNull();
    });
    it("hides the inbox until the mode read is confirmed, and keeps the pending filter reachable through the list", () => {
        approver();
        state.approvalReady = false;
        render(<SidebarNav />);
        expect(screen.queryByRole("link", { name: /Approval PO/ })).toBeNull();
        expect(screen.getByRole("link", { name: "Pesanan Pembelian" }).getAttribute("href")).toBe("/purchase/po");
    });
    it("shows the pending count when approval is active and POs wait", () => {
        approver();
        state.pending = 3;
        render(<SidebarNav />);
        expect(screen.getByRole("link", { name: /Approval PO/ }).textContent).toContain("3");
    });
    it("follows the confirmed mode as it changes", () => {
        approver();
        const view = render(<SidebarNav />);
        expect(screen.getByRole("link", { name: /Approval PO/ })).toBeTruthy();
        state.approvalEnabled = false;
        view.rerender(<SidebarNav />);
        expect(screen.queryByRole("link", { name: /Approval PO/ })).toBeNull();
    });
    it("never shows the inbox to a user without an approve key", () => {
        state.permissions = [PERMISSIONS.purchase.localRead];
        state.pending = 5;
        render(<SidebarNav />);
        expect(screen.queryByRole("link", { name: /Approval PO/ })).toBeNull();
    });
});
