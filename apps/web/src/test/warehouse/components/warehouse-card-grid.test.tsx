/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        Link: ({
            to,
            params,
            children,
            ...props
        }: {
            to: string;
            params?: Record<string, string>;
            children: ReactNode;
        }) => (
            <a href={to.replace("$slug", params?.slug ?? "")} {...props}>
                {children}
            </a>
        ),
    };
});

import { WarehouseCardGrid } from "@/features/warehouse/components/warehouse-card-grid";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";

const WAREHOUSE: ResponseWarehouseDTO = {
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
};

const baseProps = {
    page: 1,
    pageSize: 25,
    total: 1,
    onPageChange: vi.fn(),
    onPageSizeChange: vi.fn(),
};

afterEach(() => {
    cleanup();
});

describe("WarehouseCardGrid", () => {
    it("renders a card per warehouse", () => {
        render(<WarehouseCardGrid {...baseProps} data={[WAREHOUSE]} canWrite canDelete />);
        expect(screen.getByText("Gudang Pusat")).toBeDefined();
        expect(screen.getByRole("button", { name: /edit/i })).toBeDefined();
        expect(screen.getByRole("button", { name: /hapus/i })).toBeDefined();
    });

    it("renders empty state when data is empty", () => {
        render(<WarehouseCardGrid {...baseProps} total={0} data={[]} />);
        expect(screen.getByText(/tidak ada data ditemukan/i)).toBeDefined();
    });

    it("shows Restore instead of Edit/Hapus in trash mode", () => {
        render(<WarehouseCardGrid {...baseProps} data={[WAREHOUSE]} isTrashMode canRestore />);
        expect(screen.getByRole("button", { name: /pulihkan/i })).toBeDefined();
        expect(screen.queryByRole("button", { name: /^edit$/i })).toBeNull();
    });

    it("hides Edit/Hapus buttons when permissions are false", () => {
        render(<WarehouseCardGrid {...baseProps} data={[WAREHOUSE]} canWrite={false} canDelete={false} />);
        expect(screen.queryByRole("button", { name: /edit/i })).toBeNull();
        expect(screen.queryByRole("button", { name: /hapus/i })).toBeNull();
    });
});
