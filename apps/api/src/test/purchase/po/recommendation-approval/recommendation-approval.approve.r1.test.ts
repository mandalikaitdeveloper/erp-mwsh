import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import type { RecommendationApproveEntryDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import prisma from "../../../../config/prisma.js";
import {
    approveRecommendation, approveRecommendationRequest,
} from "../../../../modules/application/purchase/po/recommendation-approval/recommendation-approval.service.js";
import { RECOMMENDATION_SYSTEM_ACTOR } from "../../../../modules/application/purchase/po/recommendation-approval/recommendation-approval.write.shared.js";
import type { SignOffUnit } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { findApprovalRateSnapshot } from "../../../../modules/application/forecast/rm/internal/rm-work-order.shared.js";
import { cleanupRecommendationStages, deleteSignOffRows } from "../../../fixtures/recommendation-units.js";
import { cleanupRecommendationFlow, discontinueUnit } from "../../../forecast/sign-off/recommendation-flow.fixtures.js";
import {
    cleanupPurchaseProdev, createCandidateItem, createOpenProjection, createPoLine, createProdevWo, createSupplier,
} from "../../../fixtures/legacy-move.fixture.js";
import { LAUNCH } from "../../../prodev/prodev.seed.js";
import {
    addItem, cleanupDecidedPos, coveredUnit, createSnapshot, draftPosOf, holdRows, markPoLinked, only, signedEntry, sleep, valueOf, waitingUnit, whileHeld,
} from "./recommendation-approval.fixtures.js";

// CODE review r1 of be-approve (T42): the approve fixes A1-R1-F1..F7 and A2-R1-F2..F6 at the service. Each test names its finding.
// Discontinue units of 2094, far from the periods of the other files.
const YEAR = 2094;
const ACTOR = { id: "wosg-approve-r1-actor", email: "manager.sc.r1@wosg.test" };

const cleanup = async () => {
    await cleanupDecidedPos();
    await prisma.recommendationActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "recommendation:approve:" } } });
    await deleteSignOffRows({ signer_email: ACTOR.email });
    await cleanupRecommendationStages();
    await cleanupPurchaseProdev();
    await cleanupRecommendationFlow();
    await prisma.exchangeRateHistory.deleteMany({ where: { work_orders: { none: {} }, purchase_orders: { none: {} } } });
};
beforeEach(cleanup);
afterAll(cleanup);

const approve = (entries: RecommendationApproveEntryDTO[], grouping?: "MERGE" | "SEPARATE") =>
    approveRecommendation({ entries, ...(grouping ? { grouping } : {}), actor: ACTOR });

const rowsWritten = async () => ({
    approvers: await prisma.recommendationSignOff.count({ where: { signer_email: ACTOR.email } }),
    changes: await prisma.rMWorkOrderChange.count({ where: { type: "APPROVED", created_by: ACTOR.email } }),
    approvedWorkOrders: await prisma.rMWorkOrder.count({ where: { approved_by: ACTOR.email } }),
    draftPos: await prisma.purchaseOrder.count({ where: { created_by: RECOMMENDATION_SYSTEM_ACTOR } }),
    allocations: await prisma.pOWorkOrderAllocation.count({ where: { created_by: RECOMMENDATION_SYSTEM_ACTOR } }),
    events: await prisma.recommendationUnitEvent.count({ where: { actor_email: ACTOR.email } }),
});

describe("R3-F2: whileHeld releases the holder when the start fails", () => {
    test("Given a start that throws at once and a wait that never ends, then whileHeld throws, and the holder is released and settled", async () => {
        const holder = await holdRows((tx) => tx.$executeRaw`SELECT 1`, async () => undefined);

        await expect(whileHeld(holder, () => { throw new Error("start fails"); })).rejects.toThrow();

        expect(await Promise.race([holder.done.then(() => "settled", () => "settled"), sleep(2000).then(() => "open")])).toBe("settled");
    }, 30_000);
});

