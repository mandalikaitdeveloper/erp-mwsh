// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { useMemo, useState } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { ResponseRoleDTO } from "@erp/shared/rbac/role/role.schema";
import { WAREHOUSE_ACCESS_REQUIRED_KEYS } from "@erp/shared/rbac/warehouse-access";
import { warehouseRoleOf } from "@erp/shared/rbac/warehouse-roles";
import { PermissionsDialog } from "@/features/rbac/role/components/permissions-dialog";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissionEditor } from "@/features/rbac/role/use.permission-editor";

// The copy picker (cmdk) observes its list size.
class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;

vi.mock("@/features/rbac/role/use.permission-editor", () => ({ usePermissionEditor: vi.fn() }));

// The panel "Gudang" tests run the real editor hook on top of fake services (FQ03: mock the layer below).
const services = vi.hoisted(() => ({
    catalog: vi.fn(),
    detail: vi.fn(),
    updatePermissions: vi.fn(),
    roleList: vi.fn(),
    divisionTree: vi.fn(),
}));
vi.mock("@/features/rbac/permission/permission.service", () => ({ list: (...args: unknown[]) => services.catalog(...args) }));
vi.mock("@/features/rbac/division/division.service", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/rbac/division/division.service")>()),
    tree: (...args: unknown[]) => services.divisionTree(...args),
}));
vi.mock("@/features/rbac/role/role.service", () => ({
    detail: (...args: unknown[]) => services.detail(...args),
    list: (...args: unknown[]) => services.roleList(...args),
    updatePermissions: (...args: unknown[]) => services.updatePermissions(...args),
    create: vi.fn(),
    remove: vi.fn(),
}));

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
const WH_SBY = "warehouse:read:gfg-sby";
const WH_PRD = "warehouse:read:grm-prd";
const REFUND = "ecommerce:order:refund";
const READ_ORDER = "ecommerce:order:read";
const app = { code: "ecommerce", name: "E-commerce" };
const baseCatalog = [
    { key: MANAGE, description: "Kelola jabatan", module: "SYSTEM" },
    { key: DIVISION_MANAGE, description: "Kelola divisi", module: "SYSTEM" },
    { key: READ_ORDER, description: "Lihat order", module: "ecommerce", app, group: "Order", level: "view", depends_on: [] },
    { key: REFUND, description: "Refund order", module: "ecommerce", app, group: "Order", level: "full", depends_on: [READ_ORDER] },
];
const MASTER_KEYS = ["warehouse:create", "warehouse:update", "warehouse:delete", "warehouse:restore"];
const warehouseCatalog = [
    ...baseCatalog,
    { key: "warehouse:read", description: "Lihat data gudang", module: "warehouse" },
    { key: "warehouse:stock:read", description: "Lihat stok gudang", module: "warehouse" },
    ...MASTER_KEYS.map((key) => ({ key, description: `Master ${key}`, module: "warehouse" })),
    { key: WH_SBY, description: "Lihat gudang Pusat SBY", module: "warehouse" },
    { key: WH_PRD, description: "Lihat gudang Produksi", module: "warehouse" },
    { key: "purchase:po:local:read", description: "Lihat PO lokal", module: "purchase" },
    { key: "purchase:po:local:write", description: "Buat PO lokal", module: "purchase" },
    { key: "supplier:read", description: "Lihat supplier", module: "supplier" },
    { key: "inventory:rm:read", description: "Lihat RM", module: "inventory" },
    { key: "master:charge_category:read", description: "Lihat jenis biaya", module: "master" },
];
// The twelve Peran Gudang keys (BR13) with their catalog names: the transfer and stock opname keys of the panel Gudang.
const ROLE_ITEMS = [
    { key: "warehouse:transfer:read", description: "Lihat transfer", module: "warehouse" },
    { key: "warehouse:transfer:write", description: "Buat dan ubah draft transfer", module: "warehouse" },
    { key: "warehouse:transfer:prepare", description: "Siapkan transfer", module: "warehouse" },
    { key: "warehouse:transfer:send", description: "Kirim transfer", module: "warehouse" },
    { key: "warehouse:transfer:receive", description: "Catat penerimaan transfer", module: "warehouse" },
    { key: "warehouse:transfer:approve-send", description: "Setujui kirim transfer", module: "warehouse" },
    { key: "warehouse:transfer:approve-receive", description: "Setujui penerimaan transfer", module: "warehouse" },
    { key: "warehouse:transfer:approve-loss", description: "Setujui kehilangan transfer", module: "warehouse" },
    { key: "warehouse:opname:read", description: "Lihat stock opname", module: "warehouse" },
    { key: "warehouse:opname:write", description: "Kelola stock opname", module: "warehouse" },
    { key: "warehouse:opname:approve", description: "Setujui stock opname", module: "warehouse" },
    { key: "warehouse:opname:tolerance", description: "Ubah toleransi stock opname", module: "warehouse" },
];
const roleCatalog = [...warehouseCatalog, ...ROLE_ITEMS];
let catalog = baseCatalog;
const viewer = { permissions: [MANAGE, READ_ORDER], is_system: false };
let latestMutate: ReturnType<typeof vi.fn>;
// #111: per-test overrides of the editor state the dialog shows.
const editorState = {
    autoAdded: [] as string[],
    pendingClear: null as { key: string; dependents: string[] } | null,
    confirmClear: vi.fn(),
    cancelClear: vi.fn(),
    warehouseChoice: { scope: "none", level: "view", slugs: [] } as { scope: string; level: string; slugs: string[] },
};

