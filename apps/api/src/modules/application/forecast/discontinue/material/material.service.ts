import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { BadRequestError, ConflictError } from "../../../../../lib/errors.js";
import { lockItems } from "../../../../../lib/item-lock.js";
import { assertReportSize, assertSelectedMembership } from "../../../../../lib/table-report.js";
import { IDEMPOTENCY_CONFLICT_MESSAGE, assertSameRequest, hashRequest } from "../../../../../lib/idempotency.js";
import { isPrismaUniqueErrorOn } from "../../../../../lib/prisma-errors.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../../types/index.js";
import { loadOperationalRmStock } from "../../internal/forecast.stock.shared.js";
import { fetchOpenPoQuantityMap } from "../../rm/internal/rm-open-po.shared.js";
import { readRmNotes } from "../../rm/internal/rm-note.read.shared.js";
import { lockFinalizedWorkOrderPeriods, workOrderPeriodKey } from "../../rm/internal/rm-work-order.shared.js";
import { computeAnchorNeeds, recommendationOf } from "../discontinue.calc.utils.js";
import {
    ANCHOR_SELECT,
    COUNTED_RM_WHERE,
    DISCONTINUE_FG_WHERE,
    effectiveMapOf,
    loadDiscontinueRecipes,
    lockDiscontinuePeriod,
    type DiscontinueDb,
} from "../discontinue.read.shared.js";
import {
    DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS,
    ResponseDiscontinueWorkOrderSaveSchema,
    type QueryDiscontinueMaterialDTO,
    type RequestDiscontinueMaterialReportDTO,
    type RequestDiscontinueWorkOrderSaveDTO,
    type ResponseDiscontinueMaterialDTO,
    type ResponseDiscontinueWorkOrderSaveDTO,
} from "./material.schema.js";

type Period = { month: number; year: number };

/** One material row with the ids and exact values the Work Order save needs. */
export type MaterialRow = ResponseDiscontinueMaterialDTO & { rm_id: string; recommendationExact: Prisma.Decimal };

type RmInfo = { rm_slug: string; rm_code: string | null; rm_name: string; uom: string | null };
type NeedEntry = RmInfo & { total: Prisma.Decimal; breakdown: ResponseDiscontinueMaterialDTO["breakdown"] };

const ZERO = new Prisma.Decimal(0);

/**
 * BR8: every material row of one month, unsorted. The needs of every valid anchor of a Discontinue FG are
 * summed per RM; an RM with a Discontinue Work Order of the month is a row even without a need, so the save
 * can remove that DRAFT. Six batched reads whatever the FG and RM counts (N5): anchors, recipes, Work
 * Orders, stock, Open PO, RM notes. The anchor count is bounded by the Discontinue FG count.
 */
