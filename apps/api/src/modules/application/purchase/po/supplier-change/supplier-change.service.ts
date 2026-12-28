import { Prisma, type SupplierCurrency } from "@prisma/client";
import type { z } from "zod";
import type { PoActionBlockerDTO } from "@erp/shared/purchase/po/po-action.schema";
import { prisma } from "../../../../../config/prisma.js";
import { ConflictError, NotFoundError, ValidationError } from "../../../../../lib/errors.js";
import type { RequestUser } from "../../../../../types/index.js";
import {
    assertPurchaseExchangeRate,
    assertPurchaseOrderPermission,
    assertPurchaseTotalsWithinBounds,
    calculatePurchaseOrderTotals,
    chargeInputsFromRows,
    derivePurchaseOrderCategory,
    findMasterRate,
    lineSnapshot,
    toMoneyNumber,
    toNumber,
    toUnitPriceNumber,
} from "../../internal/purchase-order.shared.js";
import { linePriority } from "../../internal/purchase-order-priority.shared.js";
import { assertNoRefusingBlockers, partitionBlockers, poActionBlocker } from "../draft-action/draft-action.blockers.shared.js";
import { supplierChangedNote, signOffIdsByPo, writeSupplierChangedHistory, writeUnitEvents } from "../draft-action/draft-action.history.shared.js";
import { recomputeDraft } from "../draft-action/draft-action.lines.shared.js";
import { assertWorkOrderSumsUnchanged, lockDraftActionResources } from "../draft-action/draft-action.locks.shared.js";
import { poActionRequestKey, runPoAction } from "../draft-action/draft-action.request.shared.js";
import { assertDraftPaymentTermsMutable } from "../po.service.js";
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
// A change of a part of the lines (BR2) is the line move of the next task.

type Db = Prisma.TransactionClient;
type SupplierOptionsQuery = z.output<typeof QuerySupplierOptionsSchema>;
type StoredResult = Omit<ResponseSupplierChangeDTO, "replayed">;

const NOT_DRAFT_MESSAGE = "Hanya draft yang dapat diganti";
const SAME_SUPPLIER_MESSAGE = "Pilih supplier lain";
const INACTIVE_MESSAGE = "Supplier tidak aktif";
const NOTE_MESSAGE = "Catatan perubahan supplier wajib diisi (1–500 karakter)";
const LINE_SLUGS_MESSAGE = "Baris tidak ditemukan pada draft";
const PART_OF_LINES_MESSAGE = "Perubahan supplier sebagian baris belum tersedia";
/** S22: at most 5 links per item (`item-supplier.schema.ts:8`) × 100 lines. */
const OPTION_LINKS_MAX = 500;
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

const loadLines = (db: Db, poId: string) => db.purchaseOrderItem.findMany({
    where: { po_id: poId },
    orderBy: { slug: "asc" },
    select: {
        id: true, slug: true, item_id: true, rm_name_snapshot: true, ordered_qty: true, unit_price: true, manual_priority: true,
        allocations: { select: { work_order_id: true, work_order_priority: true } },
    },
});
type DraftLine = Awaited<ReturnType<typeof loadLines>>[number];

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

/** BR1: the whole draft. A part of the lines belongs to the line move (BR2). */
const wholeDraftLines = (requested: readonly string[] | null | undefined, lines: readonly DraftLine[]): DraftLine[] => {
    const named = namedLines(requested, lines);
    if (named.length !== lines.length) throw fieldError("line_slugs", PART_OF_LINES_MESSAGE);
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
        where: { item_id: { in: itemIds }, supplier_id: { not: po.supplier_id }, supplier: { deleted_at: null } },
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

    const lines = wholeDraftLines(body.line_slugs, await loadLines(prisma, po.id));
    const plan = planPrices({ slug: po.slug, label: po.po_number ?? po.slug }, lines, supplier, await loadLinks(prisma, supplier.id, lines));
    const { rate } = await resolveRate(prisma, po, supplier.currency);
    const chargeRows = await prisma.purchaseOrderCharge.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
    const totals = calculatePurchaseOrderTotals(
        lines.map((line) => ({ orderedQty: line.ordered_qty, unitPrice: plan.prices.get(line.slug) ?? line.unit_price })), rate, chargeInputsFromRows(chargeRows),
    );
    assertPurchaseTotalsWithinBounds(totals);
    const rows = po.status === "PENDING_APPROVAL" ? [...plan.rows, poActionBlocker("IN_APPROVAL")] : plan.rows;    const { blockers, warnings } = partitionBlockers(rows);
    return {
        drafts: [{
            slug: po.slug, label: po.po_number ?? po.slug, version: po.version, total_before: toMoneyNumber(po.total_amount), total_after: toMoneyNumber(totals.totalAmount),
            category_before: derivePurchaseOrderCategory(po.supplier), category_after: derivePurchaseOrderCategory(supplier), currency_after: supplier.currency,
        }],
        lines: lines.map((line) => {
            const price = plan.prices.get(line.slug) ?? ZERO;
            return {
                line_slug: line.slug, item_name: line.rm_name_snapshot, ordered_qty: toNumber(line.ordered_qty), unit_price_before: toUnitPriceNumber(line.unit_price),
                unit_price_after: price.greaterThan(0) ? toUnitPriceNumber(price) : null, line_total_after: toMoneyNumber(lineSnapshot(line.ordered_qty, price, rate).line_total),
                work_order_ids: [...new Set(line.allocations.map((allocation) => allocation.work_order_id))].sort((left, right) => left - right),
                priority: linePriority(line),
            };
        }),
        targets: [],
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

    const lines = wholeDraftLines(body.line_slugs, await loadLines(tx, po.id));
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
    return { origin: { slug: po.slug, version: recomputed.version, line_count: lines.length }, target: null };
};

const StoredResultSchema = ResponseSupplierChangeSchema.omit({ replayed: true });

/**
 * BR1: changes the supplier of the whole draft. The key lookup comes first and a replay returns the first result (BR18, S11).
 * The caller writes the activity log after the commit, only when `replayed` is false.
 */
export const changeSupplier = async (slug: string, body: RequestSupplierChangeDTO, actor: RequestUser, actorEmail: string): Promise<ResponseSupplierChangeDTO> => {
    const note = assertNote(body.note);
    const request = poActionRequestKey({ action: "supplier-change", actorId: actor.id, idempotencyKey: body.idempotency_key, request: body });
    const outcome = await runPoAction<StoredResult>(prisma, {
        request,
        parse: (stored) => StoredResultSchema.parse(stored),
        run: (tx) => applyWholeDraftChange(tx, slug, body, note, actor, actorEmail),
    });
    return { ...outcome.result, replayed: outcome.replayed };
};
