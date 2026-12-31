import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../../config/prisma.js";
import { changeSupplier } from "../../../../modules/application/purchase/po/supplier-change/supplier-change.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { holdLock, waitForLockWaiters } from "../../../fixtures/race.js";
import { poItemFixture } from "../po-item.fixture.js";

// T22 (be-supplier; README BR17, BR18; L354, L381, L475): the races of the whole-draft supplier change. The held-lock test keeps the
// supplier row locked in a second session and proves the wait from pg_stat_activity, never with a sleep. The parallel tests start
// both calls before they wait.

const PREFIX = "SCR-";
const ACTOR = "supplier-change-races@test.local";
const SIGNER = "supplier-change-races-signer@test.local";
const YEAR = 2076;
const SYSTEM_ACTOR: RequestUser = { id: "scr-system", role: "staff", perms: [], email: ACTOR, is_system: true };
const fixture = poItemFixture(PREFIX);

async function cleanup(): Promise<void> {
    await prisma.purchaseOrderActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "po-supplier-change:scr-" } } });
    await prisma.recommendationUnitEvent.deleteMany({ where: { OR: [{ actor_email: ACTOR }, { sign_off: { signer_email: SIGNER } }] } });
    await fixture.cleanup();
    await prisma.recommendationSignOff.deleteMany({ where: { signer_email: SIGNER } });
    await prisma.rMWorkOrder.deleteMany({ where: { created_by: ACTOR } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: `${PREFIX}S-` } } });
}
beforeAll(cleanup);
afterEach(cleanup);
afterAll(cleanup);

