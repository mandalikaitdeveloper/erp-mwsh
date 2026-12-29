import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { amendPurchaseOrder } from "../../../../modules/application/purchase/po/amend/amend.service.js";
import { listPurchaseOrderRevisions, readPurchaseOrderRevision } from "../../../../modules/application/purchase/po/revision/revision.read.shared.js";
import { approvePurchaseOrderRevision, returnPurchaseOrderRevision, withdrawPurchaseOrderRevision } from "../../../../modules/application/purchase/po/revision/revision.service.js";
import { readSignedDocumentPart, type ParsedSignedDocument } from "../../../../modules/application/purchase/po/signed-document/signed-document.upload.shared.js";
import { signedFile } from "../../../fixtures/signed-document.js";
import { statementsOf } from "../../../fixtures/statements.js";
import { cleanupUnitFixtures } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { cleanupItemQcPos, ITEM_QC_ACTOR, seedItemOrderedPo, type ItemQcPo } from "../po-item-qc.fixture.js";
import { cleanupQcRows } from "../../../qc/qc.fixture.js";
import type { RequestUser } from "../../../../types/index.js";

// T35 (be-revision, BR19, BR21, BR25, BR28; AC7 read, AC27, AC28, AC34 read): the revision list, one revision with its compare rows,
// the proposed state of a waiting row, and the split read.
// bun test --serial src/test/purchase/po/revision/revision.read.test.ts

const REQUESTER = "revread-requester@test.local";
const APPROVER = "revread-approver@test.local";
const OUTSIDER = "revread-outsider@test.local";
const REASON = "Supplier mundur";
const BASE = "POL20270110001";
const user = (id: string, email: string): RequestUser => ({ id, role: "staff", perms: [], email, is_system: true });
const requester = user("revread-requester", REQUESTER);
const approver = user("revread-approver", APPROVER);
const outsider: RequestUser = { id: "revread-outsider", role: "staff", perms: [], email: OUTSIDER, is_system: false };
const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
afterAll(() => { putSpy.mockRestore(); deleteSpy.mockRestore(); });

const poMine = { supplier: { code: { startsWith: "PIQC-S-" } } };
const mine = { po: poMine };
async function cleanup(): Promise<void> {
    await prisma.purchaseOrderDecisionRequest.deleteMany({ where: mine });
    await prisma.purchaseOrderSignedDocument.deleteMany({ where: mine });
    await prisma.purchaseTrackingPoEta.deleteMany({ where: mine });
    await prisma.purchaseOrderChange.deleteMany({ where: mine });
    await prisma.purchaseOrderRevision.deleteMany({ where: mine });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: mine } });
    await prisma.purchaseOrderCharge.deleteMany({ where: mine });
    await prisma.purchaseOrderPayment.deleteMany({ where: mine });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: mine });
    await cleanupQcRows();
    // PO B restricts PO A (`split_from_po_id`): it goes first.
    await prisma.purchaseOrderItem.deleteMany({ where: { po: { ...poMine, split_from_po_id: { not: null } } } });
    await prisma.purchaseOrder.deleteMany({ where: { ...poMine, split_from_po_id: { not: null } } });
    await cleanupItemQcPos();
    await prisma.purchaseChargeCategory.deleteMany({ where: { slug: { startsWith: "revread-" } } });
    await cleanupUnitFixtures();
    await prisma.purchaseOrderNumberSequence.deleteMany({ where: { prefix: { in: ["POL", "POI"] }, period_key: { startsWith: "202" } } });
    await prisma.user.deleteMany({ where: { account: { email: { in: [REQUESTER, APPROVER] } } } });
    await prisma.account.deleteMany({ where: { email: { in: [REQUESTER, APPROVER] } } });
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [REQUESTER, APPROVER, ITEM_QC_ACTOR] } } });
}
beforeEach(async () => {
    await cleanup();
    putSpy.mockClear();
    deleteSpy.mockClear();
});
afterEach(cleanup);
afterAll(cleanup);

const key = () => crypto.randomUUID();
const pdf = (): Promise<ParsedSignedDocument> => readSignedDocumentPart({ document: signedFile("pdf", { size: 80 }) });
const otherPdf = (): Promise<ParsedSignedDocument> => readSignedDocumentPart({ document: signedFile("pdf", { size: 120 }) });
const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
const versionOf = async (poId: string): Promise<number> => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: poId }, select: { version: true } })).version;
type AmendBody = Parameters<typeof amendPurchaseOrder>[1];

