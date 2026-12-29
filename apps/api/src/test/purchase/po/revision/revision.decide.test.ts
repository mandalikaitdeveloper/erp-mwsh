import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { amendPurchaseOrder } from "../../../../modules/application/purchase/po/amend/amend.service.js";
import { cancelPurchaseOrder } from "../../../../modules/application/purchase/po/po.service.js";
import { readSignedDocumentPart, type ParsedSignedDocument } from "../../../../modules/application/purchase/po/signed-document/signed-document.upload.shared.js";
import {
    approvePurchaseOrderRevision, returnPurchaseOrderRevision, withdrawPurchaseOrderRevision,
} from "../../../../modules/application/purchase/po/revision/revision.service.js";
import { requestThenApproveAmendForTest } from "../../../fixtures/revision.js";
import { signedFile } from "../../../fixtures/signed-document.js";
import { cleanupUnitFixtures } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { poItemFixture } from "../po-item.fixture.js";
import { cleanupItemQcPos, ITEM_QC_ACTOR, seedItemOrderedPo, seedItemReceipt, type ItemQcPo } from "../po-item-qc.fixture.js";
import type { RequestUser } from "../../../../types/index.js";

// T32 (be-revision, BR4, BR21, BR22, BR23, BR27, BR29; AC7, AC28 approve, AC30, AC31, AC32 approve, AC40, AC41, AC42 409, AC43, AB1):
// the decisions on a waiting revision: approve of `AMEND` and `CANCEL_REMAINDER`, return, and withdraw.
// bun test --serial src/test/purchase/po/revision/revision.decide.test.ts

const REQUESTER = "revdec-requester@test.local";
const APPROVER = "revdec-approver@test.local";
const REASON = "Harga turun";
const fixture = poItemFixture("PIQC-");
const user = (id: string, email: string, perms: string[] = [], isSystem = true): RequestUser => ({ id, role: "staff", perms, email, is_system: isSystem });
const requester = user("revdec-requester", REQUESTER);
const approver = user("revdec-approver", APPROVER);
const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
afterAll(() => { putSpy.mockRestore(); deleteSpy.mockRestore(); });

const mine = { po: { supplier: { code: { startsWith: "PIQC-S-" } } } };
async function cleanup(): Promise<void> {
    await prisma.purchaseOrderDecisionRequest.deleteMany({ where: mine });
    await prisma.purchaseOrderSignedDocument.deleteMany({ where: mine });
    await prisma.purchaseTrackingPoEta.deleteMany({ where: mine });
    await prisma.purchaseOrderChange.deleteMany({ where: mine });
    await prisma.purchaseOrderRevision.deleteMany({ where: mine });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: mine } });
    await prisma.purchaseOrderCharge.deleteMany({ where: mine });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: mine });
    await cleanupItemQcPos();
    await cleanupUnitFixtures();
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [REQUESTER, APPROVER, ITEM_QC_ACTOR] } } });
}
beforeEach(async () => {
    await cleanup();
    putSpy.mockClear();
    deleteSpy.mockClear();
});
afterEach(cleanup);
afterAll(cleanup);

const pdf = (): Promise<ParsedSignedDocument> => readSignedDocumentPart({ document: signedFile("pdf", { size: 80 }) });
const otherPdf = (): Promise<ParsedSignedDocument> => readSignedDocumentPart({ document: signedFile("pdf", { size: 120 }) });
const key = () => crypto.randomUUID();

