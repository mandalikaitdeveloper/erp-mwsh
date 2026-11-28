/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";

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

const hooks = vi.hoisted(() => ({ isTrashMode: false }));
vi.mock("@/features/warehouse/use.warehouse", () => ({
    useWarehouseQuery: () => ({
        data: [
            {
                slug: "gudang-pusat",
                name: "Gudang Pusat",
                type: ["FINISH_GOODS"],
                stock_role: "STANDARD",
                address: null,
                latitude: null,
                longitude: null,
                updated_by: null,
                created_at: new Date("2026-01-01"),
                updated_at: new Date("2026-01-02"),
                deleted_at: hooks.isTrashMode ? new Date("2026-01-03") : null,
            },
        ],
        meta: { total: 1 },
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

const ROW_MENU = { name: "Pilih Aksi untuk Gudang Pusat" };

const MASTER_KEYS = ["warehouse:create", "warehouse:update", "warehouse:delete", "warehouse:restore"];

beforeEach(() => {
    perms.held = null;
    hooks.isTrashMode = false;
    vi.stubGlobal("ResizeObserver", class {
        observe() {}
        unobserve() {}
        disconnect() {}
    });
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

describe("WarehouseList layout (list report)", () => {
    it("shows the Warehouse as the first column with its type, stock role, and address", () => {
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

describe("WarehouseList master actions (BR6, BR7)", () => {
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

    it("shows Tambah Gudang and the row menu with warehouse:read and the keys (AC6, AC9)", async () => {
        perms.held = new Set(["warehouse:read", ...MASTER_KEYS]);
        render(<WarehouseList />);
        expect(screen.getByRole("button", { name: /tambah gudang/i })).toBeDefined();
        fireEvent.keyDown(screen.getByRole("button", ROW_MENU), { key: "ArrowDown" });
        const menu = within(await screen.findByRole("menu"));
        expect(menu.getAllByRole("menuitem").map((item) => item.textContent?.trim())).toEqual(["Ubah Gudang", "Hapus Gudang"]);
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
