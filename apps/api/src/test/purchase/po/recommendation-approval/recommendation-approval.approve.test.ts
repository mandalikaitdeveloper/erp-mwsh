import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import type { RecommendationApproveEntryDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import { addToPoDefaultDate } from "@erp/shared/purchase/po/po-date-rule";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import prisma from "../../../../config/prisma.js";
import {
    approveInTransaction, approveRecommendation,
} from "../../../../modules/application/purchase/po/recommendation-approval/recommendation-approval.service.js";
import { RECOMMENDATION_SYSTEM_ACTOR } from "../../../../modules/application/purchase/po/recommendation-approval/recommendation-approval.write.shared.js";
import { loadUnitContent, type SignOffUnit } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { computeRecommendationState, lockUnits, unitsOfWorkOrders } from "../../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { lockRecommendationActionUnits } from "../../../../modules/application/forecast/internal/sign-off/recommendation-unit-lock.shared.js";
import { cleanupRecommendationStages, deleteSignOffRows, setRecommendationStage, unitShape } from "../../../fixtures/recommendation-units.js";
import { statementsOf } from "../../../fixtures/statements.js";
import { createItemRm, createWorkOrder } from "../../../forecast/sign-off/sign-off.fixtures.js";
import {
    cleanupRecommendationFlow, createFlowWorkOrder, discontinueUnit, insertSignOffRow, periodOf,
} from "../../../forecast/sign-off/recommendation-flow.fixtures.js";
import {
    SUPPLIER_PREFIX, cleanupPurchaseProdev, createCandidateItem, createOpenProjection, createPoLine, createProdevWo, createSupplier,
} from "../candidates/prodev-source.fixture.js";
import { approvePurchaseOrderData, submitCompleteDraft } from "../po-gate.fixture.js";
import type { RequestUser } from "../../../../types/index.js";
import { LAUNCH } from "../../../prodev/prodev.seed.js";

// T36 (be-approve): the writes of the approve (flow.md → Approve algorithm, steps 3 to 6). The tests call the service
// `approveRecommendation`; the route and the key, stage, id, and fingerprint checks come in T37, so every unit here passes
// them. A Discontinue unit is one unit per month, so each file keeps its own years (2071 here, far from the other files).
const YEAR = 2071;
const ACTOR = { id: "wosg-approve-actor", email: "manager.sc@wosg.test" };

/** The rows that a submit and an approve add to a Draft PO of the approve (the Purchase clause of AC37). */
const cleanupDecidedPos = async () => {
    const mine = { supplier: { slug: { startsWith: SUPPLIER_PREFIX } } };
    const pos = await prisma.purchaseOrder.findMany({ where: mine, select: { id: true } });
    if (pos.length === 0) return;
    const poIds = pos.map((po) => po.id);
    await prisma.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order_id: { in: poIds } } } });
    await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
    // The allocations go with the stage and approve rows; the lines and the number rows go with `cleanupPurchaseProdev`.
};

const cleanup = async () => {
    // The rows of the approve first: an APPROVER row restricts the MAKER row of the stage fixture, and its allocations and events restrict it.
    await cleanupDecidedPos();
    await deleteSignOffRows({ signer_email: ACTOR.email });
    // The stage rows restrict a Prodev Projection, so they go before the Prodev cleanup of `cleanupPurchaseProdev`.
    await cleanupRecommendationStages();
    await cleanupPurchaseProdev();
    // The number series of the Purchase clause of AC37 (the date of its PO is in the year of the unit, YEAR + 1).
    await prisma.purchaseOrderNumberSequence.deleteMany({ where: { prefix: { in: ["POL", "POI"] }, period_key: { startsWith: String(YEAR + 1) } } });
    await cleanupRecommendationFlow();
    await prisma.exchangeRateHistory.deleteMany({ where: { work_orders: { none: {} }, purchase_orders: { none: {} } } });
};
beforeEach(cleanup);
afterAll(cleanup);

const refOf = (unit: SignOffUnit) => {
    if (unit.scope === "RM_GROUP") return { kind: "RM_GROUP" as const, key: unit.group, month: unit.month, year: unit.year };
    if (unit.scope === "PRODEV") return { kind: "PRODEV" as const, key: unit.projectionId, month: unit.month, year: unit.year };
    return { kind: "DISCONTINUE" as const, key: "DISCONTINUE", month: unit.month, year: unit.year };
};

type ItemSpec = {
    suffix: string; quantity: number; supplierId?: number; currency?: "IDR" | "USD"; price?: number; minBuy?: number;
    priority?: "PRIORITY" | "NON_PRIORITY"; source?: "GENERAL" | "DISCONTINUE";
};

/** An item with a preferred supplier link and its WO in the period of the unit. A General WO joins the group unit of its item. */
async function addItem(unit: SignOffUnit, spec: ItemSpec) {
    const item = await createItemRm(spec.suffix, "NONE");
    if (spec.supplierId !== undefined) {
        await prisma.itemSupplier.create({
            data: {
                item_id: item.id, supplier_id: spec.supplierId, unit_price: spec.price ?? 10, currency: spec.currency ?? "IDR",
                min_buy: spec.minBuy === undefined ? null : new Prisma.Decimal(spec.minBuy), is_preferred: true,
            },
        });
    }
    const workOrder = await createWorkOrder(item.id, spec.quantity, { source: spec.source ?? (unit.scope === "DISCONTINUE" ? "DISCONTINUE" : "GENERAL"), period: periodOf(unit) });
    if (spec.priority) await prisma.rMWorkOrder.update({ where: { id: workOrder.id }, data: { priority: spec.priority } });
    return { item, workOrder };
}

