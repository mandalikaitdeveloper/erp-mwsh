import { randomUUID } from "node:crypto";
import { Prisma, type SupplierCurrency } from "@prisma/client";
import type { z } from "zod";
import { RECOMMENDATION_APPROVAL_ERROR_CODE } from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { PoActionBlockerDTO } from "@erp/shared/purchase/po/po-action.schema";
import { prisma } from "../../../../../config/prisma.js";
import { ConflictError, NotFoundError, ValidationError } from "../../../../../lib/errors.js";
import type { RequestUser } from "../../../../../types/index.js";
import {
    assertPurchaseExchangeRate,
    assertPurchaseOrderDateAllowed,
    assertPurchaseOrderPermission,
    assertPurchaseTotalsWithinBounds,
    calculatePurchaseOrderTotals,
    chargeInputsFromRows,
    derivePurchaseOrderCategory,
    findMasterRate,
    lineSnapshot,
    makeSlug,
    purchaseOrderCategoriesForAction,
    supplierCategoryWhere,
    toMoneyNumber,
    toNumber,
    toUnitPriceNumber,
    workOrderMonthKey,
} from "../../internal/purchase-order.shared.js";
import { linePriority } from "../../internal/purchase-order-priority.shared.js";
import { assertNoRefusingBlockers, mapRecommendationAllocationConflict, partitionBlockers, poActionBlocked, poActionBlocker } from "../draft-action/draft-action.blockers.shared.js";
import { supplierChangedNote, signOffIdsByPo, writeSupplierChangedHistory, writeUnitEvents } from "../draft-action/draft-action.history.shared.js";
import { planJoin, recomputeDraft } from "../draft-action/draft-action.lines.shared.js";
import { assertWorkOrderSumsUnchanged, lockDraftActionResources } from "../draft-action/draft-action.locks.shared.js";
import { poActionRequestKey, runPoAction } from "../draft-action/draft-action.request.shared.js";
import { assertDraftPaymentTermsMutable, assertNoActivePoLineForItem } from "../po.service.js";
import {
    QuerySupplierOptionsSchema,
    ResponseSupplierChangeSchema,
    type RequestSupplierChangeDTO,
    type RequestSupplierChangePreviewDTO,
    type ResponseSupplierChangeDTO,
    type ResponseSupplierChangePreviewDTO,
    type ResponseSupplierOptionsDTO,
} from "./supplier-change.schema.js";

// Supplier change of a draft PO: the supplier options, the preview, and the whole-draft write (README BR1, BR3–BR6, BR15–BR18,
// BR21; plan N5, N6; docs/modules/purchase/draft-flexibility/flow.md → Supplier change). The write runs the shared draft action
// core: the key row, the lock steps 1–7, the checks, the writes, the history row, the unit events, and the WO sum guard.
// A change of a part of the lines (BR2) is the line move: the lines go to a new draft of the new supplier or to a compatible draft
// that the user picks (BR7, BR22, BR24). The move of every line is the whole-draft change (BR1).

type Db = Prisma.TransactionClient;
type SupplierOptionsQuery = z.output<typeof QuerySupplierOptionsSchema>;
type StoredResult = Omit<ResponseSupplierChangeDTO, "replayed">;
/** What the activity log text needs and the stored result lacks; set inside the action transaction. A replay leaves it empty. */
type LogFacts = { oldSupplierSlug: string | null; movedLineCount: number };
export type SupplierChangeLogFacts = LogFacts;

const NOT_DRAFT_MESSAGE = "Hanya draft yang dapat diganti";
const SAME_SUPPLIER_MESSAGE = "Pilih supplier lain";
const INACTIVE_MESSAGE = "Supplier tidak aktif";
const NOTE_MESSAGE = "Catatan perubahan supplier wajib diisi (1–500 karakter)";
const LINE_SLUGS_MESSAGE = "Baris tidak ditemukan pada draft";
const SAME_DRAFT_MESSAGE = "Draft tujuan harus berbeda dari draft asal";
const NEW_DRAFT_LABEL = "Draft baru";
/** S22: at most 5 links per item (`item-supplier.schema.ts:8`) × 100 lines. */
const OPTION_LINKS_MAX = 500;
/** S22: the preview offers at most this many drafts of the new supplier. */
const TARGETS_MAX = 50;
/** BR7: a draft holds at most this many lines (`po-draft.schema.ts:50`). */
const RESULT_LINES_MAX = 100;
const ZERO = new Prisma.Decimal(0);

const fieldError = (path: string, message: string, statusCode = 400): ValidationError =>
    new ValidationError(message, [{ path: [path], message }], statusCode);

/** BR17: the same refusal as the lock step (`draft-action.locks.shared.ts`), for the preview. */
const staleVersion = (slug: string): ConflictError =>
    new ConflictError("Versi Purchase Order sudah berubah; muat ulang data", "STALE_PURCHASE_ORDER_VERSION", { slugs: [slug] });

/* ----------------------------------- reads ----------------------------------- */

type SupplierFacts = {
    id: number;
    slug: string;
    name: string;
    currency: SupplierCurrency;
    source: "LOCAL" | "IMPORT";
    is_fragrance: boolean;
    deleted_at: Date | null;
};

const supplierSelect = { id: true, slug: true, name: true, currency: true, source: true, is_fragrance: true, deleted_at: true } as const;

type DraftState = {
    id: string;
    slug: string;
    po_number: string | null;
    version: number;
    status: string;
    currency: SupplierCurrency;
    exchange_rate: Prisma.Decimal;
    exchange_rate_date: Date | null;
    supplier_id: number;
    subtotal_amount: Prisma.Decimal;
    total_amount: Prisma.Decimal;
    supplier_payable_amount: Prisma.Decimal;
};

const draftSelect = {
    id: true, slug: true, po_number: true, version: true, status: true, currency: true, exchange_rate: true, exchange_rate_date: true, supplier_id: true,
    subtotal_amount: true, total_amount: true, supplier_payable_amount: true,
    supplier: { select: supplierSelect },
} as const;

