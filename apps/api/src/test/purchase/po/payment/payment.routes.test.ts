import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../setup.js";
import { ResponsePurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import { cleanupPaymentFixtures, openTermSlug, readTerms, seedPaymentPo, todayFixture, type PaymentPoFixture } from "./payment.fixture.js";

const PREFIX = "ptt-rt";
const base = (slug: string) => `/api/app/purchase/po/${slug}`;
let po: PaymentPoFixture;
let superToken = ""; let payToken = ""; let readToken = ""; let noPermToken = ""; let importPayToken = ""; let localPayOnlyToken = "";

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "ptt-super@test.local" });
    payToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:pay"], is_system: false, email: "ptt-pay@test.local" });
    readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read"], is_system: false, email: "ptt-read@test.local" });
    noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "ptt-none@test.local" });
    importPayToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:import:read", "purchase:po:import:pay"], is_system: false, email: "ptt-import@test.local" });
    localPayOnlyToken = payToken;
});
beforeEach(async () => {
    po = await seedPaymentPo(PREFIX);
    await prisma.loggingActivity.deleteMany({ where: { email: { startsWith: "ptt-" } } });
});
afterAll(async () => {
    await cleanupPaymentFixtures(PREFIX);
    await cleanupPaymentFixtures(`${PREFIX}-imp`);
    await prisma.loggingActivity.deleteMany({ where: { email: { startsWith: "ptt-" } } });
});

const headers = (token?: string) => ({ "content-type": "application/json", ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }) });
const version = async (): Promise<number> => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { version: true } })).version;
const day = (): string => todayFixture().toISOString().slice(0, 10);
const createBody = async (over: Record<string, unknown> = {}) => ({ amount: "600", paid_on: day(), term_slug: await openTermSlug(po.id), expected_version: await version(), idempotency_key: randomUUID(), ...over });
const postPayment = async (token: string | undefined, body: unknown, slug = po.slug) =>
    app.request(`${base(slug)}/payments`, { method: "POST", headers: headers(token), body: JSON.stringify(body) });
// The cancel body needs an idempotency key (S11); a test that checks the key itself passes its own or uses `cancelRaw`.
const cancelRaw = async (token: string | undefined, paymentSlug: string, body: unknown, slug = po.slug) =>
    app.request(`${base(slug)}/payments/${paymentSlug}/cancel`, { method: "POST", headers: headers(token), body: JSON.stringify(body) });
const cancelPayment = (token: string | undefined, paymentSlug: string, body: Record<string, unknown>, slug = po.slug) =>
    cancelRaw(token, paymentSlug, { idempotency_key: randomUUID(), ...body }, slug);
const paymentCount = () => prisma.purchaseOrderPayment.count({ where: { po_id: po.id } });
const activityRows = (description: string) => prisma.loggingActivity.count({ where: { email: { startsWith: "ptt-" }, description: { startsWith: description } } });
const firstPaymentSlug = async () => (await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { po_id: po.id } })).slug;

