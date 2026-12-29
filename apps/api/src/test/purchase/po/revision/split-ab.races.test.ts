import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { nextPurchaseReceiptNumber } from "../../../../lib/purchase-coverage/coverage.js";
import { amendPurchaseOrder } from "../../../../modules/application/purchase/po/amend/amend.service.js";
import { readSignedDocumentPart } from "../../../../modules/application/purchase/po/signed-document/signed-document.upload.shared.js";
import { approvePurchaseOrderRevision } from "../../../../modules/application/purchase/po/revision/revision.service.js";
import { holdLock, waitForLockWaiters } from "../../../fixtures/race.js";
import { signedFile } from "../../../fixtures/signed-document.js";
import { cleanupUnitFixtures } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { cleanupQcRows } from "../../../qc/qc.fixture.js";
import { currentTestPeriod } from "../../receipt/receipt.fixtures.js";
import { cleanupItemQcPos, ITEM_QC_ACTOR, seedItemOrderedPo, type ItemQcPo } from "../po-item-qc.fixture.js";
import type { RequestUser } from "../../../../types/index.js";

// T34 (be-revision, BR22, BR26, D19; AB7; L679, L381, L475): the Split A/B approve meets other writers on the PO row lock and on
// the family locks. The holder keeps the row; the callers start; they wait; the holder releases. The approve re-checks on the data
// that the holder committed. One lock poller per test; the held read sits inside the holder step.
// bun test --serial src/test/purchase/po/revision/split-ab.races.test.ts

