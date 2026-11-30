// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponseRoleDTO } from "@erp/shared/rbac/role/role.schema";
import { WAREHOUSE_ACCESS_REQUIRED_KEYS } from "@erp/shared/rbac/warehouse-access";
import { createStore, Provider as JotaiProvider } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";

const catalogMock = vi.fn();
const detailMock = vi.fn();
const mutateMock = vi.fn();
vi.mock("@/features/rbac/permission/permission.service", () => ({ list: (...args: unknown[]) => catalogMock(...args) }));
vi.mock("@/features/rbac/role/role.service", () => ({ detail: (...args: unknown[]) => detailMock(...args) }));
vi.mock("@/features/rbac/role/use.role", () => ({
    useFormRole: () => ({ updatePermissions: { mutate: mutateMock, isPending: false } }),
}));

import { usePermissionEditor } from "@/features/rbac/role/use.permission-editor";

const NOW = new Date("2026-10-16T00:00:00.000Z");
const makeRole = (id: string, permissions: string[], isSystem = false): ResponseRoleDTO => ({
    id, slug: id, name: `Produksi · ${id}`,
    division: { id: "d1", name: "Produksi", slug: "produksi" },
    position: { id: `p-${id}`, name: id, slug: id, rank: isSystem ? null : 2, is_system: isSystem, is_cross_division: false },
    permissions, account_count: 0, created_at: NOW, updated_at: NOW,
});
const role = makeRole("r1", ["a"]);

function makeWrapper() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("usePermissionEditor", () => {
    beforeEach(() => {
        catalogMock.mockReset().mockResolvedValue([
            { key: "a", description: "A", module: "system" },
            { key: "b", description: "B", module: "system" },
            { key: "c", description: "C", module: "system" },
        ]);
        detailMock.mockReset().mockImplementation(async (id: string) => (id === "r1" ? role : makeRole(id, ["b", "c"])));
        mutateMock.mockReset();
    });

    test("initializes once from the Role detail and enables save only for a real diff", async () => {
        const { result } = renderHook(() => usePermissionEditor({ open: true, role }), { wrapper: makeWrapper() });
        await waitFor(() => expect(result.current.isInitialized).toBe(true));
        expect(result.current.canSave).toBe(false);
        act(() => result.current.toggleScope(["a", "b"]));
        expect(result.current.selected).toEqual(new Set(["a", "b"]));
        expect(result.current.canSave).toBe(true);
    });

    test("saves the full Role key list through useFormRole", async () => {
        const { result } = renderHook(() => usePermissionEditor({ open: true, role }), { wrapper: makeWrapper() });
        await waitFor(() => expect(result.current.isInitialized).toBe(true));
        act(() => result.current.toggleScope(["b"]));
        act(() => result.current.save());
        expect(mutateMock).toHaveBeenCalledWith({ id: "r1", body: { permissions: ["a", "b"] } }, expect.any(Object));
    });

    test("an added key the actor cannot delegate blocks the save; a saved one does not (QA Q8)", async () => {
        const delegable = (key: string) => key !== "a" && key !== "c";
        const { result } = renderHook(() => usePermissionEditor({ open: true, role, delegable }), { wrapper: makeWrapper() });
        await waitFor(() => expect(result.current.isInitialized).toBe(true));
        act(() => result.current.toggleScope(["b"]));
        expect(result.current.undelegableAdded).toEqual([]);
        expect(result.current.canSave).toBe(true);
        act(() => result.current.toggleScope(["c"]));
        expect(result.current.undelegableAdded).toEqual(["c"]);
        expect(result.current.canSave).toBe(false);
        act(() => result.current.save());
        expect(mutateMock).not.toHaveBeenCalled();
    });

    test("does not call any query when closed", async () => {
        const { result } = renderHook(() => usePermissionEditor({ open: false, role }), { wrapper: makeWrapper() });
        await act(async () => { result.current.retry(); });
        expect(catalogMock).not.toHaveBeenCalled();
        expect(detailMock).not.toHaveBeenCalled();
    });

    test("copyFrom replaces the selection with the source Role keys and records the source", async () => {
        const { result } = renderHook(() => usePermissionEditor({ open: true, role }), { wrapper: makeWrapper() });
        await waitFor(() => expect(result.current.isInitialized).toBe(true));

        await act(async () => { await result.current.copyFrom("r2"); });

        expect(detailMock).toHaveBeenCalledWith("r2");
        expect(result.current.selected).toEqual(new Set(["b", "c"]));
        expect(result.current.diff).toEqual({ added: ["b", "c"], removed: ["a"] });
        expect(result.current.copiedFrom?.id).toBe("r2");
        expect(result.current.isCopying).toBe(false);
        expect(result.current.canSave).toBe(true);
        expect(mutateMock).not.toHaveBeenCalled();
    });

    test("copyFrom ignores a system Role and the Role itself", async () => {
        detailMock.mockImplementation(async (id: string) => (id === "r1" ? role : makeRole(id, [], true)));
        const { result } = renderHook(() => usePermissionEditor({ open: true, role }), { wrapper: makeWrapper() });
        await waitFor(() => expect(result.current.isInitialized).toBe(true));

        await act(async () => { await result.current.copyFrom("developer"); });
        expect(result.current.selected).toEqual(new Set(["a"]));
        expect(result.current.copiedFrom).toBeNull();

        await act(async () => { await result.current.copyFrom("r1"); });
        expect(detailMock.mock.calls.filter(([id]) => id === "r1")).toHaveLength(1);
        expect(result.current.selected).toEqual(new Set(["a"]));
    });

    test("closing the editor clears the copy source", async () => {
        const wrapper = makeWrapper();
        const { result, rerender } = renderHook(({ open }) => usePermissionEditor({ open, role }), { wrapper, initialProps: { open: true } });
        await waitFor(() => expect(result.current.isInitialized).toBe(true));
        await act(async () => { await result.current.copyFrom("r2"); });
        expect(result.current.copiedFrom?.id).toBe("r2");
        rerender({ open: false });
        await waitFor(() => expect(result.current.copiedFrom).toBeNull());
    });
});

