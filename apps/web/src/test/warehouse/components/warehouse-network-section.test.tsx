// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { WarehouseNetworkSection } from "@/features/warehouse/components/warehouse-network-section";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";

const access = vi.hoisted(() => ({ permissions: new Set<string>() }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: ReactNode }) => <a>{children}</a> }));
vi.mock("@/features/warehouse/components/warehouse-supply-dialog", () => ({ WarehouseSupplyDialog: ({ open }: { open: boolean }) => open ? <div role="dialog" aria-label="Ubah Gudang yang Dipasok" /> : null }));
vi.mock("@/features/warehouse/outlet-supply/components/outlet-supply-dialog", () => ({ OutletSupplyDialog: ({ open }: { open: boolean }) => open ? <div role="dialog" aria-label="Ubah Outlet yang Disuplai" /> : null }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: (key: string) => access.permissions.has(key), hasAny: () => false, hasAll: (keys: string[]) => keys.every((key) => access.permissions.has(key)) }),
}));

const FULL_ACCESS = ["warehouse:read", "warehouse:update", "outlet:update", "outlet:read"];
const MUTED_LINE = "Pemasok diatur di Detail Gudang pemasok, bagian Gudang yang Dipasok.";

const warehouse: ResponseWarehouseDTO = {
    slug: "warehouse-a", name: "Gudang A", type: ["FINISH_GOODS"], stock_role: "STANDARD", opname_tolerance_pct: 0, address: null,
    latitude: null, longitude: null, updated_by: null, created_at: new Date(), updated_at: new Date(), deleted_at: null, main_kind: null,
    supplied_from: [{ slug: "warehouse-b", name: "Gudang B", type: ["FINISH_GOODS"] }],
    supplies_to: [],
    outlets: [{ slug: "outlet-1", name: "Outlet Satu", code: "O1", type: "RETAIL", priority: 1, deleted_at: null }],
};

afterEach(() => cleanup());

test("shows both supply relations and edits only with global read and update", () => {
    access.permissions = new Set(["warehouse:read:warehouse-a"]);
    const { rerender } = render(<WarehouseNetworkSection warehouse={warehouse} />);
    expect(screen.getByRole("heading", { name: "Dipasok dari (1)" })).toBeDefined();
    expect(screen.getByText("Gudang B").closest("a")).toBeNull();
    expect(screen.getByText("Gudang ini belum memasok gudang lain.")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Ubah Gudang yang Dipasok" })).toBeNull();

    access.permissions = new Set(["warehouse:read", "warehouse:update"]);
    rerender(<WarehouseNetworkSection warehouse={warehouse} />);
    fireEvent.click(screen.getByRole("button", { name: "Ubah Gudang yang Dipasok" }));
    expect(screen.getByRole("dialog", { name: "Ubah Gudang yang Dipasok" })).toBeDefined();
});

test("AC8: Dipasok dari has no Ubah and shows the muted line that names where to set it (BR7)", () => {
    access.permissions = new Set(FULL_ACCESS);
    render(<WarehouseNetworkSection warehouse={warehouse} />);

    expect(screen.getByText(MUTED_LINE)).toBeDefined();
    expect(screen.queryByRole("button", { name: /Ubah Dipasok dari/ })).toBeNull();
    // Only Gudang yang Dipasok and Outlet yang Disuplai carry an Ubah.
    expect(screen.getAllByRole("button", { name: /^Ubah/ }).map((button) => button.getAttribute("aria-label"))).toEqual([
        "Ubah Gudang yang Dipasok",
        "Ubah Outlet yang Disuplai",
    ]);
});

test("AC20: Dipasok dari of a main Warehouse shows the holder text instead of the empty text", () => {
    access.permissions = new Set(FULL_ACCESS);
    render(<WarehouseNetworkSection warehouse={{ ...warehouse, main_kind: "FINISH_GOODS", supplied_from: [] }} />);

    expect(screen.getByRole("heading", { name: "Dipasok dari (0)" })).toBeDefined();
    expect(screen.getByText("Gudang utama tidak dipasok gudang lain")).toBeDefined();
    expect(screen.queryByText(/belum punya gudang pemasok/)).toBeNull();
});

test("AC20: a Warehouse without a mark and without suppliers keeps the old empty text", () => {
    access.permissions = new Set(FULL_ACCESS);
    render(<WarehouseNetworkSection warehouse={{ ...warehouse, main_kind: null, supplied_from: [] }} />);

    expect(screen.queryByText("Gudang utama tidak dipasok gudang lain")).toBeNull();
    expect(screen.getByText(/belum punya gudang pemasok/)).toBeDefined();
});

test("AC12: a Warehouse with type RAW_MATERIAL only has no Ubah on Outlet yang Disuplai", () => {
    access.permissions = new Set(FULL_ACCESS);
    render(<WarehouseNetworkSection warehouse={{ ...warehouse, type: ["RAW_MATERIAL"], stock_role: "STANDARD" }} />);

    expect(screen.getByRole("heading", { name: "Outlet yang Disuplai (1)" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Ubah Outlet yang Disuplai" })).toBeNull();
});

test("a trashed FINISH_GOODS Warehouse has no Ubah on Outlet yang Disuplai", () => {
    access.permissions = new Set(FULL_ACCESS);
    render(<WarehouseNetworkSection warehouse={{ ...warehouse, deleted_at: new Date("2026-01-03") }} />);

    expect(screen.queryByRole("button", { name: "Ubah Outlet yang Disuplai" })).toBeNull();
});

test("AC13: Ubah of Outlet yang Disuplai is hidden without outlet:update and opens the dialog with it", () => {
    access.permissions = new Set(["warehouse:read", "warehouse:update"]);
    const { rerender } = render(<WarehouseNetworkSection warehouse={warehouse} />);
    expect(screen.queryByRole("button", { name: "Ubah Outlet yang Disuplai" })).toBeNull();

    access.permissions = new Set(FULL_ACCESS);
    rerender(<WarehouseNetworkSection warehouse={warehouse} />);
    fireEvent.click(screen.getByRole("button", { name: "Ubah Outlet yang Disuplai" }));
    expect(screen.getByRole("dialog", { name: "Ubah Outlet yang Disuplai" })).toBeDefined();
});

test("AC13: Ubah of Outlet yang Disuplai is hidden without outlet:read", () => {
    access.permissions = new Set(["warehouse:read", "warehouse:update", "outlet:update"]);
    render(<WarehouseNetworkSection warehouse={warehouse} />);
    expect(screen.queryByRole("button", { name: "Ubah Outlet yang Disuplai" })).toBeNull();
});

test("the Outlet name links to its Outlet only with outlet:read", () => {
    access.permissions = new Set(["warehouse:read"]);
    const { unmount } = render(<WarehouseNetworkSection warehouse={warehouse} />);
    expect(screen.getByText("Outlet Satu").closest("a")).toBeNull();
    unmount();

    access.permissions = new Set(["warehouse:read", "outlet:read"]);
    render(<WarehouseNetworkSection warehouse={warehouse} />);
    expect(screen.getByText("Outlet Satu").closest("a")).not.toBeNull();
});

test.each([
    ["QC_INCOMING", null],
    ["STANDARD", new Date("2026-01-03")],
] as const)("hides supply network for %s Warehouses", (stock_role, deleted_at) => {
    render(<WarehouseNetworkSection warehouse={{ ...warehouse, stock_role, deleted_at }} />);
    expect(screen.queryByText("Jaringan Pasokan Gudang")).toBeNull();
});
