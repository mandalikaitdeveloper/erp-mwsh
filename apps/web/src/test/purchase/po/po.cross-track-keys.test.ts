// PU3 T76 (plan N11, L675): the BE writes the key sets of the proposed print and of the compare rows into
// apps/api/src/test/purchase/po/revision/revision.key-set.fixture.json (its test fails when a writer changes). The web reads the file as a
// file, like the golden twin, and never imports across the apps. A new or renamed BE key fails here until the web reader handles it.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { PurchaseOrderRevisionPrintModelDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { printProposedPurchaseOrder } from "@/features/purchase/po/components/po-print";
import { formatCompareDate, formatCompareValue, formatPercentText } from "@/features/purchase/po/revision/revision-compare-format";
import { formatCurrencyAmount, formatExchangeRate, formatUnitPrice } from "@/lib/utils/currency";
import { formatQuantity } from "@/lib/utils";
import { buildPurchaseOrder } from "./fixtures";

vi.mock("@/lib/brand", () => ({ brand: { name: "Brand Uji" } }));
const host = vi.hoisted(() => ({ printHtmlInHost: vi.fn(async (_load: () => Promise<string>) => undefined) }));
vi.mock("@/lib/utils/print-host", () => ({ printHtmlInHost: host.printHtmlInHost }));

type KeyFixture = {
    print: { header: string[]; lines: string[]; charges: string[]; payment_terms: string[] };
    compare: { keys: Array<{ group: "HEADER" | "LINE" | "CHARGE" | "TERM"; key: string }> };
};
const FIXTURE_PATH = resolve(__dirname, "../../../../../api/src/test/purchase/po/revision/revision.key-set.fixture.json");
const fixture = JSON.parse(readFileSync(FIXTURE_PATH, "utf8")) as KeyFixture;

// The print keys that proposedToPrintModel (po-print.ts) reads. The other keys of the fixture (po_number, vat_exempt,
// no_additional_charges, total_amount, cancelled_qty, charge_type) are known to the web and unused by the print on purpose.
const WEB_PRINT_READS = {
    header: ["currency", "exchange_rate", "expected_delivery_date", "notes", "po_date", "subtotal_amount", "supplier_name", "supplier_payable_amount"],
    lines: ["item_name", "line_slug", "line_total", "ordered_qty", "unit", "unit_price"],
    charges: ["amount", "billed_by", "category_name", "category_slug", "label", "percent_value", "treatment"],
    payment_terms: ["amount", "due_date", "percent_of_total"],
} as const;

const html = async (): Promise<string> => host.printHtmlInHost.mock.lastCall?.[0]() ?? "";

