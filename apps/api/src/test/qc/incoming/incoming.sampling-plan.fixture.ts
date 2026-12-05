import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { seedLegacyReceipt } from "../../purchase/receipt/receipt.fixtures.js";
import type { PlanValues } from "../sampling-standard/sampling-standard.fixture.js";
import { cleanupQcIncoming, jakartaDate, seedQcContext } from "./incoming.fixture.js";

// Builders of the sampling plan cases of the Incoming detail (plan 2026-12-04-qc-sampling-standard, T14).
// One Incoming of a LOCAL PO: one item per input item, each on its own RM, and the lots, counts, decisions, decision
// corrections, and stored plans that the input names, written as rows. No stock balance is posted for the lots: the
// detail read and its sampling plans read only these rows. Cleanup: `cleanupPlanIncoming`.

export const PLAN_UNIT_PREFIX = "qcsp-unit-";
const FIXTURE_ACTOR = "qc-sampling-plan-fixture@test.local";
const FIXTURE_ACTOR_ID = "qc-sampling-plan-fixture";
/** Decisions get increasing times from here, so "the latest decision" never depends on a frozen clock (L293). */
const DECISION_TIME_BASE = Date.parse("2026-12-05T01:00:00.000Z");

/** One quality decision of a lot, oldest first. `plan` stores a plan row; `corrected` adds a DECISION correction. */
export type PlanDecisionInput = { plan?: PlanValues; corrected?: boolean };

/**
 * One lot. `received` is `received_qty`. `counted` is `accepted_qty` after the count; without it the lot is not counted.
 * A lot with a decision that is not corrected has its whole accepted quantity in GOOD; any other lot keeps it in HOLD.
 */
export type PlanLotInput = { received: string; counted?: string; decisions?: readonly PlanDecisionInput[] };

/**
 * One Incoming item on its own RM. `rm_unit` names the unit of the RM (null: the RM has no unit; absent: the fixture
 * unit `KG` stays). `uom_snapshot` is the unit snapshot of the item (absent: empty).
 */
export type PlanItemInput = { rm_unit?: string | null; uom_snapshot?: string | null; lots: readonly PlanLotInput[] };

export type SeededPlanIncoming = {
    slug: string;
    po_slug: string;
    /** The lot slugs in input order: the lots of item 1, then the lots of item 2, and so on. */
    lot_slugs: string[];
    /** The decision slugs in input order. */
    decision_slugs: string[];
};

type PlanCategory = "LOCAL" | "IMPORT" | "FRAGRANCE";

const dec = (value: Prisma.Decimal.Value): Prisma.Decimal => new Prisma.Decimal(value);

/** Gives each RM the unit its input names: a new unit row per RM, or no unit. */
const setRmUnits = async (rmIds: readonly string[], items: readonly PlanItemInput[], tag: string): Promise<void> => {
    const named = items.flatMap((item, index) => (typeof item.rm_unit === "string" ? [{ index, name: item.rm_unit }] : []));
    const units = await prisma.unit.createManyAndReturn({
        data: named.map(({ index, name }) => ({ slug: `${PLAN_UNIT_PREFIX}${tag}-${index}`, name })),
        select: { id: true, slug: true },
    });
    const unitIdOf = (index: number): number | null => units.find((unit) => unit.slug === `${PLAN_UNIT_PREFIX}${tag}-${index}`)?.id ?? null;
    await Promise.all(items.flatMap((item, index) => (item.rm_unit === undefined
        ? []
        : [prisma.rawMaterial.update({ where: { id: rmIds[index]! }, data: { unit_id: unitIdOf(index) } })])));
};

/** Seeds one Incoming in QUALITY_CHECK with the given items and lots; see the input types for each field. */
export const seedPlanIncoming = async (items: readonly PlanItemInput[], input: { category?: PlanCategory } = {}): Promise<SeededPlanIncoming> => {
    const tag = crypto.randomUUID().slice(0, 8);
    const ctx = await seedQcContext({ ordered: items.map(() => 1_000), ...(input.category && { category: input.category }) });
    await setRmUnits(ctx.po.rm_ids, items, tag);
    const lots = items.flatMap((item, itemIndex) => item.lots.map((lot) => ({ itemIndex, lot })));
    // One receipt item per lot (unique qc_lots.receipt_item_id); its quantity does not matter to the detail read.
    const receipt = await seedLegacyReceipt(ctx.po, lots.map(({ itemIndex }) => ({ item_index: itemIndex, qty: 1 })));
    const today = new Date(`${jakartaDate()}T00:00:00.000Z`);
    const actor = { created_by: FIXTURE_ACTOR, created_by_id: FIXTURE_ACTOR_ID };

    const incoming = await prisma.qCIncoming.create({
        data: {
            slug: `qcsp-in-${tag}`,
            incoming_number: `QCI-SP-${tag}`,
            po_id: ctx.po.po_id,
            qc_warehouse_id: ctx.qcWarehouse.id,
            destination_warehouse_id: ctx.destination.id,
            coverage_rule: "LEGACY",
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
            rm_id: ctx.po.rm_ids[index]!,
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
            rm_id: itemRows[itemIndex]!.rm_id,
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

    return {
        slug: incoming.slug,
        po_slug: ctx.po.po_slug,
        lot_slugs: lotRows.map((lot) => lot.slug),
        decision_slugs: decisionRows.map(({ row }) => row.slug),
    };
};

/** Removes every QC row (the sampling tables included), the receipt fixtures, the fixture RMs, and the units of this file. */
export const cleanupPlanIncoming = async (): Promise<void> => {
    await cleanupQcIncoming();
    await prisma.unit.deleteMany({ where: { slug: { startsWith: PLAN_UNIT_PREFIX } } });
};
