import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import pg from "pg";
import { Project, SyntaxKind } from "ts-morph";
import { derivePaymentTermStatus } from "@erp/shared/purchase/payment/payment-term-status";
import {
    QueryPurchasePaymentForecastSchema,
    QueryPurchasePaymentPaymentSchema,
    QueryPurchasePaymentSummarySchema,
    QueryPurchasePaymentSupplierSchema,
    QueryPurchasePaymentTermSchema,
    ResponsePurchasePaymentForecastSchema,
    ResponsePurchasePaymentPaymentListSchema,
    ResponsePurchasePaymentSummarySchema,
    ResponsePurchasePaymentSupplierListSchema,
    ResponsePurchasePaymentTermListSchema,
    type QueryPurchasePaymentForecastDTO,
    type QueryPurchasePaymentPaymentDTO,
    type QueryPurchasePaymentSummaryDTO,
    type QueryPurchasePaymentSupplierDTO,
    type QueryPurchasePaymentTermDTO,
} from "@erp/shared/purchase/payment/payment.schema";
import prisma from "../../../config/prisma.js";
import * as businessDay from "../../../lib/business-day.js";
import { legacyRm } from "../../fixtures/legacy-rows.js";
import {
    getForecast,
    getSummary,
    listPayments,
    listSuppliers,
    listTerms,
} from "../../../modules/application/purchase/payment/payment.service.js";
import {
    ALL_READER,
    PAYMENT_PREFIX,
    SYSTEM_ACTOR,
    cleanupPaymentFixtures,
    jakartaNoon,
    paymentActor,
    seedPo,
    seedPoA,
    seedTermDocument,
} from "./payment.fixture.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";

// Purchase Payment reads, service layer (T10; docs/modules/purchase/payment README AC1, AC5–AC10, AC20, AC30–AC34).
// Every query is scoped by the PO number prefix, so rows of other suites never reach a total.
const SCOPE = `${PAYMENT_PREFIX.toUpperCase()}-`;

const summaryQuery = (query: QueryPurchasePaymentSummaryDTO = {}) => QueryPurchasePaymentSummarySchema.parse({ search: SCOPE, ...query });
const termQuery = (query: QueryPurchasePaymentTermDTO = {}) => QueryPurchasePaymentTermSchema.parse({ search: SCOPE, ...query });
const paymentQuery = (query: QueryPurchasePaymentPaymentDTO = {}) => QueryPurchasePaymentPaymentSchema.parse({ search: SCOPE, ...query });
const forecastQuery = (query: QueryPurchasePaymentForecastDTO = {}) => QueryPurchasePaymentForecastSchema.parse({ search: SCOPE, ...query });
const supplierQuery = (query: QueryPurchasePaymentSupplierDTO = {}) => QueryPurchasePaymentSupplierSchema.parse({ search: "Supplier", ...query });

const JAN_15 = jakartaNoon("2027-01-15");
const JAN_9 = jakartaNoon("2027-01-09");
const JAN_1 = jakartaNoon("2027-01-01");

/** The AC7 terms: five unpaid IDR terms of January 2027, one PO. */
const seedAc7Po = (key = "F") => seedPo({
    key, payable: 825_000_000,
    terms: [
        { due: "2027-01-03", amount: 150_000_000 },
        { due: "2027-01-10", amount: 250_000_000 },
        { due: "2027-01-18", amount: 125_000_000 },
        { due: "2027-01-25", amount: 200_000_000 },
        { due: "2027-01-31", amount: 100_000_000 },
    ],
});

/** PO-D of the examples: USD, payable USD 5,000.00, locked rate 16,000, one term due 1 Mar 2027. */
const seedPoD = (key = "D", dueDate = "2027-03-01") => seedPo({
    key, category: "IMPORT", currency: "USD", rate: 16_000, payable: 5_000,
    terms: [{ due: dueDate, amount: 5_000 }],
});

const clockSpy = spyOn(businessDay, "jakartaDay");
afterAll(() => clockSpy.mockRestore());

beforeEach(async () => {
    await cleanupPaymentFixtures();
    clockSpy.mockClear();
});
afterEach(cleanupPaymentFixtures);