/** DPO-A of HELICONIA with one allocated line; SINAR is linked at 1,400. */
async function seedScene() {
    const heliconia = await fixture.createSupplier("heliconia");
    const sinar = await fixture.createSupplier("sinar");
    const item = await fixture.createItem(`${PREFIX}botol`);
    await fixture.linkSupplier(item.id, heliconia.id, 1500);
    await fixture.linkSupplier(item.id, sinar.id, 1400);
    const unit = await prisma.unit.findUniqueOrThrow({ where: { id: item.unitId } });
    const tag = randomUUID().slice(0, 8);
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}dpo-a-${tag}`.toLowerCase(), supplier_id: heliconia.id, source: "FORECAST_WORK_ORDER", status: "DRAFT", currency: "IDR", exchange_rate: 1, version: 1, po_date: new Date(),
            subtotal_amount: 15_000_000, subtotal_amount_idr: 15_000_000, total_amount: 15_000_000, total_amount_idr: 15_000_000, supplier_payable_amount: 15_000_000, supplier_payable_amount_idr: 15_000_000,
            created_by: ACTOR, updated_by: ACTOR,
            items: { create: [{
                slug: `${PREFIX}line-${tag}`.toLowerCase(), item_id: item.id, item_type: "RM", unit_id: item.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
                rm_code_snapshot: item.sku, rm_name_snapshot: "Botol 30 ml", rm_uom_snapshot: unit.name, ordered_qty: 10_000, cancelled_qty: 0, manual_qty: 0, unit_price: 1500, unit_price_idr: 1500,
                line_total: 15_000_000, line_total_idr: 15_000_000,
            }] },
        },
        include: { items: { select: { id: true, slug: true } } },
    });
    const wo = await prisma.rMWorkOrder.create({
        data: { item_id: item.id, item_type: "RM", month: 1, year: YEAR, quantity: 10_000, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR },
    });
    const signOff = await prisma.recommendationSignOff.create({
        data: {
            scope: "RM_GROUP", planning_group: "FFO", month: 1, year: YEAR, fingerprint: "a".repeat(64), signer_account_id: "scr-signer", signer_email: SIGNER, signer_name: "SCR signer",
            role: "APPROVER", ended_at: new Date(), ended_by: SIGNER, end_reason: "REVOKED",
        },
    });
    await prisma.pOWorkOrderAllocation.create({
        data: { work_order_id: wo.id, po_item_id: po.items[0]!.id, allocated_qty: 10_000, created_by: ACTOR, recommendation_sign_off_id: signOff.id, work_order_priority: "PRIORITY" },
    });
    return { heliconia, sinar, poId: po.id, slug: po.slug, lineSlug: po.items[0]!.slug, woId: wo.id };
}
type Scene = Awaited<ReturnType<typeof seedScene>>;

const bodyOf = (scene: Scene, extra: Record<string, unknown> = {}) => ({
    expected_version: 1, supplier_slug: scene.sinar.slug, line_slugs: null, note: "Harga lebih murah", idempotency_key: randomUUID(), ...extra,
});
/** draft-move-panel: a part of the one line to the current supplier, or to SINAR. */
const partBody = (scene: Scene, quantity: number, extra: Record<string, unknown> = {}) => {
    const { line_slugs: _all, ...rest } = bodyOf(scene, extra);
    return { ...rest, lines: [{ line_slug: scene.lineSlug, quantity }] };
};
const change = (scene: Scene, body: ReturnType<typeof bodyOf> | ReturnType<typeof partBody>) => changeSupplier(scene.slug, body as never, SYSTEM_ACTOR, ACTOR);
const settle = <T>(call: Promise<T>) => call.then((value) => ({ value, error: null as null }), (error: unknown) => ({ value: null, error: error as { statusCode: number; code: string } }));

describe("supplier row lock (L354, L381)", () => {
    test("the change waits on the new supplier row while another session sets deleted_at, then refuses with SUPPLIER_INACTIVE", async () => {
        const scene = await seedScene();
        const holder = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM suppliers WHERE id = ${scene.sinar.id} FOR UPDATE`;
            await tx.supplier.update({ where: { id: scene.sinar.id }, data: { deleted_at: new Date() } });
        });

        const pending = settle(change(scene, bodyOf(scene)));
        await waitForLockWaiters(1);
        await holder.release();
        const outcome = await pending;

        expect(outcome.error).toMatchObject({ statusCode: 422, code: "PO_ACTION_BLOCKED" });
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: scene.poId } });
        expect(po).toMatchObject({ supplier_id: scene.heliconia.id, version: 1 });
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: scene.poId, type: "SUPPLIER_CHANGED" } })).toBe(0);
        expect(await prisma.recommendationUnitEvent.count({ where: { actor_email: ACTOR } })).toBe(0);
        expect(await prisma.purchaseOrderActionRequest.count({ where: { idempotency_scope: { startsWith: "po-supplier-change:scr-" } } })).toBe(0);
    });
});

describe("the draft is removed while the change waits (BR17)", () => {
    test("the change waits on the PO row lock, then answers 409 STALE_PURCHASE_ORDER_VERSION with the slug and changes nothing", async () => {
        const scene = await seedScene();
        const body = bodyOf(scene);
        // A parallel action removes the draft: the PO row is held until the commit.
        const remover = await holdLock(async (tx) => {
            await tx.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po_id: scene.poId } } });
            await tx.purchaseOrderItem.deleteMany({ where: { po_id: scene.poId } });
            await tx.purchaseOrder.delete({ where: { id: scene.poId } });
        });

        const pending = settle(change(scene, body));
        await waitForLockWaiters(1);
        await remover.release();
        const outcome = await pending;

        expect(outcome.error).toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION", details: { slugs: [scene.slug] } });
        expect(await prisma.purchaseOrderActionRequest.count({ where: { idempotency_scope: { startsWith: "po-supplier-change:scr-" } } })).toBe(0);
    });
});

