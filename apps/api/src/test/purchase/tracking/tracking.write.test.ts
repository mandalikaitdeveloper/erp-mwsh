import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { loadSupplierCoverage } from "../../../lib/purchase-coverage/coverage.js";
import type {
    RequestPurchaseTrackingProductionDTO,
    RequestPurchaseTrackingShipmentCreateDTO,
    RequestPurchaseTrackingShipmentUpdateDTO,
} from "../../../modules/application/purchase/tracking/tracking.schema.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import type { RequestUser } from "../../../types/index.js";
import {
    TRACKING_PERMS,
    TRACKING_READER,
    TRACKING_WRITER,
    cleanupTracking,
    day,
    readAsItemPo,
    seedItemTrackingPo,
    seedProduction,
    seedShipment,
    seedTrackingPo as seedOldRowPo,
    trackingActor,
    type TrackingPoCommon as TrackingPoFixture,
} from "./tracking.fixture.js";
import { cleanupShipping, createShipmentDoc, updateShipmentDoc } from "./tracking.shipping.fixture.js";
import { trackingCapabilities } from "../../../modules/application/purchase/tracking/tracking.shared.js";

// Two PO flavors (S4-1 T13): the production and remark writes use item POs (BR3 hides an old-row PO from them); the shipment
// save of the old QC flow is the only shipment path in S4-1 (BR22 refuses an item PO), so the shipment suites below seed old rows.
// A `describe` of shipment saves sets the flavor in its own `beforeEach`.
let seedFlavor: "item" | "old" = "item";
const seedTrackingPo = (input: Parameters<typeof seedOldRowPo>[0]): Promise<TrackingPoFixture> => (seedFlavor === "item" ? seedItemTrackingPo(input) : seedOldRowPo(input));
beforeEach(() => { seedFlavor = "item"; });
const oldRowShipments = () => beforeEach(() => { seedFlavor = "old"; });

/** The shipped quantities of one PO item without the detail read: the detail hides an old-row PO (BR3). */
const quantitiesOf = async (po: TrackingPoFixture, index = 0) => {
    const item = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: po.po_item_ids[index]! } });
    const shipped = Number((await prisma.purchaseTrackingShipmentItem.aggregate({ _sum: { quantity: true }, where: { po_item_id: item.id, shipment: { shipped_on: { not: null } } } }))._sum.quantity ?? 0);
    const net = Number(item.ordered_qty.minus(item.cancelled_qty));
    return { net_ordered_qty: net, shipped_qty: shipped, excess_shipped_qty: Math.max(shipped - net, 0) };
};

// bun test --serial src/test/purchase/tracking/tracking.write.test.ts
// Covers AC2–AC3, AC11–AC13, AC18–AC19, AC21–AC24, AC28–AC30, AC32–AC34, AC38, AC41–AC42 and AB1–AB3, AB6–AB7 (T8).
const NOW = new Date("2026-01-12T05:00:00.000Z");

// The system sets the production start and the ship date to today (BR35). The clock stands at 2026-01-02 (Asia/Jakarta),
// the date that the production and shipment cases of this file expect.
beforeEach(() => setSystemTime(new Date("2026-01-02T05:00:00.000Z")));
afterEach(() => setSystemTime());
beforeEach(cleanupTracking);
afterEach(cleanupTracking);
afterEach(cleanupShipping);

const key = (): string => crypto.randomUUID();
const WRITER = TRACKING_WRITER;

const production = (over: Partial<RequestPurchaseTrackingProductionDTO> = {}): RequestPurchaseTrackingProductionDTO => ({
    idempotency_key: key(),
    expected_revision: 0,
    stage: "IN_PRODUCTION",
    ...over,
});

const createBody = (
    po: TrackingPoFixture,
    items: Array<{ index: number; qty: number }>,
    over: Partial<RequestPurchaseTrackingShipmentCreateDTO> = {},
): RequestPurchaseTrackingShipmentCreateDTO => ({
    idempotency_key: key(),
    transport_method: "SEA",
    items: items.map((item) => ({ po_item_slug: po.po_item_slugs[item.index]!, quantity: item.qty })),
    ...over,
});

const update = (revision: number, over: Partial<RequestPurchaseTrackingShipmentUpdateDTO> = {}): RequestPurchaseTrackingShipmentUpdateDTO => ({
    idempotency_key: key(),
    expected_revision: revision,
    ...over,
});

const changes = (poId: string) => prisma.purchaseTrackingChange.findMany({ where: { po_id: poId }, orderBy: [{ created_at: "asc" }, { id: "asc" }] });
const poVersion = async (poId: string): Promise<number> => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: poId }, select: { version: true } })).version;
const status = (statusCode: number, code?: string) => (code ? { statusCode, code } : { statusCode });

