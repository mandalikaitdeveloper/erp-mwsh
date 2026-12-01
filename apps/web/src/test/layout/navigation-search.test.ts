import { describe, expect, it } from "vitest";
import { buildNavigationCatalog, searchNavigation } from "@/components/layout/navigation-search";
import { ACCOUNT_MENU_ITEMS } from "@/components/layout/account-menu.config";
import { filterSidebarGroups, filterSidebarItems, SIDEBAR_GROUPS, type SidebarGroupConfig } from "@/components/layout/sidebar.config";
import { PERMISSIONS } from "@/shared/permissions";

const catalog = (active = false) => buildNavigationCatalog(filterSidebarGroups(SIDEBAR_GROUPS, () => true, active), ACCOUNT_MENU_ITEMS);

describe("navigation catalog", () => {
    it("keeps source order, skips headings, and includes account links last", () => {
        const groups: SidebarGroupConfig[] = [{ label: "Master", items: [
            { label: "Heading" }, { title: "Parent", items: [{ title: "Child", url: "/child" }] },
            { title: "Other", url: "/other" }, { title: "External", url: "https://example.com" },
        ] }];
        const entries = buildNavigationCatalog(groups, [{ title: "Profile", url: "/me" }]);
        expect(entries.map(entry => entry.title)).toEqual(["Child", "Other", "Profile"]);
        expect(entries[0]?.context).toBe("Master › Parent");
        expect(entries.at(-1)?.group).toBe("Akun Saya");
    });

    it("merges account aliases into the canonical settings destination", () => {
        const entries = catalog().filter(entry => entry.item.url === "/settings");
        expect(entries).toHaveLength(1);
        expect(entries[0]?.title).toBe("Struktur Organisasi");
        expect(searchNavigation(entries, "pengaturan akun")).toEqual(entries);
    });

    it("preserves all distinct RM destinations", () => {
        const entries = catalog().filter(entry => entry.item.url === "/forecast/rm");
        expect(entries.map(entry => entry.item.rmPlanningGroup)).toEqual(["ALL", "FFO", "FP_IMPORT", "FP_LOCAL", "TESTER"]);
        expect(new Set(entries.map(entry => entry.id)).size).toBe(5);
    });

    it("builds only from permission-filtered inputs", () => {
        const can = (keys: string | string[]) => (Array.isArray(keys) ? keys : [keys]).includes(PERMISSIONS.inventory.fgStockRead);
        const entries = buildNavigationCatalog(filterSidebarGroups(SIDEBAR_GROUPS, can), filterSidebarItems(ACCOUNT_MENU_ITEMS, can));
        expect(searchNavigation(entries, "stok fg").map(entry => entry.title)).toContain("Stok FG");
        expect(searchNavigation(entries, "supplier")).toEqual([]);
        expect(entries.some(entry => entry.item.url === "/settings")).toBe(false);
    });
});

describe("local navigation matching", () => {
    it("normalizes case, whitespace, punctuation, and word prefixes across parents", () => {
        const results = searchNavigation(catalog(), "  INVenTORY--prod   stOK  ");
        expect(results.map(entry => entry.title)).toEqual(["Stok FG", "Summary Stok FG"]);
    });

    it("treats blank input as the full catalog and rejects unmatched or URL input", () => {
        const entries = catalog();
        for (const query of ["", " \n ", "---"]) expect(searchNavigation(entries, query)).toEqual(entries);
        for (const query of ["zzzz", "https://evil.example", "<script>alert(1)</script>"]) expect(searchNavigation(entries, query)).toEqual([]);
    });

    it.each(["supplier", "pemasok"])("inherits supplier alias %s", query => {
        expect(searchNavigation(catalog(), query).map(entry => entry.item.url)).toEqual(["/suppliers", "/suppliers/fragrance"]);
    });

    it.each([
        // "Stok Raw Material" (Data master › Gudang, item stock) has both the English and the Indonesian keyword.
        ["raw material", ["Stok Raw Material", "Stok RM", "Summary Stok RM"]],
        ["bahan baku", ["Stok Raw Material", "Stok RM", "Summary Stok RM"]],
    ])("finds RM stock with %s", (query, titles) => {
        expect(searchNavigation(catalog(), `${query} stok`).map(entry => entry.title)).toEqual(titles);
    });

    it("finds the item stock menu entries under Data master › Gudang", () => {
        const results = searchNavigation(catalog(), "stok raw material");
        expect(results.find(entry => entry.item.url === "/warehouse/item-stock/rm")?.context).toBe("Data master › Gudang");
        expect(searchNavigation(catalog(), "stok finish goods").map(entry => entry.item.url)).toContain("/warehouse/item-stock/fg");
    });

    it.each([
        // "finished goods" is not a keyword of "Stok Finish Goods": only the legacy FG entries carry it.
        ["finished goods", ["Stok FG", "Summary Stok FG"]],
        ["barang jadi", ["Stok Finish Goods", "Stok FG", "Summary Stok FG"]],
    ])("finds FG stock with %s", (query, titles) => {
        expect(searchNavigation(catalog(), `${query} stok`).map(entry => entry.title)).toEqual(titles);
    });

    it("matches PO as a prefix word, never as the middle of import", () => {
        const results = searchNavigation(catalog(), "po");
        expect(results.some(entry => entry.item.url === "/purchase/po")).toBe(true);
        expect(results.some(entry => entry.title === "Import Stok FG")).toBe(false);
        expect(results.every(entry => entry.group === "Purchasing" || entry.title === "Jenis Biaya PO")).toBe(true);
        expect(searchNavigation(catalog(), "pembelian").map(entry => entry.item.url)).toContain("/purchase/po");
    });

    it("keeps forecast RM searchable after settings rename the parent", () => {
        const results = searchNavigation(catalog(true), "forecast rm");
        expect(results.map(entry => entry.item.rmPlanningGroup)).toEqual(["FFO", "FP_IMPORT", "FP_LOCAL", "TESTER"]);
        expect(results.every(entry => entry.context === "PPIC › Rekomendasi")).toBe(true);
    });

    it("finds Stock Opname under Data master › Gudang via its keywords and respects warehouse:opname:read", () => {
        for (const query of ["so", "stock opname", "hitung stok", "gudang opname"]) {
            const results = searchNavigation(catalog(), query);
            expect(results.map(entry => entry.item.url), query).toEqual(["/warehouse/stock-opname"]);
            expect(results[0]?.context, query).toBe("Data master › Gudang");
        }

        const canOpname = (keys: string | string[]) => (Array.isArray(keys) ? keys : [keys]).includes(PERMISSIONS.warehouse.opnameRead);
        const permitted = buildNavigationCatalog(filterSidebarGroups(SIDEBAR_GROUPS, canOpname), []);
        expect(searchNavigation(permitted, "stock opname").map(entry => entry.item.url)).toEqual(["/warehouse/stock-opname"]);

        const canWarehouseOnly = (keys: string | string[]) => (Array.isArray(keys) ? keys : [keys]).includes(PERMISSIONS.warehouse.read);
        const denied = buildNavigationCatalog(filterSidebarGroups(SIDEBAR_GROUPS, canWarehouseOnly), []);
        expect(searchNavigation(denied, "stock opname")).toEqual([]);
    });
});
