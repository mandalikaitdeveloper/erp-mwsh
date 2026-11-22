import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { Client } from "pg";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as handoverService from "../../../modules/application/qc/handover/handover.service.js";
import { TEST_STAFF_ID } from "../../setup.js";
import {
    balanceOf, cleanupQcIncoming, jakartaDate, jakartaPeriod, LOCAL_PURCHASE_KEYS, QC_WAREHOUSE_PREFIX, seedKtContext, seedQcContext, staffActor,
} from "../incoming/incoming.fixture.js";
import { lotState, receiveAndCount, seedCountedLot, type CountedLot } from "../qc-flow.fixture.js";

// Purchase receipt flow BR7, BR8, BR12, Q9: QC picks the handover destination; the PO and the lot no longer pin it.
beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

const KEYS = [
    PERMISSIONS.qc.handoverRead, PERMISSIONS.qc.handoverWrite, PERMISSIONS.qc.handoverSubmit, PERMISSIONS.qc.handoverApproveQc,
    PERMISSIONS.qc.handoverApproveRm, PERMISSIONS.qc.handoverReceive, ...LOCAL_PURCHASE_KEYS,
];
const maker = staffActor(KEYS, "33333333-0000-0000-0000-000000000021", "dest-maker@test.local");
const qcHead = staffActor(KEYS, "33333333-0000-0000-0000-000000000022", "dest-qc-head@test.local");
const rmHead = staffActor(KEYS, "33333333-0000-0000-0000-000000000023", "dest-rm-head@test.local");

const seedWarehouse = async (kind: "RM" | "FG") => {
    const tag = crypto.randomUUID().slice(0, 8);
    return prisma.warehouse.create({
        data: { slug: `${QC_WAREHOUSE_PREFIX}${kind.toLowerCase()}-${tag}`, name: `${kind} ${tag}`, type: kind === "RM" ? ["RAW_MATERIAL"] : ["FINISH_GOODS"], updated_by: "qc-fixture@test.local" },
        select: { id: true, slug: true },
    });
};
const draftInput = (lot: { ctx: { qcWarehouse: { slug: string } }; lotSlug: string }, destination: string, qty: number, version = 3) => ({
    source_warehouse_slug: lot.ctx.qcWarehouse.slug, destination_warehouse_slug: destination, occurred_on: jakartaDate(),
    idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.lotSlug, expected_lot_version: version, qty }],
});
const storedDestination = async (slug: string) =>
    (await prisma.qCHandover.findUniqueOrThrow({ where: { slug }, select: { destination_warehouse_id: true, destination_kind: true } }));

