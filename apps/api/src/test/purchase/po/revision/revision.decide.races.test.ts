import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { nextPurchaseReceiptNumber } from "../../../../lib/purchase-coverage/coverage.js";
import { amendPurchaseOrder } from "../../../../modules/application/purchase/po/amend/amend.service.js";
import { readSignedDocumentPart } from "../../../../modules/application/purchase/po/signed-document/signed-document.upload.shared.js";
import { approvePurchaseOrderRevision, withdrawPurchaseOrderRevision } from "../../../../modules/application/purchase/po/revision/revision.service.js";
import { holdLock, waitForLockWaiters } from "../../../fixtures/race.js";
import { signedFile } from "../../../fixtures/signed-document.js";
import { cleanupUnitFixtures } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { currentTestPeriod } from "../../receipt/receipt.fixtures.js";
import { cleanupItemQcPos, ITEM_QC_ACTOR, seedItemOrderedPo, type ItemQcPo } from "../po-item-qc.fixture.js";
import type { RequestUser } from "../../../../types/index.js";

// T32 (be-revision, BR21, BR22, BR29; AB7; L679, L381, L475): the decisions meet other writers on the PO lock. The holder keeps
// the PO row; the callers start; they wait; the holder releases. The approve re-checks on the data that the holder committed.
// bun test --serial src/test/purchase/po/revision/revision.decide.races.test.ts

const REQUESTER = "revrace-requester@test.local";
const APPROVER = "revrace-approver@test.local";
const requester: RequestUser = { id: "revrace-requester", role: "staff", perms: [], email: REQUESTER, is_system: true };
const approver: RequestUser = { id: "revrace-approver", role: "staff", perms: [], email: APPROVER, is_system: true };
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

