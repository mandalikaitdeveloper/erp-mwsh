// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { getAllPermissions } from "@erp/shared/rbac/permissions";
import { getPermissionScopes } from "@/features/rbac/permission/permission-scopes";
import { PermissionScopePanel } from "@/features/rbac/position/components/permission-scope-panel";

test("forecast write assignments explain the Master prerequisite and retain original selection keys", () => {
    const key = "inventory:fg-forecast:write";
    const onToggle = vi.fn();
    const onToggleScope = vi.fn();
    render(<PermissionScopePanel
        scopes={getPermissionScopes(getAllPermissions().filter((item) => item.key.startsWith("inventory:fg-forecast:")))}
        selected={new Set([key])}
        onToggle={onToggle}
        onToggleScope={onToggleScope}
    />);
    const checkbox = screen.getByRole("checkbox", { name: /Edit parameter forecast FG/ });
    expect(checkbox.getAttribute("data-state")).toBe("checked");
    expect(screen.getByText(/Tambah\/edit Finish Good/)).toBeDefined();
    fireEvent.click(checkbox);
    expect(onToggle).toHaveBeenCalledWith(key);
    fireEvent.click(screen.getByRole("button", { name: "Pilih sisanya" }));
    expect(onToggleScope).toHaveBeenCalledWith(["inventory:fg-forecast:read", key]);
});