describe("payment reads — listed PO (BR1, AC1)", () => {
    test("AC1: an ORDERED PO without terms is one Not Scheduled row; a DRAFT PO with terms is not listed", async () => {
        await seedPo({ key: "B", payable: 20_000_000 });
        await seedPo({ key: "C", status: "DRAFT", payable: 10_000_000, terms: [{ due: "2027-02-01", amount: 10_000_000 }] });

        const result = await listTerms(termQuery(), ALL_READER, JAN_15);

        expect(ResponsePurchasePaymentTermListSchema.safeParse(result).success).toBe(true);
        expect(result.total).toBe(1);
        expect(result.items).toHaveLength(1);
        expect(result.items[0]).toMatchObject({
            po: { slug: "pu5r-po-B", po_number: "PU5R-B" }, status: "NOT_SCHEDULED", term_slug: null, term_number: null, term_count: 0,
            due_date: null, days_to_due: null, amount: 20_000_000, paid_amount: 0, remaining_amount: 20_000_000, po_remaining_amount: 20_000_000,
            flags: { partially_paid: false, missing_invoice: false }, invoices: [],
        });
    });

    test("lists PARTIALLY_RECEIVED and RECEIVED PO and skips PENDING_APPROVAL and CANCELLED, with active payments too", async () => {
        await seedPo({ key: "P1", status: "PARTIALLY_RECEIVED", payable: 1_000 });
        await seedPo({ key: "P2", status: "RECEIVED", payable: 2_000 });
        await seedPo({ key: "P3", status: "PENDING_APPROVAL", payable: 4_000 });
        // The database refuses a payment on a cancelled PO or on a PO without terms, so P4 holds terms only.
        await seedPo({ key: "P4", status: "CANCELLED", payable: 8_000, terms: [{ due: "2027-01-20", amount: 8_000 }] });

        const result = await listTerms(termQuery(), ALL_READER, JAN_15);

        expect(result.items.map((row) => row.po.po_number).sort()).toEqual(["PU5R-P1", "PU5R-P2"]);
    });

    test("a listed PO term row carries its position, count, days, remaining, and invoices", async () => {
        const po = await seedPoA();
        await seedTermDocument(po, 2, { invoice: { number: "INV-77", date: "2027-01-08" } });

        const result = await listTerms(termQuery(), ALL_READER, JAN_9);

        expect(result.items.map((row) => row.term_number)).toEqual([1, 2, 3]);
        expect(result.items[1]).toMatchObject({
            term_slug: "pu5r-po-A-t2", term_count: 3, due_date: "2027-01-15", days_to_due: 6, amount: 40_000_000, paid_amount: 0,
            remaining_amount: 40_000_000, remaining_amount_idr: 40_000_000, po_remaining_amount: 70_000_000, status: "UPCOMING",
        });
        expect(result.items[1]!.invoices).toEqual([{ slug: expect.any(String), invoice_number: "INV-77", invoice_date: "2027-01-08", title: expect.any(String) }]);
    });

    test("the order is due date ascending with Not Scheduled last, then PO number and term number", async () => {
        await seedPo({ key: "Z", payable: 10, terms: [{ due: "2027-01-10", amount: 10 }] });
        await seedPo({ key: "Y", payable: 10, terms: [{ due: "2027-01-10", amount: 5 }, { due: "2027-01-05", amount: 5 }] });
        await seedPo({ key: "X", payable: 10 });

        const result = await listTerms(termQuery(), ALL_READER, JAN_1);

        expect(result.items.map((row) => `${row.po.po_number}#${row.term_number}`)).toEqual(["PU5R-Y#2", "PU5R-Y#1", "PU5R-Z#1", "PU5R-X#null"]);
    });

    test("filters the term list by status, due range, and invoice, and a due range drops Not Scheduled rows", async () => {
        await seedPoA();
        await seedPo({ key: "B", payable: 20_000_000 });

        const dueToday = await listTerms(termQuery({ status: "DUE_TODAY" }), ALL_READER, JAN_15);
        const ranged = await listTerms(termQuery({ due_from: "2027-01-10", due_to: "2027-01-20" }), ALL_READER, JAN_15);
        const notScheduled = await listTerms(termQuery({ status: "NOT_SCHEDULED" }), ALL_READER, JAN_15);

        expect(dueToday.items.map((row) => row.term_number)).toEqual([2]);
        expect(ranged.items.map((row) => `${row.po.po_number}#${row.term_number}`)).toEqual(["PU5R-A#2"]);
        expect(notScheduled.items.map((row) => row.po.po_number)).toEqual(["PU5R-B"]);
    });
});

describe("payment reads — cards (BR5, BR6, BR22)", () => {
    test("AC5: PO-A at 15 Jan 2027 gives the six cards", async () => {
        await seedPoA();

        const result = await getSummary(summaryQuery(), ALL_READER, JAN_15);

        expect(ResponsePurchasePaymentSummarySchema.safeParse(result).success).toBe(true);
        expect(result).toEqual({
            total_value: { lines: [{ currency: "IDR", amount: 100_000_000 }], amount_idr: 100_000_000 },
            total_paid: { lines: [{ currency: "IDR", amount: 30_000_000 }], amount_idr: 30_000_000 },
            outstanding: { lines: [{ currency: "IDR", amount: 70_000_000 }], amount_idr: 70_000_000 },
            due_today: { lines: [{ currency: "IDR", amount: 40_000_000 }], amount_idr: 40_000_000, term_count: 1 },
            upcoming: { lines: [{ currency: "IDR", amount: 0 }], amount_idr: 0, term_count: 0 },
            overdue: { lines: [{ currency: "IDR", amount: 0 }], amount_idr: 0, term_count: 0 },
            as_of: "2027-01-15",
        });
    });

    test("AC6: IDR and USD stay two lines and Ekuivalen IDR adds the stored IDR values at the locked rate", async () => {
        await seedPoA();
        await seedPoD();

        const result = await getSummary(summaryQuery(), ALL_READER, JAN_15);

        expect(result.outstanding).toEqual({
            lines: [{ currency: "IDR", amount: 70_000_000 }, { currency: "USD", amount: 5_000 }],
            amount_idr: 150_000_000,
        });
        expect(result.total_value.amount_idr).toBe(180_000_000);
        expect(result.total_paid.amount_idr).toBe(30_000_000);
    });

    test("AC31: Terbuka leaves out a fully paid PO and totals only the open one", async () => {
        await seedPoA();
        await seedPo({
            key: "E", payable: 50_000_000, terms: [{ due: "2027-01-10", amount: 50_000_000, paid: 50_000_000 }],
            payments: [{ amount: 50_000_000, paid_on: "2027-01-09" }],
        });

        const cards = await getSummary(summaryQuery({ set: "open" }), ALL_READER, JAN_15);
        const terms = await listTerms(termQuery({ set: "open" }), ALL_READER, JAN_15);

        expect(cards.total_value.lines).toEqual([{ currency: "IDR", amount: 100_000_000 }]);
        expect(cards.total_paid.lines).toEqual([{ currency: "IDR", amount: 30_000_000 }]);
        expect(cards.outstanding.lines).toEqual([{ currency: "IDR", amount: 70_000_000 }]);
        expect(terms.items.map((row) => row.po.po_number)).not.toContain("PU5R-E");
    });

    test("AC32: Semua adds the fully paid PO and lists its terms as Paid", async () => {
        await seedPoA();
        await seedPo({
            key: "E", payable: 50_000_000, terms: [{ due: "2027-01-10", amount: 50_000_000, paid: 50_000_000 }],
            payments: [{ amount: 50_000_000, paid_on: "2027-01-09" }],
        });

        const cards = await getSummary(summaryQuery({ set: "all" }), ALL_READER, JAN_15);
        const terms = await listTerms(termQuery({ set: "all" }), ALL_READER, JAN_15);

        expect(cards.total_value.lines).toEqual([{ currency: "IDR", amount: 150_000_000 }]);
        expect(cards.total_paid.lines).toEqual([{ currency: "IDR", amount: 80_000_000 }]);
        expect(cards.outstanding.lines).toEqual([{ currency: "IDR", amount: 70_000_000 }]);
        expect(terms.items.filter((row) => row.po.po_number === "PU5R-E").map((row) => row.status)).toEqual(["PAID"]);
    });

    test("AC33: a PO Not Scheduled with no payment is listed under Terbuka and adds to value and outstanding", async () => {
        await seedPoA();
        await seedPo({ key: "B", payable: 20_000_000 });

        const cards = await getSummary(summaryQuery(), ALL_READER, JAN_15);
        const terms = await listTerms(termQuery({ status: "NOT_SCHEDULED" }), ALL_READER, JAN_15);

        expect(cards.total_value.lines).toEqual([{ currency: "IDR", amount: 120_000_000 }]);
        expect(cards.outstanding.lines).toEqual([{ currency: "IDR", amount: 90_000_000 }]);
        expect(cards.due_today.term_count).toBe(1);
        expect(terms.items.map((row) => row.po.po_number)).toEqual(["PU5R-B"]);
    });

    test("AC34: the currency filter USD keeps only the USD PO in the cards and the term list", async () => {
        await seedPoA();
        await seedPoD();

        const cards = await getSummary(summaryQuery({ currency: "USD" }), ALL_READER, JAN_15);
        const terms = await listTerms(termQuery({ currency: "USD" }), ALL_READER, JAN_15);

        expect(cards.outstanding).toEqual({ lines: [{ currency: "USD", amount: 5_000 }], amount_idr: 80_000_000 });
        expect(terms.items.map((row) => row.po.po_number)).toEqual(["PU5R-D"]);
    });

    test("the cards sum every filtered row, not the loaded page (BR23)", async () => {
        await Promise.all(["K1", "K2", "K3"].map((key) => seedPo({ key, payable: 1_000, terms: [{ due: "2027-01-20", amount: 1_000 }] })));

        const page = await listTerms(termQuery({ take: 1 }), ALL_READER, JAN_15);
        const cards = await getSummary(summaryQuery(), ALL_READER, JAN_15);

        expect(page.items).toHaveLength(1);
        expect(page.total).toBe(3);
        expect(cards.total_value.lines).toEqual([{ currency: "IDR", amount: 3_000 }]);
        expect(cards.upcoming).toMatchObject({ term_count: 3, amount_idr: 3_000 });
    });

    test("the filters category and supplier apply to the cards", async () => {
        await seedPo({ key: "L1", category: "LOCAL", payable: 100 });
        await seedPo({ key: "F1", category: "FRAGRANCE", payable: 200 });
        await seedPo({ key: "F2", category: "FRAGRANCE", supplier: "other", supplierName: "Supplier other", payable: 400 });

        const fragrance = await getSummary(summaryQuery({ category: "FRAGRANCE" }), ALL_READER, JAN_15);
        const bySupplier = await getSummary(summaryQuery({ supplier_slug: "pu5r-sup-other" }), ALL_READER, JAN_15);

        expect(fragrance.total_value.amount_idr).toBe(600);
        expect(bySupplier.total_value.amount_idr).toBe(400);
    });
});

