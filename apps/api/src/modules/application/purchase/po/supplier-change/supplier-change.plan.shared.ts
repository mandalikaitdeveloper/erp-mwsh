import { Prisma, type SupplierCurrency } from "@prisma/client";
import type { PoActionBlockerDTO } from "@erp/shared/purchase/po/po-action.schema";
import { RECOMMENDATION_APPROVAL_ERROR_CODE } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { ConflictError, ValidationError } from "../../../../../lib/errors.js";
import { poActionBlocker } from "../draft-action/draft-action.blockers.shared.js";
import { assertUnitPrecision, dividedItemRefusal, itemUnitQtyOf, quantityMismatchRefusal, type DivideLine, type PlannedSegment, type Refusal } from "../draft-action/draft-action.divide.shared.js";
import { linePart, planDivide, type LineRatio } from "../draft-action/draft-action.lines.shared.js";
import type { RequestSupplierChangePreviewDTO } from "./supplier-change.schema.js";

// The plan of a supplier change and of a move with a quantity per line (draft-flexibility README BR1–BR7, BR22, BR24;
// draft-move-panel README BR4–BR13, flow.md → Plan of one move). Pure: the service loads the rows, and the preview and the write call
// the same functions, so a preview equals its write.

/** BR7: a draft holds at most this many lines (`po-draft.schema.ts:50`). */
const RESULT_LINES_MAX = 100;
const ZERO = new Prisma.Decimal(0);
const LINE_SLUGS_MESSAGE = "Baris tidak ditemukan pada draft";
const NOTHING_LEFT_MESSAGE = "Tidak ada qty yang tersisa di draft asal. Kurangi qty pindah, atau gunakan Gabung Draft";
/** The drafts of one plan, for the rule of a divided item. */
const ORIGIN = 0;
const DESTINATION = 1;

export const cellError = (path: Array<string | number>, message: string): ValidationError => new ValidationError(message, [{ path, message }], 400);

/** What the plan reads of a line. The allocations carry the fields of `PlanLine`, so a line can be divided. */
export const planLineSelect = {
    id: true, slug: true, po_id: true, item_id: true, unit_id: true, rm_name_snapshot: true, ordered_qty: true, cancelled_qty: true, manual_qty: true, manual_reason: true,
    manual_priority: true, unit_price: true, notes: true, item_unit_ratio_n: true, item_unit_ratio_d: true,
    unit: { select: { name: true } },
    item: { select: { type: true, unit: { select: { name: true } } } },
    allocations: {
        select: {
            id: true, work_order_id: true, allocated_qty: true, cancelled_qty: true, cancelled_line_qty: true, recommendation_sign_off_id: true, work_order_priority: true,
            created_at: true, created_by: true, updated_by: true, work_order: { select: { month: true, year: true } },
        },
    },
} as const satisfies Prisma.PurchaseOrderItemSelect;
export type DraftLine = Prisma.PurchaseOrderItemGetPayload<{ select: typeof planLineSelect }>;

export type SupplierFacts = {
    id: number;
    slug: string;
    name: string;
    currency: SupplierCurrency;
    source: "LOCAL" | "IMPORT";
    is_fragrance: boolean;
    deleted_at: Date | null;
};

/** The link of the chosen supplier to an item. `min_buy` is the MOQ in the item unit. */
export type LinkRow = { item_id: string; unit_price: Prisma.Decimal; currency: SupplierCurrency; min_buy: Prisma.Decimal | null };

/** A draft of the new supplier that can take moved lines (BR2). */
export type TargetFacts = {
    id: string;
    slug: string;
    label: string;
    version: number;
    status: string;
    supplier_id: number;
    /** S05: the category of the target's supplier, for the scope check of the preview. */
    supplier_category: { source: "LOCAL" | "IMPORT"; is_fragrance: boolean };
    currency: string;
    po_date: Date;
    exchange_rate: Prisma.Decimal;
    total_amount: Prisma.Decimal;
    hasPaidTerm: boolean;
    lines: readonly DraftLine[];
};

/** The lines that a request names. Missing or `null` is every line. An unknown slug answers 400 on `line_slugs`. */
export const namedLines = (requested: readonly string[] | null | undefined, lines: readonly DraftLine[]): DraftLine[] => {
    if (requested === null || requested === undefined) return [...lines];
    const bySlug = new Map(lines.map((line) => [line.slug, line] as const));
    if (requested.some((slug) => !bySlug.has(slug))) throw cellError(["line_slugs"], LINE_SLUGS_MESSAGE);
    return requested.map((slug) => bySlug.get(slug) as DraftLine);
};