/** The unit that holds a General WO now (its planning group), for a test that needs an RM_GROUP unit. */
async function groupUnitOf(workOrder: { id: number; item_id: string | null; month: number; year: number }): Promise<SignOffUnit> {
    const [unit] = await unitsOfWorkOrders(prisma, [{ id: workOrder.id, rm_id: null, item_id: workOrder.item_id, month: workOrder.month, year: workOrder.year, source: "GENERAL", prodev_projection_id: null }]);
    return unit as SignOffUnit;
}

/** The SIGNED entry that the screen sends for a unit in WAITING_APPROVAL. */
async function signedEntry(unit: SignOffUnit): Promise<{ entry: RecommendationApproveEntryDTO; makerId: string; fingerprint: string }> {
    const { maker } = await setRecommendationStage(unit, "WAITING_APPROVAL");
    const fingerprint = (await loadUnitContent(prisma, unit)).fingerprint;
    return { entry: { mode: "SIGNED", unit: refOf(unit), fingerprint, maker_sign_off_id: maker!.id }, makerId: maker!.id, fingerprint };
}

/** A WAITING_APPROVAL Discontinue unit with its items. */
async function waitingUnit(unit: SignOffUnit, specs: ItemSpec[]) {
    const items = [];
    for (const spec of specs) items.push(await addItem(unit, spec));
    return { items, ...(await signedEntry(unit)) };
}

const approve = (entries: RecommendationApproveEntryDTO[], grouping?: "MERGE" | "SEPARATE") =>
    approveRecommendation({ entries, ...(grouping ? { grouping } : {}), actor: ACTOR });

const createSnapshot = (usd = 16000, fetchedAt = new Date()) =>
    prisma.exchangeRateHistory.create({ data: { usd_sell: usd, cny_sell: 2200, eur_sell: 17500, jpy_sell: 100, fetched_at: fetchedAt } });

const draftPosOf = (supplierId: number) => prisma.purchaseOrder.findMany({
    where: { supplier_id: supplierId },
    include: { items: { include: { allocations: true } } },
    orderBy: { created_at: "asc" },
});

/** Every row the approve can write, as counts. A skipped unit leaves them as they were. */
const writtenRows = async (supplierIds: number[]) => ({
    approvers: await prisma.recommendationSignOff.count({ where: { signer_email: ACTOR.email } }),
    approvedWorkOrders: await prisma.rMWorkOrder.count({ where: { status: "APPROVED", item: { sku: { startsWith: "WOSG-" } } } }),
    changes: await prisma.rMWorkOrderChange.count({ where: { type: "APPROVED", item: { sku: { startsWith: "WOSG-" } } } }),
    purchaseOrders: await prisma.purchaseOrder.count({ where: { supplier_id: { in: supplierIds } } }),
    allocations: await prisma.pOWorkOrderAllocation.count({ where: { recommendation_sign_off_id: { not: null } } }),
    events: await prisma.recommendationUnitEvent.count({ where: { actor_email: ACTOR.email } }),
});

const only = <T>(rows: readonly T[]): T => {
    expect(rows).toHaveLength(1);
    return rows[0] as T;
};