describe("production: SET /:poSlug/items/:poItemSlug/production", () => {
    test("AC18 and AC21: the same three stages are offered in every PO category and the tracker shows the entry", async () => {
        for (const category of ["IMPORT", "LOCAL", "FRAGRANCE"] as const) {
            const po = await seedTrackingPo({ quantities: [100], category });
            for (const [index, stage] of (["WAITING", "IN_PRODUCTION", "READY_TO_SHIP"] as const).entries()) {
                const result = await trackingService.setProduction(po.po_slug, po.po_item_slugs[0]!, production({ stage, expected_revision: index }), WRITER);
                expect(result.replayed).toBe(false);
                expect(result.production).toMatchObject({ po_item_slug: po.po_item_slugs[0], stage, revision: index + 1, updated_by: WRITER.email });
            }
            const detail = await trackingService.detail(po.po_slug, WRITER, NOW);
            expect(detail.items[0]?.production).toMatchObject({ stage: "READY_TO_SHIP", revision: 3 });
        }
    });

    test("AC41: a revised production date and a blocker note are recorded with the previous values in the journal", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const item = po.po_item_slugs[0]!;
        await trackingService.setProduction(po.po_slug, item, production({ production_days: 18 }), WRITER);

        const result = await trackingService.setProduction(po.po_slug, item, production({
            expected_revision: 1, production_days: 39, blocker_note: "Menunggu bahan baku",
        }), WRITER);

        expect(result.production).toMatchObject({
            revision: 2, planned_finish_date: day("2026-02-10"), blocker_note: "Menunggu bahan baku",
        });
        // Identify each event by the revision it stored, never by timestamp or random id order (equal timestamps swap them).
        const journal = await changes(po.po_id);
        const byRevision = (revision: number) => journal.find((row) => (row.after as { revision?: number }).revision === revision);
        const first = byRevision(1);
        const second = byRevision(2);
        expect(journal).toHaveLength(2);
        expect(first).toMatchObject({ target: "PRODUCTION", operation: "SET", before: null, created_by: WRITER.email, actor_id: WRITER.id });
        expect(second).toMatchObject({
            target: "PRODUCTION", operation: "SET", before: expect.objectContaining({ planned_finish_date: "2026-01-20", revision: 1 }),
            after: expect.objectContaining({ planned_finish_date: "2026-02-10", blocker_note: "Menunggu bahan baku", revision: 2 }),
        });
        expect(second?.target_id).toBe((await prisma.purchaseTrackingProduction.findFirstOrThrow({ where: { po_id: po.po_id } })).id);
    });

    test("BR21: saving production with no change keeps the revision and writes no change row", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const item = po.po_item_slugs[0]!;
        const body = { production_days: 18, blocker_note: "Tunda" };
        const first = await trackingService.setProduction(po.po_slug, item, production(body), WRITER);

        const again = await trackingService.setProduction(po.po_slug, item, production({ ...body, expected_revision: 1, blocker_note: "  Tunda " }), WRITER);

        expect(again.production).toEqual(first.production);
        expect(again.production.revision).toBe(1);
        expect(await changes(po.po_id)).toHaveLength(1);
        expect((await prisma.purchaseTrackingProduction.findFirstOrThrow({ where: { po_id: po.po_id } })).revision).toBe(1);
        // A stale revision still wins over the no-op.
        await expect(trackingService.setProduction(po.po_slug, item, production({ ...body, expected_revision: 0 }), WRITER)).rejects.toMatchObject(status(409, "STALE_VERSION"));
    });

    test("Q8: a no-op save reserves no idempotency key", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const item = po.po_item_slugs[0]!;
        const body = { production_days: 18, blocker_note: "Tunda" };
        const first = await trackingService.setProduction(po.po_slug, item, production({ ...body, idempotency_key: key() }), WRITER);
        expect(first.production.revision).toBe(1);

        const k2 = key();
        const noop = await trackingService.setProduction(po.po_slug, item, production({ ...body, expected_revision: 1, idempotency_key: k2 }), WRITER);
        expect(noop.production).toEqual(first.production);
        expect(await changes(po.po_id)).toHaveLength(1);

        // The same key and body again runs every check again and still returns the current record.
        const retry = await trackingService.setProduction(po.po_slug, item, production({ ...body, expected_revision: 1, idempotency_key: k2 }), WRITER);
        expect(retry.production).toEqual(first.production);
        expect(await changes(po.po_id)).toHaveLength(1);

        // The key was never reserved, so a changed body with the same key is a new request, not IDEMPOTENCY_CONFLICT.
        const changed = production({ ...body, blocker_note: "Bahan datang", expected_revision: 1, idempotency_key: k2 });
        const applied = await trackingService.setProduction(po.po_slug, item, changed, WRITER);
        expect(applied.replayed).toBe(false);
        expect(applied.production).toMatchObject({ revision: 2, blocker_note: "Bahan datang" });
        expect(await changes(po.po_id)).toHaveLength(2);

        // Now the key is reserved: the replay returns the stored result and writes nothing.
        const replay = await trackingService.setProduction(po.po_slug, item, changed, WRITER);
        expect(replay.replayed).toBe(true);
        expect(replay.production.revision).toBe(2);
        expect(await changes(po.po_id)).toHaveLength(2);
    });

    test("Q8: retrying a no-op key after another change answers STALE_VERSION and writes nothing", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const item = po.po_item_slugs[0]!;
        const body = { production_days: 18, blocker_note: "Tunda" };
        await trackingService.setProduction(po.po_slug, item, production(body), WRITER);

        const noop = production({ ...body, expected_revision: 1 });
        await trackingService.setProduction(po.po_slug, item, noop, WRITER);
        expect(await changes(po.po_id)).toHaveLength(1);

        // Another request changes the record: revision 1 becomes 2.
        await trackingService.setProduction(po.po_slug, item, production({ ...body, blocker_note: "Bahan datang", expected_revision: 1 }), WRITER);
        expect(await changes(po.po_id)).toHaveLength(2);

        // The retry of the no-op key with its original body is now stale.
        await expect(trackingService.setProduction(po.po_slug, item, noop, WRITER)).rejects.toMatchObject(status(409, "STALE_VERSION"));
        expect(await changes(po.po_id)).toHaveLength(2);
        expect((await prisma.purchaseTrackingProduction.findFirstOrThrow({ where: { po_id: po.po_id } })).revision).toBe(2);
    });

    test("PUT replaces the record: omitted optional fields become empty", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const item = po.po_item_slugs[0]!;
        await trackingService.setProduction(po.po_slug, item, production({ production_days: 18, blocker_note: "Tunda" }), WRITER);

        const result = await trackingService.setProduction(po.po_slug, item, production({ expected_revision: 1, stage: "READY_TO_SHIP" }), WRITER);

        expect(result.production).toMatchObject({ stage: "READY_TO_SHIP", planned_finish_date: null, blocker_note: null });
    });

    test("AB2: a stale revision answers 409 STALE_VERSION and keeps the latest values", async () => {
        const po = await seedTrackingPo({ quantities: [100, 100] });
        const item = po.po_item_slugs[0]!;
        await trackingService.setProduction(po.po_slug, item, production({ stage: "WAITING" }), WRITER);
        await trackingService.setProduction(po.po_slug, item, production({ expected_revision: 1, stage: "IN_PRODUCTION" }), WRITER);

        await expect(trackingService.setProduction(po.po_slug, item, production({ expected_revision: 1, stage: "READY_TO_SHIP" }), WRITER))
            .rejects.toMatchObject(status(409, "STALE_VERSION"));
        // The initial marker 0 is stale once the record exists.
        await expect(trackingService.setProduction(po.po_slug, item, production({ expected_revision: 0 }), WRITER))
            .rejects.toMatchObject(status(409, "STALE_VERSION"));

        expect(await prisma.purchaseTrackingProduction.findFirstOrThrow({ where: { po_id: po.po_id } })).toMatchObject({ stage: "IN_PRODUCTION", revision: 2 });
        expect(await changes(po.po_id)).toHaveLength(2);
        // A revision above 0 for a record that does not exist yet is stale too.
        await expect(trackingService.setProduction(po.po_slug, po.po_item_slugs[1]!, production({ expected_revision: 5 }), WRITER))
            .rejects.toMatchObject(status(409, "STALE_VERSION"));
    });

    test("AB2: two authorized actors with one revision give one winner and one STALE_VERSION; the store and the journal match the winner", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const item = po.po_item_slugs[0]!;
        await trackingService.setProduction(po.po_slug, item, production({ stage: "WAITING" }), WRITER);
        const actorA = trackingActor(WRITER.perms, "writer-a");
        const actorB = trackingActor(WRITER.perms, "writer-b");
        const attempt = (actor: RequestUser, stage: "IN_PRODUCTION" | "READY_TO_SHIP") =>
            trackingService.setProduction(po.po_slug, item, production({ expected_revision: 1, stage }), actor).then(
                (result) => ({ ok: true as const, actor, stage, result }),
                (error: { statusCode?: number; code?: string }) => ({ ok: false as const, actor, stage, status: error.statusCode, code: error.code }),
            );

        const outcomes = await Promise.all([attempt(actorA, "IN_PRODUCTION"), attempt(actorB, "READY_TO_SHIP")]);

        const winners = outcomes.filter((outcome) => outcome.ok);
        const losers = outcomes.filter((outcome) => !outcome.ok);
        expect([winners.length, losers.length]).toEqual([1, 1]);
        expect(losers[0]).toMatchObject({ status: 409, code: "STALE_VERSION" });
        const winner = winners[0]!;
        const stored = await prisma.purchaseTrackingProduction.findFirstOrThrow({ where: { po_id: po.po_id } });
        expect(stored).toMatchObject({ revision: 2, stage: winner.stage, updated_by: winner.actor.email });
        const journal = await changes(po.po_id);
        expect(journal).toHaveLength(2);
        const raced = journal.find((row) => row.actor_id === winner.actor.id);
        expect(raced).toMatchObject({ operation: "SET", after: expect.objectContaining({ stage: winner.stage, revision: 2 }) });
        expect(journal.filter((row) => row.actor_id === losers[0]!.actor.id)).toHaveLength(0);
    });

    test("D12 and D14: two parallel first saves of one row (same actor, revision 0, other stages) give one 200, one STALE_VERSION, one SET row", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const item = po.po_item_slugs[0]!;
        const attempt = (stage: "IN_PRODUCTION" | "READY_TO_SHIP") =>
            trackingService.setProduction(po.po_slug, item, production({ expected_revision: 0, stage, production_days: 18 }), WRITER).then(
                () => ({ ok: true as const, stage }),
                (error: { statusCode?: number; code?: string }) => ({ ok: false as const, stage, status: error.statusCode, code: error.code }),
            );

        const outcomes = await Promise.all([attempt("IN_PRODUCTION"), attempt("READY_TO_SHIP")]);

        const winners = outcomes.filter((outcome) => outcome.ok);
        const losers = outcomes.filter((outcome) => !outcome.ok);
        expect([winners.length, losers.length]).toEqual([1, 1]);
        expect(losers[0]).toMatchObject({ status: 409, code: "STALE_VERSION" });
        const rows = await prisma.purchaseTrackingProduction.findMany({ where: { po_id: po.po_id } });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ revision: 1, stage: winners[0]!.stage });
        const journal = await changes(po.po_id);
        expect(journal).toHaveLength(1);
        expect(journal[0]).toMatchObject({ target: "PRODUCTION", operation: "SET", after: expect.objectContaining({ stage: winners[0]!.stage, revision: 1 }) });
    });

    test("a completed PO needs a reason; a cancelled or unissued PO rejects the write", async () => {
        const completed = await seedTrackingPo({ quantities: [100], status: "RECEIVED" });
        const cancelled = await seedTrackingPo({ quantities: [100], status: "CANCELLED" });
        const draft = await seedTrackingPo({ quantities: [100], status: "DRAFT" });

        await seedProduction(completed, 0, { stage: "WAITING" });

        await expect(trackingService.setProduction(completed.po_slug, completed.po_item_slugs[0]!, production({ expected_revision: 1 }), WRITER))
            .rejects.toMatchObject(status(422, "REASON_REQUIRED"));
        const corrected = await trackingService.setProduction(completed.po_slug, completed.po_item_slugs[0]!, production({ expected_revision: 1, reason: "Tahap salah dicatat" }), WRITER);
        expect(corrected.production.revision).toBe(2);
        expect((await changes(completed.po_id))[0]).toMatchObject({ reason: "Tahap salah dicatat" });

        await expect(trackingService.setProduction(cancelled.po_slug, cancelled.po_item_slugs[0]!, production({ reason: "x" }), WRITER))
            .rejects.toMatchObject(status(409, "PO_NOT_EDITABLE"));
        await expect(trackingService.setProduction(draft.po_slug, draft.po_item_slugs[0]!, production(), WRITER))
            .rejects.toMatchObject(status(409, "PO_NOT_EDITABLE"));
        expect(await prisma.purchaseTrackingProduction.count({ where: { po_id: { in: [cancelled.po_id, draft.po_id] } } })).toBe(0);
    });

    test("C1 (BR20): a completed PO corrects existing progress only; a first progress command answers 409 PO_NOT_EDITABLE", async () => {
        const completed = await seedTrackingPo({ quantities: [100, 100], status: "RECEIVED" });
        await seedProduction(completed, 0, { stage: "WAITING" });
        const item = completed.po_item_slugs[1]!;

        for (const reason of [undefined, "Catat tahap pertama"]) {
            await expect(trackingService.setProduction(completed.po_slug, item, production({ ...(reason && { reason }) }), WRITER))
                .rejects.toMatchObject(status(409, "PO_NOT_EDITABLE"));
        }

        expect(await prisma.purchaseTrackingProduction.count({ where: { po_id: completed.po_id } })).toBe(1);
        expect(await changes(completed.po_id)).toHaveLength(0);
        // The existing record is still corrected with a reason, and an active PO still creates progress.
        const corrected = await trackingService.setProduction(completed.po_slug, completed.po_item_slugs[0]!, production({ expected_revision: 1, stage: "READY_TO_SHIP", reason: "Koreksi" }), WRITER);
        expect(corrected.production).toMatchObject({ stage: "READY_TO_SHIP", revision: 2 });
        const active = await seedTrackingPo({ quantities: [100] });
        expect((await trackingService.setProduction(active.po_slug, active.po_item_slugs[0]!, production(), WRITER)).production.revision).toBe(1);
    });

    test("a committed first command replays after the PO completes", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const body = production({ stage: "WAITING" });
        const first = await trackingService.setProduction(po.po_slug, po.po_item_slugs[0]!, body, WRITER);
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { status: "RECEIVED" } });

        expect(await trackingService.setProduction(po.po_slug, po.po_item_slugs[0]!, body, WRITER)).toEqual({ production: first.production, replayed: true });
    });

    test("a PO Item of another PO and a missing item answer 404", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const other = await seedTrackingPo({ quantities: [100] });

        await expect(trackingService.setProduction(po.po_slug, other.po_item_slugs[0]!, production(), WRITER)).rejects.toMatchObject(status(404));
        await expect(trackingService.setProduction(po.po_slug, "missing-item", production(), WRITER)).rejects.toMatchObject(status(404));
        await expect(trackingService.setProduction("missing-po", po.po_item_slugs[0]!, production(), WRITER)).rejects.toMatchObject(status(404));
        expect(await prisma.purchaseTrackingProduction.count()).toBe(0);
    });

    test("AB1: replaying a command returns the first result and writes nothing twice", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const item = po.po_item_slugs[0]!;
        const body = production({ stage: "IN_PRODUCTION", production_days: 18 });

        const first = await trackingService.setProduction(po.po_slug, item, body, WRITER);
        const replay = await trackingService.setProduction(po.po_slug, item, body, WRITER);

        expect(first.replayed).toBe(false);
        expect(replay).toEqual({ production: first.production, replayed: true });
        expect(await changes(po.po_id)).toHaveLength(1);
        expect((await prisma.purchaseTrackingProduction.findFirstOrThrow({ where: { po_id: po.po_id } })).revision).toBe(1);
        // The same key with another body is a conflict, not a replay.
        await expect(trackingService.setProduction(po.po_slug, item, { ...body, stage: "READY_TO_SHIP" }, WRITER))
            .rejects.toMatchObject(status(409, "IDEMPOTENCY_CONFLICT"));
    });

    test("a replay returns the stored result after a revision increment and after cancellation", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const item = po.po_item_slugs[0]!;
        const body = production({ stage: "WAITING" });
        const first = await trackingService.setProduction(po.po_slug, item, body, WRITER);
        await trackingService.setProduction(po.po_slug, item, production({ expected_revision: 1, stage: "IN_PRODUCTION" }), WRITER);

        expect((await trackingService.setProduction(po.po_slug, item, body, WRITER))).toEqual({ production: first.production, replayed: true });

        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { status: "CANCELLED" } });
        expect((await trackingService.setProduction(po.po_slug, item, body, WRITER))).toEqual({ production: first.production, replayed: true });
        expect(await changes(po.po_id)).toHaveLength(2);
    });

    test("a replay needs the current write grant and PO category grant of the actor", async () => {
        const po = await seedTrackingPo({ quantities: [100], category: "IMPORT" });
        const item = po.po_item_slugs[0]!;
        const body = production();
        await trackingService.setProduction(po.po_slug, item, body, WRITER);

        const readOnly = trackingActor([TRACKING_PERMS.read, TRACKING_PERMS.importRead], WRITER.id.replace("trk-", ""));
        const lostCategory = trackingActor([TRACKING_PERMS.read, TRACKING_PERMS.write, TRACKING_PERMS.localRead], WRITER.id.replace("trk-", ""));

        await expect(trackingService.setProduction(po.po_slug, item, body, readOnly)).rejects.toMatchObject(status(403));
        await expect(trackingService.setProduction(po.po_slug, item, body, lostCategory)).rejects.toMatchObject(status(404));
    });

    test("the command key is scoped to the effective actor", async () => {
        const po = await seedTrackingPo({ quantities: [100, 100] });
        const body = production();
        const other = trackingActor(WRITER.perms, "writer-2");

        await trackingService.setProduction(po.po_slug, po.po_item_slugs[0]!, body, WRITER);
        const second = await trackingService.setProduction(po.po_slug, po.po_item_slugs[1]!, body, other);

        expect(second.replayed).toBe(false);
        expect(await changes(po.po_id)).toHaveLength(2);
    });

    test("an act-as session records the real actor and the account acted as", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const actAs: RequestUser = { ...WRITER, id: "trk-target", email: "trk-target@test.local", act: { id: "trk-real", email: "trk-real@test.local", sid: "sid-1" } };

        await trackingService.setProduction(po.po_slug, po.po_item_slugs[0]!, production(), actAs);

        expect((await changes(po.po_id))[0]).toMatchObject({ actor_id: "trk-target", created_by: "trk-real@test.local", act_as_target_email: "trk-target@test.local" });
        expect(await prisma.purchaseTrackingProduction.findFirstOrThrow({ where: { po_id: po.po_id } })).toMatchObject({ updated_by: "trk-real@test.local" });
    });

    test("category scope and the write grant apply before any lookup of the PO Item", async () => {
        const po = await seedTrackingPo({ quantities: [100], category: "IMPORT" });
        const localOnly = trackingActor([TRACKING_PERMS.read, TRACKING_PERMS.write, TRACKING_PERMS.localRead], "local-writer");

        await expect(trackingService.setProduction(po.po_slug, po.po_item_slugs[0]!, production(), localOnly)).rejects.toMatchObject(status(404));
        await expect(trackingService.setProduction(po.po_slug, po.po_item_slugs[0]!, production(), TRACKING_READER)).rejects.toMatchObject(status(403));
        await expect(trackingService.setProduction(po.po_slug, po.po_item_slugs[0]!, production(), trackingActor([TRACKING_PERMS.read, TRACKING_PERMS.write], "no-cat")))
            .rejects.toMatchObject(status(403));
        expect(await prisma.purchaseTrackingProduction.count()).toBe(0);
    });

    test("the PO version and supplier coverage stay unchanged", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const before = await loadSupplierCoverage(prisma, [po.po_id]);
        const version = await poVersion(po.po_id);

        await trackingService.setProduction(po.po_slug, po.po_item_slugs[0]!, production(), WRITER);

        expect(await poVersion(po.po_id)).toBe(version);
        expect(await loadSupplierCoverage(prisma, [po.po_id])).toEqual(before);
    });

    test("the PO version and supplier coverage stay unchanged by a shipment save (old-row PO, the legacy path)", async () => {
        const po = await seedOldRowPo({ quantities: [100] });
        const before = await loadSupplierCoverage(prisma, [po.po_id]);
        const version = await poVersion(po.po_id);

        await createShipmentDoc(po.po_slug, createBody(po, [{ index: 0, qty: 40 }]), WRITER);

        expect(await poVersion(po.po_id)).toBe(version);
        // Dikirim (`shipped_qty`) and the incoming that every shipment creates since BR36 (`active_incoming_qty`, `open_qty`) are the
        // fields of the coverage row that a shipment moves; the other supplier coverage fields stay.
        const withoutShipped = (rows: Awaited<ReturnType<typeof loadSupplierCoverage>>) =>
            rows.map(({ shipped_qty: _shipped, active_incoming_qty: _active, open_qty: _open, ...coverage }) => coverage);
        expect(withoutShipped(await loadSupplierCoverage(prisma, [po.po_id]))).toEqual(withoutShipped(before));
    });
});