describe("usePermissionEditor levels and prerequisites (#111)", () => {
    const keys = ["warehouse:read", "warehouse:create", "warehouse:delete", "purchase:po:local:read", "purchase:po:local:write", "supplier:read", "inventory:rm:read", "master:charge_category:read"];
    beforeEach(() => {
        catalogMock.mockReset().mockResolvedValue(keys.map((key) => ({ key, description: key, module: key.split(":")[0] })));
        detailMock.mockReset().mockResolvedValue(makeRole("r1", ["warehouse:read"]));
        mutateMock.mockReset();
    });
    const ready = async () => {
        const hook = renderHook(() => usePermissionEditor({ open: true, role: makeRole("r1", ["warehouse:read"]) }), { wrapper: makeWrapper() });
        await waitFor(() => expect(hook.result.current.isInitialized).toBe(true));
        return hook.result;
    };

    test("setScopeLevel applies a level to the scope keys", async () => {
        const result = await ready();
        act(() => result.current.setScopeLevel(["warehouse:read", "warehouse:create", "warehouse:delete"], "manage"));
        expect([...result.current.selected].sort()).toEqual(["warehouse:create", "warehouse:read"]);
    });

    test("toggleKey on an unselected key adds its prerequisites and reports them", async () => {
        const result = await ready();
        act(() => result.current.toggleKey("purchase:po:local:write"));
        expect(result.current.selected.has("purchase:po:local:read")).toBe(true);
        expect(result.current.autoAdded.sort()).toEqual(["inventory:rm:read", "master:charge_category:read", "purchase:po:local:read", "supplier:read"]);
    });

    test("toggleKey on a needed key asks to confirm, then clears the dependents", async () => {
        const result = await ready();
        act(() => result.current.toggleKey("purchase:po:local:write"));
        act(() => result.current.toggleKey("supplier:read"));
        expect(result.current.pendingClear).toEqual({ key: "supplier:read", dependents: ["purchase:po:local:write"] });
        expect(result.current.selected.has("supplier:read")).toBe(true);
        act(() => result.current.confirmClear());
        expect(result.current.selected.has("supplier:read")).toBe(false);
        expect(result.current.selected.has("purchase:po:local:write")).toBe(false);
        expect(result.current.pendingClear).toBeNull();
    });

    test("cancelClear keeps the selection", async () => {
        const result = await ready();
        act(() => result.current.toggleKey("purchase:po:local:write"));
        act(() => result.current.toggleKey("supplier:read"));
        act(() => result.current.cancelClear());
        expect(result.current.selected.has("supplier:read")).toBe(true);
        expect(result.current.pendingClear).toBeNull();
    });

    test("a level and select-all add the prerequisites of the keys they add and report them (code review §B r1 F1)", async () => {
        const result = await ready();
        act(() => result.current.setScopeLevel(["purchase:po:local:read", "purchase:po:local:write"], "manage"));
        expect(result.current.selected.has("supplier:read")).toBe(true);
        expect(result.current.autoAdded.sort()).toEqual(["inventory:rm:read", "master:charge_category:read", "supplier:read"]);
        act(() => result.current.setScopeLevel(["purchase:po:local:read", "purchase:po:local:write"], "none"));
        act(() => result.current.toggleScope(["purchase:po:local:read", "purchase:po:local:write"]));
        expect(result.current.selected.has("inventory:rm:read")).toBe(true);
    });

    test("a key without dependents clears at once", async () => {
        const result = await ready();
        act(() => result.current.toggleKey("warehouse:read"));
        expect(result.current.pendingClear).toBeNull();
        expect(result.current.selected.has("warehouse:read")).toBe(false);
    });
});

