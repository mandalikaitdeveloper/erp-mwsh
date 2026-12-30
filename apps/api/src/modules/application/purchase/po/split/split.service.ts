import { randomUUID } from "node:crypto";
import { Prisma, type RMWorkOrderPriority } from "@prisma/client";
import type { z } from "zod";
import type { PoActionBlockerDTO } from "@erp/shared/purchase/po/po-action.schema";
import { prisma } from "../../../../../config/prisma.js";
import { itemUnitQuantity } from "../../../../../lib/item-unit-quantity.js";
import { NotFoundError, ValidationError } from "../../../../../lib/errors.js";
import type { RequestUser } from "../../../../../types/index.js";
import { assertPurchaseOrderDateAllowed, derivePurchaseOrderSource, makeSlug, workOrderMonthKey } from "../../internal/purchase-order.shared.js";
import { linePriority, prioritySummary } from "../../internal/purchase-order-priority.shared.js";
import { assertCategoryPermissionBeforeLocks, assertDraftPaymentTermsMutable, assertNoActivePoLineForItem } from "../po.service.js";
import { poActionBlocked, poActionBlocker } from "../draft-action/draft-action.blockers.shared.js";
import { draftSplitNote, signOffIdsByPo, writeDraftSplitHistory, writeUnitEvents } from "../draft-action/draft-action.history.shared.js";
import { assertWorkOrderSumsUnchanged, lockDraftActionResources } from "../draft-action/draft-action.locks.shared.js";
import { divideLine, moveLine, planDivide, recomputeDraft, type LineRatio, type PlanLine } from "../draft-action/draft-action.lines.shared.js";
import { poActionRequestKey, runPoAction } from "../draft-action/draft-action.request.shared.js";
import { ResponseSplitSchema, type RequestSplitPreviewSchema, type RequestSplitSchema, type ResponseSplitDTO, type ResponseSplitPreviewDTO } from "./split.schema.js";

// The split of a draft PO by Priority or by lines and quantity (draft-flexibility README BR10–BR19, flow.md → Split).
// The write runs in the action transaction of the shared core (`draft-action/`): the key row first, the lock steps 1–7, the checks,
// the writes, the history rows and unit events, the WO sum guard, and the stored response (BR17, BR18). The preview reads the same
// plan without locks and writes nothing (D8).

export type SplitBody = z.output<typeof RequestSplitSchema>;
export type SplitPreviewBody = z.output<typeof RequestSplitPreviewSchema>;
type SplitResult = Omit<ResponseSplitDTO, "replayed">;

const ZERO = new Prisma.Decimal(0);
/** Index of the origin draft in a plan. A new draft is the index of its part in the request. */
const ORIGIN = -1;

type LoadedLine = PlanLine & {
    po_id: string;
    item_id: string | null;
    itemName: string;
    itemType: "FG" | "RM" | null;
    itemUnitName: string | null;
    lineUnitName: string | null;
    ratio: { n: string; d: string } | null;
};

/** One piece of a line: a quantity (line unit) that lands in one draft, with the allocation pieces and manual quantity it carries. */
type Segment = {
    line: LoadedLine;
    qty: Prisma.Decimal;
    draft: number;
    pieces: ReadonlyArray<{ allocated_qty: Prisma.Decimal; work_order_priority: RMWorkOrderPriority | null; recommendation_sign_off_id: string | null }>;
    manual_qty: Prisma.Decimal;
};

type Refusal = { blocker: PoActionBlockerDTO; message: string };
type SplitPlan = { segments: Segment[]; draftCount: number; refusals: Refusal[] };

/* --------------------------------- reading --------------------------------- */

const loadLines = async (db: Prisma.TransactionClient, poId: string): Promise<LoadedLine[]> => {
    const rows = await db.purchaseOrderItem.findMany({
        where: { po_id: poId },
        orderBy: { id: "asc" },
        include: { allocations: true, item: { select: { type: true, unit: { select: { name: true } } } }, unit: { select: { name: true } } },
    });
    return rows.map((row) => ({
        id: row.id, slug: row.slug, po_id: row.po_id, item_id: row.item_id, ordered_qty: row.ordered_qty, cancelled_qty: row.cancelled_qty, manual_qty: row.manual_qty,
        manual_reason: row.manual_reason, manual_priority: row.manual_priority, unit_price: row.unit_price, notes: row.notes, allocations: row.allocations,
        itemName: row.rm_name_snapshot, itemType: row.item?.type ?? null, itemUnitName: row.item?.unit.name ?? null, lineUnitName: row.unit?.name ?? null,
        ratio: row.item_unit_ratio_n === null || row.item_unit_ratio_d === null ? null : { n: row.item_unit_ratio_n.toFixed(), d: row.item_unit_ratio_d.toFixed() },
    }));
};

