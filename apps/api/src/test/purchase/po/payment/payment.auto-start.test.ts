import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../../config/prisma.js";
import { legacyRm } from "../../../fixtures/legacy-rows.js";
import { cancelPurchaseOrderPayment, recordPurchaseOrderPayment } from "../../../../modules/application/purchase/po/payment-term/payment-term.service.js";
import { startProductionOnFirstPayment } from "../../../../modules/application/purchase/internal/tracking-auto-start.shared.js";
import {
    PAYMENT_FIXTURE_ACTOR as ACTOR, cleanupPaymentFixtures, dayOf, openTermSlug, paymentFixtureSystem as system, seedPaymentPo, type PaymentPoFixture,
} from "./payment.fixture.js";
import { poItemFixture } from "../po-item.fixture.js";

// bun test --serial src/test/purchase/po/payment/payment.auto-start.test.ts
// Termin tracking S2 (T8): BR15, BR16, BR20, BR30. The ACs name 2027 dates; a payment may not be dated in the future, so the
// fixtures pay on 2026-03-05 (the rules do not depend on the year).
const PREFIX = "ptt-as";
const PAID_ON = "2026-03-05";
// S4-1 (BR25): the lines are item lines; the history is grouped by `item_id`. RM_A/B/C hold the ITEM ids of the three items.
let RM_A = "";
let RM_B = "";
let RM_C = "";
let po: PaymentPoFixture;
let supplierId: number;
let historySeq = 0;
const items = poItemFixture(PREFIX);
const EXTRA_SKUS = [`${PREFIX}-b`, `${PREFIX}-c`];

const cleanup = async (): Promise<void> => {
    const supplier = await prisma.supplier.findFirst({ where: { slug: `${PREFIX}-supplier` }, select: { id: true } });
    if (supplier) {
        const poIds = (await prisma.purchaseOrder.findMany({ where: { supplier_id: supplier.id }, select: { id: true } })).map((row) => row.id);
        await prisma.purchaseTrackingChange.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseTrackingProductionBatch.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseTrackingProduction.deleteMany({ where: { po_id: { in: poIds } } });
    }
    await cleanupPaymentFixtures(PREFIX);
    await prisma.item.deleteMany({ where: { sku: { in: EXTRA_SKUS } } });
    await legacyRm.deleteMany({ where: { id: `rm-${PREFIX}-old` } });
};

beforeEach(async () => {
    await cleanup();
    po = await seedPaymentPo(PREFIX);
    supplierId = (await prisma.supplier.findFirstOrThrow({ where: { slug: `${PREFIX}-supplier` }, select: { id: true } })).id;
    RM_A = (await prisma.item.findFirstOrThrow({ where: { sku: `${PREFIX}-rm` }, select: { id: true } })).id;
    RM_B = (await items.createItem(EXTRA_SKUS[0]!)).id;
    RM_C = (await items.createItem(EXTRA_SKUS[1]!)).id;
    historySeq = 0;
});
afterAll(cleanup);

/** The item keys of a line in the item unit (ratio 1/1): item, item type, line unit, and ratio (BR6, BR8). */
const lineKeys = async (itemId: string) => ({
    item_id: itemId, item_type: "RM" as const, unit_id: (await prisma.item.findUniqueOrThrow({ where: { id: itemId }, select: { unit_id: true } })).unit_id,
    item_unit_ratio_n: 1, item_unit_ratio_d: 1,
});

const addItem = async (itemId: string, quantities: { ordered: number; cancelled?: number } = { ordered: 1 }) =>
    prisma.purchaseOrderItem.create({
        data: {
            slug: `${PREFIX}-item-${itemId}`, po_id: po.id, ...(await lineKeys(itemId)), rm_name_snapshot: `Item ${itemId}`,
            ordered_qty: quantities.ordered, cancelled_qty: quantities.cancelled ?? 0, unit_price: 1,
        },
    });

const itemOf = (itemId: string) => prisma.purchaseOrderItem.findFirstOrThrow({ where: { po_id: po.id, item_id: itemId } });