describe("usePermissionEditor with Warehouse keys (BR14)", () => {
    const SCOPED = "warehouse:read:gfg-sby";
    const open = async (held: string[]) => {
        detailMock.mockReset().mockResolvedValue(makeRole("r1", held));
        const hook = renderHook(() => usePermissionEditor({ open: true, role: makeRole("r1", held) }), { wrapper: makeWrapper() });
        await waitFor(() => expect(hook.result.current.isInitialized).toBe(true));
        return hook.result;
    };
    beforeEach(() => {
        catalogMock.mockReset().mockResolvedValue([
            { key: "warehouse:read", description: "Lihat gudang", module: "warehouse" },
            { key: "warehouse:update", description: "Edit gudang", module: "warehouse" },
            { key: "warehouse:stock:read", description: "Lihat stok", module: "warehouse" },
            { key: SCOPED, description: "Lihat gudang GFG", module: "warehouse" },
        ]);
        mutateMock.mockReset();
    });

    test("selecting warehouse:stock:read adds no warehouse:read and lists nothing (AC23)", async () => {
        const result = await open([SCOPED]);
        act(() => result.current.toggleKey("warehouse:stock:read"));
        expect(result.current.selected).toEqual(new Set([SCOPED, "warehouse:stock:read"]));
        expect(result.current.autoAdded).toEqual([]);
    });

    test("selecting warehouse:update with only a Warehouse key adds and lists warehouse:read (BR14 revised)", async () => {
        const result = await open([SCOPED]);
        act(() => result.current.toggleKey("warehouse:update"));
        expect(result.current.autoAdded).toEqual(["warehouse:read"]);
    });

    test("selecting warehouse:update with no warehouse read key adds and lists warehouse:read (AC24)", async () => {
        const result = await open([]);
        act(() => result.current.toggleKey("warehouse:update"));
        expect(result.current.selected).toEqual(new Set(["warehouse:update", "warehouse:read"]));
        expect(result.current.autoAdded).toEqual(["warehouse:read"]);
    });

    test("clearing the last Warehouse key asks to confirm and clears the keys that need warehouse:read", async () => {
        const result = await open([SCOPED, "warehouse:stock:read"]);
        act(() => result.current.toggleKey(SCOPED));
        expect(result.current.pendingClear).toEqual({ key: SCOPED, dependents: ["warehouse:stock:read"] });
        act(() => result.current.confirmClear());
        expect(result.current.selected.size).toBe(0);
    });
});

describe("usePermissionEditor with transfer access keys (T14, BR32)", () => {
    const transferRead = "warehouse:transfer:read";
    const transferWrite = "warehouse:transfer:write";
    const specificRead = "warehouse:read:gfg-sby";
    const ready = async (held: string[] = [], copied: string[] = []) => {
        const currentRole = makeRole("r-transfer", held);
        catalogMock.mockReset().mockResolvedValue(WAREHOUSE_ACCESS_REQUIRED_KEYS.map((key) => ({
            key,
            description: key,
            module: "warehouse",
            depends_on: key === transferRead ? ["warehouse:read"] : [transferRead, "warehouse:read"],
        })));
        detailMock.mockReset().mockImplementation(async (id: string) => id === currentRole.id ? currentRole : makeRole(id, copied));
        mutateMock.mockReset();
        const hook = renderHook(() => usePermissionEditor({ open: true, role: currentRole }), { wrapper: makeWrapper() });
        await waitFor(() => expect(hook.result.current.isInitialized).toBe(true));
        return hook.result;
    };

    test("checkbox adds transfer read prerequisite without adding warehouse:read", async () => {
        const result = await ready();
        act(() => result.current.toggleKey(transferWrite));
        expect(result.current.selected).toEqual(new Set([transferWrite, transferRead]));
        expect(result.current.selected.has("warehouse:read")).toBe(false);
    });

    test("bulk selection adds no warehouse:read", async () => {
        const result = await ready();
        act(() => result.current.toggleScope(WAREHOUSE_ACCESS_REQUIRED_KEYS));
        expect(result.current.selected).toEqual(new Set(WAREHOUSE_ACCESS_REQUIRED_KEYS));
        expect(result.current.selected.has("warehouse:read")).toBe(false);
    });

    test("full access level adds transfer keys without warehouse:read", async () => {
        const result = await ready();
        act(() => result.current.setScopeLevel(WAREHOUSE_ACCESS_REQUIRED_KEYS, "full"));
        expect(result.current.selected).toEqual(new Set(WAREHOUSE_ACCESS_REQUIRED_KEYS));
        expect(result.current.selected.has("warehouse:read")).toBe(false);
    });

    test("copyFrom preserves transfer keys without adding warehouse:read", async () => {
        const result = await ready([], [transferRead, transferWrite]);
        await act(async () => { await result.current.copyFrom("r-source"); });
        expect(result.current.selected).toEqual(new Set([transferRead, transferWrite]));
        expect(result.current.selected.has("warehouse:read")).toBe(false);
    });

    test("a scoped Warehouse read key meets transfer prerequisite", async () => {
        const result = await ready([specificRead]);
        act(() => result.current.toggleKey(transferWrite));
        expect(result.current.selected).toEqual(new Set([specificRead, transferRead, transferWrite]));
        expect(result.current.selected.has("warehouse:read")).toBe(false);
    });
});

