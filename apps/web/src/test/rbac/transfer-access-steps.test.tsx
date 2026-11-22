// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { WAREHOUSE_ACCESS_REQUIRED_KEYS } from "@erp/shared/rbac/warehouse-access";
import { TransferAccessSteps } from "@/features/rbac/role/components/transfer-access-steps";

test("shows missing Warehouse access and opens the Gudang panel", () => {
    const onOpenWarehouseAccess = vi.fn();
    render(<TransferAccessSteps selected={new Set()} catalog={[]} onOpenWarehouseAccess={onOpenWarehouseAccess} />);

    expect(screen.getByText("Langkah 1 Akses Gudang:")).toBeDefined();
    expect(screen.getByText("Belum diatur")).toBeDefined();
    expect(screen.getByText("Akses Gudang belum diatur. Aksi transfer hanya berlaku di gudang yang ada di Akses Gudang. Pilih Akses Gudang lebih dulu.")).toBeDefined();
    const warning = screen.getByRole("alert");
    expect(warning.className).toContain("bg-warning/10");
    expect(warning.className).toContain("text-warning");
    expect(warning.className).not.toContain("text-destructive");
    fireEvent.click(screen.getByRole("button", { name: "Buka Akses Gudang" }));
    expect(onOpenWarehouseAccess).toHaveBeenCalledOnce();
});

test("shows Semua gudang when the global read key is selected", () => {
    render(<TransferAccessSteps selected={new Set([PERMISSIONS.warehouse.read])} catalog={[]} onOpenWarehouseAccess={vi.fn()} />);
    expect(screen.getByText("Semua gudang")).toBeDefined();
});

test("shows specific Warehouse names from the permission catalog", () => {
    render(<TransferAccessSteps
        selected={new Set(["warehouse:read:gfg-sby"])}
        catalog={[{ key: "warehouse:read:gfg-sby", description: "Lihat gudang Pusat SBY", module: "warehouse" }]}
        onOpenWarehouseAccess={vi.fn()}
    />);
    expect(screen.getByText("Gudang tertentu: Pusat SBY")).toBeDefined();
});

test("shows AC51 alert for saved transfer keys without Warehouse access", () => {
    const selected = new Set([PERMISSIONS.warehouse.transferRead, PERMISSIONS.warehouse.transferWrite]);
    render(<TransferAccessSteps
        selected={selected}
        catalog={WAREHOUSE_ACCESS_REQUIRED_KEYS.map((key) => ({ key, description: key, module: "warehouse" }))}
        onOpenWarehouseAccess={vi.fn()}
    />);
    expect(screen.getByRole("alert").textContent).toContain("Aksi transfer berikut belum berlaku karena Jabatan ini belum punya Akses Gudang:");
    expect(screen.getByRole("alert").textContent).toContain(PERMISSIONS.warehouse.transferRead);
    expect(screen.getByRole("alert").textContent).toContain(PERMISSIONS.warehouse.transferWrite);
});

test("does not list opname keys in the transfer alert", () => {
    const selected = new Set([
        PERMISSIONS.warehouse.transferRead,
        PERMISSIONS.warehouse.opnameRead,
        PERMISSIONS.warehouse.opnameApprove,
    ]);
    render(<TransferAccessSteps
        selected={selected}
        catalog={WAREHOUSE_ACCESS_REQUIRED_KEYS.map((key) => ({ key, description: key, module: "warehouse" }))}
        onOpenWarehouseAccess={vi.fn()}
    />);
    const alert = screen.getByRole("alert").textContent ?? "";
    expect(alert).toContain("Aksi transfer berikut belum berlaku karena Jabatan ini belum punya Akses Gudang:");
    expect(alert).toContain(PERMISSIONS.warehouse.transferRead);
    expect(alert).not.toContain(PERMISSIONS.warehouse.opnameRead);
    expect(alert).not.toContain(PERMISSIONS.warehouse.opnameApprove);
});

test("renders Stock Opname step-2 label and lists only opname keys when saved without Warehouse access", () => {
    const opnameKeys = [
        PERMISSIONS.warehouse.opnameRead,
        PERMISSIONS.warehouse.opnameWrite,
        PERMISSIONS.warehouse.opnameApprove,
        PERMISSIONS.warehouse.opnameTolerance,
    ];
    const catalog = WAREHOUSE_ACCESS_REQUIRED_KEYS.map((key) => ({ key, description: key, module: "warehouse" }));
    const { rerender } = render(<TransferAccessSteps
        selected={new Set([PERMISSIONS.warehouse.transferRead])}
        catalog={catalog}
        scopeKeys={opnameKeys}
        stepLabel="Level Stock Opname"
        onOpenWarehouseAccess={vi.fn()}
    />);
    expect(screen.getByText("Langkah 2 Level Stock Opname")).toBeDefined();
    expect(screen.getByRole("alert").textContent).toBe("Akses Gudang belum diatur. Level Stock Opname hanya berlaku di gudang yang ada di Akses Gudang. Pilih Akses Gudang lebih dulu.");

    rerender(<TransferAccessSteps
        selected={new Set([PERMISSIONS.warehouse.transferRead, PERMISSIONS.warehouse.opnameRead, PERMISSIONS.warehouse.opnameApprove])}
        catalog={catalog}
        scopeKeys={opnameKeys}
        stepLabel="Level Stock Opname"
        onOpenWarehouseAccess={vi.fn()}
    />);
    const alert = screen.getByRole("alert").textContent ?? "";
    expect(alert).toContain("Level Stock Opname berikut belum berlaku karena Jabatan ini belum punya Akses Gudang:");
    expect(alert).toContain(PERMISSIONS.warehouse.opnameRead);
    expect(alert).toContain(PERMISSIONS.warehouse.opnameApprove);
    expect(alert).not.toContain(PERMISSIONS.warehouse.transferRead);
});
