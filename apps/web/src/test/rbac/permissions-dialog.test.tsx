// @vitest-environment jsdom
import { beforeEach, describe, test, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PermissionsDialog } from "@/features/rbac/position/components/permissions-dialog";
import { createStore, Provider as JotaiProvider } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissionCatalog } from "@/features/rbac/permission/use.permission";
import { useFormPosition } from "@/features/rbac/position/use.position";
import { detail } from "@/features/rbac/position/position.service";

vi.mock("@/features/rbac/permission/use.permission", () => ({
    usePermissionCatalog: vi.fn(),
}));
vi.mock("@/features/rbac/position/use.position", () => ({ useFormPosition: vi.fn() }));
vi.mock("@/features/rbac/position/position.service", () => ({ detail: vi.fn() }));

const POSITION_ID = "00000000-0000-4000-8000-000000000002";
const DIVISION_ID = "00000000-0000-4000-8000-000000000001";
const MANAGE = "system:position:manage";
const DIVISION_MANAGE = "system:division:manage";
const mutate = vi.fn();
const position = {
    id: POSITION_ID,
    division_id: DIVISION_ID,
    name: "Staff",
    slug: "staff",
    is_system: false,
    permissions: [MANAGE, DIVISION_MANAGE],
    division: { id: DIVISION_ID, name: "Operasional", slug: "operasional" },
    created_at: new Date("2026-01-01"),
    updated_at: new Date("2026-01-01"),
    deleted_at: null,
};

function renderDialog() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const store = createStore();
    store.set(currentUserAtom, {
        id: "account-1",
        email: "staff@example.com",
        status: "ACTIVE",
        role: "staff",
        permissions: [MANAGE],
        is_system: false,
        profile: { first_name: "Staff", last_name: null, photo: null },
    });
    return render(
        <JotaiProvider store={store}>
            <QueryClientProvider client={queryClient}>
                <PermissionsDialog open onOpenChange={() => {}} position={position} />
            </QueryClientProvider>
        </JotaiProvider>,
    );
}

describe("PermissionsDialog", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(usePermissionCatalog).mockReturnValue({
            grouped: [{ module: "SYSTEM", items: [
                { key: MANAGE, description: "Kelola posisi", module: "SYSTEM" },
                { key: DIVISION_MANAGE, description: "Kelola divisi", module: "SYSTEM" },
            ] }],
            all: [
                { key: MANAGE, description: "Kelola posisi", module: "SYSTEM" },
                { key: DIVISION_MANAGE, description: "Kelola divisi", module: "SYSTEM" },
            ],
            isLoading: false,
            isError: false,
        });
        vi.mocked(useFormPosition).mockReturnValue({
            updatePermissions: { mutate, isPending: false },
        } as never);
        vi.mocked(detail).mockResolvedValue(position);
    });

    test("uses accessible group and permission controls", async () => {
        renderDialog();

        const divisionCheckbox = await screen.findByRole("checkbox", { name: /Kelola divisi/i });
        expect(screen.getByRole("button", { name: /semua permission SYSTEM/i })).toBeDefined();
        expect(divisionCheckbox.hasAttribute("disabled")).toBe(false);
    });

    test("requires explicit confirmation only when removing own position-manage permission", async () => {
        renderDialog();
        const manageCheckbox = await screen.findByRole("checkbox", { name: /Kelola posisi/i });
        await waitFor(() => expect(manageCheckbox.getAttribute("data-state")).toBe("checked"));

        fireEvent.click(manageCheckbox);
        fireEvent.click(screen.getByRole("button", { name: "Simpan Hak Akses" }));

        expect(await screen.findByRole("dialog", { name: "Konfirmasi Kehilangan Akses" })).toBeDefined();
        expect(mutate).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(mutate).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole("button", { name: "Simpan Hak Akses" }));
        fireEvent.click(await screen.findByRole("button", { name: "Tetap Simpan" }));
        await waitFor(() => expect(mutate).toHaveBeenCalledWith(
            { id: POSITION_ID, body: { permissions: [DIVISION_MANAGE] } },
            expect.any(Object),
        ));
    });

    test("saves other permission changes without lockout confirmation", async () => {
        renderDialog();
        const divisionCheckbox = await screen.findByRole("checkbox", { name: /Kelola divisi/i });
        await waitFor(() => expect(divisionCheckbox.getAttribute("data-state")).toBe("checked"));

        fireEvent.click(divisionCheckbox);
        fireEvent.click(screen.getByRole("button", { name: "Simpan Hak Akses" }));

        expect(screen.queryByRole("dialog", { name: "Konfirmasi Kehilangan Akses" })).toBeNull();
        expect(mutate).toHaveBeenCalledWith(
            { id: POSITION_ID, body: { permissions: [MANAGE] } },
            expect.any(Object),
        );
    });
});