describe("usePermissionEditor warehouse access (BR16-BR18, AC32-AC36)", () => {
    const WH = ["warehouse:read", "warehouse:stock:read", "warehouse:create", "warehouse:update", "warehouse:delete", "warehouse:restore", "warehouse:read:gfg-sby", "warehouse:read:grm-prd"];
    const catalog = ["a", "drp:warehouse:read", ...WH];
    const ready = async (permissions: string[]) => {
        const held = makeRole("r1", permissions);
        catalogMock.mockReset().mockResolvedValue(catalog.map((key) => ({ key, description: key, module: key.split(":")[0] })));
        detailMock.mockReset().mockResolvedValue(held);
        mutateMock.mockReset();
        const hook = renderHook(() => usePermissionEditor({ open: true, role: held }), { wrapper: makeWrapper() });
        await waitFor(() => expect(hook.result.current.isInitialized).toBe(true));
        return hook.result;
    };

    test("Semua gudang with each level sets the exact keys (AC32)", async () => {
        const result = await ready(["a"]);
        act(() => result.current.setWarehouseAccess({ scope: "all" }));
        expect(result.current.selected).toEqual(new Set(["a", "warehouse:read"]));
        act(() => result.current.setWarehouseAccess({ level: "stock" }));
        expect(result.current.selected).toEqual(new Set(["a", "warehouse:read", "warehouse:stock:read"]));
        act(() => result.current.setWarehouseAccess({ level: "master" }));
        expect(result.current.selected).toEqual(new Set(["a", "warehouse:read", "warehouse:stock:read", "warehouse:create", "warehouse:update", "warehouse:delete", "warehouse:restore"]));
        expect(result.current.warehouseChoice).toEqual({ scope: "all", level: "master", slugs: [] });
    });

    test("Gudang tertentu sets one read key per Warehouse and drops the keys of the old choice (AC33)", async () => {
        const result = await ready(["a", "warehouse:read", "warehouse:stock:read"]);
        act(() => result.current.setWarehouseAccess({ scope: "specific", slugs: ["gfg-sby", "grm-prd"] }));
        expect(result.current.selected).toEqual(new Set(["a", "warehouse:read:gfg-sby", "warehouse:read:grm-prd", "warehouse:stock:read"]));
        expect(result.current.warehouseChoice).toEqual({ scope: "specific", level: "stock", slugs: ["gfg-sby", "grm-prd"] });
    });

    test("a change from Semua gudang with Kelola master to Gudang tertentu sets the level to Lihat data + stok", async () => {
        const result = await ready(["warehouse:read", "warehouse:stock:read", "warehouse:create", "warehouse:update", "warehouse:delete", "warehouse:restore"]);
        expect(result.current.warehouseChoice.level).toBe("master");
        act(() => result.current.setWarehouseAccess({ scope: "specific", slugs: ["gfg-sby"] }));
        expect(result.current.warehouseChoice).toEqual({ scope: "specific", level: "stock", slugs: ["gfg-sby"] });
        expect(result.current.selected).toEqual(new Set(["warehouse:read:gfg-sby", "warehouse:stock:read"]));
    });

    test("Tidak ada akses removes every warehouse key, keeps drp:warehouse:read, and remembers the level", async () => {
        const result = await ready(["a", "drp:warehouse:read", "warehouse:read", "warehouse:stock:read"]);
        act(() => result.current.setWarehouseAccess({ scope: "none" }));
        expect(result.current.selected).toEqual(new Set(["a", "drp:warehouse:read"]));
        expect(result.current.warehouseChoice).toEqual({ scope: "none", level: "stock", slugs: [] });
        act(() => result.current.setWarehouseAccess({ scope: "all" }));
        expect(result.current.selected).toEqual(new Set(["a", "drp:warehouse:read", "warehouse:read", "warehouse:stock:read"]));
    });

    test("Gudang tertentu without a Warehouse is incomplete and cannot be saved", async () => {
        const result = await ready(["warehouse:read"]);
        act(() => result.current.setWarehouseAccess({ scope: "specific", slugs: [] }));
        expect(result.current.warehouseChoice).toEqual({ scope: "specific", level: "view", slugs: [] });
        expect(result.current.warehouseIncomplete).toBe(true);
        expect(result.current.diff.removed).toEqual(["warehouse:read"]);
        expect(result.current.canSave).toBe(false);
        act(() => result.current.save());
        expect(mutateMock).not.toHaveBeenCalled();
        act(() => result.current.setWarehouseAccess({ slugs: ["gfg-sby"] }));
        expect(result.current.warehouseIncomplete).toBe(false);
        expect(result.current.canSave).toBe(true);
    });

    test("a saved set that matches no level shows the nearest choice, the keys to remove, and saves the nearest keys (AC35)", async () => {
        const result = await ready(["warehouse:read", "warehouse:create", "warehouse:update", "warehouse:delete", "warehouse:restore"]);
        expect(result.current.warehouseChoice).toEqual({ scope: "all", level: "view", slugs: [] });
        expect([...result.current.warehouseAdjusted].sort()).toEqual(["warehouse:create", "warehouse:delete", "warehouse:restore", "warehouse:update"]);
        expect(result.current.selected).toEqual(new Set(["warehouse:read"]));
        expect(result.current.canSave).toBe(true);
        act(() => result.current.save());
        expect(mutateMock).toHaveBeenCalledWith({ id: "r1", body: { permissions: ["warehouse:read"] } }, expect.any(Object));
    });

    test("a saved set that matches a level has no mark (AC36)", async () => {
        const result = await ready(["warehouse:read"]);
        expect(result.current.warehouseAdjusted).toEqual([]);
        expect(result.current.canSave).toBe(false);
    });

    test("selecting a PO write key keeps Tidak ada akses and adds no Warehouse key (AC24 revised, BR17)", async () => {
        catalog.push("purchase:po:local:write", "purchase:po:local:read", "supplier:read", "inventory:rm:read", "master:charge_category:read");
        const result = await ready(["a"]);
        act(() => result.current.toggleKey("purchase:po:local:write"));
        expect(result.current.warehouseChoice.scope).toBe("none");
        expect(result.current.autoAdded).not.toContain("warehouse:read");
        expect(result.current.selected.has("warehouse:read")).toBe(false);
    });

    describe("a change that removes warehouse:read while a PO write key is selected (AC24 revised, rbac AC5 removed)", () => {
        const PO = ["purchase:po:local:read", "purchase:po:local:write", "supplier:read", "inventory:rm:read", "master:charge_category:read"];
        const openWithPo = async () => {
            catalog.push(...PO.filter((key) => !catalog.includes(key)));
            return ready(["a", "warehouse:read", ...PO]);
        };

        test("Tidak ada akses needs no confirm and keeps the PO write key", async () => {
            const result = await openWithPo();
            act(() => result.current.setWarehouseAccess({ scope: "none" }));
            expect(result.current.pendingClear).toBeNull();
            expect(result.current.selected.has("warehouse:read")).toBe(false);
            expect(result.current.selected.has("purchase:po:local:write")).toBe(true);
            expect(result.current.selected.has("purchase:po:local:read")).toBe(true);
            expect(result.current.warehouseChoice.scope).toBe("none");
        });

        test("Gudang tertentu without a Warehouse needs no confirm and keeps the PO write key", async () => {
            const result = await openWithPo();
            act(() => result.current.setWarehouseAccess({ scope: "specific", slugs: [] }));
            expect(result.current.pendingClear).toBeNull();
            expect(result.current.selected.has("purchase:po:local:write")).toBe(true);
            expect(result.current.warehouseChoice).toEqual({ scope: "specific", level: "view", slugs: [] });
        });

        test("Gudang tertentu with a Warehouse needs no confirm: a Warehouse key meets the prerequisite (BR14)", async () => {
            const result = await openWithPo();
            act(() => result.current.setWarehouseAccess({ scope: "specific", slugs: ["gfg-sby"] }));
            expect(result.current.pendingClear).toBeNull();
            expect(result.current.selected.has("purchase:po:local:write")).toBe(true);
            expect(result.current.selected.has("warehouse:read:gfg-sby")).toBe(true);
        });

        test("a Level change that removes no prerequisite needs no confirm", async () => {
            const result = await openWithPo();
            act(() => result.current.setWarehouseAccess({ level: "stock" }));
            expect(result.current.pendingClear).toBeNull();
            expect(result.current.selected.has("warehouse:stock:read")).toBe(true);
        });
    });
});