/** An ORDERED PO of one line of 10,000 at 1,000 (goods 10,000,000), number `POL20270110001`, ETA 2027-02-01, terms 30% DP and 70% at 30 days. */
async function seed(): Promise<ItemQcPo> {
    const po = await seedItemOrderedPo([10_000]);
    const total = 10_000_000;
    await prisma.purchaseOrderItem.update({ where: { id: po.po_item_ids[0]! }, data: { unit_price_idr: 1000, line_total: total, line_total_idr: total } });
    await prisma.purchaseOrder.update({
        where: { id: po.po_id },
        data: {
            po_number: BASE, subtotal_amount: total, subtotal_amount_idr: total, total_amount: total, total_amount_idr: total,
            supplier_payable_amount: total, supplier_payable_amount_idr: total, expected_delivery_date: day("2027-02-01"), po_date: day("2027-01-10"),
        },
    });
    for (const [index, term] of [{ percent: 30, due: "2027-01-10" }, { percent: 70, due: "2027-02-09" }].entries()) {
        const amount = (total * term.percent) / 100;
        await prisma.purchaseOrderPaymentTerm.create({ data: {
            slug: `revread-term-${index}-${crypto.randomUUID().slice(0, 6)}`, po_id: po.po_id, percent_of_total: term.percent, due_date: day(term.due),
            amount, amount_idr: amount, planned_amount: amount, planned_amount_idr: amount, sort_order: index,
        } });
    }
    return po;
}

/** A FIXED charge of 1,000,000 and a PERCENT charge of 10% (1,000,000) on the PO; the totals follow. Returns the two slugs. */
async function seedCharges(po: ItemQcPo): Promise<{ fixed: string; percent: string }> {
    const category = await prisma.purchaseChargeCategory.upsert({
        where: { slug: "revread-freight" }, update: {}, create: { slug: "revread-freight", name: "Ongkir revread", treatment: "LANDED_COST", billed_by: "SUPPLIER" },
    });
    const make = (type: "FIXED" | "PERCENT", order: number) => prisma.purchaseOrderCharge.create({ data: {
        slug: `revread-charge-${type.toLowerCase()}-${crypto.randomUUID().slice(0, 6)}`, po_id: po.po_id, label: type === "FIXED" ? "Ongkos kirim" : "Biaya admin", charge_type: type,
        percent_value: type === "PERCENT" ? 10 : null, amount: 1_000_000, amount_idr: 1_000_000, sort_order: order, category_id: category.id, treatment: "LANDED_COST", billed_by: "SUPPLIER",
    } });
    const fixed = await make("FIXED", 0);
    const percent = await make("PERCENT", 1);
    const total = 12_000_000;
    await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { total_amount: total, total_amount_idr: total, supplier_payable_amount: total, supplier_payable_amount_idr: total } });
    await prisma.purchaseOrderPaymentTerm.updateMany({ where: { po_id: po.po_id, sort_order: 0 }, data: { amount: 3_600_000, amount_idr: 3_600_000, planned_amount: 3_600_000, planned_amount_idr: 3_600_000 } });
    await prisma.purchaseOrderPaymentTerm.updateMany({ where: { po_id: po.po_id, sort_order: 1 }, data: { amount: 8_400_000, amount_idr: 8_400_000, planned_amount: 8_400_000, planned_amount_idr: 8_400_000 } });
    return { fixed: fixed.slug, percent: percent.slug };
}

/** The request of `requester`; returns the revision outcome of the amend. */
async function request(po: ItemQcPo, extra: Record<string, unknown>): Promise<{ slug: string; status: "APPLIED" | "PENDING" }> {
    const body = { expected_version: await versionOf(po.po_id), reason: REASON, idempotency_key: key(), ...extra } as AmendBody;
    const result = await amendPurchaseOrder(po.po_slug, body, requester, REQUESTER);
    const outcome = result.data.revision_outcome!;
    return { slug: outcome.revision_slug, status: outcome.status };
}
/** A new price of the line (10,000 pieces); the terms follow the payable at 30% and 70%, as the amend wants (a changed payable needs its terms). */
const requestPrice = (po: ItemQcPo, unitPrice: number) => {
    const payable = unitPrice * 10_000;
    return request(po, {
        items: [{ item_slug: po.po_item_slugs[0]!, unit_price: unitPrice }],
        payment_terms: [{ amount: payable * 0.3, due_date: "2027-01-10" }, { amount: payable * 0.7, due_date: "2027-02-09" }],
    });
};
const requestSplit = (po: ItemQcPo, quantity: number, extra: Record<string, unknown> = {}) =>
    request(po, { split_lines: [{ item_slug: po.po_item_slugs[0]!, quantity }], ...extra });