describe("production with days (S2): BR17, BR19, BR30", () => {
    // The first save with days starts the production today (BR35): the clock stands at 2027-03-05.
    beforeEach(() => setSystemTime(new Date("2027-03-05T05:00:00.000Z")));
    const stored = (poId: string) => prisma.purchaseTrackingProduction.findFirstOrThrow({ where: { po_id: poId } });

    test("AC21: start 2027-03-05 plus 30 days stores the finish 2027-04-04 and the days", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const result = await trackingService.setProduction(po.po_slug, po.po_item_slugs[0]!, production({ production_days: 30 }), WRITER);

        expect(result.production).toMatchObject({ production_days: 30, planned_start_date: day("2027-03-05"), planned_finish_date: day("2027-04-04"), check_required: false });
        expect(await stored(po.po_id)).toMatchObject({ production_days: 30, planned_finish_date: day("2027-04-04") });
    });

    test("BR17: the server computes the finish from the start and the days", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const result = await trackingService.setProduction(po.po_slug, po.po_item_slugs[0]!, production({
            production_days: 30,
        }), WRITER);

        expect(result.production.planned_finish_date).toEqual(day("2027-04-04"));
    });

    test("BR18: the production ATA is the Jakarta day of Tandai Selesai (finished: true)", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const item = po.po_item_slugs[0]!;
        // The clock of this block stands at 2027-03-05: the first save sets the start and the ETA (BR35).
        await trackingService.setProduction(po.po_slug, item, production({ production_days: 30 }), WRITER, new Date("2027-03-05T05:00:00.000Z"));

        // Tandai Selesai on 2027-04-07 (12:00 WIB) sets the ATA to that day; the ETA stays.
        const result = await trackingService.setProduction(po.po_slug, item, production({ expected_revision: 1, production_days: 30, finished: true }), WRITER, new Date("2027-04-07T05:00:00.000Z"));

        const expected = { actual_finish_date: day("2027-04-07"), planned_finish_date: day("2027-04-04") };
        expect(result.production).toMatchObject(expected);
        const detail = await trackingService.detail(po.po_slug, WRITER, NOW);
        expect(detail.items[0]?.production).toMatchObject(expected);
    });

    test("BR17: without days the finish is empty", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const result = await trackingService.setProduction(po.po_slug, po.po_item_slugs[0]!, production(), WRITER);

        expect(result.production).toMatchObject({ production_days: null, planned_finish_date: null });
    });

    test("AC22 and D13: the same key with other days answers 409 IDEMPOTENCY_CONFLICT; another save with the same days replays", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const item = po.po_item_slugs[0]!;
        const body = production({ production_days: 30 });
        const first = await trackingService.setProduction(po.po_slug, item, body, WRITER);

        await expect(trackingService.setProduction(po.po_slug, item, { ...body, production_days: 31 }, WRITER)).rejects.toMatchObject(status(409, "IDEMPOTENCY_CONFLICT"));

        expect(await trackingService.setProduction(po.po_slug, item, body, WRITER)).toEqual({ production: first.production, replayed: true });
        expect(await changes(po.po_id)).toHaveLength(1);
    });

    test("the no-change check covers the days: other days is a change with a new revision", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const item = po.po_item_slugs[0]!;
        await trackingService.setProduction(po.po_slug, item, production({ production_days: 30 }), WRITER);

        const same = await trackingService.setProduction(po.po_slug, item, production({ expected_revision: 1, production_days: 30 }), WRITER);
        expect(same.production.revision).toBe(1);
        expect(await changes(po.po_id)).toHaveLength(1);

        const other = await trackingService.setProduction(po.po_slug, item, production({ expected_revision: 1, production_days: 45 }), WRITER);
        expect(other.production).toMatchObject({ revision: 2, production_days: 45, planned_finish_date: day("2027-04-19") });
        expect(await changes(po.po_id)).toHaveLength(2);
    });

    test("BR19: a legacy row (days null, finish stored) keeps its finish when the request leaves its dates", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const item = po.po_item_slugs[0]!;
        await seedProduction(po, 0, { planned_start_date: day("2027-01-01"), planned_finish_date: day("2027-01-31"), production_days: null });

        const result = await trackingService.setProduction(po.po_slug, item, production({
            expected_revision: 1, blocker_note: "Tunda",
        }), WRITER);

        expect(result.production).toMatchObject({ production_days: null, planned_start_date: day("2027-01-01"), planned_finish_date: day("2027-01-31"), revision: 2 });
        // The start never changes after it is set (BR35); other days recompute the finish from the stored start.
        const days = await trackingService.setProduction(po.po_slug, item, production({ expected_revision: 2, production_days: 10, blocker_note: "Tunda" }), WRITER);
        expect(days.production).toMatchObject({ production_days: 10, planned_start_date: day("2027-01-01"), planned_finish_date: day("2027-01-11") });
    });

    test("BR30: a save clears check_required", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const item = po.po_item_slugs[0]!;
        await seedProduction(po, 0, { planned_start_date: day("2027-03-05"), planned_finish_date: day("2027-04-04"), production_days: 30, check_required: true });

        const result = await trackingService.setProduction(po.po_slug, item, production({ expected_revision: 1, production_days: 30, blocker_note: "Tunda" }), WRITER);

        expect(result.production.check_required).toBe(false);
        expect((await stored(po.po_id)).check_required).toBe(false);
    });

    test("AC36 (service part): a save with no value change but check_required true writes one SET row and raises the revision", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const item = po.po_item_slugs[0]!;
        await seedProduction(po, 0, { planned_start_date: day("2027-03-05"), planned_finish_date: day("2027-04-04"), production_days: 30, check_required: true });

        const result = await trackingService.setProduction(po.po_slug, item, production({ expected_revision: 1, production_days: 30 }), WRITER);

        expect(result.production).toMatchObject({ revision: 2, check_required: false });
        const journal = await changes(po.po_id);
        expect(journal).toHaveLength(1);
        expect(journal[0]).toMatchObject({ target: "PRODUCTION", operation: "SET" });
        // The next identical save is a plain no-op again.
        const again = await trackingService.setProduction(po.po_slug, item, production({ expected_revision: 2, production_days: 30 }), WRITER);
        expect(again.production.revision).toBe(2);
        expect(await changes(po.po_id)).toHaveLength(1);
    });

    test("S4: the journal names the PO Item of a production save", async () => {
        const po = await seedTrackingPo({ quantities: [100, 100] });
        await trackingService.setProduction(po.po_slug, po.po_item_slugs[1]!, production({ stage: "WAITING" }), WRITER);

        const page = await trackingService.listChanges(po.po_slug, { page: 1, take: 10 }, WRITER);

        expect(page.items.find((item) => item.operation === "SET" && item.actor_email === WRITER.email))
            .toMatchObject({ after: expect.objectContaining({ po_item_slug: po.po_item_slugs[1] }) });
    });

    test("detail returns production_days and check_required", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        await seedProduction(po, 0, { planned_start_date: day("2027-03-05"), planned_finish_date: day("2027-04-04"), production_days: 30, check_required: true });

        const detail = await trackingService.detail(po.po_slug, WRITER, NOW);

        expect(detail.items[0]?.production).toMatchObject({ production_days: 30, check_required: true, planned_finish_date: day("2027-04-04") });
    });

    test("the journal reads an AUTO_START event of a production row", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const row = await seedProduction(po, 0, { planned_start_date: day("2027-03-05"), production_days: 30, planned_finish_date: day("2027-04-04"), check_required: true });
        await prisma.purchaseTrackingChange.create({
            data: {
                po_id: po.po_id, target: "PRODUCTION", target_id: row.id, operation: "AUTO_START", idempotency_key: key(), request_hash: "a".repeat(64),
                actor_id: WRITER.id, created_by: WRITER.email, before: undefined, after: { stage: "IN_PRODUCTION" }, response: { stage: "IN_PRODUCTION" },
            },
        });

        const history = await trackingService.listChanges(po.po_slug, { page: 1, take: 10 }, WRITER);

        expect(history.items.map((event) => event.operation)).toContain("AUTO_START");
    });
});

