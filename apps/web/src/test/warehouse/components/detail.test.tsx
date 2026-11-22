/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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

const MASTER_KEYS = ["warehouse:create", "warehouse:update", "warehouse:delete", "warehouse:restore"];

const sectionProps = vi.hoisted(() => ({ last: null as null | { slug: string; warehouseTypes: string[] } }));
const pageTitle = vi.hoisted(() => ({ last: null as string | null }));
vi.mock("@/components/providers/page-title", () => ({
    usePageTitle: (title: string) => {
        pageTitle.last = title;
    },
}));

vi.mock("@/features/warehouse/stock/components/stock-section", () => ({
    WarehouseStockSection: (props: { slug: string; warehouseTypes: string[] }) => {
        sectionProps.last = props;
        return <div data-testid="stock-section">Stok</div>;
    },
}));

import * as warehouseService from "@/features/warehouse/warehouse.service";
import { WarehouseDetail } from "@/features/warehouse/components/detail";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import type { QueryWarehouseStockDTO } from "@erp/shared/warehouse/stock/stock.schema";

const BASE_WAREHOUSE: ResponseWarehouseDTO = {
    slug: "gudang-pusat",
    name: "Gudang Pusat",
    type: ["FINISH_GOODS"],
    stock_role: "STANDARD",
    opname_tolerance_pct: 0,
    address: "Jl. Industri No. 1",
    latitude: -6.2088,
    longitude: 106.8456,
    updated_by: "admin@erp.local",
    created_at: new Date("2026-01-01"),
    updated_at: new Date("2026-01-02"),
    deleted_at: null,
    outlets: [],
};

const STOCK_QUERY: QueryWarehouseStockDTO = { include_zero: false, page: 1, take: 25, sortBy: "code", sortOrder: "asc" };

function renderDetail(warehouse: ResponseWarehouseDTO) {
    vi.mocked(warehouseService.detail).mockResolvedValue(warehouse);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const Wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    return render(
        <Wrapper>
            <WarehouseDetail slug={warehouse.slug} query={STOCK_QUERY} navigate={vi.fn()} />
        </Wrapper>,
    );
}

beforeEach(() => {
    vi.mocked(warehouseService.detail).mockReset();
    perms.held = null;
    sectionProps.last = null;
});

afterEach(() => {
    cleanup();
});

