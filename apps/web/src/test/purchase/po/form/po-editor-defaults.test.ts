import { afterEach, describe, test, expect, vi } from "vitest";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import {
    buildDefaultValues, defaultLine, draftPoDate, itemQuantityText,lineMasterPrice, linkCurrencyMismatch, supplierCurrencyDefaults, unitOptionLabel,
} from "@/features/purchase/po/components/form/po-editor-defaults";
import { toPurchaseOrderRequest } from "@/features/purchase/po/components/form/po-form-payload";
import { buildPurchaseOrder, ITEM_KA06, ITEM_SHR10, UNIT_PCS, UNIT_ROLL } from "../fixtures";

const withExtras = (extras: NonNullable<ResponsePurchaseOrderDTO["item_extras"]>, patch: Partial<ResponsePurchaseOrderDTO> = {}): ResponsePurchaseOrderDTO => ({
    ...buildPurchaseOrder({ itemLines: [
        { slug: "poi-rm-a", qty: 80, price: 5, unitId: UNIT_PCS, unitName: "PCS", ratio: { n: "1", d: "1" } },
        { slug: "poi-rm-b", itemId: ITEM_KA06, sku: "KA-0.6MM", name: "Kawat 0.6", type: "RM", qty: 10, price: 5, unitId: UNIT_PCS, unitName: "PCS", ratio: { n: "1", d: "1" } },
    ] }),
    supplier_currency: undefined,
    item_extras: extras,
    ...patch,
} as ResponsePurchaseOrderDTO);

describe("buildDefaultValues reads the reason from item_extras (AC36)", () => {
    const extras = {
        "poi-rm-a": { manual_reason: "Sisa stok gudang kurang", wo_open_qty: 100 },
        "poi-rm-b": { manual_reason: null, wo_open_qty: null },
    };

    test("the stored reason and the open WO quantity are matched by item slug", () => {
        const values = buildDefaultValues(withExtras(extras));
        expect(values.items[0]).toMatchObject({ item_slug: "poi-rm-a", manual_reason: "Sisa stok gudang kurang", wo_open_qty: 100 });
        expect(values.items[1]).toMatchObject({ item_slug: "poi-rm-b", manual_reason: null, wo_open_qty: null });
    });

    test("item_extras wins over a reason on the item", () => {
        const initial = withExtras(extras);
        initial.items![0]!.manual_reason = "alasan lama";
        expect(buildDefaultValues(initial).items[0]!.manual_reason).toBe("Sisa stok gudang kurang");
    });

    test("without item_extras (old response or list) the item reason is the fallback", () => {
        const initial = withExtras(extras, { item_extras: null });
        initial.items![0]!.manual_reason = "alasan di item";
        const values = buildDefaultValues(initial);
        expect(values.items[0]!.manual_reason).toBe("alasan di item");
        expect(values.items[0]!.wo_open_qty).toBeNull();
        expect(buildDefaultValues(withExtras(extras, { item_extras: undefined })).items[0]!.wo_open_qty).toBeNull();
    });

    test("a notes-only edit still sends the stored reason (AC36 logic)", () => {
        const values = buildDefaultValues(withExtras(extras));
        values.items[0]!.notes = "catatan baris baru";
        const payload = toPurchaseOrderRequest(values, 1);
        expect(payload.items?.[0]).toMatchObject({ item_slug: "poi-rm-a", notes: "catatan baris baru", manual_reason: "Sisa stok gudang kurang" });
    });
});