describe("shipment create: POST /:poSlug/shipments", () => {
    oldRowShipments();
    test("AC3 and AC11: split shipments of 600 and 400 add up, and one shipment carries two items", async () => {
        const po = await seedTrackingPo({ quantities: [1000, 50] });

        const first = await createShipmentDoc(po.po_slug, createBody(po, [{ index: 0, qty: 600 }, { index: 1, qty: 20 }], { transit_days: 18 }), WRITER);
        const second = await createShipmentDoc(po.po_slug, createBody(po, [{ index: 0, qty: 400 }]), WRITER);

        expect(first.replayed).toBe(false);
        expect(first.shipment).toMatchObject({ po_slug: po.po_slug, revision: 1, is_shipped: true, created_by: WRITER.email, updated_by: WRITER.email });
        expect(first.shipment.items.map((item) => [item.po_item_slug, item.quantity]).sort()).toEqual([[po.po_item_slugs[0]!, 600], [po.po_item_slugs[1]!, 20]].sort());
        expect(second.shipment.slug).not.toBe(first.shipment.slug);
        expect(await quantitiesOf(po, 0)).toEqual({ net_ordered_qty: 1000, shipped_qty: 1000, excess_shipped_qty: 0 });
        expect(await prisma.purchaseTrackingShipment.count({ where: { po_id: po.po_id } })).toBe(2);
        expect((await changes(po.po_id)).map((row) => [row.target, row.operation])).toEqual([["SHIPMENT", "CREATE"], ["SHIPMENT", "CREATE"]]);
    });

    test("AC22, AC32, AC33 and AC42: ready stock ships without a production update; ETA and carrier facts are stored as entered", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const full = await createShipmentDoc(po.po_slug, createBody(po, [{ index: 0, qty: 90 }], {
            transport_method: "AIR", reference: "AWB-123", transit_days: 8,
        }), WRITER);
        const noEta = await createShipmentDoc(po.po_slug, createBody(po, [{ index: 0, qty: 10 }], { transport_method: "REGULER" }), WRITER);

        expect(full.shipment).toMatchObject({ transport_method: "AIR", reference: "AWB-123", shipped_on: day("2026-01-02"), eta_date: day("2026-01-10"), is_shipped: true });
        // BR35: a shipment is shipped on the day it is created, even without days (the ETA stays empty).
        expect(noEta.shipment).toMatchObject({ eta_date: null, shipped_on: day("2026-01-02"), is_shipped: true, missing_eta: true });
        // BR37 replaced "ready stock ships without a production update": the fixture finishes the production first, and the
        // shipment itself never writes a production row.
        expect(await prisma.purchaseTrackingChange.count({ where: { po_id: po.po_id, target: "PRODUCTION" } })).toBe(0);
    });

    test("AC13: a created shipment has no arrival date; its QC incoming waits for Terima Fisik, which alone sets the ATA (Q3, BR16, BR36)", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        // A caller that bypasses the contract and still sends arrived_on must not write it.
        const smuggled = { ...createBody(po, [{ index: 0, qty: 100 }]), arrived_on: "2026-01-09" } as RequestPurchaseTrackingShipmentCreateDTO;

        const created = await createShipmentDoc(po.po_slug, smuggled, WRITER);

        expect(created.shipment).toMatchObject({ arrived_on: null });
        expect((await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { slug: created.shipment.slug } })).arrived_on).toBeNull();
        // BR36: every shipment reaches QC Incoming, in AWAITING_RECEIPT until the warehouse receives it.
        expect(await prisma.qCIncoming.findMany({ where: { po_id: po.po_id }, select: { status: true } })).toEqual([{ status: "AWAITING_RECEIPT" }]);
    });

    // BR16 (a reason allows an excess) is replaced by BR31: a quantity above the shippable quantity is refused, reason or not.
    test("AC23 and AC24 (BR31): shipped or planned above the net ordered quantity is refused with or without a reason; the full quantity is saved", async () => {
        const po = await seedTrackingPo({ quantities: [1000], cancelled: [0] });
        const refused = { statusCode: 422, code: "VALIDATION_ERROR", details: [expect.objectContaining({ path: ["items", 0, "quantity"], message: "Kuantitas melebihi sisa yang dapat dikirim (1000)" })] };

        await expect(createShipmentDoc(po.po_slug, createBody(po, [{ index: 0, qty: 1025 }]), WRITER)).rejects.toMatchObject(refused);
        await expect(createShipmentDoc(po.po_slug, createBody(po, [{ index: 0, qty: 1025 }]), WRITER)).rejects.toMatchObject(refused);
        await expect(createShipmentDoc(po.po_slug, createBody(po, [{ index: 0, qty: 1025 }], { note:"Bonus supplier" }), WRITER))
            .rejects.toMatchObject(refused);
        expect(await prisma.purchaseTrackingShipment.count({ where: { po_id: po.po_id } })).toBe(0);
        expect(await changes(po.po_id)).toHaveLength(0);

        const exact = await createShipmentDoc(po.po_slug, createBody(po, [{ index: 0, qty: 1000 }]), WRITER);

        expect(exact.shipment.items[0]?.quantity).toBe(1000);
        expect(await quantitiesOf(po)).toEqual({ net_ordered_qty: 1000, shipped_qty: 1000, excess_shipped_qty: 0 });
    });

    test("the open shipments across the PO count against the net ordered quantity (BR31)", async () => {
        const po = await seedTrackingPo({ quantities: [1000], cancelled: [100] });
        await createShipmentDoc(po.po_slug, createBody(po, [{ index: 0, qty: 600 }]), WRITER);

        await expect(createShipmentDoc(po.po_slug, createBody(po, [{ index: 0, qty: 301 }]), WRITER))
            .rejects.toMatchObject({ statusCode: 422, details: [expect.objectContaining({ message: "Kuantitas melebihi sisa yang dapat dikirim (300)" })] });
        const exact = await createShipmentDoc(po.po_slug, createBody(po, [{ index: 0, qty: 300 }]), WRITER);
        expect(exact.shipment.revision).toBe(1);
    });

    test("S3 (BR31): a quantity far above the room is refused before anything is saved", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });

        await expect(createShipmentDoc(po.po_slug, createBody(po, [{ index: 0, qty: 900_000_000 }], { note:"Uji batas" }), WRITER))
            .rejects.toMatchObject({ statusCode: 422, details: [expect.objectContaining({ path: ["items", 0, "quantity"], message: "Kuantitas melebihi sisa yang dapat dikirim (1000)" })] });

        expect(await prisma.purchaseTrackingShipment.count({ where: { po_id: po.po_id } })).toBe(0);
    });

    test("AC2, AC34 and completed PO: only an active PO accepts a new shipment", async () => {
        const draft = await seedTrackingPo({ quantities: [100], status: "DRAFT" });
        const pending = await seedTrackingPo({ quantities: [100], status: "PENDING_APPROVAL" });
        const cancelled = await seedTrackingPo({ quantities: [100], status: "CANCELLED" });
        const completed = await seedTrackingPo({ quantities: [100], status: "RECEIVED" });

        for (const po of [draft, pending, cancelled, completed]) {
            await expect(createShipmentDoc(po.po_slug, createBody(po, [{ index: 0, qty: 10 }], { note: "x" }), WRITER))
                .rejects.toMatchObject(status(409, "PO_NOT_EDITABLE"));
        }
        expect(await prisma.purchaseTrackingShipment.count()).toBe(0);
    });

    test("AC12: an item of another PO, a missing item and a missing PO answer 404 and write nothing", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const other = await seedTrackingPo({ quantities: [100] });
        const foreign = createBody(po, [{ index: 0, qty: 10 }]);
        foreign.items = [...foreign.items, { po_item_slug: other.po_item_slugs[0]!, quantity: 5 }];

        await expect(createShipmentDoc(po.po_slug, foreign, WRITER)).rejects.toMatchObject(status(404));
        await expect(createShipmentDoc(po.po_slug, { ...createBody(po, []), items: [{ po_item_slug: "missing", quantity: 1 }] }, WRITER)).rejects.toMatchObject(status(404));
        await expect(createShipmentDoc("missing-po", createBody(po, [{ index: 0, qty: 1 }]), WRITER)).rejects.toMatchObject(status(404));
        expect(await prisma.purchaseTrackingShipment.count()).toBe(0);
        expect(await prisma.purchaseTrackingShipmentItem.count()).toBe(0);
    });

    test("AC8: a reader without the write grant, and an actor without a category grant, are forbidden", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        await expect(createShipmentDoc(po.po_slug, createBody(po, [{ index: 0, qty: 1 }]), TRACKING_READER)).rejects.toMatchObject(status(403));
        await expect(createShipmentDoc(po.po_slug, createBody(po, [{ index: 0, qty: 1 }]), trackingActor([TRACKING_PERMS.write], "no-read"))).rejects.toMatchObject(status(403));
        expect(await prisma.purchaseTrackingShipment.count()).toBe(0);
    });

    test("AB1: a repeated confirmation counts once, also when two identical requests race", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        const body = createBody(po, [{ index: 0, qty: 600 }]);

        const [a, b] = await Promise.all([
            createShipmentDoc(po.po_slug, body, WRITER),
            createShipmentDoc(po.po_slug, body, WRITER),
        ]);
        const later = await createShipmentDoc(po.po_slug, body, WRITER);

        expect([a.replayed, b.replayed].sort()).toEqual([false, true]);
        expect(a.shipment.slug).toBe(b.shipment.slug);
        expect(later).toEqual({ shipment: a.shipment, replayed: true, changed: false });
        expect(await prisma.purchaseTrackingShipment.count({ where: { po_id: po.po_id } })).toBe(1);
        expect(await changes(po.po_id)).toHaveLength(1);
        expect((await quantitiesOf(po)).shipped_qty).toBe(600);
        await expect(createShipmentDoc(po.po_slug, { ...body, transport_method: "AIR" }, WRITER)).rejects.toMatchObject(status(409, "IDEMPOTENCY_CONFLICT"));
    });

    test("the replay of a create keeps working after the PO is cancelled", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const body = createBody(po, [{ index: 0, qty: 10 }]);
        const first = await createShipmentDoc(po.po_slug, body, WRITER);

        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { status: "CANCELLED" } });

        expect(await createShipmentDoc(po.po_slug, body, WRITER)).toEqual({ shipment: first.shipment, replayed: true, changed: false });
        await expect(createShipmentDoc(po.po_slug, createBody(po, [{ index: 0, qty: 10 }]), WRITER)).rejects.toMatchObject(status(409, "PO_NOT_EDITABLE"));
    });

    type RaceOutcome = { ok: boolean; status?: number | undefined; code?: string | undefined };

    /**
     * Holds the PO lock like a cancellation (a second transaction: lock, report its backend pid, wait, cancel, commit),
     * starts `startWrite`, observes a backend blocked by the holder's pid (fails on timeout), then releases the holder.
     * Readiness rejects when the holder fails before it holds the lock, and the holder and the write are always
     * awaited in `finally`, so no failure path leaves a transaction or a pending write behind.
     */
    const writeRacingCancellation = async (po: TrackingPoFixture, startWrite: () => Promise<unknown>, options: { failHolderFirst?: boolean } = {}) => {
        let release!: () => void;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        let holderPid = 0;
        let taken!: () => void;
        const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            // Test hook for the failure path: the holder dies on a statement against a table that does not exist.
            if (options.failHolderFirst) await tx.$queryRaw`SELECT 1 FROM purchase_tracking_holder_fault_table`;
            await tx.$queryRaw`SELECT id FROM purchase_orders WHERE id = ${po.po_id} FOR UPDATE`;
            const [self] = await tx.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid() AS pid`;
            holderPid = self!.pid;
            taken();
            await gate;
            await tx.purchaseOrder.update({ where: { id: po.po_id }, data: { status: "CANCELLED", version: { increment: 1 } } });
        }, { timeout: 20_000 }).then(() => ({ failed: false as const }), (error: unknown) => ({ failed: true as const, error }));
        let write: Promise<RaceOutcome> | undefined;
        let blockedOnHolder = false;

        try {
            // A holder that fails before it holds the lock rejects readiness instead of hanging the test.
            await Promise.race([lockTaken, holder.then((result) => { if (result.failed) throw result.error; })]);
            write = startWrite().then(
                (): RaceOutcome => ({ ok: true }),
                (error: { statusCode?: number; code?: string }): RaceOutcome => ({ ok: false, status: error.statusCode, code: error.code }),
            );
            for (let attempt = 0; attempt < 250 && !blockedOnHolder; attempt += 1) {
                const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
                    SELECT COUNT(*)::int AS waiting FROM pg_stat_activity WHERE datname = current_database() AND ${holderPid}::int = ANY(pg_blocking_pids(pid))`;
                blockedOnHolder = (row?.waiting ?? 0) >= 1;
                if (!blockedOnHolder) await Bun.sleep(20);
            }
        } finally {
            release();
            await holder;
            await write;
        }

        return { blockedOnHolder, holder: await holder, outcome: await write! };
    };

    test("AB7 (create): a write that waits on the PO lock sees a cancellation committed first and is rejected", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const race = await writeRacingCancellation(po, () => createShipmentDoc(po.po_slug, createBody(po, [{ index: 0, qty: 10 }]), WRITER));

        expect(race).toEqual({ blockedOnHolder: true, holder: { failed: false }, outcome: { ok: false, status: 409, code: "PO_NOT_EDITABLE" } });
        expect(await prisma.purchaseTrackingShipment.count({ where: { po_id: po.po_id } })).toBe(0);
        expect(await prisma.purchaseTrackingShipmentItem.count({ where: { po_id: po.po_id } })).toBe(0);
        expect(await changes(po.po_id)).toHaveLength(0);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id } })).status).toBe("CANCELLED");
    });

    test("AB7 (shipment PATCH): the same race on an update leaves the revision, the allocation set and the journal unchanged", async () => {
        const po = await seedTrackingPo({ quantities: [100, 50] });
        const shipment = await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-20"), items: [{ index: 0, qty: 30 }] });

        const race = await writeRacingCancellation(po, () => updateShipmentDoc(po.po_slug, shipment.slug, update(1, {
            transit_days: 58, items: [{ po_item_slug: po.po_item_slugs[1]!, quantity: 5 }],
        }), WRITER));

        expect(race).toEqual({ blockedOnHolder: true, holder: { failed: false }, outcome: { ok: false, status: 409, code: "PO_NOT_EDITABLE" } });
        const stored = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id }, include: { items: true } });
        expect(stored).toMatchObject({ revision: 1, eta_date: day("2026-01-20"), updated_by: "seed@test.local" });
        expect(stored.items.map((row) => [row.po_item_id, Number(row.quantity)])).toEqual([[po.po_item_ids[0]!, 30]]);
        expect(await changes(po.po_id)).toHaveLength(0);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id } })).status).toBe("CANCELLED");
    });

    test("AB7 (holder failure): readiness rejects instead of hanging when the holder fails before it holds the lock, and no write starts", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        let writeStarted = false;
        const startedAt = Date.now();

        const failure = await writeRacingCancellation(po, async () => { writeStarted = true; }, { failHolderFirst: true }).then(() => null, (error: unknown) => error);

        // The injected fault itself reaches the caller (not any error): the missing relation named by the hook.
        expect(failure).toBeInstanceOf(Error);
        expect(String((failure as Error).message)).toContain("purchase_tracking_holder_fault_table");
        expect(writeStarted).toBe(false);
        // It rejected at once: far below the 5 s the observation loop would need, and the PO is untouched.
        expect(Date.now() - startedAt).toBeLessThan(5_000);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id } })).status).toBe("ORDERED");
    });

    test("AC14: an arrival never posts a receipt: received stays zero and the supplier obligation stays open", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        await seedShipment(po, { shipped_on: day("2026-01-02"), arrived_on: day("2026-01-09"), items: [{ index: 0, qty: 100 }] });

        const [coverage] = await loadSupplierCoverage(prisma, [po.po_id]);
        expect({ received: coverage?.supplier_received_qty.toNumber(), open: coverage?.open_qty.toNumber() }).toEqual({ received: 0, open: 100 });
    });
});

