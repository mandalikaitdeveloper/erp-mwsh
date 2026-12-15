import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import type { DecideIncomingInput } from "../../../modules/application/qc/incoming/incoming.service.js";
import { toQcResultJson } from "../../../modules/application/qc/internal/qc.shared.js";
import { seedItemReceipt } from "../../purchase/po/po-item-qc.fixture.js";
import { seedItemStock } from "../../fixtures/transfer.js";
import type { Client } from "pg";
import { seedItemTrackingPo, type ItemTrackingPoFixture as TrackingPoFixture } from "../../purchase/tracking/tracking.fixture.js";
import type { QCSamplingAqlDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { samplingIsoMatrix } from "../../../modules/application/qc/internal/sampling-iso.shared.js";
import {
    commitTemplateVersion,
    committed,
    sql,
    templateRanges,
    withCell,
    type InspectionLevel,
    type MatrixRange,
    type PlanValues,
    type StandardRow,
} from "../sampling-standard/sampling-standard.fixture.js";
import { arriveShipmentOf, countLot, receivePhysical, seedCoverageWarehouse } from "./incoming.coverage.fixture.js";
import { cleanupQcIncoming, jakartaDate, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { cleanupTracking } from "../../purchase/tracking/tracking.fixture.js";
import { cleanupShipping } from "../../purchase/tracking/tracking.shipping.fixture.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { cleanupQcItemFixture } from "../qc-item.fixture.js";

// Builders of the sampling plan cases of the Incoming detail and the decision write (plan 2026-12-04-qc-sampling-standard,
// T14, T15), on ITEM rows (S4-2b T13). One Incoming of an item PO of one category: one item per input item, and the lots,
// counts, decisions, decision corrections, and stored plans that the input names, written as rows. The units are found by
// id (BR16): `unit` sets the line unit and the item unit of an item to one unit row of this file. By default no stock
// balance is posted for the lots: the detail read and its sampling plans read only these rows. `hold_balance` writes the
// GOOD balance at the QC Warehouse Q (the whole accepted quantity of the lots, BR14) that a decision of the service posts
// its REJECT from (T15). Cleanup: `cleanupPlanIncoming`.

export const PLAN_UNIT_PREFIX = "qcsp-unit-";
const FIXTURE_ACTOR = "qc-sampling-plan-fixture@test.local";
const FIXTURE_ACTOR_ID = "qc-sampling-plan-fixture";
/** Decisions get increasing times from here, so "the latest decision" never depends on a frozen clock (L293). */
const DECISION_TIME_BASE = Date.parse("2026-12-05T01:00:00.000Z");

/**
 * A stored plan row. `was_default` and `chosen_reason` are the two columns of plan 2026-12-09 (BR13); absent, they stay
 * empty, as on a plan stored before that change.
 */
export type StoredPlanInput = PlanValues & { was_default?: boolean | null; chosen_reason?: string | null };

/** One quality decision of a lot, oldest first. `plan` stores a plan row; `corrected` adds a DECISION correction. */
export type PlanDecisionInput = { plan?: StoredPlanInput; corrected?: boolean };

/**
 * One lot. `received` is `received_qty`. `counted` is `accepted_qty` after the count; without it the lot is not counted.
 * A lot with a decision that is not corrected has its whole accepted quantity in GOOD; any other lot keeps it in HOLD.
 */
export type PlanLotInput = { received: string; counted?: string; decisions?: readonly PlanDecisionInput[] };

/**
 * One Incoming item on its own item. `unit` names the line unit and the item unit (ratio 1; absent: the fixture unit stays).
 * `uom_snapshot` is the unit text of the incoming item: the plan ignores it (BR16, units by id), so a case can prove that.
 */
export type PlanItemInput = { unit?: string; uom_snapshot?: string | null; lots: readonly PlanLotInput[] };

export type SeededPlanIncoming = {
    id: string;
    slug: string;
    po_id: string;
    po_slug: string;
    qc_warehouse_id: string;
    /** The item of each input item, in input order. */
    item_ids: string[];
    /** The lot slugs in input order: the lots of item 1, then the lots of item 2, and so on. */
    lot_slugs: string[];
    /** The lot ids in the order of `lot_slugs`. */
    lot_ids: string[];
    /** The decision slugs in input order. */
    decision_slugs: string[];
};

type PlanCategory = "LOCAL" | "IMPORT" | "FRAGRANCE";

export type PlanIncomingOptions = {
    category?: PlanCategory;
    /** A fixed tag gives fixed slugs: `qcsp-in-<tag>` and `qcsp-lot-<tag>-<index>` (T15.14). Default: a random tag. */
    tag?: string;
    /** DIRECT by default (the rule of an arrival of the shipment save). On COUNT or DIRECT a REJECT of a decision opens a follow-up of the PO (BR6). */
    coverage_rule?: "LEGACY" | "COUNT" | "DIRECT";
    /** Posts the GOOD balance of each item at the QC Warehouse Q: the accepted quantity of its lots (BR14, T15). */
    hold_balance?: boolean;
};

const dec = (value: Prisma.Decimal.Value): Prisma.Decimal => new Prisma.Decimal(value);

/** Gives each item the unit its input names: a new unit row per item, set as the line unit and the item unit (ratio 1). */
const setItemUnits = async (poItemIds: readonly string[], itemIds: readonly string[], items: readonly PlanItemInput[], tag: string): Promise<void> => {
    for (const [index, item] of items.entries()) {
        if (item.unit === undefined) continue;
        const unit = await prisma.unit.create({ data: { slug: `${PLAN_UNIT_PREFIX}${tag}-${index}`, name: item.unit }, select: { id: true } });
        await prisma.item.update({ where: { id: itemIds[index]! }, data: { unit_id: unit.id } });
        await prisma.purchaseOrderItem.update({ where: { id: poItemIds[index]! }, data: { unit_id: unit.id, item_unit_ratio_n: 1, item_unit_ratio_d: 1 } });
    }
};

/** Seeds one Incoming in QUALITY_CHECK with the given items and lots; see the input types for each field. */
export const seedPlanIncoming = async (items: readonly PlanItemInput[], input: PlanIncomingOptions = {}): Promise<SeededPlanIncoming> => {
    const tag = input.tag ?? crypto.randomUUID().slice(0, 8);
    const po = await seedItemTrackingPo({ quantities: items.map(() => 1_000), ...(input.category && { category: input.category }) });
    const ctx = { po, qcWarehouse: { id: po.qc_warehouse_id }, destination: { id: po.warehouse_id } };
    await setItemUnits(po.po_item_ids, po.item_ids, items, tag);
    const lots = items.flatMap((item, itemIndex) => item.lots.map((lot) => ({ itemIndex, lot })));
    // One receipt item per lot (unique qc_lots.receipt_item_id); its quantity does not matter to the detail read.
    const receipts: Awaited<ReturnType<typeof seedItemReceipt>>[] = [];
    for (const { itemIndex } of lots) receipts.push(await seedItemReceipt(po, { item_index: itemIndex, qty: 1 }));
    const receipt = { receipt_id: receipts[0]!.receipt_id, items: receipts.map((row) => ({ id: row.receipt_item_id })) };
    const today = new Date(`${jakartaDate()}T00:00:00.000Z`);
    const actor = { created_by: FIXTURE_ACTOR, created_by_id: FIXTURE_ACTOR_ID };

    const incoming = await prisma.qCIncoming.create({
        data: {
            slug: `qcsp-in-${tag}`,
            incoming_number: `QCI-SP-${tag}`,
            po_id: ctx.po.po_id,
            qc_warehouse_id: ctx.qcWarehouse.id,
            destination_warehouse_id: ctx.destination.id,
            coverage_rule: input.coverage_rule ?? "DIRECT",
            sj_number: `SJ-SP-${tag}`,
            sj_date: today,
            status: "QUALITY_CHECK",
            received_on: today,
            receipt_id: receipt.receipt_id,
            ...actor,
        },
        select: { id: true, slug: true },
    });

    const itemRows = items.map((item, index) => {
        const received = item.lots.reduce((total, lot) => total.plus(lot.received), dec(0));
        return {
            id: crypto.randomUUID(),
            slug: `qcsp-item-${tag}-${index}`,
            incoming_id: incoming.id,
            po_id: ctx.po.po_id,
            po_item_id: ctx.po.po_item_ids[index]!,
            item_id: ctx.po.item_ids[index]!,
            item_type: "RM" as const,
            uom_snapshot: item.uom_snapshot ?? null,
            sj_qty: received,
            received_qty: received,
        };
    });
    await prisma.qCIncomingItem.createMany({ data: itemRows });

    const lotRows = lots.map(({ itemIndex, lot }, index) => {
        const accepted = lot.counted ?? lot.received;
        const decided = (lot.decisions ?? []).some((decision) => !decision.corrected);
        return {
            id: crypto.randomUUID(),
            slug: `qcsp-lot-${tag}-${index}`,
            lot_code: `LOT-QCSP-${tag}-${index}`,
            incoming_id: incoming.id,
            incoming_item_id: itemRows[itemIndex]!.id,
            po_item_id: itemRows[itemIndex]!.po_item_id,
            item_id: itemRows[itemIndex]!.item_id,
            item_type: "RM" as const,
            qc_warehouse_id: ctx.qcWarehouse.id,
            destination_warehouse_id: ctx.destination.id,
            receipt_item_id: receipt.items[index]!.id,
            received_qty: dec(lot.received),
            accepted_qty: dec(accepted),
            good_qty: decided ? dec(accepted) : dec(0),
            hold_qty: decided ? dec(0) : dec(accepted),
            counted_at: lot.counted === undefined ? null : new Date(),
        };
    });
    await prisma.qCLot.createMany({ data: lotRows });

    const countRows = lotRows.flatMap((lot, index) => {
        if (lots[index]!.lot.counted === undefined) return [];
        const delta = lot.accepted_qty.minus(lot.received_qty);
        return [{
            slug: `qcsp-count-${tag}-${index}`,
            incoming_id: incoming.id,
            lot_id: lot.id,
            matches_sj: delta.isZero(),
            expected_qty: lot.received_qty,
            previous_qty: lot.received_qty,
            actual_qty: lot.accepted_qty,
            delta_qty: delta,
            reason: delta.isZero() ? null : "Selisih hitung fixture",
            posting_group_id: delta.isZero() ? null : crypto.randomUUID(),
            occurred_on: today,
            ...actor,
        }];
    });
    await prisma.qCCount.createMany({ data: countRows });

    const decisionRows = lotRows.flatMap((lot, index) => (lots[index]!.lot.decisions ?? []).map((decision) => ({ lot, decision })))
        .map(({ lot, decision }, sequence) => ({
            row: {
                id: crypto.randomUUID(),
                slug: `qcsp-dec-${tag}-${sequence}`,
                incoming_id: incoming.id,
                lot_id: lot.id,
                good_qty: lot.accepted_qty,
                reject_qty: dec(0),
                posting_group_id: crypto.randomUUID(),
                occurred_on: today,
                created_at: new Date(DECISION_TIME_BASE + sequence * 1_000),
                ...actor,
            },
            decision,
        }));
    await prisma.qCDecision.createMany({ data: decisionRows.map(({ row }) => row) });
    await prisma.qCIncomingCorrection.createMany({
        data: decisionRows.filter(({ decision }) => decision.corrected).map(({ row }, index) => ({
            slug: `qcsp-corr-${tag}-${index}`,
            incoming_id: incoming.id,
            kind: "DECISION" as const,
            decision_id: row.id,
            reason: "Koreksi keputusan fixture",
            occurred_on: today,
            ...actor,
        })),
    });
    await prisma.qCDecisionSamplingPlan.createMany({
        data: decisionRows.flatMap(({ row, decision }) => (decision.plan ? [{ decision_id: row.id, ...decision.plan, lot_qty: dec(decision.plan.lot_qty) }] : [])),
    });

    if (input.hold_balance) {
        // BR14: a counted lot keeps its whole accepted quantity GOOD at Q until a decision moves the REJECT part (ratio 1).
        const goodByItem = new Map<string, Prisma.Decimal>();
        for (const lot of lotRows) goodByItem.set(lot.item_id, (goodByItem.get(lot.item_id) ?? dec(0)).plus(lot.accepted_qty));
        for (const [itemId, good] of goodByItem) if (good.gt(0)) await seedItemStock({ id: itemId }, "RM", ctx.qcWarehouse.id, good.toNumber(), "GOOD");
    }

    return {
        id: incoming.id,
        slug: incoming.slug,
        po_id: ctx.po.po_id,
        po_slug: ctx.po.po_slug,
        qc_warehouse_id: ctx.qcWarehouse.id,
        item_ids: itemRows.map((item) => item.item_id),
        lot_slugs: lotRows.map((lot) => lot.slug),
        lot_ids: lotRows.map((lot) => lot.id),
        decision_slugs: decisionRows.map(({ row }) => row.slug),
    };
};

/** Removes every QC row (the sampling tables included), the item PO rows with their item ledger rows, and the units of this file. */
export const cleanupPlanIncoming = async (): Promise<void> => {
    await cleanupQcIncoming();
    await cleanupTracking();
    await cleanupShipping();
    await cleanupQcItemFixture();
    await ensureQcWarehouse();
    await prisma.unit.deleteMany({ where: { slug: { startsWith: PLAN_UNIT_PREFIX } } });
};

// ─── T15: the decision write ─────────────────────────────────────────────────

/**
 * Commits version n of the golden set (T10.6) on `client`: the template matrix (or `input.ranges`), Level III,
 * IK.QC.01.01 Rev 00, the full-inspection limit 3 by default, effective from 2026-07-13 by default. The first published
 * version takes the default mark (BR9). `as_default` then moves the default to this version in its own transaction:
 * since plan 2026-12-09 the default, not the effective date, gives the plans (BR11).
 */
export const publishPlanVersion = async (
    client: Client,
    versionNumber: number,
    input: { effective_from?: string; full_inspection_limit?: number; ranges?: readonly MatrixRange[]; as_default?: boolean } = {},
): Promise<StandardRow> => {
    const version = await commitTemplateVersion(client, versionNumber, {
        default_level: "III",
        full_inspection_limit: input.full_inspection_limit ?? 3,
        document_code: "IK.QC.01.01",
        revision: "Rev 00",
        effective_from: input.effective_from ?? "2026-07-13",
        ...(input.ranges && { ranges: input.ranges }),
    });
    if (input.as_default) await commitDefaultMove(client, version);
    return version;
};

/** The ISO 2859-1 matrix of one AQL value as fixture ranges (BR4). */
export const isoRangesOf = (aql: QCSamplingAqlDTO): MatrixRange[] =>
    samplingIsoMatrix(aql).map((range) => ({ lot_min: range.lot_min, lot_max: range.lot_max, cells: range.cells.map((cell) => ({ ...cell })) }));

/**
 * Commits version n as a named ISO version (plan 2026-12-09, BR1, BR4): the ISO matrix of `aql`, Level II by default,
 * IK.QC.01.01 Rev 00. The first published version takes the default mark (BR9); a later one does not.
 */
export const publishNamedVersion = (
    client: Client,
    versionNumber: number,
    input: { name: string; aql: QCSamplingAqlDTO; default_level?: InspectionLevel; effective_from?: string },
): Promise<StandardRow> =>
    commitTemplateVersion(client, versionNumber, {
        name: input.name,
        aql: String(input.aql),
        default_level: input.default_level ?? "II",
        document_code: "IK.QC.01.01",
        revision: "Rev 00",
        ...(input.effective_from && { effective_from: input.effective_from }),
        ranges: isoRangesOf(input.aql),
    });

/**
 * The default move to `standard` as "Jadikan Default" does (BR9), in the open transaction of `client`: the old mark goes
 * first, as the partial unique index needs, then the target takes it; each changed row raises `version` by 1.
 */
export const applyDefaultMove = async (client: Client, standard: StandardRow): Promise<void> => {
    await client.query(sql`UPDATE "qc_sampling_standards" SET "is_default" = false, "version" = "version" + 1 WHERE "is_default" AND "id" <> ${standard.id}`);
    await client.query(sql`UPDATE "qc_sampling_standards" SET "is_default" = true, "version" = "version" + 1 WHERE "id" = ${standard.id}`);
};

/** "Arsipkan" of a published version that is not the default (BR10), in the open transaction of `client`. */
export const applyArchive = async (client: Client, standard: StandardRow): Promise<void> => {
    await client.query(sql`UPDATE "qc_sampling_standards" SET "status" = 'ARCHIVED', "version" = "version" + 1 WHERE "id" = ${standard.id}`);
};

/**
 * Commits a default move to `standard` (`applyDefaultMove`). One transaction, so the deferred rule
 * `qc_sampling_standards_default_exists` sees one default at the commit.
 */
export const commitDefaultMove = (client: Client, standard: StandardRow): Promise<void> =>
    committed(client, () => applyDefaultMove(client, standard));

/** Commits "Arsipkan" of a published version that is not the default (`applyArchive`). */
export const commitArchive = (client: Client, standard: StandardRow): Promise<void> =>
    committed(client, () => applyArchive(client, standard));

/** The matrix of version 2 of T15.5, T15.9, and T15.11: the template, with the Level III cell of 3201–10000 at n unit 200, Ac 14. */
export const versionTwoRanges = (): MatrixRange[] => withCell(templateRanges(), 3201, "III", { sample_size: 200, ac: 14 });

/** A lot counted without a difference. */
export const countedLot = (qty: string): PlanLotInput => ({ received: qty, counted: qty });
/** An item whose line unit and item unit are `PCS`, with an empty `uom_snapshot`. */
export const pcsItem = (...lots: PlanLotInput[]): PlanItemInput => ({ unit: "PCS", lots });

/** The wire form of an answer: a replay returns the stored JSON of the first answer (contract §4). */
export const wireOf = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

/**
 * Renames the unit row of an item (its line unit and its item unit are one row, `setItemUnits`): the unit of the lot changes
 * by id (BR16, T15.6, T15.11).
 */
export const renameItemUnit = async (itemId: string, name: string): Promise<void> => {
    const item = await prisma.item.findUniqueOrThrow({ where: { id: itemId }, select: { unit_id: true } });
    await prisma.unit.update({ where: { id: item.unit_id }, data: { name } });
};

/**
 * The `plan_key` of the given lots (input indexes; default every lot) in a fresh detail read, in the given order. A lot
 * without a live plan fails, so a test never sends an absent key by mistake.
 */
export const planKeysOf = async (seeded: SeededPlanIncoming, indexes: readonly number[] = seeded.lot_slugs.map((_slug, index) => index)): Promise<string[]> => {
    const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
    const lots = (view.items ?? []).flatMap((item) => item.lots);
    return indexes.map((index) => {
        const slug = seeded.lot_slugs[index];
        const key = lots.find((lot) => lot.slug === slug)?.sampling_plan?.plan_key;
        if (key === undefined) throw new Error(`the lot ${slug} has no live plan with a key`);
        return key;
    });
};

/**
 * One decision item: the lot by input index, the quantities, and the plan key to send (absent: no field). A chosen
 * version and its reason (plan 2026-12-09, BR12, BR13) are sent only when given.
 */
export type DecisionRow = {
    lot: number;
    good: number;
    reject?: number;
    sampling_plan_key?: string;
    sampling_standard_slug?: string;
    sampling_reason?: string;
};

/**
 * The decision request of the given rows on a fresh detail read: the current Incoming and lot versions, the given
 * idempotency key or a new one, and a reason for each REJECT.
 */
export const decisionRequestOf = async (
    seeded: SeededPlanIncoming,
    rows: readonly DecisionRow[],
    idempotencyKey: string = crypto.randomUUID(),
): Promise<DecideIncomingInput> => {
    const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
    const lots = (view.items ?? []).flatMap((item) => item.lots);
    return {
        expected_version: view.version,
        idempotency_key: idempotencyKey,
        decision_items: rows.map((row) => {
            const lot = lots.find((candidate) => candidate.slug === seeded.lot_slugs[row.lot]);
            if (!lot) throw new Error(`the detail has no lot ${row.lot}`);
            return {
                lot_slug: lot.slug,
                expected_lot_version: lot.version,
                good_qty: row.good,
                reject_qty: row.reject ?? 0,
                ...(row.reject !== undefined && row.reject > 0 && { reason: "Kemasan rusak" }),
                ...(row.sampling_plan_key !== undefined && { sampling_plan_key: row.sampling_plan_key }),
                ...(row.sampling_standard_slug !== undefined && { sampling_standard_slug: row.sampling_standard_slug }),
                ...(row.sampling_reason !== undefined && { sampling_reason: row.sampling_reason }),
            };
        }),
    };
};

/**
 * Every row and version that a decision of the seeded Incoming writes: its decisions, all plan rows, the stock movements
 * and balances of its items, the follow-ups of its PO, its audit events, and the versions and quantities of the Incoming
 * and its lots. "Nothing stored" compares two reads (T15.5–T15.8, T15.11, T15.15, T15.16).
 */
export const decisionStateOf = async (seeded: SeededPlanIncoming) => {
    const [decisions, plans, movements, balances, followups, events, incoming, lots] = await Promise.all([
        prisma.qCDecision.count({ where: { incoming_id: seeded.id } }),
        prisma.qCDecisionSamplingPlan.count(),
        prisma.itemStockMovement.count({ where: { item_id: { in: seeded.item_ids } } }),
        prisma.itemStockBalance.findMany({
            where: { item_id: { in: seeded.item_ids } },
            select: { item_id: true, warehouse_id: true, stock_condition: true, qty: true },
            orderBy: [{ item_id: "asc" }, { warehouse_id: "asc" }, { stock_condition: "asc" }],
        }),
        prisma.purchaseRejectFollowup.count({ where: { po_id: seeded.po_id } }),
        prisma.qCAuditEvent.count({ where: { incoming_id: seeded.id } }),
        prisma.qCIncoming.findUniqueOrThrow({ where: { id: seeded.id }, select: { version: true, status: true } }),
        prisma.qCLot.findMany({ where: { incoming_id: seeded.id }, select: { slug: true, version: true, hold_qty: true, good_qty: true, reject_qty: true }, orderBy: { slug: "asc" } }),
    ]);
    return {
        decisions,
        plans,
        movements,
        balances: balances.map((row) => `${row.item_id}|${row.warehouse_id}|${row.stock_condition}|${row.qty.toFixed(2)}`),
        followups,
        events,
        incoming,
        lots: lots.map((lot) => `${lot.slug}|v${lot.version}|${lot.hold_qty.toFixed(2)}|${lot.good_qty.toFixed(2)}|${lot.reject_qty.toFixed(2)}`),
    };
};

/** The idempotency key, the request hash, and the actor of an old decision replay row (T15.14). */
export type OldDecisionReplay = { actor: { id: string; email: string }; idempotency_key: string; request_hash: string; decision_index: number };

/**
 * Stores the replay row of a seeded decision as the code before T15 writes it (T15.14, AB15, L464): the INCOMING_DECIDED
 * event with the scope `QC_INCOMING_DECIDE:<actor id>`, the key, the request hash, and the quantities, then the first
 * result in its payload (`writeAuditEvents`, then `storeQcResult`). The result is the detail after the event. Returns it.
 */
export const storeDecisionReplay = async (seeded: SeededPlanIncoming, input: OldDecisionReplay): Promise<Prisma.InputJsonObject> => {
    const decision = await prisma.qCDecision.findUniqueOrThrow({
        where: { slug: seeded.decision_slugs[input.decision_index]! },
        select: { id: true, lot_id: true, posting_group_id: true, good_qty: true, reject_qty: true },
    });
    const quantities = { good_qty: decision.good_qty.toFixed(2), reject_qty: decision.reject_qty.toFixed(2) };
    const event = await prisma.qCAuditEvent.create({
        data: {
            slug: `qca-${crypto.randomUUID()}`,
            event_type: "INCOMING_DECIDED",
            incoming_id: seeded.id,
            lot_id: decision.lot_id,
            source_type: "QC_DECISION",
            source_id: decision.id,
            posting_group_id: decision.posting_group_id,
            idempotency_scope: `QC_INCOMING_DECIDE:${input.actor.id}`,
            idempotency_key: input.idempotency_key,
            request_hash: input.request_hash,
            payload: quantities,
            actor_id: input.actor.id,
            actor_email: input.actor.email,
        },
        select: { id: true },
    });
    const result = toQcResultJson(await incomingService.detail(seeded.slug, SYSTEM_ACTOR));
    await prisma.qCAuditEvent.update({ where: { id: event.id }, data: { payload: { ...quantities, result } } });
    return result;
};

/**
 * T15.18 (plan N2): one counted lot of a `seedTrackingPo` PO through the coverage helpers: an arrival of 600, the physical
 * receipt of 600, and a count without a difference. The PO item snapshot is `PCS`, so the effective unit of the lot is
 * `PCS`. Its cleanup is `cleanupCoverage`.
 */
export const seedTrackingDecisionLot = async (): Promise<{ po: TrackingPoFixture; incomingSlug: string }> => {
    // BR16: the units are found by id, so the line and the item are in the unit PCS (ratio 1), not only the text snapshot.
    const po = await seedItemTrackingPo({ quantities: [1_000], lines: [{ unit: "PCS", ratio: 1, item_unit: "PCS" }] });
    const warehouse = await seedCoverageWarehouse();
    const { incomingSlug } = await arriveShipmentOf(po, 600, warehouse);
    await receivePhysical(po, incomingSlug, 600);
    await countLot(incomingSlug, { matches_sj: true });
    return { po, incomingSlug };
};
