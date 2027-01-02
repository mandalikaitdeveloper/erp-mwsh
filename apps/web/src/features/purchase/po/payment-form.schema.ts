import { z } from "zod";
import { PurchaseOrderPaymentRemainderChoiceEnumSchema, type PurchaseOrderPaymentRemainderChoiceDTO } from "@erp/shared";
import {
    RequestPurchaseOrderPaymentCancelSchema,
    RequestPurchaseOrderPaymentCreateSchema,
    type RequestPurchaseOrderPaymentCreateDTO,
} from "@erp/shared/purchase/po/po.schema";

const AMOUNT_MESSAGE = "Nominal pembayaran harus lebih dari 0 dengan maksimal 2 angka di belakang koma";

/** The calendar day of Asia/Jakarta as `YYYY-MM-DD` (the default and the upper bound of `Tanggal Bayar`). */
export const todayInJakarta = (now: Date = new Date()): string =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

/**
 * Reads the amount as an Indonesian user types it: `.` groups thousands, `,` starts the decimals. Returns the decimal
 * string for the wire (at most 2 decimals, above 0) or `null`. UX only: the server validates the same rule (FA01).
 */
export function parsePaymentAmount(text: string): string | null {
    const value = text.trim();
    if (value === "") return null;
    let decimal: string;
    if (value.includes(",")) decimal = /^\d{1,3}(\.\d{3})*,\d{1,2}$|^\d+,\d{1,2}$/.test(value) ? value.replace(/\./g, "").replace(",", ".") : "";
    else if (/^\d{1,3}(\.\d{3})+$/.test(value)) decimal = value.replace(/\./g, "");
    else decimal = /^\d+(\.\d{1,2})?$/.test(value) ? value : "";
    return /[1-9]/.test(decimal) ? decimal : null;
}

/** A12: the lower bound of `Tanggal Bayar` is the Asia/Jakarta day the PO was created in ERP (not `po_date`). */
export const poCreatedDayInJakarta = (createdAt: Date | string): string => todayInJakarta(new Date(createdAt));

type DueDateInput = { amount: string; paid_on: string; remainder_choice: PurchaseOrderPaymentRemainderChoiceDTO };

// The form keeps the wire field names. `amount` is text here, `note` is always a string. `term_slug` is not a form value:
// the dialog derives the target term from the loaded PO.
// `minPaidOn` is the creation day of the PO (`YYYY-MM-DD`), or `null` when it is unknown.
// `needsDueDate` says whether the values send a remainder to a term that does not exist yet (po-payment-term BR6).
export const createPaymentFormSchema = (minPaidOn: string | null, needsDueDate: (values: DueDateInput) => boolean = () => false) => RequestPurchaseOrderPaymentCreateSchema
    .omit({ expected_version: true, idempotency_key: true, term_slug: true })
    .extend({
        amount: z.string().trim().min(1, "Nominal wajib diisi"),
        paid_on: z.string().min(1, "Tanggal bayar wajib diisi"),
        note: z.string().trim().max(500, "Catatan pembayaran maksimal 500 karakter"),
        remainder_choice: PurchaseOrderPaymentRemainderChoiceEnumSchema,
        new_term_due_date: z.string().optional(),
    })
    .superRefine((value, ctx) => {
        if (value.amount !== "" && parsePaymentAmount(value.amount) === null) ctx.addIssue({ code: "custom", path: ["amount"], message: AMOUNT_MESSAGE });
        if (value.paid_on !== "" && value.paid_on > todayInJakarta()) ctx.addIssue({ code: "custom", path: ["paid_on"], message: "Tanggal bayar tidak boleh setelah hari ini" });
        else if (value.paid_on !== "" && minPaidOn !== null && value.paid_on < minPaidOn) ctx.addIssue({ code: "custom", path: ["paid_on"], message: "Tanggal bayar tidak boleh sebelum PO dibuat" });
        if (!needsDueDate(value)) return;
        if (!value.new_term_due_date) ctx.addIssue({ code: "custom", path: ["new_term_due_date"], message: "Jatuh tempo termin baru wajib diisi" });
        else if (value.new_term_due_date < value.paid_on) ctx.addIssue({ code: "custom", path: ["new_term_due_date"], message: "Jatuh tempo termin baru tidak boleh sebelum tanggal bayar" });
    });
export type PaymentFormValues = z.input<ReturnType<typeof createPaymentFormSchema>>;

/** What the dialog derived from the loaded PO for this amount (po-payment-term BR1, BR5, BR6). */
export type PaymentRequestTarget = { termSlug: string; asksChoice: boolean; needsDueDate: boolean };

/** The wire body without the key: the outcome layer adds the idempotency key. The server computes the allocation (AB1). */
export function toPaymentRequest(values: PaymentFormValues, expectedVersion: number, target: PaymentRequestTarget): Omit<RequestPurchaseOrderPaymentCreateDTO, "idempotency_key"> {
    const amount = parsePaymentAmount(values.amount);
    if (amount === null) throw new RangeError("amount is not a valid payment amount");
    const note = (values.note ?? "").trim();
    const choice = target.asksChoice ? values.remainder_choice : "KEEP";
    const dueDate = choice === "MOVE" && target.needsDueDate ? values.new_term_due_date : undefined;
    return {
        amount, paid_on: String(values.paid_on), ...(note === "" ? {} : { note }), expected_version: expectedVersion,
        term_slug: target.termSlug, remainder_choice: choice, ...(dueDate ? { new_term_due_date: dueDate } : {}),
    };
}

export const CancelPaymentFormSchema = RequestPurchaseOrderPaymentCancelSchema.omit({ expected_version: true, idempotency_key: true });
export type CancelPaymentFormValues = z.input<typeof CancelPaymentFormSchema>;
