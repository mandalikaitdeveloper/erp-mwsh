/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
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
        remove: { mutate: vi.fn(), isPending: false },
        restore: { mutate: vi.fn(), isPending: false },
        clean: { mutate: vi.fn(), isPending: false },
    }),
}));

import { WarehouseList } from "@/features/warehouse/components";

const MASTER_KEYS = ["warehouse:create", "warehouse:update", "warehouse:delete", "warehouse:restore"];

beforeEach(() => {
    perms.held = null;
    hooks.isTrashMode = false;
});

afterEach(() => {
    cleanup();
});

describe("WarehouseList master actions (BR6, BR7)", () => {
    it("hides Tambah Gudang and the card actions with only Warehouse keys and every master key (AC7, AC9)", () => {
        perms.held = new Set(["warehouse:read:gudang-pusat", "warehouse:stock:read", ...MASTER_KEYS]);
        render(<WarehouseList />);
        expect(screen.getByText("Gudang Pusat")).toBeDefined();
        expect(screen.queryByRole("button", { name: /tambah gudang/i })).toBeNull();
        expect(screen.queryByRole("button", { name: /^edit$/i })).toBeNull();
        expect(screen.queryByRole("button", { name: /hapus/i })).toBeNull();
    });

    it("hides Kosongkan Sampah and the card Pulihkan in trash mode with only Warehouse keys (AC29)", () => {
        hooks.isTrashMode = true;
        perms.held = new Set(["warehouse:read:gudang-pusat", ...MASTER_KEYS]);
        render(<WarehouseList />);
        expect(screen.getByText("Gudang Pusat")).toBeDefined();
        expect(screen.queryByRole("button", { name: /kosongkan sampah/i })).toBeNull();
        expect(screen.queryByRole("button", { name: /pulihkan/i })).toBeNull();
    });

    it("shows Tambah Gudang and the card actions with warehouse:read and the keys (AC6, AC9)", () => {
        perms.held = new Set(["warehouse:read", ...MASTER_KEYS]);
        render(<WarehouseList />);
        expect(screen.getByRole("button", { name: /tambah gudang/i })).toBeDefined();
        expect(screen.getByRole("button", { name: /^edit$/i })).toBeDefined();
        expect(screen.getByRole("button", { name: /hapus/i })).toBeDefined();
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