describe("POST /:slug/payments", () => {
    test("401 without a token and 403 without a pay key; nothing is stored", async () => {
        expect((await postPayment(undefined, await createBody())).status).toBe(401);
        expect((await postPayment(noPermToken, await createBody())).status).toBe(403);
        expect((await postPayment(readToken, await createBody())).status).toBe(403);
        expect(await paymentCount()).toBe(0);
    });

    test("BE-SEC-05: the activity line names the started production rows of the first payment only, and a replay logs nothing", async () => {
        const first = await createBody({ amount: "100" });
        expect((await postPayment(payToken, first)).status).toBe(201);
        expect((await postPayment(payToken, await createBody({ amount: "100" }))).status).toBe(201);
        expect((await postPayment(payToken, first)).status).toBe(201);

        const rows = await prisma.loggingActivity.findMany({ where: { email: { startsWith: "ptt-" } }, orderBy: { created_at: "asc" }, select: { description: true } });
        const descriptions = rows.map((row) => row.description);
        expect(descriptions).toHaveLength(2);
        expect(descriptions.filter((text) => text.includes("(produksi dimulai: 1 item)"))).toHaveLength(1);
        expect(descriptions.filter((text) => text.includes("produksi dimulai"))).toHaveLength(1);
    });

    test("201 returns the PO detail with the payment, updates the terms, and writes one activity row", async () => {
        const res = await postPayment(payToken, await createBody({ amount: "1500", note: "Transfer" }));
        expect(res.status).toBe(201);
        const json = await res.json();
        const parsed = ResponsePurchaseOrderSchema.safeParse(json.data);
        expect(parsed.success).toBe(true);
        expect(json.data).toMatchObject({ slug: po.slug, payment_status: "PARTIALLY_PAID", payment_summary: { total_amount: 3000, paid_amount: 1500, remaining_amount: 1500 } });
        expect(json.data.payments).toHaveLength(1);
        expect(json.data.payments[0]).toMatchObject({ amount: 1500, note: "Transfer", source: "MANUAL", status: "ACTIVE", created_by: "ptt-pay@test.local" });
        // po-payment-term BR4: money past the target stays on the next term, which stays open.
        expect((await readTerms(po.id)).map((row) => [row.amount, row.paid])).toEqual([["1000.00", "1000.00"], ["1000.00", "500.00"], ["1000.00", "0.00"]]);
        expect(await activityRows("Pembayaran Purchase Order dicatat")).toBe(1);
    });

    test("AC5: 3.000,01 on a payable of 3.000 is 422 at the amount field with the Indonesian message and stores nothing", async () => {
        const res = await postPayment(payToken, await createBody({ amount: "3000.01" }));
        expect(res.status).toBe(422);
        const json = await res.json();
        expect(json).toMatchObject({ code: "VALIDATION_ERROR", message: "Nominal melebihi sisa pembayaran PO (3.000,00)", details: [{ path: ["amount"] }] });
        expect(await paymentCount()).toBe(0);
    });

    test("AC6: amount 0, -5, 3 decimals, text, and missing are 422 and store nothing", async () => {
        for (const amount of ["0", -5, "-5", "10.123", "abc", "", 0, null]) {
            const res = await postPayment(payToken, await createBody({ amount }));
            expect(res.status).toBe(422);
        }
        const { amount: _omit, ...withoutAmount } = await createBody();
        expect((await postPayment(payToken, withoutAmount)).status).toBe(422);
        expect(await paymentCount()).toBe(0);
    });

    test("AB1: a client that sends term amounts, a term state, or an IDR amount is 422 and stores nothing", async () => {
        for (const extra of [
            { terms: [{ slug: po.terms[0]!.slug, amount: 3000 }] },
            { payment_terms: [{ amount: 1 }] },
            { amount_idr: "1" },
            { status: "PAID" },
            { source: "LEGACY" },
            { paid_amount: "3000" },
        ]) {
            const res = await postPayment(payToken, await createBody(extra));
            expect(res.status).toBe(422);
            expect((await res.json()).code).toBe("VALIDATION_ERROR");
        }
        expect(await paymentCount()).toBe(0);
        expect((await readTerms(po.id)).every((row) => row.paid === "0.00")).toBe(true);
    });

    test("a bad key, a missing version, a bad date, and a long note are 422", async () => {
        for (const over of [{ idempotency_key: "not-a-uuid" }, { expected_version: 0 }, { paid_on: "yesterday" }, { note: "x".repeat(501) }]) {
            expect((await postPayment(payToken, await createBody(over))).status).toBe(422);
        }
        const { idempotency_key: _key, ...withoutKey } = await createBody();
        expect((await postPayment(payToken, withoutKey)).status).toBe(422);
    });

    test("AC11: a DRAFT or CANCELLED PO is 422 VALIDATION_ERROR with the status message", async () => {
        for (const status of ["DRAFT", "CANCELLED"] as const) {
            await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status } });
            // The status guard runs before the version guard: a stale version on a DRAFT still answers the status message.
            for (const expected_version of [await version(), 99]) {
                const res = await postPayment(payToken, await createBody({ expected_version }));
                expect(res.status).toBe(422);
                expect(await res.json()).toMatchObject({ code: "VALIDATION_ERROR", message: "Termin Purchase Order tidak dapat dibayar pada status ini" });
            }
        }
        expect(await paymentCount()).toBe(0);
    });

    test("AC12 and AB4: a payer with only the local pay key gets 403 on an import PO and nothing is stored", async () => {
        const importPo = await seedPaymentPo(`${PREFIX}-imp`, { source: "IMPORT" });
        const importVersion = (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: importPo.id }, select: { version: true } })).version;
        const res = await postPayment(localPayOnlyToken, { amount: "100", paid_on: day(), term_slug: importPo.terms[0]!.slug, expected_version: importVersion, idempotency_key: randomUUID() }, importPo.slug);
        expect(res.status).toBe(403);
        expect(await prisma.purchaseOrderPayment.count({ where: { po_id: importPo.id } })).toBe(0);
        // The import payer is allowed on the import PO, and refused on the local PO.
        const ok = await postPayment(importPayToken, { amount: "100", paid_on: day(), term_slug: importPo.terms[0]!.slug, expected_version: importVersion, idempotency_key: randomUUID() }, importPo.slug);
        expect(ok.status).toBe(201);
        expect((await postPayment(importPayToken, await createBody())).status).toBe(403);
        expect(await paymentCount()).toBe(0);
    });

    test("404 for an unknown PO", async () => {
        expect((await postPayment(payToken, await createBody(), "missing-po")).status).toBe(404);
    });

    test("409 STALE_PURCHASE_ORDER_VERSION for an old version", async () => {
        const res = await postPayment(payToken, await createBody({ expected_version: 1 }));
        expect(res.status).toBe(409);
        expect((await res.json()).code).toBe("STALE_PURCHASE_ORDER_VERSION");
        expect(await paymentCount()).toBe(0);
    });

    test("AC1b: 422 at paid_on for a date before the PO was created, and nothing is stored", async () => {
        const res = await postPayment(payToken, await createBody({ paid_on: "2026-01-04" }));
        expect(res.status).toBe(422);
        expect(await res.json()).toMatchObject({ code: "VALIDATION_ERROR", message: "Tanggal bayar tidak boleh sebelum PO dibuat", details: [{ path: ["paid_on"] }] });
        expect(await paymentCount()).toBe(0);
    });

    test("S11: a replay answers 201 with the same detail, stores one payment, and writes one activity row", async () => {
        const body = await createBody();
        const first = await postPayment(payToken, body);
        const replay = await postPayment(payToken, body);
        expect(first.status).toBe(201);
        expect(replay.status).toBe(201);
        expect((await replay.json()).data.version).toBe((await first.json()).data.version);
        expect(await paymentCount()).toBe(1);
        expect(await activityRows("Pembayaran Purchase Order dicatat")).toBe(1);
    });

    test("409 IDEMPOTENCY_CONFLICT for a key with another payload", async () => {
        const body = await createBody();
        await postPayment(payToken, body);
        const res = await postPayment(payToken, { ...body, amount: "700" });
        expect(res.status).toBe(409);
        expect((await res.json()).code).toBe("IDEMPOTENCY_CONFLICT");
        expect(await paymentCount()).toBe(1);
    });

    test("a system token records a payment (setup path) and the PO becomes PAID with the whole remaining", async () => {
        const res = await postPayment(superToken, await createBody({ amount: "3000" }));
        expect(res.status).toBe(201);
        expect((await res.json()).data.payment_status).toBe("PAID");
    });
});