const lineSelect = {
    id: true, slug: true, po_id: true, item_id: true, unit_id: true, rm_name_snapshot: true, ordered_qty: true, unit_price: true, manual_priority: true,
    allocations: { select: { work_order_id: true, work_order_priority: true, recommendation_sign_off_id: true, work_order: { select: { month: true, year: true } } } },
} as const;
type DraftLine = Prisma.PurchaseOrderItemGetPayload<{ select: typeof lineSelect }>;

/** The lines of several drafts in one statement (D09), grouped by draft id, each group in slug order. */
const loadLinesOf = async (db: Db, poIds: readonly string[]): Promise<Map<string, DraftLine[]>> => {
    const rows = await db.purchaseOrderItem.findMany({ where: { po_id: { in: [...poIds] } }, orderBy: { slug: "asc" }, select: lineSelect });
    const byPo = new Map<string, DraftLine[]>();
    for (const row of rows) {
        const group = byPo.get(row.po_id) ?? [];
        group.push(row);
        byPo.set(row.po_id, group);
    }
    return byPo;
};

const loadLines = async (db: Db, poId: string): Promise<DraftLine[]> => (await loadLinesOf(db, [poId])).get(poId) ?? [];

type LinkRow = { item_id: string; unit_price: Prisma.Decimal; currency: SupplierCurrency };

/** The links of one supplier to the items of the lines, by item id. */
const loadLinks = async (db: Db, supplierId: number, lines: readonly DraftLine[]): Promise<Map<string, LinkRow>> => {
    const itemIds = [...new Set(lines.flatMap((line) => (line.item_id === null ? [] : [line.item_id])))];
    if (itemIds.length === 0) return new Map();
    const rows = await db.itemSupplier.findMany({ where: { supplier_id: supplierId, item_id: { in: itemIds } }, select: { item_id: true, unit_price: true, currency: true } });
    return new Map(rows.map((row) => [row.item_id, row] as const));
};

/** The lines that a request names. Missing or `null` is every line. An unknown slug answers 400 on `line_slugs`. */
const namedLines = (requested: readonly string[] | null | undefined, lines: readonly DraftLine[]): DraftLine[] => {
    if (requested === null || requested === undefined) return [...lines];
    const bySlug = new Map(lines.map((line) => [line.slug, line] as const));
    if (requested.some((slug) => !bySlug.has(slug))) throw fieldError("line_slugs", LINE_SLUGS_MESSAGE);
    return requested.map((slug) => bySlug.get(slug) as DraftLine);
};

/**
 * BR1: the whole draft. A part of the lines belongs to the line move (BR2). The write chooses its path before the locks; a draft
 * whose lines changed in between is stale.
 */
