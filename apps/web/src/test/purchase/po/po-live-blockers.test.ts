import { describe, expect, test } from "vitest";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderFormValues } from "@/features/purchase/po/components/form/po.form.schema";
import { liveBlockers } from "@/features/purchase/po/po-live-blockers";

type Blocker = NonNullable<ResponsePurchaseOrderDTO["blockers"]>[number];
const blocker = (cause: Blocker["cause"], action: Blocker["action"], item_slugs: string[] = []): Blocker => ({ cause, action, owners: ["PURCHASE_STAFF"], item_slugs });
const eta = blocker("ETA_MISSING", "FILL_ETA");
const terms = blocker("PAYMENT_TERMS_INVALID", "SET_PAYMENT_TERMS");
const linesIncomplete = blocker("LINES_INCOMPLETE", "COMPLETE_LINES");
const note = blocker("WO_QTY_NOTE_MISSING", "FILL_WO_QTY_NOTE", ["a", "b"]);
const rate = blocker("EXCHANGE_RATE_INVALID", "UPDATE_RATE");
const supplier = blocker("SUPPLIER_INACTIVE", "CHANGE_SUPPLIER");

const line = (item_slug: string, over: Partial<PurchaseOrderFormValues["items"][number]> = {}) =>
    ({ item_slug, ordered_qty: "", unit_price: "", manual_reason: null, ...over }) as PurchaseOrderFormValues["items"][number];
const values = (over: Partial<PurchaseOrderFormValues> = {}) =>
    ({ currency: "USD", exchange_rate: "", items: [line("a"), line("b")], payment_terms: [], ...over }) as PurchaseOrderFormValues;
const causes = (blockers: Blocker[], now: Partial<PurchaseOrderFormValues>, saved: Partial<PurchaseOrderFormValues> = {}) =>
    liveBlockers(blockers, values(now), values(saved))?.map((row) => row.cause);

describe("liveBlockers", () => {
    test("a filled ETA leaves only the terms, and an emptied ETA brings its row back", () => {
        expect(causes([eta, terms], { expected_delivery_date: "2027-01-05" })).toEqual(["PAYMENT_TERMS_INVALID"]);
        expect(causes([eta, terms], { expected_delivery_date: undefined })).toEqual(["ETA_MISSING", "PAYMENT_TERMS_INVALID"]);
    });

    test.each([
        ["no date", [{ percent_of_total: "100", due_date: "" }], 1],
        ["not 100%", [{ percent_of_total: "60", due_date: "2027-01-05" }], 1],
        ["an empty percent beside 100%", [{ percent_of_total: "100", due_date: "2027-01-05" }, { percent_of_total: "", due_date: "2027-02-05" }], 1],
        ["no term", [], 1],
        ["complete", [{ percent_of_total: "33.33", due_date: "2027-01-05" }, { percent_of_total: "66.67", due_date: "2027-02-05" }], 0],
    ])("terms: %s", (_name, payment_terms, left) => {
        expect(causes([terms], { payment_terms })).toHaveLength(left);
    });

    test("lines need a quantity and a price above 0 on every line", () => {
        const full = { ordered_qty: "2", unit_price: "10" };
        expect(causes([linesIncomplete], { items: [line("a", full), line("b", { ...full, unit_price: "0" })] })).toHaveLength(1);
        expect(causes([linesIncomplete], { items: [] })).toHaveLength(1);
        expect(causes([linesIncomplete], { items: [line("a", full), line("b", full)] })).toEqual([]);
    });

    test.each(["1e309", "1e2", "9".repeat(400)])("a number text that the save refuses answers nothing: %s", (text) => {
        expect(causes([linesIncomplete], { items: [line("a", { ordered_qty: text, unit_price: "10" })] })).toHaveLength(1);
        expect(causes([rate], { exchange_rate: text })).toHaveLength(1);
        expect(causes([terms], { payment_terms: [{ percent_of_total: text, due_date: "2027-01-05" }] })).toHaveLength(1);
    });

    test("spaces around a number do not matter, as in the save", () => {
        expect(causes([linesIncomplete], { items: [line("a", { ordered_qty: " 2", unit_price: "10 " })] })).toEqual([]);
    });

    test("the note blocker keeps only the lines without a note", () => {
        const one = liveBlockers([note], values({ items: [line("a", { manual_reason: "stok" }), line("b", { manual_reason: "  " })] }), values());
        expect(one?.map((row) => row.item_slugs)).toEqual([["b"]]);
        expect(causes([note], { items: [line("a", { manual_reason: "stok" })] })).toEqual([]);
    });

    test("the rate is met inside the server bounds, or in IDR", () => {
        expect(causes([rate], { exchange_rate: "1000001" })).toHaveLength(1);
        expect(causes([rate], { exchange_rate: "16000" })).toEqual([]);
        expect(causes([rate], { currency: "IDR" })).toEqual([]);
    });

    test("a cause the form cannot answer stays, and so does one the saved values already met", () => {
        expect(causes([supplier], { expected_delivery_date: "2027-01-05" })).toEqual(["SUPPLIER_INACTIVE"]);
        const complete = { payment_terms: [{ percent_of_total: "100", due_date: "2027-01-05" }] };
        expect(causes([terms], complete, complete)).toEqual(["PAYMENT_TERMS_INVALID"]);
    });

    test("no blockers from the server stay no blockers", () => {
        expect(liveBlockers(undefined, values(), values())).toBeUndefined();
    });
});
