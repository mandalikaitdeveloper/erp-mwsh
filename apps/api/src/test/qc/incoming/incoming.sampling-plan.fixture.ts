import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import type { DecideIncomingInput } from "../../../modules/application/qc/incoming/incoming.service.js";
import { postQcLotStock } from "../../../modules/application/qc/internal/qc-item-stock.shared.js";
import { poItemFixture } from "../../purchase/po/po-item.fixture.js";
import { cleanupItemQcPos, seedItemOrderedPo, seedItemReceipt, type ItemQcPo } from "../../purchase/po/po-item-qc.fixture.js";
import { cleanupQcRows } from "../qc.fixture.js";
import type { Client } from "pg";
import type { TrackingPoFixture } from "../../purchase/tracking/tracking.fixture.js";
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
import { arriveShipmentOf, countLot, receivePhysical, seedCountPo, seedCoverageWarehouse } from "./incoming.coverage.fixture.js";
import { MATCHES_SJ } from "./incoming.count-body.fixture.js";
import { checkItem, decisionBody, defectItem } from "./incoming.decision-body.fixture.js";
import { jakartaDate, SYSTEM_ACTOR } from "./incoming.fixture.js";

// Builders of the sampling plan cases of the Incoming detail and the decision write (plan 2026-12-04-qc-sampling-standard,
// T14, T15). One Incoming of an item PO (T6c: the item model, BR2, BR15): one PO line per input item, each on its own item, and the
// lots, counts, decisions, decision corrections, and stored plans that the input names, written as rows. By default no stock balance is
// posted for the lots: the detail read and its sampling plans read only these rows. `hold_balance` posts the HOLD balance that a
// decision of the service posts from (T15), through the item ledger adapter. Cleanup: `cleanupPlanIncoming`.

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
 * `supplier_batch` is the batch of the lot: absent gives `B-<position>` (final-decision BR43), null gives a lot without a batch.
 */
export type PlanLotInput = { received: string; counted?: string; decisions?: readonly PlanDecisionInput[]; supplier_batch?: string | null };

/**
 * One Incoming item on its own item. `rm_unit` names the unit of the item and of its PO line (factor 1; absent: the fixture unit `KG`
 * stays). `uom_snapshot` is the unit snapshot of the item (absent: empty). An item always has a unit, so there is no "no unit" case.
 */
export type PlanItemInput = { rm_unit?: string; uom_snapshot?: string | null; lots: readonly PlanLotInput[]; /** `FG` makes the PO line, the Incoming item, and the lots an FG item (BR9, BR13). Default `RM`. */ item_type?: "RM" | "FG" };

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
    /** LEGACY by default. On COUNT a REJECT of a decision opens a follow-up of the PO (BR6). */
    coverage_rule?: "LEGACY" | "COUNT";
    /** Posts the HOLD balance of each item in the QC warehouse (item ledger): the sum of the HOLD of its lots (T15). */
    hold_balance?: boolean;
};

const dec = (value: Prisma.Decimal.Value): Prisma.Decimal => new Prisma.Decimal(value);

/** Replaces the item of one PO line with a new FG item (the PO fixture makes RM items only). The FG keeps its own unit; `rm_unit` may rename it. */
const makeFgLine = async (po: ItemQcPo, index: number): Promise<void> => {
    const fg = await poItemFixture("PIQC-").createFg({ sku: `PIQC-${crypto.randomUUID().slice(0, 8)}-FG` });
    const unitId = (await prisma.item.findUniqueOrThrow({ where: { id: fg.id }, select: { unit_id: true } })).unit_id;
    await prisma.purchaseOrderItem.update({ where: { id: po.po_item_ids[index]! }, data: { item_id: fg.id, item_type: "FG", unit_id: unitId } });
    po.item_ids[index] = fg.id;
};