describe("A1-R1-F8: the last write batch fails", () => {
    test("Given the insert of the unit events (the last batch of a signed unit) fails in the database, then the APPROVER rows, the WO approval, the change rows, and the Draft PO of the earlier batches roll back", async () => {
        const a = await createSupplier("a", "LOCAL");
        const { entry } = await waitingUnit(discontinueUnit(8, YEAR), [{ suffix: "LB1", quantity: 5, supplierId: a.id }]);
        const before = await rowsWritten();
        await prisma.$executeRaw`CREATE OR REPLACE FUNCTION t42_fail_event_insert() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 't42: the last batch fails'; END $$ LANGUAGE plpgsql`;
        await prisma.$executeRaw`CREATE TRIGGER t42_fail_event_insert BEFORE INSERT ON recommendation_unit_events FOR EACH ROW EXECUTE FUNCTION t42_fail_event_insert()`;
        try {
            await expect(approve([entry])).rejects.toThrow();
        } finally {
            await prisma.$executeRaw`DROP TRIGGER IF EXISTS t42_fail_event_insert ON recommendation_unit_events`;
            await prisma.$executeRaw`DROP FUNCTION IF EXISTS t42_fail_event_insert()`;
        }

        expect(await rowsWritten()).toEqual(before);
        expect(before).toMatchObject({ approvers: 0, draftPos: 0, allocations: 0, events: 0 });
        // The same request goes through when the failure is gone: the unit stayed WAITING_APPROVAL.
        expect(await approve([entry])).toMatchObject({ approved_count: 1, draft_po_count: 1 });
        expect(await rowsWritten()).toMatchObject({ approvers: 1, draftPos: 1, allocations: 1, events: 1 });
    });
});

describe("A1-R1-F1: the Projection rows join the global lock order", () => {
    test("Given a Prodev writer that holds the Projection FOR UPDATE and then wants the item, then the approve waits for the Projection before it takes the item, and both commit (no deadlock)", async () => {
        const a = await createSupplier("a", "LOCAL");
        const item = await createCandidateItem("PK1", a.id);
        const projection = await createOpenProjection("pk", item);
        await createProdevWo({ itemId: item.id, projectionId: projection.projectionId, quantity: 12, status: "DRAFT", month: LAUNCH.month, year: LAUNCH.year });
        const unit: SignOffUnit = { scope: "PRODEV", projectionId: projection.projectionId, month: LAUNCH.month, year: LAUNCH.year };
        const { entry } = await signedEntry(unit);
        // The Prodev upsert order of another month: the Projection FOR UPDATE, then the item FOR SHARE (work-order.service.ts).
        const writer = await holdRows(
            (tx) => tx.$executeRaw`SELECT id FROM prodev_projections WHERE id = ${projection.projectionId} FOR UPDATE`,
            (tx) => tx.$executeRaw`SELECT id FROM items WHERE id = ${item.id} FOR SHARE`,
        );

        // Both settle before the assertion, so a deadlock victim never leaves a running transaction for the next test.
        const { result, held } = await whileHeld(writer, () => approve([entry]));

        expect(held.status).toBe("fulfilled");
        expect(valueOf(result)).toMatchObject({ approved_count: 1, draft_po_count: 1 });
    });
});

