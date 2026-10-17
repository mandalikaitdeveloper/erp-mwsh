/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const navigate = vi.fn();
vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        useNavigate: () => navigate,
        Link: ({ to, children, ...props }: { to: string; children: ReactNode }) => (
            <a href={to} {...props}>{children}</a>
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
    usePermissions: () => ({ has: () => true }),
}));

import * as warehouseService from "@/features/warehouse/warehouse.service";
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
    });
});
