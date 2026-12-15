/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";

vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        Link: ({ to, params, children, ...props }: { to: string; params?: Record<string, string>; children: ReactNode }) => (
            <a href={to.replace("$slug", params?.slug ?? "")} {...props}>
                {children}
            </a>
        ),
    };
});

vi.mock("@/components/providers/page-title", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/features/warehouse/components/warehouse-form-dialog", () => ({ WarehouseFormDialog: () => null }));

// `held` null = every key; a Set = exactly those keys (no wildcard, no system bypass).
const perms = vi.hoisted(() => ({ held: null as Set<string> | null }));
vi.mock("@/features/auth/use.permissions", () => {
    const has = (key: string) => perms.held === null || perms.held.has(key);
    return {
        usePermissions: () => ({
            has,
            hasAny: (keys: string[]) => keys.some(has),
            hasAll: (keys: string[]) => keys.every(has),
        }),
    };
});

// The list rows come from the hook module; the test sets them per case, in the order the API returns.
const hooks = vi.hoisted(() => ({ isTrashMode: false, rows: [] as ResponseWarehouseDTO[] }));
vi.mock("@/features/warehouse/use.warehouse", () => ({
    useWarehouseQuery: () => ({
        data: hooks.rows,
        meta: { total: hooks.rows.length },
        isLoading: false,
        isFetching: false,
        isError: false,
        refetch: vi.fn(),
    }),
    useWarehouseTableState: () => ({
        queryParams: { page: 1, take: 25 },
        search: "",
        setSearch: vi.fn(),
        typeFilter: undefined,
        setTypeFilter: vi.fn(),
        stockRoleFilter: undefined,
        setStockRoleFilter: vi.fn(),
        onSort: vi.fn(),
        sortBy: "name",
        sortOrder: "asc",
        patch: vi.fn(),
        resetFilters: vi.fn(),
        isTrashMode: hooks.isTrashMode,
        toggleTrashMode: vi.fn(),
        setPage: vi.fn(),
        setPageSize: vi.fn(),
    }),
    useWarehouseActions: () => ({
        remove: { mutateAsync: vi.fn(), isPending: false },
        restore: { mutate: vi.fn(), isPending: false },
        clean: { mutateAsync: vi.fn(), isPending: false },
    }),
}));

import { WarehouseList } from "@/features/warehouse/components";

function warehouse(overrides: Pick<ResponseWarehouseDTO, "slug" | "name"> & Partial<ResponseWarehouseDTO>): ResponseWarehouseDTO {
    return {
        type: ["FINISH_GOODS"],
        stock_role: "STANDARD",
        opname_tolerance_pct: 0,
        address: null,
        latitude: null,
        longitude: null,
        updated_by: null,
        created_at: new Date("2026-01-01"),
        updated_at: new Date("2026-01-02"),
        deleted_at: null,
        main_kind: null,
        ...overrides,
    };
}

const ROW_MENU = { name: "Pilih Aksi untuk Gudang Pusat" };

const MASTER_KEYS = ["warehouse:create", "warehouse:update", "warehouse:delete", "warehouse:restore"];

// AC1 example data: the six Warehouses in the order the API returns them (name A–Z, BR1).
const SIX_WAREHOUSES: ResponseWarehouseDTO[] = [
    warehouse({ slug: "gfg-bali", name: "Bali", supply_summary: { supplied_from_count: 0, supplies_to_count: 0, outlet_count: 3, active_transfer_count: 0 } }),
    warehouse({ slug: "gfg-bdg", name: "Bandung", supply_summary: { supplied_from_count: 1, supplies_to_count: 0, outlet_count: 2, active_transfer_count: 1 } }),
    warehouse({ slug: "gfg-cbb", name: "Cibubur", supply_summary: { supplied_from_count: 0, supplies_to_count: 0, outlet_count: 0, active_transfer_count: 0 } }),
    warehouse({ slug: "grm-kdn", name: "Kandangan", type: ["RAW_MATERIAL"], supply_summary: { supplied_from_count: 0, supplies_to_count: 0, outlet_count: 0, active_transfer_count: 0 } }),
    warehouse({ slug: "grm-prd", name: "Produksi", type: ["RAW_MATERIAL"], supply_summary: { supplied_from_count: 0, supplies_to_count: 0, outlet_count: 0, active_transfer_count: 0 } }),
    warehouse({ slug: "gfg-sby", name: "Pusat SBY", supply_summary: { supplied_from_count: 0, supplies_to_count: 1, outlet_count: 1, active_transfer_count: 1 } }),
];

/** Cell text of one row keyed by its column heading (the table renders one heading per visible column). */
function cellsOf(row: HTMLElement): Record<string, string> {
    const headings = screen.getAllByRole("columnheader").map((heading) => heading.textContent?.trim() ?? "");
    const cells = within(row).getAllByRole("cell").map((cell) => cell.textContent?.trim() ?? "");
    return Object.fromEntries(headings.map((heading, index) => [heading, cells[index]]));
}

beforeEach(() => {
    perms.held = null;
    hooks.isTrashMode = false;
    hooks.rows = [warehouse({ slug: "gudang-pusat", name: "Gudang Pusat" })];
    vi.stubGlobal("ResizeObserver", class {
        observe() {}
        unobserve() {}
        disconnect() {}
    });
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    window.localStorage.clear();
});

describe("WarehouseList layout (list report)", () => {
    it("shows the Warehouse as the first column with its type and stock role", () => {
        render(<WarehouseList />);
        expect(screen.getByRole("heading", { level: 1, name: "Gudang" })).toBeDefined();
        expect(screen.getByRole("link", { name: "Gudang Pusat" }).getAttribute("href")).toBe("/warehouse/gudang-pusat");
        expect(screen.getByText("Finished Goods")).toBeDefined();
        expect(screen.getByText("Standard")).toBeDefined();
        expect(screen.getByRole("group", { name: "Toolbar Daftar Gudang" }).textContent).toContain("Gudang(1)");
    });

    it("switches views with Aktif and Sampah, and hides the create action in Sampah", () => {
        hooks.isTrashMode = true;
        render(<WarehouseList />);
        expect(screen.getByRole("button", { name: "Sampah" }).getAttribute("aria-pressed")).toBe("true");
        expect(screen.getByRole("group", { name: "Toolbar Daftar Gudang" }).textContent).toContain("Gudang di Sampah");
        expect(screen.queryByRole("button", { name: /tambah gudang/i })).toBeNull();
        expect(screen.queryByRole("button", { name: "Muat Ulang Gudang" })).toBeNull();
    });
});

describe("WarehouseList main badge (supply AC16)", () => {
    it("AC16: the name cell of a holder shows its badge, and the other rows show none", () => {
        hooks.rows = [
            warehouse({ slug: "grm-pusat", name: "Pusat RM", type: ["RAW_MATERIAL"], main_kind: "RAW_MATERIAL" }),
            warehouse({ slug: "gfg-pusat", name: "Pusat FG", main_kind: "FINISH_GOODS" }),
            warehouse({ slug: "gfg-bali", name: "Bali", main_kind: null }),
        ];
        render(<WarehouseList />);
        const rows = screen.getAllByRole("row").slice(1);
        const nameCell = (index: number) => within(rows[index]).getAllByRole("cell")[0].textContent ?? "";
        expect(nameCell(0)).toContain("Gudang Utama RM");
        expect(nameCell(1)).toContain("Gudang Utama FG");
        expect(nameCell(2)).not.toContain("Gudang Utama");
    });
});

describe("WarehouseList columns and rows (BR1, BR2, AC1–AC3)", () => {
    it("AC1: shows the six Warehouses in the order the list returns them", () => {
        hooks.rows = SIX_WAREHOUSES;
        render(<WarehouseList />);
        const names = screen.getAllByRole("link").map((link) => link.textContent);
        expect(names).toEqual(["Bali", "Bandung", "Cibubur", "Kandangan", "Produksi", "Pusat SBY"]);
    });

    it("AC1: hides the columns Alamat, Dibuat, and Diperbarui by default and shows the operational ones", () => {
        hooks.rows = SIX_WAREHOUSES;
        render(<WarehouseList />);
        expect(screen.getByRole("columnheader", { name: "TIPE" })).toBeDefined();
        expect(screen.getByRole("columnheader", { name: "DIPASOK DARI" })).toBeDefined();
        expect(screen.getByRole("columnheader", { name: "MEMASOK" })).toBeDefined();
        expect(screen.queryByRole("columnheader", { name: "ALAMAT" })).toBeNull();
        expect(screen.queryByRole("columnheader", { name: "DIBUAT" })).toBeNull();
        expect(screen.queryByRole("columnheader", { name: "DIPERBARUI" })).toBeNull();
    });

    it("AC1: a user with an empty saved column choice still gets the new default (Q1)", () => {
        // Users who opened the list before stored {} under the old table id.
        window.localStorage.setItem("warehouse-table-visibility", "{}");
        hooks.rows = SIX_WAREHOUSES;
        render(<WarehouseList />);
        expect(screen.queryByRole("columnheader", { name: "ALAMAT" })).toBeNull();
        expect(screen.queryByRole("columnheader", { name: "DIBUAT" })).toBeNull();
        expect(screen.queryByRole("columnheader", { name: "DIPERBARUI" })).toBeNull();
    });

    it("AC2: shows Dipasok dari, Memasok, and Transfer aktif from the supply summary of the row", () => {
        hooks.rows = SIX_WAREHOUSES;
        render(<WarehouseList />);
        const row = screen.getByRole("row", { name: /Pusat SBY/ });
        expect(cellsOf(row)).toMatchObject({
            "DIPASOK DARI": "0",
            MEMASOK: "1 gudang · 1 outlet",
            "TRANSFER AKTIF": "1",
        });
    });

    it("AC2: renders 0 for a count that the row does not carry while the column shows", () => {
        hooks.rows = [
            warehouse({ slug: "gfg-bali", name: "Bali" }),
            warehouse({ slug: "gfg-sby", name: "Pusat SBY", supply_summary: { supplied_from_count: 0, supplies_to_count: 1, outlet_count: 1, active_transfer_count: 1 } }),
        ];
        render(<WarehouseList />);
        expect(cellsOf(screen.getByRole("row", { name: /Bali/ }))).toMatchObject({
            "DIPASOK DARI": "0",
            MEMASOK: "0 gudang · 0 outlet",
            "TRANSFER AKTIF": "0",
        });
    });

    it("AC3: hides the column Transfer aktif when no row carries active_transfer_count", () => {
        hooks.rows = [warehouse({ slug: "gfg-sby", name: "Pusat SBY", supply_summary: { supplied_from_count: 0, supplies_to_count: 1, outlet_count: 1 } })];
        render(<WarehouseList />);
        expect(screen.getByRole("columnheader", { name: "MEMASOK" })).toBeDefined();
        expect(screen.queryByRole("columnheader", { name: "TRANSFER AKTIF" })).toBeNull();
    });
});

describe("WarehouseList Kosongkan Sampah confirmation (AC83, BR48)", () => {
    it("AC83: the confirmation says that a Warehouse with item stock history stays in Sampah", () => {
        hooks.isTrashMode = true;
        render(<WarehouseList />);
        fireEvent.click(screen.getByRole("button", { name: /kosongkan sampah/i }));
        expect(screen.getByText(/Gudang yang punya riwayat stok item tetap di Sampah\./)).toBeDefined();
    });
});

describe("WarehouseList master actions (BR5, BR6, BR7)", () => {
    it("hides Tambah Gudang and the row actions with only Warehouse keys and every master key (AC7, AC9)", () => {
        perms.held = new Set(["warehouse:read:gudang-pusat", "warehouse:stock:read", ...MASTER_KEYS]);
        render(<WarehouseList />);
        expect(screen.getByText("Gudang Pusat")).toBeDefined();
        expect(screen.queryByRole("button", { name: /tambah gudang/i })).toBeNull();
        expect(screen.queryByRole("button", ROW_MENU)).toBeNull();
    });

    it("hides Kosongkan Sampah and the row Pulihkan in trash mode with only Warehouse keys (AC29)", () => {
        hooks.isTrashMode = true;
        perms.held = new Set(["warehouse:read:gudang-pusat", ...MASTER_KEYS]);
        render(<WarehouseList />);
        expect(screen.getByText("Gudang Pusat")).toBeDefined();
        expect(screen.queryByRole("button", { name: /kosongkan sampah/i })).toBeNull();
        expect(screen.queryByRole("button", { name: /pulihkan/i })).toBeNull();
    });

    it("AC6: the row menu of an active Warehouse has Hapus Gudang and no Ubah Gudang", async () => {
        hooks.rows = SIX_WAREHOUSES;
        perms.held = new Set(["warehouse:read", ...MASTER_KEYS]);
        render(<WarehouseList />);
        expect(screen.getByRole("button", { name: /tambah gudang/i })).toBeDefined();
        fireEvent.keyDown(screen.getByRole("button", { name: "Pilih Aksi untuk Bali" }), { key: "ArrowDown" });
        const menu = within(await screen.findByRole("menu"));
        expect(menu.getAllByRole("menuitem").map((item) => item.textContent?.trim())).toEqual(["Hapus Gudang"]);
        expect(menu.queryByRole("menuitem", { name: /ubah gudang/i })).toBeNull();
    });

    it("shows Kosongkan Sampah and Pulihkan in trash mode with warehouse:read and the keys (AC8, AC29)", () => {
        hooks.isTrashMode = true;
        perms.held = new Set(["warehouse:read", "warehouse:delete", "warehouse:restore"]);
        render(<WarehouseList />);
        expect(screen.getByRole("button", { name: /kosongkan sampah/i })).toBeDefined();
        expect(screen.getByRole("button", { name: /pulihkan/i })).toBeDefined();
    });

    it("hides Tambah Gudang without warehouse:read even with warehouse:create", () => {
        perms.held = new Set(["warehouse:create"]);
        render(<WarehouseList />);
        expect(screen.queryByRole("button", { name: /tambah gudang/i })).toBeNull();
    });
});