const ratioOf = (line: LoadedLine): LineRatio | null => (line.ratio === null ? null : { n: Number(line.ratio.n), d: Number(line.ratio.d) });
/** An old manual line without allocation holds its whole quantity as manual (PU1 BR6). */
const manualOf = (line: LoadedLine): Prisma.Decimal => (line.allocations.length === 0 ? line.ordered_qty : line.manual_qty);

/** Indonesian grouping, 2 decimals only when they are not 0 (the text of api.md → Blockers). */
const formatQuantity = (value: Prisma.Decimal): string => {
    const [whole = "0", fraction = "00"] = value.toFixed(2).split(".");
    const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return fraction === "00" ? grouped : `${grouped},${fraction}`;
};

/** BR11: a quantity in the item unit is whole for an FG item and has at most 2 decimals for an RM item. Nothing is rounded. */
const assertUnitPrecision = (line: LoadedLine, quantity: Prisma.Decimal, cell: Array<string | number>): void => {
    if (line.itemType === null || line.itemUnitName === null || line.ratio === null) return;
    try {
        itemUnitQuantity({ type: line.itemType, unit: { name: line.itemUnitName } }, quantity.toFixed(), line.ratio, line.lineUnitName ?? line.itemUnitName, cell);
    } catch (error) {
        // AC18: a precision refusal answers 400 on its own cell, the same shape as the request validator. Nothing is written.
        if (error instanceof ValidationError) throw new ValidationError(error.message, [{ path: cell, message: error.message }], 400);
        throw error;
    }
};

/* --------------------------------- planning --------------------------------- */

const wholeSegment = (line: LoadedLine, draft: number): Segment => ({
    line, qty: line.ordered_qty, draft, pieces: line.allocations, manual_qty: manualOf(line),
});

/** BR13: the origin keeps the PRIORITY lines; one new draft takes the NON_PRIORITY lines, whole. */
const planByPriority = (lines: readonly LoadedLine[]): SplitPlan => {
    const priorities = lines.map((line) => linePriority({ manual_priority: line.manual_priority, allocations: line.allocations }));
    if (prioritySummary(priorities) !== "MIXED") {
        const blocker = poActionBlocker("NOT_MIXED_PRIORITY");
        return { segments: lines.map((line) => wholeSegment(line, ORIGIN)), draftCount: 0, refusals: [{ blocker, message: "Draft bukan Mixed Priority. Gunakan Pisah Draft" }] };
    }
    return { segments: lines.map((line, index) => wholeSegment(line, priorities[index] === "NON_PRIORITY" ? 0 : ORIGIN)), draftCount: 1, refusals: [] };
};

type NamedLine = {
    keep: Prisma.Decimal | null; keepIndex: number;
    parts: Array<{ part: number; lineIndex: number; qty: Prisma.Decimal }>;
};

/** Groups the request by line. A slug that the draft does not hold, or a divided line without `keep`, answers 400. */
const namedLinesOf = (lines: readonly LoadedLine[], body: SplitPreviewBody): Map<string, NamedLine> => {
    const known = new Set(lines.map((line) => line.slug));
    const named = new Map<string, NamedLine>();
    const entryOf = (slug: string): NamedLine => {
        if (!known.has(slug)) throw new ValidationError("Baris tidak ada di draft ini", [{ path: ["parts"], message: `Baris ${slug} tidak ada di draft ini` }], 400);
        const entry = named.get(slug) ?? { keep: null, keepIndex: 0, parts: [] };
        named.set(slug, entry);
        return entry;
    };
    (body.parts ?? []).forEach((part, partIndex) => {
        part.lines.forEach((line, lineIndex) => entryOf(line.line_slug).parts.push({ part: partIndex, lineIndex, qty: new Prisma.Decimal(line.quantity) }));
    });
    (body.keep ?? []).forEach((keep, keepIndex) => {
        const entry = entryOf(keep.line_slug);
        entry.keep = new Prisma.Decimal(keep.quantity);
        entry.keepIndex = keepIndex;
    });
    for (const [slug, entry] of named) {
        if (entry.keep === null) throw new ValidationError("Setiap baris yang dibagi harus memiliki sisa", [{ path: ["keep"], message: `Sisa baris ${slug} wajib diisi (boleh 0)` }], 400);
    }
    return named;
};