function viewerAccount(rmIssuanceEnabled: boolean) {
    return {
        id: "account-1",
        email: "staff@example.com",
        status: "ACTIVE" as const,
        role: "operasional-staff",
        permissions: viewer.permissions,
        is_system: viewer.is_system,
        profile: { first_name: "Staff", last_name: null, photo: null },
        features: { rm_issuance_enabled: rmIssuanceEnabled },
    };
}

/** `rmIssuanceEnabled` is the `/api/auth/me` flag: false while FG Forecast is active (BR4). */
function renderDialog({ rmIssuanceEnabled = false, targetRole = role }: { rmIssuanceEnabled?: boolean; targetRole?: ResponseRoleDTO } = {}) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const store = createStore();
    store.set(currentUserAtom, viewerAccount(rmIssuanceEnabled));
    const view = render(
        <JotaiProvider store={store}>
            <QueryClientProvider client={queryClient}>
                <PermissionsDialog open onOpenChange={() => {}} role={targetRole} />
            </QueryClientProvider>
        </JotaiProvider>,
    );
    const setMode = (next: boolean) => act(() => { store.set(currentUserAtom, viewerAccount(next)); });
    return { ...view, store, setMode };
}

describe("PermissionsDialog", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        editorState.autoAdded = [];
        editorState.pendingClear = null;
        editorState.warehouseChoice = { scope: "none", level: "view", slugs: [] };
        catalog = baseCatalog;
        services.updatePermissions.mockReset();
        services.roleList.mockReset().mockResolvedValue({ items: [], meta: { total: 0 } });
        services.divisionTree.mockReset().mockResolvedValue([]);
        viewer.permissions = [MANAGE, READ_ORDER];
        viewer.is_system = false;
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
                warehouseChoice: editorState.warehouseChoice,
                setWarehouseAccess: vi.fn(),
                warehouseAdjusted: [],
                warehouseRole: warehouseRoleOf(selected),
                setWarehouseRole: vi.fn(),
                warehouseIncomplete: false,
                undelegableAdded: [],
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

    test("disables Peran Gudang and offers no transfer key while no Warehouse access is held (AC17, BR32)", async () => {
        catalog = roleCatalog;
        editorState.warehouseChoice = { scope: "specific", level: "view", slugs: [] };
        viewer.permissions = [MANAGE, DIVISION_MANAGE, ...WAREHOUSE_ACCESS_REQUIRED_KEYS];
        renderDialog();

        const panel = await screen.findByRole("region", { name: "Gudang" });
        const group = within(panel).getByRole("radiogroup", { name: /Peran Gudang/ });
        for (const radio of within(group).getAllByRole("radio")) expect(radio.hasAttribute("disabled")).toBe(true);
        expect(within(panel).queryByRole("checkbox", { name: /warehouse:transfer:read/ })).toBeNull();
    });

    test("the transfer and stock opname scopes show no own panel; one panel Gudang holds Peran Gudang (N5)", async () => {
        catalog = roleCatalog;
        renderDialog();

        const panel = await screen.findByRole("region", { name: "Gudang" });
        expect(within(panel).getByRole("radiogroup", { name: /Peran Gudang/ })).toBeDefined();
        expect(screen.queryByRole("region", { name: "Gudang — Transfer Stok" })).toBeNull();
        expect(screen.queryByRole("region", { name: "Stock Opname" })).toBeNull();
    });

    test("the navigation entry Gudang — Transfer Stok opens the panel Gudang (N5)", async () => {
        catalog = roleCatalog;
        renderDialog();

        fireEvent.click(await screen.findByRole("button", { name: /Gudang — Transfer Stok/ }));

        expect(await screen.findByRole("region", { name: "Gudang" })).toBeDefined();
        expect(screen.queryByRole("region", { name: "Stock Opname" })).toBeNull();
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

    describe("panel Gudang with the real editor hook (BR14-BR18)", () => {
        const useRealEditor = async () => {
            const real = await vi.importActual<typeof import("@/features/rbac/role/use.permission-editor")>("@/features/rbac/role/use.permission-editor");
            vi.mocked(usePermissionEditor).mockImplementation(real.usePermissionEditor);
        };
        const open = async (held: string[], viewerPerms: string[] = [], isSystem = false) => {
            await useRealEditor();
            services.catalog.mockResolvedValue(warehouseCatalog);
            services.detail.mockResolvedValue({ ...role, permissions: held });
            services.updatePermissions.mockResolvedValue({ ...role, permissions: held });
            // The Role also holds MANAGE and DIVISION_MANAGE, so the actor holds them: only the Warehouse keys are under test.
            viewer.permissions = [MANAGE, DIVISION_MANAGE, ...viewerPerms];
            viewer.is_system = isSystem;
            renderDialog();
            return screen.findByRole("region", { name: "Gudang" });
        };
        const saveButton = () => screen.getByRole("button", { name: "Simpan Hak Akses" });
        const checked = (name: string) => screen.getByRole("radio", { name }).getAttribute("aria-checked") === "true";

        test("replaces the two old Warehouse panels with one panel Gudang (AC32)", async () => {
            const panel = await open([MANAGE, DIVISION_MANAGE, "warehouse:read"], ["warehouse:read"]);
            expect(screen.queryByRole("region", { name: "Warehouse" })).toBeNull();
            expect(screen.queryByRole("region", { name: "Warehouse — Akses per Gudang" })).toBeNull();
            expect(within(panel).getByRole("radiogroup", { name: "Cakupan" })).toBeDefined();
            expect(within(panel).queryByRole("button", { name: /pilih semua|pilih sisanya|batalkan pilihan/i })).toBeNull();
        });

        test("selecting a PO write key keeps Tidak ada akses and adds no Warehouse key (AC24 revised)", async () => {
            await open([MANAGE, DIVISION_MANAGE], [MANAGE, "warehouse:read", "purchase:po:local:write"]);
            expect(checked("Tidak ada akses")).toBe(true);
            fireEvent.click(screen.getByRole("checkbox", { name: /Buat PO lokal/ }));
            expect((await screen.findByText(/Ditambahkan otomatis:/)).textContent).not.toContain("Lihat data gudang");
            expect(checked("Tidak ada akses")).toBe(true);
            expect(checked("Semua gudang")).toBe(false);
        });

        test("Kelola master is disabled for Gudang tertentu with its hint, and the level drops to Lihat data + stok (AC34)", async () => {
            await open([MANAGE, DIVISION_MANAGE, "warehouse:read", "warehouse:stock:read", ...MASTER_KEYS]);
            expect(checked("Semua gudang")).toBe(true);
            expect(checked("Kelola master")).toBe(true);
            fireEvent.click(screen.getByRole("radio", { name: "Gudang tertentu" }));
            expect(screen.getByRole("radio", { name: "Kelola master" }).hasAttribute("disabled")).toBe(true);
            expect(screen.getByText("Kelola master hanya untuk cakupan Semua gudang.")).toBeDefined();
            expect(checked("Lihat data + stok")).toBe(true);
        });

        test("shows the nearest level, the mark, and the four keys to remove for a set that matches no level (AC35)", async () => {
            const panel = await open([MANAGE, DIVISION_MANAGE, "warehouse:read", ...MASTER_KEYS]);
            expect(checked("Semua gudang")).toBe(true);
            expect(checked("Lihat data")).toBe(true);
            const mark = within(panel).getByText("Disesuaikan saat disimpan").closest("p");
            for (const key of MASTER_KEYS) expect(mark?.textContent).toContain(key);
            // The save sends the nearest keys, so a Role never keeps a master key without a level.
            await waitFor(() => expect(saveButton().hasAttribute("disabled")).toBe(false));
            fireEvent.click(saveButton());
            await waitFor(() => expect(services.updatePermissions).toHaveBeenCalledWith(ROLE_ID, { permissions: expect.arrayContaining([MANAGE, DIVISION_MANAGE, "warehouse:read"]) }));
            const sent = (services.updatePermissions.mock.calls[0]?.[1] as { permissions: string[] }).permissions;
            expect(sent.some((key) => MASTER_KEYS.includes(key))).toBe(false);
        });

        test("shows no mark for a Role with only warehouse:read (AC36)", async () => {
            await open([MANAGE, DIVISION_MANAGE, "warehouse:read"]);
            expect(checked("Semua gudang")).toBe(true);
            expect(checked("Lihat data")).toBe(true);
            expect(screen.queryByText("Disesuaikan saat disimpan")).toBeNull();
        });

        test("disables Simpan for Gudang tertentu without a Warehouse until one is picked", async () => {
            await open([MANAGE, DIVISION_MANAGE, "warehouse:read"], ["warehouse:read"]);
            fireEvent.click(screen.getByRole("radio", { name: "Gudang tertentu" }));
            expect(screen.getByText("Pilih minimal satu gudang.")).toBeDefined();
            expect(saveButton().hasAttribute("disabled")).toBe(true);
            fireEvent.click(screen.getByRole("checkbox", { name: /Lihat gudang Pusat SBY/ }));
            await waitFor(() => expect(saveButton().hasAttribute("disabled")).toBe(false));
            expect(screen.queryByText("Pilih minimal satu gudang.")).toBeNull();
        });

        test("blocks Simpan while an added key cannot be delegated, and names the key (QA Q8)", async () => {
            await open([MANAGE, DIVISION_MANAGE], [WH_SBY]);
            fireEvent.click(screen.getByRole("radio", { name: "Semua gudang" }));
            const notice = await screen.findByText(/Tidak bisa disimpan/);
            expect(notice.textContent).toContain("Lihat data gudang");
            expect(saveButton().hasAttribute("disabled")).toBe(true);
            fireEvent.click(screen.getByRole("radio", { name: "Gudang tertentu" }));
            expect(screen.getByRole("checkbox", { name: /Lihat gudang Produksi/ }).hasAttribute("disabled")).toBe(true);
            fireEvent.click(screen.getByRole("checkbox", { name: /Lihat gudang Pusat SBY/ }));
            await waitFor(() => expect(saveButton().hasAttribute("disabled")).toBe(false));
            expect(screen.queryByText(/Tidak bisa disimpan/)).toBeNull();
        });

        test("a saved key the actor cannot delegate does not block Simpan: the server checks only added keys (QA Q8)", async () => {
            await open([MANAGE, DIVISION_MANAGE, WH_PRD], [WH_SBY]);
            await screen.findByRole("checkbox", { name: /Lihat gudang Produksi/ });
            fireEvent.click(screen.getByRole("checkbox", { name: /Kelola divisi/ }));
            await waitFor(() => expect(saveButton().hasAttribute("disabled")).toBe(false));
            expect(screen.queryByText(/Tidak bisa disimpan/)).toBeNull();
        });

        test("a holder of warehouse:read is not blocked (AC25)", async () => {
            await open([MANAGE, DIVISION_MANAGE, WH_PRD], [MANAGE, "warehouse:read"]);
            await screen.findByRole("checkbox", { name: /Lihat gudang Produksi/ });
            expect(screen.queryByText("Tidak bisa didelegasikan")).toBeNull();
        });

        test("a holder of the same key is not blocked (AC27)", async () => {
            await open([MANAGE, DIVISION_MANAGE, WH_PRD], [MANAGE, WH_PRD]);
            const own = await screen.findByRole("checkbox", { name: /Lihat gudang Produksi/ });
            // Only the other Warehouse, which the actor does not hold, carries the mark (QA Q8: shown before the tick).
            expect(own.parentElement?.textContent).not.toContain("Tidak bisa didelegasikan");
            expect(screen.getByRole("checkbox", { name: /Lihat gudang Pusat SBY/ }).parentElement?.textContent).toContain("Tidak bisa didelegasikan");
        });

        test("a system position with no keys is not blocked (AC28)", async () => {
            await open([MANAGE, DIVISION_MANAGE, WH_PRD], [], true);
            await screen.findByRole("checkbox", { name: /Lihat gudang Produksi/ });
            expect(screen.queryByText("Tidak bisa didelegasikan")).toBeNull();
        });

        test("an actor with only another Warehouse key is blocked for this Warehouse (AC26)", async () => {
            await open([MANAGE, DIVISION_MANAGE, WH_PRD], [MANAGE, WH_SBY]);
            await screen.findByRole("checkbox", { name: /Lihat gudang Produksi/ });
            expect(screen.getAllByText("Tidak bisa didelegasikan")).toHaveLength(1);
        });
    });

    describe("Stock Opname in the panel Gudang with the real editor hook (BR26, AC17, AC36)", () => {
        const OPNAME_ITEMS = [
            { key: "warehouse:opname:read", description: "Lihat stock opname", module: "warehouse" },
            { key: "warehouse:opname:write", description: "Kelola stock opname", module: "warehouse" },
            { key: "warehouse:opname:approve", description: "Setujui stock opname", module: "warehouse" },
            { key: "warehouse:opname:tolerance", description: "Ubah toleransi stock opname", module: "warehouse" },
        ];
        const opnameCatalog = roleCatalog;
        const openWithOpname = async (held: string[], viewerPerms: string[] = OPNAME_ITEMS.map((item) => item.key)) => {
            const real = await vi.importActual<typeof import("@/features/rbac/role/use.permission-editor")>("@/features/rbac/role/use.permission-editor");
            vi.mocked(usePermissionEditor).mockImplementation(real.usePermissionEditor);
            services.catalog.mockResolvedValue(opnameCatalog);
            services.detail.mockResolvedValue({ ...role, permissions: held });
            services.updatePermissions.mockResolvedValue({ ...role, permissions: held });
            viewer.permissions = [MANAGE, DIVISION_MANAGE, WH_SBY, ...viewerPerms];
            viewer.is_system = false;
            renderDialog();
            return screen.findByRole("region", { name: "Gudang" });
        };

        test("with Tidak ada akses, Peran Gudang is disabled and offers no opname key (AC17, BR26)", async () => {
            const panel = await openWithOpname([MANAGE, DIVISION_MANAGE]);
            const group = within(panel).getByRole("radiogroup", { name: /Peran Gudang/ });
            for (const radio of within(group).getAllByRole("radio")) expect(radio.hasAttribute("disabled")).toBe(true);
            expect(within(panel).queryByRole("checkbox", { name: /Setujui stock opname/ })).toBeNull();
            expect(screen.getByRole("button", { name: "Simpan Hak Akses" }).hasAttribute("disabled")).toBe(true);
        });

        test("a saved opname key without Warehouse access stays enabled so it can be cleared, and Peran Gudang is disabled (AC17)", async () => {
            const section = await openWithOpname([MANAGE, DIVISION_MANAGE, "warehouse:opname:read"]);
            const group = within(section).getByRole("radiogroup", { name: /Peran Gudang/ });
            for (const radio of within(group).getAllByRole("radio")) expect(radio.hasAttribute("disabled")).toBe(true);
            const readCheckbox = within(section).getByRole("checkbox", { name: /Lihat stock opname/ });
            const writeCheckbox = within(section).getByRole("checkbox", { name: /Kelola stock opname/ });
            expect(readCheckbox.hasAttribute("disabled")).toBe(false);
            expect(writeCheckbox.hasAttribute("disabled")).toBe(true);

            fireEvent.click(readCheckbox);
            await waitFor(() => expect(screen.queryByRole("checkbox", { name: /Lihat stock opname/ })).toBeNull());
            fireEvent.click(screen.getByRole("button", { name: "Simpan Hak Akses" }));
            await waitFor(() => expect(services.updatePermissions).toHaveBeenCalledTimes(1));
            const sent = (services.updatePermissions.mock.calls[0]?.[1] as { permissions: string[] }).permissions;
            expect(sent).not.toContain("warehouse:opname:read");
        });

        test("with Gudang tertentu gfg-sby, Kustom ticks warehouse:opname:approve, which adds warehouse:opname:read only and no warehouse:read (AC36)", async () => {
            const section = await openWithOpname([MANAGE, DIVISION_MANAGE, WH_SBY]);
            fireEvent.click(within(section).getByRole("radio", { name: "Kustom" }));

            const approveCheckbox = within(section).getByRole("checkbox", { name: /Setujui stock opname/ });
            expect(approveCheckbox.hasAttribute("disabled")).toBe(false);
            fireEvent.click(approveCheckbox);

            await waitFor(() => expect(approveCheckbox.getAttribute("data-state")).toBe("checked"));
            expect(within(section).getByRole("checkbox", { name: /Lihat stock opname/ }).getAttribute("data-state")).toBe("checked");
            const notice = await screen.findByText(/Ditambahkan otomatis:/);
            expect(notice.textContent).toBe("Ditambahkan otomatis: Lihat stock opname");

            fireEvent.click(screen.getByRole("button", { name: "Simpan Hak Akses" }));
            await waitFor(() => expect(services.updatePermissions).toHaveBeenCalledTimes(1));
            const sent = (services.updatePermissions.mock.calls[0]?.[1] as { permissions: string[] }).permissions;
            expect(sent).toContain(WH_SBY);
            expect(sent).toContain("warehouse:opname:read");
            expect(sent).toContain("warehouse:opname:approve");
            expect(sent).not.toContain("warehouse:read");
        });
    });

    describe("Peran Gudang with the real editor hook (BR13, BR14, AC15, AC16)", () => {
        const HEAD_ELEVEN = ROLE_ITEMS.map((item) => item.key).filter((key) => key !== "warehouse:opname:tolerance");
        const openRole = async (held: string[]) => {
            const real = await vi.importActual<typeof import("@/features/rbac/role/use.permission-editor")>("@/features/rbac/role/use.permission-editor");
            vi.mocked(usePermissionEditor).mockImplementation(real.usePermissionEditor);
            services.catalog.mockResolvedValue(roleCatalog);
            services.detail.mockResolvedValue({ ...role, permissions: held });
            services.updatePermissions.mockResolvedValue({ ...role, permissions: held });
            viewer.permissions = [MANAGE, DIVISION_MANAGE, WH_SBY, ...ROLE_ITEMS.map((item) => item.key)];
            viewer.is_system = false;
            renderDialog();
            return screen.findByRole("region", { name: "Gudang" });
        };
        const saveButton = () => screen.getByRole("button", { name: "Simpan Hak Akses" });
        const checked = (name: string) => screen.getByRole("radio", { name }).getAttribute("aria-checked") === "true";

        test("picking Kepala Gudang with Gudang tertentu gfg-sby saves warehouse:read:gfg-sby and the eleven keys, no tolerance key (AC15)", async () => {
            const panel = await openRole([MANAGE, DIVISION_MANAGE]);
            fireEvent.click(within(panel).getByRole("radio", { name: "Gudang tertentu" }));
            fireEvent.click(await within(panel).findByRole("checkbox", { name: /Lihat gudang Pusat SBY/ }));
            fireEvent.click(within(panel).getByRole("radio", { name: "Kepala Gudang" }));
            expect(checked("Kepala Gudang")).toBe(true);
            await waitFor(() => expect(saveButton().hasAttribute("disabled")).toBe(false));

            fireEvent.click(saveButton());
            await waitFor(() => expect(services.updatePermissions).toHaveBeenCalledTimes(1));
            const sent = (services.updatePermissions.mock.calls[0]?.[1] as { permissions: string[] }).permissions;
            expect(sent).toEqual(expect.arrayContaining([MANAGE, DIVISION_MANAGE, WH_SBY, ...HEAD_ELEVEN]));
            expect(sent).not.toContain("warehouse:opname:tolerance");
            expect(sent).not.toContain("warehouse:read");
        });

        test("clearing warehouse:transfer:approve-loss from Kepala Gudang shows Kustom (AC16)", async () => {
            const panel = await openRole([MANAGE, DIVISION_MANAGE, WH_SBY]);
            fireEvent.click(within(panel).getByRole("radio", { name: "Kepala Gudang" }));
            expect(checked("Kepala Gudang")).toBe(true);
            fireEvent.click(within(panel).getByRole("radio", { name: "Kustom" }));
            fireEvent.click(await within(panel).findByRole("checkbox", { name: /warehouse:transfer:approve-loss/ }));

            await waitFor(() => expect(checked("Kustom")).toBe(true));
            expect(checked("Kepala Gudang")).toBe(false);
        });

        test("AC51: a saved transfer send key without Warehouse access is listed as not effective, stays clearable, and Simpan accepts the Role", async () => {
            const sendKey = "warehouse:transfer:send";
            const panel = await openRole([MANAGE, DIVISION_MANAGE, sendKey]);
            expect(within(panel).getByRole("alert").textContent).toBe("Izin berikut belum berlaku karena Jabatan ini belum punya Akses Gudang: Kirim transfer. Pilih Akses Gudang lebih dulu.");
            const sendCheckbox = within(panel).getByRole("checkbox", { name: /Kirim transfer/ });
            expect(sendCheckbox.hasAttribute("disabled")).toBe(false);
            expect(sendCheckbox.getAttribute("data-state")).toBe("checked");
            expect(services.updatePermissions).not.toHaveBeenCalled();

            fireEvent.click(sendCheckbox);
            // Nothing held now: the key list hides, as in the opname case above (AC17).
            await waitFor(() => expect(screen.queryByRole("checkbox", { name: /Kirim transfer/ })).toBeNull());
            await waitFor(() => expect(saveButton().hasAttribute("disabled")).toBe(false));
            fireEvent.click(saveButton());
            await waitFor(() => expect(services.updatePermissions).toHaveBeenCalledTimes(1));
            const sent = (services.updatePermissions.mock.calls[0]?.[1] as { permissions: string[] }).permissions;
            expect(sent).not.toContain(sendKey);
            expect(sent).toEqual(expect.arrayContaining([MANAGE, DIVISION_MANAGE]));
        });

        test("an opname key held without Warehouse access is listed in the same warning (BR26)", async () => {
            const panel = await openRole([MANAGE, DIVISION_MANAGE, "warehouse:opname:approve"]);
            expect(within(panel).getByRole("alert").textContent).toBe("Izin berikut belum berlaku karena Jabatan ini belum punya Akses Gudang: Setujui stock opname. Pilih Akses Gudang lebih dulu.");
        });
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

    // BR4 for the Inventory prefix, BR6 (AC16) for the Item prefix: the same behavior per prefix.
    describe.each([
        { module: "inventory", scope: "Inventory — RM Issuance" },
        { module: "item", scope: "Item — RM Issuance" },
    ])("RM Issuance scope $module:rm-issuance: while FG Forecast is active (BR4, BR6, AC13, AC16, AC30)", ({ module, scope: RM_SCOPE }) => {
        const FG_READ = "inventory:fg-issuance:read";
        const RM_READ = `${module}:rm-issuance:read`;
        const RM_WRITE = `${module}:rm-issuance:write`;
        const RM_LOCK = `${module}:rm-issuance:lock`;
        const rmCatalog = [
            ...baseCatalog,
            { key: FG_READ, description: "Lihat pengeluaran FG", module: "inventory" },
            { key: RM_READ, description: "Lihat data pengeluaran RM", module },
            { key: RM_WRITE, description: "Tambah/edit pengeluaran RM", module },
            { key: RM_LOCK, description: "Lock/unlock pengeluaran RM", module },
        ];
        const useRealEditor = async () => {
            const real = await vi.importActual<typeof import("@/features/rbac/role/use.permission-editor")>("@/features/rbac/role/use.permission-editor");
            vi.mocked(usePermissionEditor).mockImplementation(real.usePermissionEditor);
        };
        const saveButton = () => screen.getByRole("button", { name: "Simpan Hak Akses" });
        // The bulk button of the toolbar; the scope panels carry buttons with the same name and `aria-pressed`.
        const bulkButton = (name: string) => waitFor(() => {
            const found = screen.getAllByRole("button", { name }).find((button) => !button.hasAttribute("aria-pressed"));
            if (!found) throw new Error(`bulk button ${name} not found`);
            return found;
        });
        const sentKeys = () => [...(services.updatePermissions.mock.calls[0]?.[1] as { permissions: string[] }).permissions].sort();
        const setup = async (held: string[], options: { rmIssuanceEnabled?: boolean; targetRole?: ResponseRoleDTO } = {}) => {
            await useRealEditor();
            catalog = rmCatalog;
            services.catalog.mockResolvedValue(rmCatalog);
            services.detail.mockResolvedValue({ ...role, permissions: held });
            services.updatePermissions.mockResolvedValue({ ...role, permissions: held });
            viewer.permissions = [MANAGE, DIVISION_MANAGE, READ_ORDER, REFUND, FG_READ];
            return renderDialog(options);
        };

        test("AC13: while hidden no RM Issuance key shows; after the mode turns inactive the key shows as granted", async () => {
            const view = await setup([MANAGE, RM_WRITE]);

            expect(await screen.findByRole("checkbox", { name: /Kelola jabatan/i })).toBeDefined();
            expect(screen.queryByRole("region", { name: RM_SCOPE })).toBeNull();
            expect(screen.queryByRole("checkbox", { name: /Tambah\/edit pengeluaran RM/ })).toBeNull();
            expect(screen.queryByRole("button", { name: new RegExp(RM_SCOPE) })).toBeNull();

            view.setMode(true);

            const section = await screen.findByRole("region", { name: RM_SCOPE });
            await waitFor(() => expect(within(section).getByRole("checkbox", { name: /Tambah\/edit pengeluaran RM/ }).getAttribute("data-state")).toBe("checked"));
            expect(screen.getByRole("button", { name: new RegExp(RM_SCOPE) })).toBeDefined();
        });

        test("the search finds no RM Issuance key while the scope is hidden", async () => {
            await setup([MANAGE, RM_WRITE]);
            await screen.findByRole("checkbox", { name: /Kelola jabatan/i });
            fireEvent.change(screen.getByRole("textbox", { name: "Cari permission" }), { target: { value: "pengeluaran RM" } });
            expect(screen.queryByRole("checkbox", { name: /pengeluaran RM/ })).toBeNull();
        });

        test("the Pilih semua label and the count reflect the visible keys only", async () => {
            // Five visible keys, all held; the Role also holds one hidden RM Issuance key.
            const view = await setup([MANAGE, DIVISION_MANAGE, READ_ORDER, REFUND, FG_READ, RM_WRITE]);

            expect(await bulkButton("Kosongkan semua")).toBeDefined();
            expect(screen.getByText(/izin dipilih/).textContent).toBe("5 / 5 izin dipilih");

            view.setMode(true);
            expect(await bulkButton("Pilih semua")).toBeDefined();
            expect(screen.getByText(/izin dipilih/).textContent).toBe("6 / 8 izin dipilih");
        });

        test("Pilih semua while hidden selects the visible keys and saves the loaded RM Issuance keys only", async () => {
            await setup([MANAGE, DIVISION_MANAGE, RM_WRITE]);
            fireEvent.click(await bulkButton("Pilih semua"));
            await waitFor(() => expect(saveButton().hasAttribute("disabled")).toBe(false));

            fireEvent.click(saveButton());

            await waitFor(() => expect(services.updatePermissions).toHaveBeenCalledTimes(1));
            expect(sentKeys()).toEqual([FG_READ, DIVISION_MANAGE, MANAGE, READ_ORDER, REFUND, RM_WRITE].sort());
        });

        test("Kosongkan semua while hidden, then the mode turns inactive, then the save keeps the loaded RM Issuance keys", async () => {
            const view = await setup([MANAGE, DIVISION_MANAGE, READ_ORDER, REFUND, FG_READ, RM_WRITE]);
            fireEvent.click(await bulkButton("Kosongkan semua"));
            view.setMode(true);
            await waitFor(() => expect(saveButton().hasAttribute("disabled")).toBe(false));

            // The editor shows the admin's own role: clearing Kelola jabatan asks for the lockout confirm first.
            fireEvent.click(saveButton());
            fireEvent.click(await screen.findByRole("button", { name: "Tetap Simpan" }));

            await waitFor(() => expect(services.updatePermissions).toHaveBeenCalledTimes(1));
            expect(sentKeys()).toEqual([RM_WRITE]);
        });

        test("after the scope shows again an explicit removal of the write key is saved", async () => {
            const view = await setup([MANAGE, RM_WRITE]);
            await screen.findByRole("checkbox", { name: /Kelola jabatan/i });
            view.setMode(true);
            const section = await screen.findByRole("region", { name: RM_SCOPE });
            fireEvent.click(within(section).getByRole("checkbox", { name: /Tambah\/edit pengeluaran RM/ }));
            await waitFor(() => expect(saveButton().hasAttribute("disabled")).toBe(false));

            fireEvent.click(saveButton());

            await waitFor(() => expect(services.updatePermissions).toHaveBeenCalledTimes(1));
            expect(sentKeys()).toEqual([MANAGE]);
        });

        describe("AC30: a copy into a target that holds RM Issuance read and write", () => {
            const SOURCE_ID = "00000000-0000-4000-8000-000000000010";
            const DIVISION_ID = role.division.id;
            const sourceRole: ResponseRoleDTO = {
                ...role,
                id: SOURCE_ID,
                slug: "gudang-source",
                name: "Gudang · Sumber",
                permissions: [FG_READ, RM_READ, RM_LOCK],
            };
            const target: ResponseRoleDTO = { ...role, permissions: [RM_READ, RM_WRITE] };
            const open = async () => {
                services.roleList.mockResolvedValue({ items: [sourceRole], meta: { total: 1 } });
                services.divisionTree.mockResolvedValue([{ id: DIVISION_ID, name: "Operasional", slug: "operasional", parent_id: null, roles: [], children: [] }]);
                const view = await setup(target.permissions, { targetRole: target });
                services.detail.mockImplementation(async (id: string) => (id === SOURCE_ID ? sourceRole : target));
                await screen.findByRole("checkbox", { name: /Kelola jabatan/i });
                return view;
            };
            const copy = async () => {
                const trigger = await screen.findByRole("button", { name: /Salin dari Jabatan/ });
                await waitFor(() => expect(trigger.hasAttribute("disabled")).toBe(false));
                fireEvent.click(trigger);
                fireEvent.click(await screen.findByRole("option", { name: /Gudang · Sumber/ }));
                await screen.findByText(/Pilihan izin diganti dengan hak akses/);
            };

            test("case 1: copy and save while hidden send one update with the three keys", async () => {
                await open();
                await copy();
                await waitFor(() => expect(saveButton().hasAttribute("disabled")).toBe(false));

                fireEvent.click(saveButton());

                await waitFor(() => expect(services.updatePermissions).toHaveBeenCalledTimes(1));
                expect(sentKeys()).toEqual([FG_READ, RM_READ, RM_WRITE].sort());
            });

            test("case 2: copy while hidden, the mode turns inactive, then the save sends one update with the three keys", async () => {
                const view = await open();
                await copy();
                view.setMode(true);
                await waitFor(() => expect(saveButton().hasAttribute("disabled")).toBe(false));

                fireEvent.click(saveButton());

                await waitFor(() => expect(services.updatePermissions).toHaveBeenCalledTimes(1));
                expect(sentKeys()).toEqual([FG_READ, RM_READ, RM_WRITE].sort());
            });
        });
    });
});