const REQUESTER = "sabrace-requester@test.local";
const APPROVER = "sabrace-approver@test.local";
const BASE = "POL20270110001";
const requester: RequestUser = { id: "sabrace-requester", role: "staff", perms: [], email: REQUESTER, is_system: true };
const approver: RequestUser = { id: "sabrace-approver", role: "staff", perms: [], email: APPROVER, is_system: true };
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
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: mine });
    await cleanupQcRows();
    await prisma.purchaseTrackingShipmentItem.deleteMany({ where: mine });
    await prisma.purchaseTrackingShipment.deleteMany({ where: mine });
    await prisma.purchaseOrderItem.deleteMany({ where: { po: { ...poMine, split_from_po_id: { not: null } } } });
    await prisma.purchaseOrder.deleteMany({ where: { ...poMine, split_from_po_id: { not: null } } });
    await cleanupItemQcPos();
    await cleanupUnitFixtures();
    await prisma.purchaseOrderNumberSequence.deleteMany({ where: { prefix: { in: ["POL", "POI"] }, period_key: { startsWith: "202" } } });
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
const settle = <T>(promise: Promise<T>) => promise.then((value) => ({ value }), (error: unknown) => ({ error }));
const holdPo = (poId: string, inside: (tx: Parameters<Parameters<typeof holdLock>[0]>[0]) => Promise<void> = async () => {}) =>
    holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM purchase_orders WHERE id = ${poId} FOR UPDATE`; await inside(tx); });

/** An ORDERED PO of one line of 10,000 at 1,000, number `POL20270110001`. */
async function seed(): Promise<ItemQcPo> {
    const po = await seedItemOrderedPo([10_000]);
    await prisma.purchaseOrder.update({
        where: { id: po.po_id },
        data: {
            po_number: BASE, subtotal_amount: 10_000_000, subtotal_amount_idr: 10_000_000, total_amount: 10_000_000, total_amount_idr: 10_000_000,
            supplier_payable_amount: 10_000_000, supplier_payable_amount_idr: 10_000_000,
        },
    });
    return po;
}

async function requestSplit(poId: string, poSlug: string, itemSlug: string, quantity: number): Promise<string> {
    const version = (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: poId }, select: { version: true } })).version;
    const result = await amendPurchaseOrder(poSlug, { expected_version: version, reason: "Pisah kiriman", idempotency_key: key(), split_lines: [{ item_slug: itemSlug, quantity }] } as Parameters<typeof amendPurchaseOrder>[1], requester, REQUESTER);
    return result.data.revision_outcome!.revision_slug;
}
const approve = async (poSlug: string, revisionSlug: string, options: Parameters<typeof approvePurchaseOrderRevision>[5] = {}) =>
    approvePurchaseOrderRevision(poSlug, revisionSlug, {
        document: await readSignedDocumentPart({ document: signedFile("pdf", { size: 80 }) }),
        document_b: await readSignedDocumentPart({ document: signedFile("pdf", { size: 120 }) }),
        idempotency_key: key(),
    }, approver, APPROVER, options);

describe("D19, AB7: a writer that holds the PO row while the split approve waits", () => {
    test("a receipt of 8,000 leaves 2,000 movable: the approve answers 409 PO_SPLIT_QTY_EXCEEDED and applies nothing", async () => {
        const po = await seed();
        const revisionSlug = await requestSplit(po.po_id, po.po_slug, po.po_item_slugs[0]!, 3000);
        const holder = await holdPo(po.po_id, async (tx) => {
            const period = currentTestPeriod();
            const receipt = await tx.purchaseReceipt.create({ data: {
                slug: `receipt-${crypto.randomUUID()}`, receipt_number: await nextPurchaseReceiptNumber(tx, new Date(Date.UTC(period.getUTCFullYear(), period.getUTCMonth(), 1))),
                po_id: po.po_id, warehouse_id: po.warehouse_id, type: "RECEIPT", receipt_date: new Date(), idempotency_key: crypto.randomUUID(), request_hash: "0".repeat(64), po_version: 2, created_by: ITEM_QC_ACTOR,
            } });
            await tx.purchaseReceiptItem.create({ data: { slug: `receipt-item-${crypto.randomUUID()}`, receipt_id: receipt.id, po_id: po.po_id, po_item_id: po.po_item_ids[0]!, type: "RECEIPT", qty: 8000, missing_qty: 0, created_by: ITEM_QC_ACTOR } });
        });
        const approving = settle(approve(po.po_slug, revisionSlug));
        await waitForLockWaiters(1);
        await holder.release();
        const outcome = await approving;

        expect(outcome).toMatchObject({ error: { statusCode: 409, code: "PO_REVISION_GUARD_FAILED", details: { code: "PO_SPLIT_QTY_EXCEEDED" } } });
        expect(await prisma.purchaseOrderRevision.findUniqueOrThrow({ where: { slug: revisionSlug }, select: { status: true } })).toEqual({ status: "PENDING" });
        expect(await prisma.purchaseOrder.count({ where: { split_from_po_id: po.po_id } })).toBe(0);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { po_number: true } })).po_number).toBe(BASE);
        expect(deleteSpy).toHaveBeenCalledTimes(2);
    });

    test("a shipment item of 8,000 that commits while the approve waits is read after the family locks: 409 PO_SPLIT_QTY_EXCEEDED", async () => {
        const po = await seed();
        const revisionSlug = await requestSplit(po.po_id, po.po_slug, po.po_item_slugs[0]!, 3000);
        // The shipment writer of tracking does not take the PO row lock today (T37 records it); the holder stands for the commit and
        // proves that the approve reads the shipment rows after its own family locks, not before.
        const holder = await holdPo(po.po_id, async (tx) => {
            const shipment = await tx.purchaseTrackingShipment.create({
                data: { slug: `sabrace-ship-${crypto.randomUUID()}`, po_id: po.po_id, transport_method: "SEA", created_by: REQUESTER, updated_by: REQUESTER, shipped_on: new Date("2027-01-10T00:00:00.000Z") },
            });
            await tx.purchaseTrackingShipmentItem.create({ data: { shipment_id: shipment.id, po_id: po.po_id, po_item_id: po.po_item_ids[0]!, quantity: 8000 } });
        });
        const approving = settle(approve(po.po_slug, revisionSlug));
        await waitForLockWaiters(1);
        await holder.release();
        const outcome = await approving;

        expect(outcome).toMatchObject({ error: { statusCode: 409, code: "PO_REVISION_GUARD_FAILED", details: { code: "PO_SPLIT_QTY_EXCEEDED" } } });
        expect(await prisma.purchaseOrder.count({ where: { split_from_po_id: po.po_id } })).toBe(0);
    });
});

describe("BR26, L381: two split approves of one family", () => {
    test("the second waits on the family locks, reads the family again, and takes the next letter", async () => {
        const po = await seed();
        await approve(po.po_slug, await requestSplit(po.po_id, po.po_slug, po.po_item_slugs[0]!, 3000));
        const childB = await prisma.purchaseOrder.findFirstOrThrow({ where: { split_from_po_id: po.po_id }, include: { items: true } });
        // One waiting split on PO A and one on PO B: both approves read the family {A, B} before either commits.
        const revisionA = await requestSplit(po.po_id, po.po_slug, po.po_item_slugs[0]!, 1000);
        const revisionB = await requestSplit(childB.id, childB.slug, childB.items[0]!.slug, 500);
        const holder = await holdPo(po.po_id);
        const stepsOfFirst: number[] = [];
        const stepsOfSecond: number[] = [];
        const first = settle(approve(po.po_slug, revisionA, { onStep: (step) => { stepsOfFirst.push(step); } }));
        const second = settle(approve(childB.slug, revisionB, { onStep: (step) => { stepsOfSecond.push(step); } }));
        await waitForLockWaiters(2);
        await holder.release();
        const outcomes = await Promise.all([first, second]);

        expect(outcomes.map((outcome) => ("error" in outcome ? String(outcome.error) : "ok"))).toEqual(["ok", "ok"]);
        // The approve that waited locked the family {A, B}, found PO C after its locks, and ran again with {A, B, C}: two runs of the 7 steps.
        const steps = [stepsOfFirst, stepsOfSecond].sort((left, right) => left.length - right.length);
        expect(steps.map((list) => list.length)).toEqual([7, 14]);
        const letters = (await prisma.purchaseOrder.findMany({ where: { split_base_number: BASE }, orderBy: { split_suffix: "asc" }, select: { split_suffix: true, po_number: true } }));
        expect(letters.map((row) => row.split_suffix)).toEqual(["A", "B", "C", "D"]);
        expect(letters.map((row) => row.po_number)).toEqual([`${BASE}-A`, `${BASE}-B`, `${BASE}-C`, `${BASE}-D`]);
    });
});
