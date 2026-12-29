import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { amendPurchaseOrder } from "../../../../modules/application/purchase/po/amend/amend.service.js";
import { holdLock, waitForLockWaiters } from "../../../fixtures/race.js";
import { cleanupUnitFixtures } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { cleanupItemQcPos, seedItemOrderedPo, type ItemQcPo } from "../po-item-qc.fixture.js";
import type { RequestUser } from "../../../../types/index.js";

// T31 (be-revision, BR21, AB2, S11; L679, L475): two requests on one PO meet on the PO lock. The holder keeps the PO row; both
// requests start; they wait; the holder releases. The winner writes, the loser reads its row after the commit.
// bun test --serial src/test/purchase/po/revision/revision.request.races.test.ts

const ACTOR = "revision-races@test.local";
const SYSTEM: RequestUser = { id: "revision-races-system", role: "staff", perms: [], email: ACTOR, is_system: true };
const mine = { po: { supplier: { code: { startsWith: "PIQC-S-" } } } };

async function cleanup(): Promise<void> {
    await prisma.purchaseOrderDecisionRequest.deleteMany({ where: mine });
    await prisma.purchaseTrackingPoEta.deleteMany({ where: mine });
    await prisma.purchaseOrderChange.deleteMany({ where: mine });
    await prisma.purchaseOrderRevision.deleteMany({ where: mine });
    await cleanupItemQcPos();
    await cleanupUnitFixtures();
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
}
beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

const bodyOf = (po: ItemQcPo, extra: Record<string, unknown>, key = crypto.randomUUID()) =>
    ({ expected_version: 1, reason: "Harga turun", idempotency_key: key, ...extra }) as Parameters<typeof amendPurchaseOrder>[1];
const priceBody = (po: ItemQcPo, price: number, key?: ReturnType<typeof crypto.randomUUID>) => bodyOf(po, { items: [{ item_slug: po.po_item_slugs[0]!, unit_price: price }] }, key);
const holdPo = (po: ItemQcPo) => holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM purchase_orders WHERE id = ${po.po_id} FOR UPDATE`; });
const settle = <T>(promise: Promise<T>) => promise.then((value) => ({ value }), (error: unknown) => ({ error }));

describe("two approval-group requests with two keys (AC29, AB2)", () => {
    test("the second waits on the PO lock, then answers 409 PO_REVISION_PENDING; one row is stored", async () => {
        const po = await seedItemOrderedPo([1000]);
        const holder = await holdPo(po);
        const first = settle(amendPurchaseOrder(po.po_slug, priceBody(po, 900), SYSTEM, ACTOR));
        const second = settle(amendPurchaseOrder(po.po_slug, priceBody(po, 800), SYSTEM, ACTOR));
        await waitForLockWaiters(2);
        await holder.release();
        const results = await Promise.all([first, second]);

        const failed = results.filter((result): result is { error: unknown } => "error" in result);
        expect(results.filter((result) => "value" in result)).toHaveLength(1);
        expect(failed).toHaveLength(1);
        expect(failed[0]?.error).toMatchObject({ statusCode: 409, code: "PO_REVISION_PENDING" });
        const rows = await prisma.purchaseOrderRevision.findMany({ where: { po_id: po.po_id } });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ status: "PENDING", type: "AMEND" });
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.po_id, type: "REVISION_REQUESTED" } })).toBe(1);
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(1);
    });
});

describe("the same request twice in parallel (AB2, S11)", () => {
    test("one effect: the loser of the lock returns the stored first response", async () => {
        const po = await seedItemOrderedPo([1000]);
        const key = crypto.randomUUID();
        const holder = await holdPo(po);
        const first = settle(amendPurchaseOrder(po.po_slug, priceBody(po, 900, key), SYSTEM, ACTOR));
        const second = settle(amendPurchaseOrder(po.po_slug, priceBody(po, 900, key), SYSTEM, ACTOR));
        await waitForLockWaiters(2);
        await holder.release();
        const results = await Promise.all([first, second]);

        const values = results.flatMap((result) => ("value" in result ? [result.value] : []));
        expect(values).toHaveLength(2);
        expect(values.filter((value) => value.replayed)).toHaveLength(1);
        expect(values[0]?.data.revision_outcome?.revision_slug).toBe(values[1]?.data.revision_outcome?.revision_slug!);
        expect(await prisma.purchaseOrderRevision.count({ where: { po_id: po.po_id } })).toBe(1);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.po_id, type: "REVISION_REQUESTED" } })).toBe(1);
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(1);
    });

    test("two ETA changes with one version and two keys: one applies as Rev 1, the other gives 409 STALE_PURCHASE_ORDER_VERSION", async () => {
        const po = await seedItemOrderedPo([1000]);
        const holder = await holdPo(po);
        const first = settle(amendPurchaseOrder(po.po_slug, bodyOf(po, { expected_delivery_date: "2027-02-10" }), SYSTEM, ACTOR));
        const second = settle(amendPurchaseOrder(po.po_slug, bodyOf(po, { expected_delivery_date: "2027-02-20" }), SYSTEM, ACTOR));
        await waitForLockWaiters(2);
        await holder.release();
        const results = await Promise.all([first, second]);

        const failed = results.flatMap((result) => ("error" in result ? [result.error] : []));
        expect(results.filter((result) => "value" in result)).toHaveLength(1);
        expect(failed[0]).toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION" });
        const rows = await prisma.purchaseOrderRevision.findMany({ where: { po_id: po.po_id } });
        expect(rows.map((row) => [row.status, row.revision_no])).toEqual([["APPLIED", 1]]);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.po_id, type: "AMENDED" } })).toBe(1);
    });
});