describe("S4-1 line on items (BR6, BR18, AC7)", () => {
    const rollLine = () => buildPurchaseOrder({ itemLines: [{ slug: "poi-1", qty: 3, price: 100000 }] });

    test("a stored line loads its item and its line unit, and no RM slug", () => {
        const line = buildDefaultValues(rollLine()).items[0]!;
        expect(line).toMatchObject({ item_slug: "poi-1", item_id: ITEM_SHR10, unit_id: UNIT_ROLL, unit_name: "ROLL", ordered_qty: "3", unit_price: "100000" });
        expect(line).not.toHaveProperty("rm_slug");
        expect(line).not.toHaveProperty("paired_fg");
    });

    test("AC7: the save sends item_id and unit_id with the quantity and the price of the line unit", () => {
        const payload = toPurchaseOrderRequest(buildDefaultValues(rollLine()), 1);
        expect(payload.items?.[0]).toMatchObject({ item_slug: "poi-1", item_id: ITEM_SHR10, unit_id: UNIT_ROLL, ordered_qty: 3, unit_price: 100000 });
        expect(payload.items?.[0]).not.toHaveProperty("rm_slug");
    });

    test("a new line has no item and no unit yet", () => {
        expect(defaultLine()).toMatchObject({ item_id: "", unit_id: 0 });
    });

    test("AC7: 3 ROLL of 500 PCS reads '= 1.500' in the item unit; the Select shows 'ROLL (= 500 PCS)'", () => {
        expect(itemQuantityText(3, { n: "500", d: "1" })).toBe("1.500");
        expect(unitOptionLabel({ name: "ROLL", ratio: { n: "500", d: "1" } }, "PCS", false)).toBe("ROLL (= 500 PCS)");
        expect(unitOptionLabel({ name: "PCS", ratio: { n: "1", d: "1" } }, "PCS", true)).toBe("PCS");
    });

    test("AC26: a ratio with a fraction keeps its exact value in the label", () => {
        expect(unitOptionLabel({ name: "PACK", ratio: { n: "100", d: "3" } }, "KG", false)).toBe("PACK (= 33,3333 KG)");
        expect(itemQuantityText("abc", { n: "500", d: "1" })).toBeNull();
    });
});

describe("charge flags in the form", () => {
    test("defaults come from the PO and a new draft starts with both off", () => {
        const values = buildDefaultValues(withExtras({}, { no_additional_charges: true, vat_exempt: false }));
        expect(values.no_additional_charges).toBe(true);
        expect(values.vat_exempt).toBe(false);
        const fresh = buildDefaultValues();
        expect(fresh.no_additional_charges).toBe(false);
        expect(fresh.vat_exempt).toBe(false);
    });

    test("a charge keeps its treatment so the Non-PPN switch can see an INPUT_VAT charge", () => {
        const initial = withExtras({}, {
            charges: buildPurchaseOrder({ charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 11, amount: 11, treatment: "INPUT_VAT" }] }).charges,
        });
        expect(buildDefaultValues(initial).charges?.[0]).toMatchObject({ label: "PPN", treatment: "INPUT_VAT" });
    });

    test("AC11, BR7: the payload never carries a destination warehouse", () => {
        const payload = toPurchaseOrderRequest(buildDefaultValues(withExtras({})), 1);
        expect(payload).not.toHaveProperty("destination_warehouse_slug");
        expect(buildDefaultValues(withExtras({}))).not.toHaveProperty("destination_warehouse_slug");
    });

    test("the payload sends only the flags that changed against the stored ones", () => {
        const values = buildDefaultValues(withExtras({}));
        expect(toPurchaseOrderRequest(values, 1, { noAdditionalCharges: false, vatExempt: false })).not.toHaveProperty("no_additional_charges");
        const changed = toPurchaseOrderRequest({ ...values, no_additional_charges: true }, 1, { noAdditionalCharges: false, vatExempt: false });
        expect(changed).toMatchObject({ no_additional_charges: true });
        expect(changed).not.toHaveProperty("vat_exempt");
        const turnedOff = toPurchaseOrderRequest({ ...values, vat_exempt: false }, 1, { noAdditionalCharges: false, vatExempt: true });
        expect(turnedOff).toMatchObject({ vat_exempt: false });
    });

    test("a draft create (no stored value) sends a flag only when it is on", () => {
        const values = buildDefaultValues(withExtras({}));
        expect(toPurchaseOrderRequest({ ...values, vat_exempt: true })).toMatchObject({ vat_exempt: true });
        expect(toPurchaseOrderRequest(values)).not.toHaveProperty("vat_exempt");
    });
});