describe("payment reads — status and Missing Invoice (BR3, BR9)", () => {
    test("the status is the shared derivePaymentTermStatus at the Jakarta day, at the 7 and 8 day edges", async () => {
        await seedPoA();
        const today = "2027-01-23";

        const result = await listTerms(termQuery(), ALL_READER, jakartaNoon(today));

        expect(result.items.map((row) => row.status)).toEqual(result.items.map((row) => derivePaymentTermStatus({ due_date: row.due_date, amount: row.amount, paid_amount: row.paid_amount }, today)));
        expect(result.items.map((row) => row.status)).toEqual(["PAID", "OVERDUE", "UPCOMING"]);
        const earlier = await listTerms(termQuery(), ALL_READER, jakartaNoon("2027-01-22"));
        expect(earlier.items.map((row) => row.status)).toEqual(["PAID", "OVERDUE", "SCHEDULED"]);
    });

    test("AC2: PO-A at 15 Jan 2027 gives term 1 Paid, term 2 Due Today with Rp40.000.000 remaining, term 3 Scheduled with 15 days left", async () => {
        await seedPoA();

        const result = await listTerms(termQuery(), ALL_READER, JAN_15);

        expect(result.items.map((row) => row.term_number)).toEqual([1, 2, 3]);
        expect(result.items[0]).toMatchObject({ term_number: 1, status: "PAID" });
        expect(result.items[1]).toMatchObject({ term_number: 2, status: "DUE_TODAY", due_date: "2027-01-15", days_to_due: 0, remaining_amount: 40_000_000 });
        expect(result.items[2]).toMatchObject({ term_number: 3, status: "SCHEDULED", days_to_due: 15 });
    });

    test("AC3: PO-A at 23 Jan 2027 gives term 2 Overdue (8 days past due) and term 3 Upcoming with 7 days left", async () => {
        await seedPoA();

        const result = await listTerms(termQuery(), ALL_READER, jakartaNoon("2027-01-23"));

        // days_to_due is signed: a past due date gives a negative count.
        expect(result.items[1]).toMatchObject({ term_number: 2, status: "OVERDUE", days_to_due: -8 });
        expect(result.items[2]).toMatchObject({ term_number: 3, status: "UPCOMING", days_to_due: 7 });
    });

    test("AC26: term 3 is Upcoming, Partially Paid, with Rp20.000.000 remaining; terms 1 and 2 are Paid without the flag", async () => {
        await seedPoA("A", {
            terms: [
                { due: "2027-01-05", amount: 30_000_000, paid: 30_000_000 },
                { due: "2027-01-15", amount: 40_000_000, paid: 40_000_000 },
                { due: "2027-01-30", amount: 30_000_000, paid: 10_000_000 },
            ],
            payments: [
                { amount: 30_000_000, paid_on: "2027-01-04" },
                { amount: 40_000_000, paid_on: "2027-01-15" },
                { amount: 10_000_000, paid_on: "2027-01-20" },
            ],
        });

        const result = await listTerms(termQuery(), ALL_READER, jakartaNoon("2027-01-23"));

        expect(result.items.map((row) => row.status)).toEqual(["PAID", "PAID", "UPCOMING"]);
        expect(result.items.map((row) => row.flags.partially_paid)).toEqual([false, false, true]);
        expect(result.items[2]).toMatchObject({ term_number: 3, amount: 30_000_000, paid_amount: 10_000_000, remaining_amount: 20_000_000 });
    });

    test("the Jakarta day, not the UTC day, picks today", async () => {
        await seedPoA();
        // 14 Jan 20:00 UTC is 15 Jan 03:00 in Jakarta: term 2 is due today.
        const result = await listTerms(termQuery(), ALL_READER, new Date("2027-01-14T20:00:00.000Z"));

        expect(result.items[1]!.status).toBe("DUE_TODAY");
    });

    test("AC9: term 2 (6 days left, no invoice) has Missing Invoice and term 3 (21 days left) has none", async () => {
        await seedPoA();

        const all = await listTerms(termQuery(), ALL_READER, JAN_9);
        const missing = await listTerms(termQuery({ invoice: "missing" }), ALL_READER, JAN_9);

        expect(all.items.map((row) => row.flags.missing_invoice)).toEqual([true, true, false]);
        expect(missing.items.map((row) => row.term_number)).toEqual([1, 2]);
    });

    test("AC10: a deleted invoice document makes Missing Invoice return; a document without invoice fields still counts (A4)", async () => {
        const po = await seedPoA();
        const documentSlug = await seedTermDocument(po, 2, { invoice: { number: "INV-1", date: "2027-01-08" } });
        await seedTermDocument(po, 1);
        const flagsOf = async () => (await listTerms(termQuery(), ALL_READER, JAN_9)).items.map((row) => row.flags.missing_invoice);

        expect(await flagsOf()).toEqual([false, false, false]);

        await prisma.purchaseOrderPaymentTermDocument.update({ where: { slug: documentSlug }, data: { deleted_at: new Date(), deleted_by: "x", delete_reason: "salah" } });

        expect(await flagsOf()).toEqual([false, true, false]);
        const present = await listTerms(termQuery({ invoice: "present" }), ALL_READER, JAN_9);
        expect(present.items.map((row) => row.term_number)).toEqual([1]);
        expect(present.items[0]!.invoices[0]).toMatchObject({ invoice_number: null, invoice_date: null });
    });

    test("a payment proof document is not an invoice", async () => {
        const po = await seedPoA();
        await seedTermDocument(po, 2, { type: "PAYMENT_PROOF" });

        const result = await listTerms(termQuery(), ALL_READER, JAN_9);

        expect(result.items[1]!.flags.missing_invoice).toBe(true);
        expect(result.items[1]!.invoices).toEqual([]);
    });

    test("AC20: a derived status change writes no change row and no activity log row (BR16)", async () => {
        await seedPoA();
        const count = async () => [await prisma.purchaseOrderChange.count(), await prisma.loggingActivity.count()];
        const before = await count();

        const day14 = await listTerms(termQuery(), ALL_READER, jakartaNoon("2027-01-14"));
        const day15 = await listTerms(termQuery(), ALL_READER, JAN_15);
        await getSummary(summaryQuery(), ALL_READER, JAN_15);
        await getForecast(forecastQuery(), ALL_READER, JAN_15);

        expect(day14.items[1]!.status).toBe("UPCOMING");
        expect(day15.items[1]!.status).toBe("DUE_TODAY");
        expect(await count()).toEqual(before);
    });
});