/** Gives each item the unit its input names: a new unit row per item, on the item and on its PO line (factor 1, so the units are one). */
const setItemUnits = async (itemIds: readonly string[], poItemIds: readonly string[], items: readonly PlanItemInput[], tag: string): Promise<void> => {
    const named = items.flatMap((item, index) => (item.rm_unit === undefined ? [] : [{ index, name: item.rm_unit }]));
    const units = await prisma.unit.createManyAndReturn({
        data: named.map(({ index, name }) => ({ slug: `${PLAN_UNIT_PREFIX}${tag}-${index}`, name })),
        select: { id: true, slug: true },
    });
    await Promise.all(named.flatMap(({ index }) => {
        const unitId = units.find((unit) => unit.slug === `${PLAN_UNIT_PREFIX}${tag}-${index}`)!.id;
        return [
            prisma.item.update({ where: { id: itemIds[index]! }, data: { unit_id: unitId } }),
            prisma.purchaseOrderItem.update({ where: { id: poItemIds[index]! }, data: { unit_id: unitId } }),
        ];
    }));
};

/** Seeds one Incoming in QUALITY_CHECK with the given items and lots; see the input types for each field. */
export const seedPlanIncoming = async (items: readonly PlanItemInput[], input: PlanIncomingOptions = {}): Promise<SeededPlanIncoming> => {
    const tag = input.tag ?? crypto.randomUUID().slice(0, 8);
    const po = await seedItemOrderedPo(items.map(() => 1_000));
    const ctx = { po, qcWarehouse: { id: po.qc_warehouse_id }, destination: { id: po.warehouse_id } };
    if (input.category && input.category !== "LOCAL") {
        const supplier = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { supplier_id: true } });
        await prisma.supplier.update({ where: { id: supplier.supplier_id }, data: input.category === "FRAGRANCE" ? { is_fragrance: true } : { source: "IMPORT" } });
    }
    for (const [index, item] of items.entries()) if (item.item_type === "FG") await makeFgLine(po, index);
    await setItemUnits(po.item_ids, po.po_item_ids, items, tag);
    const lots = items.flatMap((item, itemIndex) => item.lots.map((lot) => ({ itemIndex, lot })));
    // One receipt item per lot (unique qc_lots.receipt_item_id); its quantity does not matter to the detail read.
    const receipts: Awaited<ReturnType<typeof seedItemReceipt>>[] = [];
    for (const { itemIndex } of lots) receipts.push(await seedItemReceipt(po, { item_index: itemIndex, qty: 1 }));
    const today = new Date(`${jakartaDate()}T00:00:00.000Z`);
    const actor = { created_by: FIXTURE_ACTOR, created_by_id: FIXTURE_ACTOR_ID };

    const incoming = await prisma.qCIncoming.create({
        data: {
            slug: `qcsp-in-${tag}`,
            incoming_number: `QCI-SP-${tag}`,
            po_id: ctx.po.po_id,
            qc_warehouse_id: ctx.qcWarehouse.id,
            destination_warehouse_id: ctx.destination.id,
            coverage_rule: input.coverage_rule ?? "LEGACY",
            delivery_note_number: `SJ-SP-${tag}`,
            delivery_note_date: today,
            status: "QUALITY_CHECK",
            received_on: today,
            receipt_id: receipts[0]?.receipt_id ?? null,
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
            item_type: item.item_type ?? "RM",
            uom_snapshot: item.uom_snapshot ?? null,
            delivery_note_qty: received,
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
            item_type: itemRows[itemIndex]!.item_type,
            qc_warehouse_id: ctx.qcWarehouse.id,
            stock_place: "QC_WAREHOUSE" as const,
            destination_warehouse_id: ctx.destination.id,
            receipt_item_id: receipts[index]!.receipt_item_id,
            supplier_batch: lot.supplier_batch === undefined ? `B-${index + 1}` : lot.supplier_batch,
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
            matches_delivery_note: delta.isZero(),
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
        // The HOLD of each lot goes to the item ledger through the adapter (item unit, one posting group). The items differ per input item.
        const holdLots = lotRows.filter((lot) => lot.hold_qty.gt(0));
        await prisma.$transaction((tx) => postQcLotStock(
            tx,
            holdLots.map((lot) => ({ lot_id: lot.id, warehouse_id: ctx.qcWarehouse.id, stock_condition: "HOLD" as const, delta: lot.hold_qty })),
            { actor: FIXTURE_ACTOR, reason: "QC sampling plan fixture HOLD" },
        ));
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

/** Removes every QC row (the sampling tables included), the receipt rows, the item stock, the fixture items and PO, and the units of this file. */
export const cleanupPlanIncoming = async (): Promise<void> => {
    await cleanupQcRows();
    const mine = { po: { supplier: { code: { startsWith: "PIQC-S-" } } } };
    const items = { item: { sku: { startsWith: "PIQC-" } } };
    await prisma.purchaseReceiptItem.deleteMany({ where: { po_item: mine } });
    await prisma.itemStockMovement.deleteMany({ where: items });
    await prisma.itemStockBalance.deleteMany({ where: items });
    await cleanupItemQcPos();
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
/** An item whose RM unit is `PCS`, with an empty `uom_snapshot`. */
export const pcsItem = (...lots: PlanLotInput[]): PlanItemInput => ({ rm_unit: "PCS", lots });

/** The wire form of an answer: a replay returns the stored JSON of the first answer (contract §4). */
export const wireOf = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

/**
 * Renames the unit row of an item (T15.6, T15.11). Its PO line shares that row when the input named a unit, so the unit of the plan
 * changes with it (BR16). An item always has a unit, so the old "give an RM without a unit one" helper is gone.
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
 * One released check: the lot by input index, Total Reject, and the plan key to send (absent: no field). A chosen
 * version and its reason (plan 2026-12-09, BR12, BR13) are sent only when given.
 */
export type DecisionRow = {
    lot: number;
    reject?: number;
    sampling_plan_key?: string;
    sampling_standard_slug?: string;
    sampling_reason?: string;
};

/**
 * The decision request of the given rows on a fresh detail read: the current Incoming and lot versions, the given
 * idempotency key or a new one, and one line for a Total Reject.
 */
export const decisionRequestOf = async (
    seeded: SeededPlanIncoming,
    rows: readonly DecisionRow[],
    idempotencyKey: string = crypto.randomUUID(),
): Promise<DecideIncomingInput> => {
    const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
    const lots = (view.items ?? []).flatMap((item) => item.lots);
    const items = rows.map((row) => {
        const lot = lots.find((candidate) => candidate.slug === seeded.lot_slugs[row.lot]);
        if (!lot) throw new Error(`the detail has no lot ${row.lot}`);
        return checkItem(lot, {
            ...(row.reject !== undefined && row.reject > 0 && { defects: [defectItem(row.reject)] }),
            ...(row.sampling_plan_key !== undefined && { sampling_plan_key: row.sampling_plan_key }),
            ...(row.sampling_standard_slug !== undefined && { sampling_standard_slug: row.sampling_standard_slug }),
            ...(row.sampling_reason !== undefined && { sampling_reason: row.sampling_reason }),
        });
    });
    return { ...decisionBody(view, items), idempotency_key: idempotencyKey };
};

/**
 * Every row and version that a decision of the seeded Incoming writes: its decisions, all plan rows, the stock movements
 * and balances of its items (item ledger), the follow-ups of its PO, its audit events, and the versions and quantities of the Incoming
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

/**
 * T15.18 (plan N2): one counted lot of a `seedTrackingPo` PO through the coverage helpers: an arrival of 600, the physical
 * receipt of 600, and a count without a difference. The PO item snapshot is `PCS`, so the effective unit of the lot is
 * `PCS`. Its cleanup is `cleanupCoverage`.
 */
export const seedTrackingDecisionLot = async (): Promise<{ po: TrackingPoFixture; incomingSlug: string }> => {
    const po = await seedCountPo(1_000);
    await prisma.purchaseOrderItem.update({ where: { id: po.po_item_ids[0]! }, data: { rm_uom_snapshot: "PCS" } });
    const warehouse = await seedCoverageWarehouse();
    const { incomingSlug } = await arriveShipmentOf(po, 600, warehouse);
    await receivePhysical(po, incomingSlug, 600);
    await countLot(incomingSlug, MATCHES_SJ);
    return { po, incomingSlug };
};
