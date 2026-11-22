import { describe, expect, it } from "vitest";
import { filterSidebarGroups, isPathActive, SIDEBAR_GROUPS } from "@/components/layout/sidebar.config";
import { PERMISSIONS } from "@/shared/permissions";
import type { PermissionKey } from "@/shared/permissions";

const cases: Array<[string, PermissionKey[], string[] | undefined]> = [
  ["transfer reader", [PERMISSIONS.warehouse.transferRead], ["Transfer Stok"]],
  ["opname reader", [PERMISSIONS.warehouse.opnameRead], ["Stock Opname"]],
  ["warehouse reader", [PERMISSIONS.warehouse.read], ["Daftar Gudang"]],
  ["all warehouse readers", [PERMISSIONS.warehouse.read, PERMISSIONS.warehouse.transferRead, PERMISSIONS.warehouse.opnameRead], ["Daftar Gudang", "Transfer Stok", "Stock Opname"]],
  ["user without either key", [], undefined],
];

describe("warehouse sidebar group", () => {
  it.each(cases)("filters Gudang leaves for %s", (_case, permissions, expected) => {
    const granted = new Set(permissions);
    const can = (permission: PermissionKey | PermissionKey[]) => Array.isArray(permission)
      ? permission.some((key) => granted.has(key))
      : granted.has(permission);
    const groups = filterSidebarGroups(SIDEBAR_GROUPS, can);
    const warehouse = groups.flatMap((group) => group.items).find((item) => item.title === "Gudang");
    expect(warehouse?.items?.map((item) => item.title)).toEqual(expected);
  });

  it("activates only transfer or stock opname item for their paths", () => {
    expect(isPathActive("/warehouse/transfer", "/warehouse")).toBe(false);
    expect(isPathActive("/warehouse/transfer", "/warehouse/transfer")).toBe(true);
    expect(isPathActive("/warehouse/stock-opname", "/warehouse")).toBe(false);
    expect(isPathActive("/warehouse/stock-opname", "/warehouse/stock-opname")).toBe(true);
  });
});