describe("payment reads — forecast (BR7, BR8, BR6)", () => {
    test("AC7: four periods of January 2027 and the total, today 1 Jan", async () => {
        await seedAc7Po();

        const result = await getForecast(forecastQuery({ month: "2027-01" }), ALL_READER, JAN_1);

        expect(ResponsePurchasePaymentForecastSchema.safeParse(result).success).toBe(true);
        expect(result.month).toBe("2027-01");
        expect(result.periods.map((period) => [period.start_day, period.end_day, period.from, period.to])).toEqual([
            [1, 7, "2027-01-01", "2027-01-07"], [8, 14, "2027-01-08", "2027-01-14"], [15, 21, "2027-01-15", "2027-01-21"], [22, 31, "2027-01-22", "2027-01-31"],
        ]);
        expect(result.periods.map((period) => period.amount_idr)).toEqual([150_000_000, 250_000_000, 125_000_000, 300_000_000]);
        expect(result.periods.map((period) => period.term_count)).toEqual([1, 1, 1, 2]);
        expect(result.total).toMatchObject({ amount_idr: 825_000_000, term_count: 5, lines: [{ currency: "IDR", amount: 825_000_000 }] });
        expect(result.overdue).toMatchObject({ amount_idr: 0, term_count: 0 });
    });

    test("AC8: an overdue term moves to the row Lewat Jatuh Tempo and leaves its past period empty, today 9 Jan", async () => {
        await seedAc7Po();

        const result = await getForecast(forecastQuery({ month: "2027-01" }), ALL_READER, JAN_9);

        expect(result.overdue).toMatchObject({ amount_idr: 150_000_000, term_count: 1, lines: [{ currency: "IDR", amount: 150_000_000 }] });
        expect(result.periods.map((period) => period.amount_idr)).toEqual([0, 250_000_000, 125_000_000, 300_000_000]);
        expect(result.total.amount_idr).toBe(825_000_000);
    });

    test("AC30: IDR and USD terms of one period stay two lines and Ekuivalen IDR adds the locked rate", async () => {
        await seedAc7Po();
        await seedPo({ key: "U", category: "IMPORT", currency: "USD", rate: 16_000, payable: 1_000, terms: [{ due: "2027-01-10", amount: 1_000 }] });

        const result = await getForecast(forecastQuery({ month: "2027-01" }), ALL_READER, JAN_1);

        expect(result.periods[1]).toMatchObject({
            amount_idr: 266_000_000, term_count: 2, lines: [{ currency: "IDR", amount: 250_000_000 }, { currency: "USD", amount: 1_000 }],
        });
        expect(result.total.amount_idr).toBe(841_000_000);
    });

    test("only unpaid terms count, with their remaining amount, and a paid PO is not read (no set)", async () => {
        await seedPo({
            key: "H", payable: 100, terms: [{ due: "2027-01-12", amount: 60, paid: 20 }, { due: "2027-01-13", amount: 40, paid: 40 }],
            payments: [{ amount: 60, paid_on: "2027-01-02" }],
        });

        const result = await getForecast(forecastQuery({ month: "2027-01" }), ALL_READER, JAN_1);

        expect(result.periods[1]).toMatchObject({ amount_idr: 40, term_count: 1 });
        expect(result.total.term_count).toBe(1);
    });

    test("a future month has no overdue row; the default month is the current Jakarta month", async () => {
        await seedPo({ key: "M", payable: 100, terms: [{ due: "2027-01-03", amount: 50 }, { due: "2027-02-03", amount: 50 }] });

        const future = await getForecast(forecastQuery({ month: "2027-02" }), ALL_READER, JAN_15);
        const current = await getForecast(forecastQuery(), ALL_READER, JAN_15);

        expect(future.overdue).toBeNull();
        expect(future.periods[0]).toMatchObject({ amount_idr: 50, term_count: 1 });
        expect(future.total.amount_idr).toBe(50);
        expect(current.month).toBe("2027-01");
        expect(current.overdue).toMatchObject({ amount_idr: 50, term_count: 1 });
    });

    test("a month before the current month answers 400 at month", async () => {
        await expect(getForecast(forecastQuery({ month: "2026-12" }), ALL_READER, JAN_15)).rejects.toMatchObject({ statusCode: 400, code: "VALIDATION_ERROR" });
    });
});