describe("A1-R1-F2, A2-R1-F2: the lock set and the supplier map cover every WO above 0", () => {
    test("Given X is fully allocated (no line) and its preferred supplier changes while the approve waits for the item lock, then the unit is SKIPPED with SUPPLIER_CHANGED and nothing is written", async () => {
        const a = await createSupplier("a", "LOCAL");
        const b = await createSupplier("b", "LOCAL");
        const unit = discontinueUnit(1, YEAR);
        const { item, entry } = await coveredUnit(unit, "SC1", a.id);
        const before = await rowsWritten();
        const holder = await holdRows(
            (tx) => tx.$executeRaw`SELECT id FROM items WHERE id = ${item.id} FOR UPDATE`,
            async (tx) => {
                await tx.itemSupplier.deleteMany({ where: { item_id: item.id } });
                await tx.itemSupplier.create({ data: { item_id: item.id, supplier_id: b.id, unit_price: 10, currency: "IDR", is_preferred: true } });
            },
        );

        const { result, held } = await whileHeld(holder, () => approve([entry]));

        expect(held.status).toBe("fulfilled");
        expect(valueOf(result).results[0]).toMatchObject({ result: "SKIPPED", cause: "SUPPLIER_CHANGED" });
        expect(await rowsWritten()).toEqual(before);
    });

    test("A1-R2-F1, A2-R2-F1: Given the preferred supplier of an item with a remainder of 10 changes from A to a USD supplier B while the approve waits, and no rate snapshot exists, then the unit is SKIPPED with SUPPLIER_CHANGED (not RATE_MISSING) and a single-unit request answers 409 RECOMMENDATION_SUPPLIER_CHANGED", async () => {
        const a = await createSupplier("a", "IMPORT");
        const b = await createSupplier("b", "IMPORT");
        const unit = discontinueUnit(9, YEAR);
        const { items, entry } = await waitingUnit(unit, [{ suffix: "SR1", quantity: 10, supplierId: a.id }]);
        const itemId = items[0]!.item.id;
        const before = await rowsWritten();
        // R3-F3: the scenario needs "no valid snapshot". A snapshot that a WO or a PO still references survives the cleanup, so assert it.
        expect(await findApprovalRateSnapshot(prisma)).toBeNull();
        const swap = () => holdRows(
            (tx) => tx.$executeRaw`SELECT id FROM items WHERE id = ${itemId} FOR UPDATE`,
            async (tx) => {
                await tx.itemSupplier.deleteMany({ where: { item_id: itemId } });
                await tx.itemSupplier.create({ data: { item_id: itemId, supplier_id: b.id, unit_price: 10, currency: "USD", is_preferred: true } });
            },
        );

        const batch = await whileHeld(await swap(), () => approve([entry]));

        expect(batch.held.status).toBe("fulfilled");
        expect(valueOf(batch.result).results[0]).toMatchObject({ result: "SKIPPED", cause: "SUPPLIER_CHANGED" });
        expect(await rowsWritten()).toEqual(before);
        // The link is B now. Put it back to A for the single-unit request, then swap again while the request waits.
        await prisma.itemSupplier.deleteMany({ where: { item_id: itemId } });
        await prisma.itemSupplier.create({ data: { item_id: itemId, supplier_id: a.id, unit_price: 10, currency: "IDR", is_preferred: true } });

        const single = await whileHeld(await swap(), () => approveRecommendationRequest({ body: { idempotency_key: crypto.randomUUID(), units: [entry] }, actor: ACTOR }));

        expect(single.held.status).toBe("fulfilled");
        expect(single.result).toMatchObject({ status: "rejected", reason: { statusCode: 409, code: "RECOMMENDATION_SUPPLIER_CHANGED" } });
        expect(await rowsWritten()).toEqual(before);
    });

    test("Given X is fully allocated and Purchase cancels 10 while the approve waits for the WO lock, then the unit is APPROVED with one Draft PO line of 10 (the supplier did not change)", async () => {
        const a = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(2, YEAR);
        const { wo, entry } = await coveredUnit(unit, "CN1", a.id);
        const holder = await holdRows(
            (tx) => tx.$executeRaw`SELECT id FROM rm_work_orders WHERE id = ${wo.id} FOR UPDATE`,
            (tx) => tx.pOWorkOrderAllocation.updateMany({ where: { work_order_id: wo.id }, data: { cancelled_qty: 10 } }),
        );

        const { result, held } = await whileHeld(holder, () => approve([entry]));

        expect(held.status).toBe("fulfilled");
        const outcome = valueOf(result);
        expect(outcome.results[0]).toMatchObject({ result: "APPROVED", cause: null });
        expect(outcome.draft_po_count).toBe(1);
        const added = await prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: wo.id, recommendation_sign_off_id: { not: null }, created_by: RECOMMENDATION_SYSTEM_ACTOR } });
        expect(added.map((row) => row.allocated_qty.toNumber())).toEqual([10]);
    });
});

describe("A1-R1-F3, A2-R1-F4: the period check covers every WO of the unit", () => {
    test("Given a WO of 30 in an open period and a WO of 0 in a FINALIZED period, then the unit is SKIPPED with RM_PERIOD_FINALIZED and nothing is written", async () => {
        const a = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(3, YEAR);
        const { items, entry } = await waitingUnit(unit, [{ suffix: "FZ1", quantity: 30, supplierId: a.id }, { suffix: "FZ0", quantity: 0, supplierId: a.id }]);
        await prisma.rMForecast.create({
            data: {
                item_id: items[1]!.item.id, item_type: "RM", month: unit.month, year: unit.year, status: "FINALIZED",
                base_forecast: 1, final_forecast: 1, forecast_for: new Date(Date.UTC(YEAR, 7, 1)), generated_in: new Date(Date.UTC(YEAR, 6, 1)),
            },
        });
        const before = await rowsWritten();

        const outcome = await approve([entry]);

        expect(outcome.results[0]).toMatchObject({ result: "SKIPPED", cause: "RM_PERIOD_FINALIZED" });
        expect(await rowsWritten()).toEqual(before);
    });
});

