import { Prisma, type QCCountOutcome } from "@prisma/client";
import { RMStockNonnegativeQuantitySchema } from "@erp/shared/warehouse/stock/stock-condition.schema";
import {
    findCountBoxIssues,
    findCountOutcomeIssue,
    isAboveTolerance,
    needsSurplusReason,
    resolveCountBoxLines,
    summarizeCountBoxes,
    type CountBoxLine,
    type CountSummary,
} from "@erp/shared/qc/incoming/count-calculation";
import { rechecksLeft } from "@erp/shared/qc/incoming/final-decision-calculation";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { ValidationError } from "../../../../../lib/errors.js";
import { notifyAccounts } from "../../../../../lib/notification.js";
import { loadSupplierCoverageForItems } from "../../../../../lib/purchase-coverage/coverage.js";
import {
    assertPermission,
    assertCountCorrectable,
    downstreamExists,
    hasDownstream,
    insufficientBalance,
    lockItemLots,
    nextBaNumber,
    purchaseCategoryOf,
    qcNotFound,
    recheckLimit,
    refreshIncomingStatuses,
    staleVersion,
    stateInvalid,
    toQty,
    writeAuditEvents,
    type serverBusinessDate,
    type LockedItemLot,
    type QCActor,
    type QCClient,
    type QCIdempotency,
} from "../../internal/qc.shared.js";
import { readLotUnits } from "../../internal/lot-unit.shared.js";
import type { RequestQCIncomingCountDTO } from "../incoming.schema.js";
import type { LockedPo } from "./incoming-arrival.shared.js";
import { lotSurplusRemainder } from "./incoming-count-view.shared.js";
import { assertItemUnitQuantities } from "./incoming-decision-rules.shared.js";
import type { CorrectionContext, CorrectionInput, LockedIncoming } from "./incoming-lock.shared.js";
import { postUndecidedStock } from "./incoming-undecided-stock.shared.js";

// QC Incoming, count part: the postings of a count and of its correction. They run in the transaction of the caller.

export type CountItemInput = RequestQCIncomingCountDTO["count_items"][number];
/** The contract takes exactly one lot per request (DEC22), so the type has exactly one item. */
export type CountIncomingInput = Omit<RequestQCIncomingCountDTO, "count_items"> & { count_items: [CountItemInput] };

type CorrectCountInput = CorrectionInput & {
    /** One replacement count for the lot of the source count (BR12). */
    count_items?: CountIncomingInput["count_items"] | undefined;
};

/**
 * The read key of each PO category (the same keys as `CATEGORY_PERMISSIONS` of `qc.shared.ts`). A QC module never imports the Purchase
 * feature (S1, ADR 0030), so the count notification names the keys here. Fold this into `qc.shared.ts` in a task that may edit it.
 */
const PO_CATEGORY_READ_KEY = {
    FRAGRANCE: PERMISSIONS.purchase.fragranceRead, IMPORT: PERMISSIONS.purchase.importRead, LOCAL: PERMISSIONS.purchase.localRead,
} as const;

const SURPLUS_REASON_REQUIRED ="Alasan jumlah melebihi sisa PO wajib diisi";
const RELEASE_REASON_REQUIRED = "Alasan release wajib diisi";
const COUNTED_QTY_TOO_LARGE = "Hasil hitung melebihi 1.000.000.000";

/** BR25: the user accepts a quantity above 110% of Jumlah diterima first. `details` holds both quantities for the question. */
const confirmationRequired = (receivedQty: number, countedQty: number) => new ValidationError(
    "Hasil hitung lebih dari 110% jumlah diterima. Konfirmasi dulu, lalu simpan lagi.",
    { received_qty: receivedQty, counted_qty: countedQty },
    422,
    "QC_COUNT_CONFIRMATION_REQUIRED",
);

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
 * The stored lines and the quantity of one count, from the boxes that QC entered (lot-inspection BR1-BR21). Every field
 * rule that needs the lot or its PO item answers in one 422: the box rules, and the reason of a surplus above the PO
 * remainder (BR24). The coverage is read after the locks, without the own Selisih of the lot (plan N5). Only a Release moves
 * the surplus, so only a Release asks for its reason.
 */
