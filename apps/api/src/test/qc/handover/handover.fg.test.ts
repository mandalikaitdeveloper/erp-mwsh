import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import * as handoverService from "../../../modules/application/qc/handover/handover.service.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { balanceOf, cleanupQcIncoming, jakartaDate, jakartaPeriod, LOCAL_PURCHASE_KEYS, seedKtContext, staffActor } from "../incoming/incoming.fixture.js";
import { receiveAndCount } from "../qc-flow.fixture.js";

// README handover-to-fg BR4, BR5, BR7, BR8: a handover of FG lots posts the paired FG stock.
beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

const KEYS = [
    PERMISSIONS.qc.handoverRead, PERMISSIONS.qc.handoverWrite, PERMISSIONS.qc.handoverSubmit, PERMISSIONS.qc.handoverApproveQc,
    PERMISSIONS.qc.handoverApproveRm, PERMISSIONS.qc.handoverReceive, PERMISSIONS.qc.handoverReverse, ...LOCAL_PURCHASE_KEYS,
];
const maker = staffActor(KEYS, "33333333-0000-0000-0000-000000000011", "fg-maker@test.local");
const qcHead = staffActor(KEYS, "33333333-0000-0000-0000-000000000012", "fg-qc-head@test.local");
const rmHead = staffActor(KEYS, "33333333-0000-0000-0000-000000000013", "fg-rm-head@test.local");

const fgBalance = async (fgId: string, locationId: string): Promise<number | null> => {
    const row = await prisma.fGStock.findUnique({
        where: { fg_stock_period_unique: { fg_id: fgId, location_id: locationId, stock_condition: "GOOD", period_month: jakartaPeriod() } },
        select: { qty: true },
    });
    return row ? Number(row.qty) : null;
};

const seedApproved = async (decision: { good: number; reject: number }, qty: number) => {
    const ctx = await seedKtContext({ ordered: [100] });
    const counted = await receiveAndCount(ctx, 100, decision);
    const draft = (await handoverService.create({
        source_warehouse_slug: ctx.qcWarehouse.slug, destination_warehouse_slug: ctx.destination.slug, occurred_on: jakartaDate(),
        idempotency_key: crypto.randomUUID(), items: [{ lot_slug: counted.lotSlug, expected_lot_version: 3, qty }],
    }, maker)).handover;
    const pending = (await handoverService.submit(draft.slug, { expected_version: 1, idempotency_key: crypto.randomUUID() }, maker)).handover;
    const qc = (await handoverService.approveQc(draft.slug, { expected_version: pending.version, expected_revision: 1, idempotency_key: crypto.randomUUID() }, qcHead)).handover;
    const approved = (await handoverService.approveRm(draft.slug, { expected_version: qc.version, expected_revision: 1, idempotency_key: crypto.randomUUID() }, rmHead)).handover;
    return { ctx, counted, approved, draft };
};
const receive = (handover: { slug: string; version: number; revision: number }) =>
    handoverService.receive(handover.slug, {
        expected_version: handover.version, expected_revision: handover.revision,
        idempotency_key: crypto.randomUUID(), surrendered_by_user_slug: TEST_STAFF_ID,
    }, rmHead);