export const loadMaterialRows = async (db: DiscontinueDb, period: Period): Promise<MaterialRow[]> => {
    const anchors = await db.discontinueAnchor.findMany({
        where: { month: period.month, year: period.year, fg: { item: DISCONTINUE_FG_WHERE } },
        select: { ...ANCHOR_SELECT, fg: { select: { item: { select: { slug: true, sku: true, name: true } } } } },
        orderBy: { fg: { item: { sku: "asc" } } },
    });
    const [recipes, workOrders] = await Promise.all([
        loadDiscontinueRecipes(db, anchors.map((anchor) => anchor.fg_id)),
        db.rMWorkOrder.findMany({
            where: { source: "DISCONTINUE", month: period.month, year: period.year },
            select: { id: true, rm_id: true, status: true, quantity: true, version: true, rm: { select: { item: { select: { slug: true, sku: true, name: true, unit: { select: { name: true } } } } } } },
        }),
    ]);

    const needs = new Map<string, NeedEntry>();
    for (const anchor of anchors) {
        const recipe = recipes.get(anchor.fg_id) ?? [];
        const result = computeAnchorNeeds({ rm_id: anchor.anchor_rm_id, quantity: anchor.quantity }, effectiveMapOf(recipe));
        if (!result.valid) continue;
        for (const rm of recipe) {
            const need = result.needs.get(rm.rm_id) ?? ZERO;
            if (need.lte(0)) continue;
            const entry = needs.get(rm.rm_id) ?? { rm_slug: rm.rm_slug, rm_code: rm.rm_code, rm_name: rm.rm_name, uom: rm.uom, total: ZERO, breakdown: [] };
            entry.total = entry.total.add(need);
            entry.breakdown.push({ fg_slug: anchor.fg.item.slug, fg_code: anchor.fg.item.sku, fg_name: anchor.fg.item.name, need: need.toNumber() });
            needs.set(rm.rm_id, entry);
        }
    }
    const workOrderByRm = new Map(workOrders.map((order) => [order.rm_id, order]));
    for (const order of workOrders) {
        if (needs.has(order.rm_id)) continue;
        const rm = order.rm.item;
        needs.set(order.rm_id, { rm_slug: rm.slug, rm_code: rm.sku, rm_name: rm.name, uom: rm.unit?.name ?? null, total: ZERO, breakdown: [] });
    }

    const rmIds = [...needs.keys()];
    const [stock, openPo, notes] = await Promise.all([
        loadOperationalRmStock(db, rmIds, period.month, period.year),
        fetchOpenPoQuantityMap(db, rmIds),
        // rm-notes N3: one note query per material view, for the view's month.
        readRmNotes(db, rmIds, period.month, period.year),
    ]);
    return [...needs].map(([rmId, entry]) => {
        const rmStock = stock.get(rmId) ?? 0;
        const rmOpenPo = openPo.get(rmId) ?? 0;
        const recommendationExact = recommendationOf(entry.total, rmStock, rmOpenPo);
        const order = workOrderByRm.get(rmId);
        return {
            rm_id: rmId,
            rm_slug: entry.rm_slug,
            rm_code: entry.rm_code,
            rm_name: entry.rm_name,
            uom: entry.uom,
            stock: Math.max(0, rmStock),
            open_po: Math.max(0, rmOpenPo),
            total_need: entry.total.toNumber(),
            recommendation: recommendationExact.toNumber(),
            recommendationExact,
            breakdown: entry.breakdown,
            work_order: order ? { id: order.id, status: order.status, quantity: order.quantity.toNumber(), version: order.version } : null,
            note: notes.get(rmId) ?? null,
        };
    });
};

type MaterialFilter = Pick<QueryDiscontinueMaterialDTO, "search" | "sortBy"> & { order?: "asc" | "desc" };

const compareCode = (a: MaterialRow, b: MaterialRow): number => {
    if (a.rm_code === b.rm_code) return 0;
    if (a.rm_code === null) return 1;
    if (b.rm_code === null) return -1;
    return a.rm_code.localeCompare(b.rm_code);
};

/** Search by RM code or name, then a stable sort from the whitelist (D05) with the RM slug as the tie-break. */
export const filterAndSortMaterials = (rows: MaterialRow[], filter: MaterialFilter): MaterialRow[] => {
    const search = filter.search?.toLowerCase();
    const matched = search
        ? rows.filter((row) => row.rm_name.toLowerCase().includes(search) || (row.rm_code?.toLowerCase().includes(search) ?? false))
        : rows;
    const direction = filter.order === "desc" ? -1 : 1;
    const primary = (a: MaterialRow, b: MaterialRow): number => {
        switch (filter.sortBy) {
            case "name": return a.rm_name.localeCompare(b.rm_name);
            case "total_need": return a.total_need - b.total_need;
            case "recommendation": return a.recommendation - b.recommendation;
            default: return compareCode(a, b);
        }
    };
    return [...matched].sort((a, b) => primary(a, b) * direction || a.rm_slug.localeCompare(b.rm_slug));
};

const toResponse = ({ rm_id: _rmId, recommendationExact: _exact, ...row }: MaterialRow): ResponseDiscontinueMaterialDTO => row;

