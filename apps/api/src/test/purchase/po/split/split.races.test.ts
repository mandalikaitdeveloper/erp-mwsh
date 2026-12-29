import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { splitDraft } from "../../../../modules/application/purchase/po/split/split.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { holdLock, waitForLockWaiters } from "../../../fixtures/race.js";
import { poItemFixture } from "../po-item.fixture.js";

// T32 (be-split, README BR17, BR18; AC27; L381): the split under a concurrent writer. A held-lock test makes the order
// deterministic: the writer holds the PO row until the split waits for it, then commits. No sleep decides the order.

const PREFIX = "SPR-";
const ACTOR = "split-races@test.local";
const ACTOR_USER: RequestUser = { id: "spr-svc", role: "staff", perms: [], email: ACTOR, is_system: true };
const fixture = poItemFixture(PREFIX);

async function cleanup(): Promise<void> {
    await prisma.purchaseOrderActionRequest.deleteMany({ where: { idempotency_scope: `po-split:${ACTOR_USER.id}` } });
    await fixture.cleanup();
    await prisma.supplier.deleteMany({ where: { code: { startsWith: `${PREFIX}S-` } } });
}
beforeAll(cleanup);
afterEach(cleanup);
afterAll(cleanup);

/** A manual draft with one line of 10 units. */
async function seedDraft(version = 1) {
    const tag = crypto.randomUUID().slice(0, 8);
    const supplier = await fixture.createSupplier(tag);
    const item = await fixture.createItem(`${PREFIX}${tag}`);
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}po-${tag}`.toLowerCase(), supplier_id: supplier.id, source: "MANUAL", status: "DRAFT", currency: "IDR", exchange_rate: 1, version,
            po_date: new Date(), total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0, created_by: ACTOR, updated_by: ACTOR,
            items: { create: [{
                slug: `${PREFIX}line-${tag}`.toLowerCase(), item_id: item.id, item_type: "RM", unit_id: item.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
                rm_code_snapshot: item.sku, rm_name_snapshot: `${PREFIX}${tag}`, rm_uom_snapshot: "KG", ordered_qty: 10, manual_qty: 0, unit_price: 1000,
            }] },
        },
        include: { items: { select: { slug: true } } },
    });
    return { supplierId: supplier.id, poId: po.id, slug: po.slug, lineSlug: po.items[0]!.slug };
}

const requestOf = (lineSlug: string, expectedVersion = 1) => ({
    expected_version: expectedVersion, kind: "LINES" as const, reason: null, idempotency_key: crypto.randomUUID(),
    keep: [{ line_slug: lineSlug, quantity: 6 }], parts: [{ lines: [{ line_slug: lineSlug, quantity: 4 }] }],
});

const stateOf = async (poId: string, supplierId: number) => {
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: poId }, include: { items: true } });
    return { status: po.status, version: po.version, quantities: po.items.map((line) => line.ordered_qty.toString()), purchaseOrders: await prisma.purchaseOrder.count({ where: { supplier_id: supplierId } }) };
};

describe("AC27: a submit commits while the split waits (BR17)", () => {
    test("the split waits on the PO row lock, then refuses with IN_APPROVAL and changes nothing", async () => {
        const seeded = await seedDraft();
        const request = requestOf(seeded.lineSlug);
        // User A submits: the PO row is held until the commit, with the new status and version.
        const submit = await holdLock(async (tx) => {
            await tx.purchaseOrder.update({ where: { id: seeded.poId }, data: { status: "PENDING_APPROVAL", version: { increment: 1 } } });
        });

        let settled = "pending";
        const splitting = splitDraft(seeded.slug, request, ACTOR_USER, ACTOR).then(() => { settled = "done"; }, (error: unknown) => { settled = "refused"; throw error; });
        const outcome = splitting.catch((error: unknown) => error);
        await waitForLockWaiters(1);
        expect(settled).toBe("pending");
        await submit.release();

        expect(await outcome).toMatchObject({ statusCode: 422, code: "PO_ACTION_BLOCKED", details: { blockers: [{ cause: "IN_APPROVAL" }] } });
        expect(await stateOf(seeded.poId, seeded.supplierId)).toEqual({ status: "PENDING_APPROVAL", version: 2, quantities: ["10"], purchaseOrders: 1 });
        expect(await prisma.purchaseOrderActionRequest.count({ where: { idempotency_key: request.idempotency_key } })).toBe(0);
    });

    test("a stale version answers 409 STALE_PURCHASE_ORDER_VERSION with the slug and changes nothing", async () => {
        const seeded = await seedDraft(3);

        await expect(splitDraft(seeded.slug, requestOf(seeded.lineSlug, 1), ACTOR_USER, ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION", details: { slugs: [seeded.slug] } });

        expect(await stateOf(seeded.poId, seeded.supplierId)).toEqual({ status: "DRAFT", version: 3, quantities: ["10"], purchaseOrders: 1 });
    });
});

describe("the origin draft is merged away while the split waits (BR17; be-merge open check)", () => {
    test("the split waits on the PO row lock, then refuses and changes nothing; the answer is recorded as an integration item", async () => {
        const seeded = await seedDraft();
        const request = requestOf(seeded.lineSlug);
        // A parallel merge removes the draft: the PO row is held until the commit.
        const merge = await holdLock(async (tx) => {
            await tx.purchaseOrderItem.deleteMany({ where: { po_id: seeded.poId } });
            await tx.purchaseOrder.delete({ where: { id: seeded.poId } });
        });

        let settled = "pending";
        const outcome = splitDraft(seeded.slug, request, ACTOR_USER, ACTOR).then(() => { settled = "done"; return null; }, (error: unknown) => { settled = "refused"; return error; });
        await waitForLockWaiters(1);
        expect(settled).toBe("pending");
        await merge.release();

        // BR17: the draft existed when the split started and is gone when its lock comes: the stale answer of the basis lock helper.
        expect(await outcome).toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION", details: { slugs: [seeded.slug] } });
        expect(await prisma.purchaseOrder.count({ where: { supplier_id: seeded.supplierId } })).toBe(0);
        expect(await prisma.purchaseOrderActionRequest.count({ where: { idempotency_key: request.idempotency_key } })).toBe(0);
    });
});

describe("two requests with one key (BR18, T08)", () => {
    test("run in parallel, they make one effect: one answers first, the other replays", async () => {
        const seeded = await seedDraft();
        const request = requestOf(seeded.lineSlug);

        const outcomes = await Promise.all([
            splitDraft(seeded.slug, request, ACTOR_USER, ACTOR),
            splitDraft(seeded.slug, request, ACTOR_USER, ACTOR),
        ]);

        expect(outcomes.map((outcome) => outcome.replayed).sort()).toEqual([false, true]);
        expect(outcomes[0].created[0]!.slug).toBe(outcomes[1].created[0]!.slug);
        expect(await prisma.purchaseOrder.count({ where: { supplier_id: seeded.supplierId } })).toBe(2);
    });
});
