import type { Prisma } from "@prisma/client";
import type {
    RequestItemStockOutletAdjustDTO,
    ResponseItemStockOutletAdjustDTO,
} from "@erp/shared/warehouse/item-stock/outlet/outlet.schema";
import { ConflictError } from "../../../../../lib/errors.js";
import { stockRequestHash } from "../../../../../lib/stock-ledger.js";

// Write helpers of the outlet adjust (docs/modules/warehouse/item-stock/api.md → S7f delta; README BR81; S11). The module client is passed
// in, so the service stays the only file that imports config/prisma. The adjust has no month: the movement time is the posting time.

// The id and the email of the account that posts. The controller takes them from the token, never from the body (S10).
export type OutletActor = { id: string; email: string };

// The service answers the DTO plus the SKU, which the controller needs for the activity log (never sent to the client).
export type OutletAdjustOutcome = { data: ResponseItemStockOutletAdjustDTO; item_sku: string };

export type OutletAdjustReplayClient = Pick<Prisma.TransactionClient, "itemStockMovement" | "outlet" | "item">;

// Idempotency scope per actor: the same key from another actor is a new request. The scope differs from the Warehouse adjust,
// so a Warehouse key and an outlet key never meet in the unique (scope, key) of the movements.
export const outletAdjustScope = (actorId: string): string => `OUTLET_ITEM_ADJUST:${actorId}`;

// The payload that a key stands for. Two requests with one key and another payload are a conflict (BR9, S11).
// The movement stores no notes, so notes are not part of the payload: they cannot change the stored result.
export const outletAdjustRequestHash = (body: RequestItemStockOutletAdjustDTO): string =>
    stockRequestHash({
        item_id: body.item_id,
        outlet_slug: body.outlet_slug,
        qty: body.qty,
        reason: body.reason,
    });

// Returns the first result for an identical retry. A different payload on the same key is a conflict.
export async function findOutletAdjustReplay(
    client: OutletAdjustReplayClient,
    scope: string,
    key: string,
    requestHash: string,
): Promise<OutletAdjustOutcome | null> {
    const movement = await client.itemStockMovement.findFirst({
        where: { idempotency_scope: scope, idempotency_key: key },
        select: { id: true, item_id: true, outlet_id: true, created_at: true, movement_type: true, qty: true, qty_before: true, qty_after: true, request_hash: true },
    });
    if (!movement) return null;
    if (movement.request_hash !== requestHash) {
        throw new ConflictError("Kunci idempotensi sudah dipakai untuk permintaan lain", "IDEMPOTENCY_CONFLICT");
    }
    const [outlet, item] = await Promise.all([
        movement.outlet_id === null ? null : client.outlet.findUnique({ where: { id: movement.outlet_id }, select: { slug: true } }),
        client.item.findUnique({ where: { id: movement.item_id }, select: { sku: true } }),
    ]);
    return {
        data: {
            movement: {
                id: movement.id,
                item_id: movement.item_id,
                outlet_slug: outlet?.slug ?? "",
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