describe("usePermissionEditor Peran Gudang (BR13, BR14, AC15, AC16)", () => {
    const TWELVE = [...WAREHOUSE_ACCESS_REQUIRED_KEYS];
    const HEAD_ELEVEN = TWELVE.filter((key) => key !== "warehouse:opname:tolerance");
    const catalog = ["a", "drp:warehouse:read", "warehouse:read", "warehouse:stock:read", "warehouse:read:gfg-sby", ...TWELVE];
    const ready = async (permissions: string[]) => {
        const held = makeRole("r1", permissions);
        catalogMock.mockReset().mockResolvedValue(catalog.map((key) => ({ key, description: key, module: key.split(":")[0] })));
        detailMock.mockReset().mockResolvedValue(held);
        mutateMock.mockReset();
        const hook = renderHook(() => usePermissionEditor({ open: true, role: held }), { wrapper: makeWrapper() });
        await waitFor(() => expect(hook.result.current.isInitialized).toBe(true));
        return hook.result;
    };
    const savedKeys = () => (mutateMock.mock.calls[0]?.[0] as { body: { permissions: string[] } }).body.permissions;

    test("picking Kepala Gudang with Cakupan gfg-sby saves warehouse:read:gfg-sby and the eleven keys, no tolerance key (AC15)", async () => {
        const result = await ready(["a"]);
        act(() => result.current.setWarehouseAccess({ scope: "specific", slugs: ["gfg-sby"] }));
        act(() => result.current.setWarehouseRole("head"));
        act(() => result.current.save());
        expect([...savedKeys()].sort()).toEqual(["a", "warehouse:read:gfg-sby", ...HEAD_ELEVEN].sort());
        expect(savedKeys()).not.toContain("warehouse:opname:tolerance");
    });

    test("a preset replaces the earlier preset keys and keeps the Cakupan key (BR14)", async () => {
        const result = await ready(["a", "warehouse:read:gfg-sby"]);
        act(() => result.current.setWarehouseRole("staff"));
        act(() => result.current.setWarehouseRole("view"));
        expect(result.current.selected).toEqual(new Set(["a", "warehouse:read:gfg-sby", "warehouse:transfer:read", "warehouse:opname:read"]));
    });

    test("clearing warehouse:transfer:approve-loss from Kepala Gudang shows Kustom (AC16)", async () => {
        const result = await ready(["a"]);
        act(() => result.current.setWarehouseRole("head"));
        expect(result.current.warehouseRole).toBe("head");
        act(() => result.current.toggleKey("warehouse:transfer:approve-loss"));
        expect(result.current.warehouseRole).toBe("custom");
    });

    test("a Role with only warehouse:transfer:read and warehouse:opname:read shows Lihat saja (AC16)", async () => {
        const result = await ready(["a", "warehouse:transfer:read", "warehouse:opname:read"]);
        expect(result.current.warehouseRole).toBe("view");
    });

    test("a Role without any Peran Gudang key shows no Peran (AC16)", async () => {
        const result = await ready(["a", "warehouse:read:gfg-sby"]);
        expect(result.current.warehouseRole).toBeNull();
    });
});

