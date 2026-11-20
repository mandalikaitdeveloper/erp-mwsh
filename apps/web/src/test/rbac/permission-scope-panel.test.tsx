// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { getAllPermissions } from "@erp/shared/rbac/permissions";
import { getPermissionScopes } from "@/features/rbac/permission/permission-scopes";
import { PermissionScopePanel } from "@/features/rbac/role/components/permission-scope-panel";

test("forecast write assignments explain the Master prerequisite and retain original selection keys", () => {
    const key = "inventory:fg-forecast:write";
    const onToggle = vi.fn();
    const onToggleScope = vi.fn();
    render(<PermissionScopePanel
        scopes={getPermissionScopes(getAllPermissions().filter((item) => item.key.startsWith("inventory:fg-forecast:")))}
        selected={new Set([key])}
        onToggle={onToggle}
        onToggleScope={onToggleScope}
        onScopeLevel={vi.fn()}
        delegable={() => true}
    />);
    const checkbox = screen.getByRole("checkbox", { name: /Edit parameter forecast FG/ });
    expect(checkbox.getAttribute("data-state")).toBe("checked");
    expect(screen.getByText(/Tambah\/edit Finish Good/)).toBeDefined();
    fireEvent.click(checkbox);
    expect(onToggle).toHaveBeenCalledWith(key);
    fireEvent.click(screen.getByRole("button", { name: "Pilih sisanya" }));
    expect(onToggleScope).toHaveBeenCalledWith(["inventory:fg-forecast:read", key]);
});

// #111 access level control, auto-added notice, and blocked prerequisites.
test("the level control sets the scope level and shows the current level", () => {
    const onScopeLevel = vi.fn();
    const items = [
        { key: "warehouse:read", description: "Lihat gudang", module: "warehouse" },
        { key: "warehouse:create", description: "Tambah gudang", module: "warehouse" },
        { key: "warehouse:delete", description: "Hapus gudang", module: "warehouse" },
    ];
    render(<PermissionScopePanel
        scopes={getPermissionScopes(items)}
        selected={new Set(["warehouse:read"])}
        onToggle={vi.fn()}
        onToggleScope={vi.fn()}
        onScopeLevel={onScopeLevel}
        delegable={() => true}
    />);
    const group = screen.getByRole("radiogroup", { name: "Level akses Warehouse" });
    expect(within(group).getByRole("radio", { name: "Lihat" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(within(group).getByRole("radio", { name: "Kelola" }));
    expect(onScopeLevel).toHaveBeenCalledWith(["warehouse:read", "warehouse:create", "warehouse:delete"], "manage");
});

test("a custom selection shows Kustom and a key the actor cannot delegate shows as blocked", () => {
    const items = [
        { key: "warehouse:read", description: "Lihat gudang", module: "warehouse" },
        { key: "warehouse:delete", description: "Hapus gudang", module: "warehouse" },
        { key: "warehouse:create", description: "Tambah gudang", module: "warehouse" },
    ];
    render(<PermissionScopePanel
        scopes={getPermissionScopes(items)}
        selected={new Set(["warehouse:read", "warehouse:delete"])}
        onToggle={vi.fn()}
        onToggleScope={vi.fn()}
        onScopeLevel={vi.fn()}
        delegable={(key) => key !== "warehouse:delete"}
    />);
    expect(screen.getByText("Kustom")).toBeDefined();
    expect(screen.getByText("Tidak bisa didelegasikan")).toBeDefined();
});

describe("Warehouse — Akses per Gudang panel", () => {
    const items = [
        { key: "warehouse:read", description: "Lihat data gudang", module: "warehouse" },
        { key: "warehouse:read:gfg-sby", description: "Lihat gudang Pusat SBY", module: "warehouse" },
        { key: "warehouse:read:grm-prd", description: "Lihat gudang Produksi", module: "warehouse" },
    ];
    const renderPanel = (catalogItems: typeof items, selected: string[] = [], onToggle = vi.fn()) =>
        render(<PermissionScopePanel
            scopes={getPermissionScopes(catalogItems)}
            selected={new Set(selected)}
            onToggle={onToggle}
            onToggleScope={vi.fn()}
            onScopeLevel={vi.fn()}
            delegable={() => true}
        />);

    test("lists one checkbox per Warehouse, toggles its key, and has no level control", () => {
        const onToggle = vi.fn();
        renderPanel(items, ["warehouse:read:gfg-sby"], onToggle);
        const panel = screen.getByRole("region", { name: "Warehouse — Akses per Gudang" });
        const boxes = within(panel).getAllByRole("checkbox");
        expect(boxes).toHaveLength(2);
        expect(within(panel).getByText("warehouse:read:grm-prd")).toBeDefined();
        fireEvent.click(within(panel).getByRole("checkbox", { name: /Lihat gudang Produksi/ }));
        expect(onToggle).toHaveBeenCalledWith("warehouse:read:grm-prd");
        expect(within(panel).queryByRole("radiogroup")).toBeNull();
        // The static Warehouse panel keeps its level control.
        expect(screen.getByRole("radiogroup", { name: "Level akses Warehouse" })).toBeDefined();
    });

    test("shows 'Belum ada gudang aktif.' when no Warehouse is active", () => {
        renderPanel(items.slice(0, 1));
        const panel = screen.getByRole("region", { name: "Warehouse — Akses per Gudang" });
        expect(within(panel).getByText("Belum ada gudang aktif.")).toBeDefined();
        expect(within(panel).queryAllByRole("checkbox")).toHaveLength(0);
    });
});

test("the DRP scope shows its breadcrumb, description, and the eight drp: keys (AC25)", () => {
    render(<PermissionScopePanel
        scopes={getPermissionScopes(getAllPermissions().filter((item) => item.key.startsWith("drp:")))}
        selected={new Set()}
        onToggle={vi.fn()}
        onToggleScope={vi.fn()}
        onScopeLevel={vi.fn()}
        delegable={() => true}
    />);
    const section = screen.getByRole("region", { name: "DRP" });
    expect(within(section).getByText("Aplikasi satelit / DRP")).toBeDefined();
    expect(within(section).getByText("Hak akses di dalam DRP. ERP mengirim izin ini ke DRP saat login.")).toBeDefined();
    expect(within(section).getAllByRole("checkbox")).toHaveLength(8);
    for (const description of [
        "Lihat log aktivitas DRP",
        "Bersihkan log aktivitas DRP",
        "Lihat client & API key integrasi DRP",
        "Kelola client & API key integrasi DRP",
        "Lihat katalog produk jadi di DRP",
        "Lihat gudang di DRP",
        "Lihat outlet di DRP",
        "Lihat FG Grouping di DRP",
    ]) {
        expect(within(section).getByRole("checkbox", { name: new RegExp(description.replace(/[&]/g, "\\$&")) })).toBeDefined();
    }
    expect(screen.queryByText("Lainnya")).toBeNull();
});
