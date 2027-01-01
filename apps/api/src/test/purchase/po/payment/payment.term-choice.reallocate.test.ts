import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { ResponsePurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import { reallocatePurchaseOrderTerms } from "../../../../modules/application/purchase/internal/purchase-order.shared.js";
import { amendPurchaseOrder } from "../../../../modules/application/purchase/po/amend/amend.service.js";
import { detail } from "../../../../modules/application/purchase/po/po.service.js";
import { cancelPurchaseOrderPayment } from "../../../../modules/application/purchase/po/payment-term/payment-term.service.js";
import { approvePurchaseOrderRevision } from "../../../../modules/application/purchase/po/revision/revision.service.js";
import { readSignedDocumentPart } from "../../../../modules/application/purchase/po/signed-document/signed-document.upload.shared.js";
import { signedFile } from "../../../fixtures/signed-document.js";
import { cleanupUnitFixtures } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { cleanupItemQcPos, ITEM_QC_ACTOR, seedItemOrderedPo } from "../po-item-qc.fixture.js";
import { cleanupQcRows } from "../../../qc/qc.fixture.js";
import type { RequestUser } from "../../../../types/index.js";
import {
    PAYMENT_FIXTURE_ACTOR as ACTOR, cleanupPaymentFixtures, dayOf, paymentFixtureSystem as system, readTerms, seedPaymentPo,
    type PaymentPoFixture,
} from "./payment.fixture.js";

// po-payment-term T8: the reallocation replays the stored remainder choice and the created terms (BR7, BR8, BR10).
// bun test --serial src/test/purchase/po/payment/payment.term-choice.reallocate.test.ts

const PREFIX = "ptt-choice";
const TEN_MILLION = 10_000_000;
let po: PaymentPoFixture;
let clock = 0;

beforeEach(async () => {
    po = await seedPaymentPo(PREFIX, { amounts: [TEN_MILLION, TEN_MILLION], dueDates: ["2027-01-15", "2027-02-15"] });
});
afterAll(async () => { await cleanupPaymentFixtures(PREFIX); });

type Choice = "KEEP" | "MOVE" | null;

const currentVersion = async (poId = po.id): Promise<number> => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: poId }, select: { version: true } })).version;
const view = async () => (await readTerms(po.id)).map((row) => [row.amount, row.paid, row.status]);
const termRows = () => prisma.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });

/**
 * Seed one MANUAL payment with its stored choice (the record path stores it from T9 on), with the term it created when
 * `createsTermDue` is set, and reallocate. Each payment gets a later `created_at`: the allocation runs in record order.
 */
async function seedPayment(amount: number, choice: Choice, createsTermDue?: string, poId = po.id): Promise<{ id: string; slug: string; termId: string | null }> {
    clock += 1;
    return prisma.$transaction(async (tx) => {
        const payment = await tx.purchaseOrderPayment.create({
            data: {
                slug: `${PREFIX}-pay-${randomUUID().slice(0, 12)}`, po_id: poId, amount, amount_idr: amount, paid_on: dayOf("2026-02-01"), source: "MANUAL",
                idempotency_key: randomUUID(), created_by: ACTOR, remainder_choice: choice, created_at: new Date(Date.UTC(2026, 1, 1, 0, 0, clock)),
            },
        });
        let termId: string | null = null;
        if (createsTermDue !== undefined) {
            const last = await tx.purchaseOrderPaymentTerm.findFirstOrThrow({ where: { po_id: poId }, orderBy: { sort_order: "desc" } });
            termId = (await tx.purchaseOrderPaymentTerm.create({
                data: {
                    slug: `${PREFIX}-term-${randomUUID().slice(0, 12)}`, po_id: poId, sort_order: last.sort_order + 1, due_date: dayOf(createsTermDue),
                    planned_amount: 0, planned_amount_idr: 0, amount: 0, amount_idr: 0, percent_of_total: 0.01, created_by_payment_id: payment.id,
                },
            })).id;
        }
        await reallocatePurchaseOrderTerms(tx, { id: poId, exchange_rate: new Prisma.Decimal(1) });
        return { id: payment.id, slug: payment.slug, termId };
    });
}

const cancel = async (paymentSlug: string) =>
    (await cancelPurchaseOrderPayment(po.slug, paymentSlug, { note: "Salah input", expected_version: await currentVersion(), idempotency_key: randomUUID() }, system, ACTOR)).data;

/** AC6: Termin 1 paid in full, then Rp 7.000.000 on Termin 2 with `Pindah`; Termin 3 of Rp 3.000.000 exists. */
async function seedCreatedTerm(): Promise<{ payment: { id: string; slug: string }; termId: string }> {
    await seedPayment(TEN_MILLION, "KEEP");
    const payment = await seedPayment(7_000_000, "MOVE", "2027-03-01");
    return { payment, termId: payment.termId! };
}

