import prisma from "../../config/prisma.js";
import { attachSjFile } from "./qc.fixture.js";
import * as incomingService from "../../modules/application/qc/incoming/incoming.service.js";
import type { ResponseQCIncomingDTO } from "../../modules/application/qc/incoming/incoming.schema.js";
import { createArrivalWithFile, createInput, jakartaDate, seedQcContext, SYSTEM_ACTOR, type QcContext } from "./incoming/incoming.fixture.js";

// End-to-end QC fixture through the real services: arrival, receive, count, and optional decision.
// S4-2b T11: this fixture serves OLD rows (an old-row PO, `rm_id` lots). BR3 hides those rows from the QC reads, so a suite that
// proves an item assertion seeds through `qc-item.fixture.ts` (`shipItemPo`: item PO, shipment save, incoming at Q) and receives
// with `incomingService.receive`. The count and decision steps of an item lot belong to T12 (the count service reads the lot
// relation of the RM key until then), so this file moves to the item flow with the part 2 and issue suites (T13, T15).
export type CountedLot = { ctx: QcContext; incoming: ResponseQCIncomingDTO; lotSlug: string; lotId: string };

/**
 * `viaArrival` makes the incoming through the arrival command, so it holds a Surat Jalan file (plan N11). The default is the
 * LEGACY fixture path of `incomingService.create` (with a destination warehouse), which the legacy-flow suites need.
 */
export const receiveAndCount = async (
    ctx: QcContext,
    qty: number,
    decision: { good?: number; reject?: number } = {},
    viaArrival = false,
): Promise<Omit<CountedLot, "ctx">> => {
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: ctx.po.po_id }, select: { version: true } });
    const { incoming } = viaArrival
        ? await createArrivalWithFile(ctx, { qty })
        : await incomingService.create(createInput(ctx, {
            items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: qty }], expected_po_version: po.version,
        }), SYSTEM_ACTOR);
    // BR3: a legacy incoming (no arrival file) needs one active Surat Jalan file before its receive.
    if (!viaArrival) await attachSjFile(incoming.slug);
    let current = (await incomingService.receive(incoming.slug, {
        expected_version: 1, expected_po_version: po.version, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
        items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, received_qty: qty }],
    }, SYSTEM_ACTOR)).incoming;
    const lot = current.items![0]!.lots[0]!;
    current = (await incomingService.recordCounts(incoming.slug, {
        expected_version: current.version, expected_po_version: current.po.version, idempotency_key: crypto.randomUUID(),
        count_items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, matches_sj: true }],
    }, SYSTEM_ACTOR)).incoming;
    const good = decision.good ?? 0;
    const reject = decision.reject ?? 0;
    if (good + reject > 0) {
        const counted = current.items![0]!.lots[0]!;
        current = (await incomingService.recordDecisions(incoming.slug, {
            expected_version: current.version, idempotency_key: crypto.randomUUID(),
            decision_items: [{ lot_slug: counted.slug, expected_lot_version: counted.version, good_qty: good, reject_qty: reject, ...(reject > 0 && { reason: "Reject fixture" }) }],
        }, SYSTEM_ACTOR)).incoming;
    }
    const row = await prisma.qCLot.findUniqueOrThrow({ where: { slug: lot.slug }, select: { id: true } });
    return { incoming: current, lotSlug: lot.slug, lotId: row.id };
};

/** A counted lot of a new PO; HOLD = qty − good − reject. */
export const seedCountedLot = async (
    input: { qty?: number; good?: number; reject?: number; category?: "LOCAL" | "IMPORT" | "FRAGRANCE"; viaArrival?: boolean } = {},
): Promise<CountedLot> => {
    const qty = input.qty ?? 100;
    const ctx = await seedQcContext({ ordered: [qty], ...(input.category && { category: input.category }) });
    return { ctx, ...(await receiveAndCount(ctx, qty, { good: input.good ?? 0, reject: input.reject ?? 0 }, input.viaArrival ?? false)) };
};

export const lotState = async (slug: string) => {
    const lot = await prisma.qCLot.findUniqueOrThrow({ where: { slug } });
    return {
        version: lot.version,
        accepted: Number(lot.accepted_qty),
        good: Number(lot.good_qty),
        hold: Number(lot.hold_qty),
        reject: Number(lot.reject_qty),
        allocated: Number(lot.allocated_good_qty),
        issued: Number(lot.issued_permanent_qty),
        loan: Number(lot.loan_outstanding_qty),
    };
};
