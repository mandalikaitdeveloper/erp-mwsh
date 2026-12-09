import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../../../lib/errors.js";
import { IDEMPOTENCY_CONFLICT_MESSAGE, assertSameRequest, hashRequest } from "../../../../lib/idempotency.js";
import { isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import { hasKey } from "../../../../lib/utils/has-key.js";
import { WRITER_GATE } from "../../forecast/internal/sign-off/recommendation-gate.shared.js";
import { assertUnitStage, lockUnits } from "../../forecast/internal/sign-off/recommendation-stage.shared.js";
import type { SignOffUnit } from "../../forecast/internal/sign-off/sign-off-content.shared.js";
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
    rm_id: string;
    month: number;
    year: number;
    status: "DRAFT" | "APPROVED";
    version: number;
    quantity: Prisma.Decimal;
};

/** The Prodev units of a Projection for some periods (BR21). The period of the request decides it: no group read is needed. */
const prodevUnits = (projectionId: string, periods: ReadonlyArray<{ month: number; year: number }>): SignOffUnit[] =>
    periods.map((period) => ({ scope: "PRODEV", projectionId, month: period.month, year: period.year }));

const orderKey = (order: { rm_id: string; year: number; month: number }): string => `${order.rm_id}|${order.year}|${order.month}`;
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
 * then the Projection lock and guard, then the RM and Work Order rows lock (N2). A stale or `APPROVED`
 * row refuses the whole batch. Results follow the request order.
 * An RM that is in no member BOM and has no Prodev Work Order of the Projection is refused (nothing is written).
 * Throws NotFoundError, BadRequestError, ConflictError (STALE_VERSION, IDEMPOTENCY_CONFLICT, or a state conflict).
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
            rm_slug: row.rm_slug, month: row.month, year: row.year, quantity: row.quantity,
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

            const slugs = [...new Set(data.rows.map((row) => row.rm_slug))];
            const rms = await tx.$queryRaw<Array<{ id: string; slug: string }>>(Prisma.sql`
                SELECT id, slug FROM "raw_materials"
                WHERE slug IN (${Prisma.join(slugs)}) AND is_others = false AND deleted_at IS NULL
                ORDER BY id FOR SHARE`);
            if (rms.length !== slugs.length) throw new NotFoundError("Satu atau lebih bahan baku tidak ditemukan");
            const rmIdBySlug = new Map(rms.map((rm) => [rm.slug, rm.id]));

            const existing = await tx.$queryRaw<LockedOrder[]>(Prisma.sql`
                SELECT id, rm_id, month, year, status, version, quantity FROM "rm_work_orders"
                WHERE prodev_projection_id = ${projectionId} AND item_id IS NULL AND rm_id IN (${Prisma.join(rms.map((rm) => rm.id))})
                ORDER BY id FOR UPDATE`);
            const orderByKey = new Map(existing.map((order) => [orderKey(order), order]));
            await assertUnitStage(tx, units, WRITER_GATE);

            // Fix B: the RM must be in a member BOM or already have a Prodev Work Order of this Projection.
            const known = new Set(existing.map((order) => order.rm_id));
            if (rms.some((rm) => !known.has(rm.id))) {
                const inBom = await tx.$queryRaw<Array<{ rm_id: string }>>(Prisma.sql`
                    SELECT DISTINCT i.rm_id FROM "fg_recipe_items" i
                    JOIN "prodev_projection_members" m ON m.fg_id = i.fg_id
                    WHERE m.projection_id = ${projectionId} AND i.rm_id IN (${Prisma.join(rms.map((rm) => rm.id))})`);
                for (const row of inBom) known.add(row.rm_id);
                if (rms.some((rm) => !known.has(rm.id))) {
                    throw new BadRequestError("Bahan baku tidak termasuk dalam BOM anggota Proyeksi ini");
                }
            }

            const creates: typeof data.rows = [];
            const updates: Array<{ row: (typeof data.rows)[number]; order: LockedOrder }> = [];
            for (const row of data.rows) {
                const order = orderByKey.get(orderKey({ rm_id: rmIdBySlug.get(row.rm_slug)!, year: row.year, month: row.month }));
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

            const created = creates.length === 0
                ? []
                : await tx.rMWorkOrder.createManyAndReturn({
                    data: creates.map((row) => ({
                        rm_id: rmIdBySlug.get(row.rm_slug)!,
                        month: row.month,
                        year: row.year,
                        quantity: row.quantity,
                        source: "PRODEV",
                        prodev_projection_id: projectionId,
                        created_by: actor.email,
                        updated_by: actor.email,
                    })),
                    select: { id: true, rm_id: true, month: true, year: true, quantity: true, status: true, version: true },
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
                    RETURNING w.id, w.rm_id, w.month, w.year, w.status, w.version, w.quantity`);
            if (updated.length !== updates.length) throw staleVersion("Work Order sudah berubah. Muat ulang lalu coba lagi.");

            const orderBefore = new Map(updates.map(({ order }) => [order.id, order]));
            await tx.rMWorkOrderChange.createMany({
                data: [
                    ...created.map((order) => ({
                        rm_id: order.rm_id, month: order.month, year: order.year, work_order_id: order.id,
                        type: "CREATED" as const, before: Prisma.DbNull, after: snapshot(order), created_by: actor.email,
                    })),
                    ...updated.map((order) => ({
                        rm_id: order.rm_id, month: order.month, year: order.year, work_order_id: order.id,
                        type: "QUANTITY_UPDATED" as const, before: snapshot(orderBefore.get(order.id)!), after: snapshot(order),
                        created_by: actor.email,
                    })),
                ],
            });

            const resultByKey = new Map<string, Omit<Result, "rm_slug">>([
                ...created.filter(hasKey("rm_id")).map((order): [string, Omit<Result, "rm_slug">] => [orderKey(order), {
                    month: order.month, year: order.year, work_order_id: order.id, version: order.version,
                    status: "DRAFT", quantity: order.quantity.toNumber(), action: "CREATED",
                }]),
                ...updated.map((order): [string, Omit<Result, "rm_slug">] => [orderKey(order), {
                    month: order.month, year: order.year, work_order_id: order.id, version: order.version,
                    status: "DRAFT", quantity: Number(order.quantity), action: "UPDATED",
                }]),
            ]);
            const result: ResponseProdevWorkOrderUpsertDTO = {
                results: data.rows.map((row) => ({
                    rm_slug: row.rm_slug,
                    ...resultByKey.get(orderKey({ rm_id: rmIdBySlug.get(row.rm_slug)!, year: row.year, month: row.month }))!,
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
        const periods = await tx.rMWorkOrder.findMany({ where: { id: { in: ids }, prodev_projection_id: projectionId }, select: { month: true, year: true } });
        const units = prodevUnits(projectionId, periods);
        await lockUnits(tx, units, "SHARED");
        await lockOpenProjection(tx, projectionId);
        const orders = await tx.$queryRaw<LockedOrder[]>(Prisma.sql`
            SELECT id, rm_id, month, year, status, version, quantity FROM "rm_work_orders"
            WHERE id IN (${Prisma.join(ids)}) AND prodev_projection_id = ${projectionId} AND item_id IS NULL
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
        await tx.rMWorkOrderChange.createMany({
            data: orders.map((order) => ({
                rm_id: order.rm_id, month: order.month, year: order.year, work_order_id: order.id,
                type: "RESET" as const, before: snapshot(order), after: { deleted: true }, created_by: actorEmail,
            })),
        });
        const deleted = await tx.rMWorkOrder.deleteMany({ where: { id: { in: ids }, status: "DRAFT", prodev_projection_id: projectionId } });
        if (deleted.count !== ids.length) throw staleVersion("Work Order sudah berubah. Muat ulang lalu coba lagi.");
        return { discarded_count: deleted.count, work_order_ids: ids };
    }, TX_OPTIONS);
