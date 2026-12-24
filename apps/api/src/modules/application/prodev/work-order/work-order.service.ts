import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { RECOMMENDATION_APPROVAL_ERROR_CODE } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { BadRequestError, ConflictError, NotFoundError, ValidationError } from "../../../../lib/errors.js";
import { IDEMPOTENCY_CONFLICT_MESSAGE, assertSameRequest, hashRequest } from "../../../../lib/idempotency.js";
import { isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import { WRITER_GATE } from "../../forecast/internal/sign-off/recommendation-gate.shared.js";
import { assertUnitStage, endStaleEmptyConfirmations, lockUnits } from "../../forecast/internal/sign-off/recommendation-stage.shared.js";
import { changeRowUnitIdentityOf, type ChangeRowUnitIdentity } from "../../forecast/internal/sign-off/recommendation-unit-identity.shared.js";
import type { SignOffUnit } from "../../forecast/internal/sign-off/sign-off-content.shared.js";
import { PLANNED_COMPONENT_SQL } from "../internal/prodev.component.shared.js";
import { finishedProjection, lockOpenProjection, lockProjection, staleVersion } from "../internal/prodev.lock.shared.js";
import {
    ResponseProdevWorkOrderUpsertSchema,
    type RequestProdevWorkOrderDiscardDTO,
    type RequestProdevWorkOrderUpsertDTO,
    type ResponseProdevWorkOrderDiscardDTO,
    type ResponseProdevWorkOrderUpsertDTO,
} from "./work-order.schema.js";

type Db = Prisma.TransactionClient | typeof prisma;
type Result = ResponseProdevWorkOrderUpsertDTO["results"][number];

const TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 };
const UPSERT_SCOPE = "PRODEV_WORK_ORDER_UPSERT";
const IDEMPOTENCY_CONFLICT = "IDEMPOTENCY_CONFLICT";

export type ProdevActor = { id: string; email: string };
/** `replayed` is true when the stored first result is returned: the caller writes no activity log. */
export type UpsertOutcome = { result: ResponseProdevWorkOrderUpsertDTO; replayed: boolean };

type LockedOrder = {
    id: number;
    item_id: string;
    item_type: "FG" | "RM";
    month: number;
    year: number;
    status: "DRAFT" | "APPROVED";
    version: number;
    quantity: Prisma.Decimal;
};

/** The Prodev units of a Projection for some periods (BR21). The period of the request decides it: no group read is needed. */
const prodevUnits = (projectionId: string, periods: ReadonlyArray<{ month: number; year: number }>): SignOffUnit[] =>
    periods.map((period) => ({ scope: "PRODEV", projectionId, month: period.month, year: period.year }));

const orderKey = (order: { item_id: string; year: number; month: number }): string => `${order.item_id}|${order.year}|${order.month}`;

/** The unit identity of each period of a Projection (A29): a change row carries the unit that holds the WO when it changes. */
const identityByPeriod = (units: readonly SignOffUnit[]): ((period: { month: number; year: number }) => ChangeRowUnitIdentity) => {
    const identities = new Map(units.map((unit) => [`${unit.year}-${unit.month}`, changeRowUnitIdentityOf(unit)] as const));
    return (period) => identities.get(`${period.year}-${period.month}`) ?? changeRowUnitIdentityOf(null);
};

/**
 * BR16, AC23b: a new quantity cannot be below what the WO holds on PO lines, the sum of (allocated − cancelled) in the unit
 * of the item. 422 `WORK_ORDER_BELOW_ALLOCATED`, with the detail on the field `work_order_quantity`. One grouped read.
 */
const assertNotBelowAllocated = async (
    tx: Prisma.TransactionClient,
    changes: ReadonlyArray<{ workOrderId: number; quantity: number }>,
): Promise<void> => {
    if (changes.length === 0) return;
    const rows = await tx.pOWorkOrderAllocation.groupBy({
        by: ["work_order_id"],
        where: { work_order_id: { in: changes.map((change) => change.workOrderId) } },
        _sum: { allocated_qty: true, cancelled_qty: true },
    });
    const zero = new Prisma.Decimal(0);
    const held = new Map(rows.map((row) => [row.work_order_id, (row._sum.allocated_qty ?? zero).minus(row._sum.cancelled_qty ?? zero)]));
    for (const change of changes) {
        const heldQuantity = held.get(change.workOrderId);
        if (!heldQuantity || !heldQuantity.gt(change.quantity)) continue;
        const message = `Qty tidak boleh di bawah qty yang sudah dialokasikan (${heldQuantity.toString()})`;
        throw new ValidationError(message, [{ code: "custom", path: ["work_order_quantity"], message }], 422, RECOMMENDATION_APPROVAL_ERROR_CODE.WORK_ORDER_BELOW_ALLOCATED);
    }
};
const snapshot = (order: { quantity: Prisma.Decimal; status: string; version: number }) => ({
    quantity: order.quantity.toNumber(), status: order.status, version: order.version,
});