const read = (po: ItemQcPo, revisionSlug: string, actor: RequestUser = approver) => readPurchaseOrderRevision(prisma, po.po_slug, revisionSlug, actor);
const counts = async (poId: string) => ({
    revisions: await prisma.purchaseOrderRevision.count({ where: { po_id: poId } }),
    changes: await prisma.purchaseOrderChange.count({ where: { po_id: poId } }),
    lines: await prisma.purchaseOrderItem.count({ where: { po_id: poId } }),
    charges: await prisma.purchaseOrderCharge.count({ where: { po_id: poId } }),
    terms: await prisma.purchaseOrderPaymentTerm.count({ where: { po_id: poId } }),
    pos: await prisma.purchaseOrder.count({ where: poMine }),
});
const refusal = async (run: Promise<unknown>): Promise<number> => {
    try {
        await run;
    } catch (error) {
        return (error as { statusCode: number }).statusCode;
    }
    throw new Error("The call did not refuse");
};

describe("the list (BR19)", () => {
    test("returns at most 100 rows, newest first, with the names of the requester and the decider, close_reason, and child_po", async () => {
        const po = await seed();
        const requesterAccount = await prisma.account.create({ data: { email: REQUESTER, password: "x", status: "ACTIVE", role_id: (await prisma.role.findFirstOrThrow({ where: { slug: "staff" } })).id } });
        await prisma.user.create({ data: { account_id: requesterAccount.id, first_name: "Rina", last_name: "Pemohon" } });
        const approverAccount = await prisma.account.create({ data: { email: APPROVER, password: "x", status: "ACTIVE", role_id: requesterAccount.role_id } });
        await prisma.user.create({ data: { account_id: approverAccount.id, first_name: "Budi" } });
        const start = Date.UTC(2027, 0, 1);
        await prisma.purchaseOrderRevision.createMany({ data: Array.from({ length: 102 }, (_, index) => ({
            slug: `revread-row-${String(index).padStart(3, "0")}`, po_id: po.po_id, type: "AMEND" as const, status: "WITHDRAWN" as const, needs_approval: true,
            reason: `Alasan ${index}`, request: { after: {}, before: {} }, po_version_at_request: 1, requested_by: REQUESTER, requested_at: new Date(start + index * 60_000),
            decided_by: APPROVER, decided_at: new Date(start + index * 60_000 + 1000), close_reason: `Tarik ${index}`,
        })) });

        const list = await listPurchaseOrderRevisions(prisma, po.po_slug, approver);

        expect(list.items).toHaveLength(100);
        expect(list.items[0]).toEqual({
            slug: "revread-row-101", type: "AMEND", status: "WITHDRAWN", revision_no: null, reason: "Alasan 101", requested_by: REQUESTER, requested_by_name: "Rina Pemohon",
            requested_at: new Date(start + 101 * 60_000), decided_by: APPROVER, decided_by_name: "Budi", decided_at: new Date(start + 101 * 60_000 + 1000),
            close_reason: "Tarik 101", child_po: null,
        });
        expect(list.items[99]!.slug).toBe("revread-row-002");
    });

    test("an applied split row names its child PO", async () => {
        const po = await seed();
        const split = await requestSplit(po, 5000);
        await approvePurchaseOrderRevision(po.po_slug, split.slug, { document: await pdf(), document_b: await otherPdf(), idempotency_key: key() }, approver, APPROVER);
        const child = await prisma.purchaseOrder.findFirstOrThrow({ where: { split_from_po_id: po.po_id }, select: { slug: true, po_number: true } });

        const list = await listPurchaseOrderRevisions(prisma, po.po_slug, approver);

        expect(list.items.map((row) => [row.type, row.status, row.revision_no, row.child_po])).toEqual([["SPLIT", "APPLIED", 1, { slug: child.slug, po_number: `${BASE}-B` }]]);
    });

    test("an unknown PO is 404 and a reader without the category key is 403 (S05)", async () => {
        const po = await seed();
        expect(await refusal(listPurchaseOrderRevisions(prisma, "revread-no-such-po", approver))).toBe(404);
        expect(await refusal(listPurchaseOrderRevisions(prisma, po.po_slug, outsider))).toBe(403);
        expect(await refusal(readPurchaseOrderRevision(prisma, po.po_slug, "revread-no-such-row", approver))).toBe(404);
        const split = await requestSplit(po, 5000);
        expect(await refusal(readPurchaseOrderRevision(prisma, po.po_slug, split.slug, outsider))).toBe(403);
    });
});