async function resolveCount(tx: QCClient, item: CountItemInput, lot: LockedItemLot): Promise<{ lines: CountBoxLine[]; summary: CountSummary }> {
    const receivedQty = toQty(lot.received_qty);
    const unit = (await readLotUnits(tx, [lot.id])).get(lot.id) ?? null;
    const lines = resolveCountBoxLines(item, receivedQty);
    const summary = summarizeCountBoxes(lines, receivedQty);
    const issues = findCountBoxIssues(item, { unit, received_qty: receivedQty });
    // The same upper bound as every other RM quantity of a request, so a decision can take the whole lot.
    if (!RMStockNonnegativeQuantitySchema.safeParse(summary.counted_qty).success) issues.push({ path: ["box_lines"], message: COUNTED_QTY_TOO_LARGE });
    const outcomeIssue = findCountOutcomeIssue(item.outcome, summary.difference_qty);
    if (outcomeIssue) issues.push(outcomeIssue);
    if (outcomeOf(item) === "RELEASED" && summary.difference_qty > 0 && !item.over_receipt_reason?.trim()) {
        const [coverage] = await loadSupplierCoverageForItems(tx, [lot.po_item_id]);
        if (needsSurplusReason(summary.difference_qty, lotSurplusRemainder(coverage, lot))) {
            issues.push({ path: ["over_receipt_reason"], message: SURPLUS_REASON_REQUIRED });
        }
    }
    const [first] = issues;
    if (first) throw new ValidationError(first.message, issues.map((issue) => ({ ...issue, path: ["count_items", 0, ...issue.path] })));
    return { lines, summary };
}

/** A count without a difference has no choice to make, so it is a Release (final-decision BR4). */
const outcomeOf = (item: CountItemInput): QCCountOutcome => item.outcome ?? "RELEASED";

/**
 * final-decision BR5, BR35: at most 3 Cek ulang per lot, and a Release with the quantity of an open HOLD needs its reason. Returns that
 * reason and the release key (BR36). The caller holds the lock of the lot, so a parallel check that committed first counts (I5).
 */
async function checkOutcome(tx: QCClient, item: CountItemInput, lot: LockedItemLot, countedQty: number, actor: QCActor): Promise<string | null> {
    const outcome = outcomeOf(item);
    const checks = await tx.qCCount.findMany({
        where: { lot_id: lot.id, corrections: { none: {} } },
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        select: { outcome: true, actual_qty: true },
    });
    if (outcome === "RECHECK" && rechecksLeft(checks.map((check) => ({ result: check.outcome, reversed: false }))) === 0) throw recheckLimit(lot.lot_code);
    const newest = checks.at(-1);
    if (outcome !== "RELEASED" || newest?.outcome !== "HOLD" || toQty(newest.actual_qty) !== countedQty) return null;
    assertPermission(actor, PERMISSIONS.qc.incomingRelease);
    const reason = item.release_reason?.trim();
    if (!reason) throw new ValidationError(RELEASE_REASON_REQUIRED, [{ path: ["count_items", 0, "release_reason"], message: RELEASE_REASON_REQUIRED }]);
    return reason;
}

/** The count with its baris isi and baris temuan. The lines stay as they are after this write (BR13). */
async function createCount(
    { tx, incoming, actor, occurredOn }: CountPostingContext,
    item: CountItemInput,
    lot: LockedItemLot,
    { lines, summary }: { lines: readonly CountBoxLine[]; summary: CountSummary },
    posting: { outcome: QCCountOutcome; delta: Prisma.Decimal; groupId: string | null; baNumber?: string; reason?: string | null },
): Promise<string> {
    const { id } = await tx.qCCount.create({
        data: {
            slug: `qcc-${crypto.randomUUID()}`,
            incoming_id: incoming.id,
            lot_id: lot.id,
            // Only a count from before this release can say "Sesuai Surat Jalan" (BR11, BR12).
            matches_delivery_note: false,
            expected_qty: lot.received_qty,
            previous_qty: lot.accepted_qty,
            actual_qty: summary.counted_qty,
            delta_qty: posting.delta,
            outcome: posting.outcome,
            ba_number: posting.baNumber ?? null,
            // Only the Release of a held lot has one (final-decision BR35).
            reason: posting.reason ?? null,
            opened_box_count: item.opened_box_count,
            minimum_opened_box_count: summary.minimum_opened_box_count,
            posting_group_id: posting.groupId,
            occurred_on: occurredOn.date,
            created_by: actor.email,
            created_by_id: actor.id,
        },
        select: { id: true },
    });
    const lineRows = lines.map(({ findings, ...line }) => ({ row: { id: crypto.randomUUID(), count_id: id, ...line }, findings }));
    await tx.qCCountBoxLine.createMany({ data: lineRows.map(({ row }) => row) });
    const findingRows = lineRows.flatMap(({ row, findings }) => findings.map((finding) => ({ line_id: row.id, ...finding })));
    if (findingRows.length > 0) await tx.qCCountBoxFinding.createMany({ data: findingRows });
    return id;
}

type PostedCount = { countId: string; differenceQty: number; coverageMoved: boolean };

/**
 * BR34: tells Purchasing about the Selisih of a saved count, one unread row per recipient, in the transaction of the count.
 * The recipients are those of the payment bell. The actor never receives, and in act-as neither does the person behind it.
 * A correction passes the Selisih of the count it replaces: the same result tells Purchasing nothing new.
 */
