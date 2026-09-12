// @vitest-environment jsdom
import { beforeEach, describe, test, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: vi.fn(),
}));
vi.mock("@/features/rbac/position/use.position", () => ({
    usePositions: vi.fn(),
    useActionPosition: vi.fn(),
    useFormPosition: vi.fn(),
}));

import { PositionPanel } from "@/features/rbac/position/components";
import { usePermissions } from "@/features/auth/use.permissions";
import { useActionPosition, useFormPosition, usePositions } from "@/features/rbac/position/use.position";

const DIVISION_ID = "00000000-0000-4000-8000-000000000001";
const POSITION_ID = "00000000-0000-4000-8000-000000000002";

function renderPanel() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(["rbac.division", "list", { take: 100 }], {
        items: [{ id: DIVISION_ID, name: "Operasional", slug: "operasional", created_at: new Date(), updated_at: new Date(), deleted_at: null }],
        total: 1,
        page: 1,
        take: 100,
    });
    return render(
        <QueryClientProvider client={queryClient}>
            <PositionPanel />
        </QueryClientProvider>,
    );
}

describe("PositionPanel", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(usePermissions).mockReturnValue({
            has: (p: string) => p === "system:position:manage",
        } as never);
        vi.mocked(usePositions).mockReturnValue({ data: [], total: 0, isLoading: false, isFetching: false });
        vi.mocked(useActionPosition).mockReturnValue({ softDelete: { mutateAsync: vi.fn() } } as never);
        vi.mocked(useFormPosition).mockReturnValue({
            create: { mutateAsync: vi.fn(), isPending: false },
            update: { mutateAsync: vi.fn(), isPending: false },
            updatePermissions: { mutate: vi.fn(), isPending: false },
        } as never);
    });

    test("position-only user can use the Division filter and open create", () => {
        renderPanel();

        expect(screen.getByRole("combobox", { name: "Filter divisi" }).hasAttribute("disabled")).toBe(false);
        fireEvent.click(screen.getByRole("button", { name: "Tambah Posisi" }));
        expect(screen.getByRole("dialog", { name: "Tambah Posisi" })).toBeDefined();
        expect(screen.getByRole("combobox", { name: /DIVISI/ }).hasAttribute("disabled")).toBe(false);
    });

    test("delete confirmation explains assigned positions cannot be deleted", async () => {
        vi.mocked(usePositions).mockReturnValue({
            data: [{
                id: POSITION_ID,
                division_id: DIVISION_ID,
                name: "Staff",
                slug: "staff",
                is_system: false,
                permissions: [],
                division: { id: DIVISION_ID, name: "Operasional", slug: "operasional" },
                created_at: new Date(),
                updated_at: new Date(),
                deleted_at: null,
            }],
            total: 1,
            isLoading: false,
            isFetching: false,
        });
        renderPanel();

        fireEvent.click(screen.getByRole("button", { name: "Hapus posisi Staff" }));
        expect(await screen.findByText(/Posisi hanya dapat dihapus jika tidak sedang digunakan oleh akun/)).toBeDefined();
    });
});