const key = () => crypto.randomUUID();
const pdf = () => readSignedDocumentPart({ document: signedFile("pdf", { size: 80 }) });
const settle = <T>(promise: Promise<T>) => promise.then((value) => ({ value }), (error: unknown) => ({ error }));
const holdPo = (po: ItemQcPo, inside: (tx: Parameters<Parameters<typeof holdLock>[0]>[0]) => Promise<void> = async () => {}) =>
    holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM purchase_orders WHERE id = ${po.po_id} FOR UPDATE`; await inside(tx); });

/** An ORDERED PO of one line of 1,000 with a waiting request that lowers the quantity to 800. */
async function seedWithRequest(): Promise<{ po: ItemQcPo; revisionSlug: string }> {
    const po = await seedItemOrderedPo([1000]);
    const result = await amendPurchaseOrder(po.po_slug, { expected_version: 1, reason: "Qty turun", idempotency_key: key(), items: [{ item_slug: po.po_item_slugs[0]!, ordered_qty: 800 }] } as Parameters<typeof amendPurchaseOrder>[1], requester, REQUESTER);
    return { po, revisionSlug: result.data.revision_outcome!.revision_slug };
}
const approve = async (po: ItemQcPo, revisionSlug: string) =>
    approvePurchaseOrderRevision(po.po_slug, revisionSlug, { document: await pdf(), document_b: null, idempotency_key: key() }, approver, APPROVER);
const withdraw = (po: ItemQcPo, revisionSlug: string) =>
    withdrawPurchaseOrderRevision(po.po_slug, revisionSlug, { reason: "Salah input", idempotency_key: key() }, requester, REQUESTER);

describe("AB7: a receipt that holds the PO lock while the approve of a lower quantity waits", () => {
    test("the approve re-checks on the committed receipt and refuses: the quantity never falls below the received quantity (BR22)", async () => {
        const { po, revisionSlug } = await seedWithRequest();
        // The holder takes the PO row and writes the receipt of 900 inside its own step; the approve cannot read the receipt before the commit.
        const holder = await holdPo(po, async (tx) => {
            const receipt = await tx.purchaseReceipt.create({ data: {
                slug: `receipt-${crypto.randomUUID()}`, receipt_number: await nextPurchaseReceiptNumber(tx, new Date(Date.UTC(currentTestPeriod().getUTCFullYear(), currentTestPeriod().getUTCMonth(), 1))),
                po_id: po.po_id, warehouse_id: po.warehouse_id, type: "RECEIPT", receipt_date: new Date(), idempotency_key: crypto.randomUUID(), request_hash: "0".repeat(64), po_version: 2, created_by: ITEM_QC_ACTOR,
            } });
            await tx.purchaseReceiptItem.create({ data: { slug: `receipt-item-${crypto.randomUUID()}`, receipt_id: receipt.id, po_id: po.po_id, po_item_id: po.po_item_ids[0]!, type: "RECEIPT", qty: 900, missing_qty: 0, created_by: ITEM_QC_ACTOR } });
        });
        const approving = settle(approve(po, revisionSlug));
        await waitForLockWaiters(1);
        await holder.release();
        const outcome = await approving;

        expect(outcome).toMatchObject({ error: { statusCode: 409, code: "PO_REVISION_GUARD_FAILED" } });
        const line = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: po.po_item_ids[0]! }, select: { ordered_qty: true } });
        expect(Number(line.ordered_qty)).toBe(1000);
        expect((await prisma.purchaseOrderRevision.findUniqueOrThrow({ where: { slug: revisionSlug } })).status).toBe("PENDING");
        expect(await prisma.purchaseOrderSignedDocument.count({ where: { po_id: po.po_id } })).toBe(0);
        expect(deleteSpy).toHaveBeenCalledTimes(1);
    }, 20_000);
});

describe("an approve and a withdraw of one revision", () => {
    test("one wins on the PO lock; the loser answers 409 PO_REVISION_NOT_PENDING and writes nothing", async () => {
        const { po, revisionSlug } = await seedWithRequest();
        const holder = await holdPo(po);
        const approving = settle(approve(po, revisionSlug));
        const withdrawing = settle(withdraw(po, revisionSlug));
        await waitForLockWaiters(2);
        await holder.release();
        const results = await Promise.all([approving, withdrawing]);

        const failed = results.filter((result): result is { error: unknown } => "error" in result);
        expect(results.filter((result) => "value" in result)).toHaveLength(1);
        expect(failed).toHaveLength(1);
        expect(failed[0]?.error).toMatchObject({ statusCode: 409, code: "PO_REVISION_NOT_PENDING" });
        const revision = await prisma.purchaseOrderRevision.findUniqueOrThrow({ where: { slug: revisionSlug } });
        expect(["APPLIED", "WITHDRAWN"]).toContain(revision.status);
        const applied = revision.status === "APPLIED";
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.po_id, type: "REVISION_WITHDRAWN" } })).toBe(applied ? 0 : 1);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.po_id, type: "AMENDED" } })).toBe(applied ? 1 : 0);
        expect(await prisma.purchaseOrderSignedDocument.count({ where: { po_id: po.po_id } })).toBe(applied ? 1 : 0);
        // The loser of an approve deletes its object; the winner keeps it.
        expect(deleteSpy).toHaveBeenCalledTimes(applied ? 0 : 1);
        const line = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: po.po_item_ids[0]! }, select: { ordered_qty: true } });
        expect(Number(line.ordered_qty)).toBe(applied ? 800 : 1000);
    }, 20_000);

    test("two approves with two keys: one applies, the other answers 409 PO_REVISION_NOT_PENDING", async () => {
        const { po, revisionSlug } = await seedWithRequest();
        const holder = await holdPo(po);
        const first = settle(approve(po, revisionSlug));
        const second = settle(approve(po, revisionSlug));
        await waitForLockWaiters(2);
        await holder.release();
        const results = await Promise.all([first, second]);

        expect(results.filter((result) => "value" in result)).toHaveLength(1);
        expect(results.find((result): result is { error: unknown } => "error" in result)?.error).toMatchObject({ statusCode: 409, code: "PO_REVISION_NOT_PENDING" });
        expect(await prisma.purchaseOrderSignedDocument.count({ where: { po_id: po.po_id } })).toBe(1);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.po_id, type: "AMENDED" } })).toBe(1);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { revision_no: true } })).revision_no).toBe(1);
    }, 20_000);
});
