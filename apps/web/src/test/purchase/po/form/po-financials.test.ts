import { describe, expect, test } from "vitest";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import {
    PoFinancialsFormSchema,
    financialsDefaults,
    isFinancialsSaved,
    needsFinancialsForm,
    toFinancialsRequest,
} from "@/features/purchase/po/components/form/po-financials";
import { buildPurchaseOrder } from "../fixtures";

const NO_FLAGS = { noAdditionalCharges: false, vatExempt: false };
const ongkir = { label: "Ongkir", charge_type: "FIXED" as const, percent_value: null, amount: 5000, category: { slug: "ongkir", name: "Ongkos kirim" } };
const term = (percent_of_total: number, due_date: string) => ({ percent_of_total, due_date });

describe("needsFinancialsForm (BR3, A1): the form opens only when charges, terms, and both flags are all unset", () => {
    test("a draft with nothing set needs the form (AC4)", () => {
        expect(needsFinancialsForm(buildPurchaseOrder())).toBe(true);
    });

    test.each([
        ["a term", buildPurchaseOrder({ payment_terms: [term(100, "2026-12-21")] })],
        ["a charge", buildPurchaseOrder({ charges: [ongkir] })],
        ["the flag Tanpa biaya tambahan", { ...buildPurchaseOrder(), no_additional_charges: true }],
        ["the flag Non-PPN", { ...buildPurchaseOrder(), vat_exempt: true }],
    ] as [string, ResponsePurchaseOrderDTO][])("%s set: the recap opens at once (AC7)", (_label, po) => {
        expect(needsFinancialsForm(po)).toBe(false);
    });
});

describe("financialsDefaults reads the saved values of the draft", () => {
    test("a draft with a charge, two terms, and a flag fills the form", () => {
        const po = { ...buildPurchaseOrder({ charges: [ongkir], payment_terms: [term(50, "2026-12-21"), term(50, "2027-01-13")] }), vat_exempt: true };
        const values = financialsDefaults(po);
        expect(values.charges).toEqual([expect.objectContaining({ label: "Ongkir", charge_type: "FIXED", fixed_amount: "5000", category_slug: "ongkir" })]);
        expect(values.payment_terms?.map((item) => item.percent_of_total)).toEqual(["50", "50"]);
        expect(values.vat_exempt).toBe(true);
        expect(values.no_additional_charges).toBe(false);
    });

    test("an empty draft fills empty lists and off flags", () => {
        expect(financialsDefaults(buildPurchaseOrder())).toEqual({ charges: [], payment_terms: [], no_additional_charges: false, vat_exempt: false });
    });
});

describe("PoFinancialsFormSchema (AC5, AC10)", () => {
    test("an empty form is valid", () => {
        expect(PoFinancialsFormSchema.safeParse({ charges: [], payment_terms: [], no_additional_charges: false, vat_exempt: false }).success).toBe(true);
    });

    test("terms that total 90% are refused with a message on the terms", () => {
        const result = PoFinancialsFormSchema.safeParse({ charges: [], payment_terms: [{ percent_of_total: "90", due_date: "2026-12-21" }] });
        expect(result.success).toBe(false);
        if (!result.success) expect(result.error.issues[0]).toMatchObject({ path: ["payment_terms"], message: "Total persentase termin pembayaran harus tepat 100%" });
    });

    test("terms that total 100% are valid", () => {
        expect(PoFinancialsFormSchema.safeParse({ payment_terms: [{ percent_of_total: "40", due_date: "2026-12-21" }, { percent_of_total: "60", due_date: "2027-01-13" }] }).success).toBe(true);
    });
});

