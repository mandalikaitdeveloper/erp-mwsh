import { Prisma, type ItemType } from "@prisma/client";
import type {
    RequestAdjustItemStockFgDTO,
    RequestAdjustItemStockRmDTO,
    ResponseAdjustItemStockDTO,
} from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { ConflictError } from "../../../../../lib/errors.js";
import { stockRequestHash } from "../../../../../lib/stock-ledger.js";

// Write helpers of the item stock module (api.md → Behavior rules, S11). The module client is passed in, so the
// service stays the only file that imports config/prisma. This file holds the rules that every write shares.
// The adjust has no month: the movement time is the posting time on the server (item-stock-live BR4).

export type AdjustBody = RequestAdjustItemStockFgDTO | RequestAdjustItemStockRmDTO;

// The service answers the DTO plus the SKU, which the controller needs for the activity log (never sent to the client).
export type AdjustOutcome = { data: ResponseAdjustItemStockDTO; item_sku: string };

export type AdjustReplayClient = Pick<Prisma.TransactionClient, "itemStockMovement" | "warehouse" | "item">;

// Idempotency scope per actor (api.md → Behavior rules): the same key from another actor is a new request.
export const adjustScope = (actorId: string): string => `ITEM_STOCK_ADJUST:${actorId}`;

// The payload that a key stands for. Two requests with one key and another payload are a conflict (BR9, live BR12).
// The item type is part of it: FG and RM share one idempotency scope (api.md → Behavior rules). The hash holds no month.
export const adjustRequestHash = (itemType: ItemType, body: AdjustBody): string =>
    stockRequestHash({
        item_type: itemType,
        item_id: body.item_id,
        location_slug: body.location_slug,
        mode: body.mode,
        qty: new Prisma.Decimal(body.qty).toFixed(),
        reason: body.reason,
    });

// Returns the first result for an identical retry. A different payload on the same key is a conflict (BR9).
export async function findAdjustReplay(
    client: AdjustReplayClient,
    scope: string,
    key: string,
    requestHash: string,
): Promise<AdjustOutcome | null> {
    const movement = await client.itemStockMovement.findFirst({
        where: { idempotency_scope: scope, idempotency_key: key },
        select: { id: true, item_id: true, warehouse_id: true, created_at: true, movement_type: true, qty: true, qty_before: true, qty_after: true, request_hash: true },
    });
    if (!movement) return null;
    if (movement.request_hash !== requestHash) {
        throw new ConflictError("Kunci idempotensi sudah dipakai untuk permintaan lain", "IDEMPOTENCY_CONFLICT");
    }
    const [warehouse, item] = await Promise.all([
        // A movement of an outlet (S7f) has no Warehouse; the Warehouse adjust never replays one, so its slug stays empty.
        movement.warehouse_id === null ? null : client.warehouse.findUnique({ where: { id: movement.warehouse_id }, select: { slug: true } }),
        client.item.findUnique({ where: { id: movement.item_id }, select: { sku: true } }),
    ]);
    return {
        data: {
            movement: {
                id: movement.id,
                item_id: movement.item_id,
                location_slug: warehouse?.slug ?? "",
                created_at: movement.created_at,
                // Adjust writes IN and OUT only (data.md → Model rules); the other values never reach this function.
                movement_type: movement.movement_type as "IN" | "OUT",
                qty: Number(movement.qty),
                qty_before: Number(movement.qty_before),
                qty_after: Number(movement.qty_after),
            },
            replayed: true,
        },
        item_sku: item?.sku ?? "",
    };
}
