import { describe, expect, test } from "bun:test";
import { renderCanonicalPrintHtml } from "@/lib/utils/print-report";

describe("renderCanonicalPrintHtml (Print Report Standard Canonical)", () => {
    const mockColumns = [
        { key: "code", label: "KODE" },
        { key: "name", label: "NAMA" },
        { key: "stock", label: "STOK" },
    ];

    const mockRows = [
        { code: "RM-001", name: "Fragrance Rose", stock: 150 },
        { code: "RM-002", name: "Alcohol 96%", stock: 500 },
    ];

    test("generates full HTML with 2-column header, auto-generated stamp, and border-b-2", () => {
        const html = renderCanonicalPrintHtml({
            title: "Daftar Raw Material",
            subtitle: "Laporan Master / Inventory Data",
            columns: mockColumns,
            rows: mockRows,
        });

        expect(html).toContain("<!doctype html>");
        expect(html).toContain("Daftar Raw Material - ERP SYSTEM");
        expect(html).toContain("Laporan Master / Inventory Data");
        expect(html).toContain("ERP SYSTEM - AUTO GENERATED");
        expect(html).toContain("Tanggal Cetak:");
        expect(html).toContain("border-b-2 border-slate-900");
    });

    test("generates table structure with # column, header cell styles, and zebra stripe classes", () => {
        const html = renderCanonicalPrintHtml({
            title: "Test Table",
            columns: mockColumns,
            rows: mockRows,
        });

        expect(html).toContain('<th style="width:40px">#</th>');
        expect(html).toContain("<th>KODE</th>");
        expect(html).toContain("<th>NAMA</th>");
        expect(html).toContain("<th>STOK</th>");
        expect(html).toContain("RM-001");
        expect(html).toContain("Fragrance Rose");
        expect(html).toContain("150");
        expect(html).toContain("tbody tr:nth-child(even)");
    });

    test("includes 3-column signature area with PPIC, Head Dept/Manager, and Direktur/COO", () => {
        const html = renderCanonicalPrintHtml({
            title: "Test Signatures",
            columns: mockColumns,
            rows: mockRows,
        });

        expect(html).toContain("Dibuat Oleh:");
        expect(html).toContain("( PPIC )");
        expect(html).toContain("Diketahui Oleh:");
        expect(html).toContain("( Head Dept / Manager )");
        expect(html).toContain("Disetujui Oleh:");
        expect(html).toContain("( Direktur / COO )");
        expect(html).toContain("break-inside: avoid");
    });

    test("includes canonical @media print CSS rules for A4 landscape and table headers", () => {
        const html = renderCanonicalPrintHtml({
            title: "Test CSS",
            columns: mockColumns,
            rows: mockRows,
        });

        expect(html).toContain("size: A4 landscape;");
        expect(html).toContain("margin: 10mm 5mm;");
        expect(html).toContain("thead { display: table-header-group; }");
        expect(html).toContain("padding-top: 30px !important;");
        expect(html).toContain("break-inside: avoid !important;");
        expect(html).toContain("-webkit-print-color-adjust: exact;");
    });

    test("escapes HTML in data cells and titles to prevent XSS", () => {
        const html = renderCanonicalPrintHtml({
            title: '<script>alert("xss")</script>',
            columns: [{ key: "name", label: "NAMA" }],
            rows: [{ name: '<b>Bad & "Ugly"</b>' }],
        });

        expect(html).not.toContain('<script>alert("xss")</script>');
        expect(html).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
        expect(html).toContain("&lt;b&gt;Bad &amp; &quot;Ugly&quot;&lt;/b&gt;");
    });
});