describe("POST /:slug/payments/:payment_slug/cancel", () => {
    const recordOne = async (amount = "600") => {
        expect((await postPayment(payToken, await createBody({ amount }))).status).toBe(201);
        return firstPaymentSlug();
    };

    test("401 without a token and 403 without a pay key; the payment stays active", async () => {
        const slug = await recordOne();
        const body = { note: "Salah", expected_version: await version() };
        expect((await cancelPayment(undefined, slug, body)).status).toBe(401);
        expect((await cancelPayment(noPermToken, slug, body)).status).toBe(403);
        expect((await cancelPayment(readToken, slug, body)).status).toBe(403);
        expect((await cancelPayment(importPayToken, slug, body)).status).toBe(403);
        expect((await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { slug } })).status).toBe("ACTIVE");
    });

    test("200 returns the PO detail, keeps the row with the note, recomputes the terms, and writes one activity row", async () => {
        const slug = await recordOne();
        const res = await cancelPayment(payToken, slug, { note: "Salah nominal", expected_version: await version() });
        expect(res.status).toBe(200);
        const json = await res.json();
        expect(ResponsePurchaseOrderSchema.safeParse(json.data).success).toBe(true);
        expect(json.data).toMatchObject({ payment_status: "UNPAID", payment_summary: { paid_amount: 0, remaining_amount: 3000 } });
        expect(json.data.payments[0]).toMatchObject({ status: "CANCELLED", cancel_note: "Salah nominal", cancelled_by: "ptt-pay@test.local" });
        expect((await readTerms(po.id)).map((row) => row.amount)).toEqual(["1000.00", "1000.00", "1000.00"]);
        expect(await activityRows("Pembayaran Purchase Order dibatalkan")).toBe(1);
    });

    test("AC9: a missing, empty, blank, or 501-character note is 422 and nothing changes", async () => {
        const slug = await recordOne();
        const current = await version();
        for (const body of [{ expected_version: current }, { note: "", expected_version: current }, { note: "   ", expected_version: current }, { note: "x".repeat(501), expected_version: current }, { note: 5, expected_version: current }]) {
            expect((await cancelPayment(payToken, slug, body)).status).toBe(422);
        }
        expect((await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { slug } })).status).toBe("ACTIVE");
        expect(await version()).toBe(current);
    });

    test("AC8b: a body without idempotency_key is 422 and nothing changes", async () => {
        const slug = await recordOne();
        expect((await cancelRaw(payToken, slug, { note: "Salah", expected_version: await version() })).status).toBe(422);
        expect((await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { slug } })).status).toBe("ACTIVE");
    });

    test("AC8b: a resend with the same key answers 200 with the detail and writes one activity row; another note is 409 IDEMPOTENCY_CONFLICT", async () => {
        const slug = await recordOne();
        const body = { note: "Salah nominal", expected_version: await version(), idempotency_key: randomUUID() };
        const first = await cancelPayment(payToken, slug, body);
        const replay = await cancelPayment(payToken, slug, body);
        expect(first.status).toBe(200);
        expect(replay.status).toBe(200);
        expect((await replay.json()).data.version).toBe((await first.json()).data.version);
        expect(await activityRows("Pembayaran Purchase Order dibatalkan")).toBe(1);
        const conflict = await cancelPayment(payToken, slug, { ...body, note: "Catatan lain" });
        expect(conflict.status).toBe(409);
        expect((await conflict.json()).code).toBe("IDEMPOTENCY_CONFLICT");
    });

    test("a strict body refuses extra fields, and the amount cannot be sent", async () => {
        const slug = await recordOne();
        const res = await cancelPayment(payToken, slug, { note: "x", expected_version: await version(), amount: "1" });
        expect(res.status).toBe(422);
    });

    test("409 PAYMENT_ALREADY_CANCELLED on the second cancel", async () => {
        const slug = await recordOne();
        expect((await cancelPayment(payToken, slug, { note: "Salah", expected_version: await version() })).status).toBe(200);
        const res = await cancelPayment(payToken, slug, { note: "Lagi", expected_version: await version() });
        expect(res.status).toBe(409);
        expect((await res.json()).code).toBe("PAYMENT_ALREADY_CANCELLED");
    });

    test("409 STALE_PURCHASE_ORDER_VERSION for an old version", async () => {
        const slug = await recordOne();
        const res = await cancelPayment(payToken, slug, { note: "Salah", expected_version: 1 });
        expect(res.status).toBe(409);
        expect((await res.json()).code).toBe("STALE_PURCHASE_ORDER_VERSION");
    });

    test("404 for a payment of another PO and for an unknown PO or payment", async () => {
        const slug = await recordOne();
        const other = await seedPaymentPo(`${PREFIX}-imp`);
        const otherVersion = (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: other.id }, select: { version: true } })).version;
        expect((await cancelPayment(superToken, slug, { note: "x", expected_version: otherVersion }, other.slug)).status).toBe(404);
        expect((await cancelPayment(superToken, "pay-missing", { note: "x", expected_version: await version() })).status).toBe(404);
        expect((await cancelPayment(superToken, slug, { note: "x", expected_version: 1 }, "missing-po")).status).toBe(404);
        expect((await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { slug } })).status).toBe("ACTIVE");
    });
});