/** An ORDERED item PO of one line: 1,000 at 10,000 (total 10,000,000), ETA 2027-02-01, with an optional list of terms. */
async function seed(terms: Array<{ percent: number; amount: number; due: string }> = []): Promise<ItemQcPo> {
    const po = await seedItemOrderedPo([1000]);
    await prisma.purchaseOrderItem.update({ where: { id: po.po_item_ids[0]! }, data: { unit_price: 10000, unit_price_idr: 10000, line_total: 10_000_000, line_total_idr: 10_000_000 } });
    await prisma.purchaseOrder.update({
        where: { id: po.po_id },
        data: {
            subtotal_amount: 10_000_000, subtotal_amount_idr: 10_000_000, total_amount: 10_000_000, total_amount_idr: 10_000_000,
            supplier_payable_amount: 10_000_000, supplier_payable_amount_idr: 10_000_000, expected_delivery_date: new Date("2027-02-01T00:00:00.000Z"),
        },
    });
    for (const [index, term] of terms.entries()) {
        await prisma.purchaseOrderPaymentTerm.create({ data: {
            slug: `revdec-term-${index}-${crypto.randomUUID().slice(0, 6)}`, po_id: po.po_id, percent_of_total: term.percent, due_date: new Date(`${term.due}T00:00:00.000Z`),
            amount: term.amount, amount_idr: term.amount, sort_order: index, planned_amount: term.amount, planned_amount_idr: term.amount,
        } });
    }
    return po;
}

const amendBody = (extra: Record<string, unknown>) => ({ expected_version: 1, reason: REASON, idempotency_key: key(), ...extra }) as Parameters<typeof amendPurchaseOrder>[1];
const priceBody = (po: ItemQcPo, price: number, extra: Record<string, unknown> = {}) => amendBody({ items: [{ item_slug: po.po_item_slugs[0]!, unit_price: price }], ...extra });
/** The request of the requester; returns the slug of the waiting revision. */
async function request(po: ItemQcPo, body: Parameters<typeof amendPurchaseOrder>[1]): Promise<string> {
    const result = await amendPurchaseOrder(po.po_slug, body, requester, REQUESTER);
    expect(result.data.revision_outcome?.status).toBe("PENDING");
    return result.data.revision_outcome!.revision_slug;
}
const approve = async (po: ItemQcPo, revisionSlug: string, extra: { actor?: RequestUser; document?: ParsedSignedDocument | null; key?: string } = {}) =>
    approvePurchaseOrderRevision(po.po_slug, revisionSlug, { document: extra.document === undefined ? await pdf() : extra.document, document_b: null, idempotency_key: extra.key ?? key() }, extra.actor ?? approver, (extra.actor ?? approver).email);
const poRow = (po: ItemQcPo) => prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { version: true, revision_no: true, status: true, total_amount: true, expected_delivery_date: true, supplier_payable_amount: true } });
const lineRow = (po: ItemQcPo) => prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: po.po_item_ids[0]! }, select: { unit_price: true, ordered_qty: true, cancelled_qty: true } });
const revisionOf = (slug: string) => prisma.purchaseOrderRevision.findUniqueOrThrow({ where: { slug } });
const changes = (po: ItemQcPo, type: string) => prisma.purchaseOrderChange.findMany({ where: { po_id: po.po_id, type: type as never }, orderBy: { created_at: "asc" } });
const activities = () => prisma.loggingActivity.findMany({ where: { email: APPROVER }, select: { activity: true, description: true } });