/** One finished production row of this supplier and item on another PO (the BR16 history). */
const seedHistory = async (itemId: string, days: number): Promise<void> => {
    historySeq += 1;
    const past = await prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}-hist-${historySeq}`, supplier_id: supplierId, source: "MANUAL", status: "RECEIVED", currency: "IDR", exchange_rate: 1,
            po_date: dayOf("2025-01-01"), total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
            created_by: ACTOR, updated_by: ACTOR,
        },
    });
    const item = await prisma.purchaseOrderItem.create({
        data: { slug: `${PREFIX}-hist-item-${historySeq}`, po_id: past.id, ...(await lineKeys(itemId)), rm_name_snapshot: itemId, ordered_qty: 1, unit_price: 1 },
    });
    const start = dayOf("2025-01-01");
    await prisma.purchaseTrackingProduction.create({
        data: {
            po_id: past.id, po_item_id: item.id, stage: "READY_TO_SHIP", actual_start_date: start,
            actual_finish_date: new Date(start.getTime() + days * 86_400_000), created_by: ACTOR, updated_by: ACTOR,
        },
    });
};

const currentVersion = async (): Promise<number> => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { version: true } })).version;
const pay = async (amount = "100", extra: { paid_on?: string; key?: string } = {}) =>
    recordPurchaseOrderPayment(po.slug, {
        amount, paid_on: dayOf(extra.paid_on ?? PAID_ON), term_slug: await openTermSlug(po.id), expected_version: await currentVersion(), idempotency_key: extra.key ?? randomUUID(),
    }, system, ACTOR);
const productions = () => prisma.purchaseTrackingProduction.findMany({ where: { po_id: po.id }, include: { po_item: { select: { item_id: true } } } });
const productionOf = async (itemId: string) => (await productions()).find((row) => row.po_item.item_id === itemId);
const autoStarts = () => prisma.purchaseTrackingChange.findMany({ where: { po_id: po.id, operation: "AUTO_START" }, orderBy: { created_at: "asc" } });
const ms = (value: string): number => dayOf(value).getTime();

describe("first payment starts production (BR15, BR16)", () => {
    test("AC18: A from history 28 and 33 days gets 31 days; B without history gets empty days; both start on the payment date", async () => {
        await addItem(RM_B);
        await seedHistory(RM_A, 28);
        await seedHistory(RM_A, 33);

        await pay();

        const a = await productionOf(RM_A);
        const b = await productionOf(RM_B);
        expect(a).toMatchObject({ stage: "IN_PRODUCTION", production_days: 31, check_required: true, revision: 1, created_by: ACTOR, updated_by: ACTOR });
        expect(a?.planned_start_date?.getTime()).toBe(ms(PAID_ON));
        expect(a?.actual_start_date?.getTime()).toBe(ms(PAID_ON));
        expect(a?.planned_finish_date?.getTime()).toBe(ms("2026-04-05"));
        expect(b).toMatchObject({ stage: "IN_PRODUCTION", production_days: null, planned_finish_date: null, check_required: true });
        expect(b?.planned_start_date?.getTime()).toBe(ms(PAID_ON));
        expect(b?.actual_start_date?.getTime()).toBe(ms(PAID_ON));
    });

    test("BR16: history of another supplier or another RM is ignored; an unfinished history row is ignored", async () => {
        await seedHistory(RM_A, 20);
        const otherSupplier = await prisma.supplier.create({ data: { code: "PTTASO", slug: `${PREFIX}-other-supplier`, name: "other", source: "LOCAL", currency: "IDR", updated_by: ACTOR } });
        try {
            const foreign = await prisma.purchaseOrder.create({
                data: {
                    slug: `${PREFIX}-foreign`, supplier_id: otherSupplier.id, source: "MANUAL", status: "RECEIVED", currency: "IDR", exchange_rate: 1, po_date: dayOf("2025-01-01"),
                    total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0, created_by: ACTOR, updated_by: ACTOR,
                },
            });
            const item = await prisma.purchaseOrderItem.create({ data: { slug: `${PREFIX}-foreign-item`, po_id: foreign.id, ...(await lineKeys(RM_A)), rm_name_snapshot: "x", ordered_qty: 1, unit_price: 1 } });
            await prisma.purchaseTrackingProduction.create({
                data: { po_id: foreign.id, po_item_id: item.id, stage: "READY_TO_SHIP", actual_start_date: dayOf("2025-01-01"), actual_finish_date: dayOf("2025-04-11"), created_by: ACTOR, updated_by: ACTOR },
            });

            await pay();

            expect((await productionOf(RM_A))?.production_days).toBe(20);
        } finally {
            await prisma.purchaseTrackingProductionBatch.deleteMany({ where: { po: { supplier_id: otherSupplier.id } } });
            await prisma.purchaseTrackingProduction.deleteMany({ where: { po: { supplier_id: otherSupplier.id } } });
            await prisma.purchaseOrderItem.deleteMany({ where: { po: { supplier_id: otherSupplier.id } } });
            await prisma.purchaseOrder.deleteMany({ where: { supplier_id: otherSupplier.id } });
            await prisma.supplier.delete({ where: { id: otherSupplier.id } });
        }
    });

    test("AC31 (BR25, BR3): the days come from item-line history only; an old `rm_id` line of the same code is ignored", async () => {
        await seedHistory(RM_A, 20);
        // An old line (rm_id, no item_id) of the same supplier with a finished production of 40 days: it must not enter the average.
        const rmId = `rm-${PREFIX}-old`;
        // OLD-ROW guard (legacy-rows.ts, BR3): the old line needs a legacy RM for its Restrict FK.
        await legacyRm.create({ data: { id: rmId, slug: rmId, barcode: `BC-${PREFIX}-old`, name: `RM ${PREFIX} old`, is_others: false, updated_by: ACTOR } });
        const oldPo = await prisma.purchaseOrder.create({
            data: {
                slug: `${PREFIX}-old-row`, supplier_id: supplierId, source: "MANUAL", status: "RECEIVED", currency: "IDR", exchange_rate: 1, po_date: dayOf("2025-01-01"),
                total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0, created_by: ACTOR, updated_by: ACTOR,
            },
        });
        const oldLine = await prisma.purchaseOrderItem.create({ data: { slug: `${PREFIX}-old-row-item`, po_id: oldPo.id, rm_id: rmId, rm_name_snapshot: "x", ordered_qty: 1, unit_price: 1 } });
        await prisma.purchaseTrackingProduction.create({
            data: { po_id: oldPo.id, po_item_id: oldLine.id, stage: "READY_TO_SHIP", actual_start_date: dayOf("2025-01-01"), actual_finish_date: dayOf("2025-02-10"), created_by: ACTOR, updated_by: ACTOR },
        });

        await pay();

        expect((await productionOf(RM_A))?.production_days).toBe(20);
        expect(await prisma.purchaseTrackingProduction.count({ where: { po_item_id: oldLine.id } })).toBe(1);
        await prisma.purchaseTrackingProduction.deleteMany({ where: { po_id: oldPo.id } });
    });

    test("BR25: an old-row line of the PO is neither started nor read: the start helper takes item lines only", async () => {
        // The payment service refuses an old-row PO (404, N9); the helper itself also selects `item_id IS NOT NULL` lines only.
        const rmId = `rm-${PREFIX}-old`;
        // OLD-ROW guard (legacy-rows.ts, BR3): the old line needs a legacy RM for its Restrict FK.
        await legacyRm.create({ data: { id: rmId, slug: rmId, barcode: `BC-${PREFIX}-old`, name: `RM ${PREFIX} old`, is_others: false, updated_by: ACTOR } });
        const oldLine = await prisma.purchaseOrderItem.create({ data: { slug: `${PREFIX}-old-line`, po_id: po.id, rm_id: rmId, rm_name_snapshot: "x", ordered_qty: 1, unit_price: 1 } });

        const started = await prisma.$transaction(async (tx) => startProductionOnFirstPayment(
            tx,
            { po: { id: po.id, supplier_id: supplierId, status: "ORDERED" }, payment: { slug: "pay-x", paid_on: dayOf(PAID_ON) }, actor: { id: system.id, email: ACTOR } },
        ));

        expect(started).toBe(1);
        expect(await prisma.purchaseTrackingProduction.count({ where: { po_item_id: oldLine.id } })).toBe(0);
        expect((await productionOf(RM_A))?.stage).toBe("IN_PRODUCTION");
    });

    test("N9 (BR3): a payment on an old-row PO answers 404 and stores nothing", async () => {
        const rmId = `rm-${PREFIX}-old`;
        // OLD-ROW guard (legacy-rows.ts, BR3): the old line needs a legacy RM for its Restrict FK.
        await legacyRm.create({ data: { id: rmId, slug: rmId, barcode: `BC-${PREFIX}-old`, name: `RM ${PREFIX} old`, is_others: false, updated_by: ACTOR } });
        await prisma.purchaseOrderItem.create({ data: { slug: `${PREFIX}-old-line`, po_id: po.id, rm_id: rmId, rm_name_snapshot: "x", ordered_qty: 1, unit_price: 1 } });

        await expect(pay()).rejects.toMatchObject({ statusCode: 404 });

        expect(await prisma.purchaseOrderPayment.count({ where: { po_id: po.id } })).toBe(0);
        expect(await productions()).toHaveLength(0);
    });

    test("BR16: a history average that rounds to 0 days gives empty days", async () => {
        await seedHistory(RM_A, 0);

        await pay();

        expect(await productionOf(RM_A)).toMatchObject({ stage: "IN_PRODUCTION", production_days: null, planned_finish_date: null });
    });

    test("AC19: an item already in production keeps its start and days", async () => {
        await addItem(RM_B);
        const itemA = await itemOf(RM_A);
        await prisma.purchaseTrackingProduction.create({
            data: {
                po_id: po.id, po_item_id: itemA.id, stage: "IN_PRODUCTION", planned_start_date: dayOf("2026-03-01"), actual_start_date: dayOf("2026-03-01"),
                production_days: 20, planned_finish_date: dayOf("2026-03-21"), created_by: "seed@test.local", updated_by: "seed@test.local",
            },
        });

        await pay();

        const a = await productionOf(RM_A);
        expect(a).toMatchObject({ production_days: 20, revision: 1, check_required: false, updated_by: "seed@test.local" });
        expect(a?.planned_start_date?.getTime()).toBe(ms("2026-03-01"));
        expect(await productionOf(RM_B)).toMatchObject({ stage: "IN_PRODUCTION", check_required: true });
        expect(await autoStarts()).toHaveLength(1);
    });

    test("BR15: a WAITING row without an actual start is updated with revision + 1 and keeps its blocker note", async () => {
        const itemA = await itemOf(RM_A);
        await prisma.purchaseTrackingProduction.create({
            data: { po_id: po.id, po_item_id: itemA.id, stage: "WAITING", blocker_note: "Menunggu DP", revision: 3, created_by: "seed@test.local", updated_by: "seed@test.local" },
        });

        await pay();

        expect(await productionOf(RM_A)).toMatchObject({ stage: "IN_PRODUCTION", revision: 4, blocker_note: "Menunggu DP", check_required: true, updated_by: ACTOR, created_by: "seed@test.local" });
        const [change] = await autoStarts();
        expect(change?.before).toMatchObject({ stage: "WAITING", revision: 3 });
        expect(change?.after).toMatchObject({ stage: "IN_PRODUCTION", revision: 4, check_required: true });
    });

    test("D13: a WAITING row that already has an actual finish before the payment date is skipped; the payment still succeeds", async () => {
        const itemA = await itemOf(RM_A);
        await prisma.purchaseTrackingProduction.create({
            data: { po_id: po.id, po_item_id: itemA.id, stage: "WAITING", actual_finish_date: dayOf("2026-02-01"), created_by: "seed@test.local", updated_by: "seed@test.local" },
        });

        const { replayed } = await pay();

        expect(replayed).toBe(false);
        expect(await productionOf(RM_A)).toMatchObject({ stage: "WAITING", revision: 1, check_required: false });
        expect(await autoStarts()).toHaveLength(0);
    });

    test("AC20: a second payment changes no production row", async () => {
        await pay("100");
        const before = await productions();
        const changesBefore = await autoStarts();

        await pay("100");

        expect(await productions()).toEqual(before);
        expect(await autoStarts()).toHaveLength(changesBefore.length);
    });

    test("AC24 and BR20: cancelling the first payment keeps the production rows", async () => {
        const { data } = await pay("100");
        const before = await productions();
        const payment = await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { po_id: po.id } });

        await cancelPurchaseOrderPayment(po.slug, payment.slug, { note: "salah input", expected_version: data.version, idempotency_key: randomUUID() }, system, ACTOR);

        expect(await productions()).toEqual(before);
        expect(await autoStarts()).toHaveLength(1);
    });

    test("BR15 (first ACTIVE payment): after a cancel, a new payment keeps the started rows and starts a still-waiting item", async () => {
        await addItem(RM_B);
        const { data } = await pay("100");
        const payment = await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { po_id: po.id } });
        await cancelPurchaseOrderPayment(po.slug, payment.slug, { note: "salah input", expected_version: data.version, idempotency_key: randomUUID() }, system, ACTOR);
        const startedBefore = await productions();
        const itemC = await addItem(RM_C);
        await prisma.purchaseTrackingProduction.create({ data: { po_id: po.id, po_item_id: itemC.id, stage: "WAITING", created_by: "seed@test.local", updated_by: "seed@test.local" } });

        await pay("100", { paid_on: "2026-03-10" });

        const rows = await productions();
        expect(rows.filter((row) => row.po_item.item_id !== RM_C)).toEqual(startedBefore);
        const c = await productionOf(RM_C);
        expect(c).toMatchObject({ stage: "IN_PRODUCTION", revision: 2, check_required: true });
        expect(c?.actual_start_date?.getTime()).toBe(ms("2026-03-10"));
        const changes = await autoStarts();
        expect(changes).toHaveLength(3);
        expect(changes.filter((row) => row.target_id !== c?.id)).toHaveLength(2);
    });

    test("AC42 and A17: a RECEIVED PO starts nothing", async () => {
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: "RECEIVED" } });

        await pay();

        expect(await productions()).toHaveLength(0);
        expect(await autoStarts()).toHaveLength(0);
    });

    test("A18: an item with net quantity 0 is skipped", async () => {
        await addItem(RM_C, { ordered: 5, cancelled: 5 });

        await pay();

        expect(await productionOf(RM_C)).toBeUndefined();
        expect(await productionOf(RM_A)).toBeDefined();
    });

    test("S11: a replay of the first payment writes no second change row", async () => {
        const key = randomUUID();
        await pay("100", { key });
        const firstRows = await autoStarts();

        const replay = await recordPurchaseOrderPayment(po.slug, { amount: "100", paid_on: dayOf(PAID_ON), term_slug: po.terms[0]!.slug, expected_version: 1, idempotency_key: key }, system, ACTOR);

        expect(replay.replayed).toBe(true);
        expect(await autoStarts()).toHaveLength(firstRows.length);
        expect((await productions())[0]?.revision).toBe(1);
    });

    test("BR30 and D13: one AUTO_START change row per started item, written with the payment actor", async () => {
        await addItem(RM_B);

        await pay();

        const rows = await autoStarts();
        const stored = await productions();
        expect(rows).toHaveLength(2);
        expect(rows.map((row) => row.target_id).sort()).toEqual(stored.map((row) => row.id).sort());
        const payment = await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { po_id: po.id } });
        for (const row of rows) {
            expect(row).toMatchObject({ target: "PRODUCTION", operation: "AUTO_START", actor_id: system.id, created_by: ACTOR, reason: null, before: null });
            expect(row.request_hash).toMatch(/^[0-9a-f]{64}$/);
            expect(row.idempotency_key).toMatch(/^[0-9a-f-]{36}$/);
            expect(row.after).toMatchObject({ stage: "IN_PRODUCTION", check_required: true, revision: 1, planned_start_date: PAID_ON });
            expect(row.response).toEqual(row.after);
        }
        expect(new Set(rows.map((row) => row.idempotency_key)).size).toBe(2);
        expect(payment.slug).toBeTruthy();
    });

    test("D09 and N3: the read statements do not grow with the number of items", async () => {
        const countReads = async (tracked: string[]): Promise<number> => {
            let reads = 0;
            const READ_METHODS = new Set(["findMany", "findFirst", "findUnique", "findUniqueOrThrow", "findFirstOrThrow", "count", "aggregate", "groupBy"]);
            await prisma.$transaction(async (tx) => {
                const counting = new Proxy(tx, {
                    get: (target, property, receiver) => {
                        const value = Reflect.get(target, property, receiver);
                        if (property === "$queryRaw" && typeof value === "function") {
                            return (...args: unknown[]) => { reads += 1; return (value as (...a: unknown[]) => unknown).apply(target, args); };
                        }
                        if (typeof property === "string" && !property.startsWith("$") && typeof value === "object" && value !== null) {
                            return new Proxy(value, {
                                get: (model, method, modelReceiver) => {
                                    const fn = Reflect.get(model, method, modelReceiver);
                                    if (typeof method === "string" && READ_METHODS.has(method) && typeof fn === "function") {
                                        return (...args: unknown[]) => { reads += 1; return (fn as (...a: unknown[]) => unknown).apply(model, args); };
                                    }
                                    return fn;
                                },
                            });
                        }
                        return value;
                    },
                });
                const locked = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { id: true, supplier_id: true, status: true } });
                await startProductionOnFirstPayment(counting, { po: locked, payment: { slug: "pay-x", paid_on: dayOf(PAID_ON) }, actor: { id: system.id, email: ACTOR } });
            });
            expect(tracked.length).toBeGreaterThan(0);
            return reads;
        };

        const one = await countReads([RM_A]);
        await prisma.purchaseTrackingChange.deleteMany({ where: { po_id: po.id } });
        await prisma.purchaseTrackingProductionBatch.deleteMany({ where: { po_id: po.id } });
        await prisma.purchaseTrackingProduction.deleteMany({ where: { po_id: po.id } });
        await addItem(RM_B);
        await addItem(RM_C);
        const three = await countReads([RM_A, RM_B, RM_C]);

        expect(three).toBe(one);
        expect(await productions()).toHaveLength(3);
    });
});

describe("auto-start races (D12, D14, S11)", () => {
    const pays = (key: string, version: number, amount = "100") =>
        recordPurchaseOrderPayment(po.slug, { amount, paid_on: dayOf(PAID_ON), term_slug: po.terms[0]!.slug, expected_version: version, idempotency_key: key }, system, ACTOR);

    test("two identical first-payment requests in parallel: one payment, one start per eligible item, one set of AUTO_START rows", async () => {
        await addItem(RM_B);
        const key = randomUUID();

        const results = await Promise.allSettled(Array.from({ length: 4 }, () => pays(key, po.version)));

        expect(results.every((result) => result.status === "fulfilled")).toBe(true);
        const answers = results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
        expect(answers.filter((answer) => !answer.replayed)).toHaveLength(1);
        expect(await prisma.purchaseOrderPayment.count({ where: { po_id: po.id } })).toBe(1);
        const rows = await productions();
        expect(rows).toHaveLength(2);
        expect(rows.every((row) => row.revision === 1 && row.stage === "IN_PRODUCTION" && row.check_required)).toBe(true);
        expect(await autoStarts()).toHaveLength(2);
    });

    test("two first payments with different keys in parallel: the winner starts production, the loser is stale; its retry starts nothing", async () => {
        await addItem(RM_B);

        const results = await Promise.allSettled([pays(randomUUID(), po.version), pays(randomUUID(), po.version)]);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const loser = results.find((result) => result.status === "rejected");
        expect(loser).toMatchObject({ reason: { statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION" } });
        expect(await autoStarts()).toHaveLength(2);

        await pays(randomUUID(), await currentVersion());

        expect(await prisma.purchaseOrderPayment.count({ where: { po_id: po.id } })).toBe(2);
        const rows = await productions();
        expect(rows.map((row) => row.revision)).toEqual([1, 1]);
        expect(await autoStarts()).toHaveLength(2);
    });
});
