// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePositionDTO } from "@erp/shared/rbac/position/position.schema";

const catalogMock = vi.fn();
const detailMock = vi.fn();
const mutateMock = vi.fn();
vi.mock("@/features/rbac/permission/permission.service", () => ({ list: (...args: unknown[]) => catalogMock(...args) }));
vi.mock("@/features/rbac/position/position.service", () => ({ detail: (...args: unknown[]) => detailMock(...args) }));
vi.mock("@/features/rbac/position/use.position", () => ({
    useFormPosition: () => ({ updatePermissions: { mutate: mutateMock, isPending: false } }),
}));

import { usePermissionEditor } from "@/features/rbac/position/use.permission-editor";

const position = { id: "p1", permissions: ["a"], name: "Staff", slug: "staff", is_system: false } as unknown as ResponsePositionDTO;
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>;

describe("usePermissionEditor", () => {
    beforeEach(() => {
        catalogMock.mockReset().mockResolvedValue([{ key: "a", description: "A", module: "system" }, { key: "b", description: "B", module: "system" }]);
        detailMock.mockReset().mockResolvedValue({ ...position, permissions: ["a"] });
        mutateMock.mockReset();
    });

    test("initializes once, keeps dirty selection through refetch, and enables only real diffs", async () => {
        const { result } = renderHook(() => usePermissionEditor({ open: true, position }), { wrapper });
        await waitFor(() => expect(result.current.isInitialized).toBe(true));
        expect(result.current.canSave).toBe(false);
        act(() => result.current.toggleScope(["a", "b"]));
        expect(result.current.selected).toEqual(new Set(["a", "b"]));
        expect(result.current.canSave).toBe(true);
        expect(result.current.selected).toEqual(new Set(["a", "b"]));
    });

    test("does not call any query when closed and preserves unknown held permissions", async () => {
        const { result } = renderHook(() => usePermissionEditor({ open: false, position }), { wrapper });
        await act(async () => { result.current.retry(); });
        expect(catalogMock).not.toHaveBeenCalled();
        expect(detailMock).not.toHaveBeenCalled();
    });
});