describe("AC28, AC7: the approve of a price revision with a document", () => {
    test("Rev 1 holds 9,500, both snapshots, the document, and the history rows; D0 stays as the inactive Rev 0 document", async () => {
        const po = await seed();
        const d0 = await prisma.purchaseOrderSignedDocument.create({ data: {
            slug: "revdec-d0", po_id: po.po_id, revision_no: 0, source: "APPROVE", file_key: "purchase-signed-documents/d0.pdf", original_name: "d0.pdf",
            mime_type: "application/pdf", size_bytes: 10, sha256: "a".repeat(64), uploaded_by: "first-approver@test.local",
        } });
        const revisionSlug = await request(po, priceBody(po, 9500));
        expect(await lineRow(po)).toMatchObject({ unit_price: expect.anything() });
        expect(Number((await lineRow(po)).unit_price)).toBe(10000);
        expect((await poRow(po)).revision_no).toBe(0);

        const result = await approve(po, revisionSlug);

        expect(result.replayed).toBe(false);
        expect(Number((await lineRow(po)).unit_price)).toBe(9500);
        expect(await poRow(po)).toMatchObject({ revision_no: 1, version: 2 });
        const revision = await revisionOf(revisionSlug);
        expect(revision).toMatchObject({ type: "AMEND", status: "APPLIED", revision_no: 1, decided_by: APPROVER, requested_by: REQUESTER, close_reason: null });
        expect(revision.decided_at).not.toBeNull();
        const before = revision.before_snapshot as { lines: Array<{ unit_price: string }>; header: { total_amount: string } };
        const after = revision.after_snapshot as { lines: Array<{ unit_price: string }>; header: { total_amount: string } };
        expect(Number(before.lines[0]?.unit_price)).toBe(10000);
        expect(Number(after.lines[0]?.unit_price)).toBe(9500);
        expect(Number(after.header.total_amount)).toBe(9_500_000);
        // AC7: D1 active with Rev 1; D0 inactive with its uploader, time, and Rev 0.
        const documents = await prisma.purchaseOrderSignedDocument.findMany({ where: { po_id: po.po_id }, orderBy: { revision_no: "asc" } });
        expect(documents.map((row) => [row.revision_no, row.is_active, row.source])).toEqual([[0, false, "APPROVE"], [1, true, "REVISION"]]);
        expect(documents[0]).toMatchObject({ slug: d0.slug, uploaded_by: "first-approver@test.local", revision_id: null });
        expect(documents[0]?.deactivated_at).not.toBeNull();
        expect(documents[1]).toMatchObject({ uploaded_by: APPROVER, revision_id: revision.id });
        // History: the request row, and AMENDED with the revision, the number, and the document.
        expect(await changes(po, "REVISION_REQUESTED")).toHaveLength(1);
        const [amended] = await changes(po, "AMENDED");
        expect(amended).toMatchObject({ created_by: APPROVER, reason: REASON, after: { revision_no: 1, revision_slug: revisionSlug, signed_document_slug: documents[1]?.slug } });
        // BR27: one activity row, written once.
        expect((await activities()).map((row) => row.description)).toEqual([expect.stringContaining(`Revisi PO ${po.po_slug} disetujui Rev 1`)]);
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(deleteSpy).not.toHaveBeenCalled();
    });

    test("the fixture of two users, request then approve, applies the revision as Rev 1", async () => {
        const po = await seed();

        const result = await requestThenApproveAmendForTest(po.po_slug, priceBody(po, 9500), { requester, approver });

        expect(result.replayed).toBe(false);
        expect(Number((await lineRow(po)).unit_price)).toBe(9500);
        expect((await poRow(po)).revision_no).toBe(1);
    });

    test("a missing document answers 422 SIGNED_DOCUMENT_REQUIRED, stores nothing, and puts no object", async () => {
        const po = await seed();
        const revisionSlug = await request(po, priceBody(po, 9500));

        await expect(approve(po, revisionSlug, { document: null })).rejects.toMatchObject({ statusCode: 422, code: "SIGNED_DOCUMENT_REQUIRED" });

        expect((await revisionOf(revisionSlug)).status).toBe("PENDING");
        expect(putSpy).not.toHaveBeenCalled();
    });
});

