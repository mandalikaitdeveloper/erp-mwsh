import { describe, expect, test, vi } from "vitest";
import { printRMList, rowsFromResponseRM } from "@/features/inventory/rm/components/rm-print";

vi.mock("@/lib/brand", () => ({ brand: { name: "Brand <Uji> & Co" } }));
const escapedBrand = "Brand &lt;Uji&gt; &amp; Co";

describe("printRMList (Raw Material canonical print)", () => {
    const mockColumns = [
        { key: "code", label: "KODE" },
        { key: "name", label: "NAMA" },
    ];
    const mockRows = [
        { code: "RM-001", name: "Rose Oil 100%" },
    ];

    test("returns false if rows or columns are empty", () => {
        expect(printRMList([], mockRows)).toBe(false);
        expect(printRMList(mockColumns, [])).toBe(false);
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

        const result = printRMList(mockColumns, mockRows, "Daftar Raw Material");
        expect(result).toBe(true);
        expect(mockWin.document.open).toHaveBeenCalled();
        expect(mockWin.document.write).toHaveBeenCalled();
        expect(mockWin.document.close).toHaveBeenCalled();

        expect(writtenHtml).toContain(`Daftar Raw Material - ${escapedBrand}`);
        expect(writtenHtml).toContain("Laporan Master Data Raw Material");
        expect(writtenHtml).toContain(`${escapedBrand} - AUTO GENERATED`);
        expect(writtenHtml).toContain("Dibuat Oleh:");
        expect(writtenHtml).toContain("( PPIC )");
        expect(writtenHtml).toContain("Disetujui Oleh:");
        expect(writtenHtml).toContain("( Direktur / COO )");

        if (originalOpen) globalThis.window.open = originalOpen;
    });
});

describe("rowsFromResponseRM (selected-row print, IM1b)", () => {
    test("prints the SKU column with the item sku and no barcode", () => {
        const { columns, rows } = rowsFromResponseRM([{
            slug: "rm-1", sku: "RM-001", name: "Rose Oil", status: "ACTIVE", roles: ["RM"], min_stock: 3, unit: "KG",
            raw_mat_category: { slug: "oil", name: "Oil" }, suppliers: [], updated_by: null, created_at: new Date("2026-11-01"),
            updated_at: null, deleted_at: null, is_others: false, z_value: null,
        }]);
        expect(columns[0]).toEqual({ key: "sku", label: "SKU" });
        expect(columns.map(({ key }) => key)).not.toContain("barcode");
        expect(rows[0]).toEqual({ sku: "RM-001", name: "Rose Oil", category: "Oil", unit: "KG", minStock: 3 });
    });
});