describe("payment reads — payment history and suppliers (BR22)", () => {
    test("lists active and cancelled payments of the PO set, newest paid day first, and honours the set", async () => {
        await seedPoA();
        await seedPo({
            key: "E", payable: 50, terms: [{ due: "2027-01-10", amount: 50, paid: 50 }],
            payments: [{ amount: 50, paid_on: "2027-01-09" }, { amount: 5, paid_on: "2027-01-11", status: "CANCELLED" }],
        });

        const open = await listPayments(paymentQuery(), ALL_READER);
        const all = await listPayments(paymentQuery({ set: "all" }), ALL_READER);

        expect(ResponsePurchasePaymentPaymentListSchema.safeParse(all).success).toBe(true);
        expect(open.items.map((row) => row.po.po_number)).toEqual(["PU5R-A"]);
        expect(all.items.map((row) => [row.po.po_number, row.paid_on, row.status])).toEqual([
            ["PU5R-E", "2027-01-11", "CANCELLED"], ["PU5R-E", "2027-01-09", "ACTIVE"], ["PU5R-A", "2027-01-04", "ACTIVE"],
        ]);
        expect(all.items[0]).toMatchObject({ cancel_note: "Salah input", note: null, currency: "IDR", amount: 5, amount_idr: 5 });
        expect(all.total).toBe(3);
    });

    test("pages the payment history", async () => {
        await seedPo({
            key: "Q", payable: 100, terms: [{ due: "2027-02-01", amount: 100 }],
            payments: [{ amount: 1, paid_on: "2027-01-01" }, { amount: 2, paid_on: "2027-01-02" }, { amount: 3, paid_on: "2027-01-03" }],
        });

        const second = await listPayments(paymentQuery({ take: 2, page: 2 }), ALL_READER);

        expect(second).toMatchObject({ total: 3, page: 2, take: 2 });
        expect(second.items.map((row) => row.amount)).toEqual([1]);
    });

    test("lists supplier options of listed PO, searched by name, with a take limit", async () => {
        await seedPo({ key: "S1", supplier: "alpha", supplierName: "Supplier Alpha", payable: 1 });
        await seedPo({ key: "S2", supplier: "beta", supplierName: "Supplier Beta", payable: 1 });
        await seedPo({ key: "S3", supplier: "gamma", supplierName: "Supplier Gamma", status: "DRAFT", payable: 1 });

        const all = await listSuppliers(supplierQuery(), ALL_READER);
        const searched = await listSuppliers(supplierQuery({ search: "beta" }), ALL_READER);
        const limited = await listSuppliers(supplierQuery({ take: 1 }), ALL_READER);

        expect(ResponsePurchasePaymentSupplierListSchema.safeParse(all).success).toBe(true);
        expect(all.items.map((row) => row.name)).toEqual(["Supplier Alpha", "Supplier Beta"]);
        expect(searched.items.map((row) => row.slug)).toEqual(["pu5r-sup-beta"]);
        expect(limited.items).toHaveLength(1);
    });
});