describe("shipment update: PATCH /:poSlug/shipments/:shipmentSlug", () => {
    oldRowShipments();
    const seeded = async (over: Partial<Parameters<typeof seedShipment>[1]> = {}, poOver: Partial<Parameters<typeof seedTrackingPo>[0]> = {}) => {
        const po = await seedTrackingPo({ quantities: [1000], ...poOver });
        const shipment = await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-20"), transit_days: 18, items: [{ index: 0, qty: 600 }], ...over });
        return { po, shipment };
    };

    test("AC19: ETA and reference changes are saved with a new revision; an update never sets the arrival date (Q3)", async () => {
        const { po, shipment } = await seeded();

        const eta = await updateShipmentDoc(po.po_slug, shipment.slug, update(1, { note: "Jadwal berubah", transit_days: 23 }), WRITER);
        // A caller that bypasses the contract and still sends arrived_on must not write it.
        const smuggled = { ...update(2, { reference: "BL-9" }), arrived_on: "2026-01-24" } as RequestPurchaseTrackingShipmentUpdateDTO;
        const arrived = await updateShipmentDoc(po.po_slug, shipment.slug, smuggled, WRITER);

        expect(eta.shipment).toMatchObject({ revision: 2, eta_date: day("2026-01-25"), updated_by: WRITER.email });
        expect(arrived.shipment).toMatchObject({ revision: 3, arrived_on: null, reference: "BL-9", eta_date: day("2026-01-25") });
        expect(arrived.replayed).toBe(false);
        expect((await changes(po.po_id)).map((row) => [row.operation, row.target_id])).toEqual([["UPDATE", shipment.id], ["UPDATE", shipment.id]]);
    });

    test("BR21: a shipment update with identical values keeps the revision and writes no change row", async () => {
        const { po, shipment } = await seeded({ reference: "BL-1" });

        // BR36: the legacy seed has no document, so its first save attaches one (revision 2, one change row).
        const attached = await updateShipmentDoc(po.po_slug, shipment.slug, update(1, { reference: "BL-1" }), WRITER);
        expect(attached.shipment).toMatchObject({ revision: 2, incoming_created: true });

        const same = await updateShipmentDoc(po.po_slug, shipment.slug, update(2, {
            transit_days: 18, reference: "BL-1", transport_method: "SEA", items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 600 }],
        }), WRITER);

        expect(same.shipment.revision).toBe(2);
        expect(same.replayed).toBe(false);
        expect(await changes(po.po_id)).toHaveLength(1);
        expect((await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id } })).revision).toBe(2);
        const changed = await updateShipmentDoc(po.po_slug, shipment.slug, update(2, { items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 500 }] }), WRITER);
        expect(changed.shipment.revision).toBe(3);
        expect(await changes(po.po_id)).toHaveLength(2);
    });

    test("a null clears an optional field and omitted fields stay unchanged", async () => {
        const { po, shipment } = await seeded({ reference: "BL-1", arrived_on: null });

        const cleared = await updateShipmentDoc(po.po_slug, shipment.slug, update(1, { note: "Jadwal berubah", transit_days: null, reference: null }), WRITER);

        expect(cleared.shipment).toMatchObject({ eta_date: null, reference: null, shipped_on: day("2026-01-02"), transport_method: "SEA", missing_eta: true });
    });

    test("AC28 and AC30: correcting a completed PO needs a reason, and the journal keeps both values, the actor and the reason", async () => {
        // The shipment arrived (ATA set): the ETA is locked (BR6), so the correction changes the reference.
        const { po, shipment } = await seeded({ arrived_on: day("2026-01-09"), reference: "BL-1" }, { status: "RECEIVED" });

        await expect(updateShipmentDoc(po.po_slug, shipment.slug, update(1, { reference: "BL-2" }), WRITER))
            .rejects.toMatchObject(status(422, "REASON_REQUIRED"));
        const corrected = await updateShipmentDoc(po.po_slug, shipment.slug, update(1, { reference: "BL-2", note: "Salah input referensi" }), WRITER);

        expect(corrected.shipment).toMatchObject({ reference: "BL-2", arrived_on: day("2026-01-09"), revision: 2 });
        const page = await readAsItemPo(po, () => trackingService.listChanges(po.po_slug, { page: 1, take: 10 }, WRITER));
        expect(page.items).toHaveLength(1);
        expect(page.items[0]).toMatchObject({
            operation: "UPDATE", target: "SHIPMENT", actor_email: WRITER.email, reason: "Salah input referensi",
            before: expect.objectContaining({ reference: "BL-1", revision: 1 }),
            after: expect.objectContaining({ reference: "BL-2", revision: 2 }),
        });
    });

    test("AC34 and AB7: a cancelled PO rejects shipment changes and keeps its history readable (AC38)", async () => {
        const { po, shipment } = await seeded();
        await updateShipmentDoc(po.po_slug, shipment.slug, update(1, { note: "Jadwal berubah", transit_days: 20 }), WRITER);
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { status: "CANCELLED" } });

        await expect(updateShipmentDoc(po.po_slug, shipment.slug, update(2, { transit_days: 21, note: "x" }), WRITER))
            .rejects.toMatchObject(status(409, "PO_NOT_EDITABLE"));

        // BR3 hides the shipment reads of an old-row PO (N14): the history is read from the rows.
        expect(await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { slug: shipment.slug } })).toMatchObject({ revision: 2, eta_date: day("2026-01-22"), arrived_on: null });
        expect(await prisma.purchaseTrackingChange.count({ where: { po_id: po.po_id } })).toBe(1);
        expect(trackingCapabilities("CANCELLED", WRITER)).toEqual({ mode: "READ_ONLY", can_write: false });
    });

    test("AB2: a stale revision answers 409 STALE_VERSION; two writers with one revision produce one winner", async () => {
        const { po, shipment } = await seeded();
        await updateShipmentDoc(po.po_slug, shipment.slug, update(1, { note: "Jadwal berubah", transit_days: 19 }), WRITER);

        await expect(updateShipmentDoc(po.po_slug, shipment.slug, update(1, { note: "Jadwal berubah", transit_days: 20 }), WRITER))
            .rejects.toMatchObject(status(409, "STALE_VERSION"));

        const actorA = trackingActor(WRITER.perms, "writer-a");
        const actorB = trackingActor(WRITER.perms, "writer-b");
        // Ship date 2026-01-02: 21 days give ETA 2026-01-23 and 22 days give 2026-01-24.
        const attempt = (actor: RequestUser, transitDays: number, eta: string) =>
            updateShipmentDoc(po.po_slug, shipment.slug, update(2, { note: "Jadwal berubah", transit_days: transitDays }), actor).then(
                (result) => ({ ok: true as const, actor, eta, result }),
                (error: { statusCode?: number; code?: string }) => ({ ok: false as const, actor, eta, status: error.statusCode, code: error.code }),
            );

        const outcomes = await Promise.all([attempt(actorA, 21, "2026-01-23"), attempt(actorB, 22, "2026-01-24")]);

        const winners = outcomes.filter((outcome) => outcome.ok);
        const losers = outcomes.filter((outcome) => !outcome.ok);
        expect([winners.length, losers.length]).toEqual([1, 1]);
        expect(losers[0]).toMatchObject({ status: 409, code: "STALE_VERSION" });
        const winner = winners[0]!;
        const stored = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id } });
        expect(stored).toMatchObject({ revision: 3, eta_date: day(winner.eta), updated_by: winner.actor.email });
        // The earlier single-writer update plus the one winner: the loser left no journal row.
        const journal = await changes(po.po_id);
        expect(journal).toHaveLength(2);
        expect(journal.filter((row) => row.actor_id === winner.actor.id)).toHaveLength(1);
        expect(journal.filter((row) => row.actor_id === losers[0]!.actor.id)).toHaveLength(0);
        expect(journal.find((row) => row.actor_id === winner.actor.id)).toMatchObject({ after: expect.objectContaining({ eta_date: winner.eta, revision: 3 }) });
    });

    test("an items array replaces the allocation set and records the previous set", async () => {
        const po = await seedTrackingPo({ quantities: [100, 50] });
        const shipment = await seedShipment(po, { shipped_on: day("2026-01-02"), items: [{ index: 0, qty: 60 }, { index: 1, qty: 10 }] });

        const result = await updateShipmentDoc(po.po_slug, shipment.slug, update(1, {
            items: [{ po_item_slug: po.po_item_slugs[1]!, quantity: 25 }],
        }), WRITER);

        expect(result.shipment.items).toEqual([expect.objectContaining({ po_item_slug: po.po_item_slugs[1], quantity: 25 })]);
        expect(shipment.id).toBe((await prisma.purchaseTrackingShipment.findFirstOrThrow({ where: { po_id: po.po_id } })).id);
        expect(await prisma.purchaseTrackingShipmentItem.count({ where: { shipment_id: shipment.id } })).toBe(1);
        const [change] = await changes(po.po_id);
        expect(change?.before).toMatchObject({ items: expect.arrayContaining([
            { po_item_slug: po.po_item_slugs[0], quantity: 60 }, { po_item_slug: po.po_item_slugs[1], quantity: 10 },
        ]) });
        expect(change?.after).toMatchObject({ items: [{ po_item_slug: po.po_item_slugs[1], quantity: 25 }] });
    });

    // BR16 is replaced by BR31: a raised quantity above the shippable quantity is refused, with or without a reason.
    test("AC23 and AC24 (BR31): raising a quantity above the net ordered quantity is refused with or without a reason", async () => {
        const { po, shipment } = await seeded();
        const items = [{ po_item_slug: po.po_item_slugs[0]!, quantity: 1025 }];
        const refused = { statusCode: 422, code: "VALIDATION_ERROR", details: [expect.objectContaining({ path: ["items", 0, "quantity"], message: "Kuantitas melebihi sisa yang dapat dikirim (1000)" })] };

        await expect(updateShipmentDoc(po.po_slug, shipment.slug, update(1, { items }), WRITER)).rejects.toMatchObject(refused);
        await expect(updateShipmentDoc(po.po_slug, shipment.slug, update(1, { items, note: "Kelebihan kirim" }), WRITER)).rejects.toMatchObject(refused);
        expect(await changes(po.po_id)).toHaveLength(0);

        const result = await updateShipmentDoc(po.po_slug, shipment.slug, update(1, { items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 1000 }] }), WRITER);

        expect(result.shipment.items[0]?.quantity).toBe(1000);
        expect((await quantitiesOf(po)).excess_shipped_qty).toBe(0);
    });

    test("raising the quantity of a planned shipment above the room is refused (BR31); the ship date never changes (BR35)", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        await seedShipment(po, { shipped_on: day("2026-01-02"), items: [{ index: 0, qty: 700 }] });
        const planned = await seedShipment(po, { items: [{ index: 0, qty: 300 }] });

        const confirmed = await updateShipmentDoc(po.po_slug, planned.slug, update(1, { reference: "BL-PLAN" }), WRITER);
        await expect(updateShipmentDoc(po.po_slug, planned.slug, update(2, { items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 301 }] }), WRITER))
            .rejects.toMatchObject({ statusCode: 422, details: [expect.objectContaining({ message: "Kuantitas melebihi sisa yang dapat dikirim (300)" })] });

        expect(confirmed.shipment).toMatchObject({ is_shipped: false, shipped_on: null });
    });

    // Downstream recalculation only: the net ordered quantity is reduced by writing `cancelled_qty` directly, which
    // proves tracking recalculates against changed PO data. It does not run the PO amendment workflow; QA covers the
    // amendment integration for AB3 separately.
    test("AB3 (downstream recalculation): after the ordered quantity is reduced, unrelated edits need no reason and the shipped quantity is preserved", async () => {
        const { po, shipment } = await seeded({ items: [{ index: 0, qty: 900 }] });
        // BR36: the shipment gets its document while it still fits the room (a document makes the incoming count against it).
        await updateShipmentDoc(po.po_slug, shipment.slug, update(1, { reference: "BL-A" }), WRITER);
        await prisma.purchaseOrderItem.update({ where: { id: po.po_item_ids[0]! }, data: { cancelled_qty: 400 } });

        const result = await updateShipmentDoc(po.po_slug, shipment.slug, update(2, { note: "Jadwal berubah", transit_days: 30 }), WRITER);

        expect(result.shipment).toMatchObject({ eta_date: day("2026-02-01") });
        expect(result.shipment.items[0]?.quantity).toBe(900);
        expect(await quantitiesOf(po)).toEqual({ net_ordered_qty: 600, shipped_qty: 900, excess_shipped_qty: 300 });
    });

    test("S2 (BR31): removing an allocation or clearing the confirmation of an old excess needs no reason and is saved", async () => {
        const po = await seedTrackingPo({ quantities: [1000, 50] });
        const first = await seedShipment(po, { shipped_on: day("2026-01-02"), items: [{ index: 0, qty: 800 }] });
        const second = await seedShipment(po, { shipped_on: day("2026-01-03"), items: [{ index: 0, qty: 800 }] });
        await seedShipment(po, { shipped_on: day("2026-01-04"), items: [{ index: 0, qty: 800 }] });
        const otherItem = [{ po_item_slug: po.po_item_slugs[1]!, quantity: 5 }];

        // 2,400 planned or confirmed against 1,000 net (seeded before BR31): a removal or a lower quantity is never a raise.
        const removed = await updateShipmentDoc(po.po_slug, first.slug, update(1, { items: otherItem }), WRITER);
        expect(removed.shipment.items.map((item) => item.po_item_slug)).toEqual([po.po_item_slugs[1]!]);
        const lowered = await updateShipmentDoc(po.po_slug, second.slug, update(1, { items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 700 }], note: "Pengiriman dibatalkan supplier" }), WRITER);
        expect(lowered.shipment.items[0]?.quantity).toBe(700);
        // The removal of an allocation needs no note; a note on a lowered quantity is kept as the reason.
        expect((await changes(po.po_id)).map((row) => row.reason).sort((a, b) => String(a).localeCompare(String(b)))).toEqual([null, "Pengiriman dibatalkan supplier"]);
    });

    test("S2: removing an allocation needs no reason once the remaining total is within the net ordered quantity", async () => {
        const po = await seedTrackingPo({ quantities: [1000, 50] });
        const first = await seedShipment(po, { shipped_on: day("2026-01-02"), items: [{ index: 0, qty: 600 }] });
        await seedShipment(po, { shipped_on: day("2026-01-03"), items: [{ index: 0, qty: 400 }] });

        const removed = await updateShipmentDoc(po.po_slug, first.slug, update(1, { items: [{ po_item_slug: po.po_item_slugs[1]!, quantity: 5 }] }), WRITER);

        expect(removed.shipment.revision).toBe(2);
    });

    test("S4: the journal names the shipment and the PO Item, and older rows without those names stay readable", async () => {
        const po = await seedTrackingPo({ quantities: [100, 100] });
        const created = await createShipmentDoc(po.po_slug, createBody(po, [{ index: 0, qty: 10 }]), WRITER);
        await updateShipmentDoc(po.po_slug, created.shipment.slug, update(1, { note: "Jadwal berubah", transit_days: 30 }), WRITER);
        await prisma.purchaseTrackingChange.create({
            data: {
                po_id: po.po_id, target: "SHIPMENT", target_id: "older-row", operation: "UPDATE", idempotency_key: key(), request_hash: "e".repeat(64),
                actor_id: "old", created_by: "old@test.local", before: { eta_date: null }, after: { eta_date: "2026-01-01" }, response: {},
            },
        });

        // BR3 hides the journal read of an old-row PO (N14): the journal rows are read directly.
        const rows = await prisma.purchaseTrackingChange.findMany({ where: { po_id: po.po_id } });
        const page = { items: rows.map((row) => ({ ...row, actor_email: row.created_by })) };
        const byOperation = (operation: string) => page.items.find((item) => item.operation === operation && item.actor_email === WRITER.email);

        expect(byOperation("CREATE")).toMatchObject({ after: expect.objectContaining({ shipment_slug: created.shipment.slug }) });
        const updated = page.items.find((item) => item.operation === "UPDATE" && item.actor_email === WRITER.email);
        expect(updated).toMatchObject({
            before: expect.objectContaining({ shipment_slug: created.shipment.slug }),
            after: expect.objectContaining({ shipment_slug: created.shipment.slug }),
        });
        // The internal id stays the journal identity; the older row has no slug and is returned unchanged.
        expect(page.items.find((item) => item.target_id === "older-row")).toMatchObject({ before: { eta_date: null }, after: { eta_date: "2026-01-01" } });
        expect(updated?.target_id).toBe((await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { slug: created.shipment.slug } })).id);
    });

    test("S5: on a completed PO a missing or foreign shipment answers 404 before the correction reason is asked", async () => {
        const completed = await seedTrackingPo({ quantities: [100], status: "RECEIVED" });
        // A shipment of a completed PO has arrived: its documents are locked, and BR36 asks none of it.
        const own = await seedShipment(completed, { shipped_on: day("2026-01-02"), arrived_on: day("2026-01-09"), items: [{ index: 0, qty: 10 }] });
        const other = await seedTrackingPo({ quantities: [100], status: "RECEIVED" });
        const foreign = await seedShipment(other, { shipped_on: day("2026-01-02"), items: [{ index: 0, qty: 10 }] });
        const cancelled = await seedTrackingPo({ quantities: [100], status: "CANCELLED" });
        const stopped = await seedShipment(cancelled, { items: [{ index: 0, qty: 1 }] });

        await expect(updateShipmentDoc(completed.po_slug, "missing", update(1, { note: "Jadwal berubah", transit_days: 30 }), WRITER)).rejects.toMatchObject(status(404));
        await expect(updateShipmentDoc(completed.po_slug, foreign.slug, update(1, { note: "Jadwal berubah", transit_days: 30 }), WRITER)).rejects.toMatchObject(status(404));
        // The lifecycle check still comes first, and an owned shipment still needs the reason.
        await expect(updateShipmentDoc(cancelled.po_slug, "missing", update(1, { note: "Jadwal berubah", transit_days: 30 }), WRITER)).rejects.toMatchObject(status(409, "PO_NOT_EDITABLE"));
        await expect(updateShipmentDoc(cancelled.po_slug, stopped.slug, update(1, { note: "Jadwal berubah", transit_days: 30 }), WRITER)).rejects.toMatchObject(status(409, "PO_NOT_EDITABLE"));
        await expect(updateShipmentDoc(completed.po_slug, own.slug, update(1, { reference: "BL-2" }), WRITER)).rejects.toMatchObject(status(422, "REASON_REQUIRED"));
        expect((await updateShipmentDoc(completed.po_slug, own.slug, update(1, { reference: "BL-2", note: "Koreksi" }), WRITER)).shipment.revision).toBe(2);
    });

    test("D1 (Q3): after arrival the items and the shipping date lock; a refused update keeps the shipment", async () => {
        const { po, shipment } = await seeded({ arrived_on: day("2026-01-09") });
        const before = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id }, include: { items: true } });

        await expect(updateShipmentDoc(po.po_slug, shipment.slug, update(1, { items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 500 }] }), WRITER))
            .rejects.toMatchObject(status(409, "SHIPMENT_ALREADY_RECEIVED"));
        await expect(updateShipmentDoc(po.po_slug, shipment.slug, update(1, { transit_days: 40 }), WRITER))
            .rejects.toMatchObject(status(409, "SHIPMENT_ALREADY_RECEIVED"));
        await expect(updateShipmentDoc(po.po_slug, shipment.slug, update(1, { transit_days: null }), WRITER))
            .rejects.toMatchObject(status(409, "SHIPMENT_ALREADY_RECEIVED"));

        const after = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id }, include: { items: true } });
        expect(after).toEqual(before);
        expect(await changes(po.po_id)).toHaveLength(0);
        // The reference and the ETA stay editable.
        expect((await updateShipmentDoc(po.po_slug, shipment.slug, update(1, { reference: "BL-2" }), WRITER)).shipment.revision).toBe(2);
    });

    test("a shipment that has not arrived keeps its shipping date and has its days editable", async () => {
        const { po, shipment } = await seeded();

        await updateShipmentDoc(po.po_slug, shipment.slug, update(1, { transit_days: 28, note: "Jadwal kirim berubah" }), WRITER);

        expect((await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id } })).revision).toBe(2);
    });

    test("cross-PO guards: a shipment or item of another PO answers 404", async () => {
        const { po, shipment } = await seeded();
        const other = await seedTrackingPo({ quantities: [100] });
        const foreignShipment = await seedShipment(other, { items: [{ index: 0, qty: 1 }] });

        await expect(updateShipmentDoc(po.po_slug, foreignShipment.slug, update(1, { note: "Jadwal berubah", transit_days: 58 }), WRITER)).rejects.toMatchObject(status(404));
        await expect(updateShipmentDoc(po.po_slug, "missing", update(1, { note: "Jadwal berubah", transit_days: 58 }), WRITER)).rejects.toMatchObject(status(404));
        await expect(updateShipmentDoc(po.po_slug, shipment.slug, update(1, { items: [{ po_item_slug: other.po_item_slugs[0]!, quantity: 5 }] }), WRITER))
            .rejects.toMatchObject(status(404));
        expect((await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: foreignShipment.id } })).revision).toBe(1);
        expect(await prisma.purchaseTrackingShipmentItem.count({ where: { shipment_id: shipment.id } })).toBe(1);
    });

    test("AC8: a reader, and a writer outside the PO category, cannot update", async () => {
        const { po, shipment } = await seeded({}, { category: "IMPORT" });
        const localWriter = trackingActor([TRACKING_PERMS.read, TRACKING_PERMS.write, TRACKING_PERMS.localRead], "local-writer");

        await expect(updateShipmentDoc(po.po_slug, shipment.slug, update(1, { note: "Jadwal berubah", transit_days: 58 }), TRACKING_READER)).rejects.toMatchObject(status(403));
        await expect(updateShipmentDoc(po.po_slug, shipment.slug, update(1, { note: "Jadwal berubah", transit_days: 58 }), localWriter)).rejects.toMatchObject(status(404));
        expect((await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id } })).revision).toBe(1);
    });

    test("replay: the first result returns after a revision increment and after cancellation; another body conflicts", async () => {
        const { po, shipment } = await seeded();
        const body = update(1, { note: "Jadwal berubah", transit_days: 30 });
        const first = await updateShipmentDoc(po.po_slug, shipment.slug, body, WRITER);
        await updateShipmentDoc(po.po_slug, shipment.slug, update(2, { note: "Jadwal berubah", transit_days: 34 }), WRITER);

        expect(await updateShipmentDoc(po.po_slug, shipment.slug, body, WRITER)).toEqual({ shipment: first.shipment, replayed: true, changed: false });
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { status: "CANCELLED" } });
        expect(await updateShipmentDoc(po.po_slug, shipment.slug, body, WRITER)).toEqual({ shipment: first.shipment, replayed: true, changed: false });
        await expect(updateShipmentDoc(po.po_slug, shipment.slug, { ...body, transit_days: 38 }, WRITER)).rejects.toMatchObject(status(409, "IDEMPOTENCY_CONFLICT"));
        expect(await changes(po.po_id)).toHaveLength(2);
        expect((await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id } })).revision).toBe(3);
    });

    test("the PO version stays unchanged", async () => {
        const { po, shipment } = await seeded();
        const version = await poVersion(po.po_id);

        await updateShipmentDoc(po.po_slug, shipment.slug, update(1, { note: "Jadwal berubah", transit_days: 23 }), WRITER);

        expect(await poVersion(po.po_id)).toBe(version);
    });

    test("a production record keeps its fields when its PO Item shipments change (separate aggregates)", async () => {
        const { po, shipment } = await seeded();
        await seedProduction(po, 0, { stage: "READY_TO_SHIP", blocker_note: "Cek mutu" });

        await updateShipmentDoc(po.po_slug, shipment.slug, update(1, { note: "Jadwal berubah", transit_days: 23 }), WRITER);

        expect(await prisma.purchaseTrackingProduction.findFirstOrThrow({ where: { po_id: po.po_id } })).toMatchObject({ stage: "READY_TO_SHIP", blocker_note: "Cek mutu", revision: 1 });
    });
});