describe("usePermissionEditor with satellite app items (sso-multi-app T14)", () => {
    const app = { code: "ecommerce", name: "E-commerce" };
    const appRole = makeRole("r9", ["ecommerce:old:read"]);

    beforeEach(() => {
        catalogMock.mockReset().mockResolvedValue([
            { key: "sso:ecommerce:access", description: "Masuk", module: "ecommerce", app, level: "view", depends_on: [] },
            { key: "ecommerce:order:read", description: "Lihat order", module: "ecommerce", app, level: "view", depends_on: [] },
            { key: "ecommerce:order:refund", description: "Refund order", module: "ecommerce", app, level: "full", depends_on: ["ecommerce:order:read"] },
            { key: "ecommerce:old:read", description: "Lama", module: "ecommerce", app, level: "view", depends_on: [], retired: true },
            { key: "ecommerce:legacy:read", description: "Warisan", module: "ecommerce", app, level: "view", depends_on: [], retired: true },
        ]);
        detailMock.mockReset().mockResolvedValue(appRole);
        mutateMock.mockReset();
    });

    async function ready() {
        const hook = renderHook(() => usePermissionEditor({ open: true, role: appRole }), { wrapper: makeWrapper() });
        await waitFor(() => expect(hook.result.current.isInitialized).toBe(true));
        return hook.result;
    }

    test("ticking a catalog key adds its prerequisite from the item metadata (AC52)", async () => {
        const result = await ready();
        act(() => result.current.toggleKey("ecommerce:order:refund"));
        expect(result.current.selected).toEqual(new Set(["ecommerce:old:read", "ecommerce:order:refund", "ecommerce:order:read"]));
        expect(result.current.autoAdded).toEqual(["ecommerce:order:read"]);
    });

    test("unticking the read key asks to confirm and lists the refund key (AC52)", async () => {
        const result = await ready();
        act(() => result.current.toggleKey("ecommerce:order:refund"));
        act(() => result.current.toggleKey("ecommerce:order:read"));
        expect(result.current.pendingClear).toEqual({ key: "ecommerce:order:read", dependents: ["ecommerce:order:refund"] });
    });

    test("select-all and a scope level never tick the retired key, and the held retired key can be unticked (AC45)", async () => {
        const result = await ready();
        const keys = ["sso:ecommerce:access", "ecommerce:order:read", "ecommerce:order:refund", "ecommerce:old:read"];
        // The held retired key is cleared by "Batalkan pilihan" only when the scope is fully on; here it stays held and nothing new retired appears.
        act(() => result.current.setScopeLevel(keys, "full"));
        expect(result.current.selected.has("ecommerce:old:read")).toBe(true);
        act(() => result.current.toggleKey("ecommerce:old:read"));
        expect(result.current.selected.has("ecommerce:old:read")).toBe(false);
        act(() => result.current.toggleScope(keys));
        expect(result.current.selected.has("ecommerce:old:read")).toBe(false);
        act(() => result.current.toggleKey("ecommerce:old:read"));
        expect(result.current.selected.has("ecommerce:old:read")).toBe(false);
    });

    test("copyFrom leaves a retired key the target lacks unselected and keeps one the target holds (BR29)", async () => {
        detailMock.mockImplementation(async (id: string) => (id === "r9" ? appRole : makeRole(id, ["ecommerce:order:read", "ecommerce:old:read", "ecommerce:legacy:read"])));
        const result = await ready();

        await act(async () => { await result.current.copyFrom("r2"); });

        expect(result.current.selected).toEqual(new Set(["ecommerce:order:read", "ecommerce:old:read"]));
        expect(result.current.selected.has("ecommerce:legacy:read")).toBe(false);
        expect(result.current.copiedFrom?.id).toBe("r2");
    });
});