describe("proposed print: the web reads the keys that the BE writes (a)", () => {
    beforeEach(() => {
        host.printHtmlInHost.mockClear();
        for (const name of ["NAME", "ADDRESS", "PHONE", "EMAIL"]) vi.stubEnv(`VITE_PO_PRINT_${name}`, "");
    });
    afterEach(() => vi.unstubAllEnvs());

    // Every value is a sentinel that appears nowhere else, so a key that the reader skips leaves its sentinel out of the HTML.
    const po = (): ResponsePurchaseOrderDTO => ({
        ...buildPurchaseOrder({
            status: "ORDERED",
            currency: "USD",
            itemLines: [{ ...({ slug: "poi-1", sku: "SKU-CUR", name: "Nama Sekarang", qty: 5, price: 10 }) , unitId: 11, unitName: "pcs", itemUnitId: 11, itemUnitName: "pcs", ratio: { n: "1", d: "1" } }],
            charges: [{ label: "Ongkos BE", charge_type: "FIXED", percent_value: null, amount: 7, category: { slug: "freight", name: "Freight Sekarang" }, treatment: "LANDED_COST", billed_by: "SUPPLIER" }],
        }),
        po_number: "POL20270110001",
        revision_no: 1,
    });
    const model = (): PurchaseOrderRevisionPrintModelDTO => ({
        header: {
            po_number: null, po_date: "2026-12-28", expected_delivery_date: "2027-03-17", currency: "USD", exchange_rate: 15432, vat_exempt: false,
            no_additional_charges: false, notes: "Catatan-BE-77", subtotal_amount: 1234, total_amount: 1300, supplier_payable_amount: 1301, supplier_name: "Supplier-BE-Nama",
        },
        lines: [{ line_slug: "poi-1", item_name: "Item-BE-Nama", unit: "UNIT-BE", ordered_qty: 321, cancelled_qty: 0, unit_price: 3.5, line_total: 1123.5 }],
        charges: [{ label: "Ongkos BE", charge_type: "FIXED", percent_value: null, amount: 7, category_slug: "freight", category_name: "Freight Sekarang", treatment: "LANDED_COST", billed_by: "SUPPLIER" }],
        payment_terms: [{ percent_of_total: 100, due_date: "2027-04-21", amount: 1301 }],
    });

    test("the key sets of the model of this test equal the fixture of the BE (a new BE key fails here)", () => {
        const current = model();
        expect(Object.keys(current.header).sort()).toEqual(fixture.print.header);
        expect(Object.keys(current.lines[0]!).sort()).toEqual(fixture.print.lines);
        expect(Object.keys(current.charges[0]!).sort()).toEqual(fixture.print.charges);
        expect(Object.keys(current.payment_terms[0]!).sort()).toEqual(fixture.print.payment_terms);
    });

    test("every key that the web print reader needs exists in the fixture of the BE", () => {
        for (const part of ["header", "lines", "charges", "payment_terms"] as const) {
            for (const key of WEB_PRINT_READS[part]) expect(fixture.print[part], `${part}.${key}`).toContain(key);
        }
    });

    test("every key of the header, the lines, the charges, and the terms reaches the document", async () => {
        await printProposedPurchaseOrder(po(), { proposed: model(), split: null });
        const out = await html();
        // header: supplier_name, notes, po_date, expected_delivery_date, currency + exchange_rate, subtotal_amount, supplier_payable_amount
        expect(out).toContain("Supplier-BE-Nama");
        expect(out).toContain("Catatan-BE-77");
        expect(out).toContain("28");
        expect(out).toContain(formatExchangeRate(15432));
        expect(out).toContain(formatCurrencyAmount(1234, "USD"));
        expect(out).toContain(formatCurrencyAmount(1301, "USD"));
        // lines: item_name, unit, ordered_qty, unit_price, line_total
        expect(out).toContain("Item-BE-Nama");
        expect(out).toContain("UNIT-BE");
        expect(out).toContain("321");
        expect(out).toContain(formatUnitPrice(3.5, "USD"));
        expect(out).toContain(formatCurrencyAmount(1123.5, "USD"));
        // charges: label and amount; terms: percent_of_total, due_date, amount
        expect(out).toContain("Ongkos BE");
        expect(out).toContain(formatCurrencyAmount(7, "USD"));
        expect(out).toContain("100%");
        expect(out).toContain(formatCurrencyAmount(1301, "USD"));
    });

    test("line_slug links the line to the current PO line (SKU), and a charge keeps its category by label", async () => {
        await printProposedPurchaseOrder(po(), { proposed: model(), split: null });
        const out = await html();
        expect(out).toContain("SKU-CUR");
        expect(out).toContain("Freight Sekarang");
    });

    test("a NEW charge (no match on the current PO) prints its category from the proposed row", async () => {
        const proposed = model();
        proposed.charges.push({ label: "Potongan Baru", charge_type: "FIXED", percent_value: null, amount: 50, category_slug: "disc-baru", category_name: "Kategori-Baru-BE", treatment: "DISCOUNT", billed_by: "SUPPLIER" });
        await printProposedPurchaseOrder(po(), { proposed, split: null });
        const out = await html();
        expect(out).toContain("Kategori-Baru-BE");
        // A DISCOUNT row counts as the Discount line of the summary, not as Other Cost.
        expect(out).toMatch(/<th scope="row">Discount<\/th><td class="num">[^<]*50/);
    });

    test("an older stored row without the category keys keeps the current-PO fallback", async () => {
        const proposed = model();
        proposed.charges = [{ label: "Ongkos BE", charge_type: "FIXED", percent_value: null, amount: 7 }];
        await printProposedPurchaseOrder(po(), { proposed, split: null });
        expect(await html()).toContain("Freight Sekarang");
    });

    test("the IDR amounts of a foreign currency PO come from the amounts and the rate of the model", async () => {
        await printProposedPurchaseOrder(po(), { proposed: model(), split: null });
        const out = await html();
        expect(out).toContain("Total Amount (IDR)");
        expect(out).toContain((1301 * 15432).toLocaleString("id-ID"));
    });
});