describe("AC27: an applied row compares the two snapshots", () => {
    test("an ETA change from 2027-02-01 to 2027-02-10 shows one row in the group HEADER", async () => {
        const po = await seed();
        const outcome = await request(po, { expected_delivery_date: "2027-02-10" });
        expect(outcome.status).toBe("APPLIED");

        const detail = await read(po, outcome.slug);

        expect(detail).toMatchObject({ type: "AMEND", status: "APPLIED", revision_no: 1, reason: REASON, proposed: null, split: null, viewer_can_decide: false, viewer_can_withdraw: false });
        expect(detail.changes).toEqual([{ group: "HEADER", key: "expected_delivery_date", label: "ETA", line_slug: null, before: "2027-02-01", after: "2027-02-10" }]);
    });

    test("an applied price revision shows the line price and the new totals (AC7 read: the row of Rev 1)", async () => {
        const po = await seed();
        const pending = await requestPrice(po, 950);
        await approvePurchaseOrderRevision(po.po_slug, pending.slug, { document: await pdf(), document_b: null, idempotency_key: key() }, approver, APPROVER);

        const detail = await read(po, pending.slug);

        expect(detail).toMatchObject({ status: "APPLIED", revision_no: 1, decided_by: APPROVER, proposed: null });
        expect(detail.changes).toContainEqual({ group: "LINE", key: "unit_price", label: expect.any(String), line_slug: po.po_item_slugs[0]!, before: 1000, after: 950 });
        expect(detail.changes).toContainEqual({ group: "HEADER", key: "total_amount", label: expect.any(String), line_slug: null, before: 10_000_000, after: 9_500_000 });
    });
});

describe("AC28: a waiting row compares the current PO with the request applied in memory", () => {
    test("a price of 9,500 gives the line row, the new total, and the proposed state; nothing is written", async () => {
        const po = await seed();
        const pending = await requestPrice(po, 950);
        expect(pending.status).toBe("PENDING");
        const before = await counts(po.po_id);
        const poBefore = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id } });

        const detail = await read(po, pending.slug);

        expect(await counts(po.po_id)).toEqual(before);
        expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id } })).toEqual(poBefore);
        expect((await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: po.po_item_ids[0]! } })).unit_price.toString()).toBe("1000");
        expect(detail).toMatchObject({ status: "PENDING", revision_no: null, split: null, decided_by: null, close_reason: null, child_po: null });
        expect(detail.changes).toContainEqual({ group: "LINE", key: "unit_price", label: expect.any(String), line_slug: po.po_item_slugs[0]!, before: 1000, after: 950 });
        expect(detail.changes).toContainEqual({ group: "HEADER", key: "total_amount", label: expect.any(String), line_slug: null, before: 10_000_000, after: 9_500_000 });
        expect(detail.changes).toContainEqual({ group: "HEADER", key: "supplier_payable_amount", label: expect.any(String), line_slug: null, before: 10_000_000, after: 9_500_000 });
        expect(detail.proposed?.header).toMatchObject({ po_number: BASE, expected_delivery_date: "2027-02-01", total_amount: 9_500_000 });
        expect(detail.proposed?.lines).toHaveLength(1);
        expect(detail.proposed?.lines[0]).toMatchObject({ line_slug: po.po_item_slugs[0]!, ordered_qty: 10_000, unit_price: 950 });
    });

    test("viewer_can_decide and viewer_can_withdraw follow the shared core (T11)", async () => {
        const po = await seed();
        const pending = await requestPrice(po, 950);

        expect(await read(po, pending.slug, approver)).toMatchObject({ viewer_can_decide: true, viewer_can_withdraw: true });
        expect(await read(po, pending.slug, requester)).toMatchObject({ viewer_can_decide: false, viewer_can_withdraw: true });
    });

    test("a returned row and a withdrawn row compare the stored before values with the request", async () => {
        const po = await seed();
        const first = await requestPrice(po, 950);
        await returnPurchaseOrderRevision(po.po_slug, first.slug, { reason: "Harga belum sesuai", idempotency_key: key() }, approver, APPROVER);
        const second = await requestPrice(po, 900);
        await withdrawPurchaseOrderRevision(po.po_slug, second.slug, { reason: "Salah input", idempotency_key: key() }, requester, REQUESTER);

        const returned = await read(po, first.slug);
        const withdrawn = await read(po, second.slug);

        expect(returned).toMatchObject({ status: "RETURNED", close_reason: "Harga belum sesuai", decided_by: APPROVER, proposed: null, viewer_can_decide: false, viewer_can_withdraw: false });
        expect(returned.changes).toContainEqual({ group: "LINE", key: "unit_price", label: expect.any(String), line_slug: po.po_item_slugs[0]!, before: 1000, after: 950 });
        expect(withdrawn).toMatchObject({ status: "WITHDRAWN", close_reason: "Salah input", decided_by: REQUESTER, proposed: null });
        expect(withdrawn.changes).toContainEqual({ group: "LINE", key: "unit_price", label: expect.any(String), line_slug: po.po_item_slugs[0]!, before: 1000, after: 900 });
    });
});

