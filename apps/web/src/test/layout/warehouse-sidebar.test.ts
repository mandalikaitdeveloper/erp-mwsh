import { describe, expect, it } from "vitest";
import { applyMyTasksBadges, filterSidebarGroups, isPathActive, SIDEBAR_GROUPS } from "@/components/layout/sidebar.config";
import { PERMISSIONS } from "@/shared/permissions";
import type { PermissionKey } from "@/shared/permissions";

const cases: Array<[string, PermissionKey[], string[] | undefined]> = [
  ["transfer reader", [PERMISSIONS.warehouse.transferRead], ["Transfer Stok"]],
  ["opname reader", [PERMISSIONS.warehouse.opnameRead], ["Stock Opname"]],
  ["warehouse reader", [PERMISSIONS.warehouse.read], ["Daftar Gudang"]],
  ["all warehouse readers", [PERMISSIONS.warehouse.read, PERMISSIONS.warehouse.transferRead, PERMISSIONS.warehouse.opnameRead], ["Daftar Gudang", "Transfer Stok", "Stock Opname"]],
  ["FG item stock reader", [PERMISSIONS.warehouse.itemStockFgRead], ["Stok Finish Goods"]],
  ["RM item stock reader", [PERMISSIONS.warehouse.itemStockRmRead], ["Stok Raw Material"]],
  ["FG item stock write key alone", [PERMISSIONS.warehouse.itemStockFgWrite], undefined],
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

  it("does not activate Daftar Gudang on the item stock screens (N16)", () => {
    expect(isPathActive("/warehouse/item-stock/fg", "/warehouse")).toBe(false);
    expect(isPathActive("/warehouse/item-stock/rm", "/warehouse")).toBe(false);
    expect(isPathActive("/warehouse/item-stock/fg", "/warehouse/item-stock/fg")).toBe(true);
  });
});

function gudangItems(groups: ReturnType<typeof applyMyTasksBadges>) {
  return groups.flatMap((group) => group.items).find((item) => item.title === "Gudang")?.items ?? [];
}

describe("menu badge of Perlu Tindakan Saya (AC22, BR17)", () => {
  it("AC22 shows the badge 1 on Transfer Stok when the transfer count is 1", () => {
    const groups = applyMyTasksBadges(SIDEBAR_GROUPS, { transfer: 1, opname: null });
    expect(gudangItems(groups).find((item) => item.title === "Transfer Stok")?.badge).toBe(1);
  });

  it("AC22 shows the opname count on Stock Opname", () => {
    const groups = applyMyTasksBadges(SIDEBAR_GROUPS, { transfer: null, opname: 3 });
    expect(gudangItems(groups).find((item) => item.title === "Stock Opname")?.badge).toBe(3);
  });

  it("AC22 shows no badge on Transfer Stok when the count is 0", () => {
    const groups = applyMyTasksBadges(SIDEBAR_GROUPS, { transfer: 0, opname: 0 });
    expect(gudangItems(groups).find((item) => item.title === "Transfer Stok")?.badge).toBeUndefined();
    expect(gudangItems(groups).find((item) => item.title === "Stock Opname")?.badge).toBeUndefined();
  });

  it("AC22 shows no badge while the count loads or after an error (null)", () => {
    const groups = applyMyTasksBadges(SIDEBAR_GROUPS, { transfer: null, opname: null });
    expect(gudangItems(groups).find((item) => item.title === "Transfer Stok")?.badge).toBeUndefined();
    expect(gudangItems(groups).find((item) => item.title === "Stock Opname")?.badge).toBeUndefined();
  });

  it("BR17 leaves the PO approval inbox badge unchanged", () => {
    const groups = applyMyTasksBadges(SIDEBAR_GROUPS, { transfer: 2, opname: 2 });
    const inbox = groups.flatMap((group) => group.items).find((item) => item.url === "/purchase/po/approvals");
    expect(inbox?.badge).toBeUndefined();
  });

  it("AB3 counts each item from its own field only", () => {
    const groups = applyMyTasksBadges(SIDEBAR_GROUPS, { transfer: 4, opname: null });
    expect(gudangItems(groups).find((item) => item.title === "Stock Opname")?.badge).toBeUndefined();
  });
});