describe("approve writes (flow.md → Approve algorithm, step 6)", () => {
    test("AC7, AC7b, AB-link: Given a unit with 5 WOs above 0 and one of 0, then the 5 are APPROVED with the level-2 snapshot, the 0 stays DRAFT with no change row, and each APPROVED change row holds the unit identity", async () => {
        const snapshot = await createSnapshot();
        const supplier = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(1, YEAR);
        const specs: ItemSpec[] = ["W1", "W2", "W3", "W4", "W5"].map((suffix, index) => ({ suffix, quantity: 10 + index, supplierId: supplier.id }));
        const { items, makerId, fingerprint } = await waitingUnit(unit, [...specs, { suffix: "W0", quantity: 0, supplierId: supplier.id }]);

        const outcome = await approve([{ mode: "SIGNED", unit: refOf(unit), fingerprint, maker_sign_off_id: makerId }]);

        expect(outcome).toMatchObject({ approved_count: 1, skipped_count: 0, already_approved_count: 0, confirmed_empty_count: 0, draft_po_count: 1 });
        const approved = await prisma.rMWorkOrder.findMany({ where: { id: { in: items.slice(0, 5).map((row) => row.workOrder.id) } } });
        for (const row of approved) {
            expect(row).toMatchObject({ status: "APPROVED", approved_by: ACTOR.email, updated_by: ACTOR.email, version: 2, exchange_rate_history_id: snapshot.id, approved_signature_id: null });
            expect(row.approved_by_name).toBe(ACTOR.email);
            expect(row.approved_at).not.toBeNull();
        }
        const zero = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: items[5]!.workOrder.id } });
        expect(zero).toMatchObject({ status: "DRAFT", version: 1, approved_by: null });
        expect(await prisma.rMWorkOrderChange.count({ where: { work_order_id: zero.id } })).toBe(0);

        const changes = await prisma.rMWorkOrderChange.findMany({ where: { type: "APPROVED", work_order_id: { in: approved.map((row) => row.id) } } });
        expect(changes).toHaveLength(5);
        for (const change of changes) {
            // The three unit identity columns of the approved WO (P3-R3-F8): a Discontinue unit has no group and no Projection.
            expect(change).toMatchObject({ unit_scope: "DISCONTINUE", unit_planning_group: null, unit_prodev_projection_id: null, created_by: ACTOR.email });
            expect(change.before).toMatchObject({ status: "DRAFT", version: 1 });
            expect(change.after).toMatchObject({
                status: "APPROVED", version: 2, approved_by: ACTOR.email, approved_signature_id: null,
                exchange_rate_history_id: snapshot.id, exchange_rate_fetched_at: snapshot.fetched_at.toISOString(),
            });
        }
        const approver = await prisma.recommendationSignOff.findFirstOrThrow({ where: { ...unitShape(unit), role: "APPROVER", ended_at: null } });
        expect(approver).toMatchObject({ maker_sign_off_id: makerId, fingerprint, signer_email: ACTOR.email, signer_account_id: ACTOR.id, is_empty_confirmation: false });
        expect((await computeRecommendationState(prisma, unit))).toMatchObject({ approvalStage: "APPROVED" });
    });

    test("AC10: Given supplier A with 3 PRIORITY and 5 NON_PRIORITY lines and supplier B with 2, then Merge stores 2 Draft POs and each allocation links the APPROVER row and holds the WO Priority", async () => {
        const a = await createSupplier("a", "LOCAL");
        const b = await createSupplier("b", "LOCAL");
        const unit = discontinueUnit(2, YEAR);
        const specs: ItemSpec[] = [
            ...[1, 2, 3].map((n): ItemSpec => ({ suffix: `AP${n}`, quantity: 5, supplierId: a.id, priority: "PRIORITY" })),
            ...[1, 2, 3, 4, 5].map((n): ItemSpec => ({ suffix: `AN${n}`, quantity: 5, supplierId: a.id })),
            ...[1, 2].map((n): ItemSpec => ({ suffix: `BN${n}`, quantity: 5, supplierId: b.id })),
        ];
        const { entry, makerId } = await waitingUnit(unit, specs);

        const outcome = await approve([entry], "MERGE");

        expect(outcome.draft_po_count).toBe(2);
        const poA = only(await draftPosOf(a.id));
        const poB = only(await draftPosOf(b.id));
        expect([poA.items.length, poB.items.length]).toEqual([8, 2]);
        const approver = await prisma.recommendationSignOff.findFirstOrThrow({ where: { maker_sign_off_id: makerId }, select: { id: true, role: true, is_empty_confirmation: true } });
        expect(approver).toMatchObject({ role: "APPROVER", is_empty_confirmation: false });
        const allocations = poA.items.flatMap((line) => line.allocations);
        expect(allocations).toHaveLength(8);
        for (const allocation of allocations) expect(allocation.recommendation_sign_off_id).toBe(approver.id);
        expect(allocations.filter((allocation) => allocation.work_order_priority === "PRIORITY")).toHaveLength(3);
        expect(allocations.filter((allocation) => allocation.work_order_priority === "NON_PRIORITY")).toHaveLength(5);
        expect(poA).toMatchObject({ status: "DRAFT", created_by: RECOMMENDATION_SYSTEM_ACTOR, updated_by: RECOMMENDATION_SYSTEM_ACTOR, source: "FORECAST_WORK_ORDER", version: 1 });
        expect(outcome.results[0]!.draft_pos.map((po) => po.po_slug).sort()).toEqual([poA.slug, poB.slug].sort());
    });

    test("AC10: Given the same units, then Separate stores 3 Draft POs (A by Priority) and without a grouping the counts differ, so 409 RECOMMENDATION_GROUPING_REQUIRED writes nothing", async () => {
        const a = await createSupplier("a", "LOCAL");
        const b = await createSupplier("b", "LOCAL");
        const unit = discontinueUnit(3, YEAR);
        const specs: ItemSpec[] = [
            { suffix: "AP1", quantity: 5, supplierId: a.id, priority: "PRIORITY" },
            { suffix: "AN1", quantity: 5, supplierId: a.id },
            { suffix: "BN1", quantity: 5, supplierId: b.id },
        ];
        const { entry } = await waitingUnit(unit, specs);
        const before = await writtenRows([a.id, b.id]);

        await expect(approve([entry])).rejects.toMatchObject({ statusCode: 409, code: "RECOMMENDATION_GROUPING_REQUIRED", details: { merge_po_count: 2, separate_po_count: 3 } });
        expect(await writtenRows([a.id, b.id])).toEqual(before);

        const outcome = await approve([entry], "SEPARATE");
        expect(outcome.draft_po_count).toBe(3);
        const posA = await draftPosOf(a.id);
        expect(posA).toHaveLength(2);
        expect(posA.map((po) => po.items.flatMap((line) => line.allocations.map((allocation) => allocation.work_order_priority)))).toEqual(
            expect.arrayContaining([["PRIORITY"], ["NON_PRIORITY"]]),
        );
    });

    test("AC10b: Given supplier A prices X in IDR and Y in USD, then 2 Draft POs, each with one currency, and the USD draft stores the rate and the date of the snapshot that the WO approval locked", async () => {
        const snapshot = await createSnapshot(16123.45);
        const a = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(4, YEAR);
        const { items, entry } = await waitingUnit(unit, [
            { suffix: "X1", quantity: 5, supplierId: a.id },
            { suffix: "Y1", quantity: 5, supplierId: a.id, currency: "USD", price: 2.5 },
        ]);

        await approve([entry]);
        // A later snapshot never changes the stored draft (P3-R6-F5, P3-R5-F4).
        await createSnapshot(99999, new Date(Date.now() + 3_600_000));

        const pos = await draftPosOf(a.id);
        expect(pos.map((po) => po.currency).sort()).toEqual(["IDR", "USD"]);
        const usd = pos.find((po) => po.currency === "USD")!;
        expect(usd.exchange_rate.toNumber()).toBe(16123.45);
        expect(usd.exchange_rate_date?.toISOString().slice(0, 10)).toBe(snapshot.fetched_at.toISOString().slice(0, 10));
        expect(usd.items).toHaveLength(1);
        expect(usd.items[0]!.unit_price.toNumber()).toBe(2.5);
        const idr = pos.find((po) => po.currency === "IDR")!;
        expect(idr.exchange_rate.toNumber()).toBe(1);
        expect(idr.exchange_rate_date).toBeNull();
        const approvedWos = await prisma.rMWorkOrder.findMany({ where: { id: { in: items.map((row) => row.workOrder.id) } }, select: { exchange_rate_history_id: true } });
        expect(approvedWos.map((row) => row.exchange_rate_history_id)).toEqual([snapshot.id, snapshot.id]);
        const changes = await prisma.rMWorkOrderChange.findMany({ where: { type: "APPROVED", work_order_id: { in: items.map((row) => row.workOrder.id) } } });
        expect(changes.map((change) => (change.after as { exchange_rate_history_id: string }).exchange_rate_history_id)).toEqual([snapshot.id, snapshot.id]);
    });

    test("AC10c: Given 130 NON_PRIORITY lines of one supplier, then Merge stores 2 Draft POs of 100 and 30 lines", async () => {
        const a = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(5, YEAR);
        const specs: ItemSpec[] = Array.from({ length: 130 }, (_value, index) => ({ suffix: `L${String(index).padStart(3, "0")}`, quantity: 3, supplierId: a.id }));
        const { entry } = await waitingUnit(unit, specs);

        const outcome = await approve([entry], "MERGE");

        expect(outcome.draft_po_count).toBe(2);
        const pos = await draftPosOf(a.id);
        expect(pos.map((po) => po.items.length).sort((left, right) => left - right)).toEqual([30, 100]);
    }, 180_000);

    test("AC11, AC42: Given ready units of two months with one supplier and Merge, then one Draft PO holds the lines of both; a draft of one month takes the WO month date, a draft of two months the business today", async () => {
        const a = await createSupplier("a", "LOCAL");
        const january = discontinueUnit(6, YEAR);
        const february = discontinueUnit(7, YEAR);
        const first = await waitingUnit(january, [{ suffix: "J1", quantity: 5, supplierId: a.id }, { suffix: "J2", quantity: 5, supplierId: a.id }]);
        const second = await waitingUnit(february, [{ suffix: "F1", quantity: 5, supplierId: a.id }]);

        await approve([first.entry, second.entry], "MERGE");

        const po = only(await draftPosOf(a.id));
        expect(po.items).toHaveLength(3);
        const now = new Date();
        expect(po.po_date.toISOString().slice(0, 10)).toBe(addToPoDefaultDate(currentPeriodMonth(now), now).toISOString().slice(0, 10));
        // The events: one DRAFT_PO_CREATED per Draft PO and unit (2 units, 1 draft), with the slug and the supplier name.
        const events = await prisma.recommendationUnitEvent.findMany({ where: { actor_email: ACTOR.email }, orderBy: { month: "asc" } });
        expect(events.map((event) => [event.event_type, event.month, event.po_slug, event.supplier_name, event.po_number, event.work_order_id])).toEqual([
            ["DRAFT_PO_CREATED", 6, po.slug, a.name, null, null], ["DRAFT_PO_CREATED", 7, po.slug, a.name, null, null],
        ]);
        expect(events.every((event) => event.sign_off_id !== null && event.scope === "DISCONTINUE")).toBe(true);

        const b = await createSupplier("b", "LOCAL");
        const august = discontinueUnit(8, YEAR);
        const third = await waitingUnit(august, [{ suffix: "M1", quantity: 5, supplierId: b.id }]);
        await approve([third.entry], "MERGE");
        expect(only(await draftPosOf(b.id)).po_date.toISOString().slice(0, 10)).toBe(`${YEAR}-08-01`);
    });

    test("AC11: Given a group unit and a Discontinue unit of one month with the same supplier, then Merge stores one Draft PO with the lines of both units", async () => {
        const a = await createSupplier("a", "LOCAL");
        const general = await addItem(discontinueUnit(9, YEAR), { suffix: "G1", quantity: 5, supplierId: a.id, source: "GENERAL" });
        const groupUnit = await groupUnitOf(general.workOrder);
        const discontinue = discontinueUnit(9, YEAR);
        await addItem(discontinue, { suffix: "D1", quantity: 5, supplierId: a.id });
        const groupEntry = await signedEntry(groupUnit);
        const discontinueEntry = await signedEntry(discontinue);

        await approve([groupEntry.entry, discontinueEntry.entry], "MERGE");

        const po = only(await draftPosOf(a.id));
        expect(po.items).toHaveLength(2);
        const rows = await prisma.rMWorkOrderChange.findMany({ where: { type: "APPROVED", work_order_id: general.workOrder.id } });
        expect(only(rows)).toMatchObject({ unit_scope: "RM_GROUP", unit_planning_group: (groupUnit as Extract<SignOffUnit, { scope: "RM_GROUP" }>).group, unit_prodev_projection_id: null });
    });

    test("AC14: Given a WO of 100 with 60 already allocated and min_buy 100, then the line is 40, the master price and min_buy stay, and the totals follow the line", async () => {
        const a = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(10, YEAR);
        const { items, entry } = await waitingUnit(unit, [{ suffix: "M1", quantity: 100, supplierId: a.id, price: 12.3456, minBuy: 100 }]);
        const woId = items[0]!.workOrder.id;
        await createPoLine({ key: "held", supplierId: a.id, currency: "IDR", itemId: items[0]!.item.id, allocations: [{ workOrderId: woId, qty: 60 }] });
        const linkBefore = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: items[0]!.item.id } });

        await approve([entry]);

        const created = (await draftPosOf(a.id)).find((po) => po.created_by === RECOMMENDATION_SYSTEM_ACTOR)!;
        const line = only(created.items);
        expect(line).toMatchObject({ rm_code_snapshot: items[0]!.item.sku });
        expect(line.ordered_qty.toNumber()).toBe(40);
        expect(line.unit_price.toNumber()).toBe(12.3456);
        expect(only(line.allocations).allocated_qty.toNumber()).toBe(40);
        expect(created.subtotal_amount.toNumber()).toBe(493.82);
        const linkAfter = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: items[0]!.item.id } });
        expect(linkAfter).toEqual(linkBefore);
    });

    test("AC13: Given supplier A already has an open Draft PO, then the approve creates a new Draft PO and the old draft is unchanged", async () => {
        const a = await createSupplier("a", "LOCAL");
        const old = await addItem(discontinueUnit(11, YEAR), { suffix: "O1", quantity: 5, supplierId: a.id });
        const held = await createPoLine({ key: "old", supplierId: a.id, currency: "IDR", itemId: old.item.id, allocations: [{ workOrderId: old.workOrder.id, qty: 5 }] });
        const oldBefore = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: held.po.id }, include: { items: true } });
        const unit = discontinueUnit(12, YEAR);
        const { entry } = await waitingUnit(unit, [{ suffix: "N1", quantity: 5, supplierId: a.id }]);

        await approve([entry]);

        const pos = await draftPosOf(a.id);
        expect(pos).toHaveLength(2);
        const oldAfter = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: held.po.id }, include: { items: true } });
        expect(oldAfter).toEqual(oldBefore);
    });

    test("AC15, AC15c: Given a PRIORITY WO of 40 merged with NON_PRIORITY lines, then its line has one allocation of 40 with PRIORITY, and the stored Priority stays after a direct Priority update of the WO", async () => {
        const a = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(1, YEAR + 1);
        const { items, entry } = await waitingUnit(unit, [
            { suffix: "P1", quantity: 40, supplierId: a.id, priority: "PRIORITY" },
            { suffix: "N1", quantity: 10, supplierId: a.id },
        ]);

        await approve([entry], "MERGE");

        const po = only(await draftPosOf(a.id));
        const priorityLine = po.items.find((line) => line.rm_code_snapshot === items[0]!.item.sku)!;
        expect(only(priorityLine.allocations)).toMatchObject({ work_order_id: items[0]!.workOrder.id, work_order_priority: "PRIORITY" });
        expect(only(priorityLine.allocations).allocated_qty.toNumber()).toBe(40);

        await prisma.rMWorkOrder.update({ where: { id: items[0]!.workOrder.id }, data: { priority: "NON_PRIORITY" } });
        const stored = await prisma.pOWorkOrderAllocation.findFirstOrThrow({ where: { work_order_id: items[0]!.workOrder.id } });
        expect(stored.work_order_priority).toBe("PRIORITY");
    });

    test("AC15b: Given item X has a General WO of 30 and a Discontinue WO of 20 in one action, then two Draft POs hold X, each with one line and one allocation (30 and 20)", async () => {
        const a = await createSupplier("a", "LOCAL");
        const general = await addItem(discontinueUnit(2, YEAR + 1), { suffix: "X1", quantity: 30, supplierId: a.id, source: "GENERAL" });
        const groupUnit = await groupUnitOf(general.workOrder);
        const discontinue = discontinueUnit(2, YEAR + 1);
        await createWorkOrder(general.item.id, 20, { source: "DISCONTINUE", period: periodOf(discontinue) });
        const groupEntry = await signedEntry(groupUnit);
        const discontinueEntry = await signedEntry(discontinue);

        const outcome = await approve([groupEntry.entry, discontinueEntry.entry]);

        expect(outcome.draft_po_count).toBe(2);
        const pos = await draftPosOf(a.id);
        expect(pos).toHaveLength(2);
        const quantities = pos.map((po) => {
            const line = only(po.items);
            expect(line.item_id).toBe(general.item.id);
            return only(line.allocations).allocated_qty.toNumber();
        });
        expect(quantities.sort((left, right) => left - right)).toEqual([20, 30]);
    });

    test("AC23, AC23e: Given a revised WO of 100 with an allocation of 100 and 40 cancelled, then the approve adds one line of 40 under the new APPROVER row and keeps the old allocation", async () => {
        const a = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(3, YEAR + 1);
        const item = await createCandidateItem("RV1", a.id);
        const wo = await createFlowWorkOrder({ itemId: item.id, quantity: 100, month: unit.month, year: unit.year, status: "APPROVED" });
        const { item: oldLine } = await createPoLine({ key: "rev", supplierId: a.id, currency: "IDR", itemId: item.id, allocations: [], orderedQty: 100 });
        const staged = await setRecommendationStage(unit, "REVISION_REQUIRED", {
            allocations: [{ workOrderId: wo.id, poItemId: oldLine.id, allocatedQty: 100, cancelledQty: 40 }],
        });
        const fingerprint = (await loadUnitContent(prisma, unit)).fingerprint;
        const maker = await insertSignOffRow(unit, { role: "MAKER", fingerprint });

        const outcome = await approve([{ mode: "SIGNED", unit: refOf(unit), fingerprint, maker_sign_off_id: maker.id }]);

        expect(outcome).toMatchObject({ approved_count: 1, draft_po_count: 1 });
        const allocations = await prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: wo.id }, orderBy: { created_at: "asc" } });
        expect(allocations).toHaveLength(2);
        const [kept, added] = allocations as [typeof allocations[number], typeof allocations[number]];
        expect(kept).toMatchObject({ recommendation_sign_off_id: staged.approver!.id });
        expect(kept.allocated_qty.toNumber()).toBe(100);
        expect(kept.cancelled_qty.toNumber()).toBe(40);
        expect(added.allocated_qty.toNumber()).toBe(40);
        const newApprover = await prisma.recommendationSignOff.findFirstOrThrow({ where: { maker_sign_off_id: maker.id } });
        expect(added.recommendation_sign_off_id).toBe(newApprover.id);
        expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: wo.id }, select: { status: true } })).toEqual({ status: "APPROVED" });
    });

    test("AC23d: Given a revised WO that its PO lines already cover, then the unit is APPROVED with the new snapshot and no Draft PO", async () => {
        const a = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(4, YEAR + 1);
        const item = await createCandidateItem("RV2", a.id);
        const wo = await createFlowWorkOrder({ itemId: item.id, quantity: 50, month: unit.month, year: unit.year, status: "APPROVED" });
        const { item: oldLine } = await createPoLine({ key: "covered", supplierId: a.id, currency: "IDR", itemId: item.id, allocations: [], orderedQty: 50 });
        await setRecommendationStage(unit, "REVISION_REQUIRED", { allocations: [{ workOrderId: wo.id, poItemId: oldLine.id, allocatedQty: 50 }] });
        const fingerprint = (await loadUnitContent(prisma, unit)).fingerprint;
        const maker = await insertSignOffRow(unit, { role: "MAKER", fingerprint });

        const outcome = await approve([{ mode: "SIGNED", unit: refOf(unit), fingerprint, maker_sign_off_id: maker.id }]);

        expect(outcome).toMatchObject({ approved_count: 1, draft_po_count: 0 });
        expect(outcome.results[0]).toMatchObject({ result: "APPROVED", draft_pos: [] });
        expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: wo.id }, select: { status: true, version: true } })).toMatchObject({ status: "APPROVED" });
        expect(await prisma.purchaseOrder.count({ where: { supplier_id: a.id } })).toBe(1);
        expect(await prisma.recommendationUnitEvent.count({ where: { actor_email: ACTOR.email } })).toBe(0);
    });

    test("AC28c: Given a Prodev Projection unit whose WO the Manager SC updated last, then the approve passes and a Draft PO exists (BR21b)", async () => {
        const a = await createSupplier("a", "LOCAL");
        const item = await createCandidateItem("PD1", a.id);
        const projection = await createOpenProjection("pd", item);
        await createProdevWo({ itemId: item.id, projectionId: projection.projectionId, quantity: 12, status: "DRAFT", updatedBy: ACTOR.email, month: LAUNCH.month, year: LAUNCH.year });
        const unit: SignOffUnit = { scope: "PRODEV", projectionId: projection.projectionId, month: LAUNCH.month, year: LAUNCH.year };
        const { entry } = await signedEntry(unit);

        const outcome = await approve([entry]);

        expect(outcome).toMatchObject({ approved_count: 1, draft_po_count: 1 });
        const change = await prisma.rMWorkOrderChange.findFirstOrThrow({ where: { type: "APPROVED", item_id: item.id } });
        expect(change).toMatchObject({ unit_scope: "PRODEV", unit_planning_group: null, unit_prodev_projection_id: projection.projectionId });
        expect(only(await draftPosOf(a.id)).items).toHaveLength(1);
    });

    test("AC33: Given an active PO of the same month that holds item X and does not come from a Recommendation, then the approve creates a new Draft PO line for X and the old PO is unchanged", async () => {
        const a = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(5, YEAR + 1);
        const { items, entry } = await waitingUnit(unit, [{ suffix: "AC33", quantity: 7, supplierId: a.id }]);
        const held = await createPoLine({ key: "active", supplierId: a.id, currency: "IDR", itemId: items[0]!.item.id, allocations: [] , orderedQty: 3 });
        await prisma.purchaseOrder.update({ where: { id: held.po.id }, data: { po_date: new Date(Date.UTC(YEAR + 1, 4, 10)) } });
        const before = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: held.po.id }, include: { items: true } });

        await approve([entry]);

        const pos = await draftPosOf(a.id);
        expect(pos).toHaveLength(2);
        const created = pos.find((po) => po.id !== held.po.id)!;
        expect(only(created.items)).toMatchObject({ item_id: items[0]!.item.id });
        expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: held.po.id }, include: { items: true } })).toEqual(before);
    });

    test("AC37 (stored clauses): Given the Manager SC approves a unit, then the Draft PO is created by the system actor and the APPROVER row and the unit event name the Manager SC", async () => {
        const a = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(6, YEAR + 1);
        const { entry } = await waitingUnit(unit, [{ suffix: "S1", quantity: 5, supplierId: a.id }]);

        await approve([entry]);

        const po = only(await draftPosOf(a.id));
        expect(po.created_by).toBe(RECOMMENDATION_SYSTEM_ACTOR);
        const event = await prisma.recommendationUnitEvent.findFirstOrThrow({ where: { po_slug: po.slug }, include: { sign_off: true } });
        expect(event.actor_email).toBe(ACTOR.email);
        expect(event.sign_off).toMatchObject({ role: "APPROVER", signer_email: ACTOR.email });
        expect(only(po.items).allocations[0]!.created_by).toBe(RECOMMENDATION_SYSTEM_ACTOR);
    });

    test("EMPTY entry: Given a unit with no WO above 0, then the approve writes an empty confirmation (an APPROVER row with no maker row) and no Draft PO", async () => {
        const unit = discontinueUnit(7, YEAR + 1);
        const fingerprint = (await loadUnitContent(prisma, unit)).fingerprint;

        const outcome = await approve([{ mode: "EMPTY", unit: refOf(unit), fingerprint, lifecycle_id: null }]);

        expect(outcome).toMatchObject({ confirmed_empty_count: 1, approved_count: 0, draft_po_count: 0 });
        expect(outcome.results[0]).toMatchObject({ result: "CONFIRMED_EMPTY", cause: null, draft_pos: [] });
        const row = await prisma.recommendationSignOff.findFirstOrThrow({ where: { ...unitShape(unit), ended_at: null } });
        expect(row).toMatchObject({ role: "APPROVER", is_empty_confirmation: true, maker_sign_off_id: null, fingerprint, signer_email: ACTOR.email });
        expect(await computeRecommendationState(prisma, unit)).toMatchObject({ approvalStage: "CONFIRMED_EMPTY" });
    });

    test("A skipped unit writes nothing: Given a ready unit and a unit with no preferred supplier in one request, then the first is approved and the second is SKIPPED with SUPPLIER_MISSING and no row", async () => {
        const a = await createSupplier("a", "LOCAL");
        const good = await waitingUnit(discontinueUnit(8, YEAR + 1), [{ suffix: "OK1", quantity: 5, supplierId: a.id }]);
        const badUnit = discontinueUnit(9, YEAR + 1);
        const bad = await waitingUnit(badUnit, [{ suffix: "NO1", quantity: 5 }]);

        const outcome = await approve([good.entry, bad.entry]);

        expect(outcome).toMatchObject({ approved_count: 1, skipped_count: 1 });
        expect(outcome.results[1]).toMatchObject({ result: "SKIPPED", cause: "SUPPLIER_MISSING", draft_pos: [] });
        expect(await prisma.rMWorkOrder.count({ where: { id: bad.items[0]!.workOrder.id, status: "APPROVED" } })).toBe(0);
        expect(await prisma.recommendationSignOff.count({ where: { ...unitShape(badUnit), role: "APPROVER" } })).toBe(0);
        expect(only(await draftPosOf(a.id)).items).toHaveLength(1);
    });

    test("ALREADY_APPROVED: Given an approved unit and a new request with its maker id, then the result names the Draft POs that exist now and nothing is written", async () => {
        const a = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(10, YEAR + 1);
        const { entry } = await waitingUnit(unit, [{ suffix: "AA1", quantity: 5, supplierId: a.id }]);
        const first = await approve([entry]);
        const before = await writtenRows([a.id]);

        const second = await approve([entry]);

        expect(second).toMatchObject({ already_approved_count: 1, approved_count: 0, draft_po_count: 0 });
        expect(second.results[0]).toMatchObject({ result: "ALREADY_APPROVED", cause: null });
        expect(second.results[0]!.draft_pos).toEqual(first.results[0]!.draft_pos);
        expect(await writtenRows([a.id])).toEqual(before);
    });
});