describe("toFinancialsRequest builds the PATCH body (BR4)", () => {
    test("an empty form sends empty lists and the version, and no flag", () => {
        expect(toFinancialsRequest({ charges: [], payment_terms: [] }, 4, NO_FLAGS)).toEqual({ expected_version: 4, charges: [], payment_terms: [] });
    });

    test("a fixed charge and two terms become numbers and dates; a term slug is dropped", () => {
        const body = toFinancialsRequest({
            charges: [{ label: "Ongkir", charge_type: "FIXED", percent_value: "", fixed_amount: "5000", category_slug: "ongkir" }],
            payment_terms: [{ slug: "pot-0", percent_of_total: "50", due_date: "2026-12-21" }, { percent_of_total: "50", due_date: "2027-01-13" }],
        }, 7, NO_FLAGS);
        expect(body).toEqual({
            expected_version: 7,
            charges: [{ label: "Ongkir", charge_type: "FIXED", fixed_amount: 5000, category_slug: "ongkir" }],
            payment_terms: [{ percent_of_total: 50, due_date: new Date("2026-12-21") }, { percent_of_total: 50, due_date: new Date("2027-01-13") }],
        });
    });

    test("a percent charge becomes a number with its percent field, and a fixed amount beside it is refused (review F2)", () => {
        expect(toFinancialsRequest({ charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: "11", fixed_amount: "", category_slug: "ppn" }] }, 2, NO_FLAGS).charges)
            .toEqual([{ label: "PPN", charge_type: "PERCENT", percent_value: 11, category_slug: "ppn" }]);
        expect(() => toFinancialsRequest({ charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: "11", fixed_amount: "500", category_slug: "ppn" }] }, 2, NO_FLAGS))
            .toThrow("charges.0: Field biaya tidak aktif harus kosong");
    });

    test("only a flag that changed is sent (BR14)", () => {
        expect(toFinancialsRequest({ no_additional_charges: true, vat_exempt: false }, 2, NO_FLAGS)).toMatchObject({ no_additional_charges: true });
        expect(toFinancialsRequest({ no_additional_charges: true, vat_exempt: false }, 2, NO_FLAGS)).not.toHaveProperty("vat_exempt");
        expect(toFinancialsRequest({ vat_exempt: true }, 2, { noAdditionalCharges: false, vatExempt: true })).not.toHaveProperty("vat_exempt");
    });

    test("a text that is not a number is refused before the request", () => {
        expect(() => toFinancialsRequest({ payment_terms: [{ percent_of_total: "abc", due_date: "2026-12-21" }] }, 1, NO_FLAGS)).toThrow("payment_terms.0.percent_of_total: Masukkan angka valid");
        expect(() => toFinancialsRequest({ charges: [{ label: "Ongkir", charge_type: "FIXED", percent_value: "", fixed_amount: "", category_slug: "ongkir" }] }, 1, NO_FLAGS)).toThrow("charges.0: Masukkan angka valid");
    });
});

describe("isFinancialsSaved: the check after a lost PATCH answer (BR8, AC13)", () => {
    const FLAGS = { noAdditionalCharges: false, vatExempt: true };
    const sent = toFinancialsRequest({
        charges: [{ label: "Ongkir", charge_type: "FIXED", percent_value: "", fixed_amount: "5000", category_slug: "ongkir" }],
        payment_terms: [{ percent_of_total: "100", due_date: "2026-12-21" }],
        vat_exempt: true,
    }, 3, NO_FLAGS);
    const saved = (version: number, patch: Partial<ResponsePurchaseOrderDTO> = {}): ResponsePurchaseOrderDTO => ({
        ...buildPurchaseOrder({ charges: [ongkir], payment_terms: [term(100, "2026-12-21T00:00:00.000Z")] }), version, vat_exempt: true, ...patch,
    });

    test("a newer version with the same values counts as saved", () => {
        expect(isFinancialsSaved(saved(4), sent, FLAGS)).toBe(true);
    });

    test("the old version means the save did not happen", () => {
        expect(isFinancialsSaved(saved(3), sent, FLAGS)).toBe(false);
    });

    test("a newer version with other terms is not our save", () => {
        expect(isFinancialsSaved({ ...saved(4), payment_terms: buildPurchaseOrder({ payment_terms: [term(50, "2026-12-21T00:00:00.000Z"), term(50, "2027-01-13T00:00:00.000Z")] }).payment_terms }, sent, FLAGS)).toBe(false);
    });

    test("a newer version with another charge amount is not our save", () => {
        expect(isFinancialsSaved({ ...saved(4), charges: buildPurchaseOrder({ charges: [{ ...ongkir, amount: 9000 }] }).charges }, sent, FLAGS)).toBe(false);
    });

    test("a newer version with another flag that the request sent is not our save", () => {
        expect(isFinancialsSaved(saved(4, { vat_exempt: false }), sent, FLAGS)).toBe(false);
    });

    test("a flag that the request left out still has to equal the form value (review F1)", () => {
        // The form says "Tanpa biaya tambahan" is off and the request omitted it (unchanged). Another buyer turned it on meanwhile.
        expect(sent).not.toHaveProperty("no_additional_charges");
        expect(isFinancialsSaved(saved(4, { no_additional_charges: true }), sent, FLAGS)).toBe(false);
        expect(isFinancialsSaved(saved(4, { no_additional_charges: false }), sent, FLAGS)).toBe(true);
    });
});
