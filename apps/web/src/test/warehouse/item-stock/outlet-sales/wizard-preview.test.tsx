/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ResponseItemStockSalesImportPreviewSchema, type ResponseItemStockSalesImportPreviewDTO } from "@erp/shared/warehouse/item-stock/outlet-sales/outlet-sales.schema";
import { OutletSalesPreviewSection } from "@/features/warehouse/item-stock/outlet-sales/components/outlet-sales-preview-section";
import { IMPORT_ID, outlet, previewBody } from "./outlet-sales-fixtures";

afterEach(cleanup);
vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
});

type Row = ResponseItemStockSalesImportPreviewDTO["rows"][number];
const row = (patch: Partial<Row>): Row => ({ ...previewBody.rows[0], ...patch }) as Row;
const preview = (rows: Row[], outlets = previewBody.outlets): ResponseItemStockSalesImportPreviewDTO => {
    const count = (result: string) => rows.filter((item) => item.result === result).length;
    return ResponseItemStockSalesImportPreviewSchema.parse({
        import_id: IMPORT_ID,
        sales_date: "2026-12-05",
        counts: { valid: count("VALID"), skipped: count("SKIPPED"), error: count("ERROR") },
        outlets,
        rows,
    });
};

const execute = () => screen.getByRole("button", { name: "Jalankan Import" }) as HTMLButtonElement;

function renderPreview(data: ResponseItemStockSalesImportPreviewDTO, props: { pending?: boolean; onExecute?: () => void } = {}) {
    const onExecute = props.onExecute ?? vi.fn();
    render(<OutletSalesPreviewSection preview={data} pending={props.pending ?? false} onExecute={onExecute} />);
    return { onExecute };
}

it("shows the summary line, the count per outlet, and the rows (AC164)", () => {
    const second = { slug: "otl-gc", code: "OTL-GC", name: "Outlet Grand City" };
    renderPreview(preview(
        [row({}), row({ row_number: 3, outlet_code: "OTL-GC", qty: 2, good_qty: 5 }), row({ row_number: 4, qty: -1, kind: "CUSTOMER_RETURN", good_qty: null })],
        [{ ...outlet, sales_qty: 3, customer_return_qty: 1 }, { ...second, sales_qty: 2, customer_return_qty: 0 }],
    ));
    expect(screen.getByText("3 baris valid, 0 dilewati (QTY 0), 0 error")).toBeTruthy();
    expect(screen.getByText("OTL-TP: Penjualan 3, Retur Pelanggan 1")).toBeTruthy();
    expect(screen.getByText("OTL-GC: Penjualan 2, Retur Pelanggan 0")).toBeTruthy();
    for (const header of ["Baris", "Outlet", "SKU", "QTY", "Jenis", "Stok Good", "Hasil", "Pesan"]) {
        expect(screen.getByRole("columnheader", { name: header })).toBeTruthy();
    }
    expect(screen.getAllByText("Penjualan").length).toBeGreaterThan(0);
    expect(screen.getByText("Retur Pelanggan")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
});

it("runs the import from the one primary action when every row is valid (AC164)", () => {
    const { onExecute } = renderPreview(preview([row({})]));
    expect(execute().disabled).toBe(false);
    fireEvent.click(execute());
    expect(onExecute).toHaveBeenCalledOnce();
});

it("shows the error Alert with the count and closes the primary action for error rows (AC166)", () => {
    const rows = [
        row({ outlet_code: "OTL-XX", result: "ERROR", message: "Outlet 'OTL-XX' tidak ditemukan", good_qty: null }),
        row({ row_number: 3, sku: "GB-2", result: "ERROR", message: "SKU 'GB-2' bukan item FG", good_qty: null }),
        row({ row_number: 4, result: "ERROR", message: "Outlet dan SKU ini muncul lebih dari sekali" }),
        row({ row_number: 5, result: "ERROR", message: "Outlet dan SKU ini muncul lebih dari sekali" }),
        row({ row_number: 6, outlet_code: "OTL-GC", qty: null, kind: null, good_qty: null, result: "ERROR", message: "Jumlah harus bilangan bulat" }),
    ];
    renderPreview(preview(rows, []));
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("File tidak bisa diimpor: perbaiki 5 baris error lalu unggah lagi.");
    expect(alert.className).toContain("text-destructive");
    expect(execute().disabled).toBe(true);
    expect(screen.getByText("Outlet 'OTL-XX' tidak ditemukan")).toBeTruthy();
});

it("shows the Stok Good of a shortage row and closes the primary action (AC168)", () => {
    renderPreview(preview([
        row({ row_number: 7, qty: 3, good_qty: 2, result: "ERROR", message: "Melebihi stok Good outlet (Stok: 2)" }),
        row({ row_number: 8, outlet_code: "OTL-GC", qty: 1, good_qty: 5 }),
    ]));
    const shortage = screen.getByText("Melebihi stok Good outlet (Stok: 2)").closest("tr") as HTMLElement;
    expect(within(shortage).getByText("2", { selector: '[data-column-id="good_qty"]' })).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("perbaiki 1 baris error");
    expect(execute().disabled).toBe(true);
});

it("shows the warning Alert and closes the primary action when no row is left to post (A43)", () => {
    renderPreview(preview([row({ qty: 0, kind: null, good_qty: null, result: "SKIPPED", message: "Dilewati: jumlah 0" })], []));
    expect(screen.getByText("0 baris valid, 1 dilewati (QTY 0), 0 error")).toBeTruthy();
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("Tidak ada baris untuk diposting: semua jumlah 0.");
    expect(alert.className).toContain("text-warning");
    expect(execute().disabled).toBe(true);
});

it("filters the table to the error rows with the toggle \"Hanya error\"", () => {
    renderPreview(preview([
        row({ sku: "GOR-30" }),
        row({ row_number: 3, sku: "GB-2", result: "ERROR", message: "SKU 'GB-2' bukan item FG", good_qty: null }),
    ]));
    expect(screen.getByText("GOR-30")).toBeTruthy();
    fireEvent.click(screen.getByRole("switch", { name: "Hanya error" }));
    expect(screen.queryByText("GOR-30")).toBeNull();
    expect(screen.getByText("GB-2")).toBeTruthy();
    fireEvent.click(screen.getByRole("switch", { name: "Hanya error" }));
    expect(screen.getByText("GOR-30")).toBeTruthy();
});

it("closes the primary action and names the work while the execute request runs", () => {
    renderPreview(preview([row({})]), { pending: true });
    const button = screen.getByRole("button", { name: "Menjalankan..." }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
});