/** BR11, BR12: the parts of a divided line, with the origin quantity, add up to the line quantity. */
const planDividedLine = (line: LoadedLine, entry: NamedLine & { keep: Prisma.Decimal }): { segments: Segment[]; refusal?: Refusal } => {
    assertUnitPrecision(line, entry.keep, ["keep", entry.keepIndex, "quantity"]);
    for (const part of entry.parts) assertUnitPrecision(line, part.qty, ["parts", part.part, "lines", part.lineIndex, "quantity"]);
    const total = entry.parts.reduce((sum, part) => sum.plus(part.qty), entry.keep);
    const unit = line.lineUnitName ?? line.itemUnitName ?? "";
    if (total.lessThan(line.ordered_qty)) {
        const remaining = line.ordered_qty.minus(total);
        return {
            segments: [wholeSegment(line, ORIGIN)],
            refusal: {
                blocker: poActionBlocker("UNALLOCATED_QUANTITY", { itemSlugs: [line.slug], details: { item_name: line.itemName, quantity: remaining.toNumber(), unit } }),
                message: `Unallocated Quantity: sisa ${formatQuantity(remaining)} ${unit} (${line.itemName})`,
            },
        };
    }
    if (total.greaterThan(line.ordered_qty)) {
        return {
            segments: [wholeSegment(line, ORIGIN)],
            refusal: {
                blocker: poActionBlocker("QUANTITY_MISMATCH", {
                    itemSlugs: [line.slug], details: { item_name: line.itemName, quantity: total.toNumber(), original_quantity: line.ordered_qty.toNumber(), unit },
                }),
                message: `Quantity Mismatch: ${formatQuantity(total)} dari ${formatQuantity(line.ordered_qty)} ${unit} (${line.itemName})`,
            },
        };
    }
    const places = [...(entry.keep.greaterThan(0) ? [{ draft: ORIGIN, qty: entry.keep }] : []), ...entry.parts.map((part) => ({ draft: part.part, qty: part.qty }))];
    if (places.length === 1) return { segments: [{ ...wholeSegment(line, places[0]!.draft) }] };
    // BR14: the allocated quantity goes to the places first, in order; the manual quantity goes to the last ones.
    const divided = planDivide(line, ratioOf(line), places.map((place) => place.qty));
    return {
        segments: places.map((place, index) => ({
            line, qty: place.qty, draft: place.draft, pieces: divided[index]!.allocations, manual_qty: divided[index]!.manual_qty,
        })),
    };
};

/** BR10, BR11: a request by lines and quantity. A line that no part names stays whole in the origin. */
const planByLines = (lines: readonly LoadedLine[], body: SplitPreviewBody): SplitPlan => {
    const parts = body.parts ?? [];
    if (parts.length === 0) throw new ValidationError("Pilih minimal 1 bagian", [{ path: ["parts"], message: "Pilih minimal 1 bagian" }], 400);
    const named = namedLinesOf(lines, body);
    const segments: Segment[] = [];
    const refusals: Refusal[] = [];
    for (const line of lines) {
        const entry = named.get(line.slug);
        if (!entry) {
            segments.push(wholeSegment(line, ORIGIN));
            continue;
        }
        const planned = planDividedLine(line, entry as NamedLine & { keep: Prisma.Decimal });
        segments.push(...planned.segments);
        if (planned.refusal) refusals.push(planned.refusal);
    }
    return { segments, draftCount: parts.length, refusals };
};

const itemUnitQtyOf = (line: LoadedLine, qty: Prisma.Decimal): Prisma.Decimal =>
    line.ratio === null ? qty : qty.mul(line.ratio.n).div(line.ratio.d);