const wholeDraftLines = (slug: string, requested: readonly string[] | null | undefined, lines: readonly DraftLine[]): DraftLine[] => {
    const named = namedLines(requested, lines);
    if (named.length !== lines.length) throw staleVersion(slug);
    return named;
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

const detailText = (row: PoActionBlockerDTO, key: string): string => {
    const value = row.details?.[key];
    return typeof value === "string" ? value : "";
};

/** The refusal text of the first cause that has a screen text of its own (api.md → Blockers). */
const refusalMessage = (blockers: readonly PoActionBlockerDTO[]): string | undefined => {
    if (blockers.some((row) => row.cause === "SUPPLIER_INACTIVE")) return INACTIVE_MESSAGE;
    const names = blockers.filter((row) => row.cause === "SUPPLIER_NOT_LINKED").map((row) => detailText(row, "item_name"));
    return names.length > 0 ? `Supplier tidak mendukung RM: ${names.join(", ")}` : undefined;
};

/** The currency and rate of the new supplier. The same currency keeps the rate; IDR is 1; another currency takes the master rate. */
const resolveRate = async (db: Db, draft: DraftState, currency: SupplierCurrency): Promise<{ rate: Prisma.Decimal; date: Date | null }> => {
    if (currency === draft.currency) return { rate: draft.exchange_rate, date: draft.exchange_rate_date };
    if (currency === "IDR") return { rate: new Prisma.Decimal(1), date: null };
    const master = await findMasterRate(db, currency);
    if (!master) throw new ValidationError(`Kurs master ${currency} tidak tersedia. Isi kurs di master sebelum mengganti supplier`);
    assertPurchaseExchangeRate(master.rate);
    return { rate: master.rate, date: master.fetchedAt };
};

/* ------------------------------- target planning ------------------------------- */

/** A draft of the new supplier that can take moved lines (BR2). */
type TargetFacts = {
    id: string;
    slug: string;
    label: string;
    version: number;
    status: string;
    supplier_id: number;
    /** S05: the category of the target's supplier, for the scope check of the preview. */
    supplier_category: { source: "LOCAL" | "IMPORT"; is_fragrance: boolean };
    currency: string;
    exchange_rate: Prisma.Decimal;
    total_amount: Prisma.Decimal;
    hasPaidTerm: boolean;
    lines: readonly DraftLine[];
};

const loadTargets = async (db: Db, where: Prisma.PurchaseOrderWhereInput, take: number): Promise<TargetFacts[]> => {
    const rows = await db.purchaseOrder.findMany({
        where, orderBy: [{ created_at: "desc" }, { id: "asc" }], take,
        select: {
            id: true, slug: true, po_number: true, version: true, status: true, supplier_id: true, currency: true, exchange_rate: true, total_amount: true,
            payment_terms: { where: { status: "PAID" }, select: { id: true }, take: 1 },
            supplier: { select: { source: true, is_fragrance: true } },
        },
    });
    const lines = await loadLinesOf(db, rows.map((row) => row.id));
    return rows.map((row) => ({
        supplier_category: row.supplier,
        id: row.id, slug: row.slug, label: row.po_number ?? row.slug, version: row.version, status: row.status, supplier_id: row.supplier_id, currency: row.currency,
        exchange_rate: row.exchange_rate, total_amount: row.total_amount, hasPaidTerm: row.payment_terms.length > 0, lines: lines.get(row.id) ?? [],
    }));
};

const monthKey = (row: { month: number; year: number }): string => `${row.year}-${String(row.month).padStart(2, "0")}`;
/** BR22: the same RM and unit. */
const sameItemAndUnit = (left: DraftLine, right: DraftLine): boolean => left.item_id !== null && left.item_id === right.item_id && left.unit_id === right.unit_id;
const isRecommendation = (allocation: { recommendation_sign_off_id: string | null }): boolean => allocation.recommendation_sign_off_id !== null;
const workOrderIdsOf = (line: DraftLine): Set<number> => new Set(line.allocations.map((allocation) => allocation.work_order_id));

/** The twin of a moved line on the target: the line with the same item and unit. */
const twinOf = (line: DraftLine, targetLines: readonly DraftLine[]): DraftLine | undefined => targetLines.find((candidate) => sameItemAndUnit(candidate, line));

/** BR7, BR22: every cause that makes `target` refuse the moved lines. The list is empty when the target can take them. */
const planTarget = (moved: readonly DraftLine[], supplier: SupplierFacts, target: TargetFacts): PoActionBlockerDTO[] => {
    const rows: PoActionBlockerDTO[] = [];
    const draft = { draft_slug: target.slug, draft_label: target.label };
    if (target.supplier_id !== supplier.id) rows.push(poActionBlocker("INCOMPATIBLE_SUPPLIER", { details: draft }));
    if (target.currency !== supplier.currency) rows.push(poActionBlocker("CURRENCY_MISMATCH", { details: { ...draft, currency: target.currency } }));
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
const assertNoAllocationMix = (moved: readonly DraftLine[], targetLines: readonly DraftLine[]): void => {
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
const targetResultInputs = (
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

const assertNote = (note: string): string => {
    const text = note.trim();
    if (text === "" || text.length > 500) throw fieldError("note", NOTE_MESSAGE);
    return text;
};

/* ----------------------------------- options ----------------------------------- */

/** BR3: the active suppliers with a link to at least one named line item, except the current supplier. */
export const supplierOptions = async (slug: string, query: SupplierOptionsQuery, actor: RequestUser): Promise<ResponseSupplierOptionsDTO> => {
    const po = await prisma.purchaseOrder.findUnique({ where: { slug }, select: { id: true, supplier_id: true, supplier: { select: { source: true, is_fragrance: true } } } });
    if (!po) throw new NotFoundError("Purchase Order tidak ditemukan");
    assertPurchaseOrderPermission(actor, po.supplier, "write");
    const lines = namedLines(query.line_slugs, await loadLines(prisma, po.id));
    const itemIds = [...new Set(lines.flatMap((line) => (line.item_id === null ? [] : [line.item_id])))];
    const links = itemIds.length === 0 ? [] : await prisma.itemSupplier.findMany({
        // S05, BR6: only suppliers of a category that the actor may write; the write refuses the others with 403.
        where: { item_id: { in: itemIds }, supplier_id: { not: po.supplier_id }, supplier: { deleted_at: null, ...supplierCategoryWhere(purchaseOrderCategoriesForAction(actor, "write")) } },
        select: { item_id: true, unit_price: true, currency: true, is_preferred: true, supplier: { select: supplierSelect } },
        orderBy: [{ supplier_id: "asc" }, { item_id: "asc" }],
        take: OPTION_LINKS_MAX,
    });
    const bySupplier = new Map<number, { supplier: SupplierFacts; links: ResponseSupplierOptionsDTO["suppliers"][number]["links"]; preferred: string[] }>();
    for (const line of lines) {
        if (line.item_id === null) continue;
        for (const link of links.filter((row) => row.item_id === line.item_id)) {
            const entry = bySupplier.get(link.supplier.id) ?? { supplier: link.supplier, links: [], preferred: [] };
            entry.links.push({ line_slug: line.slug, unit_price: link.unit_price.greaterThan(0) ? toUnitPriceNumber(link.unit_price) : null, currency: link.currency });
            if (link.is_preferred) entry.preferred.push(line.slug);
            bySupplier.set(link.supplier.id, entry);
        }
    }
    const compare = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);
    const suppliers = [...bySupplier.values()]
        .sort((left, right) => Number(right.preferred.length > 0) - Number(left.preferred.length > 0) || compare(left.supplier.name, right.supplier.name) || compare(left.supplier.slug, right.supplier.slug))
        .map((entry) => ({
            slug: entry.supplier.slug,
            name: entry.supplier.name,
            category: derivePurchaseOrderCategory(entry.supplier),
            currency: entry.supplier.currency,
            covered_line_count: entry.links.length,
            is_preferred_for: entry.preferred,
            links: entry.links,
        }));
    return { line_count: lines.length, suppliers };
};

/* ----------------------------------- preview ----------------------------------- */

/**
 * The result of a supplier change without a write, a lock, or a key (flow.md → Idempotency). A refusing cause answers 200 in
 * `blockers`; the write repeats every check under the locks. A stale version and a draft that is not a draft still refuse.
 */
export const previewSupplierChange = async (slug: string, body: RequestSupplierChangePreviewDTO, actor: RequestUser): Promise<ResponseSupplierChangePreviewDTO> => {
    const po = await prisma.purchaseOrder.findUnique({ where: { slug }, select: draftSelect });
    if (!po) throw new NotFoundError("Purchase Order tidak ditemukan");
    assertPurchaseOrderPermission(actor, po.supplier, "write");
    if (po.status !== "DRAFT" && po.status !== "PENDING_APPROVAL") throw new ValidationError(NOT_DRAFT_MESSAGE);
    if (po.status === "DRAFT" && po.version !== body.expected_version) throw staleVersion(po.slug);
    const supplier = await prisma.supplier.findUnique({ where: { slug: body.supplier_slug }, select: supplierSelect });
    if (!supplier) throw new NotFoundError("Supplier tidak ditemukan");
    if (supplier.id === po.supplier_id) throw fieldError("supplier_slug", SAME_SUPPLIER_MESSAGE);
    // S05, BR6: the preview needs the same `:write` keys as the write; it must not show drafts of a category that the actor cannot change.
    assertPurchaseOrderPermission(actor, supplier, "write");

    const allLines = await loadLines(prisma, po.id);
    const moved = namedLines(body.line_slugs, allLines);
    const plan = planPrices({ slug: po.slug, label: po.po_number ?? po.slug }, moved, supplier, await loadLinks(prisma, supplier.id, moved));
    const { rate } = await resolveRate(prisma, po, supplier.currency);
    const chargeRows = await prisma.purchaseOrderCharge.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
    const movedLines = (targetRate: Prisma.Decimal) => moved.map((line) => {
        const price = plan.prices.get(line.slug) ?? ZERO;
        return {
            line_slug: line.slug, item_name: line.rm_name_snapshot, ordered_qty: toNumber(line.ordered_qty), unit_price_before: toUnitPriceNumber(line.unit_price),
            unit_price_after: price.greaterThan(0) ? toUnitPriceNumber(price) : null, line_total_after: toMoneyNumber(lineSnapshot(line.ordered_qty, price, targetRate).line_total),
            work_order_ids: [...new Set(line.allocations.map((allocation) => allocation.work_order_id))].sort((left, right) => left - right),
            priority: linePriority(line),
        };
    });
    const withApproval = (rows: readonly PoActionBlockerDTO[]) => partitionBlockers(po.status === "PENDING_APPROVAL" ? [...rows, poActionBlocker("IN_APPROVAL")] : rows);

    if (moved.length === allLines.length) {
        // BR1: the whole draft.
        const totals = calculatePurchaseOrderTotals(
            moved.map((line) => ({ orderedQty: line.ordered_qty, unitPrice: plan.prices.get(line.slug) ?? line.unit_price })), rate, chargeInputsFromRows(chargeRows),
        );
        assertPurchaseTotalsWithinBounds(totals);
        const { blockers, warnings } = withApproval(plan.rows);
        return {
            drafts: [{
                slug: po.slug, label: po.po_number ?? po.slug, version: po.version, total_before: toMoneyNumber(po.total_amount), total_after: toMoneyNumber(totals.totalAmount),
                category_before: derivePurchaseOrderCategory(po.supplier), category_after: derivePurchaseOrderCategory(supplier), currency_after: supplier.currency,
            }],
            lines: movedLines(rate),
            targets: [],
            blockers,
            warnings,
        };
    }

    // BR2: a part of the lines. The origin keeps the rest; the target is a new draft or a draft that the user picked.
    const movedIds = new Set(moved.map((line) => line.id));
    const originTotals = calculatePurchaseOrderTotals(
        allLines.filter((line) => !movedIds.has(line.id)).map((line) => ({ orderedQty: line.ordered_qty, unitPrice: line.unit_price })), po.exchange_rate, chargeInputsFromRows(chargeRows),
    );
    assertPurchaseTotalsWithinBounds(originTotals);
    const candidates = await loadTargets(prisma, { supplier_id: supplier.id, status: "DRAFT", currency: supplier.currency }, TARGETS_MAX);
    const request = body.target ?? { kind: "NEW" as const };
    let chosen: TargetFacts | null = null;
    if (request.kind === "EXISTING") {
        chosen = candidates.find((row) => row.slug === request.slug) ?? (await loadTargets(prisma, { slug: request.slug }, 1))[0] ?? null;
        // S05 (README AB4): a target of a category without the `:write` key is as good as missing.
        if (chosen && !purchaseOrderCategoriesForAction(actor, "write").includes(derivePurchaseOrderCategory(chosen.supplier_category))) chosen = null;
        if (!chosen) throw new NotFoundError("Purchase Order tujuan tidak ditemukan");
        if (chosen.id === po.id) throw fieldError("target", SAME_DRAFT_MESSAGE);
        if (chosen.status !== "DRAFT") throw new ValidationError(NOT_DRAFT_MESSAGE);
        if (chosen.version !== request.expected_version) throw staleVersion(chosen.slug);
    }
    const targetRate = chosen ? chosen.exchange_rate : rate;
    const targetCharges = chosen ? chargeInputsFromRows(await prisma.purchaseOrderCharge.findMany({ where: { po_id: chosen.id }, orderBy: { sort_order: "asc" } })) : [];
    const targetTotals = calculatePurchaseOrderTotals(targetResultInputs(chosen?.lines ?? [], moved, plan.prices), targetRate, targetCharges);
    assertPurchaseTotalsWithinBounds(targetTotals);
    const { blockers, warnings } = withApproval([...plan.rows, ...(chosen ? planTarget(moved, supplier, chosen) : [])]);
    const category = derivePurchaseOrderCategory(supplier);
    return {
        drafts: [
            {
                slug: po.slug, label: po.po_number ?? po.slug, version: po.version, total_before: toMoneyNumber(po.total_amount), total_after: toMoneyNumber(originTotals.totalAmount),
                category_before: derivePurchaseOrderCategory(po.supplier), category_after: derivePurchaseOrderCategory(po.supplier), currency_after: po.currency,
            },
            chosen
                ? { slug: chosen.slug, label: chosen.label, version: chosen.version, total_before: toMoneyNumber(chosen.total_amount), total_after: toMoneyNumber(targetTotals.totalAmount), category_before: category, category_after: category, currency_after: supplier.currency }
                : { slug: null, label: NEW_DRAFT_LABEL, version: null, total_before: null, total_after: toMoneyNumber(targetTotals.totalAmount), category_before: null, category_after: category, currency_after: supplier.currency },
        ],
        lines: movedLines(targetRate),
        targets: candidates
            .filter((row) => row.id !== po.id)
            .map((row) => ({ slug: row.slug, label: row.label, version: row.version, blocked_cause: planTarget(moved, supplier, row)[0]?.cause ?? null })),
        blockers,
        warnings,
    };
};

/* ------------------------------------ write ------------------------------------ */

/** BR17, D12: the whole-draft change inside the action transaction, after the key row. Returns the first result. */
const applyWholeDraftChange = async (
    tx: Db,
    slug: string,
    body: RequestSupplierChangeDTO,
    note: string,
    actor: RequestUser,
    actorEmail: string,
    facts: LogFacts,
): Promise<StoredResult> => {
    // The id of the new supplier is read without a lock; the lock step 3 takes the row and the checks read the locked row.
    const supplierRef = await tx.supplier.findUnique({ where: { slug: body.supplier_slug }, select: { id: true } });
    if (!supplierRef) throw new NotFoundError("Supplier tidak ditemukan");

    const locked = await lockDraftActionResources(tx, {
        actor, drafts: [{ slug, expectedVersion: body.expected_version }], extraSupplierIds: [supplierRef.id],
    });
    const po = locked.purchaseOrders[0];
    const newLocked = locked.suppliers.find((row) => row.id === supplierRef.id);
    if (!po || !newLocked) throw new NotFoundError("Purchase Order tidak ditemukan");
    // BR6: `:write` of the new category too. The category is stable: the shared SUPPLIER_CATEGORY lock is held.
    assertPurchaseOrderPermission(actor, newLocked, "write");
    if (newLocked.id === po.supplier_id) throw fieldError("supplier_slug", SAME_SUPPLIER_MESSAGE);
    await assertDraftPaymentTermsMutable(tx, po.id);

    const names = new Map((await tx.supplier.findMany({ where: { id: { in: [po.supplier_id, newLocked.id] } }, select: { id: true, slug: true, name: true } })).map((row) => [row.id, row] as const));
    const oldLocked = locked.suppliers.find((row) => row.id === po.supplier_id);
    const oldName = names.get(po.supplier_id);
    const newName = names.get(newLocked.id);
    if (!oldLocked || !oldName || !newName) throw new NotFoundError("Supplier tidak ditemukan");
    const newSupplier: SupplierFacts = { ...newLocked, name: newName.name };
    facts.oldSupplierSlug = oldName.slug;

    const lines = wholeDraftLines(po.slug, body.line_slugs, await loadLines(tx, po.id));
    const plan = planPrices({ slug: po.slug, label: po.po_number ?? po.slug }, lines, newSupplier, await loadLinks(tx, newSupplier.id, lines));
    // BR5, BR20: every refusing cause at once; a warning never refuses.
    const { blockers } = partitionBlockers(plan.rows);
    if (blockers.length > 0) assertNoRefusingBlockers(blockers, refusalMessage(blockers));
    const { rate, date } = await resolveRate(tx, po, newSupplier.currency);

    // BR1: the draft keeps its slug, lines, allocations, and history; supplier, currency, and rate follow the new supplier.
    await tx.purchaseOrder.update({
        where: { id: po.id },
        data: { supplier_id: newSupplier.id, currency: newSupplier.currency, exchange_rate: rate, exchange_rate_date: date },
    });
    const recomputed = await recomputeDraft(tx, { poId: po.id, actorEmail, linePrices: plan.prices });

    await writeSupplierChangedHistory(tx, {
        poId: po.id, actorEmail, reason: note, version: { before: po.version, after: recomputed.version },
        supplier: {
            before: { id: oldName.id, slug: oldName.slug, name: oldName.name, category: derivePurchaseOrderCategory(oldLocked) },
            after: { id: newName.id, slug: newName.slug, name: newName.name, category: derivePurchaseOrderCategory(newLocked) },
        },
        currency: { before: po.currency, after: newSupplier.currency },
        lines: lines.map((line) => ({ slug: line.slug, unit_price_before: line.unit_price, unit_price_after: plan.prices.get(line.slug) ?? ZERO })),
        totals: {
            before: { subtotal_amount: po.subtotal_amount, total_amount: po.total_amount, supplier_payable_amount: po.supplier_payable_amount },
            after: { subtotal_amount: recomputed.totals.subtotalAmount, total_amount: recomputed.totals.totalAmount, supplier_payable_amount: recomputed.totals.supplierPayableAmount },
        },
    });
    // BR16: one event per unit of the allocations; a manual draft has none.
    const signOffIds = (await signOffIdsByPo(tx, [po.id])).get(po.id) ?? [];
    await writeUnitEvents(tx, actorEmail, [{
        eventType: "DRAFT_PO_SUPPLIER_CHANGED", signOffIds, poSlug: po.slug, poNumber: po.po_number, supplierName: newName.name, note: supplierChangedNote(oldName.name),
    }]);
    await assertWorkOrderSumsUnchanged(tx, locked.workOrderSums);
    facts.movedLineCount = lines.length;
    return { origin: { slug: po.slug, version: recomputed.version, line_count: lines.length }, target: null };
};

/* ---------------------------------- line move ---------------------------------- */

const totalsOf = (row: { subtotal_amount: Prisma.Decimal; total_amount: Prisma.Decimal; supplier_payable_amount: Prisma.Decimal }) =>
    ({ subtotal_amount: row.subtotal_amount, total_amount: row.total_amount, supplier_payable_amount: row.supplier_payable_amount });

/** BR19 (S4-1 BR11): a refusal of the one-active-PO rule is the cause `ONE_ACTIVE_PO_PER_MONTH` with the text of the rule. */
const assertOneActivePoPerMonth = async (tx: Db, itemIds: readonly string[], poDate: Date, targetId: string): Promise<void> => {
    try {
        await assertNoActivePoLineForItem(tx, itemIds, poDate, targetId);
    } catch (error) {
        if (error instanceof ValidationError) throw poActionBlocked([poActionBlocker("ONE_ACTIVE_PO_PER_MONTH")], error.message);
        throw error;
    }
};

/**
 * BR2, BR24, D11: moves the lines without a twin to the target and joins each line with a twin into it, in one batch per kind
 * (no statement per row). The join plans are the pure `planJoin` of the basis; the writes keep its order: deletes first, so a
 * joined twin row frees the (WO, line) pair before a moved row takes the line.
 */
const moveAndJoinLines = async (tx: Db, moved: readonly DraftLine[], target: TargetFacts | null, targetId: string, actorEmail: string): Promise<void> => {
    const pairs = moved.map((line) => ({ line, twin: target ? twinOf(line, target.lines) : undefined }));
    const plainIds = pairs.flatMap((pair) => (pair.twin ? [] : [pair.line.id]));
    const joinPairs = pairs.flatMap((pair) => (pair.twin ? [{ line: pair.line, twin: pair.twin }] : []));
    if (plainIds.length > 0) await tx.purchaseOrderItem.updateMany({ where: { id: { in: plainIds } }, data: { po_id: targetId } });
    if (joinPairs.length === 0) return;

    const rows = await tx.purchaseOrderItem.findMany({ where: { id: { in: joinPairs.flatMap((pair) => [pair.line.id, pair.twin.id]) } }, include: { allocations: true } });
    const byId = new Map(rows.map((row) => [row.id, row] as const));
    const plans = joinPairs.map((pair) => {
        const winner = byId.get(pair.twin.id);
        const other = byId.get(pair.line.id);
        if (!winner || !other) throw new NotFoundError("Baris Purchase Order tidak ditemukan");
        return { winner, other, plan: planJoin(winner, other) };
    });
    const deleteAllocationIds = plans.flatMap(({ plan }) => plan.deleteAllocationIds);
    if (deleteAllocationIds.length > 0) await tx.pOWorkOrderAllocation.deleteMany({ where: { id: { in: deleteAllocationIds } } });
    const allocationValues = plans.flatMap(({ winner, plan }) => plan.allocationWrites.map((write) =>
        Prisma.sql`(${write.id}::text, ${write.moveToWinner ? winner.id : null}::text, ${write.allocated_qty.toFixed(2)}::numeric, ${write.cancelled_qty.toFixed(2)}::numeric, ${write.cancelled_line_qty.toFixed(2)}::numeric)`));
    if (allocationValues.length > 0) {
        try {
            await tx.$executeRaw(Prisma.sql`
                UPDATE po_work_order_allocations AS a
                SET po_item_id = COALESCE(v.po_item_id, a.po_item_id), allocated_qty = v.allocated_qty, cancelled_qty = v.cancelled_qty,
                    cancelled_line_qty = v.cancelled_line_qty, updated_by = ${actorEmail}, updated_at = NOW() AT TIME ZONE 'UTC'
                FROM (VALUES ${Prisma.join(allocationValues)}) AS v(id, po_item_id, allocated_qty, cancelled_qty, cancelled_line_qty)
                WHERE a.id = v.id
            `);
        } catch (error) {
            throw mapRecommendationAllocationConflict(error);
        }
    }
    await tx.purchaseOrderItem.deleteMany({ where: { id: { in: plans.map(({ other }) => other.id) } } });
    const lineValues = plans.map(({ winner, plan }) =>
        Prisma.sql`(${winner.id}::text, ${plan.ordered_qty.toFixed()}::numeric, ${plan.cancelled_qty.toFixed()}::numeric, ${plan.manual_qty.toFixed()}::numeric, ${plan.manual_reason}::text, ${plan.manual_priority}::"RMWorkOrderPriority")`);
    await tx.$executeRaw(Prisma.sql`
        UPDATE purchase_order_items AS i
        SET ordered_qty = v.ordered_qty, cancelled_qty = v.cancelled_qty, manual_qty = v.manual_qty, manual_reason = v.manual_reason,
            manual_priority = v.manual_priority, updated_at = NOW() AT TIME ZONE 'UTC'
        FROM (VALUES ${Prisma.join(lineValues)}) AS v(id, ordered_qty, cancelled_qty, manual_qty, manual_reason, manual_priority)
        WHERE i.id = v.id
    `);
};

/**
 * BR19: every resulting draft passes the PO date rule of its own lines (`po-date-rule.ts`). One query reads the WO months of all
 * result drafts. The refusal keeps the text of the rule and names the draft.
 */
const assertResultPoDates = async (tx: Db, drafts: ReadonlyArray<{ id: string; label: string; poDate: Date }>): Promise<void> => {
    const allocations = await tx.pOWorkOrderAllocation.findMany({
        where: { po_item: { po_id: { in: drafts.map((draft) => draft.id) } } },
        select: { po_item: { select: { po_id: true } }, work_order: { select: { month: true, year: true } } },
    });
    for (const draft of drafts) {
        const months = allocations.filter((row) => row.po_item?.po_id === draft.id).map((row) => workOrderMonthKey(row.work_order.month, row.work_order.year));
        try {
            assertPurchaseOrderDateAllowed(months, draft.poDate);
        } catch (error) {
            if (error instanceof ValidationError) throw new ValidationError(`${draft.label}: ${error.message}`, error.details);
            throw error;
        }
    }
};

/**
 * BR2, BR12: moves a part of the lines to a new draft or to a compatible draft of the new supplier. The moved lines keep their
 * slugs, quantities, allocations (with sign-off and Priority), and notes; a line that meets a twin joins it (BR24). The origin and the
 * target each get a `SUPPLIER_CHANGED` row. The caller holds the key row of the action transaction.
 */
const applyLineMove = async (
    tx: Db,
    slug: string,
    body: RequestSupplierChangeDTO,
    note: string,
    actor: RequestUser,
    actorEmail: string,
    facts: LogFacts,
): Promise<StoredResult> => {
    const request = body.target ?? { kind: "NEW" as const };
    if (request.kind === "EXISTING" && request.slug === slug) throw fieldError("target", SAME_DRAFT_MESSAGE);
    const supplierRef = await tx.supplier.findUnique({ where: { slug: body.supplier_slug }, select: { id: true } });
    if (!supplierRef) throw new NotFoundError("Supplier tidak ditemukan");

    // The target draft joins the lock set: its row, its items, and the WOs of its allocations (N6).
    const locked = await lockDraftActionResources(tx, {
        actor,
        drafts: [{ slug, expectedVersion: body.expected_version }, ...(request.kind === "EXISTING" ? [{ slug: request.slug, expectedVersion: request.expected_version }] : [])],
        extraSupplierIds: [supplierRef.id],
    });
    const po = locked.purchaseOrders.find((row) => row.slug === slug);
    const targetPo = request.kind === "EXISTING" ? locked.purchaseOrders.find((row) => row.slug === request.slug) : undefined;
    const newLocked = locked.suppliers.find((row) => row.id === supplierRef.id);
    if (!po || !newLocked || (request.kind === "EXISTING" && !targetPo)) throw new NotFoundError("Purchase Order tidak ditemukan");
    assertPurchaseOrderPermission(actor, newLocked, "write");
    if (newLocked.id === po.supplier_id) throw fieldError("supplier_slug", SAME_SUPPLIER_MESSAGE);
    await assertDraftPaymentTermsMutable(tx, po.id);

    const names = new Map((await tx.supplier.findMany({ where: { id: { in: [po.supplier_id, newLocked.id] } }, select: { id: true, slug: true, name: true } })).map((row) => [row.id, row] as const));
    const oldLocked = locked.suppliers.find((row) => row.id === po.supplier_id);
    const oldName = names.get(po.supplier_id);
    const newName = names.get(newLocked.id);
    if (!oldLocked || !oldName || !newName) throw new NotFoundError("Supplier tidak ditemukan");
    const newSupplier: SupplierFacts = { ...newLocked, name: newName.name };
    facts.oldSupplierSlug = oldName.slug;

    const allLines = await loadLines(tx, po.id);
    const moved = namedLines(body.line_slugs, allLines);
    if (moved.length === allLines.length) throw staleVersion(po.slug);
    const plan = planPrices({ slug: po.slug, label: po.po_number ?? po.slug }, moved, newSupplier, await loadLinks(tx, newSupplier.id, moved));
    const target: TargetFacts | null = targetPo
        ? {
            id: targetPo.id, slug: targetPo.slug, label: targetPo.po_number ?? targetPo.slug, version: targetPo.version, status: targetPo.status, supplier_id: targetPo.supplier_id,
            supplier_category: locked.suppliers.find((row) => row.id === targetPo.supplier_id) ?? newLocked,
            currency: targetPo.currency, exchange_rate: targetPo.exchange_rate, total_amount: targetPo.total_amount,
            hasPaidTerm: (await tx.purchaseOrderPaymentTerm.findFirst({ where: { po_id: targetPo.id, status: "PAID" }, select: { id: true } })) !== null,
            lines: await loadLines(tx, targetPo.id),
        }
        : null;
    // AB8 answers 409 at once; every other cause of BR5, BR7, and BR22 refuses together (BR20).
    if (target) assertNoAllocationMix(moved, target.lines);
    const { blockers } = partitionBlockers([...plan.rows, ...(target ? planTarget(moved, newSupplier, target) : [])]);
    if (blockers.length > 0) assertNoRefusingBlockers(blockers, refusalMessage(blockers));

    // The target: a new draft copies the origin header except supplier, currency, rate, and charges (flow.md → Supplier change).
    let targetId: string;
    let targetSlug: string;
    if (target) {
        targetId = target.id;
        targetSlug = target.slug;
    } else {
        const { rate, date } = await resolveRate(tx, po, newSupplier.currency);
        const header = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { no_additional_charges: true, vat_exempt: true } });
        targetId = randomUUID();
        targetSlug = makeSlug("po");
        await tx.purchaseOrder.create({
            data: {
                id: targetId, slug: targetSlug, supplier_id: newSupplier.id, destination_warehouse_id: po.destination_warehouse_id, source: "MANUAL", status: "DRAFT",
                currency: newSupplier.currency, exchange_rate: rate, exchange_rate_date: date, version: 1, po_date: po.po_date, expected_delivery_date: po.expected_delivery_date,
                notes: po.notes, total_amount: 0, total_amount_idr: 0, subtotal_amount: 0, subtotal_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
                no_additional_charges: header.no_additional_charges, vat_exempt: header.vat_exempt, created_by: actorEmail, updated_by: actorEmail,
            },
        });
        // The terms keep their percents and due dates; the amounts follow in `recomputeDraft`.
        const terms = await tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
        if (terms.length > 0) {
            await tx.purchaseOrderPaymentTerm.createMany({
                data: terms.map((term) => ({ slug: makeSlug("pot"), po_id: targetId, percent_of_total: term.percent_of_total, due_date: term.due_date, amount: 0, amount_idr: 0, sort_order: term.sort_order })),
            });
        }
    }

    // The lines move with their allocations; a line with a twin joins it, and the line of the target survives (BR24).
    await moveAndJoinLines(tx, moved, target, targetId, actorEmail);
    const originAfter = await recomputeDraft(tx, { poId: po.id, actorEmail });
    const recomputedTarget = await recomputeDraft(tx, { poId: targetId, actorEmail, linePrices: plan.prices });
    // A new draft starts at version 1 (PU1). The column refuses 0 (`purchase_orders_version_check`) and `recomputeDraft` (basis)
    // always bumps once, so the new row goes back to 1 in the same transaction.
    const targetAfter = target ? recomputedTarget : { ...recomputedTarget, version: 1 };
    if (!target) await tx.purchaseOrder.update({ where: { id: targetId }, data: { version: 1 } });

    // BR19: the PO date rule of the origin and of the target, before the other save rules (as in `po.service.ts`).
    await assertResultPoDates(tx, [
        { id: po.id, label: po.po_number ?? po.slug, poDate: po.po_date },
        { id: targetId, label: targetPo ? (targetPo.po_number ?? targetPo.slug) : NEW_DRAFT_LABEL, poDate: targetPo ? targetPo.po_date : po.po_date },
    ]);
    // BR19: a non-MANUAL target keeps the one-active-PO rule; a line with a Recommendation allocation is outside it (BR26).
    if (targetAfter.source !== "MANUAL") {
        const itemIds = moved.flatMap((line) => (line.item_id !== null && !line.allocations.some(isRecommendation) ? [line.item_id] : []));
        await assertOneActivePoPerMonth(tx, itemIds, po.po_date, targetId);
    }

    const supplier = {
        before: { id: oldName.id, slug: oldName.slug, name: oldName.name, category: derivePurchaseOrderCategory(oldLocked) },
        after: { id: newName.id, slug: newName.slug, name: newName.name, category: derivePurchaseOrderCategory(newLocked) },
    };
    const movedLines = moved.map((line) => ({ line_slug: line.slug, item_name: line.rm_name_snapshot, ordered_qty: line.ordered_qty }));
    await writeSupplierChangedHistory(tx, {
        poId: po.id, actorEmail, reason: note, version: { before: po.version, after: originAfter.version }, supplier,
        currency: { before: po.currency, after: po.currency },
        lines: moved.map((line) => ({ slug: line.slug, unit_price_before: line.unit_price, unit_price_after: null })),
        totals: { before: totalsOf(po), after: { subtotal_amount: originAfter.totals.subtotalAmount, total_amount: originAfter.totals.totalAmount, supplier_payable_amount: originAfter.totals.supplierPayableAmount } },
        moved: { lines: movedLines, to: targetSlug, from: null },
    });
    await writeSupplierChangedHistory(tx, {
        poId: targetId, actorEmail, reason: note, version: { before: targetPo?.version ?? 0, after: targetAfter.version }, supplier,
        currency: { before: po.currency, after: newSupplier.currency },
        lines: moved.map((line) => ({ slug: line.slug, unit_price_before: null, unit_price_after: plan.prices.get(line.slug) ?? ZERO })),
        totals: {
            before: targetPo ? totalsOf(targetPo) : { subtotal_amount: ZERO, total_amount: ZERO, supplier_payable_amount: ZERO },
            after: { subtotal_amount: targetAfter.totals.subtotalAmount, total_amount: targetAfter.totals.totalAmount, supplier_payable_amount: targetAfter.totals.supplierPayableAmount },
        },
        moved: { lines: movedLines, to: null, from: po.slug },
    });
    // BR16: one event per unit of the moved allocations, on the draft that now holds them; a new draft adds DRAFT_PO_CREATED.
    const signOffIds = [...new Set(moved.flatMap((line) => line.allocations.flatMap((allocation) => (allocation.recommendation_sign_off_id === null ? [] : [allocation.recommendation_sign_off_id]))))];
    const copy = { signOffIds, poSlug: targetSlug, poNumber: targetPo?.po_number ?? null, supplierName: newName.name };
    await writeUnitEvents(tx, actorEmail, [
        { ...copy, eventType: "DRAFT_PO_SUPPLIER_CHANGED", note: supplierChangedNote(oldName.name) },
        ...(target ? [] : [{ ...copy, eventType: "DRAFT_PO_CREATED" as const, note: null }]),
    ]);
    await assertWorkOrderSumsUnchanged(tx, locked.workOrderSums);
    facts.movedLineCount = moved.length;
    return {
        origin: { slug: po.slug, version: originAfter.version, line_count: allLines.length - moved.length },
        target: { slug: targetSlug, version: targetAfter.version, created: target === null },
    };
};

const StoredResultSchema = ResponseSupplierChangeSchema.omit({ replayed: true });

/**
 * BR1: changes the supplier of the whole draft. The key lookup comes first and a replay returns the first result (BR18, S11).
 * The caller writes the activity log after the commit, only when `replayed` is false.
 */
export const changeSupplierLogged = async (
    slug: string,
    body: RequestSupplierChangeDTO,
    actor: RequestUser,
    actorEmail: string,
): Promise<{ result: ResponseSupplierChangeDTO; facts: SupplierChangeLogFacts }> => {
    const facts: LogFacts = { oldSupplierSlug: null, movedLineCount: 0 };
    const note = assertNote(body.note);
    const request = poActionRequestKey({ action: "supplier-change", actorId: actor.id, idempotencyKey: body.idempotency_key, request: body });
    const outcome = await runPoAction<StoredResult>(prisma, {
        request,
        parse: (stored) => StoredResultSchema.parse(stored),
        run: async (tx) => {
            // The path comes first: a request that names every line is the whole-draft change (BR1). The lock step checks again.
            const lineCount = await tx.purchaseOrderItem.count({ where: { po: { slug } } });
            const whole = body.line_slugs === null || body.line_slugs === undefined || body.line_slugs.length === lineCount;
            return whole ? applyWholeDraftChange(tx, slug, body, note, actor, actorEmail, facts) : applyLineMove(tx, slug, body, note, actor, actorEmail, facts);
        },
    });
    return { result: { ...outcome.result, replayed: outcome.replayed }, facts };
};

/** The result only; the controller uses `changeSupplierLogged` for the activity log text. */
export const changeSupplier = async (slug: string, body: RequestSupplierChangeDTO, actor: RequestUser, actorEmail: string): Promise<ResponseSupplierChangeDTO> =>
    (await changeSupplierLogged(slug, body, actor, actorEmail)).result;
