// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, test, vi } from "vitest";
import { WarehouseSupplySection } from "@/features/warehouse/components/warehouse-supply-section";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";

const access = vi.hoisted(() => ({ permissions: new Set<string>() }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: ReactNode }) => <a>{children}</a> }));
vi.mock("@/features/warehouse/components/warehouse-supply-dialog", () => ({ WarehouseSupplyDialog: ({ open, direction }: { open: boolean; direction: string }) => open ? <div role="dialog" aria-label={direction === "supplied-from" ? "Ubah Gudang Pemasok" : "Ubah Gudang yang Dipasok"} /> : null }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: (key: string) => access.permissions.has(key), hasAny: () => false, hasAll: (keys: string[]) => keys.every((key) => access.permissions.has(key)) }),
}));

const warehouse: ResponseWarehouseDTO = {
    slug: "warehouse-a", name: "Gudang A", type: ["FINISH_GOODS"], stock_role: "STANDARD", opname_tolerance_pct: 0, address: null,
    latitude: null, longitude: null, updated_by: null, created_at: new Date(), updated_at: new Date(), deleted_at: null,
    supplied_from: [{ slug: "warehouse-b", name: "Gudang B", type: ["FINISH_GOODS"] }],
    supplies_to: [],
};

test("shows both supply relations and edits only with global read and update", () => {
    access.permissions = new Set(["warehouse:read:warehouse-a"]);
    const { rerender } = render(<WarehouseSupplySection warehouse={warehouse} />);
    expect(screen.getByRole("heading", { name: "Dipasok dari (1)" })).toBeDefined();
    expect(screen.getByText("Gudang B").closest("a")).toBeNull();
    expect(screen.getByText("Gudang ini belum memasok gudang lain.")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Ubah Dipasok dari" })).toBeNull();

    access.permissions = new Set(["warehouse:read", "warehouse:update"]);
    rerender(<WarehouseSupplySection warehouse={warehouse} />);
    fireEvent.click(screen.getByRole("button", { name: "Ubah Gudang yang Dipasok" }));
    expect(screen.getByRole("dialog", { name: "Ubah Gudang yang Dipasok" })).toBeDefined();
});

test.each([
    ["QC_INCOMING", null],
    ["STANDARD", new Date("2026-01-03")],
] as const)("hides supply network for %s Warehouses", (stock_role, deleted_at) => {
    render(<WarehouseSupplySection warehouse={{ ...warehouse, stock_role, deleted_at }} />);
    expect(screen.queryByText("Jaringan Pasokan Gudang")).toBeNull();
});