/** The source of a resulting draft, with the rounding of `recomputeDraft`: the plan and the write agree. */
const sourceOf = (segments: readonly Segment[]) => derivePurchaseOrderSource(segments.map((segment) => ({
    ordered: itemUnitQtyOf(segment.line, segment.qty).toDecimalPlaces(2), allocated: segment.pieces.reduce((sum, piece) => sum.plus(piece.allocated_qty), ZERO),
})));

/**
 * BR19 (S4-1 BR11) between the result drafts: an item without a Recommendation allocation lands in two drafts that are not
 * `MANUAL`. The plan refuses it before any write. The rule query would name the new draft, and the rollback removes that draft.
 */
const dividedItemRefusal = (segments: readonly Segment[]): Refusal | null => {
    const held = new Map<string, { name: string; drafts: Set<number>; slugs: Set<string> }>();
    for (const draft of new Set(segments.map((segment) => segment.draft))) {
        const group = segments.filter((segment) => segment.draft === draft);
        if (sourceOf(group) === "MANUAL") continue;
        for (const { line, pieces } of group) {
            if (line.item_id === null || pieces.some((piece) => piece.recommendation_sign_off_id !== null)) continue;
            const entry = held.get(line.item_id) ?? { name: line.itemName, drafts: new Set<number>(), slugs: new Set<string>() };
            entry.drafts.add(draft);
            entry.slugs.add(line.slug);
            held.set(line.item_id, entry);
        }
    }
    const divided = [...held.values()].filter((entry) => entry.drafts.size > 1).sort((a, b) => a.name.localeCompare(b.name, "id"));
    if (divided.length === 0) return null;
    const names = divided.map((entry) => entry.name).join(", ");
    const message = `${names} tidak bisa dibagi ke beberapa draft: satu item hanya boleh ada di satu PO aktif per bulan. Pindahkan seluruh jumlahnya ke satu draft.`;
    return { blocker: poActionBlocker("ONE_ACTIVE_PO_PER_MONTH", { itemSlugs: divided.flatMap((entry) => [...entry.slugs]), details: { message } }), message };
};

const planSplit = (lines: readonly LoadedLine[], body: SplitPreviewBody): SplitPlan => {
    const plan = body.kind === "PRIORITY" ? planByPriority(lines) : planByLines(lines, body);
    const divided = dividedItemRefusal(plan.segments);
    return divided === null ? plan : { ...plan, refusals: [...plan.refusals, divided] };
};

/* --------------------------------- the write --------------------------------- */

type NewDraft = { id: string; slug: string };

/** BR10, D11: a new draft copies the origin header, with its charges and the percents and due dates of its terms. Amounts follow in `recomputeDraft`. */
const createDrafts = async (tx: Prisma.TransactionClient, origin: { id: string; source: "MANUAL" | "FORECAST_WORK_ORDER" | "MIXED" }, drafts: readonly NewDraft[], actorEmail: string): Promise<void> => {
    if (drafts.length === 0) return;
    const header = await tx.purchaseOrder.findUniqueOrThrow({
        where: { id: origin.id },
        select: {
            supplier_id: true, destination_warehouse_id: true, currency: true, exchange_rate: true, exchange_rate_date: true, po_date: true, expected_delivery_date: true,
            notes: true, no_additional_charges: true, vat_exempt: true,
            charges: { orderBy: { sort_order: "asc" } }, payment_terms: { orderBy: { sort_order: "asc" } },
        },
    });
    await tx.purchaseOrder.createMany({
        data: drafts.map((draft) => ({
            id: draft.id, slug: draft.slug, supplier_id: header.supplier_id, destination_warehouse_id: header.destination_warehouse_id, source: origin.source, status: "DRAFT" as const,
            currency: header.currency, exchange_rate: header.exchange_rate, exchange_rate_date: header.exchange_rate_date, version: 1, po_date: header.po_date,
            expected_delivery_date: header.expected_delivery_date, notes: header.notes, no_additional_charges: header.no_additional_charges, vat_exempt: header.vat_exempt,
            total_amount: ZERO, total_amount_idr: ZERO, supplier_payable_amount: ZERO, supplier_payable_amount_idr: ZERO, created_by: actorEmail, updated_by: actorEmail,
        })),
    });
    if (header.charges.length > 0) {
        await tx.purchaseOrderCharge.createMany({
            data: drafts.flatMap((draft) => header.charges.map((charge) => ({
                slug: makeSlug("poc"), po_id: draft.id, label: charge.label, charge_type: charge.charge_type, percent_value: charge.percent_value, amount: charge.amount,
                amount_idr: charge.amount_idr, sort_order: charge.sort_order, category_id: charge.category_id, treatment: charge.treatment, billed_by: charge.billed_by,
            }))),
        });
    }
    if (header.payment_terms.length > 0) {
        await tx.purchaseOrderPaymentTerm.createMany({
            data: drafts.flatMap((draft) => header.payment_terms.map((term) => ({
                slug: makeSlug("pot"), po_id: draft.id, percent_of_total: term.percent_of_total, due_date: term.due_date, amount: ZERO, amount_idr: ZERO, sort_order: term.sort_order,
            }))),
        });
    }
};

