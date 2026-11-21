// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { useMemo, useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { ResponseRoleDTO } from "@erp/shared/rbac/role/role.schema";
import { PermissionsDialog } from "@/features/rbac/role/components/permissions-dialog";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissionEditor } from "@/features/rbac/role/use.permission-editor";

vi.mock("@/features/rbac/role/use.permission-editor", () => ({ usePermissionEditor: vi.fn() }));

const ROLE_ID = "00000000-0000-4000-8000-000000000002";
const MANAGE = "system:role:manage";
const DIVISION_MANAGE = "system:division:manage";
const NOW = new Date("2026-01-01");
const role: ResponseRoleDTO = {
    id: ROLE_ID,
    slug: "operasional-staff",
    name: "Operasional · Staff",
    division: { id: "00000000-0000-4000-8000-000000000001", name: "Operasional", slug: "operasional" },
    position: { id: "00000000-0000-4000-8000-000000000003", name: "Staff", slug: "staff", rank: 3, is_system: false, is_cross_division: false },
    permissions: [MANAGE, DIVISION_MANAGE],
    account_count: 1,
    created_at: NOW,
    updated_at: NOW,
};
const REFUND = "ecommerce:order:refund";
const READ_ORDER = "ecommerce:order:read";
const app = { code: "ecommerce", name: "E-commerce" };
const catalog = [
    { key: MANAGE, description: "Kelola jabatan", module: "SYSTEM" },
    { key: DIVISION_MANAGE, description: "Kelola divisi", module: "SYSTEM" },
    { key: READ_ORDER, description: "Lihat order", module: "ecommerce", app, group: "Order", level: "view", depends_on: [] },
    { key: REFUND, description: "Refund order", module: "ecommerce", app, group: "Order", level: "full", depends_on: [READ_ORDER] },
];
let latestMutate: ReturnType<typeof vi.fn>;
// #111: per-test overrides of the editor state the dialog shows.
const actorPermissions = { current: [MANAGE, READ_ORDER] as string[] };
const editorState = {
    autoAdded: [] as string[],
    pendingClear: null as { key: string; dependents: string[] } | null,
    confirmClear: vi.fn(),
    cancelClear: vi.fn(),
};

function renderDialog() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const store = createStore();
    store.set(currentUserAtom, {
        id: "account-1",
        email: "staff@example.com",
        status: "ACTIVE",
        role: "operasional-staff",
        permissions: actorPermissions.current,
        is_system: false,
        profile: { first_name: "Staff", last_name: null, photo: null },
    });
    return render(
        <JotaiProvider store={store}>
            <QueryClientProvider client={queryClient}>
                <PermissionsDialog open onOpenChange={() => {}} role={role} />
            </QueryClientProvider>
        </JotaiProvider>,
    );
}

