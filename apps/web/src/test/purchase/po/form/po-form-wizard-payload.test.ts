import { describe, expect, test } from "vitest";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { buildDefaultValues, defaultLine } from "@/features/purchase/po/components/form/po-editor-defaults";
import { toPurchaseOrderRequest } from "@/features/purchase/po/components/form/po-form-payload";
import { buildPurchaseOrder, rmItemOption, rmLineSeed } from "../fixtures";

const ongkir = { label: "Ongkir", charge_type: "FIXED" as const, percent_value: null, amount: 5000, category: { slug: "ongkir", name: "Ongkos kirim" } };

/** BR9, AC14: the wizard has no step for charges and terms, so a save must send the stored ones again unchanged. */
describe("a wizard save keeps the stored charges, terms, and flags", () => {
    const draft = (source: ResponsePurchaseOrderDTO["source"]): ResponsePurchaseOrderDTO => ({
        ...buildPurchaseOrder({
            itemLines: [rmLineSeed("rm-a", 100, 5)],
            charges: [ongkir],
            payment_terms: [{ percent_of_total: 40, due_date: "2026-12-21T00:00:00.000Z" }, { percent_of_total: 60, due_date: "2027-01-13T00:00:00.000Z" }],
        }),
        source,
        vat_exempt: true,
        version: 3,
    });

    test.each([["a manual draft", "MANUAL"], ["a WO draft", "FORECAST_WORK_ORDER"]] as const)("%s: a quantity change sends the same charge and terms, and omits the unchanged flag", (_label, source) => {
        const initial = draft(source);
        const values = buildDefaultValues(initial);
        values.items[0]!.ordered_qty = "200";
        const body = toPurchaseOrderRequest(values, initial.version, { noAdditionalCharges: initial.no_additional_charges, vatExempt: initial.vat_exempt });
        expect(body.charges).toEqual([{ label: "Ongkir", charge_type: "FIXED", fixed_amount: 5000, category_slug: "ongkir" }]);
        expect(body.payment_terms).toEqual([{ percent_of_total: 40, due_date: new Date("2026-12-21") }, { percent_of_total: 60, due_date: new Date("2027-01-13") }]);
        expect(body).not.toHaveProperty("vat_exempt");
        expect(body).not.toHaveProperty("no_additional_charges");
        expect(body.items?.[0]?.ordered_qty).toBe(200);
    });

    test.each([["a create", undefined], ["a replace", 3]] as const)("%s payload carries no po_date (po-date-lock BR1, BR2)", (_label, version) => {
        const body = toPurchaseOrderRequest(buildDefaultValues(version === undefined ? undefined : draft("MANUAL")), version);
        expect(body).not.toHaveProperty("po_date");
    });

    test("a new manual draft sends no charge, no term, and no flag (AC2)", () => {
        const values = buildDefaultValues();
        values.supplier_slug = "sup-a";
        const rmA = rmItemOption("rm-a");
        values.items = [{ ...defaultLine(), item_id: rmA.item_id, unit_id: rmA.unit.id, ordered_qty: "10", unit_price: "5" }];
        const body = toPurchaseOrderRequest(values);
        expect(body.charges).toEqual([]);
        expect(body.payment_terms).toEqual([]);
        expect(body).not.toHaveProperty("vat_exempt");
        expect(body).not.toHaveProperty("no_additional_charges");
    });
});
