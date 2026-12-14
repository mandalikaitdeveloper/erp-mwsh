import { z } from "zod";
import {
    RequestPurchaseOrderFinancialsSchema,
    type RequestPurchaseOrderFinancialsDTO,
    type ResponsePurchaseOrderDTO,
} from "@erp/shared/purchase/po/po.schema";
import { toChangedFlags, type PoChargeFlags } from "@/features/purchase/po/po-flags";
import { buildDefaultValues } from "./po-editor-defaults";
import { toChargeRequests, toPaymentTermRequests } from "./po-form-payload";
import {
    PurchaseOrderFormChargeSchema,
    PurchaseOrderFormPaymentTermSchema,
    refineTermsTotal,
    type PoFinancialsFormValues,
} from "./po.form.schema";

/** Form of the financials sheet. Every field may stay empty (BR2, BR3); given terms must total 100% (BR7). */
export const PoFinancialsFormSchema = z.object({
    charges: z.array(PurchaseOrderFormChargeSchema).max(20).optional(),
    payment_terms: z.array(PurchaseOrderFormPaymentTermSchema).max(20).optional(),
    no_additional_charges: z.boolean().optional(),
    vat_exempt: z.boolean().optional(),
}).superRefine((value, ctx) => refineTermsTotal(value.payment_terms, ctx));

/** The saved charges, terms, and flags of the draft, as the sheet starts. */
export function financialsDefaults(po: ResponsePurchaseOrderDTO): PoFinancialsFormValues {
    const values = buildDefaultValues(po);
    return {
        charges: values.charges ?? [],
        payment_terms: values.payment_terms ?? [],
        no_additional_charges: values.no_additional_charges ?? false,
        vat_exempt: values.vat_exempt ?? false,
    };
}

/** A1: "Ajukan Persetujuan" opens the sheet only when charges, terms, and both flags are all unset. UX only; the server gate decides. */
export function needsFinancialsForm(po: ResponsePurchaseOrderDTO): boolean {
    return (po.charges ?? []).length === 0
        && (po.payment_terms ?? []).length === 0
        && po.no_additional_charges !== true
        && po.vat_exempt !== true;
}

/**
 * The PATCH body (BR4). The lists are always sent, empty or not, so the call sets absolute values and a repeat is safe (BR8).
 * `storedFlags` are the flags of the draft as loaded: only a flag the user changed is sent (BR14).
 */
export function toFinancialsRequest(values: PoFinancialsFormValues, expectedVersion: number, storedFlags: PoChargeFlags): RequestPurchaseOrderFinancialsDTO {
    const payment_terms = toPaymentTermRequests(values.payment_terms);
    const charges = toChargeRequests(values.charges);
    return RequestPurchaseOrderFinancialsSchema.parse({
        expected_version: expectedVersion,
        charges: charges ?? [],
        payment_terms: payment_terms ?? [],
        ...toChangedFlags(storedFlags, { noAdditionalCharges: values.no_additional_charges === true, vatExempt: values.vat_exempt === true }),
    });
}

const day = (value: Date | string): string => new Date(value).toISOString().slice(0, 10);

/**
 * BR8, AC13: after a lost PATCH answer, the refetched draft proves the save when its version moved past the sent one and its
 * charges and terms equal the request. Both flags must equal the form values `flags`, also the flag that the request left out
 * because it did not change. Any other state is not our save.
 */
export function isFinancialsSaved(fresh: ResponsePurchaseOrderDTO, sent: RequestPurchaseOrderFinancialsDTO, flags: PoChargeFlags): boolean {
    if (fresh.version <= sent.expected_version) return false;
    const freshCharges = (fresh.charges ?? []).map((charge) => [charge.label, charge.charge_type, charge.charge_type === "PERCENT" ? charge.percent_value : charge.amount, charge.category.slug]);
    const sentCharges = (sent.charges ?? []).map((charge) => [charge.label, charge.charge_type, charge.charge_type === "PERCENT" ? charge.percent_value : charge.fixed_amount, charge.category_slug]);
    const freshTerms = (fresh.payment_terms ?? []).map((term) => [Number(term.percent_of_total), day(term.due_date)]);
    const sentTerms = (sent.payment_terms ?? []).map((term) => [Number(term.percent_of_total), day(term.due_date)]);
    if (JSON.stringify(freshCharges) !== JSON.stringify(sentCharges) || JSON.stringify(freshTerms) !== JSON.stringify(sentTerms)) return false;
    return (fresh.no_additional_charges === true) === flags.noAdditionalCharges && (fresh.vat_exempt === true) === flags.vatExempt;
}
