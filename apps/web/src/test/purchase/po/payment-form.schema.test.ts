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
    const valid = { amount: "2.000", paid_on: "2027-03-06", note: "" };

    test("accepts an amount, a date up to today, and an empty note", () => {
        expect(PaymentFormSchema.safeParse(valid).success).toBe(true);
    });

    test("names the field of each problem in Indonesian", () => {
        const result = PaymentFormSchema.safeParse({ amount: "0", paid_on: "2027-03-07", note: "x".repeat(501) });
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
        const result = PaymentFormSchema.safeParse({ amount: "", paid_on: "", note: "" });
        const messages = Object.fromEntries((result.error?.issues ?? []).map((issue) => [String(issue.path[0]), issue.message]));
        expect(messages.amount).toBe("Nominal wajib diisi");
        expect(messages.paid_on).toBe("Tanggal bayar wajib diisi");
    });
});

describe("toPaymentRequest", () => {
    test("sends the decimal amount, the date, the trimmed note, and the version, never an allocation", () => {
        expect(toPaymentRequest({ amount: "2.400,50", paid_on: "2027-03-05", note: " Transfer BCA " }, 4))
            .toEqual({ amount: "2400.50", paid_on: "2027-03-05", note: "Transfer BCA", expected_version: 4 });
    });

    test("leaves the note out when it is empty", () => {
        expect(toPaymentRequest({ amount: "1000", paid_on: "2027-03-05", note: "  " }, 4))
            .toEqual({ amount: "1000", paid_on: "2027-03-05", expected_version: 4 });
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