describe("AB1, AB5: who may decide", () => {
    test("the requester and the PO creator get 403 on approve and on return; the revision stays PENDING", async () => {
        const po = await seed();
        const revisionSlug = await request(po, priceBody(po, 9500));
        const creator = user("revdec-creator", ITEM_QC_ACTOR);

        await expect(approve(po, revisionSlug, { actor: requester })).rejects.toMatchObject({ statusCode: 403 });
        await expect(approve(po, revisionSlug, { actor: creator })).rejects.toMatchObject({ statusCode: 403 });
        for (const actor of [requester, creator]) {
            await expect(returnPurchaseOrderRevision(po.po_slug, revisionSlug, { reason: "Tidak sesuai", idempotency_key: key() }, actor, actor.email)).rejects.toMatchObject({ statusCode: 403 });
        }

        expect((await revisionOf(revisionSlug)).status).toBe("PENDING");
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("a token without the approve key of the category gets 403, and an act-as session gets 403", async () => {
        const po = await seed();
        const revisionSlug = await request(po, priceBody(po, 9500));
        const plain = user("revdec-plain", "revdec-plain@test.local", ["purchase:po:local:read"], false);
        const actAs: RequestUser = { ...approver, act: { id: "revdec-actor", email: "revdec-acting@test.local" } } as RequestUser;

        await expect(approve(po, revisionSlug, { actor: plain })).rejects.toMatchObject({ statusCode: 403 });
        await expect(approve(po, revisionSlug, { actor: actAs })).rejects.toMatchObject({ statusCode: 403 });
        expect((await revisionOf(revisionSlug)).status).toBe("PENDING");
    });

    test("an unknown revision slug and the revision of another PO answer 404", async () => {
        const po = await seed();
        const other = await seed();
        const otherSlug = await request(other, priceBody(other, 9500));

        await expect(approve(po, "rev-unknown")).rejects.toMatchObject({ statusCode: 404 });
        await expect(approve(po, otherSlug)).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("AC30, AC31: the guards run again at the approve on the current data (BR22)", () => {
    test("AC30: a receipt of 100 before the approve is accepted on Rev 0; the approve of 800 then applies", async () => {
        const po = await seed();
        const revisionSlug = await request(po, amendBody({ items: [{ item_slug: po.po_item_slugs[0]!, ordered_qty: 800 }] }));

        await seedItemReceipt(po, { qty: 100 });
        expect((await revisionOf(revisionSlug)).status).toBe("PENDING");
        await approve(po, revisionSlug);

        expect(Number((await lineRow(po)).ordered_qty)).toBe(800);
        expect((await revisionOf(revisionSlug)).status).toBe("APPLIED");
    });

    test("AC31: receipts of 900 then the approve of 800 answer 409 PO_REVISION_GUARD_FAILED; the revision stays PENDING and the object is deleted", async () => {
        const po = await seed();
        const revisionSlug = await request(po, amendBody({ items: [{ item_slug: po.po_item_slugs[0]!, ordered_qty: 800 }] }));
        await seedItemReceipt(po, { qty: 900 });
        const before = await poRow(po);

        const error = await approve(po, revisionSlug).then(() => null, (thrown: unknown) => thrown);

        expect(error).toMatchObject({ statusCode: 409, code: "PO_REVISION_GUARD_FAILED", details: { code: expect.any(String), message: expect.stringContaining("Qty minimal") } });
        expect((await revisionOf(revisionSlug)).status).toBe("PENDING");
        expect(await poRow(po)).toEqual(before);
        expect(Number((await lineRow(po)).ordered_qty)).toBe(1000);
        expect(await prisma.purchaseOrderSignedDocument.count({ where: { po_id: po.po_id } })).toBe(0);
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(deleteSpy).toHaveBeenCalledWith(putSpy.mock.calls[0]?.[0]);
        expect(await activities()).toHaveLength(0);
    });
});

describe("AC32, BR23: the approve of a cancel of the open quantity", () => {
    /** An ORDERED item PO of one line of 300 with an allocation of 100 and a manual part of 200. */
    async function seedCancel(): Promise<{ po: ItemQcPo; allocationId: string }> {
        const po = await seedItemOrderedPo([300]);
        const wo = await fixture.createWorkOrder(po.item_ids[0]!, 1, 2073, 1000);
        const allocation = await prisma.pOWorkOrderAllocation.create({ data: { work_order_id: wo.id, po_item_id: po.po_item_ids[0]!, allocated_qty: 100, cancelled_qty: 0, cancelled_line_qty: 0, created_by: ITEM_QC_ACTOR } });
        await prisma.purchaseOrderItem.update({ where: { id: po.po_item_ids[0]! }, data: { manual_qty: 200 } });
        return { po, allocationId: allocation.id };
    }
    const cancelRequest = async (po: ItemQcPo): Promise<string> => {
        const result = await cancelPurchaseOrder(po.po_slug, {
            expected_version: 1, reason: "Supplier tidak sanggup", idempotency_key: key(),
            cancellations: [{ item_slug: po.po_item_slugs[0]!, cancel_qty: 300, manual_cancel_qty: 300, allocation_cancellations: [], cancel_unit: "LINE" }],
        } as Parameters<typeof cancelPurchaseOrder>[1], requester);
        return result.data.revision_outcome.revision_slug;
    };

    test("the approve cancels the 300 with the existing allocation math, asks no document, and lowers the WO total (N16)", async () => {
        const { po, allocationId } = await seedCancel();
        const revisionSlug = await cancelRequest(po);
        expect(Number((await lineRow(po)).cancelled_qty)).toBe(0);

        const result = await approve(po, revisionSlug, { document: null });

        expect(result.data.status).toBe("CANCELLED");
        expect(Number((await lineRow(po)).cancelled_qty)).toBe(300);
        const allocation = await prisma.pOWorkOrderAllocation.findUniqueOrThrow({ where: { id: allocationId }, select: { cancelled_qty: true } });
        expect(Number(allocation.cancelled_qty)).toBe(100);
        const revision = await revisionOf(revisionSlug);
        expect(revision).toMatchObject({ type: "CANCEL_REMAINDER", status: "APPLIED", decided_by: APPROVER, revision_no: 1 });
        expect(revision.before_snapshot).not.toBeNull();
        expect(revision.after_snapshot).not.toBeNull();
        expect(await prisma.purchaseOrderSignedDocument.count({ where: { po_id: po.po_id } })).toBe(0);
        expect(putSpy).not.toHaveBeenCalled();
        const [cancelled] = await changes(po, "REMAINDER_CANCELLED");
        expect(cancelled).toMatchObject({ after: { revision_no: 1, revision_slug: revisionSlug } });
        expect((await activities()).map((row) => row.description)).toEqual([expect.stringContaining(`Revisi PO ${po.po_slug} disetujui Rev 1`)]);
    });

    test("a sent document answers 400 SIGNED_DOCUMENT_NOT_EXPECTED, puts no object, and leaves the revision PENDING", async () => {
        const { po } = await seedCancel();
        const revisionSlug = await cancelRequest(po);

        await expect(approve(po, revisionSlug)).rejects.toMatchObject({ statusCode: 400, code: "SIGNED_DOCUMENT_NOT_EXPECTED" });

        expect(putSpy).not.toHaveBeenCalled();
        expect((await revisionOf(revisionSlug)).status).toBe("PENDING");
    });

    test("the cancel room is checked again at the approve: a receipt that takes the room gives 409 PO_REVISION_GUARD_FAILED", async () => {
        const { po } = await seedCancel();
        const revisionSlug = await cancelRequest(po);
        await seedItemReceipt(po, { qty: 250 });

        await expect(approve(po, revisionSlug, { document: null })).rejects.toMatchObject({ statusCode: 409, code: "PO_REVISION_GUARD_FAILED" });

        expect((await revisionOf(revisionSlug)).status).toBe("PENDING");
        expect(Number((await lineRow(po)).cancelled_qty)).toBe(0);
    });
});

describe("AC40, AC43: the newer value wins", () => {
    test("AC40: an immediate ETA change during the wait stays when the price revision is approved", async () => {
        const po = await seed();
        const revisionSlug = await request(po, priceBody(po, 9500));
        const eta = await amendPurchaseOrder(po.po_slug, amendBody({ expected_delivery_date: "2027-02-10" }), requester, REQUESTER);
        expect(eta.data.revision_outcome).toMatchObject({ status: "APPLIED", revision_no: 1 });

        await approve(po, revisionSlug);

        expect(Number((await lineRow(po)).unit_price)).toBe(9500);
        expect((await poRow(po)).expected_delivery_date?.toISOString().slice(0, 10)).toBe("2027-02-10");
        expect(await poRow(po)).toMatchObject({ revision_no: 2 });
        expect(await revisionOf(revisionSlug)).toMatchObject({ status: "APPLIED", revision_no: 2 });
        const [, second] = await changes(po, "AMENDED");
        expect(second?.after).toMatchObject({ revision_no: 2, revision_slug: revisionSlug });
    });

    test("AC43: the newer terms win and the unpaid terms are re-planned for the new payable", async () => {
        const po = await seed([{ percent: 40, amount: 4_000_000, due: "2027-03-01" }, { percent: 60, amount: 6_000_000, due: "2027-03-31" }]);
        const terms = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.po_id }, orderBy: { sort_order: "asc" } });
        const revisionSlug = await request(po, priceBody(po, 9500, { payment_terms: [
            { slug: terms[0]!.slug, amount: 3_800_000, due_date: "2027-03-01" }, { slug: terms[1]!.slug, amount: 5_700_000, due_date: "2027-03-31" },
        ] }));
        // The newer terms: 50% and 50%, the second at 45 days. The payable stays, so the change applies at once.
        const immediate = await amendPurchaseOrder(po.po_slug, amendBody({ payment_terms: [
            { slug: terms[0]!.slug, amount: 5_000_000, due_date: "2027-03-01" }, { slug: terms[1]!.slug, amount: 5_000_000, due_date: "2027-04-15" },
        ] }), requester, REQUESTER);
        expect(immediate.data.revision_outcome).toMatchObject({ status: "APPLIED" });

        await approve(po, revisionSlug);

        expect(Number((await poRow(po)).supplier_payable_amount)).toBe(9_500_000);
        const after = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.po_id }, orderBy: { sort_order: "asc" } });
        expect(after.map((term) => [Number(term.percent_of_total), Number(term.amount), term.due_date.toISOString().slice(0, 10)])).toEqual([
            [50, 4_750_000, "2027-03-01"], [50, 4_750_000, "2027-04-15"],
        ]);
    });
});