/** The stored first result of an identical retry. The same key with another payload is a 409 (BR18, S11). */
const findReplay = async (
    db: Db,
    scope: string,
    key: string,
    requestHash: string,
): Promise<ResponseProdevWorkOrderUpsertDTO | null> => {
    const batch = await db.prodevWorkOrderBatch.findUnique({
        where: { idempotency_scope_idempotency_key: { idempotency_scope: scope, idempotency_key: key } },
        select: { request_hash: true, result: true },
    });
    if (!batch) return null;
    assertSameRequest(batch.request_hash, requestHash, IDEMPOTENCY_CONFLICT);
    return ResponseProdevWorkOrderUpsertSchema.parse(batch.result);
};

/**
 * Creates or updates DRAFT Prodev Work Orders of one Projection (BR18). The replay check runs first,
 * then the Projection lock and guard, then the item and Work Order rows lock (BR20). A stale or `APPROVED`
 * row refuses the whole batch. Results follow the request order. Every row is an item Work Order (BR11): `item_id` and
 * `item_type` set, `rm_id` null; an old `rm_id` row is never read or changed (BR1).
 * An item that is in no member recipe and has no Prodev Work Order of the Projection is refused (nothing is written).
 * Throws NotFoundError (unknown or old Projection, or an item that is not a planned component), BadRequestError,
 * ConflictError (STALE_VERSION, IDEMPOTENCY_CONFLICT, or a state conflict).
 */
