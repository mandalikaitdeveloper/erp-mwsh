import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import {
    ResponsePurchasePaymentForecastSchema,
    ResponsePurchasePaymentPaymentListSchema,
    ResponsePurchasePaymentSummarySchema,
    ResponsePurchasePaymentSupplierListSchema,
    ResponsePurchasePaymentTermListSchema,
} from "@erp/shared/purchase/payment/payment.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupPaymentFixtures as cleanupPoPaymentFixtures, seedPaymentPo, todayFixture, type PaymentPoFixture } from "../po/payment/payment.fixture.js";
import { cleanupPaymentFixtures, seedPo, seedPoA } from "./payment.fixture.js";

// Purchase Payment reads, route layer (T11; README AC11, AC18, AC19, AC24, AC25, AB1, AB6, BR10, BR17, BR18, BR19).
const BASE = "/api/app/purchase/payment";
const SCOPE = "search=PU5R-";
const PAYER_PREFIX = "pu5r-pay";

const tokenOf = (perms: string[], email: string): Promise<string> =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });

let superToken = "";
let allReadToken = "";
let localReadToken = "";
let noPaymentReadToken = "";
let noCategoryToken = "";
let payerToken = "";
let readerNoPayToken = "";

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "pu5r-super@test.local" });
    allReadToken = await tokenOf(["purchase:payment:read", "purchase:po:fragrance:read", "purchase:po:import:read", "purchase:po:local:read"], "pu5r-all@test.local");
    localReadToken = await tokenOf(["purchase:payment:read", "purchase:po:local:read"], "pu5r-local@test.local");
    noPaymentReadToken = await tokenOf(["purchase:po:local:read", "purchase:po:import:read", "purchase:po:fragrance:read"], "pu5r-nopay@test.local");
    noCategoryToken = await tokenOf(["purchase:payment:read"], "pu5r-nocat@test.local");
    payerToken = await tokenOf(["purchase:payment:read", "purchase:po:local:read", "purchase:po:local:pay"], "pu5r-payer@test.local");
    readerNoPayToken = localReadToken;
});

beforeEach(cleanupPaymentFixtures);
afterEach(cleanupPaymentFixtures);
afterAll(async () => {
    await cleanupPoPaymentFixtures(PAYER_PREFIX);
    await prisma.loggingActivity.deleteMany({ where: { email: { startsWith: "pu5r-" } } });
});

const get = (path: string, token?: string) =>
    app.request(`${BASE}${path}`, { headers: token === undefined ? {} : { Authorization: `Bearer ${token}` } });

const READS = ["/summary", "/terms", "/payments", "/forecast", "/suppliers"] as const;

describe("month filters reach the service (BR25, BR28)", () => {
    test("due_month narrows /summary and /terms, and paid_month narrows /payments", async () => {
        await seedPoA();
        const january = await Promise.all(["/summary?due_month=2027-01", "/terms?due_month=2027-01", "/payments?paid_month=2027-01"]
            .map(async (path) => (await get(`${path}&${SCOPE}`, allReadToken)).json()));
        const february = await Promise.all(["/summary?due_month=2027-02", "/terms?due_month=2027-02", "/payments?paid_month=2027-02"]
            .map(async (path) => (await get(`${path}&${SCOPE}`, allReadToken)).json()));

        expect(january.map((body) => body.data.total ?? body.data.total_value.amount_idr)).toEqual([100_000_000, 3, 1]);
        expect(february.map((body) => body.data.total ?? body.data.total_value.amount_idr)).toEqual([0, 0, 0]);
    });
});

