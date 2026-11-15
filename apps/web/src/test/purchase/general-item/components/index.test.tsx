/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponseGeneralItemDTO } from "@erp/shared/purchase/general-item/general-item.schema";

const state = vi.hoisted(() => ({
    keys: new Set<string>(),
    data: [] as unknown[],
    isTrash: false,
    search: undefined as string | undefined,
}));

vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (key: string) => state.keys.has(key),
        hasAll: (keys: string[]) => keys.every((key) => state.keys.has(key)),
        hasAny: (keys: string[]) => keys.some((key) => state.keys.has(key)),
    }),
}));
vi.mock("@/features/purchase/general-item/use.general-item", () => {
    const idle = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false };
    return {
        useGeneralItemTableState: () => ({
            search: "", setSearch: vi.fn(), sortBy: "updated_at", sortOrder: "desc", onSort: vi.fn(),
            queryParams: { page: 1, take: 25, trash: state.isTrash, sortBy: "updated_at", sortOrder: "desc", search: state.search },
            isTrash: state.isTrash, setTrash: vi.fn(), setStatus: vi.fn(), setPage: vi.fn(), setPageSize: vi.fn(),
        }),
        useGeneralItemQuery: () => ({ data: state.data, meta: { total: state.data.length }, isLoading: false, isFetching: false, isError: false, refetch: vi.fn() }),
        useActionGeneralItem: () => ({ updateStatus: idle, remove: idle, restore: idle, clean: idle }),
        useFormGeneralItem: () => ({ create: idle, update: idle }),
        useGeneralItemSuppliers: () => ({ data: undefined, isError: false }),
        useFormGeneralItemSuppliers: () => idle,
    };
});

import { GeneralItemList } from "@/features/purchase/general-item/components";

const item: ResponseGeneralItemDTO = {
    slug: "kertas-a4", sku: "GEN-1", name: "Kertas A4", status: "ACTIVE", unit: "RIM",
    category: { slug: "atk", name: "ATK" }, updated_by: null,
    created_at: new Date("2026-11-01T00:00:00Z"), updated_at: new Date("2026-11-01T00:00:00Z"), deleted_at: null,
};

const READ = PERMISSIONS.inventory.itemRead;
const WRITE = PERMISSIONS.inventory.itemWrite;
const DELETE = PERMISSIONS.inventory.itemDelete;

beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    state.keys = new Set([READ]);
    state.data = [item];
    state.isTrash = false;
    state.search = undefined;
});
afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

describe("GeneralItemList permission gating (FQ02)", () => {
    it("shows rows to a reader but hides create, row actions, and Trash controls", () => {
        render(<GeneralItemList />);

        expect(screen.getByText("GEN-1")).toBeTruthy();
        expect(screen.getByText("Kertas A4")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Tambah Barang Umum" })).toBeNull();
        expect(screen.queryByRole("button", { name: /Pilih Aksi/ })).toBeNull();
        expect(screen.queryByRole("button", { name: /Lihat Sampah/ })).toBeNull();
    });

    it("offers Ubah, Ubah status, and Supplier & Harga to a writer, without Trash", async () => {
        state.keys = new Set([READ, WRITE]);
        render(<GeneralItemList />);

        expect(screen.getByRole("button", { name: "Tambah Barang Umum" })).toBeTruthy();
        fireEvent.keyDown(screen.getByRole("button", { name: "Pilih Aksi untuk GEN-1" }), { key: "ArrowDown" });
        const menu = await screen.findByRole("menu");
        expect(within(menu).getByRole("menuitem", { name: /Ubah$/ })).toBeTruthy();
        expect(within(menu).getByRole("menuitem", { name: /Supplier & Harga/ })).toBeTruthy();
        expect(within(menu).queryByRole("menuitem", { name: /Pindahkan ke Sampah/ })).toBeNull();
    });

    it("offers only Pindahkan ke Sampah to a user with the delete key alone", async () => {
        state.keys = new Set([READ, DELETE]);
        render(<GeneralItemList />);

        expect(screen.queryByRole("button", { name: "Tambah Barang Umum" })).toBeNull();
        expect(screen.getByRole("button", { name: /Lihat Sampah/ })).toBeTruthy();
        fireEvent.keyDown(screen.getByRole("button", { name: "Pilih Aksi untuk GEN-1" }), { key: "ArrowDown" });
        const menu = await screen.findByRole("menu");
        expect(within(menu).getByRole("menuitem", { name: /Pindahkan ke Sampah/ })).toBeTruthy();
        expect(within(menu).queryByRole("menuitem", { name: /Supplier & Harga/ })).toBeNull();
    });
});

describe("GeneralItemList Trash view (DS-B06)", () => {
    it("hides create, shows Kosongkan Sampah, and offers Pulihkan per row", () => {
        state.keys = new Set([READ, WRITE, DELETE]);
        state.isTrash = true;
        render(<GeneralItemList />);

        expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sampah Barang Umum");
        expect(screen.queryByRole("button", { name: "Tambah Barang Umum" })).toBeNull();
        expect(screen.getByRole("button", { name: "Kosongkan Sampah" })).toBeTruthy();
        expect(screen.getByRole("button", { name: /Pulihkan/ })).toBeTruthy();
        expect(screen.getByRole("button", { name: /Kembali ke Daftar/ })).toBeTruthy();
    });
});

describe("GeneralItemList empty states (DS-G06)", () => {
    it("tells an empty list apart from a filtered one and from an empty Trash", () => {
        state.data = [];
        state.keys = new Set([READ, WRITE, DELETE]);
        const { unmount } = render(<GeneralItemList />);
        expect(screen.getByText("Belum ada barang umum.")).toBeTruthy();
        unmount();

        state.search = "xyz";
        const filtered = render(<GeneralItemList />);
        expect(screen.getByText(/Tidak ada barang umum yang cocok/)).toBeTruthy();
        filtered.unmount();

        state.search = undefined;
        state.isTrash = true;
        render(<GeneralItemList />);
        expect(screen.getByText(/Sampah kosong/)).toBeTruthy();
    });
});
