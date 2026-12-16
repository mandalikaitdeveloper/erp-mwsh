import { Prisma } from "@prisma/client";
import { ValidationError } from "../../../../../lib/errors.js";
import { lockStockWarehouse, postStockEntries } from "../../../../../lib/stock-ledger.js";
import { loadSupplierCoverageForItems } from "../../../purchase/internal/purchase.coverage.shared.js";
import { classifyOverReceipt } from "../../../purchase/internal/purchase.coverage.utils.js";
import {
    assertFgWholeQuantities,
    downstreamExists,
    hasDownstream,
    insufficientBalance,
    lockLots,
    qcNotFound,
    quantityMismatch,
    refreshIncomingStatuses,
    staleVersion,
    stateInvalid,
    sumDecimal,
    writeAuditEvents,
    type serverBusinessDate,
    type LockedLot,
    type QCActor,
    type QCClient,
    type QCIdempotency,
} from "../../internal/qc.shared.js";
import { directEntry, directTargets, postDirectStock } from "../../internal/direct-stock.shared.js";
import { invalidQcWarehouse, type LockedPo } from "./incoming-arrival.shared.js";
import type { CorrectionContext, CorrectionInput, LockedIncoming } from "./incoming-lock.shared.js";

// QC Incoming, count part: the postings of a count and of its correction. They run in the transaction of the caller.

export type CountIncomingInput = {
    expected_version: number;
    expected_po_version: number;
    idempotency_key: string;
    count_items: Array<{
        lot_slug: string;
        expected_lot_version: number;
        matches_sj: boolean;
        actual_qty?: number | undefined;
        reason?: string | undefined;
        over_receipt_reason?: string | undefined;
    }>;
};

type CorrectCountInput = CorrectionInput & {
    /** One replacement count for the lot of the source count (BR12). */
    count_items?: CountIncomingInput["count_items"] | undefined;
};

const OVER_RECEIPT_REASON_REQUIRED = "Alasan kelebihan terhadap sisa PO wajib diisi";

type CountPostingContext = {
    tx: QCClient;
    incoming: LockedIncoming;
    po: LockedPo;
    actor: QCActor;
    occurredOn: ReturnType<typeof serverBusinessDate>;
    /** Set only when the count audit event carries the idempotency record of the request (a correction event carries it instead). */
    idempotency?: QCIdempotency | undefined;
};

/**
 * The count checks and postings shared by a count request and the replacement of a Koreksi Hitung (plan N7):
 * reference, BR5 reason, over-receipt guard (BR14), count rows, coverage rows, HOLD posting, lot update, and audit.
 * The caller holds the PO, Incoming, and lot locks, passes the freshly locked lots, and moves the PO version.
 */
