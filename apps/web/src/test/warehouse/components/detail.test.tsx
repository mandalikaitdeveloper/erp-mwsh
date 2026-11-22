/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const navigate = vi.fn();
const grantedPermissions = vi.hoisted(() => new Set<string>());
const transferList = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        useNavigate: () => navigate,
        Link: ({ to, search, children }: { to: string; search?: Record<string, unknown>; children: ReactNode }) => (
            <a href={to} data-search={search ? JSON.stringify(search) : undefined}>{children}</a>
        ),
    };
});

vi.mock("@/features/warehouse/warehouse.service", () => ({
    detail: vi.fn(),
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    restore: vi.fn(),
    clean: vi.fn(),
}));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: (key: string) => grantedPermissions.has(key) }),
}));

vi.mock("@/features/warehouse/transfer/transfer.service", () => ({ list: transferList, detail: vi.fn(), printData: vi.fn(), warehouseOptions: vi.fn(), itemOptions: vi.fn() }));

import * as warehouseService from "@/features/warehouse/warehouse.service";
import { PERMISSIONS } from "@/shared/permissions";
import { WarehouseDetail } from "@/features/warehouse/components/detail";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";

const BASE_WAREHOUSE: ResponseWarehouseDTO = {
    slug: "gudang-pusat",
    name: "Gudang Pusat",
    type: ["FINISH_GOODS"],
    stock_role: "STANDARD",
    address: "Jl. Industri No. 1",
    latitude: -6.2088,
    longitude: 106.8456,
    updated_by: "admin@erp.local",
    created_at: new Date("2026-01-01"),
    updated_at: new Date("2026-01-02"),
    deleted_at: null,
    outlets: [],
};

function renderDetail(warehouse: ResponseWarehouseDTO) {
    vi.mocked(warehouseService.detail).mockResolvedValue(warehouse);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const Wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    return render(
        <Wrapper>
            <WarehouseDetail slug={warehouse.slug} />
        </Wrapper>,
    );
}

beforeEach(() => {
    vi.mocked(warehouseService.detail).mockReset();
    grantedPermissions.clear();
    grantedPermissions.add(PERMISSIONS.warehouse.read);
    grantedPermissions.add(PERMISSIONS.warehouse.transferRead);
    grantedPermissions.add(PERMISSIONS.warehouse.transferWrite);
    grantedPermissions.add(PERMISSIONS.warehouse.restore);
    transferList.mockReset().mockResolvedValue({ items: [], total: 0, page: 1, take: 10, query: {}, group_counts: { draft: 0, preparing: 0, pending_approval: 0, ready_to_send: 0, in_transit: 0, completed: 0, cancelled: 0 } });
});

afterEach(() => {
    cleanup();
});

describe("WarehouseDetail", () => {
    it("renders warehouse fields and empty outlets state", async () => {
        renderDetail(BASE_WAREHOUSE);
        expect(await screen.findByText("Gudang Pusat")).toBeDefined();
        expect(screen.getByText("gudang-pusat")).toBeDefined();
        expect(screen.getByText(/belum menyuplai outlet manapun/i)).toBeDefined();
        expect(screen.getByText("Transfer Stok")).toBeDefined();
        expect(screen.getByRole("link", { name: "Buat Transfer Stok" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Buat Transfer Stok" }).getAttribute("href")).toBe("/warehouse/transfer/new");
    expect(screen.getByRole("link", { name: "Buat Transfer Stok" }).getAttribute("data-search")).toBe('{"source":"gudang-pusat"}');
    });

    it("renders supplied outlets when present", async () => {
        renderDetail({
            ...BASE_WAREHOUSE,
            outlets: [
                {
                    slug: "outlet-menteng",
                    code: "OUT-001",
                    name: "Outlet Menteng",
                    type: "RETAIL",
                    priority: 1,
                    deleted_at: null,
                },
            ],
        });
        expect(await screen.findByText("Outlet Menteng")).toBeDefined();
        expect(screen.getByText("Prioritas 1")).toBeDefined();
    });

    it("shows Restore instead of Edit/Hapus when trashed", async () => {
        renderDetail({ ...BASE_WAREHOUSE, deleted_at: new Date("2026-01-03") });
        expect(await screen.findByRole("button", { name: /pulihkan/i })).toBeDefined();
        expect(screen.queryByRole("button", { name: /^edit$/i })).toBeNull();
        expect(screen.queryByText("Transfer Stok")).toBeNull();
        expect(transferList).not.toHaveBeenCalled();
    });

    it("hides transfer section for QC_INCOMING warehouse", async () => {
        renderDetail({ ...BASE_WAREHOUSE, stock_role: "QC_INCOMING" });
        expect(await screen.findByText("Gudang Pusat")).toBeDefined();
        expect(screen.queryByText("Transfer Stok")).toBeNull();
        expect(transferList).not.toHaveBeenCalled();
    });

    it("does not show or fetch transfers for warehouse readers without transfer permission", async () => {
        grantedPermissions.delete(PERMISSIONS.warehouse.transferRead);
        grantedPermissions.delete(PERMISSIONS.warehouse.transferWrite);
        renderDetail(BASE_WAREHOUSE);
        expect(await screen.findByText("Gudang Pusat")).toBeDefined();
        expect(screen.queryByText("Transfer Stok")).toBeNull();
        expect(transferList).not.toHaveBeenCalled();
    });

    it("shows transfer section to readers and create action only to writers", async () => {
        grantedPermissions.delete(PERMISSIONS.warehouse.transferWrite);
        renderDetail(BASE_WAREHOUSE);
        expect(await screen.findByText("Transfer Stok")).toBeDefined();
        expect(await screen.findByText("Belum ada transfer keluar dari gudang ini.")).toBeDefined();
        expect(screen.queryByRole("link", { name: "Buat Transfer Stok" })).toBeNull();
        expect(transferList).toHaveBeenCalledTimes(2);
        expect(transferList).toHaveBeenCalledWith({ source_warehouse: BASE_WAREHOUSE.slug, page: 1, take: 10, sortBy: "created_at", sortOrder: "desc" });
        expect(transferList).toHaveBeenCalledWith({ destination_warehouse: BASE_WAREHOUSE.slug, page: 1, take: 10, sortBy: "created_at", sortOrder: "desc" });
    });

    it("renders outgoing transfer row and empty incoming tab", async () => {
        transferList.mockImplementation(async (query: { source_warehouse?: string }) => ({
            items: query.source_warehouse ? [{ slug: "trf-001", document_number: "TRF-2026-001", entity_type: "FG", status: "IN_TRANSIT", created_at: new Date("2026-01-02"), destination_warehouse: { name: "Gudang Tujuan" } }] : [],
            total: query.source_warehouse ? 1 : 0,
            page: 1, take: 10, query: {}, group_counts: { draft: 0, preparing: 0, pending_approval: 0, ready_to_send: 0, in_transit: 0, completed: 0, cancelled: 0 },
        }));
        renderDetail(BASE_WAREHOUSE);
        expect(await screen.findByRole("link", { name: "TRF-2026-001" })).toBeDefined();
        expect(screen.getByText("Gudang Tujuan")).toBeDefined();
        expect(screen.getByText("Dalam Perjalanan")).toBeDefined();
        fireEvent.click(screen.getByRole("tab", { name: /Masuk/ }));
        expect(await screen.findByText("Belum ada transfer masuk ke gudang ini.")).toBeDefined();
    });
});