type HistoryLine = { slug: string; ordered_qty: Prisma.Decimal; unit_price: Prisma.Decimal; origin_slug: string };
type OriginChange = { slug: string; ordered_qty_before: Prisma.Decimal; ordered_qty_after: Prisma.Decimal };

/** Moves or divides each named line. Returns the lines of each new draft and the change of each origin line, for the history rows. */
const applySegments = async (
    tx: Prisma.TransactionClient,
    input: { originId: string; drafts: readonly NewDraft[]; segments: readonly Segment[]; actorEmail: string },
): Promise<{ createdLines: HistoryLine[][]; originChanges: OriginChange[] }> => {
    const createdLines: HistoryLine[][] = input.drafts.map(() => []);
    const originChanges: OriginChange[] = [];
    const byLine = new Map<string, Segment[]>();
    for (const segment of input.segments) byLine.set(segment.line.id, [...(byLine.get(segment.line.id) ?? []), segment]);
    for (const segments of byLine.values()) {
        const first = segments[0]!;
        const line = first.line;
        if (segments.length === 1 && first.draft === ORIGIN) continue;
        const slugs = segments.map((segment, index) => (index === 0 ? line.slug : makeSlug("poi")));
        if (segments.length === 1) {
            // The whole line moves with its slug and its allocations.
            await moveLine(tx, { lineId: line.id, toPoId: input.drafts[first.draft]!.id });
        } else {
            // Part 0 of the division stays on the origin line; a line with no quantity left in the origin moves after the division.
            await divideLine(tx, {
                lineId: line.id, actorEmail: input.actorEmail,
                parts: segments.map((segment, index) => ({ qty: segment.qty, slug: slugs[index]!, poId: index === 0 ? input.originId : input.drafts[segment.draft]!.id })),
            });
            if (first.draft !== ORIGIN) await moveLine(tx, { lineId: line.id, toPoId: input.drafts[first.draft]!.id });
        }
        segments.forEach((segment, index) => {
            if (segment.draft !== ORIGIN) createdLines[segment.draft]!.push({ slug: slugs[index]!, ordered_qty: segment.qty, unit_price: line.unit_price, origin_slug: line.slug });
        });
        originChanges.push({ slug: line.slug, ordered_qty_before: line.ordered_qty, ordered_qty_after: first.draft === ORIGIN ? first.qty : ZERO });
    }
    return { createdLines, originChanges };
};

/**
 * BR19: every resulting draft passes the PO date rule and the S4-1 BR11 rule (one active PO per item per month; the lines with a
 * Recommendation allocation are outside it, BR26). A refusal names the rule and the draft, and the transaction rolls back.
 * The plan already refused a conflict between the result drafts (`dividedItemRefusal`), so the PO of a message here exists.
 */
const checkSaveRules = async (tx: Prisma.TransactionClient, draft: { id: string; source: string }): Promise<Refusal[]> => {
    const po = await tx.purchaseOrder.findUniqueOrThrow({
        where: { id: draft.id },
        select: {
            po_date: true,
            items: { select: { slug: true, item_id: true, rm_name_snapshot: true, allocations: { select: { recommendation_sign_off_id: true, work_order: { select: { month: true, year: true } } } } } },
        },
    });
    const months = po.items.flatMap((item) => item.allocations.map((allocation) => workOrderMonthKey(allocation.work_order.month, allocation.work_order.year)));
    assertPurchaseOrderDateAllowed(months, po.po_date);
    if (draft.source === "MANUAL") return [];
    const itemIds = po.items.flatMap((item) => (item.item_id !== null && item.allocations.every((allocation) => allocation.recommendation_sign_off_id === null) ? [item.item_id] : []));
    try {
        await assertNoActivePoLineForItem(tx, itemIds, po.po_date, draft.id);
        return [];
    } catch (error) {
        if (!(error instanceof ValidationError)) throw error;
        // ARC keys: the S4-1 helper reports the first conflict only, so the row is one row with `message` (it names the item and the PO).
        return [{ blocker: poActionBlocker("ONE_ACTIVE_PO_PER_MONTH", { details: { message: error.message } }), message: error.message }];
    }
};