export async function postCounts(
    { tx, incoming, po, actor, occurredOn, idempotency }: CountPostingContext,
    rows: CountIncomingInput["count_items"],
    lots: Map<string, LockedLot>,
): Promise<{ coverageMoved: boolean }> {
    const countRule = incoming.coverage_rule === "COUNT";
    // Part B: each DIRECT lot counts on its own destination (BR15); the legacy flow keeps HOLD of the QC warehouse.
    const targets = incoming.coverage_rule === "DIRECT" ? await directTargets(tx, [...lots.values()]) : null;
    const kindOf = (lot: LockedLot) => targets?.get(lot.id)?.kind ?? incoming.destination_kind;
    // matches_sj records actual = SJ (spec §7). The SJ quantity belongs to the Incoming item, so it is the reference
    // only for an item with one lot. The contract gives no SJ split per batch: several lots need an explicit actual_qty.
    const sjItems = await tx.qCIncomingItem.findMany({
        where: { id: { in: [...new Set([...lots.values()].map((lot) => lot.incoming_item_id))] } },
        select: { id: true, sj_qty: true, _count: { select: { lots: true } } },
    });
    const sjReference = new Map(sjItems.map((item) => [item.id, item._count.lots === 1 ? item.sj_qty : null]));

    const reasonIssues: Array<{ path: Array<string | number>; message: string }> = [];
    const counts = rows.map((row, index) => {
        const lot = lots.get(row.lot_slug)!;
        // A count needs the whole custody in HOLD; decisions, issues, and loans block it.
        if (hasDownstream(lot)) throw downstreamExists(`Lot ${lot.lot_code} sudah memiliki keputusan atau pengeluaran`);
        const sjQty = sjReference.get(lot.incoming_item_id) ?? null;
        if (row.matches_sj && sjQty === null) {
            throw quantityMismatch(`Item lot ${lot.lot_code} memiliki beberapa batch; isi jumlah aktual per lot`);
        }
        const expected = sjQty ?? lot.received_qty;
        const actual = row.matches_sj ? expected : new Prisma.Decimal(row.actual_qty ?? 0);
        // BR5: a reason is required only when the actual quantity differs from the reference quantity.
        if (!actual.equals(expected) && !row.reason?.trim()) {
            reasonIssues.push({ path: ["count_items", index, "reason"], message: "Alasan selisih wajib diisi" });
        }
        // README BR6: check the resolved actual, so matches_sj cannot post a fractional SJ quantity to an FG lot.
        assertFgWholeQuantities(kindOf(lot), [actual]);
        const delta = actual.minus(lot.accepted_qty);
        if (delta.isNegative() && delta.abs().gt(lot.hold_qty)) throw insufficientBalance("Saldo HOLD lot tidak mencukupi untuk koreksi hitung");
        // Supplier coverage moves by the delta of a LEGACY lot (its receipt already posted the received quantity).
        // A COUNT lot earns its first coverage at its first active count: the whole counted quantity (BR4).
        const coverageDelta = countRule && lot.counted_at === null ? actual : delta;
        return { row, index, lot, expected, actual, delta, coverageDelta };
    });
    // One 422 for the whole request, before any write: every row without a reason names its own path.
    if (reasonIssues.length > 0) throw new ValidationError("Alasan selisih wajib diisi", reasonIssues);

    // Positive coverage deltas use the receipt over-receipt guard per PO item (contract §7). The room excludes
    // the received but not counted quantity of the other COUNT lots; the lots of this request convert into coverage.
    const byItem = new Map<string, typeof counts>();
    for (const count of counts) byItem.set(count.lot.po_item_id, [...(byItem.get(count.lot.po_item_id) ?? []), count]);
    const coverage = new Map((await loadSupplierCoverageForItems(tx, [...byItem.keys()])).map((row) => [row.po_item_id, row]));
    // BR14: a missing over-receipt reason is a field error, one detail per positive row without a reason.
    const overReceiptIssues: Array<{ path: Array<string | number>; message: string }> = [];
    for (const [poItemId, itemCounts] of byItem) {
        const net = sumDecimal(itemCounts, (count) => count.coverageDelta);
        if (net.lte(0)) continue;
        const line = coverage.get(poItemId);
        const convertingNow = countRule ? sumDecimal(itemCounts.filter((count) => count.lot.counted_at === null), (count) => count.lot.received_qty) : new Prisma.Decimal(0);
        const remaining = (line?.open_qty ?? new Prisma.Decimal(0))
            .minus(line?.active_incoming_qty ?? 0)
            .minus((line?.uncounted_received_qty ?? new Prisma.Decimal(0)).minus(convertingNow));
        // BR16: the reason sits on the excess rows (new quantity above the lot quantity before this count; after a
        // reversal that is the previous_qty of the source count). Without an excess row it sits on the last row of the item
        // whose coverage change is positive, so the reason is stored with that coverage row. A positive net has one.
        const excess = itemCounts.filter((count) => count.actual.gt(count.lot.accepted_qty));
        const reasonRows = excess.length > 0 ? excess : [itemCounts.filter((count) => count.coverageDelta.gt(0)).at(-1)!];
        const check = classifyOverReceipt(remaining, net, reasonRows.every((count) => Boolean(count.row.over_receipt_reason?.trim())));
        if (check === "NO_REMAINING") throw quantityMismatch("Kelebihan hitung tidak dapat diposting: item PO sudah tidak memiliki sisa");
        if (check === "OVER_TOLERANCE") throw quantityMismatch("Kelebihan hitung melebihi toleransi 10%");
        if (check === "REASON_REQUIRED") {
            for (const count of reasonRows) {
                if (!count.row.over_receipt_reason?.trim()) {
                    overReceiptIssues.push({ path: ["count_items", count.index, "over_receipt_reason"], message: OVER_RECEIPT_REASON_REQUIRED });
                }
            }
        }
    }
    if (overReceiptIssues.length > 0) throw new ValidationError(OVER_RECEIPT_REASON_REQUIRED, overReceiptIssues);

    const moving = counts.filter((count) => !count.delta.isZero());
    const postingGroupId = moving.length > 0 ? crypto.randomUUID() : null;
    const countRows = counts.map((count) => ({ ...count, id: crypto.randomUUID() }));
    await tx.qCCount.createMany({
        data: countRows.map(({ id, row, lot, expected, actual, delta }) => ({
            id,
            slug: `qcc-${crypto.randomUUID()}`,
            incoming_id: incoming.id,
            lot_id: lot.id,
            matches_sj: row.matches_sj,
            expected_qty: expected,
            previous_qty: lot.accepted_qty,
            actual_qty: actual,
            delta_qty: delta,
            reason: row.reason?.trim() || null,
            posting_group_id: delta.isZero() ? null : postingGroupId,
            occurred_on: occurredOn.date,
            created_by: actor.email,
            created_by_id: actor.id,
        })),
    });
    const coverageMoves = countRows.filter((count) => !count.coverageDelta.isZero());
    if (coverageMoves.length > 0) {
        await tx.purchaseReceiptQuantityCorrection.createMany({
            data: coverageMoves.map(({ id, row, lot, coverageDelta }) => ({
                slug: `prqc-${crypto.randomUUID()}`,
                po_id: po.id,
                po_item_id: lot.po_item_id,
                receipt_item_id: lot.receipt_item_id,
                count_id: id,
                delta_qty: coverageDelta,
                over_receipt_reason: coverageDelta.gt(0) ? row.over_receipt_reason?.trim() || null : null,
                occurred_on: occurredOn.date,
                created_by: actor.email,
            })),
        });
    }
    if (targets && moving.length > 0) {
        await postDirectStock(tx, moving.map(({ lot, delta }) => directEntry(targets.get(lot.id)!, "GOOD", occurredOn.period, delta)), {
            posting_group_id: postingGroupId!, actor: actor.email, reason: "QC count correction",
        });
    } else if (moving.length > 0) {
        if ((await lockStockWarehouse(tx, incoming.qc_warehouse_id)) !== "QC_INCOMING") throw invalidQcWarehouse();
        await postStockEntries(tx, moving.map(({ lot, delta }) => ({
            entity_type: "RM",
            entity_id: lot.rm_id,
            location_id: incoming.qc_warehouse_id,
            stock_condition: "HOLD",
            period_month: occurredOn.period,
            delta,
        })), { posting_group_id: postingGroupId!, actor: actor.email, reason: "QC count correction" });
    }
    const lotUpdates = counts.map(({ lot, delta }) => Prisma.sql`(${lot.id}::uuid, ${delta.toFixed(2)}::numeric)`);
    await tx.$executeRaw`
        UPDATE qc_lots AS lot
        SET accepted_qty = lot.accepted_qty + change.delta, hold_qty = lot.hold_qty + change.delta,
            counted_at = NOW() AT TIME ZONE 'UTC', version = lot.version + 1, updated_at = NOW() AT TIME ZONE 'UTC'
        FROM (VALUES ${Prisma.join(lotUpdates)}) AS change(id, delta)
        WHERE lot.id = change.id
    `;
    await refreshIncomingStatuses(tx, [incoming.id]);
    await writeAuditEvents(tx, countRows.map(({ id, lot, delta }, index) => ({
        event_type: "INCOMING_COUNTED" as const,
        owner: { incoming_id: incoming.id },
        actor,
        lot_id: lot.id,
        source_type: "QC_COUNT",
        source_id: id,
        posting_group_id: delta.isZero() ? null : postingGroupId,
        ...(index === 0 && idempotency && { idempotency }),
        payload: { delta_qty: delta.toFixed(2) },
    })));
    return { coverageMoved: coverageMoves.length > 0 };
}