describe("AC37 (Purchase clause): the Draft PO of the approve goes through the Purchase approval", () => {
    const purchaseUser = (email: string, perms: string[]): RequestUser => ({ id: `wosg-${email}`, role: "staff", perms, email, is_system: false });

    test("Given a Draft PO that the approve created, then a Purchase user submits it and a Purchase approver approves it without a separation-of-duties error", async () => {
        const a = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(11, YEAR + 1);
        const { entry } = await waitingUnit(unit, [{ suffix: "SD1", quantity: 5, supplierId: a.id }]);
        await approve([entry]);
        const po = only(await draftPosOf(a.id));
        const submitter = purchaseUser("purchase.submitter@wosg.test", ["purchase:po:local:order", "purchase:po:local:read"]);
        const approver = purchaseUser("purchase.approver@wosg.test", ["purchase:po:local:approve", "purchase:po:local:read"]);

        const submitted = await submitCompleteDraft(po.slug, { expected_version: 1 }, submitter, submitter.email);
        const ordered = await approvePurchaseOrderData(po.slug, { expected_version: 2, expected_exchange_rate_history_id: null }, approver, approver.email);

        expect(submitted.status).toBe("PENDING_APPROVAL");
        expect(ordered.status).toBe("ORDERED");
        // The Manager SC is not the creator or the submitter of the PO: the creator is the system actor (AC37).
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug }, select: { created_by: true } })).created_by).toBe(RECOMMENDATION_SYSTEM_ACTOR);
    });
});

