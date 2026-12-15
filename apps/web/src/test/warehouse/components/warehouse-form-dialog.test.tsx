/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { getDefaultStore } from "jotai";
import { errorAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";
import { WarehouseFormDialog } from "@/features/warehouse/components/warehouse-form-dialog";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";

// Radix Checkbox inside a <form> measures itself with ResizeObserver, which jsdom lacks.
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const mutations = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn() }));
vi.mock("@/features/warehouse/use.warehouse", () => ({
    useWarehouseForm: () => ({
        create: { mutateAsync: mutations.create, isPending: false },
        update: { mutateAsync: mutations.update, isPending: false },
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
    main_kind: null,
    outlets: [],
};

// A Warehouse without an address and without coordinates (AC7).
const NO_ADDRESS_WAREHOUSE: ResponseWarehouseDTO = { ...BASE_WAREHOUSE, address: null, latitude: null, longitude: null };

function renderEdit(warehouse: ResponseWarehouseDTO) {
    return render(<WarehouseFormDialog open={true} onOpenChange={vi.fn()} warehouse={warehouse} />);
}

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("WarehouseFormDialog: a main Warehouse keeps its type and role (supply BR13, AC23)", () => {
    it("AC23: 409 WAREHOUSE_MAIN_LOCKED on a role edit shows the toast Pindahkan gudang utama dulu and keeps the dialog open", async () => {
        const store = getDefaultStore();
        store.set(errorAtom, { message: "", details: [] });
        mutations.update.mockRejectedValue(new ApiClientError(409, "Konflik", { code: "WAREHOUSE_MAIN_LOCKED", message: "Konflik" }));
        const onOpenChange = vi.fn();
        render(<WarehouseFormDialog open={true} onOpenChange={onOpenChange} warehouse={{ ...BASE_WAREHOUSE, main_kind: "FINISH_GOODS" }} />);
        fireEvent.click(screen.getByRole("radio", { name: "QC Incoming" }));
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(store.get(errorAtom).message).toBe("Pindahkan gudang utama dulu"));
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    it("AC23: 409 WAREHOUSE_MAIN_LOCKED on a type edit shows the same toast", async () => {
        const store = getDefaultStore();
        store.set(errorAtom, { message: "", details: [] });
        mutations.update.mockRejectedValue(new ApiClientError(409, "Konflik", { code: "WAREHOUSE_MAIN_LOCKED", message: "Konflik" }));
        render(<WarehouseFormDialog open={true} onOpenChange={vi.fn()} warehouse={{ ...BASE_WAREHOUSE, main_kind: "FINISH_GOODS" }} />);
        fireEvent.click(screen.getByRole("checkbox", { name: "Raw Material" }));
        fireEvent.click(screen.getByRole("checkbox", { name: "Finished Goods" }));
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(store.get(errorAtom).message).toBe("Pindahkan gudang utama dulu"));
    });
});

const QC_EXISTS_MESSAGE = "Gudang QC sudah ada";
const qcExistsError = () => new ApiClientError(409, QC_EXISTS_MESSAGE, { code: "WAREHOUSE_QC_INCOMING_EXISTS", message: QC_EXISTS_MESSAGE });

describe("WarehouseFormDialog: one QC Warehouse (po-qc-items BR35, AC47)", () => {
    it("AC47: 409 WAREHOUSE_QC_INCOMING_EXISTS on a create shows Gudang QC sudah ada under Peran Stok and keeps the dialog open", async () => {
        mutations.create.mockRejectedValue(qcExistsError());
        const onOpenChange = vi.fn();
        render(<WarehouseFormDialog open={true} onOpenChange={onOpenChange} />);
        fireEvent.change(screen.getByLabelText(/^Nama Gudang/), { target: { value: "Gudang QC Dua" } });
        fireEvent.click(screen.getByRole("checkbox", { name: "Raw Material" }));
        fireEvent.click(screen.getByRole("radio", { name: "QC Incoming" }));
        fireEvent.click(screen.getByRole("button", { name: "Tambah" }));

        const message = await screen.findByText(QC_EXISTS_MESSAGE);
        const roleGroup = document.getElementById("warehouse-stock-role-label")?.parentElement;
        expect(roleGroup?.contains(message)).toBe(true);
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    it("AC47: 409 WAREHOUSE_QC_INCOMING_EXISTS on an edit shows Gudang QC sudah ada under Peran Stok and keeps the dialog open", async () => {
        mutations.update.mockRejectedValue(qcExistsError());
        const onOpenChange = vi.fn();
        render(<WarehouseFormDialog open={true} onOpenChange={onOpenChange} warehouse={BASE_WAREHOUSE} />);
        fireEvent.click(screen.getByRole("radio", { name: "QC Incoming" }));
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        const message = await screen.findByText(QC_EXISTS_MESSAGE);
        const roleGroup = document.getElementById("warehouse-stock-role-label")?.parentElement;
        expect(roleGroup?.contains(message)).toBe(true);
        expect(onOpenChange).not.toHaveBeenCalled();
    });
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
