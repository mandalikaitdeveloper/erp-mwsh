import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { printProposedPurchaseOrder, printPurchaseOrder, printPurchaseOrderPreview, type PoPreviewContext } from "@/features/purchase/po/components/po-print";
import type { PurchaseOrderArrivalSegmentsDTO, ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderRevisionPrintModelDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import { buildPurchaseOrder } from "./fixtures";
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
    poDate: "2026-12-28",
    ...over,
});

/** AC18: supplier HELICONIA (IDR), two lines of 5 pcs at Rp1,000, no charge. */
const twoLines = (over: Partial<PurchaseOrderFormValues> = {}): PurchaseOrderFormValues => ({
    ...buildDefaultValues(undefined),
    supplier_slug: "heliconia",
    currency: "IDR",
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

    test("prints the PO date the editor gives, because the form holds none (po-date-lock BR2)", async () => {
        await printPurchaseOrderPreview(twoLines(), context({ poDate: "2027-01-05" }));

        expect(await html()).toContain("5 Januari 2027");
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

const pendingPo = (over: Partial<ResponsePurchaseOrderDTO> = {}): ResponsePurchaseOrderDTO => ({
    ...buildPurchaseOrder({ status: "PENDING_APPROVAL" }),
    po_number: null,
    ...over,
});

const printModel = (over: { notes?: string; itemName?: string; supplierName?: string } = {}): PurchaseOrderRevisionPrintModelDTO => ({
    header: {
        po_date: "2026-12-28T00:00:00.000Z", expected_delivery_date: "2027-01-10T00:00:00.000Z", currency: "IDR", exchange_rate: 1,
        notes: over.notes ?? "Catatan usulan", supplier_name: over.supplierName ?? "Heliconia Supplier",
        subtotal_amount: 10000, supplier_payable_amount: 10000,
    },
    // The keys are the ones that the BE writes (`printModelOf`); po.cross-track-keys.test.ts holds the literal list.
    lines: [{ line_slug: "poi-1", item_name: over.itemName ?? "Rose Absolute", unit: "PCS", ordered_qty: "5.0000", cancelled_qty: 0, unit_price: "2000", line_total: 10000 }],
    charges: [],
    payment_terms: [{ percent_of_total: 100, due_date: "2027-01-30", amount: 10000 }],
});

describe("PO print item detail text (po-eta-lead-time BR9, AC18, AC19, AC26)", () => {
    beforeEach(() => {
        host.printHtmlInHost.mockClear();
        for (const name of ["NAME", "ADDRESS", "PHONE", "EMAIL"]) vi.stubEnv(`VITE_PO_PRINT_${name}`, "");
    });
    afterEach(() => vi.unstubAllEnvs());

    const segments = (arrival: string | null): PurchaseOrderArrivalSegmentsDTO => ({
        approval: { days: 7, source: "ORDER_DEADLINE" },
        payment_wait: { days: 3, source: "TERM_DUE" },
        production: arrival === null ? { days: null, source: null } : { days: 23, source: "HISTORY" },
        shipping: arrival === null ? { days: null, source: null } : { days: 16, source: "HISTORY" },
        total_days: arrival === null ? null : 49,
        estimated_arrival_date: arrival === null ? null : new Date(arrival),
    });
    const withArrival = (leadTime: number | null, arrivalSegments: PurchaseOrderArrivalSegmentsDTO | null): ResponsePurchaseOrderDTO => {
        const po = pendingPo({ items: buildPurchaseOrder({ status: "PENDING_APPROVAL", itemLines: [{ qty: 5, price: 2000 }] }).items });
        return { ...po, items: (po.items ?? []).map((item) => ({ ...item, estimated_arrival_date: new Date("2027-02-19T00:00:00.000Z"), lead_time_days: leadTime, arrival_segments: arrivalSegments })) };
    };
    const printed = async (po: ResponsePurchaseOrderDTO) => {
        await printPurchaseOrder(po);
        return html();
    };

    test("AC18: the text under the item name reads the detailed date only, with no LT text and no segment name", async () => {
        const out = await printed(withArrival(45, segments("2027-02-23T00:00:00.000Z")));
        expect(out).toContain("<small>23 Feb 2027</small>");
        expect(out).not.toContain("LT ");
        for (const name of ["Approval", "Menunggu Pembayaran", "Produksi", "Pengiriman", "Histori", "Batas Ordered", "Rinci"]) expect(out).not.toContain(name);
    });

    test("AC19: without a detailed date the text holds the global date and the lead time", async () => {
        const out = await printed(withArrival(45, segments(null)));
        expect(out).toContain("<small>19 Feb 2027 · LT 45 hari</small>");
        expect(out).toContain("<dt>Estimated Arrival Date</dt><dd>19 Februari 2027</dd>");
    });

    test("a line without master lead time and without segments prints the global date only", async () => {
        const out = await printed(withArrival(null, null));
        expect(out).toContain("<small>19 Feb 2027</small>");
        expect(out).not.toContain("LT ");
    });

    test("a line without any arrival date prints no date part", async () => {
        const po = withArrival(null, segments(null));
        const out = await printed({ ...po, items: po.items?.map((item) => ({ ...item, estimated_arrival_date: null })) });
        expect(out).not.toMatch(/<small>\d{2} \w{3} \d{4}/);
        expect(out).toContain("<dt>Estimated Arrival Date</dt><dd></dd>");
    });

    test("AC26: the header date is the one date of all lines, else blank", async () => {
        const po = withArrival(45, segments("2027-02-23T00:00:00.000Z"));
        const [first] = po.items ?? [];
        const both = (second: PurchaseOrderArrivalSegmentsDTO) => ({ ...po, items: [first!, { ...first!, slug: "poi-2", arrival_segments: second }] });

        expect(await printed(both(segments(null)))).toContain("<dt>Estimated Arrival Date</dt><dd></dd>");
        expect(await printed(both(segments("2027-02-23T00:00:00.000Z")))).toContain("<dt>Estimated Arrival Date</dt><dd>23 Februari 2027</dd>");
    });

    test.each([
        ["the detailed date", "2027-02-23T00:00:00.000Z", "<small>23 Feb 2027</small>", "23 Februari 2027"],
        ["the global date with its lead time", null, "<small>19 Feb 2027 · LT 45 hari</small>", "19 Februari 2027"],
    ] as const)("AC18: the revision print shows %s of the current line", async (_name, arrival, detail, header) => {
        const po = withArrival(45, segments(arrival));
        await printProposedPurchaseOrder({ ...po, items: po.items?.map((item) => ({ ...item, slug: "poi-1" })) }, { proposed: printModel(), split: null });

        const out = await html();
        expect(out).toContain(detail);
        expect(out).toContain(`<dt>Estimated Arrival Date</dt><dd>${header}</dd>`);
    });
});

describe("PO print number cell and proposed print (BR5, BR19, BR21, BR25, AC8)", () => {
    beforeEach(() => {
        host.printHtmlInHost.mockClear();
        for (const name of ["NAME", "ADDRESS", "PHONE", "EMAIL"]) vi.stubEnv(`VITE_PO_PRINT_${name}`, "");
    });
    afterEach(() => vi.unstubAllEnvs());

    test("AC8: a PO without a number prints Menunggu Persetujuan in the PO Number cell, and the number after the approve", async () => {
        await printPurchaseOrder(pendingPo());
        expect(await html()).toContain("<dt>PO Number</dt><dd>Menunggu Persetujuan</dd>");

        await printPurchaseOrder(pendingPo({ status: "ORDERED", po_number: "POL20270110001" }));
        const out = await html();
        expect(out).toContain("<dt>PO Number</dt><dd>POL20270110001</dd>");
        expect(out).not.toContain("Draft po-new");
    });

    test("BR19: Rev 2 prints the number with Rev 2, Rev 0 or no revision prints no Rev", async () => {
        await printPurchaseOrder(pendingPo({ status: "ORDERED", po_number: "POL20270110001", revision_no: 2 }));
        expect(await html()).toContain("<dt>PO Number</dt><dd>POL20270110001 Rev 2</dd>");

        await printPurchaseOrder(pendingPo({ status: "ORDERED", po_number: "POL20270110001", revision_no: 0 }));
        expect(await html()).not.toContain("Rev");

        await printPurchaseOrder(pendingPo({ status: "ORDERED", po_number: "POL20270110001" }));
        expect(await html()).not.toContain("Rev");
    });

    test("the signature boxes stay on the PO print", async () => {
        await printPurchaseOrder(pendingPo());
        const out = await html();
        for (const label of ["Sign of Director", "Sign of CSCO", "Sign of Purchaser"]) expect(out).toContain(label);
    });

    test("BR21: the proposed print shows Menunggu Persetujuan and Usulan Rev <n> under it, from the proposed state", async () => {
        const po = pendingPo({ status: "ORDERED", po_number: "POL20270110001", revision_no: 1 });
        await printProposedPurchaseOrder(po, { proposed: printModel(), split: null });

        const out = await html();
        expect(out).toContain("<dt>PO Number</dt><dd>Menunggu Persetujuan<small>Usulan Rev 2</small></dd>");
        expect(out).toContain("Rose Absolute");
        expect(out).toContain("Catatan usulan");
        expect(out).toContain("Heliconia Supplier");
        expect(out).toContain("Sign of CSCO");
        expect(out.match(/PURCHASE ORDER<\/h1>/g)).toHaveLength(1);
    });

    test("BR25: a proposed split prints two documents, PO A and PO B", async () => {
        const po = pendingPo({ status: "ORDERED", po_number: "POL20270110001", revision_no: 0 });
        const split = {
            lines: [], charges: [], terms_b_mode: "COPY_PATTERN" as const, terms_b: [],
            proposed_b: printModel({ itemName: "Jasmine B" }),
        };
        await printProposedPurchaseOrder(po, { proposed: printModel({ itemName: "Rose A" }), split });

        const out = await html();
        expect(out.match(/PURCHASE ORDER<\/h1>/g)).toHaveLength(2);
        expect(out).toContain("Usulan Rev 1 · PO A");
        expect(out).toContain("Usulan PO B");
        expect(out).toContain("Rose A");
        expect(out).toContain("Jasmine B");
        expect(out.match(/Sign of CSCO/g)).toHaveLength(2);
    });

    test("L595: every text of the proposed print is escaped, numbers too", async () => {
        const model = printModel({ notes: "<script>alert(1)</script>", itemName: "<img src=x>", supplierName: "A&B" });
        model.lines[0] = { ...model.lines[0]!, ordered_qty: "<b>5</b>", unit_price: "<i>1</i>" };
        model.payment_terms[0] = { ...model.payment_terms[0]!, percent_of_total: "<u>100</u>" };
        await printProposedPurchaseOrder(pendingPo({ po_number: "PO<1>", revision_no: 1 }), { proposed: model, split: null });

        const out = await html();
        expect(out).not.toContain("<script>alert(1)</script>");
        expect(out).not.toContain("<img src=x>");
        expect(out).not.toContain("<b>5</b>");
        expect(out).not.toContain("<u>100</u>");
        expect(out).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
        expect(out).toContain("&lt;img src=x&gt;");
        expect(out).toContain("A&amp;B");
    });

    test("L595: the label and the category keys of a proposed charge row are escaped (FS03)", async () => {
        const model = printModel();
        model.charges = [{
            label: "<b>label</b>", charge_type: "FIXED", percent_value: null, amount: 7,
            category_slug: "<s>slug</s>", category_name: "<img src=x>", treatment: "LANDED_COST", billed_by: "SUPPLIER",
        }];
        await printProposedPurchaseOrder(pendingPo({ po_number: "PO<1>", revision_no: 1 }), { proposed: model, split: null });

        const out = await html();
        expect(out).not.toContain("<img src=x>");
        expect(out).not.toContain("<b>label</b>");
        expect(out).toContain("&lt;img src=x&gt;");
        expect(out).toContain("&lt;b&gt;label&lt;/b&gt;");
    });

    test("the proposed print is a loader for the print host in the click task, and sends no request", () => {
        void printProposedPurchaseOrder(pendingPo(), { proposed: printModel(), split: null });
        expect(host.printHtmlInHost).toHaveBeenCalledTimes(1);
        expect(api.apiFetch).not.toHaveBeenCalled();
    });
});
