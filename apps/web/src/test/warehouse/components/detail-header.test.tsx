/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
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

const ADMIN_KEYS = ["warehouse:read", "warehouse:update", "warehouse:delete", "warehouse:restore", "warehouse:opname:tolerance"];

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

it("shows the active opname and its link", () => { renderHeader({ ...BASE_WAREHOUSE, active_opname: { slug: "so-1", document_number: "SO-001", status: "COUNTING", stock_domain: "ITEM" } }); expect(screen.getByRole("alert").textContent).toContain("Gudang ini sedang stock opname SO-001. Posting stok ditolak sampai opname diposting atau dibatalkan."); expect(screen.getByRole("link", { name: "Lihat opname" }).getAttribute("href")).toBe("/warehouse/stock-opname/$slug"); });
