// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { PoWizardSummary } from "@/features/purchase/po/components/form/po-wizard-summary";
import { PoWizardSummaryStep } from "@/features/purchase/po/components/form/po-wizard-summary-step";
import { PoUnsavedReview } from "@/features/purchase/po/components/form/po-unsaved-review";
import type { PurchaseOrderFormValues } from "@/features/purchase/po/components/form/po.form.schema";

afterEach(cleanup);

const values = {
    supplier_slug: "sup-a", destination_warehouse_slug: "wh-1", po_date: "2026-11-19", expected_delivery_date: "2026-11-30", currency: "IDR", notes: "Kirim pagi",
    items: [{ rm_slug: "kertas", ordered_qty: "10", manual_qty: "0", unit_price: "1000", sync_master_price: false, allocations: [{ work_order_id: 7, allocated_qty: "10" }] }],
    charges: [{ label: "Ongkir", charge_type: "FIXED", percent_value: "", fixed_amount: "500", category_slug: "ongkir" }],
    payment_terms: [{ percent_of_total: "100", due_date: "2026-12-15" }],
} as PurchaseOrderFormValues;

const baseProps = {
    supplierLabel: "SUP-A - Supplier A", warehouseLabel: "Gudang RM", values,
    rmLabels: { kertas: "Kertas A4" }, totals: { total: "Rp10.500", supplierPayable: "Rp10.500", totalIdr: null },
    issues: [], serverMissing: [], onEditStep: vi.fn(),
};

