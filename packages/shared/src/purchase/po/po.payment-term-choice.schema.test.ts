// po-payment-term (docs/modules/purchase/po-payment-term/api.md → Contract changes): the record request names its target
// term and the remainder choice; the detail shows the stored choice and the creating payment of a term.
import { describe, expect, test } from "bun:test";
import { PurchaseOrderPaymentRemainderChoiceEnumSchema } from "../../enums.js";
import { PurchaseOrderPaymentResponseSchema, PurchaseOrderPaymentTermResponseSchema, RequestPurchaseOrderPaymentCreateSchema } from "./po.schema.js";

const request = {
    amount: "4000000", paid_on: "2027-01-02", expected_version: 3, idempotency_key: "8f14e45f-ceea-4e7a-9d3b-2f1c6d1a0b11",
    term_slug: "pot-1",
};
const payment = {
    slug: "pay-1", amount: 4_000_000, amount_idr: 4_000_000, paid_on: "2027-01-02", note: null, status: "ACTIVE", source: "MANUAL",
    term_index: null, created_by: "a@b.c", created_at: "2027-01-02T03:00:00.000Z", cancel_note: null, cancelled_by: null, cancelled_at: null,
};
const term = { slug: "pot-3", percent_of_total: 15, due_date: "2027-03-01", amount: 3_000_000, amount_idr: 3_000_000, status: "UNPAID", paid_at: null };

describe("record payment request (BR1, BR2, BR5, BR6)", () => {
    test("refuses a request without term_slug", () => {
        const { term_slug: _omit, ...withoutTarget } = request;
        expect(RequestPurchaseOrderPaymentCreateSchema.safeParse(withoutTarget).success).toBe(false);
    });

    test("refuses an unknown remainder_choice and an empty term_slug", () => {
        expect(RequestPurchaseOrderPaymentCreateSchema.safeParse({ ...request, remainder_choice: "SPLIT" }).success).toBe(false);
        expect(RequestPurchaseOrderPaymentCreateSchema.safeParse({ ...request, term_slug: "  " }).success).toBe(false);
    });

    test("parses KEEP without a due date and MOVE with new_term_due_date", () => {
        expect(RequestPurchaseOrderPaymentCreateSchema.parse({ ...request, remainder_choice: "KEEP" }).remainder_choice).toBe("KEEP");
        const moved = RequestPurchaseOrderPaymentCreateSchema.parse({ ...request, remainder_choice: "MOVE", new_term_due_date: "2027-03-01" });
        expect(moved.remainder_choice).toBe("MOVE");
        expect(moved.new_term_due_date).toBeInstanceOf(Date);
    });

    test("leaves remainder_choice absent when the client sends none (the server reads KEEP)", () => {
        expect(RequestPurchaseOrderPaymentCreateSchema.parse(request).remainder_choice).toBeUndefined();
    });
});

describe("detail fields (BR6, BR7, BR8, BR10; additive, H06)", () => {
    test("a payment parses with and without remainder_choice, and with null", () => {
        expect(PurchaseOrderPaymentResponseSchema.safeParse(payment).success).toBe(true);
        expect(PurchaseOrderPaymentResponseSchema.safeParse({ ...payment, remainder_choice: null }).success).toBe(true);
        expect(PurchaseOrderPaymentResponseSchema.safeParse({ ...payment, remainder_choice: "MOVE" }).success).toBe(true);
        expect(PurchaseOrderPaymentResponseSchema.safeParse({ ...payment, remainder_choice: "OTHER" }).success).toBe(false);
    });

    test("a term parses with and without created_by_payment_slug", () => {
        expect(PurchaseOrderPaymentTermResponseSchema.safeParse(term).success).toBe(true);
        expect(PurchaseOrderPaymentTermResponseSchema.safeParse({ ...term, created_by_payment_slug: null }).success).toBe(true);
        expect(PurchaseOrderPaymentTermResponseSchema.safeParse({ ...term, created_by_payment_slug: "pay-1" }).success).toBe(true);
    });

    test("the choice enum mirrors the Prisma enum", () => {
        expect(PurchaseOrderPaymentRemainderChoiceEnumSchema.options).toEqual(["KEEP", "MOVE"]);
    });
});