// BR4 for the Inventory prefix, BR6 (AC16) for the Item prefix: the same behavior per prefix.
describe.each(["inventory", "item"])("usePermissionEditor RM Issuance scope hidden, %s:rm-issuance: (BR4, BR6, AC13, AC16, AC30)", (module) => {
    const FG_READ = "inventory:fg-issuance:read";
    const RM_READ = `${module}:rm-issuance:read`;
    const RM_WRITE = `${module}:rm-issuance:write`;
    const RM_LOCK = `${module}:rm-issuance:lock`;
    const CATALOG_KEYS = ["a", FG_READ, RM_READ, RM_WRITE, RM_LOCK];
    // The target role was set up while FG Forecast was inactive: RM read and write, no FG read.
    const TARGET_KEYS = ["a", RM_READ, RM_WRITE];
    const SOURCE_KEYS = [FG_READ, RM_READ, RM_LOCK];
    const AC30_KEYS = [FG_READ, RM_READ, RM_WRITE];
    const sorted = (keys: Iterable<string>) => [...keys].sort();
    const savedKeys = () => sorted((mutateMock.mock.calls[0]?.[0] as { body: { permissions: string[] } }).body.permissions);

    const user = (enabled: boolean) => ({
        id: "account-1",
        email: "admin@example.com",
        status: "ACTIVE" as const,
        role: "admin",
        permissions: [],
        is_system: false,
        profile: { first_name: "Admin", last_name: null, photo: null },
        features: { rm_issuance_enabled: enabled },
    });

    async function ready(enabled: boolean) {
        const store = createStore();
        store.set(currentUserAtom, user(enabled));
        const target = makeRole("r1", TARGET_KEYS);
        catalogMock.mockReset().mockResolvedValue(CATALOG_KEYS.map((key) => ({ key, description: key, module: key.split(":")[0] })));
        detailMock.mockReset().mockImplementation(async (id: string) => (id === "r1" ? target : makeRole(id, SOURCE_KEYS)));
        mutateMock.mockReset();
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const wrapper = ({ children }: { children: ReactNode }) => (
            <JotaiProvider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></JotaiProvider>
        );
        const hook = renderHook(() => usePermissionEditor({ open: true, role: target }), { wrapper });
        await waitFor(() => expect(hook.result.current.isInitialized).toBe(true));
        const setMode = (next: boolean) => act(() => { store.set(currentUserAtom, user(next)); });
        return { result: hook.result, setMode };
    }

    test("Pilih semua with the scope hidden leaves the RM Issuance keys at the loaded keys in the diff and the payload", async () => {
        const { result } = await ready(false);
        act(() => result.current.toggleScope(CATALOG_KEYS));
        expect(result.current.diff).toEqual({ added: [FG_READ], removed: [] });
        act(() => result.current.save());
        expect(mutateMock).toHaveBeenCalledTimes(1);
        expect(savedKeys()).toEqual(sorted(["a", FG_READ, RM_READ, RM_WRITE]));
    });

    test("Kosongkan semua with the scope hidden keeps the loaded RM Issuance keys", async () => {
        const { result } = await ready(false);
        act(() => result.current.toggleScope(CATALOG_KEYS));
        act(() => result.current.toggleScope(CATALOG_KEYS));
        expect(result.current.diff).toEqual({ added: [], removed: ["a"] });
        act(() => result.current.save());
        expect(savedKeys()).toEqual(sorted([RM_READ, RM_WRITE]));
    });

    test("a bulk action, then the mode turns inactive before the save: the payload holds the loaded RM Issuance keys only", async () => {
        const { result, setMode } = await ready(false);
        act(() => result.current.toggleScope(CATALOG_KEYS));
        setMode(true);
        expect(result.current.diff.added).toEqual([FG_READ]);
        expect(result.current.diff.removed).toEqual([]);
        act(() => result.current.save());
        expect(mutateMock).toHaveBeenCalledTimes(1);
        expect(savedKeys()).toEqual(sorted(["a", FG_READ, RM_READ, RM_WRITE]));
    });

    test("after the scope shows again, an explicit removal of the write key is saved", async () => {
        const { result, setMode } = await ready(false);
        act(() => result.current.toggleScope(CATALOG_KEYS));
        setMode(true);
        act(() => result.current.toggleKey(RM_WRITE));
        expect(result.current.diff.removed).toEqual([RM_WRITE]);
        act(() => result.current.save());
        expect(mutateMock).toHaveBeenCalledTimes(1);
        expect(savedKeys()).toEqual(sorted(["a", FG_READ, RM_READ]));
    });

    test("each mode transition resets a pending RM Issuance change to the loaded keys", async () => {
        const { result, setMode } = await ready(true);
        act(() => result.current.toggleKey(RM_LOCK));
        act(() => result.current.toggleKey(RM_WRITE));
        expect(result.current.diff).toEqual({ added: [RM_LOCK], removed: [RM_WRITE] });
        setMode(false);
        expect(result.current.diff).toEqual({ added: [], removed: [] });
        expect(sorted(result.current.selected)).toEqual(sorted(TARGET_KEYS));
        setMode(true);
        act(() => result.current.toggleKey(RM_LOCK));
        setMode(false);
        setMode(true);
        expect(result.current.diff).toEqual({ added: [], removed: [] });
        expect(sorted(result.current.selected)).toEqual(sorted(TARGET_KEYS));
    });

    test("with the scope shown a copy and a save follow the source keys (no regression)", async () => {
        const { result } = await ready(true);
        await act(async () => { await result.current.copyFrom("r2"); });
        act(() => result.current.save());
        expect(mutateMock).toHaveBeenCalledTimes(1);
        expect(savedKeys()).toEqual(sorted(SOURCE_KEYS));
    });

    test("AC30 case 1: a copy and a save while the scope is hidden send one update with the three keys", async () => {
        const { result } = await ready(false);
        await act(async () => { await result.current.copyFrom("r2"); });
        act(() => result.current.save());
        expect(mutateMock).toHaveBeenCalledTimes(1);
        expect(savedKeys()).toEqual(sorted(AC30_KEYS));
        expect(savedKeys()).not.toContain(RM_LOCK);
    });

    test("AC30 case 2: a copy while hidden, the mode turns inactive, then the save sends one update with the three keys", async () => {
        const { result, setMode } = await ready(false);
        await act(async () => { await result.current.copyFrom("r2"); });
        setMode(true);
        act(() => result.current.save());
        expect(mutateMock).toHaveBeenCalledTimes(1);
        expect(savedKeys()).toEqual(sorted(AC30_KEYS));
        expect(savedKeys()).not.toContain(RM_LOCK);
    });

    test("a copy started while hidden whose source answer is held until the scope shows again keeps the target RM Issuance keys", async () => {
        const { result, setMode } = await ready(false);
        let release: () => void = () => {};
        const held = new Promise<void>((resolve) => { release = resolve; });
        detailMock.mockImplementation(async (id: string) => {
            if (id === "r2") await held;
            return id === "r1" ? makeRole("r1", TARGET_KEYS) : makeRole(id, SOURCE_KEYS);
        });
        let copying: Promise<void> = Promise.resolve();
        act(() => { copying = result.current.copyFrom("r2"); });
        setMode(true);
        await act(async () => { release(); await copying; });
        expect(result.current.copiedFrom?.id).toBe("r2");
        act(() => result.current.save());
        expect(mutateMock).toHaveBeenCalledTimes(1);
        expect(savedKeys()).toEqual(sorted(AC30_KEYS));
    });

    test("a copy started while the scope shows, whose mode turns active before the answer, keeps the target RM Issuance keys", async () => {
        const { result, setMode } = await ready(true);
        let release: () => void = () => {};
        const held = new Promise<void>((resolve) => { release = resolve; });
        detailMock.mockImplementation(async (id: string) => {
            if (id === "r2") await held;
            return id === "r1" ? makeRole("r1", TARGET_KEYS) : makeRole(id, SOURCE_KEYS);
        });
        let copying: Promise<void> = Promise.resolve();
        act(() => { copying = result.current.copyFrom("r2"); });
        setMode(false);
        await act(async () => { release(); await copying; });
        act(() => result.current.save());
        expect(mutateMock).toHaveBeenCalledTimes(1);
        expect(savedKeys()).toEqual(sorted(AC30_KEYS));
    });

    test("the auto-added list names no RM Issuance key while the scope is hidden", async () => {
        const { result } = await ready(false);
        act(() => result.current.toggleScope(CATALOG_KEYS));
        expect(result.current.autoAdded.filter((key) => key.startsWith(`${module}:rm-issuance:`))).toEqual([]);
    });
});

