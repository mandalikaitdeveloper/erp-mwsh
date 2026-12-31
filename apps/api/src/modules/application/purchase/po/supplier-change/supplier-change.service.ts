import { randomUUID } from "node:crypto";
import { Prisma, type SupplierCurrency } from "@prisma/client";
import type { z } from "zod";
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
import { assertNoRefusingBlockers, partitionBlockers, poActionBlocked, poActionBlocker } from "../draft-action/draft-action.blockers.shared.js";
import { createDraftCopies, type NewDraft } from "../draft-action/draft-action.create.shared.js";
import {
    draftMovedNote,
    draftSplitNote,
    signOffIdsByPo,
    supplierChangedNote,
    writeDraftMovedHistory,
    writeDraftSplitHistory,
    writeSupplierChangedHistory,
    writeUnitEvents,
} from "../draft-action/draft-action.history.shared.js";
import { planJoin, planPartMove, recomputeDraft, writeLineJoins, writePartMoves, type RecomputedDraft } from "../draft-action/draft-action.lines.shared.js";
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
import {
    assertNoAllocationMix,
    isRecommendation,
    moveCurrency,
    namedLines,
    originLinesAfter,
    planChange,
    planLineSelect,
    planTarget,
    ratioOf,
    resolveMoves,
    targetResultInputs,
    twinOf,
    type ChangePlan,
    type DraftLine,
    type LinkRow,
    type PlannedMove,
    type SupplierFacts,
    type TargetFacts,
} from "./supplier-change.plan.shared.js";

// Supplier change of a draft PO: the supplier options, the preview, and the whole-draft write (README BR1, BR3–BR6, BR15–BR18,
// BR21; plan N5, N6; docs/modules/purchase/draft-flexibility/flow.md → Supplier change). The write runs the shared draft action
// core: the key row, the lock steps 1–7, the checks, the writes, the history row, the unit events, and the WO sum guard.
// A change of a part of the lines (BR2) is the line move: the lines go to a new draft of the new supplier or to a compatible draft
// that the user picks (BR7, BR22, BR24). The move of every line is the whole-draft change (BR1). A request with `lines` moves a
// quantity per line, also with the current supplier (docs/modules/purchase/draft-move-panel/flow.md).

type Db = Prisma.TransactionClient;
type SupplierOptionsQuery = z.output<typeof QuerySupplierOptionsSchema>;
type StoredResult = Omit<ResponseSupplierChangeDTO, "replayed">;
/** What the activity log text needs and the stored result lacks; set inside the action transaction. A replay leaves it empty. */
type LogFacts = { oldSupplierSlug: string | null; movedLineCount: number; keepsSupplier: boolean };
export type SupplierChangeLogFacts = LogFacts;

const NOT_DRAFT_MESSAGE = "Hanya draft yang dapat diganti";
const SAME_SUPPLIER_MESSAGE = "Pilih supplier lain";
const INACTIVE_MESSAGE = "Supplier tidak aktif";
const NOTE_MESSAGE = "Catatan perubahan supplier wajib diisi (1–500 karakter)";
const SAME_DRAFT_MESSAGE = "Draft tujuan harus berbeda dari draft asal";
const NEW_DRAFT_LABEL = "Draft baru";
/** S22: at most 5 links per item (`item-supplier.schema.ts:8`) × 100 lines. */
const OPTION_LINKS_MAX = 500;
/** S22: the preview offers at most this many drafts of the new supplier. */
const TARGETS_MAX = 50;
const ZERO = new Prisma.Decimal(0);

const fieldError = (path: string, message: string, statusCode = 400): ValidationError =>
    new ValidationError(message, [{ path: [path], message }], statusCode);

/** BR17: the same refusal as the lock step (`draft-action.locks.shared.ts`), for the preview. */
const staleVersion = (slug: string): ConflictError =>
    new ConflictError("Versi Purchase Order sudah berubah; muat ulang data", "STALE_PURCHASE_ORDER_VERSION", { slugs: [slug] });

/* ----------------------------------- reads ----------------------------------- */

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
    po_date: Date;
    supplier_id: number;
    subtotal_amount: Prisma.Decimal;
    total_amount: Prisma.Decimal;
    supplier_payable_amount: Prisma.Decimal;
};

const draftSelect = {
    id: true, slug: true, po_number: true, version: true, status: true, currency: true, exchange_rate: true, exchange_rate_date: true, po_date: true, supplier_id: true,
    subtotal_amount: true, total_amount: true, supplier_payable_amount: true,
    supplier: { select: supplierSelect },
} as const;