describe("reallocation with stored choices", () => {
    test("AC6/AC10: the created term holds Rp 3.000.000; cancelling its payment removes it and Termin 2 is open at Rp 10.000.000", async () => {
        const { payment } = await seedCreatedTerm();
        expect(await view()).toEqual([["10000000.00", "10000000.00", "PAID"], ["7000000.00", "7000000.00", "PAID"], ["3000000.00", "0.00", "UNPAID"]]);

        const data = await cancel(payment.slug);

        expect(await view()).toEqual([["10000000.00", "10000000.00", "PAID"], ["10000000.00", "0.00", "UNPAID"]]);
        expect(data.payment_terms).toHaveLength(2);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.id, type: "PAYMENT_CANCELLED" } })).toBe(1);
    });

    test("AC11: after a cancel, the earlier KEEP payment stays on Termin 1 with remainder Rp 6.000.000", async () => {
        await seedPayment(4_000_000, "KEEP");
        const second = await seedPayment(6_000_000, "KEEP");

        await cancel(second.slug);

        expect(await view()).toEqual([["10000000.00", "4000000.00", "UNPAID"], ["10000000.00", "0.00", "UNPAID"]]);
    });

    test("AC15: after a cancel of the MOVE payment, a later KEEP payment moves to Termin 1", async () => {
        const first = await seedPayment(4_000_000, "MOVE");
        await seedPayment(5_000_000, "KEEP");
        expect(await view()).toEqual([["4000000.00", "4000000.00", "PAID"], ["16000000.00", "5000000.00", "UNPAID"]]);

        await cancel(first.slug);

        expect(await view()).toEqual([["10000000.00", "5000000.00", "UNPAID"], ["10000000.00", "0.00", "UNPAID"]]);
    });

    test("AC14: payments without a choice keep every term amount, paid amount, and status after a reallocate", async () => {
        await seedPayment(4_000_000, null);
        await seedPayment(1_000_000, null);
        const before = await view();
        expect(before).toEqual([["4000000.00", "4000000.00", "PAID"], ["16000000.00", "1000000.00", "UNPAID"]]);

        await prisma.$transaction(async (tx) => { await reallocatePurchaseOrderTerms(tx, { id: po.id, exchange_rate: new Prisma.Decimal(1) }); });

        expect(await view()).toEqual(before);
    });

    test("a cancel that removes a created term with an active document is 400 and stores nothing", async () => {
        const { payment, termId } = await seedCreatedTerm();
        const term = await prisma.purchaseOrderPaymentTerm.findUniqueOrThrow({ where: { id: termId } });
        await prisma.purchaseOrderPaymentTermDocument.create({
            data: {
                slug: `${PREFIX}-doc-${randomUUID().slice(0, 12)}`, po_id: po.id, term_slug: term.slug, document_type: "OTHER", title: "Bukti",
                file_key: `${PREFIX}/doc.pdf`, original_name: "doc.pdf", mime_type: "application/pdf", size_bytes: 10, uploaded_by: ACTOR,
            },
        });
        const before = await view();
        const version = await currentVersion();

        await expect(cancel(payment.slug)).rejects.toMatchObject({
            statusCode: 400, code: "PAYMENT_TERM_HAS_DOCUMENTS", message: "Termin 3 masih memiliki dokumen; hapus dokumennya terlebih dahulu",
        });

        expect(await view()).toEqual(before);
        expect(await currentVersion()).toBe(version);
        expect((await prisma.purchaseOrderPayment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe("ACTIVE");
    });
});

describe("PO detail — created term and stored choice", () => {
    test("shows created_by_payment_slug on the created term and remainder_choice on each payment", async () => {
        const { payment } = await seedCreatedTerm();

        const data = await detail(po.slug, system);

        expect(data.payment_terms?.map((term) => term.created_by_payment_slug)).toEqual([null, null, payment.slug]);
        expect(data.payments?.map((row) => row.remainder_choice)).toEqual(["MOVE", "KEEP"]);
        expect(ResponsePurchaseOrderSchema.safeParse(data).success).toBe(true);
    });

    test("a payment from before the release shows remainder_choice null", async () => {
        await seedPayment(4_000_000, null);

        const data = await detail(po.slug, system);

        expect(data.payments?.map((row) => row.remainder_choice)).toEqual([null]);
    });
});

describe("re-base writers clear created_by_payment_id", () => {
    test("Ubah PO turns the created term into a planned term; a later cancel of its payment keeps it", async () => {
        const { payment, termId } = await seedCreatedTerm();
        // A MOVE payment on the created Termin 3 closes it at Rp 1.000.000 and creates Termin 4. The amend keeps the paid
        // Termin 3 row as it is, so only its re-base can clear the link.
        await seedPayment(1_000_000, "MOVE", "2027-05-01");
        const terms = await termRows();

        await amendPurchaseOrder(po.slug, {
            idempotency_key: randomUUID(), expected_version: await currentVersion(), reason: "Geser jatuh tempo",
            payment_terms: terms.map((term, index) => ({
                slug: term.slug, amount: term.amount.toNumber(),
                due_date: index === 3 ? "2027-06-01T00:00:00.000Z" : term.due_date.toISOString(),
            })),
        } as Parameters<typeof amendPurchaseOrder>[1], system, ACTOR);

        const amended = await termRows();
        expect(amended.map((term) => term.created_by_payment_id)).toEqual([null, null, null, null]);
        expect(amended[2]!.id).toBe(termId);
        await cancel(payment.slug);
        expect((await termRows()).map((term) => term.planned_amount.toFixed(2))).toEqual(["10000000.00", "7000000.00", "1000000.00", "2000000.00"]);
    });
});