describe("payment reads — month filters (BR25–BR28)", () => {
    const NOV_1 = jakartaNoon("2026-11-01");
    const DEC_31 = jakartaNoon("2026-12-31");
    /** PO-M of AC37–AC41: IDR, one term in November 2026 and one in December 2026, one payment on 5 Dec 2026. */
    const seedPoM = () => seedPo({
        key: "M", payable: 100_000_000,
        terms: [{ due: "2026-11-15", amount: 30_000_000, paid: 10_000_000 }, { due: "2026-12-15", amount: 70_000_000 }],
        payments: [{ amount: 10_000_000, paid_on: "2026-12-05" }],
    });
    const idr = (amount: number) => ({ lines: [{ currency: "IDR", amount }], amount_idr: amount });

    test("AC37: a due month lists only the terms due in it, from its first to its last day", async () => {
        await seedPoM();
        await seedPo({
            key: "EDGE", payable: 40,
            terms: [{ due: "2026-10-31", amount: 10 }, { due: "2026-11-01", amount: 10 }, { due: "2026-11-30", amount: 10 }, { due: "2026-12-01", amount: 10 }],
        });

        const november = await listTerms(termQuery({ due_month: "2026-11" }), ALL_READER, NOV_1);
        const september = await listTerms(termQuery({ due_month: "2026-09" }), ALL_READER, NOV_1);

        expect(november.items.map((row) => [row.po.po_number, row.due_date])).toEqual([
            ["PU5R-EDGE", "2026-11-01"], ["PU5R-M", "2026-11-15"], ["PU5R-EDGE", "2026-11-30"],
        ]);
        expect(november.total).toBe(3);
        // The term keeps its position in the PO: the month does not renumber it.
        expect(november.items[1]).toMatchObject({ term_number: 1, term_count: 2 });
        expect(september).toMatchObject({ items: [], total: 0 });
    });

    test("AC37: Monitoring Invoice (invoice filter) uses the same due month", async () => {
        const po = await seedPoM();
        await seedTermDocument(po, 2, { invoice: { number: "INV-DEC", date: "2026-10-10" } });

        const invoicesOf = (due_month: string) => listTerms(termQuery({ due_month, invoice: "present" }), ALL_READER, NOV_1);

        expect((await invoicesOf("2026-11")).total).toBe(0);
        expect((await invoicesOf("2026-12")).items.map((row) => row.invoices[0]?.invoice_number)).toEqual(["INV-DEC"]);
    });

    test("a due month and a due range apply together", async () => {
        await seedPoM();

        const both = await listTerms(termQuery({ due_month: "2026-11", due_from: "2026-11-16" }), ALL_READER, NOV_1);

        expect(both.total).toBe(0);
    });

    test("AC38, AC39: the totals count the terms of the month, and every PO amount without a month", async () => {
        await seedPoM();

        const november = await getSummary(summaryQuery({ due_month: "2026-11" }), ALL_READER, NOV_1);
        const all = await getSummary(summaryQuery(), ALL_READER, NOV_1);

        expect(ResponsePurchasePaymentSummarySchema.safeParse(november).success).toBe(true);
        expect(november).toMatchObject({ total_value: idr(30_000_000), total_paid: idr(10_000_000), outstanding: idr(20_000_000) });
        expect(all).toMatchObject({ total_value: idr(100_000_000), total_paid: idr(10_000_000), outstanding: idr(90_000_000) });
    });

    test("BR26: the three status cards count only the terms of the month, per currency and at the locked rate", async () => {
        await seedPoM();
        await seedPo({
            key: "U", category: "IMPORT", currency: "USD", rate: 16_000, payable: 5_000,
            terms: [{ due: "2026-11-01", amount: 1_000 }, { due: "2026-11-05", amount: 1_500 }, { due: "2026-12-20", amount: 2_500 }],
        });

        // 31 Dec 2026: the November and the December terms are all overdue; the card must not add the December ones.
        const late = await getSummary(summaryQuery({ due_month: "2026-11" }), ALL_READER, DEC_31);
        // 1 Nov 2026: one USD term is due today, one is due in 4 days.
        const early = await getSummary(summaryQuery({ due_month: "2026-11" }), ALL_READER, NOV_1);

        expect(late.overdue).toEqual({
            lines: [{ currency: "IDR", amount: 20_000_000 }, { currency: "USD", amount: 2_500 }], amount_idr: 60_000_000, term_count: 3,
        });
        expect(late.total_value).toEqual({ lines: [{ currency: "IDR", amount: 30_000_000 }, { currency: "USD", amount: 2_500 }], amount_idr: 70_000_000 });
        expect(early.due_today).toEqual({ lines: [{ currency: "IDR", amount: 0 }, { currency: "USD", amount: 1_000 }], amount_idr: 16_000_000, term_count: 1 });
        expect(early.upcoming).toEqual({ lines: [{ currency: "IDR", amount: 0 }, { currency: "USD", amount: 1_500 }], amount_idr: 24_000_000, term_count: 1 });
        expect(early.overdue.term_count).toBe(0);
    });

    test("BR26: a month without terms gives empty cards, and a currency without a term in the month has no line", async () => {
        await seedPoM();
        await seedPoD("D", "2027-03-01");

        const empty = await getSummary(summaryQuery({ due_month: "2026-09" }), ALL_READER, NOV_1);
        const november = await getSummary(summaryQuery({ due_month: "2026-11" }), ALL_READER, NOV_1);

        const none = { lines: [], amount_idr: 0 };
        expect(empty).toEqual({
            total_value: none, total_paid: none, outstanding: none,
            due_today: { ...none, term_count: 0 }, upcoming: { ...none, term_count: 0 }, overdue: { ...none, term_count: 0 }, as_of: "2026-11-01",
        });
        expect(november.total_value.lines.map((line) => line.currency)).toEqual(["IDR"]);
    });

    test("AC40: a PO without terms is out of every month and back without one", async () => {
        await seedPo({ key: "B", payable: 20_000_000 });

        const month = await Promise.all([
            getSummary(summaryQuery({ due_month: "2026-11" }), ALL_READER, NOV_1), listTerms(termQuery({ due_month: "2026-11" }), ALL_READER, NOV_1),
        ]);
        const all = await Promise.all([getSummary(summaryQuery(), ALL_READER, NOV_1), listTerms(termQuery(), ALL_READER, NOV_1)]);

        expect([month[0].total_value.amount_idr, month[1].total]).toEqual([0, 0]);
        expect([all[0].total_value.amount_idr, all[1].total]).toEqual([20_000_000, 1]);
    });

    test("BR22: Terbuka still leaves out a fully paid PO inside a month; Semua adds it", async () => {
        await seedPoM();
        await seedPo({
            key: "E", payable: 50, terms: [{ due: "2026-11-10", amount: 50, paid: 50 }], payments: [{ amount: 50, paid_on: "2026-11-09" }],
        });

        const open = await getSummary(summaryQuery({ due_month: "2026-11" }), ALL_READER, NOV_1);
        const all = await getSummary(summaryQuery({ due_month: "2026-11", set: "all" }), ALL_READER, NOV_1);

        expect(open.total_value.amount_idr).toBe(30_000_000);
        expect(all.total_value.amount_idr).toBe(30_000_050);
    });

    test("AC41: a paid month lists the payments of that month by paid_on, with the matching total", async () => {
        await seedPoM();
        await seedPo({
            key: "EDGE", payable: 100, terms: [{ due: "2027-02-01", amount: 100 }],
            payments: [
                { amount: 1, paid_on: "2026-11-30" }, { amount: 2, paid_on: "2026-12-01" },
                { amount: 3, paid_on: "2026-12-31", status: "CANCELLED" }, { amount: 4, paid_on: "2027-01-01" },
            ],
        });

        const december = await listPayments(paymentQuery({ paid_month: "2026-12" }), ALL_READER);
        const paged = await listPayments(paymentQuery({ paid_month: "2026-12", take: 1, page: 2 }), ALL_READER);

        expect(december.items.map((row) => [row.po.po_number, row.paid_on])).toEqual([
            ["PU5R-EDGE", "2026-12-31"], ["PU5R-M", "2026-12-05"], ["PU5R-EDGE", "2026-12-01"],
        ]);
        expect(december.total).toBe(3);
        expect(paged).toMatchObject({ total: 3, items: [{ paid_on: "2026-12-05" }] });
        expect((await listPayments(paymentQuery({ paid_month: "2026-02" }), ALL_READER)).total).toBe(0);
    });

    test("a month never widens the category scope (S05, BR17)", async () => {
        await seedPo({ key: "I", category: "IMPORT", payable: 100, terms: [{ due: "2026-11-15", amount: 100 }], payments: [{ amount: 1, paid_on: "2026-11-02" }] });
        const localOnly = paymentActor([PERMISSIONS.purchase.paymentRead, PERMISSIONS.purchase.localRead], "local");

        expect((await getSummary(summaryQuery({ due_month: "2026-11" }), localOnly, NOV_1)).total_value.lines).toEqual([]);
        expect((await listTerms(termQuery({ due_month: "2026-11" }), localOnly, NOV_1)).total).toBe(0);
        expect((await listPayments(paymentQuery({ paid_month: "2026-11" }), localOnly)).total).toBe(0);
    });
});