describe("A2-R1-F3: the rate is required only for a line that is made", () => {
    test("Given a WO of 100 that is fully allocated on a USD link and no valid rate snapshot, then the unit is APPROVED with no Draft PO (not RATE_MISSING)", async () => {
        const usd = await createSupplier("usd", "IMPORT");
        const unit = discontinueUnit(4, YEAR);
        const { entry } = await coveredUnit(unit, "UR1", usd.id);

        const outcome = await approve([entry]);

        expect(outcome.results[0]).toMatchObject({ result: "APPROVED", cause: null, draft_pos: [] });
        expect(outcome).toMatchObject({ approved_count: 1, draft_po_count: 0 });
    });
});

describe("A1-R1-F4: one rate snapshot, chosen after the locks", () => {
    test("Given a refresh stores USD 16200 while the approve waits for the item lock, then the WO approval and the Draft PO store the new snapshot", async () => {
        const first = await createSnapshot(16000, new Date(Date.now() - 60_000));
        const usd = await createSupplier("usd", "IMPORT");
        const unit = discontinueUnit(5, YEAR);
        const { items, entry } = await waitingUnit(unit, [{ suffix: "RS1", quantity: 5, supplierId: usd.id, currency: "USD" }]);
        let second: { id: string } | null = null;
        const holder = await holdRows(
            (tx) => tx.$executeRaw`SELECT id FROM items WHERE id = ${items[0]!.item.id} FOR UPDATE`,
            async (tx) => { second = await tx.exchangeRateHistory.create({ data: { usd_sell: 16200, cny_sell: 2200, eur_sell: 17500, jpy_sell: 100, fetched_at: new Date() } }); },
        );

        const { result, held } = await whileHeld(holder, () => approve([entry]));

        expect(held.status).toBe("fulfilled");
        valueOf(result);
        expect(second).not.toBeNull();
        expect(second!.id).not.toBe(first.id);
        const approved = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: items[0]!.workOrder.id }, select: { exchange_rate_history_id: true } });
        expect(approved.exchange_rate_history_id).toBe(second!.id);
        const po = only(await draftPosOf(usd.id));
        expect(po.exchange_rate.toNumber()).toBe(16200);
    });
});

describe("A1-R1-F5: quantities stay exact from the plan to the stored line", () => {
    test("Given a WO of 1000000000 (the PO line bound, BR28) with an active allocation of 0.01, then the line and the allocation store 999999999.99", async () => {
        const a = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(6, YEAR);
        const { item, workOrder } = await addItem(unit, { suffix: "BIG1", quantity: 1_000_000_000, supplierId: a.id, price: 0 });
        const { po } = await createPoLine({ key: "big", supplierId: a.id, currency: "IDR", itemId: item.id, allocations: [{ workOrderId: workOrder.id, qty: 0.01 }] });
        await markPoLinked(po.id);
        const { entry } = await signedEntry(unit);

        await approve([entry]);

        const line = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { item_id: item.id, po: { created_by: RECOMMENDATION_SYSTEM_ACTOR } }, include: { allocations: true } });
        expect(line.ordered_qty.toFixed(2)).toBe("999999999.99");
        expect(only(line.allocations).allocated_qty.toFixed(2)).toBe("999999999.99");
    });
});

describe("A1-R1-F7, A2-R1-F6: one form of the sign-off ids", () => {
    test("Given the maker id in upper case on the first request, then the unit is APPROVED; the same body with the lower-case id and the same key replays that result", async () => {
        const a = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(7, YEAR);
        const { entry, makerId } = await waitingUnit(unit, [{ suffix: "UP1", quantity: 5, supplierId: a.id }]);
        const key = crypto.randomUUID();
        const upper: RecommendationApproveEntryDTO = { ...entry, maker_sign_off_id: makerId.toUpperCase() } as RecommendationApproveEntryDTO;
        const lower: RecommendationApproveEntryDTO = { ...entry, maker_sign_off_id: makerId } as RecommendationApproveEntryDTO;

        const { data: first } = await approveRecommendationRequest({ body: { idempotency_key: key, units: [upper] }, actor: ACTOR });
        const { data: replay } = await approveRecommendationRequest({ body: { idempotency_key: key, units: [lower] }, actor: ACTOR });

        expect(first.results[0]).toMatchObject({ result: "APPROVED" });
        expect(first.replayed).toBe(false);
        expect(replay).toEqual({ ...first, replayed: true });
        const approver = await prisma.recommendationSignOff.findFirstOrThrow({ where: { signer_email: ACTOR.email, role: "APPROVER" } });
        expect(approver.maker_sign_off_id).toBe(makerId);
    });
});