// Split A/B needs a PO line with a movable quantity, so this case has its own PO (the item QC fixture).
const REQUESTER = "ptt-choice-requester@test.local";
const APPROVER = "ptt-choice-approver@test.local";
const splitUser = (id: string, email: string): RequestUser => ({ id, role: "staff", perms: [], email, is_system: true });
const splitMine = { po: { supplier: { code: { startsWith: "PIQC-S-" } } } };

async function cleanupSplit(): Promise<void> {
    await prisma.purchaseOrderDecisionRequest.deleteMany({ where: splitMine });
    await prisma.purchaseOrderSignedDocument.deleteMany({ where: splitMine });
    await prisma.purchaseTrackingPoEta.deleteMany({ where: splitMine });
    await prisma.purchaseOrderChange.deleteMany({ where: splitMine });
    await prisma.purchaseOrderRevision.deleteMany({ where: splitMine });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: splitMine } });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: splitMine });
    await prisma.purchaseOrderPayment.deleteMany({ where: splitMine });
    await cleanupQcRows();
    await prisma.purchaseOrderItem.deleteMany({ where: { po: { ...splitMine.po, split_from_po_id: { not: null } } } });
    await prisma.purchaseOrder.deleteMany({ where: { ...splitMine.po, split_from_po_id: { not: null } } });
    await cleanupItemQcPos();
    await cleanupUnitFixtures();
    await prisma.purchaseOrderNumberSequence.deleteMany({ where: { prefix: { in: ["POL", "POI"] }, period_key: { startsWith: "202" } } });
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [REQUESTER, APPROVER, ITEM_QC_ACTOR] } } });
}

describe("split A/B clears created_by_payment_id", () => {
    beforeEach(cleanupSplit);
    afterAll(cleanupSplit);

    test("the approved split turns the created term of PO A into a planned term", async () => {
        const put = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
        try {
            const item = await seedItemOrderedPo([10_000]);
            await prisma.purchaseOrderItem.update({ where: { id: item.po_item_ids[0]! }, data: { unit_price_idr: 1000, line_total: TEN_MILLION, line_total_idr: TEN_MILLION } });
            await prisma.purchaseOrder.update({
                where: { id: item.po_id },
                data: {
                    po_number: "POL20270110009", subtotal_amount: TEN_MILLION, subtotal_amount_idr: TEN_MILLION, total_amount: TEN_MILLION, total_amount_idr: TEN_MILLION,
                    supplier_payable_amount: TEN_MILLION, supplier_payable_amount_idr: TEN_MILLION, expected_delivery_date: dayOf("2027-02-01"), po_date: dayOf("2027-01-10"),
                },
            });
            for (const [index, amount] of [3_000_000, 7_000_000].entries()) {
                await prisma.purchaseOrderPaymentTerm.create({ data: {
                    slug: `${PREFIX}-split-term-${index}`, po_id: item.po_id, percent_of_total: index === 0 ? 30 : 70, due_date: dayOf("2027-02-09"),
                    amount, amount_idr: amount, planned_amount: amount, planned_amount_idr: amount, sort_order: index,
                } });
            }
            await seedPayment(3_000_000, "KEEP", undefined, item.po_id);
            await seedPayment(1_000_000, "MOVE", "2027-03-01", item.po_id);
            const amend = await amendPurchaseOrder(item.po_slug, {
                expected_version: await currentVersion(item.po_id), reason: "Pisah kiriman", idempotency_key: randomUUID(),
                split_lines: [{ item_slug: item.po_item_slugs[0]!, quantity: 4000 }],
            } as Parameters<typeof amendPurchaseOrder>[1], splitUser("ptt-choice-requester", REQUESTER), REQUESTER);

            const pdf = (size: number) => readSignedDocumentPart({ document: signedFile("pdf", { size }) });
            await approvePurchaseOrderRevision(item.po_slug, amend.data.revision_outcome!.revision_slug, {
                document: await pdf(80), document_b: await pdf(120), idempotency_key: randomUUID(),
            }, splitUser("ptt-choice-approver", APPROVER), APPROVER);

            const rows = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po_id: item.po_id }, orderBy: { sort_order: "asc" } });
            expect(rows.map((row) => row.created_by_payment_id)).toEqual([null, null, null]);
        } finally {
            put.mockRestore();
        }
    });
});
