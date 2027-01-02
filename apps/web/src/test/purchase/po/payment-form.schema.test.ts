import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { CancelPaymentFormSchema, createPaymentFormSchema, parsePaymentAmount, toPaymentRequest, todayInJakarta } from "@/features/purchase/po/payment-form.schema";

const PaymentFormSchema = createPaymentFormSchema("2027-03-01");

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2027-03-05T20:30:00.000Z")); });
afterEach(() => vi.useRealTimers());

describe("parsePaymentAmount", () => {
    test.each([
        ["2000", "2000"],
        ["2.400", "2400"],
        ["2.400.000", "2400000"],
        ["2.400,50", "2400.50"],
        ["600,5", "600.5"],
        ["3000.01", "3000.01"],
        [" 1.000 ", "1000"],
    ])("reads %s as %s", (text, expected) => expect(parsePaymentAmount(text)).toBe(expected));

    test.each(["", "0", "0,00", "-5", "abc", "1,234", "1.5.5", "12,3,4"])("refuses %s", (text) => expect(parsePaymentAmount(text)).toBeNull());
});

describe("todayInJakarta", () => {
    test("reads the calendar day of Asia/Jakarta, not of UTC", () => {
        expect(todayInJakarta()).toBe("2027-03-06");
    });
});

describe("PaymentFormSchema", () => {
    const valid = { amount: "2.000", paid_on: "2027-03-06", note: "", remainder_choice: "KEEP" as const };

    test("accepts an amount, a date up to today, and an empty note", () => {
        expect(PaymentFormSchema.safeParse(valid).success).toBe(true);
    });

    test("names the field of each problem in Indonesian", () => {
        const result = PaymentFormSchema.safeParse({ amount: "0", paid_on: "2027-03-07", note: "x".repeat(501), remainder_choice: "KEEP" });
        expect(result.success).toBe(false);
        const messages = Object.fromEntries((result.error?.issues ?? []).map((issue) => [String(issue.path[0]), issue.message]));
        expect(messages.amount).toBe("Nominal pembayaran harus lebih dari 0 dengan maksimal 2 angka di belakang koma");
        expect(messages.paid_on).toBe("Tanggal bayar tidak boleh setelah hari ini");
        expect(messages.note).toBe("Catatan pembayaran maksimal 500 karakter");
    });

    test("A12: the day the PO was created is accepted, the day before is refused", () => {
        expect(PaymentFormSchema.safeParse({ ...valid, paid_on: "2027-03-01" }).success).toBe(true);
        const result = PaymentFormSchema.safeParse({ ...valid, paid_on: "2027-02-28" });
        expect(result.success).toBe(false);
        expect(result.error?.issues.map((issue) => [String(issue.path[0]), issue.message])).toEqual([["paid_on", "Tanggal bayar tidak boleh sebelum PO dibuat"]]);
    });

    test("without a creation day the lower bound is not checked", () => {
        expect(createPaymentFormSchema(null).safeParse({ ...valid, paid_on: "2020-01-01" }).success).toBe(true);
    });

    test("requires the amount and the date", () => {
        const result = PaymentFormSchema.safeParse({ amount: "", paid_on: "", note: "", remainder_choice: "KEEP" });
        const messages = Object.fromEntries((result.error?.issues ?? []).map((issue) => [String(issue.path[0]), issue.message]));
        expect(messages.amount).toBe("Nominal wajib diisi");
        expect(messages.paid_on).toBe("Tanggal bayar wajib diisi");
    });
});

describe("PaymentFormSchema new term due date (po-payment-term BR6, AC7)", () => {
    const schema = createPaymentFormSchema("2027-03-01", (values) => values.remainder_choice === "MOVE");
    const values = { amount: "2.000", paid_on: "2027-03-05", note: "", remainder_choice: "MOVE" as const };
    const issues = (input: typeof values & { new_term_due_date?: string }) => (schema.safeParse(input).error?.issues ?? []).map((issue) => [String(issue.path[0]), issue.message]);

    test("requires the due date when a new term is needed", () => {
        expect(issues(values)).toEqual([["new_term_due_date", "Jatuh tempo termin baru wajib diisi"]]);
    });

    test("refuses a due date before Tanggal Bayar and accepts the same day", () => {
        expect(issues({ ...values, new_term_due_date: "2027-03-04" })).toEqual([["new_term_due_date", "Jatuh tempo termin baru tidak boleh sebelum tanggal bayar"]]);
        expect(schema.safeParse({ ...values, new_term_due_date: "2027-03-05" }).success).toBe(true);
    });

    test("does not ask for the date when no new term is needed", () => {
        expect(schema.safeParse({ ...values, remainder_choice: "KEEP" }).success).toBe(true);
    });
});

describe("toPaymentRequest", () => {
    const target = { termSlug: "pot-1", asksChoice: false, needsDueDate: false };
    const base = { amount: "1000", paid_on: "2027-03-05", note: "", remainder_choice: "KEEP" as const };
    const sent = { amount: "1000", paid_on: "2027-03-05", expected_version: 4, term_slug: "pot-1", remainder_choice: "KEEP" };

    test("sends the decimal amount, the date, the trimmed note, the target, and the version, never an allocation", () => {
        expect(toPaymentRequest({ ...base, amount: "2.400,50", note: " Transfer BCA " }, 4, target))
            .toEqual({ ...sent, amount: "2400.50", note: "Transfer BCA" });
    });

    test("leaves the note out when it is empty", () => {
        expect(toPaymentRequest({ ...base, note: "  " }, 4, target)).toEqual(sent);
    });

    test("sends KEEP when the choice is not asked, whatever the form holds", () => {
        expect(toPaymentRequest({ ...base, remainder_choice: "MOVE", new_term_due_date: "2027-04-01" }, 4, target)).toEqual(sent);
    });

    test("sends the choice when it is asked, and the due date only when a new term needs it", () => {
        const values = { ...base, remainder_choice: "MOVE" as const, new_term_due_date: "2027-04-01" };
        expect(toPaymentRequest(values, 4, { ...target, asksChoice: true })).toEqual({ ...sent, remainder_choice: "MOVE" });
        expect(toPaymentRequest(values, 4, { ...target, asksChoice: true, needsDueDate: true }))
            .toEqual({ ...sent, remainder_choice: "MOVE", new_term_due_date: "2027-04-01" });
        expect(toPaymentRequest({ ...values, remainder_choice: "KEEP" }, 4, { ...target, asksChoice: true, needsDueDate: true })).toEqual(sent);
    });
});

describe("CancelPaymentFormSchema", () => {
    test("requires a note of 1 to 500 characters (AC9)", () => {
        expect(CancelPaymentFormSchema.safeParse({ note: "" }).success).toBe(false);
        expect(CancelPaymentFormSchema.safeParse({ note: "   " }).success).toBe(false);
        expect(CancelPaymentFormSchema.safeParse({ note: "x".repeat(501) }).success).toBe(false);
        expect(CancelPaymentFormSchema.safeParse({ note: "Salah rekening" }).success).toBe(true);
    });
});