export const upsert = async (
    projectionId: string,
    data: RequestProdevWorkOrderUpsertDTO,
    actor: ProdevActor,
): Promise<UpsertOutcome> => {
    const scope = `${UPSERT_SCOPE}:${actor.id}`;
    const requestHash = hashRequest({
        projection_id: projectionId,
        rows: data.rows.map((row) => ({
            item_id: row.item_id, month: row.month, year: row.year, quantity: row.quantity,
            expected_work_order_id: row.expected_work_order_id, expected_version: row.expected_version,
        })),
    });
    const replay = await findReplay(prisma, scope, data.idempotency_key, requestHash);
    if (replay) return { result: replay, replayed: true };

    try {
        return await prisma.$transaction(async (tx): Promise<UpsertOutcome> => {
            // Unit locks SHARED before the Projection and row locks (flow.md → Concurrency).
            const units = prodevUnits(projectionId, data.rows);
            await lockUnits(tx, units, "SHARED");
            const locked = await lockProjection(tx, projectionId);
            // A parallel identical request that held the lock first has stored its result by now.
            const concurrent = await findReplay(tx, scope, data.idempotency_key, requestHash);
            if (concurrent) return { result: concurrent, replayed: true };
            if (locked.status !== "OPEN") throw finishedProjection();

            // The components in one pass by id, `FOR SHARE` (BR20): the Work Order rows reference them (Restrict). A planned
            // component is an RM item or a bought FG item (ID5); anything else is unknown here.
            const itemIds = [...new Set(data.rows.map((row) => row.item_id))];
            const items = await tx.$queryRaw<Array<{ id: string; type: "FG" | "RM" }>>(Prisma.sql`
                SELECT i.id, i.type FROM "items" i
                WHERE i.id IN (${Prisma.join(itemIds)}) AND i.is_others = FALSE AND i.deleted_at IS NULL AND ${PLANNED_COMPONENT_SQL}
                ORDER BY i.id FOR SHARE OF i`);
            if (items.length !== itemIds.length) throw new NotFoundError("Satu atau lebih material tidak ditemukan");
            const typeById = new Map(items.map((item) => [item.id, item.type]));

            const existing = await tx.$queryRaw<LockedOrder[]>(Prisma.sql`
                SELECT id, item_id, item_type, month, year, status, version, quantity FROM "rm_work_orders"
                WHERE prodev_projection_id = ${projectionId} AND item_id IN (${Prisma.join(itemIds)})
                ORDER BY id FOR UPDATE`);
            const orderByKey = new Map(existing.map((order) => [orderKey(order), order]));
            await assertUnitStage(tx, units, WRITER_GATE);

            // Fix B: the item must be in a member recipe or already have a Prodev Work Order of this Projection.
            const known = new Set(existing.map((order) => order.item_id));
            if (itemIds.some((id) => !known.has(id))) {
                const inRecipe = await tx.$queryRaw<Array<{ component_item_id: string }>>(Prisma.sql`
                    SELECT DISTINCT l.component_item_id FROM "production_recipe_lines" l
                    JOIN "prodev_projection_members" m ON m.item_id = l.recipe_item_id
                    WHERE m.projection_id = ${projectionId} AND l.component_item_id IN (${Prisma.join(itemIds)})`);
                for (const row of inRecipe) known.add(row.component_item_id);
                if (itemIds.some((id) => !known.has(id))) {
                    throw new BadRequestError("Material tidak termasuk dalam BOM anggota Proyeksi ini");
                }
            }

            const creates: typeof data.rows = [];
            const updates: Array<{ row: (typeof data.rows)[number]; order: LockedOrder }> = [];
            for (const row of data.rows) {
                const order = orderByKey.get(orderKey(row));
                const expectsRow = row.expected_work_order_id !== null;
                if (!order) {
                    if (expectsRow) throw staleVersion("Work Order sudah berubah. Muat ulang lalu coba lagi.");
                    creates.push(row);
                    continue;
                }
                if (!expectsRow || order.id !== row.expected_work_order_id || order.version !== row.expected_version) {
                    throw staleVersion("Work Order sudah berubah. Muat ulang lalu coba lagi.");
                }
                if (order.status !== "DRAFT") throw new ConflictError("Work Order sudah disetujui dan tidak bisa diubah");
                updates.push({ row, order });
            }
            // BR16: a quantity below what the WO holds on PO lines is refused; the revise already set the WO to DRAFT.
            await assertNotBelowAllocated(tx, updates.map(({ row, order }) => ({ workOrderId: order.id, quantity: row.quantity })));
            const identityOf = identityByPeriod(units);

            const created = creates.length === 0
                ? []
                : await tx.rMWorkOrder.createManyAndReturn({
                    data: creates.map((row) => ({
                        item_id: row.item_id,
                        item_type: typeById.get(row.item_id)!,
                        month: row.month,
                        year: row.year,
                        quantity: row.quantity,
                        source: "PRODEV",
                        prodev_projection_id: projectionId,
                        created_by: actor.email,
                        updated_by: actor.email,
                    })),
                    select: { id: true, item_id: true, item_type: true, month: true, year: true, quantity: true, status: true, version: true },
                });
            const updated = updates.length === 0
                ? []
                : await tx.$queryRaw<LockedOrder[]>(Prisma.sql`
                    UPDATE "rm_work_orders" AS w
                    SET quantity = v.quantity, version = w.version + 1, updated_by = ${actor.email}, updated_at = NOW() AT TIME ZONE 'UTC'
                    FROM unnest(
                        ${updates.map(({ order }) => order.id)}::int[],
                        ${updates.map(({ row }) => String(row.quantity))}::numeric[],
                        ${updates.map(({ order }) => order.version)}::int[]
                    ) AS v(id, quantity, version)
                    WHERE w.id = v.id AND w.version = v.version AND w.status = 'DRAFT' AND w.prodev_projection_id = ${projectionId}
                    RETURNING w.id, w.item_id, w.item_type, w.month, w.year, w.status, w.version, w.quantity`);
            if (updated.length !== updates.length) throw staleVersion("Work Order sudah berubah. Muat ulang lalu coba lagi.");

            const orderBefore = new Map(updates.map(({ order }) => [order.id, order]));
            await tx.rMWorkOrderChange.createMany({
                data: [
                    ...created.flatMap((order) => (order.item_id === null || order.item_type === null ? [] : [{
                        item_id: order.item_id, item_type: order.item_type, month: order.month, year: order.year, work_order_id: order.id,
                        ...identityOf(order), type: "CREATED" as const, before: Prisma.DbNull, after: snapshot(order), created_by: actor.email,
                    }])),
                    ...updated.map((order) => ({
                        item_id: order.item_id, item_type: order.item_type, month: order.month, year: order.year, work_order_id: order.id,
                        ...identityOf(order), type: "QUANTITY_UPDATED" as const, before: snapshot(orderBefore.get(order.id)!), after: snapshot(order),
                        created_by: actor.email,
                    })),
                ],
            });
            // BR14b: a quantity above 0 ends the empty confirmation of its unit (the stage then reads DRAFT).
            await endStaleEmptyConfirmations(tx, prodevUnits(projectionId, data.rows.filter((row) => row.quantity > 0)), actor.email);

            const resultByKey = new Map<string, Omit<Result, "item_id">>([
                ...created.flatMap((order): Array<[string, Omit<Result, "item_id">]> => (order.item_id === null ? [] : [[orderKey({ ...order, item_id: order.item_id }), {
                    month: order.month, year: order.year, work_order_id: order.id, version: order.version,
                    status: "DRAFT", quantity: order.quantity.toNumber(), action: "CREATED",
                }]])),
                ...updated.map((order): [string, Omit<Result, "item_id">] => [orderKey(order), {
                    month: order.month, year: order.year, work_order_id: order.id, version: order.version,
                    status: "DRAFT", quantity: Number(order.quantity), action: "UPDATED",
                }]),
            ]);
            const result: ResponseProdevWorkOrderUpsertDTO = {
                results: data.rows.map((row) => ({
                    item_id: row.item_id,
                    ...resultByKey.get(orderKey(row))!,
                })),
            };
            await tx.prodevWorkOrderBatch.create({
                data: {
                    projection_id: projectionId,
                    idempotency_scope: scope,
                    idempotency_key: data.idempotency_key,
                    request_hash: requestHash,
                    result,
                    created_by: actor.email,
                },
            });
            return { result, replayed: false };
        }, TX_OPTIONS);
    } catch (error) {
        // The key is taken by a request on another Projection: same payload cannot match, so it is a conflict.
        if (isPrismaUniqueError(error)) {
            const concurrent = await findReplay(prisma, scope, data.idempotency_key, requestHash);
            if (concurrent) return { result: concurrent, replayed: true };
            throw new ConflictError(IDEMPOTENCY_CONFLICT_MESSAGE, IDEMPOTENCY_CONFLICT);
        }
        throw error;
    }
};