export async function notifyCountDifference(
    { tx, po, actor }: CountPostingContext,
    { countId, differenceQty }: PostedCount,
    replacedDifferenceQty = 0,
): Promise<void> {
    if (differenceQty === 0 || differenceQty === replacedDifferenceQty) return;
    const category = purchaseCategoryOf(po);
    await notifyAccounts(tx, {
        type: "QC_COUNT_DIFFERENCE",
        po_id: po.id,
        source: { count_id: countId },
        category,
        required_keys: [PERMISSIONS.purchase.trackingWrite, PERMISSIONS.purchase.trackingRead, PO_CATEGORY_READ_KEY[category]],
        excluded_account_ids: actor.act === undefined ? [actor.id] : [actor.id, actor.act.id],
    });
}

/**
 * The count checks and postings shared by a count request and the replacement of a Koreksi Hitung: box rules, surplus
 * reason (BR24), confirmation above 110% (BR25), count and line rows, coverage row, stock posting, lot update, and audit.
 * A surplus is always posted: no PO remainder and no tolerance refuses it (BR22). Cek ulang and Hold store the count and move
 * nothing, so they tell Purchasing nothing (final-decision BR5, BR7). The caller holds the PO, Incoming, and
 * lot locks, passes the freshly locked lot, and moves the PO version.
 */
export async function postCount(context: CountPostingContext, item: CountItemInput, lot: LockedItemLot): Promise<PostedCount> {
    const { tx, incoming, po, actor, occurredOn, idempotency } = context;
    // A count needs the whole custody in HOLD; decisions, issues, and loans block it.
    if (hasDownstream(lot)) throw downstreamExists(`Lot ${lot.lot_code} sudah memiliki keputusan atau pengeluaran`);
    const result = await resolveCount(tx, item, lot);
    const { summary } = result;
    const outcome = outcomeOf(item);
    const reason = await checkOutcome(tx, item, lot, summary.counted_qty, actor);
    // BR9, BR15: the counted quantity in the item unit is whole for an FG item (the adapter converts again at the posting).
    await assertItemUnitQuantities(tx, lot, [{ quantity: summary.counted_qty, path: ["qty"] }]);
    if (outcome !== "RELEASED") return postCheck(context, item, lot, result, outcome);
    const actual = new Prisma.Decimal(summary.counted_qty);
    const delta = actual.minus(lot.accepted_qty);
    if (delta.isNegative() && delta.abs().gt(lot.hold_qty)) throw insufficientBalance("Saldo HOLD lot tidak mencukupi untuk koreksi hitung");
    // BR25, plan N6: the last check before the first write. A refused request stores no idempotency record.
    const receivedQty = toQty(lot.received_qty);
    if (isAboveTolerance(summary.counted_qty, receivedQty) && !item.confirm_over_tolerance) throw confirmationRequired(receivedQty, summary.counted_qty);

    // Supplier coverage moves by the delta of a lot whose receipt already posted the received quantity.
    // A COUNT lot earns its first coverage at its first active count: the whole counted quantity (receipt flow BR4).
    const coverageDelta = incoming.coverage_rule === "COUNT" && lot.counted_at === null ? actual : delta;
    const postingGroupId = delta.isZero() ? null : crypto.randomUUID();
    const countId = await createCount(context, item, lot, result, { outcome, delta, groupId: postingGroupId, reason });
    if (!coverageDelta.isZero()) {
        await tx.purchaseReceiptQuantityCorrection.create({
            data: {
                slug: `prqc-${crypto.randomUUID()}`,
                po_id: po.id,
                po_item_id: lot.po_item_id,
                receipt_item_id: lot.receipt_item_id,
                count_id: countId,
                delta_qty: coverageDelta,
                over_receipt_reason: summary.difference_qty > 0 ? item.over_receipt_reason?.trim() || null : null,
                occurred_on: occurredOn.date,
                created_by: actor.email,
            },
        });
    }
    if (postingGroupId) await postUndecidedStock(tx, lot, delta, { posting_group_id: postingGroupId, actor: actor.email, reason: "QC count correction" });
    await tx.qCLot.update({
        where: { id: lot.id },
        data: { accepted_qty: { increment: delta }, hold_qty: { increment: delta }, counted_at: new Date(), version: { increment: 1 } },
    });
    await refreshIncomingStatuses(tx, [incoming.id]);
    await writeAuditEvents(tx, [{
        event_type: "INCOMING_COUNTED",
        owner: { incoming_id: incoming.id },
        actor,
        lot_id: lot.id,
        source_type: "QC_COUNT",
        source_id: countId,
        posting_group_id: postingGroupId,
        ...(idempotency && { idempotency }),
        payload: { outcome, delta_qty: delta.toFixed(2) },
    }]);
    return { countId, differenceQty: summary.difference_qty, coverageMoved: !coverageDelta.isZero() };
}