describe("payment reads — category scope (S05, BR17, AB1)", () => {
    test("a token reads only the categories it holds; another category filter is empty, not an error", async () => {
        await seedPo({ key: "L1", category: "LOCAL", payable: 100 });
        await seedPo({ key: "F1", category: "FRAGRANCE", payable: 200 });
        const localOnly = paymentActor([PERMISSIONS.purchase.paymentRead, PERMISSIONS.purchase.localRead], "local");

        const cards = await getSummary(summaryQuery(), localOnly, JAN_15);
        const terms = await listTerms(termQuery(), localOnly, JAN_15);
        const outside = await listTerms(termQuery({ category: "FRAGRANCE" }), localOnly, JAN_15);
        const payments = await listPayments(paymentQuery(), localOnly);
        const forecast = await getForecast(forecastQuery(), localOnly, JAN_15);
        const suppliers = await listSuppliers(supplierQuery(), localOnly);

        expect(cards.total_value.amount_idr).toBe(100);
        expect(terms.items.map((row) => row.category)).toEqual(["LOCAL"]);
        expect(outside).toMatchObject({ items: [], total: 0 });
        expect(payments.items).toEqual([]);
        expect(forecast.total.term_count).toBe(0);
        expect(suppliers.items.map((row) => row.slug)).toEqual(["pu5r-sup-local"]);
    });

    test("a token without any category read key gets 403 and a system actor reads all categories", async () => {
        await seedPo({ key: "L1", category: "LOCAL", payable: 100 });
        await seedPo({ key: "F1", category: "FRAGRANCE", payable: 200 });
        const noCategory = paymentActor([PERMISSIONS.purchase.paymentRead], "none");

        await expect(getSummary(summaryQuery(), noCategory, JAN_15)).rejects.toMatchObject({ statusCode: 403 });
        await expect(listTerms(termQuery(), noCategory, JAN_15)).rejects.toMatchObject({ statusCode: 403 });
        expect((await getSummary(summaryQuery(), SYSTEM_ACTOR, JAN_15)).total_value.amount_idr).toBe(300);
    });
});

describe("payment reads — constant statement count and page-only documents (D09, D10, S22)", () => {
    const seedMany = async (from: number, to: number): Promise<void> => {
        const keys = Array.from({ length: to - from }, (_, index) => `N${from + index}`);
        await Promise.all(keys.map((key) => seedPo({
            key, payable: 100, terms: [{ due: "2027-01-20", amount: 60 }, { due: "2027-02-20", amount: 40 }],
            payments: [{ amount: 10, paid_on: "2027-01-02" }],
        })));
    };
    const statements = async (read: () => Promise<unknown>): Promise<number> => {
        const spy = spyOn(pg.Client.prototype, "query");
        spy.mockClear();
        await read();
        const calls = spy.mock.calls.length;
        spy.mockRestore();
        return calls;
    };
    const reads: Array<[string, () => Promise<unknown>]> = [
        ["summary", () => getSummary(summaryQuery(), ALL_READER, JAN_15)],
        ["terms", () => listTerms(termQuery({ take: 5 }), ALL_READER, JAN_15)],
        ["terms with the invoice filter", () => listTerms(termQuery({ invoice: "missing", take: 5 }), ALL_READER, JAN_15)],
        ["payments", () => listPayments(paymentQuery({ take: 5 }), ALL_READER)],
        ["summary of a due month", () => getSummary(summaryQuery({ due_month: "2027-01" }), ALL_READER, JAN_15)],
        ["terms of a due month", () => listTerms(termQuery({ due_month: "2027-01", take: 5 }), ALL_READER, JAN_15)],
        ["payments of a paid month", () => listPayments(paymentQuery({ paid_month: "2027-01", take: 5 }), ALL_READER)],
        ["forecast", () => getForecast(forecastQuery({ month: "2027-01" }), ALL_READER, JAN_15)],
    ];

    test("every read sends as many statements for 40 PO as for 3 PO", async () => {
        // One after the other: the spy counts every statement of the process.
        const measure = (): Promise<number[]> => reads.reduce<Promise<number[]>>(
            async (previous, [, read]) => [...(await previous), await statements(read)], Promise.resolve([]));
        await seedMany(0, 3);
        const small = await measure();
        await seedMany(3, 40);
        const large = await measure();

        expect(large).toEqual(small);
    });

    test("the term page loads the documents of its own rows: the invoice of a row on page 2 is right and the other rows are not read", async () => {
        const first = await seedPo({ key: "G1", payable: 100, terms: [{ due: "2027-01-20", amount: 50 }, { due: "2027-01-21", amount: 50 }] });
        await seedPo({ key: "G2", payable: 100, terms: [{ due: "2027-01-22", amount: 100 }] });
        await seedTermDocument(first, 2, { invoice: { number: "INV-G", date: "2027-01-10" } });

        const page2 = await listTerms(termQuery({ take: 1, page: 2 }), ALL_READER, JAN_15);
        const page1 = await listTerms(termQuery({ take: 1, page: 1 }), ALL_READER, JAN_15);

        expect(page1.items[0]!.invoices).toEqual([]);
        expect(page2.items[0]).toMatchObject({ po: { po_number: "PU5R-G1" }, term_number: 2 });
        expect(page2.items[0]!.invoices.map((row) => row.invoice_number)).toEqual(["INV-G"]);
        expect(page2.total).toBe(3);
    });
});

