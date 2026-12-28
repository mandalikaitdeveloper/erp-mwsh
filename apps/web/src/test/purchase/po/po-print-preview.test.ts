import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { printPurchaseOrderPreview, type PoPreviewContext } from "@/features/purchase/po/components/po-print";
import { buildDefaultValues, defaultLine } from "@/features/purchase/po/components/form/po-editor-defaults";
import type { PurchaseOrderFormValues } from "@/features/purchase/po/components/form/po.form.schema";

vi.mock("@/lib/brand", () => ({ brand: { name: "Brand Uji" } }));
const host = vi.hoisted(() => ({ printHtmlInHost: vi.fn(async (_load: () => Promise<string>) => undefined) }));
vi.mock("@/lib/utils/print-host", () => ({ printHtmlInHost: host.printHtmlInHost }));
const api = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/api", () => ({ apiFetch: api.apiFetch, ApiClientError: class extends Error {} }));

const ITEM_A = "00000000-0000-4000-8000-0000000000a1";
const ITEM_B = "00000000-0000-4000-8000-0000000000a2";

const context = (over: Partial<PoPreviewContext> = {}): PoPreviewContext => ({
    supplier: { code: "HELICONIA", name: "Heliconia Supplier" },
    itemLabels: new Map([[ITEM_A, "RM-A - Rose Absolute"], [ITEM_B, "RM-B - Jasmine <b>"]]),
    chargeMasters: new Map(),
    unsaved: true,
    ...over,
});

/** AC18: supplier HELICONIA (IDR), two lines of 5 pcs at Rp1,000, no charge. */
const twoLines = (over: Partial<PurchaseOrderFormValues> = {}): PurchaseOrderFormValues => ({
    ...buildDefaultValues(undefined),
    supplier_slug: "heliconia",
    currency: "IDR",
    po_date: "2026-12-28",
    items: [
        { ...defaultLine(), item_id: ITEM_A, unit_id: 1, unit_name: "PCS", ordered_qty: "5", unit_price: "1000" },
        { ...defaultLine(), item_id: ITEM_B, unit_id: 1, unit_name: "PCS", ordered_qty: "5", unit_price: "1000" },
    ],
    ...over,
});

const html = async (): Promise<string> => host.printHtmlInHost.mock.lastCall?.[0]() ?? "";

describe("PO print preview (BR15, AC18)", () => {
    beforeEach(() => {
        host.printHtmlInHost.mockClear();
        api.apiFetch.mockClear();
        for (const name of ["NAME", "ADDRESS", "PHONE", "EMAIL"]) vi.stubEnv(`VITE_PO_PRINT_${name}`, "");
    });
    afterEach(() => vi.unstubAllEnvs());

    test("an unsaved form prints Draf, Belum disimpan, subtotal Rp10.000, and an empty PO number, with no request", async () => {
        await printPurchaseOrderPreview(twoLines(), context());

        const out = await html();
        expect(out).toContain("<small>Draf</small>");
        expect(out).toContain("Belum disimpan");
        expect(out).toMatch(/<th scope="row">Subtotal<\/th><td class="num">Rp10\.000<\/td>/);
        expect(out).toMatch(/<th scope="row">Total Amount<\/th><td class="num">Rp10\.000<\/td>/);
        expect(out).toContain("<dt>PO Number</dt><dd></dd>");
        expect(out).not.toContain("Draft heliconia");
        expect(out).toContain("HELICONIA");
        expect(out).toContain("RM-A");
        expect(api.apiFetch).not.toHaveBeenCalled();
    });

    test("a saved form without changes carries no Belum disimpan", async () => {
        await printPurchaseOrderPreview(twoLines(), context({ unsaved: false }));

        const out = await html();
        expect(out).toContain("<small>Draf</small>");
        expect(out).not.toContain("Belum disimpan");
        expect(out).toContain("Rp10.000");
    });

    test("escapes user text in every field of the preview", async () => {
        const values = twoLines({ notes: "<script>alert(1)</script>" });
        await printPurchaseOrderPreview(values, context({ supplier: { code: "S<1>", name: "A&B" } }));

        const out = await html();
        expect(out).not.toContain("<script>alert(1)</script>");
        expect(out).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
        expect(out).toContain("A&amp;B");
        expect(out).toContain("Jasmine &lt;b&gt;");
        expect(out).not.toContain("Jasmine <b>");
    });

    test("an empty draft prints without a crash: no lines, empty quantity and price show blank", async () => {
        await printPurchaseOrderPreview({ ...twoLines(), items: [] }, context({ supplier: undefined }));
        expect(await html()).toContain("Belum ada baris PO.");

        await printPurchaseOrderPreview({ ...twoLines(), items: [{ ...defaultLine(), item_id: ITEM_A, unit_id: 1, unit_name: "PCS" }] }, context());
        const out = await html();
        expect(out).toContain("RM-A");
        expect(out).toMatch(/<th scope="row">Subtotal<\/th><td class="num">Rp0<\/td>/);
    });

    test("a percent charge follows the preview mirror: PPN on the net goods", async () => {
        const values = twoLines({ charges: [{ label: "PPN 11%", charge_type: "PERCENT", percent_value: "10", fixed_amount: "", category_slug: "ppn" }] });
        await printPurchaseOrderPreview(values, context({ chargeMasters: new Map([["ppn", { name: "PPN", treatment: "INPUT_VAT", billed_by: "SUPPLIER" }]]) }));

        const out = await html();
        expect(out).toMatch(/<th scope="row">PPN<\/th><td class="num">Rp1\.000<\/td>/);
        expect(out).toMatch(/<th scope="row">Total Amount<\/th><td class="num">Rp11\.000<\/td>/);
    });

    test("the loader hands the HTML to the print host in the click task, before any await", () => {
        void printPurchaseOrderPreview(twoLines(), context());
        expect(host.printHtmlInHost).toHaveBeenCalledTimes(1);
    });
});