describe("T74 follow-up 1: the proposed charges carry their category", () => {
    test("a waiting AMEND with an added charge returns category_slug, category_name, treatment, and billed_by on the proposed charge", async () => {
        const po = await seed();
        await prisma.purchaseChargeCategory.upsert({
            where: { slug: "revread-freight" }, update: {}, create: { slug: "revread-freight", name: "Ongkir revread", treatment: "LANDED_COST", billed_by: "SUPPLIER" },
        });
        const pending = await request(po, {
            charges: [{ label: "Ongkir baru", charge_type: "FIXED", fixed_amount: 5000, category_slug: "revread-freight" }],
            payment_terms: [{ amount: 3_001_500, due_date: "2027-01-10" }, { amount: 7_003_500, due_date: "2027-02-09" }],
        });
        expect(pending.status).toBe("PENDING");

        const detail = await read(po, pending.slug);

        expect(detail.proposed?.charges).toEqual([{
            label: "Ongkir baru", charge_type: "FIXED", percent_value: null, amount: 5000,
            category_slug: "revread-freight", category_name: "Ongkir revread", treatment: "LANDED_COST", billed_by: "SUPPLIER",
        }]);
    });
});

describe("review f1b-s1-F1: a charge category deleted after an applied split", () => {
    test("the read of the applied split answers 200 with a null category slug and name and keeps treatment and billed_by from the snapshot", async () => {
        const po = await seed();
        const gone = await prisma.purchaseChargeCategory.create({ data: { slug: `revread-gone-${crypto.randomUUID().slice(0, 6)}`, name: "Ongkir hilang", treatment: "LANDED_COST", billed_by: "SUPPLIER" } });
        const chargeSlug = `revread-charge-gone-${crypto.randomUUID().slice(0, 6)}`;
        await prisma.purchaseOrderCharge.create({ data: {
            slug: chargeSlug, po_id: po.po_id, label: "Ongkos hilang", charge_type: "FIXED", percent_value: null, amount: 1_000_000,
            amount_idr: 1_000_000, sort_order: 0, category_id: gone.id, treatment: "LANDED_COST", billed_by: "SUPPLIER",
        } });
        const total = 11_000_000;
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { total_amount: total, total_amount_idr: total, supplier_payable_amount: total, supplier_payable_amount_idr: total } });
        await prisma.purchaseOrderPaymentTerm.updateMany({ where: { po_id: po.po_id, sort_order: 0 }, data: { amount: 3_300_000, amount_idr: 3_300_000, planned_amount: 3_300_000, planned_amount_idr: 3_300_000 } });
        await prisma.purchaseOrderPaymentTerm.updateMany({ where: { po_id: po.po_id, sort_order: 1 }, data: { amount: 7_700_000, amount_idr: 7_700_000, planned_amount: 7_700_000, planned_amount_idr: 7_700_000 } });
        const split = await requestSplit(po, 5000, { split_charges: [{ charge_slug: chargeSlug, mode: "DIVIDE" }] });
        await approvePurchaseOrderRevision(po.po_slug, split.slug, { document: await pdf(), document_b: await otherPdf(), idempotency_key: key() }, approver, APPROVER);
        // No current charge uses the category any more (charge-category.service.ts remove allows the delete then).
        await prisma.purchaseOrderCharge.deleteMany({ where: { category_id: gone.id } });
        await prisma.purchaseChargeCategory.delete({ where: { id: gone.id } });

        const detail = await read(po, split.slug);

        expect(detail.status).toBe("APPLIED");
        const rows = detail.split!.proposed_b.charges;
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ label: "Ongkos hilang", category_slug: null, category_name: null, treatment: "LANDED_COST", billed_by: "SUPPLIER" });
    });
});