/**
 * BR20: every refusal of each resulting draft, all in one answer (the origin comes first; the message is the first one). The drafts
 * are checked one after the other: a transaction holds one connection, so parallel queries on it queue up and `pg` warns about them.
 * At most 11 drafts (D09 bound). The plan refusals (BR11 sums) throw earlier, before any write, so they never meet these rows.
 */
const assertSaveRules = async (tx: Prisma.TransactionClient, drafts: ReadonlyArray<{ id: string; source: string }>): Promise<void> => {
    const refusals: Refusal[] = [];
    const seen = new Set<string>();
    for (const draft of drafts) {
        for (const refusal of await checkSaveRules(tx, draft)) {
            // An exact duplicate (same cause, equal details) is one row. ARC contract: ONE_ACTIVE_PO_PER_MONTH is one row with `message` only.
            // Its text names the other PO of the conflict, so the origin and a new draft that meet each other differ in text: the cause alone is the key.
            const key = refusal.blocker.cause === "ONE_ACTIVE_PO_PER_MONTH" ? refusal.blocker.cause : JSON.stringify([refusal.blocker.cause, refusal.blocker.details]);
            if (seen.has(key)) continue;
            seen.add(key);
            refusals.push(refusal);
        }
    }
    if (refusals.length > 0) throw poActionBlocked(refusals.map((refusal) => refusal.blocker), refusals[0]!.message);
};

const lineCountsOf = async (tx: Prisma.TransactionClient, poIds: readonly string[]): Promise<Map<string, number>> => {
    const rows = await tx.purchaseOrderItem.groupBy({ by: ["po_id"], where: { po_id: { in: [...poIds] } }, _count: { _all: true } });
    return new Map(rows.map((row) => [row.po_id, row._count._all]));
};

const runSplit = async (tx: Prisma.TransactionClient, slug: string, body: SplitBody, actor: RequestUser, actorEmail: string): Promise<SplitResult> => {
    const locked = await lockDraftActionResources(tx, { actor, drafts: [{ slug, expectedVersion: body.expected_version }] });
    const origin = locked.purchaseOrders[0]!;
    await assertDraftPaymentTermsMutable(tx, origin.id);
    const plan = planSplit(await loadLines(tx, origin.id), body);
    // BR20: every refusing cause at once; nothing is written yet.
    if (plan.refusals.length > 0) throw poActionBlocked(plan.refusals.map((refusal) => refusal.blocker), plan.refusals[0]!.message);

    const supplier = await tx.supplier.findUniqueOrThrow({ where: { id: origin.supplier_id }, select: { name: true } });
    const originSignOffIds = (await signOffIdsByPo(tx, [origin.id])).get(origin.id) ?? [];
    const drafts: NewDraft[] = Array.from({ length: plan.draftCount }, () => ({ id: randomUUID(), slug: makeSlug("po") }));
    await createDrafts(tx, origin, drafts, actorEmail);
    const { createdLines, originChanges } = await applySegments(tx, { originId: origin.id, drafts, segments: plan.segments, actorEmail });

    // The totals, terms, source, and version follow the lines. A new draft starts at version 1 (its DRAFT_SPLIT row says before 0, after 1).
    const originState = await recomputeDraft(tx, { poId: origin.id, actorEmail });
    const states = [{ id: origin.id, slug: origin.slug, source: originState.source }];
    for (const draft of drafts) {
        const state = await recomputeDraft(tx, { poId: draft.id, actorEmail, bumpVersion: false });
        states.push({ id: draft.id, slug: draft.slug, source: state.source });
    }
    await assertSaveRules(tx, states);

    await writeDraftSplitHistory(tx, {
        actorEmail, reason: body.reason,
        origin: { poId: origin.id, version: { before: origin.version, after: originState.version }, lines: originChanges, splitTo: drafts.map((draft) => ({ slug: draft.slug })) },
        created: drafts.map((draft, index) => ({
            poId: draft.id, version: 1, splitFrom: { slug: origin.slug, po_label: origin.po_number ?? origin.slug }, lines: createdLines[index]!,
        })),
    });
    const createdSignOffIds = await signOffIdsByPo(tx, drafts.map((draft) => draft.id));
    await writeUnitEvents(tx, actorEmail, [
        { eventType: "DRAFT_PO_SPLIT", signOffIds: originSignOffIds, poSlug: origin.slug, poNumber: origin.po_number, supplierName: supplier.name, note: draftSplitNote(drafts.length) },
        ...drafts.map((draft) => ({
            eventType: "DRAFT_PO_CREATED" as const, signOffIds: createdSignOffIds.get(draft.id) ?? [], poSlug: draft.slug, poNumber: null, supplierName: supplier.name, note: null,
        })),
    ]);
    // BR12: Σ(allocated − cancelled) per WO is the same as before the writes.
    await assertWorkOrderSumsUnchanged(tx, locked.workOrderSums);

    const counts = await lineCountsOf(tx, states.map((state) => state.id));
    return {
        origin: { slug: origin.slug, version: originState.version, line_count: counts.get(origin.id) ?? 0 },
        created: drafts.map((draft) => ({ slug: draft.slug, version: 1, line_count: counts.get(draft.id) ?? 0 })),
    };
};

