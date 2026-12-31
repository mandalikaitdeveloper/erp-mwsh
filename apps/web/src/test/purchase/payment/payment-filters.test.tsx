// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { PaymentFilters } from "@/features/purchase/payment/components/payment-filters";
import type { PaymentSearch } from "@/features/purchase/payment/payment-search";

vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));
vi.mock("@/features/purchase/payment/use.payment", () => ({
    usePaymentSuppliers: () => ({ data: { items: [{ slug: "sup-a", name: "PT Aroma", code: "SUP-A" }] } }),
}));
vi.mock("@/features/purchase/payment/components/payment-terms-tab", () => ({
    formatPaymentDay: (day: string) => day.split("-").reverse().join("/"),
}));

afterEach(cleanup);
const button = (name: string) => screen.getByRole("button", { name });
const openFilters = () => fireEvent.click(screen.getByRole("button", { name: /^Filter/ }));

describe("Purchase Payment filter bar", () => {
    test("applies a single draft patch and leaves search and the PO set alone", () => {
        const onChange = vi.fn();
        const search: PaymentSearch = { tab: "terms", category: "IMPORT", currency: "USD", search: "PO", set: "all" };
        render(<PaymentFilters search={search} onChange={onChange} onReset={vi.fn()} />);
        expect(screen.queryByRole("combobox", { name: "Kategori" })).toBeNull();
        expect(button("Filter (2)").getAttribute("aria-expanded")).toBe("false");
        openFilters();
        fireEvent.click(button("Reset Semua"));
        expect(onChange).not.toHaveBeenCalled();
        fireEvent.click(button("Batal"));
        expect(onChange).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(button("Filter (2)"));
        openFilters();
        expect(screen.getByRole("combobox", { name: "Mata Uang" }).textContent).toBe("USD");
        fireEvent.click(button("Reset Semua"));
        fireEvent.click(button("Terapkan"));
        expect(onChange).toHaveBeenCalledTimes(1);
        const patch = onChange.mock.calls[0]![0];
        expect(patch).toHaveProperty("category", undefined);
        expect(patch).toHaveProperty("currency", undefined);
        expect(patch).not.toHaveProperty("search");
        expect(patch).not.toHaveProperty("set");
    });

    test("chips remove only their value and show the supplier name and due range", () => {
        const onChange = vi.fn();
        const onReset = vi.fn();
        render(<PaymentFilters search={{ tab: "terms", supplier_slug: "sup-a", due_from: "2027-01-01", due_to: "2027-01-07", status: "OVERDUE" }} onChange={onChange} onReset={onReset} />);
        expect(button("Filter (3)")).toBeTruthy();
        fireEvent.click(button("Hapus supplier PT Aroma"));
        fireEvent.click(button("Hapus rentang jatuh tempo"));
        fireEvent.click(button("Hapus status Lewat Jatuh Tempo"));
        expect(onChange.mock.calls).toStrictEqual([[{ supplier_slug: undefined }], [{ due_from: undefined, due_to: undefined }], [{ status: undefined }]]);
        fireEvent.click(button("Reset"));
        expect(onReset).toHaveBeenCalledTimes(1);
    });

    test("keeps a draft across quick search changes and closes it on tab changes", () => {
        const onChange = vi.fn();
        const bar = (search: PaymentSearch) => <PaymentFilters search={search} onChange={onChange} onReset={vi.fn()} />;
        const view = render(bar({ tab: "terms", currency: "USD" }));
        openFilters();
        fireEvent.click(button("Reset Semua"));
        view.rerender(bar({ tab: "terms", currency: "USD", search: "A" }));
        expect(screen.getByRole("combobox", { name: "Mata Uang" }).textContent).toBe("Semua mata uang");
        view.rerender(bar({ tab: "invoices", currency: "USD" }));
        expect(button("Filter (1)").getAttribute("aria-expanded")).toBe("false");
        openFilters();
        const panel = screen.getByRole("region", { name: "Filter pembayaran" });
        expect(within(panel).getByRole("combobox", { name: "Invoice" })).toBeTruthy();
        expect(within(panel).queryByRole("combobox", { name: "Status" })).toBeNull();
        fireEvent.keyDown(panel, { key: "Escape" });
        expect(button("Filter (1)").getAttribute("aria-expanded")).toBe("false");
        expect(onChange).not.toHaveBeenCalled();
    });

    test("the due month applies at once, clears the due range, and stays out of the Filter count (BR25, BR29)", () => {
        const onChange = vi.fn();
        render(<PaymentFilters search={{ tab: "terms", currency: "USD", due_month: "2026-11" }} onChange={onChange} onReset={vi.fn()} />);
        const picker = within(screen.getByRole("group", { name: "Bulan jatuh tempo" }));
        expect(button("Filter (1)")).toBeTruthy();
        fireEvent.click(picker.getByRole("button", { name: "November 2026" }));
        fireEvent.click(button("Des"));
        expect(onChange.mock.calls).toStrictEqual([[{ due_month: "2026-12", due_from: undefined, due_to: undefined }]]);
    });

    test("AC39, AC40: no month shows Semua bulan; a month shows its chip and the note about PO without terms", () => {
        const onChange = vi.fn();
        const view = render(<PaymentFilters search={{ tab: "terms" }} onChange={onChange} onReset={vi.fn()} />);
        expect(within(screen.getByRole("group", { name: "Bulan jatuh tempo" })).getByRole("button", { name: "Semua bulan" })).toBeTruthy();
        expect(screen.queryByText(/PO tanpa termin/)).toBeNull();
        view.rerender(<PaymentFilters search={{ tab: "invoices", due_month: "2026-11" }} onChange={onChange} onReset={vi.fn()} />);
        expect(screen.getByText("Ringkasan dan daftar hanya menghitung termin yang jatuh tempo di November 2026. PO tanpa termin tidak ikut dihitung.")).toBeTruthy();
        expect(button("Hapus bulan jatuh tempo").textContent).toBe("Jatuh tempo November 2026");
        fireEvent.click(button("Hapus bulan jatuh tempo"));
        expect(onChange.mock.calls).toStrictEqual([[{ due_month: undefined }]]);
        expect(button("Reset")).toBeTruthy();
    });

    test("AC41: the payment history filters by paid month and says that the cards do not change", () => {
        const onChange = vi.fn();
        render(<PaymentFilters search={{ tab: "payments", paid_month: "2026-12" }} onChange={onChange} onReset={vi.fn()} />);
        expect(screen.queryByRole("group", { name: "Bulan jatuh tempo" })).toBeNull();
        expect(screen.getByText("Filter bulan bayar berlaku untuk daftar saja dan tidak mengubah ringkasan.")).toBeTruthy();
        fireEvent.click(within(screen.getByRole("group", { name: "Bulan bayar" })).getByRole("button", { name: "Desember 2026" }));
        fireEvent.click(button("Nov"));
        fireEvent.click(button("Hapus bulan bayar"));
        expect(onChange.mock.calls).toStrictEqual([[{ paid_month: "2026-11" }], [{ paid_month: undefined }]]);
    });

    test("the tab forecast keeps its own month picker only", () => {
        render(<PaymentFilters search={{ tab: "forecast", month: "2026-12" }} onChange={vi.fn()} onReset={vi.fn()} />);
        expect(screen.queryByRole("group", { name: /^Bulan/ })).toBeNull();
    });

    test.each(["forecast", "payments"] as const)("shows only shared filters on %s", (tab) => {
        render(<PaymentFilters search={{ tab }} onChange={vi.fn()} onReset={vi.fn()} />);
        openFilters();
        expect(screen.getAllByRole("combobox")).toHaveLength(3);
        expect(Boolean(screen.queryByText("Terbuka"))).toBe(tab === "payments");
    });
});