describe("every read: 401, 403, and 400", () => {
    test.each(READS)("%s answers 401 without a token", async (path) => {
        expect((await get(path)).status).toBe(401);
    });

    test.each(READS)("%s answers 403 without purchase:payment:read, even with every category read key (AC24)", async (path) => {
        expect((await get(path, noPaymentReadToken)).status).toBe(403);
    });

    test.each(READS)("%s answers 403 with purchase:payment:read and no category read key", async (path) => {
        expect((await get(path, noCategoryToken)).status).toBe(403);
    });

    test.each(READS)("%s answers 400 on an unknown query field", async (path) => {
        const res = await get(`${path}?bogus=1`, allReadToken);
        expect(res.status).toBe(400);
        expect((await res.json()).code).toBe("VALIDATION_ERROR");
    });

    test("400 on a bad enum, a bad take, a reversed due range, a bad month, and a month before the current month", async () => {
        for (const path of ["/summary?set=none", "/terms?status=LATE", "/terms?take=101", "/payments?take=0", "/suppliers?take=51",
            "/terms?due_from=2027-02-01&due_to=2027-01-01", "/terms?due_from=2027-02-30", "/forecast?month=2027-13", "/forecast?month=2000-01",
            "/summary?due_month=2026-13", "/terms?due_month=1999-12", "/payments?paid_month=2026-13", "/payments?paid_month=0000-01",
            "/payments?due_month=2026-11", "/forecast?due_month=2026-11"]) {
            const res = await get(path, allReadToken);
            expect({ path, status: res.status }).toEqual({ path, status: 400 });
        }
    });
});

describe("reads answer the shared response schemas (L034)", () => {
    test("all five reads parse strictly with the shared schema, for a token that holds exactly the read keys", async () => {
        await seedPoA();
        await seedPo({ key: "B", payable: 20_000_000 });

        const summary = await (await get(`/summary?${SCOPE}`, allReadToken)).json();
        const terms = await (await get(`/terms?${SCOPE}`, allReadToken)).json();
        const payments = await (await get(`/payments?${SCOPE}`, allReadToken)).json();
        const forecast = await (await get(`/forecast?${SCOPE}`, allReadToken)).json();
        const suppliers = await (await get(`/suppliers?search=Supplier`, allReadToken)).json();

        expect(ResponsePurchasePaymentSummarySchema.safeParse(summary.data).success).toBe(true);
        expect(ResponsePurchasePaymentTermListSchema.safeParse(terms.data).success).toBe(true);
        expect(ResponsePurchasePaymentPaymentListSchema.safeParse(payments.data).success).toBe(true);
        expect(ResponsePurchasePaymentForecastSchema.safeParse(forecast.data).success).toBe(true);
        expect(ResponsePurchasePaymentSupplierListSchema.safeParse(suppliers.data).success).toBe(true);
        expect(summary.data.total_value.lines).toEqual([{ currency: "IDR", amount: 120_000_000 }]);
        expect(terms.data.items.map((row: { po: { po_number: string } }) => row.po.po_number).sort()).toEqual(["PU5R-A", "PU5R-A", "PU5R-A", "PU5R-B"]);
        expect(payments.data.items).toHaveLength(1);
    });

    test("a system token reads, and the list window above 10,000 rows is 400", async () => {
        expect((await get(`/summary?${SCOPE}`, superToken)).status).toBe(200);
        expect((await get(`/terms?${SCOPE}&page=101&take=100`, superToken)).status).toBe(400);
    });

    test("the reads write no activity log row (BR16)", async () => {
        await seedPoA();
        const before = await prisma.loggingActivity.count();

        for (const path of READS) expect((await get(`${path}?${SCOPE}`, allReadToken)).status).toBe(200);

        expect(await prisma.loggingActivity.count()).toBe(before);
    });
});

describe("category scope (AC18, AB1, BR17)", () => {
    test("AC18, AB1: a LOCAL-only reader sees no IMPORT or FRAGRANCE term and no such amount in the cards", async () => {
        await seedPo({ key: "L1", category: "LOCAL", payable: 100, terms: [{ due: "2099-01-20", amount: 100 }] });
        await seedPo({ key: "I1", category: "IMPORT", payable: 200, terms: [{ due: "2099-01-20", amount: 200 }] });
        await seedPo({ key: "F1", category: "FRAGRANCE", payable: 400, terms: [{ due: "2099-01-20", amount: 400 }] });

        const terms = await (await get(`/terms?${SCOPE}`, localReadToken)).json();
        const summary = await (await get(`/summary?${SCOPE}`, localReadToken)).json();
        const outside = await (await get(`/terms?${SCOPE}&category=IMPORT`, localReadToken)).json();
        const outsideCards = await (await get(`/summary?${SCOPE}&category=IMPORT`, localReadToken)).json();
        const outsideForecast = await (await get(`/forecast?${SCOPE}&category=IMPORT&month=2099-01`, localReadToken)).json();

        expect(terms.data.items.map((row: { category: string }) => row.category)).toEqual(["LOCAL"]);
        expect(summary.data.total_value.amount_idr).toBe(100);
        expect(outside.data).toMatchObject({ items: [], total: 0 });
        expect(outsideCards.data.total_value).toEqual({ lines: [], amount_idr: 0 });
        expect(outsideForecast.data.total).toMatchObject({ term_count: 0, amount_idr: 0 });
    });
});