describe("approve is one transaction and runs after the unit locks", () => {
    test("Given a failure after the APPROVER rows and the WO approval, then every write of the approve rolls back (the last statement of the transaction fails)", async () => {
        const a = await createSupplier("a", "LOCAL");
        const b = await createSupplier("b", "LOCAL");
        const first = await waitingUnit(discontinueUnit(1, YEAR + 2), [{ suffix: "RB1", quantity: 5, supplierId: a.id }]);
        // A line total of 1e14 is past the document bound (9e13): the prepare step fails after the unit writes.
        const second = await waitingUnit(discontinueUnit(2, YEAR + 2), [{ suffix: "RB2", quantity: 100_000, supplierId: b.id, price: 1_000_000_000 }]);
        const before = await writtenRows([a.id, b.id]);

        await expect(approve([first.entry, second.entry])).rejects.toMatchObject({ statusCode: 422 });

        expect(await writtenRows([a.id, b.id])).toEqual(before);
        expect(before.approvers).toBe(0);
        // The same writes also roll back when the caller fails after the step (the writes use the caller transaction only).
        await expect(prisma.$transaction(async (tx) => {
            await lockRecommendationActionUnits(tx, { units: [{ scope: "DISCONTINUE", month: 1, year: YEAR + 2 }], supplierCategory: true });
            const outcome = await approveInTransaction(tx, { entries: [first.entry], actor: ACTOR });
            expect(outcome.approved_count).toBe(1);
            throw new Error("fail after the approve");
        })).rejects.toThrow("fail after the approve");
        expect(await writtenRows([a.id, b.id])).toEqual(before);
    });

    test("Given another connection holds the unit lock and rejects the unit, then the approve waits, classifies on the committed data, and skips the unit with WRONG_STAGE and no write", async () => {
        const a = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(3, YEAR + 2);
        const { entry, makerId } = await waitingUnit(unit, [{ suffix: "HL1", quantity: 5, supplierId: a.id }]);
        const before = await writtenRows([a.id]);
        const holder = await holdUnit(unit, (tx) => tx.recommendationSignOff.update({
            where: { id: makerId }, data: { ended_at: new Date(), ended_by: "holder@wosg.test", end_reason: "REJECTED", end_note: "Ditolak oleh penahan kunci" },
        }));

        const pending = approve([entry]);
        await waitUntilBlocked();
        expect(await Promise.race([pending.then(() => "done"), sleep(300).then(() => "waiting")])).toBe("waiting");
        holder.release();
        await holder.done;
        const outcome = await pending;

        expect(outcome).toMatchObject({ approved_count: 0, skipped_count: 1 });
        expect(outcome.results[0]).toMatchObject({ result: "SKIPPED", cause: "WRONG_STAGE", current_stage: "REVISION_REQUIRED" });
        expect(await writtenRows([a.id])).toEqual(before);
    });

    test("AC55 (component): Given the preferred supplier of an item changes while the approve waits for its item lock, then the unit is SKIPPED with SUPPLIER_CHANGED and nothing is written for it", async () => {
        const a = await createSupplier("a", "LOCAL");
        const b = await createSupplier("b", "LOCAL");
        const unit = discontinueUnit(4, YEAR + 2);
        const { items, entry } = await waitingUnit(unit, [{ suffix: "SC1", quantity: 5, supplierId: a.id }]);
        const itemId = items[0]!.item.id;
        const before = await writtenRows([a.id, b.id]);
        const holder = await holdRows(
            (tx) => tx.$executeRaw`SELECT 1 FROM items WHERE id = ${itemId} FOR UPDATE`.then(() => undefined),
            async (tx) => {
                await tx.itemSupplier.deleteMany({ where: { item_id: itemId } });
                await tx.itemSupplier.create({ data: { item_id: itemId, supplier_id: b.id, unit_price: 10, currency: "IDR", is_preferred: true } });
            },
        );

        const pending = approve([entry]);
        await waitUntilBlocked();
        holder.release();
        await holder.done;
        const outcome = await pending;

        expect(outcome.results[0]).toMatchObject({ result: "SKIPPED", cause: "SUPPLIER_CHANGED" });
        expect(await writtenRows([a.id, b.id])).toEqual(before);
    });
});