/* ----------------------------------- planning ----------------------------------- */

type PricePlan = { prices: Map<string, Prisma.Decimal>; rows: PoActionBlockerDTO[] };

/**
 * BR3, BR5: the price of each line under the new supplier and every cause. A line takes the link price when the link currency
 * equals the new draft currency and the price is above 0. Else the price is 0 (the old price never carries over): a link in
 * another currency warns CURRENCY_ADJUSTMENT_NEEDED, a link at 0 warns SUPPLIER_PRICE_MISSING, a missing link refuses.
 */
const planPrices = (
    draft: { slug: string; label: string },
    lines: readonly DraftLine[],
    supplier: SupplierFacts,
    links: ReadonlyMap<string, LinkRow>,
): PricePlan => {
    const rows: PoActionBlockerDTO[] = [];
    const prices = new Map<string, Prisma.Decimal>();
    if (supplier.deleted_at !== null) rows.push(poActionBlocker("SUPPLIER_INACTIVE"));
    // ARC keys (arc-keys.md): LEGACY_LINE is a draft cause, one row per draft with `draft_slug` and `draft_label`.
    const legacy: PoActionBlockerDTO[] = [];
    for (const line of lines) {
        prices.set(line.slug, ZERO);
        if (line.item_id === null) {
            if (legacy.length === 0) legacy.push(poActionBlocker("LEGACY_LINE", { details: { draft_slug: draft.slug, draft_label: draft.label } }));
            continue;
        }
        const link = links.get(line.item_id);
        if (!link) {
            rows.push(poActionBlocker("SUPPLIER_NOT_LINKED", { itemSlugs: [line.slug], details: { item_name: line.rm_name_snapshot } }));
        } else if (link.currency !== supplier.currency) {
            rows.push(poActionBlocker("CURRENCY_ADJUSTMENT_NEEDED", {
                itemSlugs: [line.slug], details: { item_name: line.rm_name_snapshot, link_currency: link.currency, draft_currency: supplier.currency },
            }));
        } else if (link.unit_price.greaterThan(0)) {
            prices.set(line.slug, link.unit_price);
        } else {
            rows.push(poActionBlocker("SUPPLIER_PRICE_MISSING", { itemSlugs: [line.slug], details: { item_name: line.rm_name_snapshot } }));
        }
    }
    return { prices, rows: [...rows, ...legacy] };
};

/* ------------------------------- the destination ------------------------------- */

const monthKey = (row: { month: number; year: number }): string => `${row.year}-${String(row.month).padStart(2, "0")}`;
/** BR22: the same RM and unit. */
const sameItemAndUnit = (left: DraftLine, right: DraftLine): boolean => left.item_id !== null && left.item_id === right.item_id && left.unit_id === right.unit_id;
export const isRecommendation = (allocation: { recommendation_sign_off_id: string | null }): boolean => allocation.recommendation_sign_off_id !== null;
const workOrderIdsOf = (line: DraftLine): Set<number> => new Set(line.allocations.map((allocation) => allocation.work_order_id));

/** The twin of a moved line on the target: the line with the same item and unit. */
export const twinOf = (line: DraftLine, targetLines: readonly DraftLine[]): DraftLine | undefined => targetLines.find((candidate) => sameItemAndUnit(candidate, line));

