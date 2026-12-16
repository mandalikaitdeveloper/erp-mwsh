/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ResponseQCPenyerahanPrintSchema } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { ApiClientError } from "@/lib/api";
import { wirePenyerahanPrint } from "./penyerahan.fixtures";

const mocks = vi.hoisted(() => ({ printData: vi.fn(), printInHost: vi.fn() }));

vi.mock("@/features/qc/penyerahan/penyerahan.service", () => ({ printData: mocks.printData }));
vi.mock("@/lib/utils/print-host", () => ({
    printHtmlInHost: async (load: () => Promise<string>) => { mocks.printInHost(await load()); },
}));

import { PenyerahanPrintButton, renderPenyerahanPrintHtml } from "@/features/qc/penyerahan/components/penyerahan-print";

const parse = (overrides: Record<string, unknown> = {}) => ResponseQCPenyerahanPrintSchema.parse({ ...wirePenyerahanPrint, ...overrides });
const item = wirePenyerahanPrint.lines[0]!.item;

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("renderPenyerahanPrintHtml (AC67)", () => {
    it("prints the number, submitter, QC Warehouse, main Warehouse, PO, incoming, and supplier", () => {
        const html = renderPenyerahanPrintHtml(parse());
        for (const text of ["QCP-202612-0001", "qc@test.local", "Gudang QC", "Gudang RM", "PO-202612-0001", "QCI-202612-0001", "PT Pemasok"]) {
            expect(html).toContain(text);
        }
    });

    it("prints each line with lot, SKU, name, the line quantity, and the item-unit equivalent", () => {
        const html = renderPenyerahanPrintHtml(parse());
        for (const text of ["LOT-202612-0001", "SHR-10", "Shrink 10", "3 ROLL", "= 1.500 PCS"]) {
            expect(html).toContain(text);
        }
    });

    it("prints '= 1.000 PCS' for 2 ROLL of the factor 500", () => {
        const html = renderPenyerahanPrintHtml(parse({
            lines: [{ ...wirePenyerahanPrint.lines[0], qty: 2, item_unit_qty: 1000 }],
        }));
        expect(html).toContain("2 ROLL");
        expect(html).toContain("= 1.000 PCS");
    });

    it("omits the equivalent while the line unit is the item unit", () => {
        const html = renderPenyerahanPrintHtml(parse({
            lines: [{ ...wirePenyerahanPrint.lines[0], unit: { id: 3, name: "PCS" }, qty: 100, item_unit_qty: 100 }],
        }));
        expect(html).toContain("100 PCS");
        expect(html).not.toContain("= 100 PCS");
    });

    it("has the signature boxes 'QC' and 'Penerima'", () => {
        const html = renderPenyerahanPrintHtml(parse());
        expect(html).toContain('<p class="sig-title">QC</p>');
        expect(html).toContain('<p class="sig-title">Penerima</p>');
    });

    it("prints the status of a POSTED and of a REVERSED document", () => {
        expect(renderPenyerahanPrintHtml(parse())).toContain("Status: Diajukan");
        expect(renderPenyerahanPrintHtml(parse({ status: "REVERSED" }))).toContain("Status: Dibalik");
    });

    it("escapes every value from the server", () => {
        const html = renderPenyerahanPrintHtml(parse({
            submitted_by: "<img src=x onerror=alert(1)>",
            supplier: { name: "<script>alert(1)</script>" },
            po: { po_number: "PO\"><b>" },
            incoming: { incoming_number: "<i>QCI</i>" },
            qc_warehouse: { slug: "q", name: "<u>Q</u>" },
            destination_warehouse: { slug: "w", name: "<s>W</s>" },
            lines: [{
                ...wirePenyerahanPrint.lines[0],
                lot_code: "<em>LOT</em>",
                item: { ...item, sku: "<b>SKU</b>", name: "<script>x</script>" },
                unit: { id: 12, name: "<u>ROLL</u>" },
                item_unit: { id: 3, name: "<u>PCS</u>" },
            }],
        }));
        for (const raw of ["<img src=x", "<script>alert", "<script>x", "<b>", "<i>QCI", "<u>", "<s>W", "<em>LOT"]) {
            expect(html).not.toContain(raw);
        }
        expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
        expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    });
});

describe("PenyerahanPrintButton", () => {
    const show = () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
        render(<PenyerahanPrintButton slug="pyr-a" />, { wrapper });
    };

    it("loads the print data of the slug and prints its HTML in the host", async () => {
        mocks.printData.mockResolvedValue(parse());
        show();
        fireEvent.click(screen.getByRole("button", { name: "Cetak" }));
        await waitFor(() => expect(mocks.printInHost).toHaveBeenCalledTimes(1));
        expect(mocks.printData).toHaveBeenCalledWith("pyr-a");
        expect(mocks.printInHost.mock.calls[0]![0]).toContain("QCP-202612-0001");
    });

    it("does not break the page when the print data fails", async () => {
        mocks.printData.mockRejectedValue(new ApiClientError(409, "Dokumen belum diajukan", { code: "QC_PENYERAHAN_STATE_INVALID" }));
        show();
        fireEvent.click(screen.getByRole("button", { name: "Cetak" }));
        await waitFor(() => expect(mocks.printData).toHaveBeenCalledTimes(1));
        expect(mocks.printInHost).not.toHaveBeenCalled();
        expect(screen.getByRole("button", { name: "Cetak" })).toBeTruthy();
    });
});