/** The lines of several drafts in one statement (D09), grouped by draft id, each group in slug order. */
const loadLinesOf = async (db: Db, poIds: readonly string[]): Promise<Map<string, DraftLine[]>> => {
    const rows = await db.purchaseOrderItem.findMany({ where: { po_id: { in: [...poIds] } }, orderBy: { slug: "asc" }, select: planLineSelect });
    const byPo = new Map<string, DraftLine[]>();
    for (const row of rows) {
        const group = byPo.get(row.po_id) ?? [];
        group.push(row);
        byPo.set(row.po_id, group);
    }
    return byPo;
};

const loadLines = async (db: Db, poId: string): Promise<DraftLine[]> => (await loadLinesOf(db, [poId])).get(poId) ?? [];

/** The links of one supplier to the items of the lines, by item id. */
const loadLinks = async (db: Db, supplierId: number, lines: readonly DraftLine[]): Promise<Map<string, LinkRow>> => {
    const itemIds = [...new Set(lines.flatMap((line) => (line.item_id === null ? [] : [line.item_id])))];
    if (itemIds.length === 0) return new Map();
    const rows = await db.itemSupplier.findMany({ where: { supplier_id: supplierId, item_id: { in: itemIds } }, select: { item_id: true, unit_price: true, currency: true, min_buy: true } });
    return new Map(rows.map((row) => [row.item_id, row] as const));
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

const loadTargets = async (db: Db, where: Prisma.PurchaseOrderWhereInput, take: number): Promise<TargetFacts[]> => {
    const rows = await db.purchaseOrder.findMany({
        where, orderBy: [{ created_at: "desc" }, { id: "asc" }], take,
        select: {
            id: true, slug: true, po_number: true, version: true, status: true, supplier_id: true, currency: true, exchange_rate: true, po_date: true, total_amount: true,
            payment_terms: { where: { status: "PAID" }, select: { id: true }, take: 1 },
            supplier: { select: { source: true, is_fragrance: true } },
        },
    });
    const lines = await loadLinesOf(db, rows.map((row) => row.id));
    return rows.map((row) => ({
        supplier_category: row.supplier,
        id: row.id, slug: row.slug, label: row.po_number ?? row.slug, version: row.version, status: row.status, supplier_id: row.supplier_id, currency: row.currency,
        po_date: row.po_date, exchange_rate: row.exchange_rate, total_amount: row.total_amount, hasPaidTerm: row.payment_terms.length > 0, lines: lines.get(row.id) ?? [],
    }));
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
    const keepsSupplier = supplier.id === po.supplier_id;
    // draft-move-panel BR5: only a request with a quantity per line may keep the supplier.
    if (keepsSupplier && body.lines === undefined) throw fieldError("supplier_slug", SAME_SUPPLIER_MESSAGE);
    // S05, BR6: the preview needs the same `:write` keys as the write; it must not show drafts of a category that the actor cannot change.
    assertPurchaseOrderPermission(actor, supplier, "write");

    const allLines = await loadLines(prisma, po.id);
    const resolved = resolveMoves(body, allLines, keepsSupplier);
    const moved = resolved.moves.map((move) => move.part);
    const links = await loadLinks(prisma, supplier.id, moved);
    const label = po.po_number ?? po.slug;
    const currency = moveCurrency(po.currency, supplier, keepsSupplier);
    const planFor = (target: TargetFacts | null) => planChange({
        draft: { slug: po.slug, label, currency: po.currency, po_date: po.po_date }, lines: allLines, resolved, supplier, keepsSupplier, links, target, byQuantity: body.lines !== undefined,
    });
    const { rate } = await resolveRate(prisma, po, currency);
    const chargeRows = await prisma.purchaseOrderCharge.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
    const movedLines = (prices: ReadonlyMap<string, Prisma.Decimal>, targetRate: Prisma.Decimal) => resolved.moves.map(({ line, part }) => {
        const price = prices.get(line.slug) ?? ZERO;
        return {
            line_slug: line.slug, item_name: line.rm_name_snapshot, ordered_qty: toNumber(part.ordered_qty), unit_price_before: toUnitPriceNumber(line.unit_price),
            unit_price_after: price.greaterThan(0) ? toUnitPriceNumber(price) : null, line_total_after: toMoneyNumber(lineSnapshot(part.ordered_qty, price, targetRate).line_total),
            work_order_ids: [...new Set(part.allocations.map((allocation) => allocation.work_order_id))].sort((left, right) => left - right),
            priority: linePriority(part),
        };
    });
    const withApproval = (rows: readonly PoActionBlockerDTO[]) => partitionBlockers(po.status === "PENDING_APPROVAL" ? [...rows, poActionBlocker("IN_APPROVAL")] : rows);

    if (resolved.kind === "WHOLE") {
        // BR1: the whole draft.
        const plan = planFor(null);
        const totals = calculatePurchaseOrderTotals(
            moved.map((line) => ({ orderedQty: line.ordered_qty, unitPrice: plan.prices.get(line.slug) ?? line.unit_price })), rate, chargeInputsFromRows(chargeRows),
        );
        assertPurchaseTotalsWithinBounds(totals);
        const { blockers, warnings } = withApproval(plan.rows);
        return {
            drafts: [{
                slug: po.slug, label, version: po.version, total_before: toMoneyNumber(po.total_amount), total_after: toMoneyNumber(totals.totalAmount),
                category_before: derivePurchaseOrderCategory(po.supplier), category_after: derivePurchaseOrderCategory(supplier), currency_after: supplier.currency,
            }],
            lines: movedLines(plan.prices, rate),
            targets: [],
            blockers,
            warnings,
        };
    }

    // BR2: a part of the lines. The origin keeps the rest; the target is a new draft or a draft that the user picked.
    const originTotals = calculatePurchaseOrderTotals(
        originLinesAfter(allLines, resolved).map((line) => ({ orderedQty: line.ordered_qty, unitPrice: line.unit_price })), po.exchange_rate, chargeInputsFromRows(chargeRows),
    );
    assertPurchaseTotalsWithinBounds(originTotals);
    const candidates = await loadTargets(prisma, { supplier_id: supplier.id, status: "DRAFT", currency, id: { not: po.id } }, TARGETS_MAX);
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
    const plan = planFor(chosen);
    const targetRate = chosen ? chosen.exchange_rate : rate;
    // A new draft of the current supplier copies the charges of the origin, as a split does; a new draft of another supplier has none.
    const newDraftCharges = keepsSupplier ? chargeInputsFromRows(chargeRows) : [];
    const targetCharges = chosen ? chargeInputsFromRows(await prisma.purchaseOrderCharge.findMany({ where: { po_id: chosen.id }, orderBy: { sort_order: "asc" } })) : newDraftCharges;
    const targetTotals = calculatePurchaseOrderTotals(targetResultInputs(chosen?.lines ?? [], moved, plan.prices), targetRate, targetCharges);
    assertPurchaseTotalsWithinBounds(targetTotals);
    const { blockers, warnings } = withApproval(plan.rows);
    const category = derivePurchaseOrderCategory(supplier);
    return {
        drafts: [
            {
                slug: po.slug, label, version: po.version, total_before: toMoneyNumber(po.total_amount), total_after: toMoneyNumber(originTotals.totalAmount),
                category_before: derivePurchaseOrderCategory(po.supplier), category_after: derivePurchaseOrderCategory(po.supplier), currency_after: po.currency,
            },
            chosen
                ? { slug: chosen.slug, label: chosen.label, version: chosen.version, total_before: toMoneyNumber(chosen.total_amount), total_after: toMoneyNumber(targetTotals.totalAmount), category_before: category, category_after: category, currency_after: currency }
                : { slug: null, label: NEW_DRAFT_LABEL, version: null, total_before: null, total_after: toMoneyNumber(targetTotals.totalAmount), category_before: null, category_after: category, currency_after: currency },
        ],
        lines: movedLines(plan.prices, targetRate),
        targets: candidates.map((row) => ({
            slug: row.slug, label: row.label, version: row.version, blocked_cause: planTarget(moved, { supplierId: supplier.id, currency }, row)[0]?.cause ?? null,
        })),
        blockers,
        warnings,
    };
};

/* ------------------------------------ write ------------------------------------ */

const totalsOf = (row: { subtotal_amount: Prisma.Decimal; total_amount: Prisma.Decimal; supplier_payable_amount: Prisma.Decimal }) =>
    ({ subtotal_amount: row.subtotal_amount, total_amount: row.total_amount, supplier_payable_amount: row.supplier_payable_amount });
const recomputedTotals = ({ totals }: RecomputedDraft) =>
    ({ subtotal_amount: totals.subtotalAmount, total_amount: totals.totalAmount, supplier_payable_amount: totals.supplierPayableAmount });

/**
 * The start of every write, after the key row: the lock steps 1–7, the permission of both categories, and the moves from the
 * locked lines. The destination draft joins the lock set when the request may use it: its row, its items, and the WOs of its allocations (N6).
 */
const lockChange = async (tx: Db, slug: string, body: RequestSupplierChangeDTO, withTarget: boolean, actor: RequestUser, facts: LogFacts) => {
    const request = withTarget && body.target?.kind === "EXISTING" ? body.target : null;
    if (request?.slug === slug) throw fieldError("target", SAME_DRAFT_MESSAGE);
    // The id of the new supplier is read without a lock; the lock step 3 takes the row and the checks read the locked row.
    const supplierRef = await tx.supplier.findUnique({ where: { slug: body.supplier_slug }, select: { id: true } });
    if (!supplierRef) throw new NotFoundError("Supplier tidak ditemukan");
    // S05 (AB4): as in the preview, a destination of a category without the `:write` key is as good as missing. The lock step would say 403.
    if (request) {
        const owner = await tx.purchaseOrder.findUnique({ where: { slug: request.slug }, select: { supplier: { select: { source: true, is_fragrance: true } } } });
        if (!owner || !purchaseOrderCategoriesForAction(actor, "write").includes(derivePurchaseOrderCategory(owner.supplier))) throw new NotFoundError("Purchase Order tujuan tidak ditemukan");
    }
    const locked = await lockDraftActionResources(tx, {
        actor,
        drafts: [{ slug, expectedVersion: body.expected_version }, ...(request ? [{ slug: request.slug, expectedVersion: request.expected_version }] : [])],
        extraSupplierIds: [supplierRef.id],
    });
    const po = locked.purchaseOrders.find((row) => row.slug === slug);
    const targetPo = request ? locked.purchaseOrders.find((row) => row.slug === request.slug) : undefined;
    const newLocked = locked.suppliers.find((row) => row.id === supplierRef.id);
    if (!po || !newLocked || (request && !targetPo)) throw new NotFoundError("Purchase Order tidak ditemukan");
    // BR6: `:write` of the new category too. The category is stable: the shared SUPPLIER_CATEGORY lock is held.
    assertPurchaseOrderPermission(actor, newLocked, "write");
    const keepsSupplier = newLocked.id === po.supplier_id;
    // draft-move-panel BR5: only a request with a quantity per line may keep the supplier.
    if (keepsSupplier && body.lines === undefined) throw fieldError("supplier_slug", SAME_SUPPLIER_MESSAGE);
    // BR11, AB7: the note of a supplier change is required. A move with the current supplier may have none.
    const note = keepsSupplier ? body.note.trim() : assertNote(body.note);
    await assertDraftPaymentTermsMutable(tx, po.id);

    const names = new Map((await tx.supplier.findMany({ where: { id: { in: [po.supplier_id, newLocked.id] } }, select: { id: true, slug: true, name: true } })).map((row) => [row.id, row] as const));
    const oldLocked = locked.suppliers.find((row) => row.id === po.supplier_id);
    const oldName = names.get(po.supplier_id);
    const newName = names.get(newLocked.id);
    if (!oldLocked || !oldName || !newName) throw new NotFoundError("Supplier tidak ditemukan");
    const supplier: SupplierFacts = { ...newLocked, name: newName.name };
    facts.oldSupplierSlug = oldName.slug;
    facts.keepsSupplier = keepsSupplier;

    const lines = await loadLines(tx, po.id);
    return {
        locked, po, targetPo, supplier, oldName, note, keepsSupplier, lines, resolved: resolveMoves(body, lines, keepsSupplier), byQuantity: body.lines !== undefined,
        historySupplier: {
            before: { id: oldName.id, slug: oldName.slug, name: oldName.name, category: derivePurchaseOrderCategory(oldLocked) },
            after: { id: newName.id, slug: newName.slug, name: newName.name, category: derivePurchaseOrderCategory(newLocked) },
        },
    };
};
type LockedChange = Awaited<ReturnType<typeof lockChange>>;

/** The plan under the locks. BR5, BR20: every refusing cause at once; a warning never refuses. */
const planLockedChange = async (tx: Db, change: LockedChange, target: TargetFacts | null): Promise<ChangePlan> => {
    const { po, lines, resolved, supplier, keepsSupplier, byQuantity } = change;
    const plan = planChange({
        draft: { slug: po.slug, label: po.po_number ?? po.slug, currency: po.currency, po_date: po.po_date }, lines, resolved, supplier, keepsSupplier,
        links: await loadLinks(tx, supplier.id, resolved.moves.map((move) => move.part)), target, byQuantity,
    });
    const { blockers } = partitionBlockers(plan.rows);
    if (blockers.length > 0) assertNoRefusingBlockers(blockers, refusalMessage(blockers) ?? plan.message);
    return plan;
};

/** BR1, BR8: the whole-draft change. The draft keeps its slug, lines, allocations, and history; supplier, currency, and rate follow the new supplier. */
const applyWholeDraftChange = async (tx: Db, change: LockedChange, actorEmail: string, facts: LogFacts): Promise<StoredResult> => {
    const { locked, po, supplier, oldName, note, lines, historySupplier } = change;
    const plan = await planLockedChange(tx, change, null);
    const { rate, date } = await resolveRate(tx, po, supplier.currency);
    await tx.purchaseOrder.update({
        where: { id: po.id },
        data: { supplier_id: supplier.id, currency: supplier.currency, exchange_rate: rate, exchange_rate_date: date },
    });
    const recomputed = await recomputeDraft(tx, { poId: po.id, actorEmail, linePrices: plan.prices });

    await writeSupplierChangedHistory(tx, {
        poId: po.id, actorEmail, reason: note, version: { before: po.version, after: recomputed.version }, supplier: historySupplier,
        currency: { before: po.currency, after: supplier.currency },
        lines: lines.map((line) => ({ slug: line.slug, unit_price_before: line.unit_price, unit_price_after: plan.prices.get(line.slug) ?? ZERO })),
        totals: { before: totalsOf(po), after: recomputedTotals(recomputed) },
    });
    // BR16: one event per unit of the allocations; a manual draft has none.
    const signOffIds = (await signOffIdsByPo(tx, [po.id])).get(po.id) ?? [];
    await writeUnitEvents(tx, actorEmail, [{
        eventType: "DRAFT_PO_SUPPLIER_CHANGED", signOffIds, poSlug: po.slug, poNumber: po.po_number, supplierName: supplier.name, note: supplierChangedNote(oldName.name),
    }]);
    await assertWorkOrderSumsUnchanged(tx, locked.workOrderSums);
    facts.movedLineCount = lines.length;
    return { origin: { slug: po.slug, version: recomputed.version, line_count: lines.length }, target: null };
};

/* ---------------------------------- line move ---------------------------------- */

/** BR19 (S4-1 BR11): a refusal of the one-active-PO rule is the cause `ONE_ACTIVE_PO_PER_MONTH` with the text of the rule. */
const assertOneActivePoPerMonth = async (tx: Db, itemIds: readonly string[], poDate: Date, targetId: string): Promise<void> => {
    try {
        await assertNoActivePoLineForItem(tx, itemIds, poDate, targetId);
    } catch (error) {
        if (error instanceof ValidationError) throw poActionBlocked([poActionBlocker("ONE_ACTIVE_PO_PER_MONTH", { details: { message: error.message } })], error.message);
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
    await writeLineJoins(tx, plans.map(({ winner, other, plan }) => ({ winnerId: winner.id, otherId: other.id, plan })), actorEmail);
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
 * The new destination of a move (draft-move-panel flow.md → New destination draft). With the current supplier it is a copy of the
 * origin header with its charges, as in a split. With another supplier it copies the header except supplier, currency, rate, and charges.
 */
const createDestination = async (tx: Db, change: LockedChange, actorEmail: string): Promise<NewDraft> => {
    const { po, supplier } = change;
    const draft: NewDraft = { id: randomUUID(), slug: makeSlug("po") };
    if (change.keepsSupplier) {
        await createDraftCopies(tx, po, [draft], actorEmail);
        return draft;
    }
    const { rate, date } = await resolveRate(tx, po, supplier.currency);
    const header = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { no_additional_charges: true, vat_exempt: true } });
    await tx.purchaseOrder.create({
        data: {
            id: draft.id, slug: draft.slug, supplier_id: supplier.id, destination_warehouse_id: po.destination_warehouse_id, source: "MANUAL", status: "DRAFT",
            currency: supplier.currency, exchange_rate: rate, exchange_rate_date: date, version: 1, po_date: po.po_date, expected_delivery_date: po.expected_delivery_date,
            notes: po.notes, total_amount: 0, total_amount_idr: 0, subtotal_amount: 0, subtotal_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
            no_additional_charges: header.no_additional_charges, vat_exempt: header.vat_exempt, created_by: actorEmail, updated_by: actorEmail,
        },
    });
    // The terms keep their percents and due dates; the amounts follow in `recomputeDraft`.
    const terms = await tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
    if (terms.length > 0) {
        await tx.purchaseOrderPaymentTerm.createMany({
            data: terms.map((term) => ({ slug: makeSlug("pot"), po_id: draft.id, percent_of_total: term.percent_of_total, due_date: term.due_date, amount: 0, amount_idr: 0, sort_order: term.sort_order })),
        });
    }
    return draft;
};

/** A move as it lands: the slug of its line on the destination, and the line that it joins there. */
type LandedMove = PlannedMove & { slug: string; twin: DraftLine | undefined };

/** Writes the lines: whole lines move or join their twin; a part leaves its line for a new line or for the twin (flow.md → Writes of one line). */
const writeMoves = async (tx: Db, landed: readonly LandedMove[], target: TargetFacts | null, targetId: string, actorEmail: string): Promise<void> => {
    await moveAndJoinLines(tx, landed.filter((move) => move.rest === null).map((move) => move.line), target, targetId, actorEmail);
    await writePartMoves(tx, {
        toPoId: targetId, actorEmail,
        moves: landed.filter((move) => move.rest !== null)
            .map(({ line, part, slug, twin }) => ({ lineId: line.id, newSlug: slug, plan: planPartMove(line, ratioOf(line), part.ordered_qty, twin ?? null) })),
    });
};

/**
 * BR19, BR13: a non-MANUAL destination keeps the one-active-PO rule; a line with a Recommendation allocation is outside it (BR26). A
 * destination that was MANUAL, or is new, meets the rule now for all its lines. Any other destination met it before for its own lines.
 */
const assertDestinationItems = async (tx: Db, landed: readonly LandedMove[], destination: { id: string; poDate: Date; wasUnderRule: boolean }): Promise<void> => {
    const rows = await tx.purchaseOrderItem.findMany({
        where: { po_id: destination.id, item_id: { not: null }, allocations: { none: { recommendation_sign_off_id: { not: null } } } }, select: { item_id: true },
    });
    const movedIds = new Set(landed.map((move) => move.line.item_id));
    const itemIds = rows.flatMap((row) => (row.item_id !== null && (!destination.wasUnderRule || movedIds.has(row.item_id)) ? [row.item_id] : []));
    await assertOneActivePoPerMonth(tx, itemIds, destination.poDate, destination.id);
};

type MoveResult = { slug: string; id: string; poNumber: string | null; after: RecomputedDraft };

/** The history rows of both drafts (flow.md → History rows and unit events). */
const writeMoveHistory = async (tx: Db, change: LockedChange, landed: readonly LandedMove[], prices: ReadonlyMap<string, Prisma.Decimal>, originAfter: RecomputedDraft, destination: MoveResult, actorEmail: string): Promise<void> => {
    const { po, targetPo, supplier, note, historySupplier } = change;
    const priceOf = (line: DraftLine): Prisma.Decimal => prices.get(line.slug) ?? ZERO;
    const originVersion = { before: po.version, after: originAfter.version };
    if (change.keepsSupplier) {
        const origin = {
            poId: po.id, slug: po.slug, version: originVersion,
            lines: landed.map(({ line, rest }) => ({ slug: line.slug, ordered_qty_before: line.ordered_qty, ordered_qty_after: rest?.ordered_qty ?? ZERO })),
        };
        if (targetPo) {
            await writeDraftMovedHistory(tx, {
                actorEmail, reason: note, origin,
                destination: {
                    poId: destination.id, slug: destination.slug, version: { before: targetPo.version, after: destination.after.version },
                    lines: landed.map(({ line, part, slug, twin }) => ({
                        slug, ordered_qty_before: twin?.ordered_qty ?? null, ordered_qty_after: part.ordered_qty.plus(twin?.ordered_qty ?? ZERO), unit_price: priceOf(line), origin_slug: line.slug,
                    })),
                },
            });
            return;
        }
        await writeDraftSplitHistory(tx, {
            actorEmail, reason: note, origin: { ...origin, splitTo: [{ slug: destination.slug }] },
            created: [{
                poId: destination.id, version: destination.after.version, splitFrom: { slug: po.slug, po_label: po.po_number ?? po.slug },
                lines: landed.map(({ line, part, slug }) => ({ slug, ordered_qty: part.ordered_qty, unit_price: priceOf(line), origin_slug: line.slug })),
            }],
        });
        return;
    }
    // The rows name each line by its origin slug; `moved_lines` holds the moved quantity.
    const movedLines = landed.map(({ line, part }) => ({ line_slug: line.slug, item_name: line.rm_name_snapshot, ordered_qty: part.ordered_qty }));
    await writeSupplierChangedHistory(tx, {
        poId: po.id, actorEmail, reason: note, version: originVersion, supplier: historySupplier,
        currency: { before: po.currency, after: po.currency },
        lines: landed.map(({ line }) => ({ slug: line.slug, unit_price_before: line.unit_price, unit_price_after: null })),
        totals: { before: totalsOf(po), after: recomputedTotals(originAfter) },
        moved: { lines: movedLines, to: destination.slug, from: null },
    });
    await writeSupplierChangedHistory(tx, {
        poId: destination.id, actorEmail, reason: note, version: { before: targetPo?.version ?? 0, after: destination.after.version }, supplier: historySupplier,
        currency: { before: po.currency, after: supplier.currency },
        lines: landed.map(({ line }) => ({ slug: line.slug, unit_price_before: line.unit_price, unit_price_after: priceOf(line) })),
        totals: { before: targetPo ? totalsOf(targetPo) : { subtotal_amount: ZERO, total_amount: ZERO, supplier_payable_amount: ZERO }, after: recomputedTotals(destination.after) },
        moved: { lines: movedLines, to: null, from: po.slug },
    });
};

/** BR16: one event per unit of the moved allocations; a new draft adds DRAFT_PO_CREATED. */
const writeMoveEvents = async (tx: Db, change: LockedChange, landed: readonly LandedMove[], destination: MoveResult, actorEmail: string): Promise<void> => {
    const { po, targetPo, supplier } = change;
    const signOffIds = [...new Set(landed.flatMap(({ part }) => part.allocations.flatMap((allocation) => (isRecommendation(allocation) ? [allocation.recommendation_sign_off_id as string] : []))))];
    const onDestination = { signOffIds, poSlug: destination.slug, poNumber: destination.poNumber, supplierName: supplier.name };
    await writeUnitEvents(tx, actorEmail, [
        change.keepsSupplier
            ? { eventType: "DRAFT_PO_SPLIT", signOffIds, poSlug: po.slug, poNumber: po.po_number, supplierName: supplier.name, note: targetPo ? draftMovedNote(destination.slug) : draftSplitNote(1) }
            : { ...onDestination, eventType: "DRAFT_PO_SUPPLIER_CHANGED", note: supplierChangedNote(change.oldName.name) },
        ...(targetPo ? [] : [{ ...onDestination, eventType: "DRAFT_PO_CREATED" as const, note: null }]),
    ]);
};

/**
 * BR2, BR4, BR12: moves lines, or a part of their quantity, to a new draft or to a compatible draft of the chosen supplier. The
 * allocations keep their sign-off and Priority; a line that meets a twin joins it (BR24). The origin and the destination each get a history row.
 */
const applyMove = async (tx: Db, change: LockedChange, actorEmail: string, facts: LogFacts): Promise<StoredResult> => {
    const { locked, po, targetPo, resolved, lines } = change;
    const target: TargetFacts | null = targetPo
        ? {
            id: targetPo.id, slug: targetPo.slug, label: targetPo.po_number ?? targetPo.slug, version: targetPo.version, status: targetPo.status, supplier_id: targetPo.supplier_id,
            supplier_category: { source: targetPo.supplier_source, is_fragrance: targetPo.supplier_is_fragrance },
            currency: targetPo.currency, po_date: targetPo.po_date, exchange_rate: targetPo.exchange_rate, total_amount: targetPo.total_amount,
            hasPaidTerm: (await tx.purchaseOrderPaymentTerm.findFirst({ where: { po_id: targetPo.id, status: "PAID" }, select: { id: true } })) !== null,
            lines: await loadLines(tx, targetPo.id),
        }
        : null;
    // AB8 answers 409 at once; every other cause of BR5, BR7, and BR22 refuses together (BR20).
    if (target) assertNoAllocationMix(resolved.moves.map((move) => move.part), target.lines);
    const plan = await planLockedChange(tx, change, target);
    const landed: LandedMove[] = resolved.moves.map((move) => {
        const twin = twinOf(move.line, target?.lines ?? []);
        return { ...move, twin, slug: twin?.slug ?? (move.rest === null ? move.line.slug : makeSlug("poi")) };
    });

    const destination: NewDraft = target ?? await createDestination(tx, change, actorEmail);
    await writeMoves(tx, landed, target, destination.id, actorEmail);
    const originAfter = await recomputeDraft(tx, { poId: po.id, actorEmail });
    // A new draft starts at version 1 (PU1) and keeps it: one write per row. A line that joined a twin keeps the price of the twin.
    const linePrices = new Map(landed.map(({ line, slug }) => [slug, plan.prices.get(line.slug) ?? ZERO] as const));
    const targetAfter = await recomputeDraft(tx, { poId: destination.id, actorEmail, linePrices, bumpVersion: target !== null });

    // BR19: the PO date rule of the origin and of the target, before the other save rules (as in `po.service.ts`).
    const poDate = targetPo?.po_date ?? po.po_date;
    await assertResultPoDates(tx, [
        { id: po.id, label: po.po_number ?? po.slug, poDate: po.po_date },
        { id: destination.id, label: target?.label ?? NEW_DRAFT_LABEL, poDate },
    ]);
    if (targetAfter.source !== "MANUAL") {
        await assertDestinationItems(tx, landed, { id: destination.id, poDate, wasUnderRule: targetPo !== undefined && targetPo.source !== "MANUAL" });
    }

    const result: MoveResult = { ...destination, poNumber: targetPo?.po_number ?? null, after: targetAfter };
    await writeMoveHistory(tx, change, landed, plan.prices, originAfter, result, actorEmail);
    await writeMoveEvents(tx, change, landed, result, actorEmail);
    await assertWorkOrderSumsUnchanged(tx, locked.workOrderSums);
    facts.movedLineCount = landed.length;
    return {
        origin: { slug: po.slug, version: originAfter.version, line_count: originLinesAfter(lines, resolved).length },
        target: { slug: destination.slug, version: targetAfter.version, created: target === null },
    };
};

const StoredResultSchema = ResponseSupplierChangeSchema.omit({ replayed: true });

/**
 * BR1, BR2, draft-move-panel BR4: changes the supplier of the draft, or moves lines to another draft. The key lookup comes first and
 * a replay returns the first result (BR18, S11). The caller writes the activity log after the commit, only when `replayed` is false.
 */
export const changeSupplierLogged = async (
    slug: string,
    body: RequestSupplierChangeDTO,
    actor: RequestUser,
    actorEmail: string,
): Promise<{ result: ResponseSupplierChangeDTO; facts: SupplierChangeLogFacts }> => {
    const facts: LogFacts = { oldSupplierSlug: null, movedLineCount: 0, keepsSupplier: false };
    // A request without `lines` always changes the supplier, so its note is checked before the transaction.
    if (body.lines === undefined) assertNote(body.note);
    const request = poActionRequestKey({ action: "supplier-change", actorId: actor.id, idempotencyKey: body.idempotency_key, request: body });
    const outcome = await runPoAction<StoredResult>(prisma, {
        request,
        parse: (stored) => StoredResultSchema.parse(stored),
        run: async (tx) => {
            if (body.lines !== undefined) {
                // The path comes from the locked quantities, not from the ones before the lock (N4).
                const change = await lockChange(tx, slug, body, true, actor, facts);
                return change.resolved.kind === "WHOLE" ? applyWholeDraftChange(tx, change, actorEmail, facts) : applyMove(tx, change, actorEmail, facts);
            }
            // The path comes first: a request that names every line is the whole-draft change (BR1). A draft whose lines changed before the lock is stale.
            const lineCount = await tx.purchaseOrderItem.count({ where: { po: { slug } } });
            const whole = body.line_slugs === null || body.line_slugs === undefined || body.line_slugs.length === lineCount;
            const change = await lockChange(tx, slug, body, !whole, actor, facts);
            if ((change.resolved.kind === "WHOLE") !== whole) throw staleVersion(slug);
            return whole ? applyWholeDraftChange(tx, change, actorEmail, facts) : applyMove(tx, change, actorEmail, facts);
        },
    });
    return { result: { ...outcome.result, replayed: outcome.replayed }, facts };
};

/** The result only; the controller uses `changeSupplierLogged` for the activity log text. */
export const changeSupplier = async (slug: string, body: RequestSupplierChangeDTO, actor: RequestUser, actorEmail: string): Promise<ResponseSupplierChangeDTO> =>
    (await changeSupplierLogged(slug, body, actor, actorEmail)).result;
