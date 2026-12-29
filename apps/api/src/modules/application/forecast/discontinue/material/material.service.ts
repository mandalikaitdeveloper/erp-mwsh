import { Prisma, type ItemType } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { BadRequestError, ConflictError, ValidationError } from "../../../../../lib/errors.js";
import { WORK_ORDER_QUANTITY_MAX } from "@erp/shared/forecast/rm/rm-forecast.numeric";
import { REPORT_MAX_ROWS } from "@erp/shared/report/report.schema";
import { REPORT_TX_MAX_WAIT_MS, REPORT_TX_TIMEOUT_MS, assertSelectedMembership } from "../../../../../lib/table-report.js";
import { IDEMPOTENCY_CONFLICT_MESSAGE, assertSameRequest, hashRequest } from "../../../../../lib/idempotency.js";
import { isPrismaUniqueErrorOn } from "../../../../../lib/prisma-errors.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import { hasKey } from "../../../../../lib/utils/has-key.js";
import type { PaginatedResponse } from "../../../../../types/index.js";
import { loadLiveStockOfItems } from "../../internal/forecast.stock.shared.js";
import { fetchItemOpenPoQuantityMap } from "../../rm/internal/rm-open-po.shared.js";
import { readItemNotes } from "../../rm/internal/rm-note.read.shared.js";
import {
    assertNoneLinked,
    assertNotBelowAllocated,
    findFloorAllocationQuantities,
    findHeldAllocationQuantities,
    findLinkedPoNumbers,
    lockFinalizedItemPeriods,
    workOrderPeriodKey,
} from "../../rm/internal/rm-work-order.shared.js";
import { WRITER_GATE } from "../../internal/sign-off/recommendation-gate.shared.js";
import { assertUnitStage, endStaleEmptyConfirmations, lockUnits, unitKeyOf } from "../../internal/sign-off/recommendation-stage.shared.js";
import { changeRowUnitIdentityOf, type ChangeRowUnitIdentity } from "../../internal/sign-off/recommendation-unit-identity.shared.js";
import { findLegacyUnitKeys, type SignOffUnit } from "../../internal/sign-off/sign-off-content.shared.js";
import { computeAnchorNeeds, recommendationOf } from "../discontinue.calc.utils.js";
import {
    ANCHOR_SELECT,
    COUNTED_ITEM_SQL,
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

/** One material row with the exact value the Work Order save needs. */
export type MaterialRow = ResponseDiscontinueMaterialDTO & { recommendationExact: Prisma.Decimal };

type ItemInfo = { sku: string; name: string; item_type: ItemType; uom: string | null };
type NeedEntry = ItemInfo & { total: Prisma.Decimal; breakdown: ResponseDiscontinueMaterialDTO["breakdown"] };

const ZERO = new Prisma.Decimal(0);

/** Same 400 as `assertReportSize`, with a cap the caller can lower (a read holds at most `maxRows + 1` rows). */
const assertWithinMaxRows = (rowCount: number, maxRows: number): void => {
    if (rowCount > maxRows) throw new BadRequestError("Data terlalu besar. Persempit filter; maksimal 50.000 baris.");
};

/**
 * BR8: every material row of one month, unsorted. The needs of every valid anchor of a Discontinue FG item are
 * summed per component item; an item with a Discontinue item Work Order of the month is a row even without a need,
 * so the save can remove that DRAFT. Old anchors (`fg_id`) and old Work Orders (`rm_id`) never match (ADR 0029, AB3).
 * Six batched reads whatever the item counts (N5): anchors, recipes, Work Orders, stock, Open PO, notes.
 * S22, D10: the anchor read and the Work Order read take at most `maxRows + 1` rows. A month above `maxRows`
 * is a 400 (the report size error), never a silent cut.
 * @throws BadRequestError when the month has more than `maxRows` anchors or Work Orders.
 */
export const loadMaterialRows = async (db: DiscontinueDb, period: Period, maxRows: number = REPORT_MAX_ROWS): Promise<MaterialRow[]> => {
    const anchorRows = await db.discontinueAnchor.findMany({
        where: { month: period.month, year: period.year, item: DISCONTINUE_FG_WHERE },
        select: { ...ANCHOR_SELECT, item: { select: { id: true, sku: true, name: true } } },
        orderBy: [{ item: { sku: "asc" } }, { id: "asc" }],
        take: maxRows + 1,
    });
    assertWithinMaxRows(anchorRows.length, maxRows);
    const anchors = anchorRows.filter(hasKey("item_id")).filter(hasKey("anchor_item_id")).filter(hasKey("item"));
    const [recipes, workOrderRows] = await Promise.all([
        loadDiscontinueRecipes(db, anchors.map((anchor) => anchor.item_id)),
        db.rMWorkOrder.findMany({
            where: { source: "DISCONTINUE", month: period.month, year: period.year, item_id: { not: null } },
            // R22: `_count` joins in the same statement, so the read stays one WO statement whatever its rows (D09).
            select: {
                id: true, item_id: true, item_type: true, status: true, quantity: true, version: true, priority: true,
                _count: { select: { po_allocations: true } },
                item: { select: { sku: true, name: true, type: true, unit: { select: { name: true } } } },
            },
            orderBy: { id: "asc" },
            take: maxRows + 1,
        }),
    ]);
    assertWithinMaxRows(workOrderRows.length, maxRows);
    const workOrders = workOrderRows.filter(hasKey("item_id")).filter(hasKey("item"));

    const needs = new Map<string, NeedEntry>();
    for (const anchor of anchors) {
        const recipe = recipes.get(anchor.item_id) ?? [];
        const result = computeAnchorNeeds({ item_id: anchor.anchor_item_id, quantity: anchor.quantity }, effectiveMapOf(recipe));
        if (!result.valid) continue;
        for (const component of recipe) {
            const need = result.needs.get(component.item_id) ?? ZERO;
            if (need.lte(0)) continue;
            const entry = needs.get(component.item_id)
                ?? { sku: component.sku, name: component.name, item_type: component.item_type, uom: component.uom, total: ZERO, breakdown: [] };
            entry.total = entry.total.add(need);
            entry.breakdown.push({ item_id: anchor.item.id, sku: anchor.item.sku, name: anchor.item.name, need: need.toNumber() });
            needs.set(component.item_id, entry);
        }
    }
    const workOrderByItem = new Map(workOrders.map((order) => [order.item_id, order]));
    for (const order of workOrders) {
        if (needs.has(order.item_id)) continue;
        needs.set(order.item_id, { sku: order.item.sku, name: order.item.name, item_type: order.item.type, uom: order.item.unit.name, total: ZERO, breakdown: [] });
    }

    const itemIds = [...needs.keys()];
    const [stock, openPo, notes] = await Promise.all([
        loadLiveStockOfItems(db, itemIds),
        fetchItemOpenPoQuantityMap(db, itemIds),
        // rm-notes N3: one note query per material view, for the view's month.
        readItemNotes(db, itemIds, period.month, period.year),
    ]);
    return [...needs].map(([itemId, entry]) => {
        const itemStock = stock.get(itemId) ?? 0;
        const itemOpenPo = openPo.get(itemId) ?? 0;
        const recommendationExact = recommendationOf(entry.total, itemStock, itemOpenPo);
        const order = workOrderByItem.get(itemId);
        return {
            item_id: itemId,
            sku: entry.sku,
            name: entry.name,
            item_type: entry.item_type,
            uom: entry.uom,
            stock: Math.max(0, itemStock),
            open_po: Math.max(0, itemOpenPo),
            total_need: entry.total.toNumber(),
            recommendation: recommendationExact.toNumber(),
            recommendationExact,
            breakdown: entry.breakdown,
            work_order: order ? { id: order.id, status: order.status, quantity: order.quantity.toNumber(), version: order.version } : null,
            note: notes.get(itemId) ?? null,
            // recommendation-approval BR2, R22: no WO = null Priority and no allocation.
            work_order_priority: order?.priority ?? null,
            has_allocation: (order?._count.po_allocations ?? 0) > 0,
        };
    });
};

type MaterialFilter = Pick<QueryDiscontinueMaterialDTO, "search" | "sortBy" | "priority"> & { order?: "asc" | "desc" };

/**
 * Search by SKU or name, keep the rows whose WO has the `priority` (a row with no WO matches neither value, AC3), then a stable
 * sort from the whitelist (D05) with the item id as the tie-break.
 */
export const filterAndSortMaterials = (rows: MaterialRow[], filter: MaterialFilter): MaterialRow[] => {
    const search = filter.search?.toLowerCase();
    const searched = search
        ? rows.filter((row) => row.name.toLowerCase().includes(search) || row.sku.toLowerCase().includes(search))
        : rows;
    const matched = filter.priority ? searched.filter((row) => row.work_order_priority === filter.priority) : searched;
    const direction = filter.order === "desc" ? -1 : 1;
    const primary = (a: MaterialRow, b: MaterialRow): number => {
        switch (filter.sortBy) {
            case "name": return a.name.localeCompare(b.name);
            case "total_need": return a.total_need - b.total_need;
            case "recommendation": return a.recommendation - b.recommendation;
            default: return a.sku.localeCompare(b.sku);
        }
    };
    return [...matched].sort((a, b) => primary(a, b) * direction || a.item_id.localeCompare(b.item_id));
};

const toResponse = ({ recommendationExact: _exact, ...row }: MaterialRow): ResponseDiscontinueMaterialDTO => row;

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
type LockedOrder = { id: number; item_id: string; item_type: ItemType; status: "DRAFT" | "APPROVED"; version: number; quantity: Prisma.Decimal };
/**
 * `held` has an entry for each WO with an allocation row: the sum of (allocated − cancelled) (BR16). `trashed` holds the items
 * that are in Trash under the item lock: the save leaves them out (PX2, PY2).
 */
type LockedState = {
    orders: Map<string, LockedOrder>;
    held: Map<number, Prisma.Decimal>;
    /** The floor of a quantity: allocations on POs that are not DRAFT and not CANCELLED (BR16). */
    floor: Map<number, Prisma.Decimal>;
    /** The PO numbers that link a WO (BR13), read after the WO row locks. */
    linked: Map<number, string[]>;
    finalized: Set<string>;
    trashed: Set<string>;
};
type SavePlan = {
    creates: Array<{ item_id: string; item_type: ItemType; quantity: Prisma.Decimal }>;
    updates: Array<{ order: LockedOrder; quantity: Prisma.Decimal }>;
    deletes: LockedOrder[];
    skipped: Array<{ item_id: string; sku: string; code: SkipCode }>;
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
 * N2 lock order after the unit lock and the month lock (flow.md → Lock order): the items `FOR UPDATE` in id order, then
 * the item periods `FOR SHARE` (the finalized guard, `lockFinalizedItemPeriods`), then the Discontinue item Work Orders
 * of the month `FOR UPDATE` in id order. Old `rm_id` Work Orders are not read and not locked (ADR 0029).
 */
const lockSaveRows = async (tx: Prisma.TransactionClient, rows: MaterialRow[], period: Period): Promise<LockedState> => {
    const itemIds = rows.map((row) => row.item_id).sort();
    // `deleted_at` comes from the locked row, never from the first read (L354): a Trash that commits while this save waits on
    // the item lock is seen here (PX2, PY2).
    const lockedItems = itemIds.length === 0 ? [] : await tx.$queryRaw<Array<{ id: string; deleted_at: Date | null }>>(Prisma.sql`
        SELECT id, deleted_at FROM "items" WHERE id IN (${Prisma.join(itemIds)}) ORDER BY id FOR UPDATE`);
    const trashed = new Set(lockedItems.flatMap((item) => (item.deleted_at === null ? [] : [item.id])));
    const finalized = await lockFinalizedItemPeriods(tx, itemIds.map((itemId) => ({ itemId, month: period.month, year: period.year })));
    const orders = await tx.$queryRaw<LockedOrder[]>(Prisma.sql`
        SELECT id, item_id, item_type, status, version, quantity FROM "rm_work_orders"
        WHERE source = 'DISCONTINUE' AND item_id IS NOT NULL AND month = ${period.month} AND year = ${period.year}
        ORDER BY id FOR UPDATE`);
    const orderIds = orders.map((order) => order.id);
    return {
        orders: new Map(orders.map((order) => [order.item_id, order])),
        held: await findHeldAllocationQuantities(tx, orderIds),
        floor: await findFloorAllocationQuantities(tx, orderIds),
        linked: await findLinkedPoNumbers(tx, orderIds),
        finalized,
        trashed,
    };
};

/**
 * BR28 (BE-R2-F3): the computed quantity of a row that the save writes is a WO quantity, so it takes the same upper bound as the
 * other WO writers and as a PO line. The request schema cannot hold it, because the server computes the quantity (a component with
 * a need ratio above 1 can pass the bound of its anchor). The save refuses the whole request, as the below-allocated rule does.
 */
const assertWithinWorkOrderBound = (row: MaterialRow, target: Prisma.Decimal): void => {
    if (target.lte(WORK_ORDER_QUANTITY_MAX)) return;
    const message = `Kuantitas Work Order ${row.sku} melebihi batas 1.000.000.000`;
    throw new ValidationError(message, [{ code: "custom", path: ["work_order_quantity"], message }], 422);
};

/**
 * BR9 per material row: create a DRAFT for a new positive recommendation, update a DRAFT whose quantity
 * changed, delete a DRAFT at 0. A row that would change is skipped when its item period is finalized, its Work
 * Order has a PO allocation, or its Work Order is APPROVED. An unchanged row is not reported.
 */
const planSave = (rows: MaterialRow[], locked: LockedState, period: Period, legacy: boolean): SavePlan => {
    const plan: SavePlan = { creates: [], updates: [], deletes: [], skipped: [] };
    for (const row of rows) {
        // PX2, PY2: the row of an item in Trash is not in the change set: no create, update, delete, or skipped entry.
        if (locked.trashed.has(row.item_id)) continue;
        const order = locked.orders.get(row.item_id);
        const target = row.recommendationExact;
        if (order ? order.quantity.equals(target) : target.lte(0)) continue;
        // A unit of the new flow takes the below-allocated rule (BR16, AC23b) and refuses the Hapus of a WO that has any
        // allocation row, also a fully cancelled one (AC52). A legacy unit keeps the skip of today.
        if (!legacy && order && locked.held.has(order.id) && !locked.finalized.has(workOrderPeriodKey(row.item_id, period.month, period.year)) && order.status !== "APPROVED") {
            if (target.lte(0)) throw new ConflictError("Work Order sudah digunakan Purchase Order", "WORK_ORDER_HAS_PURCHASE_ALLOCATIONS");
            assertNoneLinked(locked.linked, [order.id]);
            assertNotBelowAllocated(locked.floor, order.id, target);
        }
        const code: SkipCode | null = locked.finalized.has(workOrderPeriodKey(row.item_id, period.month, period.year))
            ? "ITEM_PERIOD_FINALIZED"
            : legacy && order && locked.held.has(order.id)
                ? "WORK_ORDER_HAS_PURCHASE_ALLOCATIONS"
                : order?.status === "APPROVED" ? "WORK_ORDER_APPROVED" : null;
        if (code) { plan.skipped.push({ item_id: row.item_id, sku: row.sku, code }); continue; }
        assertWithinWorkOrderBound(row, target);
        if (!order) plan.creates.push({ item_id: row.item_id, item_type: row.item_type, quantity: target });
        else if (target.lte(0)) plan.deletes.push(order);
        else plan.updates.push({ order, quantity: target });
    }
    plan.skipped.sort((a, b) => a.sku.localeCompare(b.sku) || a.item_id.localeCompare(b.item_id));
    return plan;
};

/** One createMany, one guarded set-based UPDATE, one guarded delete, and the change rows (D08, D12). */
const applySave = async (tx: Prisma.TransactionClient, plan: SavePlan, period: Period, actorEmail: string, identity: ChangeRowUnitIdentity): Promise<void> => {
    const created = plan.creates.length === 0 ? [] : await tx.rMWorkOrder.createManyAndReturn({
        data: plan.creates.map((create) => ({
            item_id: create.item_id, item_type: create.item_type, month: period.month, year: period.year, quantity: create.quantity,
            source: "DISCONTINUE" as const, created_by: actorEmail, updated_by: actorEmail,
        })),
        select: { id: true, item_id: true, item_type: true, status: true, version: true, quantity: true },
    });
    const updated = plan.updates.length === 0 ? [] : await tx.$queryRaw<LockedOrder[]>(Prisma.sql`
        UPDATE "rm_work_orders" AS w
        SET quantity = v.quantity, version = w.version + 1, updated_by = ${actorEmail}, updated_at = NOW() AT TIME ZONE 'UTC'
        FROM unnest(
            ${plan.updates.map(({ order }) => order.id)}::int[],
            ${plan.updates.map(({ quantity }) => quantity.toFixed())}::numeric[],
            ${plan.updates.map(({ order }) => order.version)}::int[]
        ) AS v(id, quantity, version)
        WHERE w.id = v.id AND w.version = v.version AND w.status = 'DRAFT' AND w.source = 'DISCONTINUE' AND w.item_id IS NOT NULL
        RETURNING w.id, w.item_id, w.item_type, w.status, w.version, w.quantity`);
    if (updated.length !== plan.updates.length) throw staleWorkOrder();
    if (plan.deletes.length > 0) {
        const deleted = await tx.rMWorkOrder.deleteMany({
            where: { id: { in: plan.deletes.map((order) => order.id) }, status: "DRAFT", source: "DISCONTINUE", item_id: { not: null } },
        });
        if (deleted.count !== plan.deletes.length) throw staleWorkOrder();
    }
    const before = new Map(plan.updates.map(({ order }) => [order.id, order]));
    const change = (order: { id: number; item_id: string; item_type: ItemType }) => ({
        item_id: order.item_id, item_type: order.item_type, month: period.month, year: period.year, work_order_id: order.id, ...identity, created_by: actorEmail,
    });
    const changes = [
        ...created.filter(hasKey("item_id")).filter(hasKey("item_type")).map((order) => ({ ...change(order), type: "CREATED" as const, before: Prisma.DbNull, after: snapshotOf(order) })),
        ...updated.map((order) => ({ ...change(order), type: "QUANTITY_UPDATED" as const, before: snapshotOf(before.get(order.id)!), after: snapshotOf(order) })),
        ...plan.deletes.map((order) => ({ ...change(order), type: "RESET" as const, before: snapshotOf(order), after: { deleted: true } })),
    ];
    if (changes.length > 0) await tx.rMWorkOrderChange.createMany({ data: changes });
};

/**
 * BR9: saves the Discontinue item Work Orders of one month from the material view, recomputed inside the
 * transaction under the month lock (N2). Idempotent per actor and key (S11): a replay returns the first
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
        return await prisma.$transaction(async (tx): Promise<ResponseDiscontinueWorkOrderSaveDTO> => {
            // Unit lock SHARED before every other lock (flow.md → Lock order); the stage is read after the row locks (BR22).
            const units: SignOffUnit[] = [{ scope: "DISCONTINUE", ...period }];
            await lockUnits(tx, units, "SHARED");
            await lockDiscontinuePeriod(tx, period.month, period.year);
            // A parallel identical request that held the month lock first has stored its result by now.
            const concurrent = await findReplay(tx, scope, key, requestHash);
            if (concurrent) return concurrent;
            const rows = await loadMaterialRows(tx, period);
            const locked = await lockSaveRows(tx, rows, period);
            await assertUnitStage(tx, units, WRITER_GATE);
            const legacy = (await findLegacyUnitKeys(tx, units)).has(unitKeyOf(units[0]!));
            const plan = planSave(rows, locked, period, legacy);
            await applySave(tx, plan, period, actor.email, changeRowUnitIdentityOf(units[0]!));
            // BR14b: a WO above 0 ends the empty confirmation of the unit (the stage then reads DRAFT).
            if (plan.creates.length + plan.updates.length > 0) await endStaleEmptyConfirmations(tx, units, actor.email);
            const result = { created: plan.creates.length, updated: plan.updates.length, deleted: plan.deletes.length, skipped: plan.skipped, replayed: false };
            await tx.discontinueWorkOrderBatch.create({
                data: { ...period, idempotency_scope: scope, idempotency_key: key, request_hash: requestHash, result, created_by: actor.email },
            });
            return result;
        }, TX_OPTIONS);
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

type ReportColumn = (typeof DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS)[number];
type CsvValue = string | number | null;

const REPORT_COLUMNS: Record<ReportColumn, { label: string; cell: (row: MaterialRow) => CsvValue }> = {
    sku: { label: "SKU", cell: (row) => row.sku },
    name: { label: "Nama", cell: (row) => row.name },
    uom: { label: "Satuan", cell: (row) => row.uom },
    stock: { label: "Stok", cell: (row) => row.stock },
    open_po: { label: "Open PO", cell: (row) => row.open_po },
    total_need: { label: "Total Kebutuhan", cell: (row) => row.total_need },
    recommendation: { label: "Rekomendasi", cell: (row) => row.recommendation },
    work_order_status: { label: "Status Work Order", cell: (row) => row.work_order?.status ?? null },
    work_order_quantity: { label: "Kuantitas Work Order", cell: (row) => row.work_order?.quantity ?? null },
    // recommendation-approval BR2: the Priority of the WO of the row; the cell stays empty for a row with no WO (P2-R8-F2).
    work_order_priority: { label: "Priority", cell: (row) => row.work_order_priority ?? null },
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
 * S18 cap before any row read: an upper bound of the material rows of the month, the counted recipe components of
 * every anchored Discontinue FG item plus the items with a Discontinue item Work Order of the month.
 * One set query: each branch is read once and the two are merged with UNION (distinct item ids). A counted recipe line
 * of the FG item also proves BR1 (the FG item has a counted line), so BR1 needs no separate subquery. Old anchors and
 * old `rm_id` Work Orders never match (AB3).
 */
export const countMaterialCandidates = async (db: DiscontinueDb, period: Period): Promise<number> => {
    const [row] = await db.$queryRaw<Array<{ total: bigint }>>(Prisma.sql`
        SELECT COUNT(*) AS total FROM (
            SELECT l.component_item_id AS item_id
            FROM production_recipe_lines l
            JOIN items c ON c.id = l.component_item_id
            WHERE ${COUNTED_ITEM_SQL}
              AND EXISTS (SELECT 1 FROM items fg WHERE fg.id = l.recipe_item_id AND fg.type = 'FG' AND fg.status = 'DISCONTINUE' AND fg.deleted_at IS NULL)
              AND EXISTS (SELECT 1 FROM discontinue_anchors a WHERE a.item_id = l.recipe_item_id AND a.month = ${period.month} AND a.year = ${period.year})
            UNION
            SELECT w.item_id
            FROM rm_work_orders w
            WHERE w.source = 'DISCONTINUE' AND w.item_id IS NOT NULL AND w.month = ${period.month} AND w.year = ${period.year}
        ) candidates
    `);
    return Number(row?.total ?? 0);
};

/**
 * S18, S22: the raw rows that `loadMaterialRows` reads: the anchors of Discontinue FG items (BR1, the filter of the
 * anchor read, `DISCONTINUE_FG_WHERE`) plus the Discontinue item Work Orders of the month. One set query; the sum is what
 * the export compares with the cap, because the two reads together hold that many rows in memory.
 */
export const countMaterialReadRows = async (db: DiscontinueDb, period: Period): Promise<number> => {
    const [row] = await db.$queryRaw<Array<{ anchors: bigint; work_orders: bigint }>>(Prisma.sql`
        SELECT
            (SELECT COUNT(*) FROM discontinue_anchors a
             JOIN items fg ON fg.id = a.item_id
             WHERE a.month = ${period.month} AND a.year = ${period.year}
               AND fg.type = 'FG' AND fg.status = 'DISCONTINUE' AND fg.deleted_at IS NULL
               AND EXISTS (
                   SELECT 1 FROM production_recipe_lines l JOIN items c ON c.id = l.component_item_id
                   WHERE l.recipe_item_id = fg.id AND ${COUNTED_ITEM_SQL}
               )) AS anchors,
            (SELECT COUNT(*) FROM rm_work_orders w
             WHERE w.source = 'DISCONTINUE' AND w.item_id IS NOT NULL AND w.month = ${period.month} AND w.year = ${period.year}) AS work_orders
    `);
    return Number(row?.anchors ?? 0) + Number(row?.work_orders ?? 0);
};

/**
 * BR14: the material CSV of one month (BOM, CRLF). ALL exports every filtered row up to the cap;
 * SELECTED exports the chosen item ids and refuses an id that is no longer a material row (409).
 * Both checks run before any row read: the candidate rows (ALL) or the selected ids (SELECTED), and the raw anchor and
 * Work Order counts that the reads bound, so a month over the cap is refused here and never by a read (S18, S22).
 * @param maxRows the cap; the report cap, lowered only by a test.
 * @throws BadRequestError over the cap or without a period.
 * @throws ConflictError when a selected item is no longer a material row.
 */
export const buildMaterialReportCsv = async (
    db: DiscontinueDb,
    request: RequestDiscontinueMaterialReportDTO,
    maxRows: number = REPORT_MAX_ROWS,
): Promise<Buffer> => {
    const query = request.query;
    if (!query) throw new BadRequestError("Periode wajib diisi");
    const period = { month: query.month, year: query.year };
    assertWithinMaxRows(request.scope === "ALL" ? await countMaterialCandidates(db, period) : request.selected_ids.length, maxRows);
    assertWithinMaxRows(await countMaterialReadRows(db, period), maxRows);
    // SELECTED keeps the Priority filter of the screen (DS-B02): a selected row that left it is a 409 below, like the RM report.
    let rows = filterAndSortMaterials(
        await loadMaterialRows(db, period, maxRows),
        request.scope === "ALL" ? query : { sortBy: query.sortBy, order: query.order, priority: query.priority },
    );
    if (request.scope === "SELECTED") {
        const selected = new Set(request.selected_ids);
        rows = rows.filter((row) => selected.has(row.item_id));
        assertSelectedMembership(request.selected_ids, rows.map((row) => row.item_id));
    }
    const columns = request.columns ?? [...DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS];
    const lines = [
        columns.map((key) => csvCell(REPORT_COLUMNS[key].label)).join(","),
        ...rows.map((row) => columns.map((key) => csvCell(REPORT_COLUMNS[key].cell(row))).join(",")),
    ];
    return Buffer.from(`﻿${lines.join("\r\n")}\r\n`, "utf8");
};

/** S22: wait 10 s + run 45 s = 55 s, below the 60 s request timeout, so no query outlives the answer. */
export const MATERIAL_REPORT_TX_OPTIONS = {
    isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    maxWait: REPORT_TX_MAX_WAIT_MS,
    timeout: REPORT_TX_TIMEOUT_MS,
};

/** BR14 in one read-only RepeatableRead transaction, so every read sees one snapshot. */
export const reportCsv = (request: RequestDiscontinueMaterialReportDTO): Promise<Buffer> =>
    prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        return buildMaterialReportCsv(tx, request);
    }, MATERIAL_REPORT_TX_OPTIONS);