describe("supplier filter outside the token scope (S05, T02, AB1)", () => {
    test.each(["IMPORT", "FRAGRANCE"] as const)("a LOCAL-only token with the supplier_slug of a %s-only supplier gets no row and zero totals", async (category) => {
        await seedPo({ key: "L1", category: "LOCAL", payable: 100, terms: [{ due: "2099-01-20", amount: 100 }] });
        await seedPo({ key: "X1", category, payable: 200, terms: [{ due: "2099-01-20", amount: 200 }], payments: [{ amount: 20, paid_on: "2027-01-02" }] });
        const filter = `${SCOPE}&supplier_slug=pu5r-sup-${category.toLowerCase()}`;

        const terms = await (await get(`/terms?${filter}`, localReadToken)).json();
        const payments = await (await get(`/payments?${filter}&set=all`, localReadToken)).json();
        const summary = await (await get(`/summary?${filter}&set=all`, localReadToken)).json();
        const forecast = await (await get(`/forecast?${filter}&month=2099-01`, localReadToken)).json();
        const own = await (await get(`/summary?${SCOPE}&set=all`, localReadToken)).json();

        expect(terms.data).toMatchObject({ items: [], total: 0 });
        expect(payments.data).toMatchObject({ items: [], total: 0 });
        expect(summary.data.total_value).toEqual({ lines: [], amount_idr: 0 });
        expect(summary.data.total_paid).toEqual({ lines: [], amount_idr: 0 });
        expect(forecast.data.total).toMatchObject({ term_count: 0, amount_idr: 0 });
        expect(own.data.total_value.amount_idr).toBe(100);
    });
});

describe("recording a payment from the page keeps the PO rules (BR10, BR18, BR19)", () => {
    let po: PaymentPoFixture;
    beforeEach(async () => {
        po = await seedPaymentPo(PAYER_PREFIX, { amounts: [1000, 1000, 1000] });
    });
    afterEach(() => cleanupPoPaymentFixtures(PAYER_PREFIX));

    const pay = (token: string, amount: string) => app.request(`/api/app/purchase/po/${po.slug}/payments`, {
        method: "POST",
        headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ amount, paid_on: todayFixture().toISOString().slice(0, 10), term_slug: po.terms[0]!.slug, expected_version: po.version, idempotency_key: randomUUID() }),
    });
    const paymentCount = () => prisma.purchaseOrderPayment.count({ where: { po_id: po.id } });
    const poNumber = async () => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { po_number: true } })).po_number!;

    test("AC11: term 2 without an invoice is paid with 201 and shows Missing Invoice on the page (a missing invoice does not block)", async () => {
        expect((await pay(payerToken, "2000")).status).toBe(201);

        const terms = await (await get(`/terms?search=${await poNumber()}`, payerToken)).json();

        expect(terms.data.items.map((row: { term_number: number }) => row.term_number)).toEqual([1, 2, 3]);
        expect(terms.data.items[0]).toMatchObject({ status: "PAID" });
        expect(terms.data.items[2]).toMatchObject({ paid_amount: 0, flags: { partially_paid: false } });
        expect(terms.data.items[1]).toMatchObject({ status: "PAID", flags: { missing_invoice: true } });
    });

    test("AC19: an amount above the PO remainder is 422 and stores nothing", async () => {
        expect((await pay(payerToken, "3000.01")).status).toBe(422);
        expect(await paymentCount()).toBe(0);
    });

    test("AC25, AB6: purchase:payment:read and the category read key without the pay key get 403 and store nothing", async () => {
        const res = await pay(readerNoPayToken, "1000");

        expect(res.status).toBe(403);
        expect(await paymentCount()).toBe(0);
    });
});
