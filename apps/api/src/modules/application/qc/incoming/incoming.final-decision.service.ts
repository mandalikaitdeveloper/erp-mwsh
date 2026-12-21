import { Prisma } from "@prisma/client";
import type { z } from "zod";
import { summarizeFinalDecision } from "@erp/shared/qc/incoming/final-decision-calculation";
import type { RequestQCIncomingFinalDecisionSchema } from "@erp/shared/qc/incoming/incoming-decision.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../../config/prisma.js";
import { ValidationError } from "../../../../lib/errors.js";
import { warehouseDestinationKind } from "../../../../lib/warehouse-destination.js";
import { isActivePairFg } from "../internal/destination-warehouse.shared.js";
import { destinationKind } from "../internal/goods-issue.shared.js";
import { handoverDestinationOf, handoverLotSource, lockHandoverWarehouses, sendHandover, type HandoverDestination } from "../internal/handover.shared.js";
import { readLotUnits } from "../internal/lot-unit.shared.js";
import {
    assertFgWholeQuantities,
    assertPermission,
    lockLots,
    nextQcNumbers,
    qcRequestHash,
    qcScope,
    refreshIncomingStatuses,
    serverBusinessDate,
    stateInvalid,
    toQty,
    type LockedLot,
    type QCActor,
    type QCClient,
    type QCIdempotency,
} from "../internal/qc.shared.js";
import { postDecisionSamples, storeDecision } from "./internal/incoming-decision-posting.shared.js";
import { assertLotBatch, loadDecisionHistory, planDecision, toDecisionLot } from "./internal/incoming-decision-rules.shared.js";
import {
    TX_OPTIONS,
    findIncomingIdentity,
    lockDecidableLot,
    settleMutation,
    storeResult,
    storedReplay,
    type IncomingResult,
    type Outcome,
} from "./internal/incoming-lock.shared.js";

// QC Incoming, final decision of a lot (docs/modules/qc/final-decision/): the samples, the stock, and the Penyerahan to the
// destination warehouse, all or nothing (BR19). The goods stay in Gudang QC until that warehouse receives them (BR37). Lock order: PO, Incoming, lot, document numbers, warehouses, RM, ledger.

export type FinalDecisionInput = z.output<typeof RequestQCIncomingFinalDecisionSchema>;

const QUANTITY = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });

const destinationRefused = (message: string, code: string): ValidationError =>
    new ValidationError(message, [{ path: ["destination_warehouse_slug"], message }], 422, code);

/** BR26: an active STANDARD warehouse. An FG warehouse takes only a Kertas Tester with an active paired FG. Its lock checks it again. */
async function chosenDestination(tx: QCClient, lot: LockedLot, slug: string): Promise<HandoverDestination> {
    const warehouse = await tx.warehouse.findUnique({ where: { slug }, select: { id: true, slug: true, name: true, type: true, stock_role: true, deleted_at: true } });
    const kind = warehouse && warehouseDestinationKind(warehouse);
    if (!warehouse || !kind) throw destinationRefused("Gudang tujuan harus gudang aktif untuk RM atau FG", "WAREHOUSE_STOCK_ROLE_INVALID");
    if (kind === "FG") {
        const rm = await tx.rawMaterial.findUnique({ where: { id: lot.rm_id }, select: { paired_fg: { select: { status: true, deleted_at: true } } } });
        if (!isActivePairFg(rm?.paired_fg ?? null)) throw destinationRefused("Gudang FG hanya untuk RM Kertas Tester dengan FG pasangan aktif", "QC_DESTINATION_NOT_ALLOWED");
    }
    return { id: warehouse.id, slug: warehouse.slug, name: warehouse.name, kind };
}

/** The warehouse that QC chose for the good quantity, or the stored destination of the lot. Null without one. */
async function destinationOf(tx: QCClient, lot: LockedLot, chosenSlug: string | undefined): Promise<HandoverDestination | null> {
    if (lot.stock_place !== "QC_WAREHOUSE") return null;
    const stored = handoverDestinationOf(await tx.qCLot.findUniqueOrThrow({ where: { id: lot.id }, select: handoverLotSource }));
    return chosenSlug === undefined || chosenSlug === stored?.slug ? stored : chosenDestination(tx, lot, chosenSlug);
}