/** BR8: one page of the material view (D5: paged). The month view is built in memory, then paged (N5). */
export const listMaterials = async (
    query: QueryDiscontinueMaterialDTO,
    db: DiscontinueDb = prisma,
): Promise<PaginatedResponse<ResponseDiscontinueMaterialDTO, QueryDiscontinueMaterialDTO>> => {
    const { skip, take } = GetPagination(query.page, query.take);
    const rows = filterAndSortMaterials(await loadMaterialRows(db, query), query);
    return { items: rows.slice(skip, skip + take).map(toResponse), total: rows.length, page: query.page, take, query };
};

const SAVE_SCOPE = "DISCONTINUE_WORK_ORDER_SAVE";
const IDEMPOTENCY_CONFLICT = "IDEMPOTENCY_CONFLICT";
const TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 };

export type SaveActor = { id: string; email: string };
type SkipCode = ResponseDiscontinueWorkOrderSaveDTO["skipped"][number]["code"];
type LockedOrder = { id: number; rm_id: string; status: "DRAFT" | "APPROVED"; version: number; quantity: Prisma.Decimal };
type LockedState = { orders: Map<string, LockedOrder>; allocated: Set<number>; finalized: Set<string> };
type SavePlan = {
    creates: Array<{ rm_id: string; quantity: Prisma.Decimal }>;
    updates: Array<{ order: LockedOrder; quantity: Prisma.Decimal }>;
    deletes: LockedOrder[];
    skipped: Array<{ rm_slug: string; code: SkipCode }>;
};

const staleWorkOrder = () => new ConflictError("Work Order berubah. Muat ulang lalu coba lagi.", "STALE_VERSION");
const snapshotOf = (order: { quantity: Prisma.Decimal; status: string; version: number }) => ({
    quantity: order.quantity.toNumber(), status: order.status, version: order.version,
});

/** The stored first result of an identical retry; the same key with another payload is a 409 (S11). */
const findReplay = async (
    db: DiscontinueDb,
    scope: string,
    key: string,
    requestHash: string,
): Promise<ResponseDiscontinueWorkOrderSaveDTO | null> => {
    const batch = await db.discontinueWorkOrderBatch.findUnique({
        where: { idempotency_scope_idempotency_key: { idempotency_scope: scope, idempotency_key: key } },
        select: { request_hash: true, result: true },
    });
    if (!batch) return null;
    assertSameRequest(batch.request_hash, requestHash, IDEMPOTENCY_CONFLICT);
    return { ...ResponseDiscontinueWorkOrderSaveSchema.parse(batch.result), replayed: true };
};

/**
 * N3, IM4: every item the month's save can read or write, locked in one statement (ids sorted) before any
 * role or status is read: the anchored FG, the RM of their recipes, and the RM of the Discontinue Work
 * Orders of the month. Roles, status, and Trash are then judged by `loadMaterialRows` on stable rows.
 */
const MAX_LOCK_ATTEMPTS = 3;

/** The lock set changed between the discovery and the lock; the caller restarts the whole transaction. */
class LockSetChanged extends Error {}