/** BR7, BR22: every cause that makes `target` refuse the moved lines. The list is empty when the target can take them. */
export const planTarget = (moved: readonly DraftLine[], destination: { supplierId: number; currency: SupplierCurrency }, target: TargetFacts): PoActionBlockerDTO[] => {
    const rows: PoActionBlockerDTO[] = [];
    const draft = { draft_slug: target.slug, draft_label: target.label };
    if (target.supplier_id !== destination.supplierId) rows.push(poActionBlocker("INCOMPATIBLE_SUPPLIER", { details: draft }));
    if (target.currency !== destination.currency) rows.push(poActionBlocker("CURRENCY_MISMATCH", { details: { ...draft, currency: target.currency } }));
    if (target.hasPaidTerm) rows.push(poActionBlocker("PAID_TERM", { details: draft }));
    if (target.lines.some((line) => line.item_id === null)) rows.push(poActionBlocker("LEGACY_LINE", { details: draft }));
    const joined = moved.filter((line) => twinOf(line, target.lines) !== undefined).length;
    const count = target.lines.length + moved.length - joined;
    if (count > RESULT_LINES_MAX) rows.push(poActionBlocker("RESULT_OVER_LIMIT", { details: { ...draft, count } }));
    for (const line of moved) {
        const twin = twinOf(line, target.lines);
        // BR24: a manual line (no allocation) joins; BR22 applies when both lines hold allocations.
        if (!twin || twin.allocations.length === 0 || line.allocations.length === 0) continue;
        const left = workOrderIdsOf(line);
        const right = workOrderIdsOf(twin);
        const sameWorkOrders = left.size === right.size && [...left].every((id) => right.has(id));
        const sameAllocations = line.allocations.every((allocation) => twin.allocations.some((other) => other.work_order_id === allocation.work_order_id
            && other.recommendation_sign_off_id === allocation.recommendation_sign_off_id && other.work_order_priority === allocation.work_order_priority));
        if (sameWorkOrders && sameAllocations) continue;
        const months = [...new Set([...line.allocations, ...twin.allocations].map((allocation) => monthKey(allocation.work_order)))].sort();
        rows.push(poActionBlocker(!sameWorkOrders && months.length > 1 ? "SAME_ITEM_OTHER_MONTH_WO" : "SAME_ITEM_OTHER_WO", {
            itemSlugs: [line.slug], details: { item_name: line.rm_name_snapshot, months },
        }));
    }
    return rows;
};

/** BR12, AB8: a legacy WO allocation and a Recommendation allocation never meet in one draft. */
export const assertNoAllocationMix = (moved: readonly DraftLine[], targetLines: readonly DraftLine[]): void => {
    const allocationsOf = (lines: readonly DraftLine[]) => lines.flatMap((line) => line.allocations);
    const movedAll = allocationsOf(moved);
    const targetAll = allocationsOf(targetLines);
    const mixed = (movedAll.some(isRecommendation) && targetAll.some((allocation) => !isRecommendation(allocation)))
        || (movedAll.some((allocation) => !isRecommendation(allocation)) && targetAll.some(isRecommendation));
    if (mixed) {
        throw new ConflictError("Alokasi Rekomendasi tidak dapat digabung dengan alokasi WO lama", RECOMMENDATION_APPROVAL_ERROR_CODE.RECOMMENDATION_ALLOCATION_LOCKED);
    }
};

/** The line inputs of the target after the move: a moved line adds its quantity to its twin (BR24) or comes in at its new price. */
export const targetResultInputs = (
    targetLines: readonly DraftLine[],
    moved: readonly DraftLine[],
    prices: ReadonlyMap<string, Prisma.Decimal>,
): Array<{ orderedQty: Prisma.Decimal; unitPrice: Prisma.Decimal }> => {
    type Input = { orderedQty: Prisma.Decimal; unitPrice: Prisma.Decimal };
    const inputs = new Map<string, Input>(targetLines.map((line): [string, Input] => [line.id, { orderedQty: line.ordered_qty, unitPrice: line.unit_price }]));
    const extra: Input[] = [];
    for (const line of moved) {
        const twin = twinOf(line, targetLines);
        const entry = twin ? inputs.get(twin.id) : undefined;
        if (entry) entry.orderedQty = entry.orderedQty.plus(line.ordered_qty);
        else extra.push({ orderedQty: line.ordered_qty, unitPrice: prices.get(line.slug) ?? line.unit_price });
    }
    return [...inputs.values(), ...extra];
};

/* ----------------------------------- the moved quantities ----------------------------------- */

export const ratioOf = (line: DraftLine): LineRatio | null =>
    line.item_unit_ratio_n === null || line.item_unit_ratio_d === null ? null : { n: line.item_unit_ratio_n.toNumber(), d: line.item_unit_ratio_d.toNumber() };

const divideLineOf = (line: DraftLine): DivideLine => ({
    slug: line.slug, item_id: line.item_id, itemName: line.rm_name_snapshot, itemType: line.item?.type ?? null, itemUnitName: line.item?.unit.name ?? null, lineUnitName: line.unit?.name ?? null,
    ratio: line.item_unit_ratio_n === null || line.item_unit_ratio_d === null ? null : { n: line.item_unit_ratio_n.toFixed(), d: line.item_unit_ratio_d.toFixed() },
});