// QA BB22: the proposed PO A of a waiting split shows the terms that the approve writes (the apply re-plans the unpaid terms on the new payable).
describe("QA BB22: the proposed terms of PO A equal the terms the approve writes", () => {
    const termsOf = async (poId: string) => (await prisma.purchaseOrderPaymentTerm.findMany({ where: { po_id: poId }, orderBy: { sort_order: "asc" }, select: { amount: true, percent_of_total: true } }))
        .map((row) => ({ amount: row.amount.toNumber(), percent_of_total: row.percent_of_total.toNumber() }));

    test("unpaid terms 30/70: the proposal re-plans them on the payable of PO A, as the approve does", async () => {
        const po = await seed();
        await seedCharges(po);
        const split = await requestSplit(po, 5000, { split_charges: [{ charge_slug: (await prisma.purchaseOrderCharge.findFirstOrThrow({ where: { po_id: po.po_id, charge_type: "FIXED" } })).slug, mode: "DIVIDE" }] });

        const waiting = await read(po, split.slug);

        const proposedTerms = waiting.proposed!.payment_terms.map((row) => ({ amount: row.amount as number, percent_of_total: row.percent_of_total as number }));
        const payableA = waiting.proposed!.header.supplier_payable_amount as number;
        expect(proposedTerms.reduce((sum, row) => sum + (row.amount as number), 0)).toBeCloseTo(payableA, 2);
        expect(waiting.changes.filter((row) => row.group === "TERM").map((row) => row.key)).toContain("term_amount");

        await approvePurchaseOrderRevision(po.po_slug, split.slug, { document: await pdf(), document_b: await otherPdf(), idempotency_key: key() }, approver, APPROVER);

        expect(await termsOf(po.po_id)).toEqual(proposedTerms);
    });

    test("a paid term keeps its amount in the proposal, and the other term takes the rest, as the approve does", async () => {
        const po = await seed();
        await seedCharges(po);
        await prisma.purchaseOrderPaymentTerm.updateMany({ where: { po_id: po.po_id, sort_order: 0 }, data: { paid_amount: 3_600_000, paid_amount_idr: 3_600_000, status: "PAID", paid_at: new Date(), paid_by: APPROVER } });
        const split = await requestSplit(po, 5000);

        const waiting = await read(po, split.slug);

        const proposedTerms = waiting.proposed!.payment_terms.map((row) => ({ amount: row.amount as number, percent_of_total: row.percent_of_total as number }));
        expect(proposedTerms[0]).toMatchObject({ amount: 3_600_000 });
        await approvePurchaseOrderRevision(po.po_slug, split.slug, { document: await pdf(), document_b: await otherPdf(), idempotency_key: key() }, approver, APPROVER);

        expect(await termsOf(po.po_id)).toEqual(proposedTerms);
    });

    test("the payable of PO A falls below the paid terms: the read answers and keeps the stored terms (the approve would refuse)", async () => {
        const po = await seed();
        // 9,000 of 10,000 move: the payable of PO A becomes 1,000,000. A payment covers the first term (3,000,000) after the request.
        const split = await requestSplit(po, 9000);
        await prisma.purchaseOrderPaymentTerm.updateMany({ where: { po_id: po.po_id, sort_order: 0 }, data: { paid_amount: 3_000_000, paid_amount_idr: 3_000_000, status: "PAID", paid_at: new Date(), paid_by: APPROVER } });

        const waiting = await read(po, split.slug);

        expect(waiting.status).toBe("PENDING");
        expect(waiting.proposed!.header.supplier_payable_amount).toBe(1_000_000);
        expect(waiting.proposed!.payment_terms.map((row) => [row.amount, row.percent_of_total])).toEqual((await termsOf(po.po_id)).map((row) => [row.amount, row.percent_of_total]));
    });
});