const discoverSaveItemIds = async (tx: Prisma.TransactionClient, period: Period): Promise<string[]> => {
    const rows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT a.fg_id AS id FROM discontinue_anchors a WHERE a.month = ${period.month} AND a.year = ${period.year}
        UNION
        SELECT r.rm_id FROM fg_recipe_items r
        JOIN discontinue_anchors a ON a.fg_id = r.fg_id AND a.month = ${period.month} AND a.year = ${period.year}
        UNION
        SELECT w.rm_id FROM rm_work_orders w WHERE w.source = 'DISCONTINUE' AND w.month = ${period.month} AND w.year = ${period.year}
    `);
    return rows.map((row) => row.id);
};

/**
 * One sorted lockItems call over the discovered set, never a second call that adds locks (D14: a later pass
 * can deadlock with a writer that holds the new RM and waits for ours). A recipe change committed between the
 * discovery and the lock can add an RM: the set is read again under the locks, and a new id throws
 * LockSetChanged so that `saveWorkOrders` restarts the whole transaction and locks every id in one call.
 */
const lockSaveItems = async (tx: Prisma.TransactionClient, period: Period): Promise<void> => {
    const discovered = await discoverSaveItemIds(tx, period);
    await lockItems(tx, discovered);
    const known = new Set(discovered);
    if ((await discoverSaveItemIds(tx, period)).some((id) => !known.has(id))) throw new LockSetChanged();
};

/**
 * N3 lock order after the month lock and the item locks: the RM periods FOR SHARE (the finalized guard),
 * then the Discontinue Work Orders of the month FOR UPDATE in id order.
 */
const lockSaveRows = async (tx: Prisma.TransactionClient, rows: MaterialRow[], period: Period): Promise<LockedState> => {
    const rmIds = rows.map((row) => row.rm_id).sort();
    const finalized = await lockFinalizedWorkOrderPeriods(tx, rmIds.map((rmId) => ({ rmId, month: period.month, year: period.year })));
    const orders = await tx.$queryRaw<LockedOrder[]>(Prisma.sql`
        SELECT id, rm_id, status, version, quantity FROM "rm_work_orders"
        WHERE source = 'DISCONTINUE' AND month = ${period.month} AND year = ${period.year}
        ORDER BY id FOR UPDATE`);
    const allocations = orders.length === 0 ? [] : await tx.pOWorkOrderAllocation.findMany({
        where: { work_order_id: { in: orders.map((order) => order.id) } },
        select: { work_order_id: true },
        distinct: ["work_order_id"],
    });
    return {
        orders: new Map(orders.map((order) => [order.rm_id, order])),
        allocated: new Set(allocations.map((allocation) => allocation.work_order_id)),
        finalized,
    };
};

/**
 * BR9 per material row: create a DRAFT for a new positive recommendation, update a DRAFT whose quantity
 * changed, delete a DRAFT at 0. A row that would change is skipped when its period is finalized, its Work
 * Order has a PO allocation, or its Work Order is APPROVED. An unchanged row is not reported.
 */
const planSave = (rows: MaterialRow[], locked: LockedState, period: Period): SavePlan => {
    const plan: SavePlan = { creates: [], updates: [], deletes: [], skipped: [] };
    for (const row of rows) {
        const order = locked.orders.get(row.rm_id);
        const target = row.recommendationExact;
        if (order ? order.quantity.equals(target) : target.lte(0)) continue;
        const code: SkipCode | null = locked.finalized.has(workOrderPeriodKey(row.rm_id, period.month, period.year))
            ? "RM_PERIOD_FINALIZED"
            : order && locked.allocated.has(order.id)
                ? "WORK_ORDER_HAS_PURCHASE_ALLOCATIONS"
                : order?.status === "APPROVED" ? "WORK_ORDER_APPROVED" : null;
        if (code) plan.skipped.push({ rm_slug: row.rm_slug, code });
        else if (!order) plan.creates.push({ rm_id: row.rm_id, quantity: target });
        else if (target.lte(0)) plan.deletes.push(order);
        else plan.updates.push({ order, quantity: target });
    }
    plan.skipped.sort((a, b) => a.rm_slug.localeCompare(b.rm_slug));
    return plan;
};

/** One createMany, one guarded set-based UPDATE, one guarded delete, and the change rows (D08, D12). */
const applySave = async (tx: Prisma.TransactionClient, plan: SavePlan, period: Period, actorEmail: string): Promise<void> => {
    const created = plan.creates.length === 0 ? [] : await tx.rMWorkOrder.createManyAndReturn({
        data: plan.creates.map((create) => ({
            rm_id: create.rm_id, month: period.month, year: period.year, quantity: create.quantity,
            source: "DISCONTINUE" as const, created_by: actorEmail, updated_by: actorEmail,
        })),
        select: { id: true, rm_id: true, status: true, version: true, quantity: true },
    });
    const updated = plan.updates.length === 0 ? [] : await tx.$queryRaw<LockedOrder[]>(Prisma.sql`
        UPDATE "rm_work_orders" AS w
        SET quantity = v.quantity, version = w.version + 1, updated_by = ${actorEmail}, updated_at = NOW() AT TIME ZONE 'UTC'
        FROM unnest(
            ${plan.updates.map(({ order }) => order.id)}::int[],
            ${plan.updates.map(({ quantity }) => quantity.toFixed())}::numeric[],
            ${plan.updates.map(({ order }) => order.version)}::int[]
        ) AS v(id, quantity, version)
        WHERE w.id = v.id AND w.version = v.version AND w.status = 'DRAFT' AND w.source = 'DISCONTINUE'
        RETURNING w.id, w.rm_id, w.status, w.version, w.quantity`);
    if (updated.length !== plan.updates.length) throw staleWorkOrder();
    if (plan.deletes.length > 0) {
        const deleted = await tx.rMWorkOrder.deleteMany({ where: { id: { in: plan.deletes.map((order) => order.id) }, status: "DRAFT", source: "DISCONTINUE" } });
        if (deleted.count !== plan.deletes.length) throw staleWorkOrder();
    }
    const before = new Map(plan.updates.map(({ order }) => [order.id, order]));
    const change = (order: { id: number; rm_id: string }) => ({ rm_id: order.rm_id, month: period.month, year: period.year, work_order_id: order.id, created_by: actorEmail });
    const changes = [
        ...created.map((order) => ({ ...change(order), type: "CREATED" as const, before: Prisma.DbNull, after: snapshotOf(order) })),
        ...updated.map((order) => ({ ...change(order), type: "QUANTITY_UPDATED" as const, before: snapshotOf(before.get(order.id)!), after: snapshotOf(order) })),
        ...plan.deletes.map((order) => ({ ...change(order), type: "RESET" as const, before: snapshotOf(order), after: { deleted: true } })),
    ];
    if (changes.length > 0) await tx.rMWorkOrderChange.createMany({ data: changes });
};

/**
 * BR9: saves the Discontinue Work Orders of one month from the material view, recomputed inside the
 * transaction under the month lock (N3). Idempotent per actor and key (S11): a replay returns the first
 * result with `replayed: true`, and the controller then writes no activity log.
 * @throws ConflictError IDEMPOTENCY_CONFLICT when the key was used for another month.
 */
export const saveWorkOrders = async (body: RequestDiscontinueWorkOrderSaveDTO, actor: SaveActor): Promise<ResponseDiscontinueWorkOrderSaveDTO> => {
    const scope = `${SAVE_SCOPE}:${actor.id}`;
    const key = body.idempotency_key.toLowerCase();
    const period = { month: body.month, year: body.year };
    const requestHash = hashRequest(period);
    const replay = await findReplay(prisma, scope, key, requestHash);
    if (replay) return replay;
    try {
        for (let attempt = 1; ; attempt += 1) {
            try {
                return await saveInTransaction(period, scope, key, requestHash, actor);
            } catch (error) {
                if (!(error instanceof LockSetChanged)) throw error;
                if (attempt >= MAX_LOCK_ATTEMPTS) throw new ConflictError("Resep berubah terus saat penguncian item, ulangi simpan");
            }
        }
    } catch (error) {
        // The same key of another month ran in parallel under another month lock: its batch row won.
        if (isPrismaUniqueErrorOn(error, "idempotency_key")) {
            const concurrent = await findReplay(prisma, scope, key, requestHash);
            if (concurrent) return concurrent;
            throw new ConflictError(IDEMPOTENCY_CONFLICT_MESSAGE, IDEMPOTENCY_CONFLICT);
        }
        throw error;
    }
};

const saveInTransaction = async (
    period: Period,
    scope: string,
    key: string,
    requestHash: string,
    actor: SaveActor,
): Promise<ResponseDiscontinueWorkOrderSaveDTO> => {
    return prisma.$transaction(async (tx): Promise<ResponseDiscontinueWorkOrderSaveDTO> => {
        await lockDiscontinuePeriod(tx, period.month, period.year);
        // A parallel identical request that held the month lock first has stored its result by now.
        const concurrent = await findReplay(tx, scope, key, requestHash);
        if (concurrent) return concurrent;
        await lockSaveItems(tx, period);
        const rows = await loadMaterialRows(tx, period);
        const plan = planSave(rows, await lockSaveRows(tx, rows, period), period);
        await applySave(tx, plan, period, actor.email);
        const result = { created: plan.creates.length, updated: plan.updates.length, deleted: plan.deletes.length, skipped: plan.skipped, replayed: false };
        await tx.discontinueWorkOrderBatch.create({
            data: { ...period, idempotency_scope: scope, idempotency_key: key, request_hash: requestHash, result, created_by: actor.email },
        });
        return result;
    }, TX_OPTIONS);
};

type ReportColumn = (typeof DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS)[number];
type CsvValue = string | number | null;

const REPORT_COLUMNS: Record<ReportColumn, { label: string; cell: (row: MaterialRow) => CsvValue }> = {
    rm_code: { label: "Kode RM", cell: (row) => row.rm_code },
    rm_name: { label: "Nama RM", cell: (row) => row.rm_name },
    uom: { label: "Satuan", cell: (row) => row.uom },
    stock: { label: "Stok", cell: (row) => row.stock },
    open_po: { label: "Open PO", cell: (row) => row.open_po },
    total_need: { label: "Total Kebutuhan", cell: (row) => row.total_need },
    recommendation: { label: "Rekomendasi", cell: (row) => row.recommendation },
    work_order_status: { label: "Status Work Order", cell: (row) => row.work_order?.status ?? null },
    work_order_quantity: { label: "Kuantitas Work Order", cell: (row) => row.work_order?.quantity ?? null },
    note: { label: "Catatan", cell: (row) => row.note?.text ?? null },
};

/** RFC 4180 cell; a text cell that starts like a formula gets a `'` prefix (S18). */
const csvCell = (value: CsvValue): string => {
    if (value === null) return "";
    if (typeof value === "number") return String(value);
    const guarded = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return /[",\r\n]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
};

/**
 * S18 cap before any row read: an upper bound of the material rows of the month, the counted recipe RMs of
 * every anchored Discontinue FG plus the RMs with a Discontinue Work Order of the month.
 */
const countMaterialCandidates = (db: DiscontinueDb, period: Period): Promise<number> =>
    db.item.count({
        where: {
            OR: [
                { AND: [COUNTED_RM_WHERE, { rm_detail: { is: { recipe_items: { some: { recipe: { fg: { item: DISCONTINUE_FG_WHERE, discontinue_anchors: { some: period } } } } } } } }] },
                { rm_detail: { is: { work_orders: { some: { source: "DISCONTINUE", month: period.month, year: period.year } } } } },
            ],
        },
    });

/**
 * BR12: the material CSV of one month (BOM, CRLF). ALL exports every filtered row up to the cap;
 * SELECTED exports the chosen RM slugs and refuses a slug that is no longer a material row (409).
 * @throws BadRequestError over the cap or without a period.
 * @throws ConflictError when a selected RM is no longer a material row.
 */
export const buildMaterialReportCsv = async (db: DiscontinueDb, request: RequestDiscontinueMaterialReportDTO): Promise<Buffer> => {
    const query = request.query;
    if (!query) throw new BadRequestError("Periode wajib diisi");
    const period = { month: query.month, year: query.year };
    assertReportSize(request.scope === "ALL" ? await countMaterialCandidates(db, period) : request.selected_ids.length);
    let rows = filterAndSortMaterials(await loadMaterialRows(db, period), request.scope === "ALL" ? query : { sortBy: query.sortBy, order: query.order });
    if (request.scope === "SELECTED") {
        const selected = new Set(request.selected_ids);
        rows = rows.filter((row) => selected.has(row.rm_slug));
        assertSelectedMembership(request.selected_ids, rows.map((row) => row.rm_slug));
    }
    const columns = request.columns ?? [...DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS];
    const lines = [
        columns.map((key) => csvCell(REPORT_COLUMNS[key].label)).join(","),
        ...rows.map((row) => columns.map((key) => csvCell(REPORT_COLUMNS[key].cell(row))).join(",")),
    ];
    return Buffer.from(`﻿${lines.join("\r\n")}\r\n`, "utf8");
};

/** BR12 in one read-only RepeatableRead transaction, so every read sees one snapshot. */
export const reportCsv = (request: RequestDiscontinueMaterialReportDTO): Promise<Buffer> =>
    prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        return buildMaterialReportCsv(tx, request);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, maxWait: 10_000, timeout: 120_000 });