describe("removed and absent routes", () => {
    test("AC10: no endpoint edits or deletes a payment (404), even for a system token", async () => {
        const created = await postPayment(payToken, await createBody());
        expect(created.status).toBe(201);
        const slug = await firstPaymentSlug();
        for (const method of ["PATCH", "PUT", "DELETE"]) {
            const res = await app.request(`${base(po.slug)}/payments/${slug}`, { method, headers: headers(superToken), body: method === "DELETE" ? undefined : JSON.stringify({ amount: "1" }) });
            expect(res.status).toBe(404);
        }
        const stored = await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { slug } });
        expect(stored.amount.toFixed(2)).toBe("600.00");
    });

    test("AC10: the old pay and unpay paths are 404 (route removed), even for a system token", async () => {
        const term = po.terms[0]!.slug;
        const paid = await app.request(`${base(po.slug)}/payment-terms/${term}/pay`, { method: "PATCH", headers: headers(superToken), body: JSON.stringify({ expected_version: await version() }) });
        const unpaid = await app.request(`${base(po.slug)}/payment-terms/${term}/unpay`, { method: "PATCH", headers: headers(superToken), body: JSON.stringify({ expected_version: await version(), reason: "x" }) });
        expect(paid.status).toBe(404);
        expect(unpaid.status).toBe(404);
        expect((await readTerms(po.id)).every((row) => row.status === "UNPAID")).toBe(true);
    });
});
