import { describe, expect, test, vi } from "vitest";
import { printFGList, rowsFromResponseFG } from "@/features/inventory/fg/components/fg-print";

vi.mock("@/lib/brand", () => ({ brand: { name: "Brand <Uji> & Co", initial: "B" } }));
const escapedBrand = "Brand &lt;Uji&gt; &amp; Co";

describe("fg-print (Finished Goods canonical print)", () => {
    const mockColumns = [
        { key: "code", label: "KODE" },
        { key: "name", label: "NAMA" },
        { key: "size", label: "SIZE" },
    ];
    const mockRows = [
        { code: "FG-001", name: "Parfum EDP Rose 50ml", size: 50 },
    ];

    test("rowsFromResponseFG transforms items cleanly into columns and rows", () => {
        const { columns, rows } = rowsFromResponseFG([
            {
                id: 1,
                code: "FG-100",
                name: "Test FG",
                gender: "UNISEX",
                size: 100,
                status: "ACTIVE",
                created_at: "2026-07-17",
                updated_at: "2026-07-17",
            } as any,
        ]);
        expect(columns.length).toBeGreaterThan(0);
        expect(rows[0].code).toBe("FG-100");
        expect(rows[0].size).toBe("100 ml");
    });

    test("returns false if rows or columns are empty", () => {
        expect(printFGList([], mockRows)).toBe(false);
        expect(printFGList(mockColumns, [])).toBe(false);
    });

    test("opens window and writes canonical HTML containing signatures and stamp", () => {
        let writtenHtml = "";
        const mockWin = {
            document: {
                open: vi.fn(),
                write: vi.fn((html: string) => { writtenHtml = html; }),
                close: vi.fn(),
            },
        };

        const originalOpen = globalThis.window?.open;
        if (!globalThis.window) (globalThis as any).window = {};
        globalThis.window.open = vi.fn().mockReturnValue(mockWin) as any;

        const result = printFGList(mockColumns, mockRows, "Daftar Finished Goods");
        expect(result).toBe(true);
        expect(mockWin.document.open).toHaveBeenCalled();
        expect(mockWin.document.write).toHaveBeenCalled();
        expect(mockWin.document.close).toHaveBeenCalled();

        expect(writtenHtml).toContain(`Daftar Finished Goods - ${escapedBrand}`);
        expect(writtenHtml).toContain("Laporan Master Data Finished Goods");
        expect(writtenHtml).toContain("50 ml");
        expect(mockRows[0].size).toBe(50);
        expect(writtenHtml).toContain(`${escapedBrand} - AUTO GENERATED`);
        expect(writtenHtml).toContain("Dibuat Oleh:");
        expect(writtenHtml).toContain("( PPIC )");
        expect(writtenHtml).toContain("Disetujui Oleh:");
        expect(writtenHtml).toContain("( Direktur / COO )");

        if (originalOpen) globalThis.window.open = originalOpen;
    });
});