/** One line of the request. `part` is what leaves the origin draft; `rest` is what stays, or null when the whole line leaves. */
export type PlannedMove = { line: DraftLine; part: DraftLine; rest: DraftLine | null };
export type ResolvedMoves = {
    /** WHOLE: every line in full with another supplier, so the draft itself changes its supplier (BR8). */
    kind: "WHOLE" | "MOVE";
    moves: PlannedMove[];
    /** The refusals of the quantities. With one, nothing leaves the origin. */
    refusals: Refusal[];
};

/** BR4: divides a line at the requested quantity. The origin keeps the allocated quantity first (PU2 BR14). */
const planQuantity = (line: DraftLine, quantity: Prisma.Decimal, index: number): PlannedMove & { refusal?: Refusal } => {
    const facts = divideLineOf(line);
    assertUnitPrecision(facts, quantity, ["lines", index, "quantity"]);
    if (quantity.greaterThan(line.ordered_qty)) return { line, part: line, rest: line, refusal: quantityMismatchRefusal(facts, quantity, line.ordered_qty) };
    if (quantity.equals(line.ordered_qty)) return { line, part: line, rest: null };
    const [keep, leave] = planDivide(line, ratioOf(line), [line.ordered_qty.minus(quantity), quantity]);
    return { line, part: linePart(line, leave!), rest: linePart(line, keep!) };
};

/**
 * The lines and quantities that a request names. `line_slugs` or no key moves whole lines (PU2). `lines` names a quantity per line
 * (BR4); then the current supplier is valid, but a quantity must stay in the origin (BR7).
 */
export const resolveMoves = (body: Pick<RequestSupplierChangePreviewDTO, "line_slugs" | "lines" | "target">, lines: readonly DraftLine[], keepsSupplier: boolean): ResolvedMoves => {
    if (body.lines === undefined) {
        const moves = namedLines(body.line_slugs, lines).map((line) => ({ line, part: line, rest: null }));
        return { kind: moves.length === lines.length ? "WHOLE" : "MOVE", moves, refusals: [] };
    }
    const bySlug = new Map(lines.map((line) => [line.slug, line] as const));
    const planned = body.lines.map((row, index) => {
        const line = bySlug.get(row.line_slug);
        if (!line) throw cellError(["lines", index, "line_slug"], LINE_SLUGS_MESSAGE);
        return planQuantity(line, new Prisma.Decimal(row.quantity), index);
    });
    const moves = planned.map(({ line, part, rest }) => ({ line, part, rest }));
    const refusals = planned.flatMap(({ refusal }) => (refusal ? [refusal] : []));
    const everything = moves.length === lines.length && moves.every((move) => move.rest === null);
    if (!everything) return { kind: "MOVE", moves, refusals };
    if (keepsSupplier) return { kind: "MOVE", moves, refusals: [...refusals, { blocker: poActionBlocker("NOTHING_LEFT_IN_ORIGIN"), message: NOTHING_LEFT_MESSAGE }] };
    if (body.target?.kind === "EXISTING") throw cellError(["target"], "Semua baris dipindah penuh: supplier draft ini berubah, tanpa draft tujuan");
    return { kind: "WHOLE", moves, refusals };
};

/** The lines that the origin draft holds after the move. A refused quantity leaves the draft as it is. */
export const originLinesAfter = (lines: readonly DraftLine[], resolved: ResolvedMoves): DraftLine[] => {
    if (resolved.refusals.length > 0) return [...lines];
    const byId = new Map(resolved.moves.map((move) => [move.line.id, move] as const));
    return lines.flatMap((line) => {
        const move = byId.get(line.id);
        if (!move) return [line];
        return move.rest === null ? [] : [move.rest];
    });
};

/* ----------------------------------- the plan ----------------------------------- */

/** BR9: one warning per moved item whose total on the destination, in the item unit, is under the MOQ of the chosen supplier. */
const minOrderWarnings = (moved: readonly DraftLine[], destination: readonly DraftLine[], links: ReadonlyMap<string, LinkRow>): PoActionBlockerDTO[] => {
    const totals = new Map<string, Prisma.Decimal>();
    for (const line of [...destination, ...moved]) {
        if (line.item_id !== null) totals.set(line.item_id, (totals.get(line.item_id) ?? ZERO).plus(itemUnitQtyOf(divideLineOf(line), line.ordered_qty)));
    }
    const byItem = new Map<string, DraftLine[]>();
    for (const line of moved) if (line.item_id !== null) byItem.set(line.item_id, [...(byItem.get(line.item_id) ?? []), line]);
    return [...byItem].flatMap(([itemId, lines]) => {
        const minimum = links.get(itemId)?.min_buy ?? null;
        const total = totals.get(itemId) ?? ZERO;
        if (minimum === null || minimum.lessThanOrEqualTo(0) || total.greaterThanOrEqualTo(minimum)) return [];
        return [poActionBlocker("BELOW_MIN_ORDER_QUANTITY", {
            itemSlugs: lines.map((line) => line.slug),
            details: { item_name: lines[0]!.rm_name_snapshot, quantity: total.toDecimalPlaces(2).toNumber(), min_quantity: minimum.toNumber(), unit: lines[0]!.item?.unit.name ?? "" },
        })];
    });
};