/** Reverses the last count of a lot and, with a replacement (BR12), records the new count. Returns true when the coverage moved. */
export async function correctCount({ tx, incoming, po, data, actor, occurredOn, idempotency }: CorrectionContext<CorrectCountInput>): Promise<boolean> {
    const count = await tx.qCCount.findFirst({
        where: { incoming_id: incoming.id, slug: data.source_event_slug },
        include: { corrections: { select: { id: true } }, receipt_correction: { select: { id: true, delta_qty: true } } },
    });
    if (!count) throw qcNotFound("Hitung sumber koreksi tidak ditemukan pada Incoming ini");
    const [lot] = await lockLots(tx, [count.lot_id]);
    if (!lot) throw qcNotFound("Lot tidak ditemukan");
    // AB7: the replacement belongs to the lot of the source count. The lot version is the one the client saw before the reversal.
    const replacement = data.count_items;
    if (replacement) {
        if (replacement[0]?.lot_slug !== lot.slug) {
            throw new ValidationError("Hitung pengganti harus untuk lot hitung sumber", [{ path: ["count_items", 0, "lot_slug"], message: "Hitung pengganti harus untuk lot hitung sumber" }]);
        }
        if (replacement[0].expected_lot_version !== lot.version) throw staleVersion();
    }
    // A RECEIVE correction ends the lot: its counts stay as history and no longer move HOLD or coverage.
    if (lot.receive_corrections.length > 0) throw stateInvalid("Penerimaan lot sudah dikoreksi");
    if (count.corrections.length > 0) throw stateInvalid("Hitung sudah dikoreksi");
    const active = await tx.qCCount.findMany({
        where: { lot_id: lot.id, corrections: { none: {} } },
        orderBy: [{ created_at: "desc" }, { id: "desc" }],
        select: { id: true },
    });
    if (active[0]?.id !== count.id) throw stateInvalid("Hanya hitung terakhir lot yang dapat dikoreksi");
    // Dependency guard before any ledger posting (R3-F6): decisions, issues, and loans block the reversal.
    if (hasDownstream(lot)) throw downstreamExists("Lot sudah memiliki keputusan atau pengeluaran; selesaikan dokumen terkait");
    if (count.delta_qty.gt(0) && lot.hold_qty.lt(count.delta_qty)) throw insufficientBalance("Saldo HOLD lot tidak mencukupi untuk koreksi hitung");

    // The HOLD balance reverses the count delta. The coverage reverses what the count posted: the same delta for a
    // LEGACY lot, the whole counted quantity of a COUNT lot's first count (BR4).
    const delta = count.delta_qty.negated();
    const coverageDelta = incoming.coverage_rule === "COUNT" ? (count.receipt_correction?.delta_qty.negated() ?? new Prisma.Decimal(0)) : delta;
    // Reversing a negative count raises coverage: it uses the count over-receipt guard (contract §7), and the
    // mandatory correction reason is the over-receipt reason.
    let overReceiptReason: string | null = null;
    if (coverageDelta.gt(0)) {
        const [line] = await loadSupplierCoverageForItems(tx, [lot.po_item_id]);
        const remaining = (line?.open_qty ?? new Prisma.Decimal(0)).minus(line?.active_incoming_qty ?? 0).minus(line?.uncounted_received_qty ?? 0);
        const check = classifyOverReceipt(remaining, coverageDelta, true);
        if (check === "NO_REMAINING") throw quantityMismatch("Koreksi hitung tidak dapat diposting: item PO sudah tidak memiliki sisa");
        if (check === "OVER_TOLERANCE") throw quantityMismatch("Koreksi hitung melebihi toleransi 10%");
        if (check === "OVER_WITH_REASON") overReceiptReason = data.reason.trim();
    }
    const postingGroupId = delta.isZero() ? null : crypto.randomUUID();
    const correctionId = crypto.randomUUID();
    await tx.qCIncomingCorrection.create({
        data: {
            id: correctionId,
            slug: `qcx-${crypto.randomUUID()}`,
            incoming_id: incoming.id,
            kind: "COUNT",
            count_id: count.id,
            reason: data.reason.trim(),
            posting_group_id: postingGroupId,
            occurred_on: occurredOn.date,
            created_by: actor.email,
            created_by_id: actor.id,
        },
    });
    if (!coverageDelta.isZero()) {
        await tx.purchaseReceiptQuantityCorrection.create({
            data: {
                slug: `prqc-${crypto.randomUUID()}`,
                po_id: incoming.po_id,
                po_item_id: lot.po_item_id,
                receipt_item_id: lot.receipt_item_id,
                incoming_correction_id: correctionId,
                reversal_of_id: count.receipt_correction!.id,
                delta_qty: coverageDelta,
                over_receipt_reason: overReceiptReason,
                occurred_on: occurredOn.date,
                created_by: actor.email,
            },
        });
    }
    if (!delta.isZero() && incoming.coverage_rule === "DIRECT") {
        // Part B: the reversed count moves GOOD on the lot destination (BR17); a shortage refuses (BR19).
        const target = (await directTargets(tx, [lot])).get(lot.id)!;
        await postDirectStock(tx, [directEntry(target, "GOOD", occurredOn.period, delta)], {
            posting_group_id: postingGroupId!, actor: actor.email, reason: "QC count correction reversal",
        });
    } else if (!delta.isZero()) {
        if ((await lockStockWarehouse(tx, incoming.qc_warehouse_id)) !== "QC_INCOMING") throw invalidQcWarehouse();
        await postStockEntries(tx, [{
            entity_type: "RM", entity_id: lot.rm_id, location_id: incoming.qc_warehouse_id, stock_condition: "HOLD",
            period_month: occurredOn.period, delta,
        }], { posting_group_id: postingGroupId!, actor: actor.email, reason: "QC count correction reversal" });
    }
    await tx.qCLot.update({
        where: { id: lot.id },
        data: {
            accepted_qty: { increment: delta },
            hold_qty: { increment: delta },
            // The lot returns to QUANTITY_CHECK when no active count remains.
            ...(active.length === 1 && { counted_at: null }),
            version: { increment: 1 },
        },
    });
    await refreshIncomingStatuses(tx, [incoming.id]);
    await writeAuditEvents(tx, [{
        event_type: "INCOMING_CORRECTED", owner: { incoming_id: incoming.id }, actor, lot_id: lot.id, idempotency,
        source_type: "QC_INCOMING_CORRECTION", source_id: correctionId, posting_group_id: postingGroupId,
        payload: { kind: "COUNT", source_event_slug: data.source_event_slug, delta_qty: delta.toFixed(2) },
    }]);
    if (!replacement) return !coverageDelta.isZero();

    // BR12: the replacement runs the shared count checks on the lot as the reversal left it, in this transaction.
    // Any refusal throws here and rolls the reversal back with it.
    const [reversed] = await lockLots(tx, [lot.id]);
    const posted = await postCounts({ tx, incoming, po, actor, occurredOn }, replacement, new Map([[reversed!.slug, reversed!]]));
    return !coverageDelta.isZero() || posted.coverageMoved;
}
