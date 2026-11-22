// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { getAllPermissions } from "@erp/shared/rbac/permissions";
import { getPermissionScopes } from "@/features/rbac/permission/permission-scopes";
import { PermissionScopePanel } from "@/features/rbac/role/components/permission-scope-panel";
import { buildPermissionMeta } from "@/features/rbac/role/permission-selection";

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

// API-shaped fixtures of a satellite app (GET /rbac/permissions, docs/modules/rbac/api.md); none reads sso: or drp: from the static registry.
const app = { code: "ecommerce", name: "E-commerce" };
const appItems = [
    { key: "sso:ecommerce:access", description: "Akses aplikasi", module: "ecommerce", app, level: "view" as const, depends_on: [] },
    { key: "ecommerce:order:read", description: "Lihat order", module: "ecommerce", app, group: "Order", level: "view" as const, depends_on: [] },
    { key: "ecommerce:order:refund", description: "Refund order", module: "ecommerce", app, group: "Order", level: "full" as const, depends_on: ["ecommerce:order:read"] },
    { key: "ecommerce:stock:read", description: "Lihat stok", module: "ecommerce", app, group: "Stok", level: "view" as const, depends_on: [] },
    { key: "ecommerce:old:read", description: "Laporan lama", module: "ecommerce", app, group: "Lama", level: "view" as const, depends_on: [], retired: true },
];

test("an app scope shows its breadcrumb, description, the access key first, and the manifest groups (AC25, AC49)", () => {
    render(<PermissionScopePanel
        scopes={getPermissionScopes(appItems)}
        selected={new Set()}
        onToggle={vi.fn()}
        onToggleScope={vi.fn()}
        onScopeLevel={vi.fn()}
        delegable={() => true}
        meta={buildPermissionMeta(appItems)}
    />);
    const section = screen.getByRole("region", { name: "E-commerce" });
    expect(within(section).getByText("Aplikasi satelit / E-commerce")).toBeDefined();
    expect(within(section).getByText("Izin masuk dan hak akses di dalam E-commerce. ERP mengirim izin ini ke aplikasi saat login.")).toBeDefined();
    expect(within(section).getAllByRole("checkbox")[0]?.getAttribute("id")).toBe("permission-scope-sso-ecommerce-access");
    expect(within(section).getByText("Masuk ke E-commerce")).toBeDefined();
    expect(within(section).getAllByRole("heading", { level: 4 }).map((heading) => heading.textContent)).toEqual(["Order", "Stok", "Lama"]);
    expect(screen.queryByText("Lainnya")).toBeNull();
});

test("a retired key shows the badge; it can be unticked but not ticked (AC45)", () => {
    const onToggle = vi.fn();
    const meta = buildPermissionMeta(appItems);
    const scopes = getPermissionScopes(appItems);
    const { rerender } = render(<PermissionScopePanel scopes={scopes} selected={new Set()} onToggle={onToggle} onToggleScope={vi.fn()} onScopeLevel={vi.fn()} delegable={() => true} meta={meta} />);
    expect(screen.getByText("Tidak dipakai lagi")).toBeDefined();
    const retiredBox = () => screen.getByRole("checkbox", { name: /Laporan lama/ });
    expect(retiredBox().hasAttribute("disabled")).toBe(true);
    fireEvent.click(retiredBox());
    expect(onToggle).not.toHaveBeenCalled();

    rerender(<PermissionScopePanel scopes={scopes} selected={new Set(["ecommerce:old:read"])} onToggle={onToggle} onToggleScope={vi.fn()} onScopeLevel={vi.fn()} delegable={() => true} meta={meta} />);
    expect(retiredBox().hasAttribute("disabled")).toBe(false);
    fireEvent.click(retiredBox());
    expect(onToggle).toHaveBeenCalledWith("ecommerce:old:read");
});

test("the level control of an app scope uses the item levels, and a key the actor lacks shows as blocked (AC52)", () => {
    const onScopeLevel = vi.fn();
    render(<PermissionScopePanel
        scopes={getPermissionScopes(appItems)}
        selected={new Set(["ecommerce:order:read", "ecommerce:order:refund"])}
        onToggle={vi.fn()}
        onToggleScope={vi.fn()}
        onScopeLevel={onScopeLevel}
        delegable={(key) => key !== "ecommerce:order:refund"}
        meta={buildPermissionMeta(appItems)}
    />);
    expect(screen.getByText("Tidak bisa didelegasikan")).toBeDefined();
    const group = screen.getByRole("radiogroup", { name: "Level akses E-commerce" });
    fireEvent.click(within(group).getByRole("radio", { name: "Lihat" }));
    expect(onScopeLevel).toHaveBeenCalledWith(["sso:ecommerce:access", "ecommerce:order:read", "ecommerce:order:refund", "ecommerce:stock:read", "ecommerce:old:read"], "view");
});