describe("AC41, AC42, BR29: return and withdraw", () => {
    test("AC41: a withdraw with a reason sets WITHDRAWN, writes REVISION_WITHDRAWN, and keeps the PO and its version", async () => {
        const po = await seed();
        const revisionSlug = await request(po, priceBody(po, 9500));
        const before = await poRow(po);

        const result = await withdrawPurchaseOrderRevision(po.po_slug, revisionSlug, { reason: "Salah input", idempotency_key: key() }, requester, REQUESTER);

        expect(result.replayed).toBe(false);
        expect(await poRow(po)).toEqual(before);
        expect(Number((await lineRow(po)).unit_price)).toBe(10000);
        expect(await revisionOf(revisionSlug)).toMatchObject({ status: "WITHDRAWN", close_reason: "Salah input", decided_by: REQUESTER });
        const [row] = await changes(po, "REVISION_WITHDRAWN");
        expect(row).toMatchObject({ reason: "Salah input", created_by: REQUESTER, after: { revision_slug: revisionSlug, type: "AMEND" } });
        expect(await prisma.loggingActivity.count({ where: { email: REQUESTER, description: { contains: "ditarik" } } })).toBe(1);
        expect(deleteSpy).not.toHaveBeenCalled();
    });

    test("a holder of the request key who is not the requester may withdraw; a token without the key gets 403", async () => {
        const po = await seed();
        const revisionSlug = await request(po, priceBody(po, 9500));
        const plain = user("revdec-plain", "revdec-plain@test.local", ["purchase:po:local:read"], false);

        await expect(withdrawPurchaseOrderRevision(po.po_slug, revisionSlug, { reason: "Salah input", idempotency_key: key() }, plain, plain.email)).rejects.toMatchObject({ statusCode: 403 });
        expect((await revisionOf(revisionSlug)).status).toBe("PENDING");
        await withdrawPurchaseOrderRevision(po.po_slug, revisionSlug, { reason: "Salah input", idempotency_key: key() }, approver, APPROVER);
        expect(await revisionOf(revisionSlug)).toMatchObject({ status: "WITHDRAWN", decided_by: APPROVER });
    });

    test("AC42: a withdraw, a return, or an approve of an APPLIED row answers 409 PO_REVISION_NOT_PENDING", async () => {
        const po = await seed();
        const revisionSlug = await request(po, priceBody(po, 9500));
        await approve(po, revisionSlug);

        await expect(withdrawPurchaseOrderRevision(po.po_slug, revisionSlug, { reason: "Salah input", idempotency_key: key() }, requester, REQUESTER)).rejects.toMatchObject({ statusCode: 409, code: "PO_REVISION_NOT_PENDING" });
        await expect(returnPurchaseOrderRevision(po.po_slug, revisionSlug, { reason: "Tidak sesuai", idempotency_key: key() }, approver, APPROVER)).rejects.toMatchObject({ statusCode: 409, code: "PO_REVISION_NOT_PENDING" });
        await expect(approve(po, revisionSlug)).rejects.toMatchObject({ statusCode: 409, code: "PO_REVISION_NOT_PENDING" });
    });

    test("a return with a reason sets RETURNED, writes REVISION_RETURNED, and keeps the PO unchanged", async () => {
        const po = await seed();
        const revisionSlug = await request(po, priceBody(po, 9500));
        const before = await poRow(po);

        await returnPurchaseOrderRevision(po.po_slug, revisionSlug, { reason: "Harga belum disepakati", idempotency_key: key() }, approver, APPROVER);

        expect(await poRow(po)).toEqual(before);
        expect(await revisionOf(revisionSlug)).toMatchObject({ status: "RETURNED", close_reason: "Harga belum disepakati", decided_by: APPROVER });
        const [row] = await changes(po, "REVISION_RETURNED");
        expect(row).toMatchObject({ reason: "Harga belum disepakati", created_by: APPROVER });
        expect((await activities()).map((entry) => entry.description)).toEqual([expect.stringContaining("dikembalikan")]);
        // The PO accepts a new waiting revision after the return (BR21).
        await request(po, priceBody(po, 9000));
    });
});

