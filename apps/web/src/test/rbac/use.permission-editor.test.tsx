// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponseRoleDTO } from "@erp/shared/rbac/role/role.schema";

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