describe("AC34 read, BR25, BR28: a split row", () => {
    test("a waiting split returns the lines, the charges with their modes, the terms of PO B, and the proposed state of PO B", async () => {
        const po = await seed();
        const charges = await seedCharges(po);
        const split = await requestSplit(po, 5000, { split_charges: [{ charge_slug: charges.fixed, mode: "DIVIDE" }] });
        const before = await counts(po.po_id);

        const detail = await read(po, split.slug);

        expect(await counts(po.po_id)).toEqual(before);
        expect(detail).toMatchObject({ type: "SPLIT", status: "PENDING", child_po: null, viewer_can_decide: true });
        expect(detail.split).not.toBeNull();
        const body = detail.split!;
        expect(body.lines).toEqual([{ item_slug: po.po_item_slugs[0]!, item_name: expect.any(String), unit: expect.any(String), quantity_a: "5000.00", quantity_b: "5000.00" }]);
        expect(body.charges).toEqual([
            { charge_slug: charges.fixed, label: "Ongkos kirim", charge_type: "FIXED", mode: "DIVIDE", amount_a: 500_000, amount_b: 500_000 },
            { charge_slug: charges.percent, label: "Biaya admin", charge_type: "PERCENT", mode: null, amount_a: 500_000, amount_b: 500_000 },
        ]);
        expect(body.terms_b_mode).toBe("COPY_PATTERN");
        expect(body.terms_b).toEqual([
            { percent_of_total: 30, due_date: day("2027-01-10"), amount: 1_800_000 },
            { percent_of_total: 70, due_date: day("2027-02-09"), amount: 4_200_000 },
        ]);
        expect(body.proposed_b.header).toMatchObject({ currency: "IDR", total_amount: 6_000_000, supplier_payable_amount: 6_000_000 });
        expect(body.proposed_b.lines).toHaveLength(1);
        expect(body.proposed_b.lines[0]).toMatchObject({ line_slug: po.po_item_slugs[0]!, ordered_qty: 5000, unit_price: 1000 });
        expect(body.proposed_b.charges).toHaveLength(2);
        // T74 follow-up 1: each print charge row names its category, so the print can show the category of a charge.
        for (const row of body.proposed_b.charges) {
            expect(row).toMatchObject({ category_slug: "revread-freight", category_name: "Ongkir revread", treatment: "LANDED_COST", billed_by: "SUPPLIER" });
        }
        expect(body.proposed_b.payment_terms).toHaveLength(2);
        // PO A after the split: the moved quantity leaves the line and the totals follow.
        expect(detail.changes).toContainEqual({ group: "LINE", key: "ordered_qty", label: expect.any(String), line_slug: po.po_item_slugs[0]!, before: 10_000, after: 5000 });
        expect(detail.changes).toContainEqual({ group: "HEADER", key: "total_amount", label: expect.any(String), line_slug: null, before: 12_000_000, after: 6_000_000 });
        expect(detail.proposed?.lines[0]).toMatchObject({ ordered_qty: 5000 });
    });

    test("manual terms of PO B come back as stored", async () => {
        const po = await seed();
        const split = await requestSplit(po, 5000, { terms_b: { mode: "MANUAL", payment_terms: [{ amount: 2_000_000, due_date: "2027-03-01" }, { amount: 3_000_000, due_date: "2027-04-01" }] } });

        const body = (await read(po, split.slug)).split!;

        expect(body.terms_b_mode).toBe("MANUAL");
        expect(body.terms_b).toEqual([
            { percent_of_total: 40, due_date: day("2027-03-01"), amount: 2_000_000 },
            { percent_of_total: 60, due_date: day("2027-04-01"), amount: 3_000_000 },
        ]);
    });

    test("an applied split keeps its split read and compares the snapshots of PO A", async () => {
        const po = await seed();
        const split = await requestSplit(po, 5000);
        await approvePurchaseOrderRevision(po.po_slug, split.slug, { document: await pdf(), document_b: await otherPdf(), idempotency_key: key() }, approver, APPROVER);

        const detail = await read(po, split.slug);

        expect(detail).toMatchObject({ type: "SPLIT", status: "APPLIED", revision_no: 1, proposed: null, child_po: { po_number: `${BASE}-B` } });
        expect(detail.split!.lines).toEqual([{ item_slug: po.po_item_slugs[0]!, item_name: expect.any(String), unit: expect.any(String), quantity_a: "5000.00", quantity_b: "5000.00" }]);
        expect(detail.changes).toContainEqual({ group: "LINE", key: "ordered_qty", label: expect.any(String), line_slug: po.po_item_slugs[0]!, before: 10_000, after: 5000 });
        expect(detail.changes).toContainEqual({ group: "HEADER", key: "po_number", label: expect.any(String), line_slug: null, before: BASE, after: `${BASE}-A` });
    });

    // T35 review r1-s8-F1 (D07): the snapshot keeps the charge category, so the read of an applied split counts a DISCOUNT or an
    // INPUT_VAT charge as the writer did, not as a landed cost.
    test("an applied split of a PO with a DISCOUNT and an INPUT_VAT charge reads proposed_b equal to the real PO B, and the snapshot holds the category", async () => {
        const po = await seed();
        const category = (slug: string, treatment: "DISCOUNT" | "INPUT_VAT") => prisma.purchaseChargeCategory.upsert({
            where: { slug }, update: {}, create: { slug, name: `${slug} name`, treatment, billed_by: "SUPPLIER" },
        });
        const discount = await category("revread-discount", "DISCOUNT");
        const vat = await category("revread-vat", "INPUT_VAT");
        const make = (label: string, percent: number, order: number, found: Pick<typeof discount, "id" | "treatment">) => prisma.purchaseOrderCharge.create({ data: {
            slug: `revread-charge-${order}-${crypto.randomUUID().slice(0, 6)}`, po_id: po.po_id, label, charge_type: "PERCENT", percent_value: percent, amount: 1_000_000,
            amount_idr: 1_000_000, sort_order: order, category_id: found.id, treatment: found.treatment, billed_by: "SUPPLIER",
        } });
        await make("Diskon", 10, 0, discount);
        await make("PPN masukan", 11, 1, vat);
        const split = await requestSplit(po, 5000);
        await approvePurchaseOrderRevision(po.po_slug, split.slug, { document: await pdf(), document_b: await otherPdf(), idempotency_key: key() }, approver, APPROVER);

        const detail = await read(po, split.slug);

        const child = await prisma.purchaseOrder.findFirstOrThrow({ where: { split_from_po_id: po.po_id }, select: { total_amount: true, supplier_payable_amount: true, subtotal_amount: true } });
        expect(detail.split!.proposed_b.header).toMatchObject({
            subtotal_amount: child.subtotal_amount.toNumber(), total_amount: child.total_amount.toNumber(), supplier_payable_amount: child.supplier_payable_amount.toNumber(),
        });
        const row = await prisma.purchaseOrderRevision.findUniqueOrThrow({ where: { slug: split.slug }, select: { before_snapshot: true, after_snapshot: true } });
        for (const snapshot of [row.before_snapshot, row.after_snapshot] as Array<{ charges: Array<Record<string, unknown>> }>) {
            expect(snapshot.charges.map((charge) => [charge.category_id, charge.treatment, charge.billed_by])).toEqual([
                [discount.id, "DISCOUNT", "SUPPLIER"], [vat.id, "INPUT_VAT", "SUPPLIER"],
            ]);
        }
    });
});

describe("D09: one query set per read", () => {
    test("the number of statements of a read does not grow with the number of rows", async () => {
        const po = await seed();
        const one = await requestPrice(po, 950);
        const small = await statementsOf(() => listPurchaseOrderRevisions(prisma, po.po_slug, approver));
        const detailSmall = await statementsOf(() => read(po, one.slug));
        await prisma.purchaseOrderRevision.createMany({ data: Array.from({ length: 60 }, (_, index) => ({
            slug: `revread-bulk-${index}`, po_id: po.po_id, type: "AMEND" as const, status: "WITHDRAWN" as const, needs_approval: true, reason: "x",
            request: { after: {}, before: {} }, po_version_at_request: 1, requested_by: REQUESTER, decided_by: APPROVER, decided_at: new Date(), close_reason: "y",
        })) });
        const large = await statementsOf(() => listPurchaseOrderRevisions(prisma, po.po_slug, approver));
        const detailLarge = await statementsOf(() => read(po, one.slug));

        expect(small).toBeGreaterThan(0);
        expect(large).toBe(small);
        expect(detailLarge).toBe(detailSmall);
    });
});
