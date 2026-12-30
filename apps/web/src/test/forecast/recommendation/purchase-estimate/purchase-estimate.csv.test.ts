import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ResponseRecommendationPurchaseEstimateDTO, ResponseRecommendationPurchaseEstimateRowDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import {
    PURCHASE_ESTIMATE_COLUMNS,
    buildPurchaseEstimateCsv,
    downloadPurchaseEstimateCsv,
    purchaseEstimateCsvFilename,
} from "@/features/forecast/recommendation/purchase-estimate/purchase-estimate.csv";
import { downloadTableReportCsv } from "@/lib/utils/table-report";
import { estimateResponse } from "./purchase-estimate.fixtures";

vi.mock("@/lib/utils/table-report", () => ({ downloadTableReportCsv: vi.fn() }));

const row = (patch: Partial<ResponseRecommendationPurchaseEstimateRowDTO>): ResponseRecommendationPurchaseEstimateRowDTO => ({
    work_order_id: 1,
    item_id: "0190f6f0-0000-7000-8000-000000000001",
    sku: "RM-001",
    name: "Alkohol",
    quantity: 1200.5,
    unit_name: "ML",
    allocated_qty: 200,
    remaining_qty: 1000.5,
    supplier_name: "PT Kimia",
    unit_price: 12.5,
    currency: "CNY",
    min_buy: 100,
    estimate: 15006.25,
    rate: null,
    idr_value: 31000000,
    ...patch,
});

const withRows = (rows: ResponseRecommendationPurchaseEstimateRowDTO[]): ResponseRecommendationPurchaseEstimateDTO => ({ ...estimateResponse, rows });

describe("buildPurchaseEstimateCsv", () => {
    it("starts with the UTF-8 BOM, ends lines with CRLF, and holds the header and rows only (U11)", () => {
        const csv = buildPurchaseEstimateCsv(withRows([row({})]));

        expect(csv.startsWith("\uFEFF")).toBe(true);
        const lines = csv.slice(1).split("\r\n");
        expect(lines).toHaveLength(3);
        expect(lines[2]).toBe("");
        expect(lines[0]).toBe("SKU,Nama Item,Supplier Utama,Qty WO,Satuan,Teralokasi,Sisa,Min. Order,Harga/Unit,Mata Uang,Estimasi,Setara IDR");
        expect(lines[1]).toBe("RM-001,Alkohol,PT Kimia,1200.5,ML,200,1000.5,100,12.5,CNY,15006.25,31000000");
    });

    it("adds Satuan only with Qty WO and Mata Uang only with Harga/Unit (U11)", () => {
        expect(buildPurchaseEstimateCsv(withRows([row({})]), ["sku", "estimate"]).slice(1)).toBe("SKU,Estimasi\r\nRM-001,15006.25\r\n");
        expect(buildPurchaseEstimateCsv(withRows([row({})]), ["quantity"]).slice(1)).toBe("Qty WO,Satuan\r\n1200.5,ML\r\n");
        expect(buildPurchaseEstimateCsv(withRows([row({})]), ["unit_price", "estimate"]).slice(1)).toBe("Harga/Unit,Mata Uang,Estimasi\r\n12.5,CNY,15006.25\r\n");
    });

    it("writes raw numbers without a thousands separator or a currency symbol", () => {
        const csv = buildPurchaseEstimateCsv(withRows([row({ quantity: 1234567.89, estimate: 9876543.21 })]));

        expect(csv).toContain(",1234567.89,");
        expect(csv).toContain(",9876543.21,");
        expect(csv).not.toContain("Rp");
    });

    it("leaves a price cell empty for a row without a price", () => {
        const csv = buildPurchaseEstimateCsv(withRows([row({ supplier_name: null, unit_price: null, currency: null, min_buy: null, estimate: null, idr_value: null })]));

        expect(csv.slice(1).split("\r\n")[1]).toBe("RM-001,Alkohol,,1200.5,ML,200,1000.5,,,,,");
    });

    it("holds only the visible columns in display order (AC11)", () => {
        const csv = buildPurchaseEstimateCsv(withRows([row({})]), ["estimate", "sku"]);

        expect(csv.slice(1)).toBe("Estimasi,SKU\r\n15006.25,RM-001\r\n");
    });

    it("writes a header only for a unit without rows", () => {
        expect(buildPurchaseEstimateCsv(withRows([])).slice(1).split("\r\n")).toHaveLength(2);
    });

    it.each(["=SUM(A1)", "+1+1", "-2+3", "@cmd"])("escapes an item name that starts with %s (AB3)", (name) => {
        const csv = buildPurchaseEstimateCsv(withRows([row({ name })]));

        expect(csv.slice(1).split("\r\n")[1]?.startsWith(`RM-001,'${name},`)).toBe(true);
    });

    it("escapes a supplier name that starts with a formula character (AB3)", () => {
        const csv = buildPurchaseEstimateCsv(withRows([row({ supplier_name: "=HYPERLINK(\"x\")" })]));

        expect(csv).toContain("'=HYPERLINK");
    });

    it("quotes a cell with a comma, a quote, or a line break", () => {
        const csv = buildPurchaseEstimateCsv(withRows([row({ name: 'Botol "A", 30 ML\nbaru' })]));

        expect(csv).toContain('"Botol ""A"", 30 ML\nbaru"');
    });

    it("keeps the column keys in the U8 order", () => {
        expect(PURCHASE_ESTIMATE_COLUMNS.map((column) => column.key)).toEqual([
            "sku", "name", "supplier_name", "quantity", "allocated_qty", "remaining_qty", "min_buy", "unit_price", "estimate", "idr_value",
        ]);
    });
});

describe("purchaseEstimateCsvFilename", () => {
    it("names the file by unit, year, and a two digit month", () => {
        expect(purchaseEstimateCsvFilename({ kind: "RM_GROUP", key: "FFO", month: 1, year: 2027 })).toBe("estimasi-pembelian-ffo-2027-01.csv");
    });

    it("keeps a safe file name for a key with other characters", () => {
        expect(purchaseEstimateCsvFilename({ kind: "PRODEV", key: "12 / ../x", month: 11, year: 2026 })).toBe("estimasi-pembelian-12-x-2026-11.csv");
    });
});

describe("downloadPurchaseEstimateCsv", () => {
    beforeEach(() => vi.mocked(downloadTableReportCsv).mockClear());

    it("hands a CSV blob and the file name to downloadTableReportCsv (BR8)", async () => {
        downloadPurchaseEstimateCsv({ ...withRows([row({})]), unit: { kind: "RM_GROUP", key: "FFO", month: 1, year: 2027 } });

        expect(downloadTableReportCsv).toHaveBeenCalledTimes(1);
        const [blob, filename] = vi.mocked(downloadTableReportCsv).mock.calls[0] as [Blob, string];
        expect(filename).toBe("estimasi-pembelian-ffo-2027-01.csv");
        expect(blob.type).toBe("text/csv;charset=utf-8");
        expect(blob.size).toBeGreaterThan(0);
    });
});
