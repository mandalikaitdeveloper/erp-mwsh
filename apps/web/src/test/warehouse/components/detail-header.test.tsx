/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import { WarehouseDetailHeader } from "@/features/warehouse/components/detail-header";

vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
    };
});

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

// The main mark dialog reads these hooks; the header test stops at opening it.
vi.mock("@/features/warehouse/use.warehouse", () => ({
    useActionSetWarehouseMain: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useWarehouseSupplyOptions: () => ({ data: { items: [] }, isLoading: false, isError: false }),
}));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const ADMIN_KEYS =["warehouse:read", "warehouse:update", "warehouse:delete", "warehouse:restore", "warehouse:opname:tolerance"];

const BASE_WAREHOUSE: ResponseWarehouseDTO = {
    slug: "gudang-pusat",
    name: "Gudang Pusat",
    type: ["FINISH_GOODS"],
    stock_role: "STANDARD",
    opname_tolerance_pct: 2,
    address: "Jl. Industri No. 1",
    latitude: -6.2088,
    longitude: 106.8456,
    updated_by: "admin@erp.local",
    created_at: new Date("2026-01-01"),
    updated_at: new Date("2026-01-02"),
    deleted_at: null,
    main_kind: null,
    outlets: [],
};

function renderHeader(warehouse: ResponseWarehouseDTO) {
    return render(
        <WarehouseDetailHeader
            warehouse={warehouse}
            isRemoving={false}
            isRestoring={false}
            onRemove={vi.fn()}
            onRestore={vi.fn()}
        />,
    );
}

afterEach(() => {
    cleanup();
    perms.held = null;
});

describe("WarehouseDetailHeader", () => {
    it("AC4: the header of an active Warehouse shows Hapus and no Ubah", () => {
        perms.held = new Set(ADMIN_KEYS);
        renderHeader(BASE_WAREHOUSE);
        expect(screen.getByRole("button", { name: /hapus/i })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Ubah" })).toBeNull();
    });

    it("AC4: Toleransi SO in the header is text with no link, even for a holder of the tolerance key", () => {
        perms.held = new Set(ADMIN_KEYS);
        renderHeader(BASE_WAREHOUSE);
        expect(screen.getByText("Toleransi SO")).toBeDefined();
        expect(screen.queryByRole("link", { name: /toleransi/i })).toBeNull();
        expect(screen.queryByRole("button", { name: /ubah toleransi/i })).toBeNull();
    });

    it("AC4: Toleransi SO is text with no link for a Warehouse of role STANDARD and no tolerance key", () => {
        perms.held = new Set(["warehouse:read"]);
        renderHeader(BASE_WAREHOUSE);
        expect(screen.getByText("Toleransi SO")).toBeDefined();
        expect(screen.queryByRole("button", { name: /ubah toleransi/i })).toBeNull();
    });
});

describe("WarehouseDetailHeader: Jadikan Gudang Utama (AC16, AC19)", () => {
    const action = () => screen.queryByRole("button", { name: "Jadikan Gudang Utama" });

    it("AC16: shows for a live STANDARD Warehouse without a mark, and opens the dialog", () => {
        perms.held = new Set(ADMIN_KEYS);
        renderHeader(BASE_WAREHOUSE);
        fireEvent.click(action() as HTMLElement);
        expect(screen.getByRole("heading", { name: "Jadikan Gudang Utama" })).toBeDefined();
    });

    it("AC19: hidden without warehouse:update", () => {
        perms.held = new Set(["warehouse:read", "warehouse:delete"]);
        renderHeader(BASE_WAREHOUSE);
        expect(action()).toBeNull();
    });

    it("AC19: hidden without warehouse:read", () => {
        perms.held = new Set(["warehouse:update", "warehouse:delete"]);
        renderHeader(BASE_WAREHOUSE);
        expect(action()).toBeNull();
    });

    it("AC16: hidden for a Warehouse that already holds a mark", () => {
        perms.held = new Set(ADMIN_KEYS);
        renderHeader({ ...BASE_WAREHOUSE, main_kind: "FINISH_GOODS" });
        expect(action()).toBeNull();
    });

    it("AC17: hidden for a Warehouse in the trash", () => {
        perms.held = new Set(ADMIN_KEYS);
        renderHeader({ ...BASE_WAREHOUSE, deleted_at: new Date("2026-02-01") });
        expect(action()).toBeNull();
    });

    it("AC17: hidden for a Warehouse that is not STANDARD", () => {
        perms.held = new Set(ADMIN_KEYS);
        renderHeader({ ...BASE_WAREHOUSE, stock_role: "QC_INCOMING" });
        expect(action()).toBeNull();
    });
});

describe("WarehouseDetailHeader main badge (supply AC16)", () => {
    it("AC16: shows the badge Gudang Utama RM for the RM holder", () => {
        renderHeader({ ...BASE_WAREHOUSE, type: ["RAW_MATERIAL"], main_kind: "RAW_MATERIAL" });
        expect(screen.getByText("Gudang Utama RM")).toBeDefined();
        expect(screen.queryByText("Gudang Utama FG")).toBeNull();
    });

    it("AC16: shows the badge Gudang Utama FG for the FG holder", () => {
        renderHeader({ ...BASE_WAREHOUSE, main_kind: "FINISH_GOODS" });
        expect(screen.getByText("Gudang Utama FG")).toBeDefined();
    });

    it("AC16: shows no badge without a mark", () => {
        renderHeader(BASE_WAREHOUSE);
        expect(screen.queryByText(/^Gudang Utama (RM|FG)$/)).toBeNull();
    });
});

it("shows the active opname and its link", () => { renderHeader({ ...BASE_WAREHOUSE, active_opname: { slug: "so-1", document_number: "SO-001", status: "COUNTING", stock_domain: "ITEM" } }); expect(screen.getByRole("alert").textContent).toContain("Gudang ini sedang stock opname SO-001. Posting stok ditolak sampai opname diposting atau dibatalkan."); expect(screen.getByRole("link", { name: "Lihat opname" }).getAttribute("href")).toBe("/warehouse/stock-opname/$slug"); });