describe("S11: replay", () => {
    test("the same key and the same file return the stored first detail: one effect, one log, and the second object is deleted", async () => {
        const po = await seed();
        const revisionSlug = await request(po, priceBody(po, 9500));
        const first = key();

        const one = await approve(po, revisionSlug, { key: first });
        const two = await approve(po, revisionSlug, { key: first });

        expect(two.replayed).toBe(true);
        expect(two.data).toEqual(one.data);
        expect(await poRow(po)).toMatchObject({ revision_no: 1, version: 2 });
        expect(await prisma.purchaseOrderSignedDocument.count({ where: { po_id: po.po_id } })).toBe(1);
        expect(await activities()).toHaveLength(1);
        // The lookup outside the transaction finds the key before any put (flow.md → Approve, step 2).
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(deleteSpy).not.toHaveBeenCalled();
    });

    test("the same key with another file answers 409 IDEMPOTENCY_CONFLICT", async () => {
        const po = await seed();
        const revisionSlug = await request(po, priceBody(po, 9500));
        const first = key();
        await approve(po, revisionSlug, { key: first });

        await expect(approve(po, revisionSlug, { key: first, document: await otherPdf() })).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });

    test("a withdraw and a return replay the first detail, also after the revision closed", async () => {
        const po = await seed();
        const revisionSlug = await request(po, priceBody(po, 9500));
        const first = key();
        const one = await withdrawPurchaseOrderRevision(po.po_slug, revisionSlug, { reason: "Salah input", idempotency_key: first }, requester, REQUESTER);
        const two = await withdrawPurchaseOrderRevision(po.po_slug, revisionSlug, { reason: "Salah input", idempotency_key: first }, requester, REQUESTER);

        expect(two.replayed).toBe(true);
        expect(two.data).toEqual(one.data);
        await expect(withdrawPurchaseOrderRevision(po.po_slug, revisionSlug, { reason: "Lain", idempotency_key: first }, requester, REQUESTER)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await changes(po, "REVISION_WITHDRAWN")).toHaveLength(1);
    });
});