describe("Handover destination picked by QC (BR7, AC12)", () => {
    test("AC12: QC hands 550 GOOD to an RM warehouse that differs from the stored lot destination", async () => {
        const lot = await seedCountedLot({ qty: 550, good: 550 });
        const produksi = await seedWarehouse("RM");
        const draft = (await handoverService.create(draftInput(lot, produksi.slug, 550), maker)).handover;
        const pending = (await handoverService.submit(draft.slug, { expected_version: 1, idempotency_key: crypto.randomUUID() }, maker)).handover;
        const qc = (await handoverService.approveQc(draft.slug, { expected_version: pending.version, expected_revision: 1, idempotency_key: crypto.randomUUID() }, qcHead)).handover;
        const approved = (await handoverService.approveRm(draft.slug, { expected_version: qc.version, expected_revision: 1, idempotency_key: crypto.randomUUID() }, rmHead)).handover;
        await handoverService.receive(draft.slug, {
            expected_version: approved.version, expected_revision: approved.revision, idempotency_key: crypto.randomUUID(), surrendered_by_user_slug: TEST_STAFF_ID,
        }, rmHead);

        expect(draft.destination_warehouse.slug).toBe(produksi.slug);
        expect(draft.destination_kind).toBe("RM");
        expect(await balanceOf(lot.ctx.po.rm_ids[0]!, produksi.id, "GOOD", jakartaPeriod())).toBe(550);
        expect(await balanceOf(lot.ctx.po.rm_ids[0]!, lot.ctx.destination.id, "GOOD", jakartaPeriod())).toBeNull();
        const stored = await prisma.qCLot.findUniqueOrThrow({ where: { slug: lot.lotSlug }, select: { destination_warehouse_id: true } });
        expect(stored.destination_warehouse_id).toBe(lot.ctx.destination.id);
    });

    test("a lot without a destination accepts any allowed RM destination", async () => {
        const lot = await seedCountedLot({ qty: 40, good: 40 });
        await prisma.qCLot.update({ where: { slug: lot.lotSlug }, data: { destination_warehouse_id: null } });
        await prisma.qCIncoming.update({ where: { slug: lot.incoming.slug }, data: { destination_warehouse_id: null, destination_kind: null } });
        const produksi = await seedWarehouse("RM");

        const { handover } = await handoverService.create(draftInput(lot, produksi.slug, 40), maker);

        expect(handover.destination_warehouse.slug).toBe(produksi.slug);
        expect(handover.destination_kind).toBe("RM");
    });

    test("Q9: the destination a pre-release lot stored is a default; revise changes it", async () => {
        const lot = await seedCountedLot({ qty: 30, good: 30 });
        const other = await seedWarehouse("RM");
        const draft = (await handoverService.create(draftInput(lot, lot.ctx.destination.slug, 30), maker)).handover;

        const revised = (await handoverService.revise(draft.slug, { expected_version: 1, idempotency_key: crypto.randomUUID(), destination_warehouse_slug: other.slug }, maker)).handover;

        expect(draft.destination_warehouse.slug).toBe(lot.ctx.destination.slug);
        expect(revised.destination_warehouse.slug).toBe(other.slug);
        expect((await storedDestination(draft.slug)).destination_warehouse_id).toBe(other.id);
        expect(await lotState(lot.lotSlug)).toMatchObject({ allocated: 30 });
    });

    test("BR12: a handover created before the release keeps its destination when a revise sends none", async () => {
        const lot = await seedCountedLot({ qty: 30, good: 30 });
        const moved = await seedWarehouse("RM");
        const draft = (await handoverService.create(draftInput(lot, lot.ctx.destination.slug, 20), maker)).handover;
        await prisma.qCLot.update({ where: { slug: lot.lotSlug }, data: { destination_warehouse_id: moved.id } });

        const revised = (await handoverService.revise(draft.slug, {
            expected_version: 1, idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.lotSlug, expected_lot_version: 4, qty: 25 }],
        }, maker)).handover;

        expect(revised.destination_warehouse.slug).toBe(lot.ctx.destination.slug);
        expect(revised.summary).toMatchObject({ total_qty: 25 });
    });

    test("a request with a destination is the only way to create: the route answers 422 without one", async () => {
        const lot = await seedCountedLot({ qty: 20, good: 20 });
        const token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: KEYS, is_system: false, email: "staff@test.local" });
        const { destination_warehouse_slug: _omitted, ...withoutDestination } = draftInput(lot, lot.ctx.destination.slug, 10);

        const response = await app.request("/api/app/qc/handover", {
            method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(withoutDestination),
        });

        expect(response.status).toBe(422);
        expect(await prisma.qCHandover.count()).toBe(0);
    });
});