describe("payment reads — one clock and no query in a loop (D13)", () => {
    test("each read takes the Jakarta day once", async () => {
        await seedPoA();
        const calls = async (read: () => Promise<unknown>): Promise<number> => { clockSpy.mockClear(); await read(); return clockSpy.mock.calls.length; };

        expect(await calls(() => getSummary(summaryQuery(), ALL_READER, JAN_15))).toBe(1);
        expect(await calls(() => listTerms(termQuery(), ALL_READER, JAN_15))).toBe(1);
        expect(await calls(() => getForecast(forecastQuery(), ALL_READER, JAN_15))).toBe(1);
    });

    test("the service has no await inside a loop or an async callback over rows", async () => {
        const project = new Project({ skipAddingFilesFromTsConfig: true });
        const source = project.addSourceFileAtPath(new URL("../../../modules/application/purchase/payment/payment.service.ts", import.meta.url).pathname);
        const loops = [SyntaxKind.ForStatement, SyntaxKind.ForOfStatement, SyntaxKind.ForInStatement, SyntaxKind.WhileStatement, SyntaxKind.DoStatement];
        const offenders = source.getDescendantsOfKind(SyntaxKind.AwaitExpression).filter((node) => {
            if (node.getFirstAncestor((ancestor) => loops.includes(ancestor.getKind()))) return true;
            const callback = node.getFirstAncestor((ancestor) => ancestor.isKind(SyntaxKind.ArrowFunction) || ancestor.isKind(SyntaxKind.FunctionExpression));
            const call = callback?.getParent();
            return Boolean(call?.isKind(SyntaxKind.CallExpression) && /\.(map|forEach|flatMap|filter|reduce)$/.test(call.getExpression().getText()));
        });

        expect(offenders.map((node) => node.getStartLineNumber())).toEqual([]);
    });
});

// PU5 QA Q2 (BR1): a PO with an old `rm_id` line (item_id null) shows on no other Purchase screen (po BR3, S12), so the payment
// reads skip it too. The old PO has terms and a payment; the item PO has the same shape. Only the item PO may show.
describe("payment reads — a PO with an old rm_id line is not listed (BR1, PU5 QA Q2)", () => {
    const OLD_RM_ID = `${PAYMENT_PREFIX}-old-rm`;

    /** Writes an old line (`rm_id`, no item key) on a seeded PO, as production holds it (legacy-rows guard). */
    const addOldLine = async (poId: string): Promise<void> => {
        await legacyRm.deleteMany({ where: { id: OLD_RM_ID } });
        const rm = await legacyRm.create({ data: { id: OLD_RM_ID, slug: OLD_RM_ID, barcode: `${PAYMENT_PREFIX.toUpperCase()}OLD`, name: "Old RM", is_others: false, updated_by: "pu5r-fixture@test.local" } });
        await prisma.purchaseOrderItem.create({ data: {
            slug: `${PAYMENT_PREFIX}-old-line`, po_id: poId, rm_id: rm.id, rm_code_snapshot: rm.barcode, rm_name_snapshot: rm.name,
            ordered_qty: 1, manual_qty: 0, unit_price: 1,
        } });
    };
    const removeOldLine = async (): Promise<void> => {
        await prisma.purchaseOrderItem.deleteMany({ where: { slug: `${PAYMENT_PREFIX}-old-line` } });
        await legacyRm.deleteMany({ where: { id: OLD_RM_ID } });
    };
    /** One old-line PO and one item PO, same amounts, own suppliers. Runs `body`, then removes the old line before the PO cleanup. */
    const withBothPo = async (body: () => Promise<void>): Promise<void> => {
        const terms = [{ due: "2027-01-20", amount: 100 }];
        const payments = [{ amount: 10, paid_on: "2027-01-04" }];
        const old = await seedPo({ key: "OLD", supplier: "old", supplierName: "Supplier Old", payable: 100, terms, payments });
        await seedPo({ key: "NEW", supplier: "new", supplierName: "Supplier New", payable: 100, terms, payments });
        await addOldLine(old.id);
        try { await body(); } finally { await removeOldLine(); }
    };

    test("listTerms shows only the item PO", async () => {
        await withBothPo(async () => {
            const result = await listTerms(termQuery(), ALL_READER, JAN_15);

            expect(result.items.map((row) => row.po.po_number)).toEqual(["PU5R-NEW"]);
            expect(result.total).toBe(1);
        });
    });

    test("getSummary counts only the item PO", async () => {
        await withBothPo(async () => {
            const result = await getSummary(summaryQuery(), ALL_READER, JAN_15);

            expect(result.total_value.amount_idr).toBe(100);
            expect(result.total_paid.amount_idr).toBe(10);
            expect(result.outstanding.amount_idr).toBe(90);
        });
    });

    test("getForecast counts only the item PO", async () => {
        await withBothPo(async () => {
            const result = await getForecast(forecastQuery({ month: "2027-01" }), ALL_READER, JAN_15);

            expect(result.total).toMatchObject({ amount_idr: 100, term_count: 1 });
        });
    });

    test("listPayments shows only the payment of the item PO", async () => {
        await withBothPo(async () => {
            const result = await listPayments(paymentQuery(), ALL_READER);

            expect(result.items.map((row) => row.po.po_number)).toEqual(["PU5R-NEW"]);
            expect(result.total).toBe(1);
        });
    });

    test("listSuppliers lists only the supplier of the item PO", async () => {
        await withBothPo(async () => {
            const result = await listSuppliers(supplierQuery(), ALL_READER);

            expect(result.items.map((row) => row.slug)).toEqual(["pu5r-sup-new"]);
        });
    });
});