describe("Handover of Kertas Tester to an FG warehouse", () => {
    test("BR4: create stores kind FG and the items show the paired FG", async () => {
        const { draft, approved } = await seedApproved({ good: 90, reject: 10 }, 90);
        expect(draft.destination_kind).toBe("FG");
        expect(approved.destination_kind).toBe("FG");
        const detail = await handoverService.detail(draft.slug, maker);
        expect(detail.items?.[0]?.fg).toMatchObject({ name: "KT FG 0" });
        expect((await prisma.qCHandover.findUniqueOrThrow({ where: { slug: draft.slug } })).destination_kind).toBe("FG");
    });

    test("AC3: receive posts RM GOOD −90 in QC and FG GOOD +90 at the FG warehouse, stores fg_id, and no RM at the FG warehouse", async () => {
        const { ctx, approved } = await seedApproved({ good: 90, reject: 10 }, 90);
        await receive(approved);
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "GOOD", jakartaPeriod())).toBe(0);
        expect(await fgBalance(ctx.fgIds[0]!, ctx.destination.id)).toBe(90);
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.destination.id, "GOOD", jakartaPeriod())).toBeNull();
        const item = await prisma.qCHandoverItem.findFirstOrThrow({ where: { handover: { slug: approved.slug } } });
        expect(item.fg_id).toBe(ctx.fgIds[0]!);
    });

    test("AC3, D09: receive of a handover with several lots stores fg_id on every item", async () => {
        const ctx = await seedKtContext({ ordered: [100] });
        const first = await receiveAndCount(ctx, 40, { good: 40 });
        const second = await receiveAndCount(ctx, 30, { good: 30 });
        const draft = (await handoverService.create({
            source_warehouse_slug: ctx.qcWarehouse.slug, destination_warehouse_slug: ctx.destination.slug, occurred_on: jakartaDate(),
            idempotency_key: crypto.randomUUID(),
            items: [
                { lot_slug: first.lotSlug, expected_lot_version: 3, qty: 40 },
                { lot_slug: second.lotSlug, expected_lot_version: 3, qty: 30 },
            ],
        }, maker)).handover;
        const pending = (await handoverService.submit(draft.slug, { expected_version: 1, idempotency_key: crypto.randomUUID() }, maker)).handover;
        const qc = (await handoverService.approveQc(draft.slug, { expected_version: pending.version, expected_revision: 1, idempotency_key: crypto.randomUUID() }, qcHead)).handover;
        const approved = (await handoverService.approveRm(draft.slug, { expected_version: qc.version, expected_revision: 1, idempotency_key: crypto.randomUUID() }, rmHead)).handover;
        await receive(approved);
        const items = await prisma.qCHandoverItem.findMany({ where: { handover: { slug: approved.slug } }, select: { fg_id: true } });
        expect(items).toHaveLength(2);
        expect(items.map((item) => item.fg_id)).toEqual([ctx.fgIds[0]!, ctx.fgIds[0]!]);
        expect(await fgBalance(ctx.fgIds[0]!, ctx.destination.id)).toBe(70);
    });

    test("AC4, AB6: reverse posts the stored FG back even after the pair and the warehouse type change", async () => {
        const { ctx, approved } = await seedApproved({ good: 90, reject: 10 }, 90);
        const { handover: received } = await receive(approved);
        await prisma.rawMaterial.update({ where: { id: ctx.po.rm_ids[0]! }, data: { paired_fg_id: null } });
        await prisma.warehouse.update({ where: { id: ctx.destination.id }, data: { type: ["FINISH_GOODS", "RAW_MATERIAL"] } });
        await handoverService.reverse(received.slug, {
            expected_version: received.version, idempotency_key: crypto.randomUUID(), reason: "Salah kirim", physical_return_confirmed: true,
        }, rmHead);
        expect(await fgBalance(ctx.fgIds[0]!, ctx.destination.id)).toBe(0);
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "GOOD", jakartaPeriod())).toBe(90);
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.destination.id, "GOOD", jakartaPeriod())).toBeNull();
    });

    test("AB4: reverse after the FG was issued answers 400 STOCK_INSUFFICIENT and posts nothing", async () => {
        const { ctx, approved } = await seedApproved({ good: 90, reject: 10 }, 90);
        const { handover: received } = await receive(approved);
        await prisma.fGStock.update({
            where: { fg_stock_period_unique: { fg_id: ctx.fgIds[0]!, location_id: ctx.destination.id, stock_condition: "GOOD", period_month: jakartaPeriod() } },
            data: { qty: 10 },
        });
        await expect(handoverService.reverse(received.slug, {
            expected_version: received.version, idempotency_key: crypto.randomUUID(), reason: "Salah kirim", physical_return_confirmed: true,
        }, rmHead)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "GOOD", jakartaPeriod())).toBe(0);
    });

    test("AB5: a pair removed before the receive answers 409 HANDOVER_FG_PAIR_INVALID and posts nothing", async () => {
        const { ctx, approved } = await seedApproved({ good: 90, reject: 10 }, 90);
        await prisma.rawMaterial.update({ where: { id: ctx.po.rm_ids[0]! }, data: { paired_fg_id: null } });
        await expect(receive(approved)).rejects.toMatchObject({ statusCode: 409, code: "HANDOVER_FG_PAIR_INVALID" });
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "GOOD", jakartaPeriod())).toBe(90);
    });

    test("AB8: a warehouse type change between create and receive still posts FG", async () => {
        const { ctx, approved } = await seedApproved({ good: 90, reject: 10 }, 90);
        await prisma.warehouse.update({ where: { id: ctx.destination.id }, data: { type: ["FINISH_GOODS", "RAW_MATERIAL"] } });
        await receive(approved);
        expect(await fgBalance(ctx.fgIds[0]!, ctx.destination.id)).toBe(90);
    });

    test("BR6: a fractional handover qty for an FG lot answers 422 QC_FG_QTY_NOT_WHOLE", async () => {
        const ctx = await seedKtContext({ ordered: [100] });
        const counted = await receiveAndCount(ctx, 100, { good: 90, reject: 10 });
        await expect(handoverService.create({
            source_warehouse_slug: ctx.qcWarehouse.slug, destination_warehouse_slug: ctx.destination.slug, occurred_on: jakartaDate(),
            idempotency_key: crypto.randomUUID(), items: [{ lot_slug: counted.lotSlug, expected_lot_version: 3, qty: 10.5 }],
        }, maker)).rejects.toMatchObject({ statusCode: 422, code: "QC_FG_QTY_NOT_WHOLE" });
    });
});