// M4 (D03, S02, S11, BR21): the journal row is written last. A real database failure at that insert must roll back the
// resource write before it. The journal column `actor_id` is VARCHAR(36); an actor whose id is longer than that, with a
// normal audit email, fails exactly that insert (SQLSTATE 22001) and nothing else. No trigger or schema change is used.
describe("rollback when the journal insert fails", () => {
    oldRowShipments();
    const LONG_ID_ACTOR: RequestUser = { ...WRITER, id: `long-${"x".repeat(60)}` };
    const failure = (run: () => Promise<unknown>) => run().then(() => null, (error: unknown) => error);

    test("a new shipment and its allocations do not survive", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const error = await failure(() => createShipmentDoc(po.po_slug, createBody(po, [{ index: 0, qty: 10 }]), LONG_ID_ACTOR));

        expect(error).toBeInstanceOf(Error);
        expect(String((error as Error).message)).toMatch(/too long|22001/i);
        expect(await prisma.purchaseTrackingShipment.count({ where: { po_id: po.po_id } })).toBe(0);
        expect(await prisma.purchaseTrackingShipmentItem.count({ where: { po_id: po.po_id } })).toBe(0);
        expect(await changes(po.po_id)).toHaveLength(0);
    });

    test("a shipment update keeps its old revision, fields and allocation set", async () => {
        const po = await seedTrackingPo({ quantities: [100, 50] });
        const shipment = await seedShipment(po, { shipped_on: day("2026-01-02"), eta_date: day("2026-01-20"), items: [{ index: 0, qty: 30 }] });

        const error = await failure(() => updateShipmentDoc(po.po_slug, shipment.slug, update(1, {
            transit_days: 58, items: [{ po_item_slug: po.po_item_slugs[1]!, quantity: 5 }],
        }), LONG_ID_ACTOR));

        expect(error).toBeInstanceOf(Error);
        const stored = await prisma.purchaseTrackingShipment.findUniqueOrThrow({ where: { id: shipment.id }, include: { items: true } });
        expect(stored).toMatchObject({ revision: 1, eta_date: day("2026-01-20"), updated_by: "seed@test.local" });
        expect(stored.items.map((row) => [row.po_item_id, Number(row.quantity)])).toEqual([[po.po_item_ids[0]!, 30]]);
        expect(await changes(po.po_id)).toHaveLength(0);
    });

    test("a production record is not created and an existing one keeps its revision", async () => {
        const po = await seedTrackingPo({ quantities: [100, 100] });
        await seedProduction(po, 0, { stage: "WAITING" });

        const created = await failure(() => trackingService.setProduction(po.po_slug, po.po_item_slugs[1]!, production(), LONG_ID_ACTOR));
        const updated = await failure(() => trackingService.setProduction(po.po_slug, po.po_item_slugs[0]!, production({ expected_revision: 1, stage: "READY_TO_SHIP" }), LONG_ID_ACTOR));

        expect([created instanceof Error, updated instanceof Error]).toEqual([true, true]);
        expect(await prisma.purchaseTrackingProduction.count({ where: { po_id: po.po_id } })).toBe(1);
        expect(await prisma.purchaseTrackingProduction.findFirstOrThrow({ where: { po_id: po.po_id } })).toMatchObject({ stage: "WAITING", revision: 1 });
        expect(await changes(po.po_id)).toHaveLength(0);
    });

    test("the same writes succeed with a normal actor id, so the failure above was the journal width alone", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const result = await createShipmentDoc(po.po_slug, createBody(po, [{ index: 0, qty: 10 }]), WRITER);

        expect(result.replayed).toBe(false);
        expect(await changes(po.po_id)).toHaveLength(1);
    });
});