describe("parallel requests (BR17, BR18)", () => {
    test("two parallel requests with the same key and body run once; the second returns the stored first result", async () => {
        const scene = await seedScene();
        const body = bodyOf(scene);

        const [first, second] = await Promise.all([settle(change(scene, body)), settle(change(scene, body))]);

        expect(first.error).toBeNull();
        expect(second.error).toBeNull();
        expect(first.value!.origin).toEqual(second.value!.origin);
        expect([first.value!.replayed, second.value!.replayed].sort()).toEqual([false, true]);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: scene.poId } })).version).toBe(2);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: scene.poId, type: "SUPPLIER_CHANGED" } })).toBe(1);
        expect(await prisma.recommendationUnitEvent.count({ where: { actor_email: ACTOR } })).toBe(1);
    });

    test("two parallel requests with different keys and the same expected_version: one wins, the other gets 409 STALE_PURCHASE_ORDER_VERSION", async () => {
        const scene = await seedScene();

        const outcomes = await Promise.all([settle(change(scene, bodyOf(scene))), settle(change(scene, bodyOf(scene)))]);

        expect(outcomes.filter((outcome) => outcome.error === null)).toHaveLength(1);
        const failed = outcomes.find((outcome) => outcome.error !== null);
        expect(failed!.error).toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION" });
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: scene.poId } })).version).toBe(2);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: scene.poId, type: "SUPPLIER_CHANGED" } })).toBe(1);
        expect(await prisma.purchaseOrderActionRequest.count({ where: { idempotency_scope: { startsWith: "po-supplier-change:scr-" } } })).toBe(1);
    });
});

describe("a move with a quantity per line (draft-move-panel AB5, AB6)", () => {
    const woTotal = async (woId: number) => (await prisma.pOWorkOrderAllocation.aggregate({ where: { work_order_id: woId }, _sum: { allocated_qty: true } }))._sum.allocated_qty?.toNumber();
    /** The PO date rule: a draft with a WO of January 2076 is dated in that month. A move checks it; a whole-draft change does not. */
    const seedMoveScene = async () => {
        const scene = await seedScene();
        await prisma.purchaseOrder.update({ where: { id: scene.poId }, data: { po_date: new Date(Date.UTC(YEAR, 0, 1)) } });
        return scene;
    };
    const draftCount = () => prisma.purchaseOrder.count({ where: { supplier: { code: { startsWith: "SCR-S-" } } } });

    test("AB5: the same save twice in parallel, and once more later, moves once; each answer is the first result", async () => {
        const scene = await seedMoveScene();
        const body = partBody(scene, 4000);

        const outcomes = await Promise.all([settle(change(scene, body)), settle(change(scene, body))]);
        const later = await settle(change(scene, body));

        expect(outcomes.map((outcome) => outcome.error)).toEqual([null, null]);
        expect(outcomes.map((outcome) => outcome.value!.replayed).sort()).toEqual([false, true]);
        expect(later.value).toMatchObject({ replayed: true, target: { slug: outcomes[0]!.value!.target!.slug } });
        expect(await draftCount()).toBe(2);
        expect((await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { slug: scene.lineSlug } })).ordered_qty.toNumber()).toBe(6000);
        expect(await woTotal(scene.woId)).toBe(10_000);
    });

    test("AB6: two buyers each move 6,000 of one 10,000 line: one success, the other gets 409, and the WO total stays", async () => {
        const scene = await seedMoveScene();

        const outcomes = await Promise.all([settle(change(scene, partBody(scene, 6000))), settle(change(scene, partBody(scene, 6000)))]);

        expect(outcomes.filter((outcome) => outcome.error === null)).toHaveLength(1);
        expect(outcomes.find((outcome) => outcome.error !== null)!.error).toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION" });
        expect(await draftCount()).toBe(2);
        expect((await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { slug: scene.lineSlug } })).ordered_qty.toNumber()).toBe(4000);
        expect(await woTotal(scene.woId)).toBe(10_000);
    });

    test("the path comes from the locked quantities: a save that waits while the line shrinks answers 409, never a whole-draft change", async () => {
        const scene = await seedScene();
        const holder = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM purchase_orders WHERE id = ${scene.poId} FOR UPDATE`;
            await tx.purchaseOrder.update({ where: { id: scene.poId }, data: { version: 2 } });
        });

        const pending = settle(change(scene, partBody(scene, 10_000)));
        await waitForLockWaiters(1);
        await holder.release();

        expect((await pending).error).toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION" });
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: scene.poId } })).supplier_id).toBe(scene.heliconia.id);
    });
});
