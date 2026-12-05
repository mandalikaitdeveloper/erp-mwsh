import type { ItemFGStockConditionDTO, ItemStockConditionMoveDTO, StockConditionDTO } from "@erp/shared/enums";
import type { ResponseItemStockItemDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";

type Balance = ResponseItemStockItemDTO["balances"][number];

export const CONDITION_LABELS: Record<ItemFGStockConditionDTO, string> = { GOOD: "Good", REJECT: "Reject", RETURN: "Return" };

/** The label of the condition of a document. The wire enum also names HOLD, which no FG document uses. */
export function conditionLabel(condition: StockConditionDTO): string {
    return condition === "HOLD" ? "Hold" : CONDITION_LABELS[condition];
}

interface ConditionMove {
    value: ItemStockConditionMoveDTO;
    from: ItemFGStockConditionDTO;
    to: ItemFGStockConditionDTO;
    label: string;
    /** The key that allows the move (README BR67; the permission matrix of ui.md). */
    key: PermissionKey;
}

// The order is the order of the "Perpindahan" list. There is no "Return → Good" (BR67).
export const CONDITION_MOVES: readonly ConditionMove[] = [
    { value: "GOOD_REJECT", from: "GOOD", to: "REJECT", label: "Good → Reject", key: PERMISSIONS.warehouse.itemStockFgReject },
    { value: "GOOD_RETURN", from: "GOOD", to: "RETURN", label: "Good → Return", key: PERMISSIONS.warehouse.itemStockFgReturn },
    { value: "RETURN_REJECT", from: "RETURN", to: "REJECT", label: "Return → Reject", key: PERMISSIONS.warehouse.itemStockFgReturn },
];

/** The moves that the user's keys allow. UX only: the backend `requirePerm` decides (FA01). */
export function allowedConditionMoves(has: (key: PermissionKey) => boolean): ConditionMove[] {
    return CONDITION_MOVES.filter((move) => has(move.key));
}

export function conditionMoveOf(value: ItemStockConditionMoveDTO): ConditionMove {
    const move = CONDITION_MOVES.find((item) => item.value === value);
    if (!move) throw new Error(`Unknown condition move ${value}`);
    return move;
}

export function conditionMoveValueOf(from: StockConditionDTO, to: StockConditionDTO): ItemStockConditionMoveDTO | undefined {
    return CONDITION_MOVES.find((move) => move.from === from && move.to === to)?.value;
}

/**
 * The quantity that the move can still take from its source at one Warehouse: Tersedia of Good, Sisa of Return. Both
 * come from the server fields only; the browser never derives them from balance and reservation (FD09). Undefined when the read has no value.
 */
export function conditionSourceQty(balance: Balance | undefined, from: ItemFGStockConditionDTO): number | undefined {
    if (!balance) return undefined;
    if (from === "GOOD") return balance.good_available_qty;
    if (from === "RETURN") return balance.return_available_qty ?? undefined;
    return undefined;
}