/** BR13: the lines of both drafts after the move. A destination in another PO month never meets the item (S4-1 BR11). */
const dividedItem = (lines: readonly DraftLine[], resolved: ResolvedMoves, moved: readonly DraftLine[], poDate: Date, target: TargetFacts | null): Refusal | null => {
    const sameMonth = target === null || (target.po_date.getUTCFullYear() === poDate.getUTCFullYear() && target.po_date.getUTCMonth() === poDate.getUTCMonth());
    if (!sameMonth) return null;
    const segment = (draft: number) => (line: DraftLine): PlannedSegment => ({ line: divideLineOf(line), draft, qty: line.ordered_qty, pieces: line.allocations });
    return dividedItemRefusal([...originLinesAfter(lines, resolved).map(segment(ORIGIN)), ...[...(target?.lines ?? []), ...moved].map(segment(DESTINATION))]);
};

export type ChangePlan = {
    /** The price of each moved line on the destination, by the slug of the origin line. */
    prices: Map<string, Prisma.Decimal>;
    /** Every cause, refusing or warning, in the order of the screen. */
    rows: PoActionBlockerDTO[];
    /** The refusal text of the first cause that has a text of its own. */
    message: string | undefined;
};

/**
 * The prices and the causes of a change. With the current supplier a line keeps its price and needs no link (BR10). With another
 * supplier `planPrices` decides. A line that joins a line of the destination takes the price of that line (PU2 BR24).
 */
export const planChange = (input: {
    draft: { slug: string; label: string; currency: SupplierCurrency; po_date: Date };
    lines: readonly DraftLine[];
    resolved: ResolvedMoves;
    supplier: SupplierFacts;
    keepsSupplier: boolean;
    links: ReadonlyMap<string, LinkRow>;
    target: TargetFacts | null;
    /** A request with `lines`: only its screen knows the MOQ warning (api.md → Compatibility). */
    byQuantity: boolean;
}): ChangePlan => {
    const { draft, resolved, supplier, target } = input;
    const moved = resolved.moves.map((move) => move.part);
    const planned: PricePlan = input.keepsSupplier
        ? { prices: new Map(moved.map((line) => [line.slug, line.unit_price] as const)), rows: [] }
        : planPrices(draft, moved, supplier, input.links);
    // As the merge (PU2 BR7): a line without an item never enters a draft that exists.
    const legacy = input.keepsSupplier && target !== null && moved.some((line) => line.item_id === null)
        ? [poActionBlocker("LEGACY_LINE", { details: { draft_slug: draft.slug, draft_label: draft.label } })] : [];
    const destination = { supplierId: supplier.id, currency: moveCurrency(draft.currency, supplier, input.keepsSupplier) };
    const divided = resolved.kind === "WHOLE" || resolved.refusals.length > 0 ? null : dividedItem(input.lines, resolved, moved, draft.po_date, target);
    const refusals = [...resolved.refusals, ...(divided === null ? [] : [divided])];
    const prices = new Map(moved.map((line) => [line.slug, twinOf(line, target?.lines ?? [])?.unit_price ?? planned.prices.get(line.slug) ?? ZERO] as const));
    return {
        prices,
        rows: [
            ...resolved.refusals.map((refusal) => refusal.blocker), ...planned.rows, ...legacy, ...(target ? planTarget(moved, destination, target) : []),
            ...(divided === null ? [] : [divided.blocker]), ...(input.byQuantity ? minOrderWarnings(moved, target?.lines ?? [], input.links) : []),
        ],
        message: refusals[0]?.message,
    };
};

/** The currency of a move: the draft currency when the supplier stays, else the currency of the new supplier (PU2 BR3). */
export const moveCurrency = (draftCurrency: SupplierCurrency, supplier: Pick<SupplierFacts, "currency">, keepsSupplier: boolean): SupplierCurrency =>
    keepsSupplier ? draftCurrency : supplier.currency;