/** Decides a lot that the quality check released. The request names the samples and the warehouse, and the server computes every total (BR18, S10). */
export const recordFinalDecision = async (slug: string, data: FinalDecisionInput, actor: QCActor): Promise<IncomingResult> => {
    // BR16: each sample is a Goods Issue, so it needs the key of the Goods Issue screen too.
    if ((data.samples ?? []).length > 0) assertPermission(actor, PERMISSIONS.qc.issueWrite);
    const { idempotency_key, ...content } = data;
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_INCOMING_FINAL_DECIDE", actor.id),
        key: idempotency_key,
        hash: qcRequestHash({ slug, content: JSON.parse(JSON.stringify(content)) }),
    };
    const replay = await storedReplay(prisma, idempotency, { actor, action: "read" });
    if (replay) return replay;
    const identity = await findIncomingIdentity(prisma, slug);
    return settleMutation(prisma, idempotency, { actor, action: "read" }, () =>
        prisma.$transaction((tx) => decideLot(tx, { identity, data, actor, idempotency }), TX_OPTIONS));
};

async function decideLot(
    tx: QCClient, { identity, data, actor, idempotency }: { identity: { id: string; po_id: string }; data: FinalDecisionInput; actor: QCActor; idempotency: QCIdempotency },
): Promise<Outcome> {
    const locked = await lockDecidableLot(tx, { identity, expected_version: data.expected_version, item: data, actor, idempotency });
    if (!locked) return null;
    const { lot, incoming } = locked;
    // BR28: the final decision is the only step that waits for both checks.
    if (lot.counted_at === null) throw stateInvalid(`Lot ${lot.lot_code} belum selesai dihitung`);
    const history = await loadDecisionHistory(tx, lot.id);
    if (lot.hold_qty.lte(0) || history.decisions.at(-1)?.result !== "RELEASED") throw stateInvalid(`Lot ${lot.lot_code} belum di-release dari cek kualitas`);
    // BR43: the batch gate comes after the locks and before any number or posting.
    assertLotBatch(lot);

    const samples = data.samples ?? [];
    const target = await destinationOf(tx, lot, data.destination_warehouse_slug);
    samples.forEach((sample, index) => assertFgWholeQuantities(target?.kind ?? destinationKind(lot), [sample.qty], ["samples", index, "qty"]));
    const { active, special, row: plan } = await planDecision(tx, lot, history, {});
    const summary = summarizeFinalDecision({ received_qty: toQty(lot.received_qty), lot: toDecisionLot(lot, history, plan), samples: samples.map((sample) => sample.qty) });
    if (summary.total_good_qty < 0) {
        const unit = (await readLotUnits(tx, [lot.id])).get(lot.id);
        const message = `Paling banyak ${QUANTITY.format(summary.good_qty)}${unit ? ` ${unit}` : ""}`;
        throw new ValidationError("Jumlah pengambilan melebihi Good", [{ path: ["samples"], message }], 422);
    }

    const occurredOn = serverBusinessDate();
    const totalGood = new Prisma.Decimal(summary.total_good_qty);
    const destination = totalGood.gt(0) ? target : null;
    // An FG has no fraction. A lot for an RM warehouse can have one.
    if (destination) assertFgWholeQuantities(destination.kind, [summary.total_good_qty], ["destination_warehouse_slug"]);
    const sampleNumbers = samples.length > 0 ? await nextQcNumbers(tx, "QCG", samples.length) : [];
    const [handoverNumber] = destination ? await nextQcNumbers(tx, "QCH") : [];
    // Both warehouses are locked in id order before the first posting, as a Penyerahan does, so the two never wait for each other.
    if (destination) await lockHandoverWarehouses(tx, lot.qc_warehouse_id, destination);

    const decision = await storeDecision(tx, { ...locked, occurredOn, actor, idempotency }, {
        result: "DECIDED",
        quantity: { good: new Prisma.Decimal(summary.good_qty), reject: new Prisma.Decimal(summary.reject_quality_qty) },
        sample: { sample_decision_id: history.sample!.id },
        notes: data.notes,
        plan,
    });
    await postDecisionSamples(tx, decision.lot, samples, { numbers: sampleNumbers, decision_id: decision.id, occurredOn, actor });
    if (destination) {
        // The samples changed the balances of the lot.
        const [current] = await lockLots(tx, [lot.id]);
        await sendHandover(tx, [{ lot: current!, qty: totalGood }], { number: handoverNumber!, destination, posting: occurredOn, actor });
    }
    await refreshIncomingStatuses(tx, [incoming.id]);
    // special-test T12 note (a): the marked version of the same read gives the other lots their special plans without a second read.
    return storeResult(tx, idempotency, incoming.id, { active, special });
}