describe("WarehouseDetail", () => {
    it("sets the breadcrumb title to the Warehouse name (QA Q9)", async () => {
        renderDetail(BASE_WAREHOUSE);
        expect(await screen.findByText("Gudang Pusat")).toBeDefined();
        expect(pageTitle.last).toBe("Detail Gudang — Gudang Pusat");
    });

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

    it("shows the Stok section with the Warehouse types when the user holds warehouse:stock:read (AC10)", async () => {
        renderDetail({ ...BASE_WAREHOUSE, type: ["FINISH_GOODS", "RAW_MATERIAL"] });
        expect(await screen.findByTestId("stock-section")).toBeDefined();
        expect(sectionProps.last).toMatchObject({ slug: "gudang-pusat", warehouseTypes: ["FINISH_GOODS", "RAW_MATERIAL"] });
    });

    it("hides the Stok section without warehouse:stock:read (AC11)", async () => {
        perms.held = new Set(["warehouse:read"]);
        renderDetail(BASE_WAREHOUSE);
        expect(await screen.findByText("Gudang Pusat")).toBeDefined();
        expect(screen.queryByTestId("stock-section")).toBeNull();
    });

    it("hides the Stok section for a trashed Warehouse", async () => {
        renderDetail({ ...BASE_WAREHOUSE, deleted_at: new Date("2026-01-03") });
        expect(await screen.findByRole("button", { name: /pulihkan/i })).toBeDefined();
        expect(screen.queryByTestId("stock-section")).toBeNull();
    });

    it("shows Restore instead of Edit/Hapus when trashed", async () => {
        renderDetail({ ...BASE_WAREHOUSE, deleted_at: new Date("2026-01-03") });
        expect(await screen.findByRole("button", { name: /pulihkan/i })).toBeDefined();
        expect(screen.queryByRole("button", { name: /^edit$/i })).toBeNull();
    });

    it("hides Edit and Hapus with only Warehouse keys and every master key (AC7, AC9)", async () => {
        perms.held = new Set(["warehouse:read:gudang-pusat", "warehouse:stock:read", ...MASTER_KEYS]);
        renderDetail(BASE_WAREHOUSE);
        expect(await screen.findByText("Gudang Pusat")).toBeDefined();
        expect(screen.queryByRole("button", { name: /^edit$/i })).toBeNull();
        expect(screen.queryByRole("button", { name: /hapus/i })).toBeNull();
    });

    it("hides Pulihkan of a trashed Warehouse with only Warehouse keys and every master key (AC8)", async () => {
        perms.held = new Set(["warehouse:read:gudang-pusat", ...MASTER_KEYS]);
        renderDetail({ ...BASE_WAREHOUSE, deleted_at: new Date("2026-01-03") });
        expect(await screen.findByText("Gudang Pusat")).toBeDefined();
        expect(screen.queryByRole("button", { name: /pulihkan/i })).toBeNull();
    });

    it("shows Edit and Hapus with warehouse:read and the keys (AC6)", async () => {
        perms.held = new Set(["warehouse:read", ...MASTER_KEYS]);
        renderDetail(BASE_WAREHOUSE);
        expect(await screen.findByRole("button", { name: /^edit$/i })).toBeDefined();
        expect(screen.getByRole("button", { name: /hapus/i })).toBeDefined();
    });

    it("shows Pulihkan of a trashed Warehouse with warehouse:read and the key (AC8)", async () => {
        perms.held = new Set(["warehouse:read", "warehouse:restore"]);
        renderDetail({ ...BASE_WAREHOUSE, deleted_at: new Date("2026-01-03") });
        expect(await screen.findByRole("button", { name: /pulihkan/i })).toBeDefined();
    });

    it("hides Edit without warehouse:read even with warehouse:update", async () => {
        perms.held = new Set(["warehouse:update", "warehouse:delete"]);
        renderDetail(BASE_WAREHOUSE);
        expect(await screen.findByText("Gudang Pusat")).toBeDefined();
        expect(screen.queryByRole("button", { name: /^edit$/i })).toBeNull();
    });

    it("shows Toleransi SO line for STANDARD Warehouse with default 0 % and hides it for QC_INCOMING (AC34)", async () => {
        renderDetail({ ...BASE_WAREHOUSE, opname_tolerance_pct: 0 });
        expect(await screen.findByText(/Toleransi SO:\s*0\s*%/i)).toBeDefined();

        cleanup();
        renderDetail({ ...BASE_WAREHOUSE, stock_role: "QC_INCOMING", type: ["RAW_MATERIAL"], opname_tolerance_pct: 0 });
        expect(await screen.findByText("Gudang Pusat")).toBeDefined();
        expect(screen.queryByText(/Toleransi SO:/i)).toBeNull();
    });

    it("hides Ubah toleransi without warehouse:opname:tolerance even with warehouse:opname:approve (AC33)", async () => {
        perms.held = new Set(["warehouse:read", "warehouse:opname:read", "warehouse:opname:approve"]);
        renderDetail({ ...BASE_WAREHOUSE, opname_tolerance_pct: 2 });
        expect(await screen.findByText(/Toleransi SO:\s*2\s*%/i)).toBeDefined();
        expect(screen.queryByRole("button", { name: /ubah toleransi/i })).toBeNull();
    });

    it("shows Ubah toleransi with warehouse:opname:tolerance and opens dialog with plan-copy hint (AC5)", async () => {
        perms.held = new Set(["warehouse:read", "warehouse:opname:tolerance"]);
        renderDetail({ ...BASE_WAREHOUSE, opname_tolerance_pct: 2.5 });
        const btn = await screen.findByRole("button", { name: /ubah toleransi/i });
        fireEvent.click(btn);
        expect(await screen.findByText("Plan yang sudah dibuat tetap memakai toleransi lamanya.")).toBeDefined();
    });
});