// BR6 (AC16): the two RM Issuance prefixes are hidden together, so a role that holds both keeps both.
describe("usePermissionEditor RM Issuance scope hidden, both prefixes together (BR6)", () => {
    const INV_WRITE = "inventory:rm-issuance:write";
    const ITEM_READ = "item:rm-issuance:read";
    const ITEM_WRITE = "item:rm-issuance:write";
    const ITEM_LOCK = "item:rm-issuance:lock";
    const INV_LOCK = "inventory:rm-issuance:lock";
    const CATALOG_KEYS = ["a", "b", INV_WRITE, INV_LOCK, ITEM_READ, ITEM_WRITE, ITEM_LOCK];
    const TARGET_KEYS = ["a", INV_WRITE, ITEM_READ, ITEM_WRITE];
    const SOURCE_KEYS = ["b", INV_LOCK, ITEM_READ, ITEM_LOCK];
    const sorted = (keys: Iterable<string>) => [...keys].sort();
    const savedKeys = () => sorted((mutateMock.mock.calls[0]?.[0] as { body: { permissions: string[] } }).body.permissions);

    async function ready() {
        const store = createStore();
        store.set(currentUserAtom, {
            id: "account-1",
            email: "admin@example.com",
            status: "ACTIVE" as const,
            role: "admin",
            permissions: [],
            is_system: false,
            profile: { first_name: "Admin", last_name: null, photo: null },
            features: { rm_issuance_enabled: false },
        });
        const target = makeRole("r1", TARGET_KEYS);
        catalogMock.mockReset().mockResolvedValue(CATALOG_KEYS.map((key) => ({ key, description: key, module: key.split(":")[0] })));
        detailMock.mockReset().mockImplementation(async (id: string) => (id === "r1" ? target : makeRole(id, SOURCE_KEYS)));
        mutateMock.mockReset();
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const wrapper = ({ children }: { children: ReactNode }) => (
            <JotaiProvider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></JotaiProvider>
        );
        const hook = renderHook(() => usePermissionEditor({ open: true, role: target }), { wrapper });
        await waitFor(() => expect(hook.result.current.isInitialized).toBe(true));
        return hook.result;
    }

    test("Kosongkan semua keeps the loaded keys of both prefixes", async () => {
        const result = await ready();
        act(() => result.current.toggleScope(CATALOG_KEYS));
        act(() => result.current.toggleScope(CATALOG_KEYS));
        act(() => result.current.save());
        expect(mutateMock).toHaveBeenCalledTimes(1);
        expect(savedKeys()).toEqual(sorted([INV_WRITE, ITEM_READ, ITEM_WRITE]));
    });

    test("a copy drops the source keys of both prefixes and keeps the target keys of both", async () => {
        const result = await ready();
        await act(async () => { await result.current.copyFrom("r2"); });
        act(() => result.current.save());
        expect(mutateMock).toHaveBeenCalledTimes(1);
        expect(savedKeys()).toEqual(sorted(["b", INV_WRITE, ITEM_READ, ITEM_WRITE]));
        expect(savedKeys()).not.toContain(INV_LOCK);
        expect(savedKeys()).not.toContain(ITEM_LOCK);
    });
});