describe("PermissionsDialog", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        editorState.autoAdded = [];
        editorState.pendingClear = null;
        actorPermissions.current = [MANAGE, READ_ORDER];
        vi.mocked(usePermissionEditor).mockImplementation(({ onSaved }) => {
            const [selected, setSelected] = useState(() => new Set(role.permissions));
            const initial = useMemo(() => new Set(role.permissions), []);
            const [activeScope, setActiveScope] = useState("all");
            const [search, setSearch] = useState("");
            const toggleScope = (keys: readonly string[]) => setSelected((current) => {
                const next = new Set(current);
                const allOn = keys.length > 0 && keys.every((key) => next.has(key));
                keys.forEach((key) => (allOn ? next.delete(key) : next.add(key)));
                return next;
            });
            const added = [...selected].filter((key) => !initial.has(key)).sort();
            const removed = [...initial].filter((key) => !selected.has(key)).sort();
            const mutate = vi.fn((_payload: unknown, options?: { onSuccess?: () => void }) => options?.onSuccess?.());
            latestMutate = mutate;
            return {
                catalog,
                detail: role,
                selected,
                initial,
                activeScope,
                setActiveScope,
                search,
                setSearch,
                toggleScope,
                diff: { added, removed },
                isInitialized: true,
                isLoading: false,
                isFetching: false,
                isError: false,
                error: null,
                retry: vi.fn(),
                canSave: added.length > 0 || removed.length > 0,
                save: () => {
                    mutate({ id: role.id, body: { permissions: [...selected] } }, { onSuccess: onSaved });
                },
                updatePermissions: { mutate, isPending: false },
                copyFrom: vi.fn(),
                copiedFrom: null,
                isCopying: false,
                setScopeLevel: vi.fn(),
                toggleKey: (key: string) => toggleScope([key]),
                autoAdded: editorState.autoAdded,
                pendingClear: editorState.pendingClear,
                confirmClear: editorState.confirmClear,
                cancelClear: editorState.cancelClear,
            } as never;
        });
    });

    test("uses accessible group and permission controls", async () => {
        renderDialog();
        const divisionCheckbox = await screen.findByRole("checkbox", { name: /Kelola divisi/i });
        expect(screen.getByRole("button", { name: "Batalkan pilihan" })).toBeDefined();
        expect(divisionCheckbox.hasAttribute("disabled")).toBe(false);
    });

    test("requires explicit confirmation only when removing own role-manage permission", async () => {
        renderDialog();
        const manageCheckbox = await screen.findByRole("checkbox", { name: /Kelola jabatan/i });
        await waitFor(() => expect(manageCheckbox.getAttribute("data-state")).toBe("checked"));

        fireEvent.click(manageCheckbox);
        fireEvent.click(screen.getByRole("button", { name: "Simpan Hak Akses" }));

        expect(await screen.findByRole("dialog", { name: "Konfirmasi Kehilangan Akses" })).toBeDefined();
        expect(latestMutate).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(latestMutate).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole("button", { name: "Simpan Hak Akses" }));
        fireEvent.click(await screen.findByRole("button", { name: "Tetap Simpan" }));
        expect(latestMutate).toHaveBeenCalledWith(
            { id: ROLE_ID, body: { permissions: [DIVISION_MANAGE] } },
            expect.any(Object),
        );
    });

    test("saves other permission changes without lockout confirmation", async () => {
        renderDialog();
        const divisionCheckbox = await screen.findByRole("checkbox", { name: /Kelola divisi/i });
        await waitFor(() => expect(divisionCheckbox.getAttribute("data-state")).toBe("checked"));

        fireEvent.click(divisionCheckbox);
        fireEvent.click(screen.getByRole("button", { name: "Simpan Hak Akses" }));

        expect(screen.queryByRole("dialog", { name: "Konfirmasi Kehilangan Akses" })).toBeNull();
        expect(latestMutate).toHaveBeenCalledWith(
            { id: ROLE_ID, body: { permissions: [MANAGE] } },
            expect.any(Object),
        );
    });

    test("lists automatically added keys after a selection (#111 BR3)", async () => {
        editorState.autoAdded = [DIVISION_MANAGE];
        renderDialog();
        const notice = await screen.findByText(/Ditambahkan otomatis:/);
        expect(notice.textContent).toBe("Ditambahkan otomatis: Kelola divisi");
    });

    test("asks to confirm a clear that removes dependents, then calls confirm or cancel (#111 BR4)", async () => {
        editorState.pendingClear = { key: MANAGE, dependents: [DIVISION_MANAGE] };
        renderDialog();
        // Two Radix dialogs are open (editor and confirm); jsdom reports both as aria-hidden while focus moves.
        const title = await screen.findByText("Hapus izin yang dibutuhkan");
        const dialog = title.closest("[role='dialog']") as HTMLElement;
        expect(dialog.textContent).toContain("Kelola divisi");
        fireEvent.click(within(dialog).getByRole("button", { name: "Hapus semuanya", hidden: true }));
        expect(editorState.confirmClear).toHaveBeenCalledTimes(1);
    });

    test("an app scope from the API list shows as its own section (AC49)", async () => {
        renderDialog();
        const section = await screen.findByRole("region", { name: "E-commerce" });
        expect(within(section).getByRole("checkbox", { name: /Lihat order/ })).toBeDefined();
    });

    test("delegable comes from the API list: a selected catalog key the actor lacks shows as blocked, one the actor holds does not (AC52)", async () => {
        renderDialog();
        const section = await screen.findByRole("region", { name: "E-commerce" });
        fireEvent.click(within(section).getByRole("checkbox", { name: /Refund order/ }));
        fireEvent.click(within(section).getByRole("checkbox", { name: /Lihat order/ }));

        expect(within(section).getAllByText("Tidak bisa didelegasikan")).toHaveLength(1);
        expect(within(section).getByText("Refund order").closest("label")?.textContent).toContain("Tidak bisa didelegasikan");
    });
});
