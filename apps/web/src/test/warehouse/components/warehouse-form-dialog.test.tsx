/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { WarehouseFormDialog } from "@/features/warehouse/components/warehouse-form-dialog";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";

// Radix Checkbox inside a <form> measures itself with ResizeObserver, which jsdom lacks.
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

vi.mock("@/features/warehouse/use.warehouse", () => ({
    useWarehouseForm: () => ({
        create: { mutateAsync: vi.fn(), isPending: false },
        update: { mutateAsync: vi.fn(), isPending: false },
    }),
}));

const BASE_WAREHOUSE: ResponseWarehouseDTO = {
    slug: "gudang-pusat",
    name: "Gudang Pusat",
    type: ["FINISH_GOODS"],
    stock_role: "STANDARD",
    opname_tolerance_pct: 0,
    address: "Jl. Industri No. 1",
    latitude: -6.2088,
    longitude: 106.8456,
    updated_by: null,
    created_at: new Date("2026-01-01"),
    updated_at: new Date("2026-01-02"),
    deleted_at: null,
    outlets: [],
};

// A Warehouse without an address and without coordinates (AC7).
const NO_ADDRESS_WAREHOUSE: ResponseWarehouseDTO = { ...BASE_WAREHOUSE, address: null, latitude: null, longitude: null };

function renderEdit(warehouse: ResponseWarehouseDTO) {
    return render(<WarehouseFormDialog open={true} onOpenChange={vi.fn()} warehouse={warehouse} />);
}

afterEach(() => {
    cleanup();
});

describe("WarehouseFormDialog (F6)", () => {
    it("DS-O01: Tipe Gudang and Peran Stok carry the same required mark as Nama Gudang (Q3)", () => {
        renderEdit(BASE_WAREHOUSE);
        const requiredMark = (labelId: string) => document.getElementById(labelId)?.querySelector("span.text-destructive")?.textContent;
        expect(document.querySelector('label[for="name"]')?.querySelector("span.text-destructive")?.textContent).toBe("*");
        expect(requiredMark("warehouse-type-label")).toBe("*");
        expect(requiredMark("warehouse-stock-role-label")).toBe("*");
    });

    it("opens the edit dialog with the title Ubah Data Gudang", () => {
        renderEdit(BASE_WAREHOUSE);
        expect(screen.getByRole("heading", { name: "Ubah Data Gudang" })).toBeDefined();
    });

    it("AC7: the address field shows no sample address for a Warehouse without one", () => {
        renderEdit(NO_ADDRESS_WAREHOUSE);
        const address = screen.getByLabelText("Alamat") as HTMLTextAreaElement;
        expect(address.value).toBe("");
        expect(address.getAttribute("placeholder")).toBeNull();
    });

    it("AC7: the latitude and longitude fields show no number for a Warehouse without coordinates", () => {
        renderEdit(NO_ADDRESS_WAREHOUSE);
        for (const label of ["Latitude", "Longitude"]) {
            const field = screen.getByLabelText(label) as HTMLInputElement;
            expect(field.value).toBe("");
            expect(field.getAttribute("placeholder")).toBeNull();
        }
        expect(screen.getByText("Opsional, derajat desimal")).toBeDefined();
    });

    it("AC7: Tipe Gudang is a set of checkboxes that accepts several values", () => {
        renderEdit(BASE_WAREHOUSE);
        const finished = screen.getByRole("checkbox", { name: "Finished Goods" });
        const raw = screen.getByRole("checkbox", { name: "Raw Material" });
        expect(screen.getAllByRole("checkbox")).toHaveLength(2);
        expect(finished.getAttribute("aria-checked")).toBe("true");
        expect(raw.getAttribute("aria-checked")).toBe("false");

        fireEvent.click(raw);
        expect(finished.getAttribute("aria-checked")).toBe("true");
        expect(raw.getAttribute("aria-checked")).toBe("true");
    });

    it("AC7: Peran Stok is a single choice of radios with one line on its effect", () => {
        renderEdit(BASE_WAREHOUSE);
        const standard = screen.getByRole("radio", { name: "Standard" });
        const qc = screen.getByRole("radio", { name: "QC Incoming" });
        expect(screen.getAllByRole("radio")).toHaveLength(2);
        expect(standard.getAttribute("aria-checked")).toBe("true");
        expect(qc.getAttribute("aria-checked")).toBe("false");
        expect(screen.getByText(/Standard: stok untuk transfer, opname, dan pasokan\. QC Incoming: stok barang masuk yang menunggu QC\./)).toBeDefined();

        fireEvent.click(qc);
        expect(qc.getAttribute("aria-checked")).toBe("true");
        expect(standard.getAttribute("aria-checked")).toBe("false");
    });

    it("uses the name placeholder Nama gudang, not a sample name", () => {
        renderEdit(NO_ADDRESS_WAREHOUSE);
        expect(screen.getByLabelText(/^Nama Gudang/).getAttribute("placeholder")).toBe("Nama gudang");
    });

    it("renders the form with noValidate so Zod handles the inputs", () => {
        renderEdit(BASE_WAREHOUSE);
        const form = screen.getByRole("button", { name: /simpan/i }).closest("form");
        expect(form?.noValidate).toBe(true);
    });
});