/**
 * POST /:slug/split. A stored first result of the same key returns with `replayed: true` before any state check; another body
 * answers 409 IDEMPOTENCY_CONFLICT (BR18). The caller (controller) logs the activity only when `replayed` is false.
 */
export const splitDraft = async (slug: string, body: SplitBody, actor: RequestUser, actorEmail: string): Promise<ResponseSplitDTO> => {
    const request = poActionRequestKey({ action: "split", actorId: actor.id, idempotencyKey: body.idempotency_key, request: body });
    const outcome = await runPoAction<SplitResult>(prisma, {
        request,
        parse: (stored) => ResponseSplitSchema.omit({ replayed: true }).parse(stored),
        run: (tx) => runSplit(tx, slug, body, actor, actorEmail),
    });
    return { ...outcome.result, replayed: outcome.replayed };
};

/* --------------------------------- the preview --------------------------------- */

const summarize = (segments: readonly Segment[]) => ({
    item_count: segments.length,
    total_amount: segments.reduce((sum, segment) => sum.plus(segment.qty.mul(segment.line.unit_price)), ZERO).toDecimalPlaces(2).toNumber(),
    priority_summary: prioritySummary(segments.map((segment) => linePriority({ manual_priority: segment.line.manual_priority, allocations: segment.pieces }))),
    source: sourceOf(segments),
});

/** POST /:slug/split/preview: the resulting drafts and every blocker, without locks and without a write (D8). The write repeats every check. */
export const previewSplit = async (slug: string, body: SplitPreviewBody, actor: RequestUser): Promise<ResponseSplitPreviewDTO> =>
    prisma.$transaction(async (tx) => {
        await assertCategoryPermissionBeforeLocks(tx, slug, actor, "write");
        const po = await tx.purchaseOrder.findUnique({ where: { slug }, select: { id: true, slug: true, po_number: true, status: true } });
        if (!po) throw new NotFoundError("Purchase Order tidak ditemukan");
        if (po.status !== "DRAFT" && po.status !== "PENDING_APPROVAL") throw new ValidationError("Hanya draft yang dapat diganti");
        const plan = planSplit(await loadLines(tx, po.id), body);
        const blockers = [...(po.status === "PENDING_APPROVAL" ? [poActionBlocker("IN_APPROVAL")] : []), ...plan.refusals.map((refusal) => refusal.blocker)];
        const originRow = { slug: po.slug, label: po.po_number ?? po.slug, ...summarize(plan.segments.filter((segment) => segment.draft === ORIGIN)) };
        const created = Array.from({ length: plan.draftCount }, (_unused, index) => ({
            slug: null, label: `Draft baru ${index + 1}`, ...summarize(plan.segments.filter((segment) => segment.draft === index)),
        }));
        return { drafts: [originRow, ...created], blockers };
    });