/**
 * Discards DRAFT Prodev Work Orders (BR20). Each row carries its version. An `APPROVED` row, a stale row,
 * or a Work Order with a PO allocation refuses the whole batch. Writes a RESET history row per Work Order.
 * Throws NotFoundError for an id that is not a Work Order of this Projection.
 */
export const discard = async (
    projectionId: string,
    data: RequestProdevWorkOrderDiscardDTO,
    actorEmail: string,
): Promise<ResponseProdevWorkOrderDiscardDTO> =>
    prisma.$transaction(async (tx) => {
        const ids = data.rows.map((row) => row.work_order_id);
        // Unit keys come from a read without a lock; the unit locks come before the Projection and row locks.
        const periods = await tx.rMWorkOrder.findMany({
            where: { id: { in: ids }, prodev_projection_id: projectionId, item_id: { not: null } }, select: { month: true, year: true, item_id: true },
        });
        const units = prodevUnits(projectionId, periods);
        await lockUnits(tx, units, "SHARED");
        await lockOpenProjection(tx, projectionId);
        // PY2: the items of the WOs `FOR SHARE` after the Projection lock, as the upsert does. A WO of an item in Trash is
        // not found, so a restore brings it back. The `deleted_at` filter is read under the lock (L354).
        const itemIds = [...new Set(periods.flatMap((period) => (period.item_id === null ? [] : [period.item_id])))];
        if (itemIds.length > 0) {
            const liveItems = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
                SELECT i.id FROM "items" i WHERE i.id IN (${Prisma.join(itemIds)}) AND i.deleted_at IS NULL ORDER BY i.id FOR SHARE OF i`);
            if (liveItems.length !== itemIds.length) throw new NotFoundError("Work Order Prodev tidak ditemukan");
        }
        const orders = await tx.$queryRaw<LockedOrder[]>(Prisma.sql`
            SELECT id, item_id, item_type, month, year, status, version, quantity FROM "rm_work_orders"
            WHERE id IN (${Prisma.join(ids)}) AND prodev_projection_id = ${projectionId} AND item_id IS NOT NULL
            ORDER BY id FOR UPDATE`);
        if (orders.length !== ids.length) throw new NotFoundError("Work Order Prodev tidak ditemukan");
        await assertUnitStage(tx, units, WRITER_GATE);
        const orderById = new Map(orders.map((order) => [order.id, order]));
        for (const row of data.rows) {
            const order = orderById.get(row.work_order_id)!;
            if (order.version !== row.expected_version) throw staleVersion("Work Order sudah berubah. Muat ulang lalu coba lagi.");
            if (order.status !== "DRAFT") throw new ConflictError("Work Order sudah disetujui dan tidak bisa dihapus");
        }
        if (await tx.pOWorkOrderAllocation.count({ where: { work_order_id: { in: ids } } }) > 0) {
            throw new ConflictError("Work Order dipakai Purchase Order dan tidak bisa dihapus");
        }
        const identityOf = identityByPeriod(units);
        await tx.rMWorkOrderChange.createMany({
            data: orders.map((order) => ({
                item_id: order.item_id, item_type: order.item_type, month: order.month, year: order.year, work_order_id: order.id,
                ...identityOf(order), type: "RESET" as const, before: snapshot(order), after: { deleted: true }, created_by: actorEmail,
            })),
        });
        const deleted = await tx.rMWorkOrder.deleteMany({ where: { id: { in: ids }, status: "DRAFT", prodev_projection_id: projectionId } });
        if (deleted.count !== ids.length) throw staleVersion("Work Order sudah berubah. Muat ulang lalu coba lagi.");
        return { discarded_count: deleted.count, work_order_ids: ids };
    }, TX_OPTIONS);