describe("master price per line by link currency (BR6, AC7, AC7a)", () => {
    const idrLink = { unit_price: 185000, currency: "IDR" as const, supplier_currency: "IDR" as const };
    // A supplier with default IDR whose link for this RM is in USD.
    const usdLinkOfIdrSupplier = { unit_price: 12.5, currency: "USD" as const, supplier_currency: "IDR" as const };

    test("AC7: a USD PO has no master price default for an IDR link", () => {
        expect(lineMasterPrice(idrLink, "USD")).toBeNull();
        expect(linkCurrencyMismatch(idrLink, "USD")).toBe(true);
    });

    test("AC7a: a USD PO fills the master price of a USD link of an IDR supplier", () => {
        expect(lineMasterPrice(usdLinkOfIdrSupplier, "USD")).toBe("12.5");
        expect(linkCurrencyMismatch(usdLinkOfIdrSupplier, "USD")).toBe(false);
    });

    test("the same link has no default in an IDR PO (compare per line, not per supplier)", () => {
        expect(lineMasterPrice(usdLinkOfIdrSupplier, "IDR")).toBeNull();
        expect(linkCurrencyMismatch(usdLinkOfIdrSupplier, "IDR")).toBe(true);
    });

    test("an IDR PO fills the master price of an IDR link", () => {
        expect(lineMasterPrice(idrLink, "IDR")).toBe("185000");
        expect(linkCurrencyMismatch(idrLink, "IDR")).toBe(false);
    });

    test("the link currency decides, the supplier currency never does (plan N6 removed)", () => {
        // Supplier default IDR, link in EUR: only a EUR PO gets the master price.
        const eurLink = { unit_price: 1250, currency: "EUR" as const, supplier_currency: "IDR" as const };
        expect(lineMasterPrice(eurLink, "EUR")).toBe("1250");
        expect(lineMasterPrice(eurLink, "IDR")).toBeNull();
        expect(linkCurrencyMismatch(eurLink, "IDR")).toBe(true);
    });

    test("a line without a loaded link has no mismatch and no default", () => {
        expect(lineMasterPrice(undefined, "USD")).toBeNull();
        expect(linkCurrencyMismatch(undefined, "USD")).toBe(false);
    });

    test("a non-finite master price gives no default", () => {
        expect(lineMasterPrice({ ...idrLink, unit_price: Number.NaN }, "IDR")).toBeNull();
    });
});

describe("new PO default currency (BR9)", () => {
    test("a new PO takes the supplier currency, also when its links are in another currency", () => {
        // Supplier default IDR with a USD link: the PO still starts in IDR; the line compare handles the link.
        expect(supplierCurrencyDefaults({ currency: "IDR" })).toEqual({ currency: "IDR", supplier_currency: "IDR" });
        expect(supplierCurrencyDefaults({ currency: "USD" })).toEqual({ currency: "USD", supplier_currency: "USD" });
    });

    test("a new draft has no currency before a supplier is picked", () => {
        const fresh = buildDefaultValues();
        expect(fresh.currency).toBeUndefined();
        expect(fresh.supplier_currency).toBeUndefined();
    });
});

describe("a new PO starts without fake values", () => {
    afterEach(() => {
        vi.useRealTimers();
        delete process.env.TZ;
    });

    test("a new line has an empty quantity and an empty price", () => {
        expect(defaultLine()).toMatchObject({ ordered_qty: "", unit_price: "" });
    });

    test("the defaults carry no PO date: the server sets it (po-date-lock BR1, BR2)", () => {
        expect(buildDefaultValues()).not.toHaveProperty("po_date");
        expect(buildDefaultValues(buildPurchaseOrder())).not.toHaveProperty("po_date");
    });

    test("the shown PO date of a new draft is the Asia/Jakarta day, not the UTC day", () => {
        process.env.TZ = "UTC";
        vi.useFakeTimers();
        vi.setSystemTime(new Date("2026-11-23T20:00:00Z"));
        expect(draftPoDate(undefined)).toBe("2026-11-24");
    });

    test("the shown PO date of a saved draft is its stored po_date", () => {
        const po = buildPurchaseOrder();
        po.po_date = new Date("2026-10-31T00:00:00.000Z");
        expect(draftPoDate(po)).toBe("2026-10-31");
    });
});