describe("Handover FG destination only for Kertas Tester with a pair (BR8, AC13, AB4)", () => {
    const expectRefused = async (lot: CountedLot, destination: string, code: string) => {
        await expect(handoverService.create(draftInput(lot, destination, 10), maker)).rejects.toMatchObject({ statusCode: 422, code });
        expect(await prisma.qCHandover.count()).toBe(0);
        expect(await lotState(lot.lotSlug)).toMatchObject({ allocated: 0, version: 3 });
        expect(await balanceOf(lot.ctx.po.rm_ids[0]!, lot.ctx.qcWarehouse.id, "GOOD", jakartaPeriod())).toBe(20);
    };

    test("AC13, AB4: an FG warehouse for a non-tester lot answers 422 HANDOVER_DESTINATION_FG_ITEM", async () => {
        const lot = await seedCountedLot({ qty: 20, good: 20 });
        const fg = await seedWarehouse("FG");
        await expectRefused(lot, fg.slug, "HANDOVER_DESTINATION_FG_ITEM");
    });

    test("AB4: a QC_INCOMING warehouse as destination answers 422 HANDOVER_DESTINATION_INVALID", async () => {
        const lot = await seedCountedLot({ qty: 20, good: 20 });
        const otherQc = await seedWarehouse("RM");
        await prisma.warehouse.update({ where: { id: otherQc.id }, data: { stock_role: "QC_INCOMING" } });
        await expectRefused(lot, otherQc.slug, "HANDOVER_DESTINATION_INVALID");
    });

    test("AB4: a tester whose pair was removed answers 422 for an FG warehouse", async () => {
        const ctx = await seedKtContext({ ordered: [20] });
        const counted = await receiveAndCount(ctx, 20, { good: 20 });
        const lot = { ctx, ...counted } as CountedLot;
        const fg = await seedWarehouse("FG");
        await prisma.rawMaterial.update({ where: { id: ctx.po.rm_ids[0]! }, data: { paired_fg_id: null } });
        await expectRefused(lot, fg.slug, "HANDOVER_DESTINATION_FG_ITEM");
    });

    test("a mixed document of a paired tester lot and a non-tester lot answers 422 for an FG warehouse", async () => {
        const kt = await seedKtContext({ ordered: [20] });
        const ktLot = await receiveAndCount(kt, 20, { good: 20 });
        // A plain lot in the same QC warehouse, so one document can carry both lots.
        const plain = { ...(await seedQcContext({ ordered: [20] })), qcWarehouse: kt.qcWarehouse };
        const plainLot = await receiveAndCount(plain, 20, { good: 20 });
        const fg = await seedWarehouse("FG");

        await expect(handoverService.create({
            source_warehouse_slug: kt.qcWarehouse.slug, destination_warehouse_slug: fg.slug, occurred_on: jakartaDate(), idempotency_key: crypto.randomUUID(),
            items: [{ lot_slug: ktLot.lotSlug, expected_lot_version: 3, qty: 10 }, { lot_slug: plainLot.lotSlug, expected_lot_version: 3, qty: 10 }],
        }, maker)).rejects.toMatchObject({ statusCode: 422, code: "HANDOVER_DESTINATION_FG_ITEM" });
        expect(await prisma.qCHandover.count()).toBe(0);
    });

    test("AC13: every lot a paired Kertas Tester is accepted for an FG warehouse the lot never stored", async () => {
        const ctx = await seedKtContext({ ordered: [20] });
        const counted = await receiveAndCount(ctx, 20, { good: 20 });
        const otherFg = await seedWarehouse("FG");

        const { handover } = await handoverService.create(draftInput({ ctx, ...counted }, otherFg.slug, 10), maker);

        expect(handover.destination_warehouse.slug).toBe(otherFg.slug);
        expect(handover.destination_kind).toBe("FG");
    });

    test("a paired tester may also go to an RM warehouse", async () => {
        const ctx = await seedKtContext({ ordered: [20] });
        const counted = await receiveAndCount(ctx, 20, { good: 20 });
        const rm = await seedWarehouse("RM");

        const { handover } = await handoverService.create(draftInput({ ctx, ...counted }, rm.slug, 10), maker);

        expect(handover.destination_kind).toBe("RM");
    });

    test("T07: a held unpair makes create to an FG warehouse wait, then answer 422 (the pair check locks the RM row)", async () => {
        const ctx = await seedKtContext({ ordered: [20] });
        const counted = await receiveAndCount(ctx, 20, { good: 20 });
        const fg = await seedWarehouse("FG");
        const holder = new Client({ connectionString: process.env.DATABASE_URL });
        await holder.connect();
        let committed = false;
        try {
            await holder.query("BEGIN");
            await holder.query("UPDATE raw_materials SET paired_fg_id = NULL WHERE id = $1", [ctx.po.rm_ids[0]!]);
            const outcome = handoverService.create(draftInput({ ctx, ...counted }, fg.slug, 10), maker).then(
                () => ({ ok: true as const }),
                (error: unknown) => ({ ok: false as const, error }),
            );
            let waited = false;
            for (let attempt = 0; attempt < 150 && !waited; attempt += 1) {
                const rows = await holder.query<{ n: number }>("SELECT COUNT(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'");
                waited = (rows.rows[0]?.n ?? 0) >= 1;
                if (!waited) await Bun.sleep(20);
            }
            await holder.query("COMMIT");
            committed = true;

            expect(waited).toBe(true);
            expect(await outcome).toMatchObject({ ok: false, error: { statusCode: 422, code: "HANDOVER_DESTINATION_FG_ITEM" } });
            expect(await prisma.qCHandover.count()).toBe(0);
        } finally {
            if (!committed) await holder.query("ROLLBACK");
            await holder.end();
        }
    });

    test("revise to an FG warehouse is checked the same way (AB4)", async () => {
        const lot = await seedCountedLot({ qty: 20, good: 20 });
        const draft = (await handoverService.create(draftInput(lot, lot.ctx.destination.slug, 10), maker)).handover;
        const fg = await seedWarehouse("FG");

        await expect(handoverService.revise(draft.slug, { expected_version: 1, idempotency_key: crypto.randomUUID(), destination_warehouse_slug: fg.slug }, maker))
            .rejects.toMatchObject({ statusCode: 422, code: "HANDOVER_DESTINATION_FG_ITEM" });
        expect((await storedDestination(draft.slug)).destination_warehouse_id).toBe(lot.ctx.destination.id);
    });
});
