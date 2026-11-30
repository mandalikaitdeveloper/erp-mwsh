import { Prisma, type ItemType } from "@prisma/client";
import { currentPeriodMonth, periodMonthDiff } from "@erp/shared/lib/period-month";
import {
    ITEM_STOCK_ADJUST_MAX_MONTHS_BACK,
    type RequestAdjustItemStockFgDTO,
    type RequestAdjustItemStockRmDTO,
    type ResponseAdjustItemStockDTO,
} from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { BadRequestError, ConflictError } from "../../../../../lib/errors.js";
import { stockRequestHash } from "../../../../../lib/stock-ledger.js";
import { formatPeriodMonth } from "../../stock/stock.utils.js";

// Write helpers of the item stock module (api.md → Behavior rules, S11). The module client is passed in, so the
// service stays the only file that imports config/prisma. This file holds the rules that every write shares.

export type AdjustBody = RequestAdjustItemStockFgDTO | RequestAdjustItemStockRmDTO;

// The service answers the DTO plus the SKU, which the controller needs for the activity log (never sent to the client).
export type AdjustOutcome = { data: ResponseAdjustItemStockDTO; item_sku: string };

export type AdjustReplayClient = Pick<Prisma.TransactionClient, "itemStockMovement" | "warehouse" | "item">;

// Idempotency scope per actor (api.md → Behavior rules): the same key from another actor is a new request.
export const adjustScope = (actorId: string): string => `ITEM_STOCK_ADJUST:${actorId}`;

// The payload that a key stands for. Two requests with one key and another payload are a conflict (BR9).
// The item type is part of it: FG and RM share one idempotency scope (api.md → Behavior rules).
export const adjustRequestHash = (itemType: ItemType, body: AdjustBody): string =>
    stockRequestHash({
        item_type: itemType,
        item_id: body.item_id,
        location_slug: body.location_slug,
        period_month: body.period_month,
        mode: body.mode,
        qty: new Prisma.Decimal(body.qty).toFixed(),
        reason: body.reason,
    });

// BR14: the current Asia/Jakarta month or one of the 6 months before it. A future month is refused.
export function assertAdjustPeriod(period: Date, now: Date = new Date()): void {
    const monthsBack = periodMonthDiff(formatPeriodMonth(period), currentPeriodMonth(now));
    if (monthsBack < 0 || monthsBack > ITEM_STOCK_ADJUST_MAX_MONTHS_BACK) {
        throw new BadRequestError(
            "Bulan di luar jangkauan koreksi (maks 6 bulan ke belakang, tidak boleh bulan depan)",
            "STOCK_PERIOD_INVALID",
        );
    }
}

// Returns the first result for an identical retry. A different payload on the same key is a conflict (BR9).
export async function findAdjustReplay(
    client: AdjustReplayClient,
    scope: string,
    key: string,
    requestHash: string,
): Promise<AdjustOutcome | null> {
    const movement = await client.itemStockMovement.findFirst({
        where: { idempotency_scope: scope, idempotency_key: key },
        select: { id: true, item_id: true, warehouse_id: true, period_month: true, movement_type: true, qty: true, qty_before: true, qty_after: true, request_hash: true },
    });
    if (!movement) return null;
    if (movement.request_hash !== requestHash) {
        throw new ConflictError("Kunci idempotensi sudah dipakai untuk permintaan lain", "IDEMPOTENCY_CONFLICT");
    }
    const [warehouse, item] = await Promise.all([
        client.warehouse.findUnique({ where: { id: movement.warehouse_id }, select: { slug: true } }),
        client.item.findUnique({ where: { id: movement.item_id }, select: { sku: true } }),
    ]);
    return {
        data: {
            movement: {
                id: movement.id,
                item_id: movement.item_id,
                location_slug: warehouse?.slug ?? "",
                period_month: formatPeriodMonth(movement.period_month),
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
