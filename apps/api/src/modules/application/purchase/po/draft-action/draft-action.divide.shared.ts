import { Prisma } from "@prisma/client";
import type { PoActionBlockerDTO } from "@erp/shared/purchase/po/po-action.schema";
import { ValidationError } from "../../../../../lib/errors.js";
import { itemUnitQuantity } from "../../../../../lib/item-unit-quantity.js";
import { derivePurchaseOrderSource } from "../../internal/purchase-order.shared.js";
import { poActionBlocker } from "./draft-action.blockers.shared.js";

// The rules of a divided line that the split and the supplier change share (draft-move-panel plan N2; draft-flexibility README BR11,
// BR19; draft-move-panel README BR4, BR13). Pure: each function takes the planned pieces and reads no database.

const ZERO = new Prisma.Decimal(0);

/** What the rules read of a line. */
export type DivideLine = {
    slug: string;
    item_id: string | null;
    itemName: string;
    itemType: "FG" | "RM" | null;
    itemUnitName: string | null;
    lineUnitName: string | null;
    ratio: { n: string; d: string } | null;
};

/** One piece of a line: a quantity (line unit) that lands in one draft, with the allocation pieces it carries. `draft` is any key of the caller. */
export type PlannedSegment = {
    line: DivideLine;
    qty: Prisma.Decimal;
    draft: number;
    pieces: ReadonlyArray<{ allocated_qty: Prisma.Decimal; recommendation_sign_off_id: string | null }>;
};

export type Refusal = { blocker: PoActionBlockerDTO; message: string };

/** BR11: a quantity in the item unit is whole for an FG item and has at most 2 decimals for an RM item. Nothing is rounded. */
export const assertUnitPrecision = (line: DivideLine, quantity: Prisma.Decimal, cell: Array<string | number>): void => {
    if (line.itemType === null || line.itemUnitName === null || line.ratio === null) return;
    try {
        itemUnitQuantity({ type: line.itemType, unit: { name: line.itemUnitName } }, quantity.toFixed(), line.ratio, line.lineUnitName ?? line.itemUnitName, cell);
    } catch (error) {
        // AC18: a precision refusal answers 400 on its own cell, the same shape as the request validator. Nothing is written.
        if (error instanceof ValidationError) throw new ValidationError(error.message, [{ path: cell, message: error.message }], 400);
        throw error;
    }
};

export const itemUnitQtyOf = (line: Pick<DivideLine, "ratio">, qty: Prisma.Decimal): Prisma.Decimal =>
    line.ratio === null ? qty : qty.mul(line.ratio.n).div(line.ratio.d);

/** The source of a resulting draft, with the rounding of `recomputeDraft`: the plan and the write agree. */
export const plannedSource = (segments: readonly PlannedSegment[]) => derivePurchaseOrderSource(segments.map((segment) => ({
    ordered: itemUnitQtyOf(segment.line, segment.qty).toDecimalPlaces(2), allocated: segment.pieces.reduce((sum, piece) => sum.plus(piece.allocated_qty), ZERO),
})));

/**
 * BR19 (S4-1 BR11) between the result drafts: an item without a Recommendation allocation lands in two drafts that are not
 * `MANUAL`. The plan refuses it before any write. The rule query would name the new draft, and the rollback removes that draft.
 */
export const dividedItemRefusal = (segments: readonly PlannedSegment[]): Refusal | null => {
    const held = new Map<string, { name: string; drafts: Set<number>; slugs: Set<string> }>();
    for (const draft of new Set(segments.map((segment) => segment.draft))) {
        const group = segments.filter((segment) => segment.draft === draft);
        if (plannedSource(group) === "MANUAL") continue;
        for (const { line, pieces } of group) {
            if (line.item_id === null || pieces.some((piece) => piece.recommendation_sign_off_id !== null)) continue;
            const entry = held.get(line.item_id) ?? { name: line.itemName, drafts: new Set<number>(), slugs: new Set<string>() };
            entry.drafts.add(draft);
            entry.slugs.add(line.slug);
            held.set(line.item_id, entry);
        }
    }
    const divided = [...held.values()].filter((entry) => entry.drafts.size > 1).sort((a, b) => a.name.localeCompare(b.name, "id"));
    if (divided.length === 0) return null;
    const names = divided.map((entry) => entry.name).join(", ");
    const message = `${names} tidak bisa dibagi ke beberapa draft: satu item hanya boleh ada di satu PO aktif per bulan. Pindahkan seluruh jumlahnya ke satu draft.`;
    return { blocker: poActionBlocker("ONE_ACTIVE_PO_PER_MONTH", { itemSlugs: divided.flatMap((entry) => [...entry.slugs]), details: { message } }), message };
};

/** Indonesian grouping, 2 decimals only when they are not 0 (the text of api.md → Blockers). */
export const formatQuantity = (value: Prisma.Decimal): string => {
    const [whole = "0", fraction = "00"] = value.toFixed(2).split(".");
    const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return fraction === "00" ? grouped : `${grouped},${fraction}`;
};

/** BR11, BR4: the requested quantity is more than the line holds. */
export const quantityMismatchRefusal = (line: DivideLine, quantity: Prisma.Decimal, original: Prisma.Decimal): Refusal => {
    const unit = line.lineUnitName ?? line.itemUnitName ?? "";
    return {
        blocker: poActionBlocker("QUANTITY_MISMATCH", {
            itemSlugs: [line.slug], details: { item_name: line.itemName, quantity: quantity.toNumber(), original_quantity: original.toNumber(), unit },
        }),
        message: `Quantity Mismatch: ${formatQuantity(quantity)} dari ${formatQuantity(original)} ${unit} (${line.itemName})`,
    };
};