/** Stores a Cek ulang or a Hold of the quantity check. The lot keeps its quantity and waits for the next count. */
async function postCheck(
    context: CountPostingContext, item: CountItemInput, lot: LockedItemLot, result: Awaited<ReturnType<typeof resolveCount>>, outcome: "RECHECK" | "HOLD",
): Promise<PostedCount> {
    const { tx, incoming, actor, idempotency, occurredOn } = context;
    // final-decision BR48, AC74: the number carries the date that the count stores.
    const baNumber = outcome === "HOLD" ? await nextBaNumber(tx, "BAK", occurredOn.value) : undefined;
    const countId = await createCount(context, item, lot, result, { outcome, delta: new Prisma.Decimal(0), groupId: null, ...(baNumber && { baNumber }) });
    await tx.qCLot.update({ where: { id: lot.id }, data: { version: { increment: 1 } } });
    await refreshIncomingStatuses(tx, [incoming.id]);
    await writeAuditEvents(tx, [{
        event_type: "INCOMING_COUNTED", owner: { incoming_id: incoming.id }, actor, lot_id: lot.id, source_type: "QC_COUNT", source_id: countId,
        ...(idempotency && { idempotency }),
        payload: { outcome, counted_qty: new Prisma.Decimal(result.summary.counted_qty).toFixed(2), ...(baNumber && { ba_number: baNumber }) },
    }]);
    return { countId, differenceQty: 0, coverageMoved: false };
}

/** Reverses the last count of a lot and, with a replacement (BR12), records the new count. Returns true when the coverage moved. */
export async function correctCount({ tx, incoming, po, data, actor, occurredOn, idempotency }: CorrectionContext<CorrectCountInput>): Promise<boolean> {
    const count = await tx.qCCount.findFirst({
        where: { incoming_id: incoming.id, slug: data.source_event_slug },
        include: { corrections: { select: { id: true } }, receipt_correction: { select: { id: true, delta_qty: true } } },
    });
    if (!count) throw qcNotFound("Hitung sumber koreksi tidak ditemukan pada Incoming ini");
    const [lot] = await lockItemLots(tx, [count.lot_id]);
    if (!lot) throw qcNotFound("Lot tidak ditemukan");
    // AB7: the replacement belongs to the lot of the source count. The lot version is the one the client saw before the reversal.
    const replacement = data.count_items;
    if (replacement) {
        if (replacement[0].lot_slug !== lot.slug) {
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
        select: { id: true, outcome: true },
    });
    if (active[0]?.id !== count.id) throw stateInvalid("Hanya hitung terakhir lot yang dapat dikoreksi");
    // Dependency guard before any ledger posting (R3-F6): decisions with stock, issues, loans, and a Penyerahan block the reversal.
    await assertCountCorrectable(tx, lot);
    if (count.delta_qty.gt(0) && lot.hold_qty.lt(count.delta_qty)) throw insufficientBalance("Saldo HOLD lot tidak mencukupi untuk koreksi hitung");

    // The HOLD balance reverses the count delta. The coverage reverses what the count posted: the same delta for a
    // LEGACY lot, the whole counted quantity of a COUNT lot's first count (BR4).
    // Reversing a lower count raises the coverage. It always posts, also without a PO remainder (lot-inspection BR22).
    const delta = count.delta_qty.negated();
    const coverageDelta = incoming.coverage_rule === "COUNT" ? (count.receipt_correction?.delta_qty.negated() ?? new Prisma.Decimal(0)) : delta;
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
                occurred_on: occurredOn.date,
                created_by: actor.email,
            },
        });
    }
    if (postingGroupId) await postUndecidedStock(tx, lot, delta, { posting_group_id: postingGroupId, actor: actor.email, reason: "QC count correction reversal" });
    await tx.qCLot.update({
        where: { id: lot.id },
        data: {
            accepted_qty: { increment: delta },
            hold_qty: { increment: delta },
            // The lot returns to QUANTITY_CHECK when no active Release remains. A corrected Cek ulang or Hold was never one.
            ...(active.filter((row) => row.id !== count.id && row.outcome === "RELEASED").length === 0 && { counted_at: null }),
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
    const [reversed] = await lockItemLots(tx, [lot.id]);
    const context: CountPostingContext = { tx, incoming, po, actor, occurredOn };
    const posted = await postCount(context, replacement[0], reversed!);
    await notifyCountDifference(context, posted, toQty(count.delta_qty));
    return !coverageDelta.isZero() || posted.coverageMoved;
}