describe("PoWizardSummary (read-only)", () => {
    test("shows the current form values, with no input to edit", () => {
        render(<PoWizardSummary {...baseProps} />);
        expect(screen.getByText("SUP-A - Supplier A")).toBeDefined();
        expect(screen.getByText("Gudang RM")).toBeDefined();
        expect(screen.getByText("Kertas A4")).toBeDefined();
        expect(screen.getByText("Kirim pagi")).toBeDefined();
        expect(screen.getByText("Terhutang ke supplier: Rp10.500")).toBeDefined();
        expect(screen.queryByRole("textbox")).toBeNull();
    });

    test("each section links back to the step that owns its values", () => {
        render(<PoWizardSummary {...baseProps} />);
        fireEvent.click(screen.getByRole("button", { name: "Ubah Supplier dan Tujuan" }));
        fireEvent.click(screen.getByRole("button", { name: "Ubah Material" }));
        fireEvent.click(screen.getByRole("button", { name: "Ubah Biaya dan Termin" }));
        expect(baseProps.onEditStep.mock.calls.map(([step]) => step)).toEqual(["supplier", "material", "charges"]);
    });

    test("formats dates, quantities and money with the shared formatters", () => {
        render(<PoWizardSummary {...baseProps} values={{ ...values, items: [{ ...values.items[0]!, ordered_qty: "1250.5", unit_price: "1000" }] } as PurchaseOrderFormValues} />);
        expect(screen.getByText(/Qty 1\.250,5/)).toBeDefined();
        expect(screen.getByText(/Harga Rp1\.000/)).toBeDefined();
        expect(screen.getByText("19 Nov 2026")).toBeDefined();
        expect(screen.getByText(/Ongkir: Rp500/)).toBeDefined();
    });

    test("labels the server gaps as the last save, apart from the current form issues", () => {
        render(<PoWizardSummary {...baseProps} issues={[{ path: "items.0.unit_price", message: "Harga Satuan wajib diisi" }]} serverMissing={["destination_warehouse"]} />);
        expect(screen.getByText("Menurut penyimpanan terakhir")).toBeDefined();
        const server = within(screen.getByRole("list", { name: "Menurut penyimpanan terakhir" }));
        expect(server.getByRole("button", { name: "Gudang tujuan wajib dipilih" })).toBeDefined();
        expect(within(screen.getByRole("list", { name: "Yang perlu diperbaiki" })).queryByText("Gudang tujuan wajib dipilih")).toBeNull();
    });

    test("shows the agreed rate and its date for a foreign currency, and no rate for IDR", () => {
        const { rerender } = render(<PoWizardSummary {...baseProps} values={{ ...values, currency: "USD", exchange_rate: "16000", exchange_rate_date: "2026-11-01" } as PurchaseOrderFormValues} />);
        expect(screen.getByText("1 USD = Rp16.000")).toBeDefined();
        expect(screen.getByText("01 Nov 2026")).toBeDefined();
        rerender(<PoWizardSummary {...baseProps} values={values} />);
        expect(screen.queryByText(/Kurs/)).toBeNull();
    });

    test("shows the treatment of each charge and the two charge flags when set", () => {
        const withTreatment = { ...values, charges: [{ ...values.charges![0]!, treatment: "INPUT_VAT" }] } as PurchaseOrderFormValues;
        const { rerender } = render(<PoWizardSummary {...baseProps} values={withTreatment} />);
        expect(screen.getByText(/Ongkir: Rp500 · PPN masukan/)).toBeDefined();
        expect(screen.queryByText("Non-PPN")).toBeNull();
        expect(screen.queryByText("Tanpa biaya tambahan")).toBeNull();
        rerender(<PoWizardSummary {...baseProps} values={{ ...values, charges: [], no_additional_charges: true, vat_exempt: true } as PurchaseOrderFormValues} />);
        expect(screen.getByText("Tanpa biaya tambahan")).toBeDefined();
        expect(screen.getByText("Non-PPN")).toBeDefined();
    });

    test("shows the WO reference of a line", () => {
        render(<PoWizardSummary {...baseProps} />);
        expect(screen.getByText(/WO #7/)).toBeDefined();
    });

    test("lists draft validation issues with a link to their step, and explains the publish check", () => {
        render(<PoWizardSummary {...baseProps} issues={[{ path: "items.0.unit_price", message: "Harga Satuan wajib diisi" }]} />);
        const issues = within(screen.getByRole("list", { name: "Yang perlu diperbaiki" }));
        fireEvent.click(issues.getByRole("button", { name: "Harga Satuan wajib diisi" }));
        expect(baseProps.onEditStep).toHaveBeenLastCalledWith("material");
        expect(screen.getByText(/Kelengkapan untuk terbit diperiksa di detail PO/)).toBeDefined();
    });

    test("lists the server completeness gaps and links each to its step (AC27)", () => {
        render(<PoWizardSummary {...baseProps} serverMissing={["destination_warehouse"]} />);
        fireEvent.click(screen.getByRole("button", { name: "Gudang tujuan wajib dipilih" }));
        expect(baseProps.onEditStep).toHaveBeenLastCalledWith("supplier");
        expect(screen.queryByRole("list", { name: "Yang perlu diperbaiki" })).toBeNull();
    });
});

describe("PoUnsavedReview", () => {
    const differences = [{ label: "Catatan", mine: "Segera", saved: "-" }];

    test("names each change and offers keep and discard", () => {
        const onKeep = vi.fn();
        const onDiscard = vi.fn();
        render(<PoUnsavedReview differences={differences} onKeepMine={onKeep} onDiscard={onDiscard} />);
        const region = screen.getByRole("region", { name: "Perubahan Anda yang belum tersimpan" });
        expect(within(region).getByText("Catatan")).toBeDefined();
        expect(within(region).getByText("Anda: Segera")).toBeDefined();
        expect(within(region).getByText("Tersimpan: -")).toBeDefined();
        fireEvent.click(within(region).getByRole("button", { name: "Pakai perubahan saya" }));
        fireEvent.click(within(region).getByRole("button", { name: "Buang perubahan saya" }));
        expect(onKeep).toHaveBeenCalledTimes(1);
        expect(onDiscard).toHaveBeenCalledTimes(1);
    });

    test("is not an alert, so it never replaces the conflict notice", () => {
        render(<PoUnsavedReview differences={differences} onKeepMine={vi.fn()} onDiscard={vi.fn()} />);
        expect(screen.queryByRole("alert")).toBeNull();
    });

    test("shows nothing when nothing differs", () => {
        const { container } = render(<PoUnsavedReview differences={[]} onKeepMine={vi.fn()} onDiscard={vi.fn()} />);
        expect(container.textContent).toBe("");
    });
});

describe("PoWizardSummaryStep", () => {
    const initial = { destination_warehouse: { slug: "wh-saved", name: "Gudang Lama" }, completeness_missing: ["destination_warehouse", "payment_terms"] } as never;
    const props = { initial, supplierLabel: "SUP-A", warehouseOptions: [], rmLabels: {}, totals: baseProps.totals, onEditStep: vi.fn() };

    test("a cleared warehouse shows no saved name and keeps its saved gap; a chosen one shows the saved name and drops the gap", () => {
        const { rerender } = render(<PoWizardSummaryStep {...props} values={{ ...values, destination_warehouse_slug: "" } as PurchaseOrderFormValues} />);
        expect(screen.queryByText("Gudang Lama")).toBeNull();
        expect(screen.getByRole("button", { name: "Gudang tujuan wajib dipilih" })).toBeDefined();
        rerender(<PoWizardSummaryStep {...props} values={{ ...values, destination_warehouse_slug: "wh-saved" } as PurchaseOrderFormValues} />);
        expect(screen.getByText("Gudang Lama")).toBeDefined();
        expect(screen.queryByRole("button", { name: "Gudang tujuan wajib dipilih" })).toBeNull();
        // payment terms are answered by the form (one term), so that gap is gone too
        expect(screen.queryByRole("button", { name: "Termin pembayaran wajib diisi" })).toBeNull();
    });
});
