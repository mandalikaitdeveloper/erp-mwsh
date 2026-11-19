// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { PoWizardSummary } from "@/features/purchase/po/components/form/po-wizard-summary";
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