describe("compare rows: formatCompareValue picks the style for every key of the BE (b)", () => {
    const idr = (key: string, value: number): string => formatCompareValue({ key }, value, "IDR");

    test("the fixture holds the four groups and no key twice", () => {
        expect([...new Set(fixture.compare.keys.map((row) => row.group))].sort()).toEqual(["CHARGE", "HEADER", "LINE", "TERM"]);
        const ids = fixture.compare.keys.map((row) => `${row.group}.${row.key}`);
        expect(new Set(ids).size).toBe(ids.length);
    });

    test.each([
        ["HEADER", "exchange_rate", 15432, formatExchangeRate(15432)],
        ["HEADER", "subtotal_amount", 95000000, formatCurrencyAmount(95000000, "IDR")],
        ["HEADER", "total_amount", 95000000, formatCurrencyAmount(95000000, "IDR")],
        ["HEADER", "supplier_payable_amount", 95000000, formatCurrencyAmount(95000000, "IDR")],
        ["LINE", "unit_price", 9500.5, formatUnitPrice(9500.5, "IDR")],
        ["LINE", "ordered_qty", 120.5, formatQuantity(120.5, 4)],
        ["LINE", "cancelled_qty", 20, formatQuantity(20, 4)],
        ["CHARGE", "charge_percent", 12.5, formatPercentText(12.5)],
        ["CHARGE", "charge_amount", 700000, formatCurrencyAmount(700000, "IDR")],
        ["TERM", "term_percent", 30, formatPercentText(30)],
        ["TERM", "term_amount", 6650000, formatCurrencyAmount(6650000, "IDR")],
    ] as const)("%s %s formats as its own style", (_group, key, value, expected) => {
        expect(idr(key, value)).toBe(expected);
    });

    test.each([
        ["po_date", "2026-12-28", formatCompareDate("2026-12-28")],
        ["expected_delivery_date", "2027-02-10", formatCompareDate("2027-02-10")],
        ["term_due_date", "2027-04-21", formatCompareDate("2027-04-21")],
        ["unit", "KG", "KG"],
        ["charge_label", "Ongkir", "Ongkir"],
        ["charge_type", "PERCENT", "PERCENT"],
        ["currency", "USD", "USD"],
        ["notes", "Catatan", "Catatan"],
        ["po_number", "POL20270110001", "POL20270110001"],
    ] as const)("the text key %s keeps its text or reads as a date", (key, value, expected) => {
        expect(formatCompareValue({ key }, value, "IDR")).toBe(expected);
    });

    test.each(["vat_exempt", "no_additional_charges"])("the flag %s reads Ya and Tidak", (key) => {
        expect(formatCompareValue({ key }, true, "IDR")).toBe("Ya");
        expect(formatCompareValue({ key }, false, "IDR")).toBe("Tidak");
    });

    test("every compare key of the BE fixture has a style case above (a new BE key fails here)", () => {
        const covered = new Set(["exchange_rate", "subtotal_amount", "total_amount", "supplier_payable_amount", "unit_price", "ordered_qty", "cancelled_qty", "charge_percent", "charge_amount", "term_percent", "term_amount"]);
        const textOrFlag = new Set(["po_number", "po_date", "expected_delivery_date", "currency", "vat_exempt", "no_additional_charges", "notes", "unit", "charge_label", "charge_type", "term_due_date"]);
        for (const { group, key } of fixture.compare.keys) expect(covered.has(key) || textOrFlag.has(key), `${group}.${key}`).toBe(true);
    });
});
