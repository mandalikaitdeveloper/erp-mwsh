/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import { WarehouseInfoSection } from "@/features/warehouse/components/warehouse-info-section";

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

const ADMIN_KEYS = ["warehouse:read", "warehouse:update", "warehouse:opname:tolerance"];
const READER_KEYS = ["warehouse:read", "warehouse:stock:read"];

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

function renderInfo(warehouse: ResponseWarehouseDTO) {
    const onEdit = vi.fn();
    const onEditTolerance = vi.fn();
    render(<WarehouseInfoSection warehouse={warehouse} onEdit={onEdit} onEditTolerance={onEditTolerance} />);
    return { onEdit, onEditTolerance };
}

afterEach(() => {
    cleanup();
    perms.held = null;
});

describe("WarehouseInfoSection", () => {
    it("AC4: Data Gudang and Stock Opname each have one Ubah for an Admin", () => {
        perms.held = new Set(ADMIN_KEYS);
        renderInfo(BASE_WAREHOUSE);
        expect(within(screen.getByRole("region", { name: "Data Gudang" })).getAllByRole("button", { name: "Ubah" })).toHaveLength(1);
        expect(within(screen.getByRole("region", { name: "Stock Opname" })).getAllByRole("button", { name: "Ubah" })).toHaveLength(1);
        expect(screen.getAllByRole("button", { name: "Ubah" })).toHaveLength(2);
    });

    it("AC4: Riwayat Data is read only and has no Ubah", () => {
        perms.held = new Set(ADMIN_KEYS);
        renderInfo(BASE_WAREHOUSE);
        expect(within(screen.getByRole("region", { name: "Riwayat Data" })).queryByRole("button")).toBeNull();
    });

    it("AC5: a reader with no warehouse:update and no tolerance key sees no Ubah", () => {
        perms.held = new Set(READER_KEYS);
        renderInfo(BASE_WAREHOUSE);
        expect(screen.getByRole("region", { name: "Data Gudang" })).toBeDefined();
        expect(screen.queryAllByRole("button", { name: "Ubah" })).toHaveLength(0);
    });

    it("AC5: warehouse:update alone shows Ubah only in Data Gudang, not in Stock Opname", () => {
        perms.held = new Set(["warehouse:read", "warehouse:update"]);
        renderInfo(BASE_WAREHOUSE);
        expect(within(screen.getByRole("region", { name: "Data Gudang" })).getByRole("button", { name: "Ubah" })).toBeDefined();
        expect(within(screen.getByRole("region", { name: "Stock Opname" })).queryByRole("button", { name: "Ubah" })).toBeNull();
    });

    it("BR4: a trashed Warehouse shows no Ubah even to a holder of every key", () => {
        perms.held = new Set(ADMIN_KEYS);
        renderInfo({ ...BASE_WAREHOUSE, deleted_at: new Date("2026-01-03") });
        expect(screen.queryAllByRole("button", { name: "Ubah" })).toHaveLength(0);
    });

    it("BR4: the Stock Opname section is hidden for a QC_INCOMING Warehouse", () => {
        perms.held = new Set(ADMIN_KEYS);
        renderInfo({ ...BASE_WAREHOUSE, stock_role: "QC_INCOMING", type: ["RAW_MATERIAL"] });
        expect(screen.queryByRole("region", { name: "Stock Opname" })).toBeNull();
        expect(screen.getAllByRole("button", { name: "Ubah" })).toHaveLength(1);
    });

    it("wires the Data Gudang Ubah to onEdit and the Stock Opname Ubah to onEditTolerance", () => {
        perms.held = new Set(ADMIN_KEYS);
        const { onEdit, onEditTolerance } = renderInfo(BASE_WAREHOUSE);
        fireEvent.click(within(screen.getByRole("region", { name: "Data Gudang" })).getByRole("button", { name: "Ubah" }));
        expect(onEdit).toHaveBeenCalledTimes(1);
        fireEvent.click(within(screen.getByRole("region", { name: "Stock Opname" })).getByRole("button", { name: "Ubah" }));
        expect(onEditTolerance).toHaveBeenCalledTimes(1);
    });
});
