// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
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
    expect(PERMISSIONS.warehouse.read).toBe("warehouse:read");
});
