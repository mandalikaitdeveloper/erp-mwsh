// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { PoWizardSummary } from "@/features/purchase/po/components/form/po-wizard-summary";
import { PoWizardSummaryStep } from "@/features/purchase/po/components/form/po-wizard-summary-step";
import { PoUnsavedReview } from "@/features/purchase/po/components/form/po-unsaved-review";
import type { PurchaseOrderFormValues } from "@/features/purchase/po/components/form/po.form.schema";

afterEach(cleanup);

const values = {
    supplier_slug: "sup-a", po_date: "2026-11-19", expected_delivery_date: "2026-11-30", currency: "IDR", notes: "Kirim pagi",
    items: [{ item_id: "kertas", unit_id: 11, ordered_qty: "10", manual_qty: "0", unit_price: "1000", sync_master_price: false, allocations: [{ work_order_id: 7, allocated_qty: "10" }] }],
    charges: [{ label: "Ongkir", charge_type: "FIXED", percent_value: "", fixed_amount: "500", category_slug: "ongkir" }],
    payment_terms: [{ percent_of_total: "100", due_date: "2026-12-15" }],
} as PurchaseOrderFormValues;

const baseProps = {
    supplierLabel: "SUP-A - Supplier A", values,
    itemLabels: { kertas: "KRT-A4 - Kertas A4" }, totals: { total: "Rp10.500", supplierPayable: "Rp10.500", totalIdr: null },
    issues: [], serverMissing: [], onEditStep: vi.fn(),
};

describe("PoWizardSummary (read-only)", () => {
    test("shows the current form values, with no input to edit", () => {
        render(<PoWizardSummary {...baseProps} />);
        expect(screen.getByText("SUP-A - Supplier A")).toBeDefined();
        expect(screen.queryByText("Gudang Tujuan")).toBeNull();
        expect(screen.getByText("KRT-A4 - Kertas A4")).toBeDefined();
        expect(screen.getByText("Kirim pagi")).toBeDefined();
        expect(screen.getByText("Terhutang ke supplier: Rp10.500")).toBeDefined();
        expect(screen.queryByRole("textbox")).toBeNull();
    });

    test("each section links back to the step that owns its values", () => {
        render(<PoWizardSummary {...baseProps} />);
        fireEvent.click(screen.getByRole("button", { name: "Ubah Supplier dan Tujuan" }));
        fireEvent.click(screen.getByRole("button", { name: "Ubah Item" }));
        // Charges and terms show as saved and have no edit button: the financials sheet edits them (BR3).
        expect(screen.queryByRole("button", { name: "Ubah Biaya dan Termin" })).toBeNull();
        expect(screen.getByRole("region", { name: "Ringkasan Biaya dan Termin" })).toBeDefined();
        expect(baseProps.onEditStep.mock.calls.map(([step]) => step)).toEqual(["supplier", "material"]);
    });

    test("BR6: a line names its unit beside the quantity and the price", () => {
        render(<PoWizardSummary {...baseProps} values={{ ...values, items: [{ ...values.items[0]!, unit_id: 12, unit_name: "ROLL", ordered_qty: "3", unit_price: "100000" }] } as PurchaseOrderFormValues} />);
        expect(screen.getByText(/Qty 3 ROLL · Harga \/ ROLL Rp100\.000/)).toBeDefined();
    });

    test("formats dates, quantities and money with the shared formatters", () => {
        render(<PoWizardSummary {...baseProps} values={{ ...values, items: [{ ...values.items[0]!, ordered_qty: "1250.5", unit_price: "1000" }] } as PurchaseOrderFormValues} />);
        expect(screen.getByText(/Qty 1\.250,5/)).toBeDefined();
        expect(screen.getByText(/Harga Rp1\.000/)).toBeDefined();
        expect(screen.getByText("19 Nov 2026")).toBeDefined();
        expect(screen.getByText(/Ongkir: Rp500/)).toBeDefined();
    });

    // po-discount BR2, ui.md: every screen shows a discount row as a deduction, the step-4 summary too.
    test("shows a discount row with a minus sign", () => {
        const withDiscount = { ...values, charges: [{ label: "Diskon", charge_type: "FIXED", percent_value: "", fixed_amount: "100000", category_slug: "diskon", treatment: "DISCOUNT" }] } as PurchaseOrderFormValues;
        render(<PoWizardSummary {...baseProps} values={withDiscount} />);
        expect(screen.getByText(/Diskon: − Rp100\.000/)).toBeDefined();
    });

    test("shows a percent discount with a minus sign and a percent charge without one", () => {
        const charges = [
            { label: "Diskon", charge_type: "PERCENT", percent_value: "10", fixed_amount: "", category_slug: "diskon", treatment: "DISCOUNT" },
            { label: "PPN", charge_type: "PERCENT", percent_value: "11", fixed_amount: "", category_slug: "ppn", treatment: "INPUT_VAT" },
        ];
        render(<PoWizardSummary {...baseProps} values={{ ...values, charges } as PurchaseOrderFormValues} />);
        expect(screen.getByText(/Diskon: − 10%/)).toBeDefined();
        expect(screen.getByText(/PPN: 11%/)).toBeDefined();
    });

    test("labels the server gaps as the last save, apart from the current form issues", () => {
        render(<PoWizardSummary {...baseProps} issues={[{ path: "items.0.unit_price", message: "Harga Satuan wajib diisi" }]} serverMissing={["expected_delivery_date"]} />);
        expect(screen.getByText("Menurut penyimpanan terakhir")).toBeDefined();
        const server = within(screen.getByRole("list", { name: "Menurut penyimpanan terakhir" }));
        expect(server.getByRole("button", { name: "Tanggal kirim wajib diisi" })).toBeDefined();
        expect(within(screen.getByRole("list", { name: "Yang perlu diperbaiki" })).queryByText("Tanggal kirim wajib diisi")).toBeNull();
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
        render(<PoWizardSummary {...baseProps} serverMissing={["expected_delivery_date"]} />);
        fireEvent.click(screen.getByRole("button", { name: "Tanggal kirim wajib diisi" }));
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
    const initial = { completeness_missing: ["expected_delivery_date", "payment_terms"] } as never;
    const props = { initial, supplierLabel: "SUP-A", itemLabels: {}, totals: baseProps.totals, onEditStep: vi.fn() };

    test("keeps a saved gap the form does not answer and drops one it now answers", () => {
        const { rerender } = render(<PoWizardSummaryStep {...props} values={{ ...values, expected_delivery_date: "" } as PurchaseOrderFormValues} />);
        expect(screen.getByRole("button", { name: "Tanggal kirim wajib diisi" })).toBeDefined();
        rerender(<PoWizardSummaryStep {...props} values={{ ...values, expected_delivery_date: "2026-11-30" } as PurchaseOrderFormValues} />);
        expect(screen.queryByRole("button", { name: "Tanggal kirim wajib diisi" })).toBeNull();
        // payment terms are answered by the form (one term), so that gap is gone too
        expect(screen.queryByRole("button", { name: "Termin pembayaran wajib diisi" })).toBeNull();
    });
});

describe("PoWizardSummary problems without a step", () => {
    test("a gap in terms shows as text, not as a button to a step that does not exist", () => {
        render(<PoWizardSummary {...baseProps} serverMissing={["payment_terms"]} />);
        const list = screen.getByRole("list", { name: "Menurut penyimpanan terakhir" });
        expect(list.textContent).toContain("Termin pembayaran wajib diisi");
        expect(within(list).queryByRole("button")).toBeNull();
    });
});