describe("D09: the statement count does not depend on the number of rows", () => {
    test("Given 2 lines and 12 lines of one supplier, then the approve sends the same number of statements", async () => {
        const a = await createSupplier("a", "LOCAL");
        const small = await waitingUnit(discontinueUnit(5, YEAR + 2), ["S1", "S2"].map((suffix): ItemSpec => ({ suffix, quantity: 5, supplierId: a.id })));
        const large = await waitingUnit(discontinueUnit(6, YEAR + 2), Array.from({ length: 12 }, (_v, index): ItemSpec => ({ suffix: `T${index}`, quantity: 5, supplierId: a.id })));

        const smallCount = await statementsOf(() => approve([small.entry], "MERGE"));
        const largeCount = await statementsOf(() => approve([large.entry], "MERGE"));

        expect(largeCount).toBe(smallCount);
    });
});

// --- Helpers for the two-connection tests ---

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A second transaction that holds `take` and then `change` on release: the other connection of a held-lock test. */
async function holdRows(
    take: (tx: Prisma.TransactionClient) => Promise<unknown>,
    change: (tx: Prisma.TransactionClient) => Promise<unknown>,
) {
    let release!: () => void;
    let ready!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const locked = new Promise<void>((resolve) => { ready = resolve; });
    const done = prisma.$transaction(async (tx) => {
        await take(tx);
        ready();
        await gate;
        await change(tx);
    }, { timeout: 30_000, maxWait: 10_000 });
    await locked;
    return { release, done };
}

const holdUnit = (unit: SignOffUnit, change: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
    holdRows((tx) => lockUnits(tx, [unit], "EXCLUSIVE"), change);

/** Waits until a backend of this database waits for a lock: the approve has reached the lock of the other connection. */
async function waitUntilBlocked(): Promise<void> {
    for (let attempt = 0; attempt < 100; attempt += 1) {
        const [row] = await prisma.$queryRaw<Array<{ count: bigint }>>`
            SELECT count(*) AS count FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND pid <> pg_backend_pid()`;
        if (row && row.count > 0n) return;
        await sleep(50);
    }
    throw new Error("The approve never waited for a lock");
}
