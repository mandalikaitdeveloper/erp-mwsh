import type { PoActionBlockerDTO } from "@erp/shared/purchase/po/po-action.schema";
import type { BlockerStripItem } from "@/components/ui/blocker-strip";
import { formatQuantity } from "@/lib/utils";
import { formatSignOffPeriod } from "@/lib/utils/print-signature";
import { PO_BLOCKER_ACTION_TEXT, PO_BLOCKER_CAUSE_TEXT, poBlockerOwnersText } from "@/features/purchase/po/po-blocker-text";

type Details = NonNullable<PoActionBlockerDTO["details"]>;

/** A `details` key of the ARC table (api.md → Blocker details keys): a text or a number as text. */
export const blockerDetailText = (details: PoActionBlockerDTO["details"], key: string): string | null => {
    const value = (details as Details | null)?.[key];
    if (typeof value === "string" && value !== "") return value;
    if (typeof value === "number") return String(value);
    return null;
};

const blockerDetailNumber = (details: PoActionBlockerDTO["details"], key: string): number | null => {
    const value = (details as Details | null)?.[key];
    return typeof value === "number" ? value : null;
};

/** `periods`: an array of `{ year, month }`, oldest first. */
const blockerDetailPeriods = (details: PoActionBlockerDTO["details"]): string | null => {
    const value = (details as Details | null)?.periods;
    if (!Array.isArray(value)) return null;
    const months = value.flatMap((entry): string[] => {
        if (typeof entry === "object" && entry !== null && !Array.isArray(entry) && typeof entry.year === "number" && typeof entry.month === "number") {
            return [formatSignOffPeriod(entry.month, entry.year)];
        }
        return [];
    });
    return months.length === 0 ? null : months.join(", ");
};

/** `work_order_ids`: an array of numbers, ascending. */
const blockerDetailWorkOrders = (details: PoActionBlockerDTO["details"]): string | null => {
    const value = (details as Details | null)?.work_order_ids;
    if (!Array.isArray(value)) return null;
    const ids = value.filter((id): id is number => typeof id === "number");
    return ids.length === 0 ? null : `WO ${ids.join(", ")}`;
};

/** Causes whose `item_slugs` hold draft slugs or nothing: the "<n> baris" count would be wrong for them. */
const DRAFT_LEVEL_CAUSES: ReadonlySet<PoActionBlockerDTO["cause"]> = new Set(["CURRENCY_MISMATCH", "PAID_TERM", "LEGACY_LINE", "RESULT_OVER_LIMIT"]);

/** What a page knows that the blocker does not send. Used only when a `details` key is missing. */
export interface BlockerRowFallback {
    /** The label of a draft by slug, for `PAID_TERM` and `LEGACY_LINE` without `draft_label`. */
    draftLabelOf?: (slug: string) => string | undefined;
    /** The currency lines of the drafts the page read, for `CURRENCY_MISMATCH` without `draft_label` and `currency`. */
    currencyLines?: () => string[];
}

interface BlockerRowText {
    lines: string[];
    details: string[];
}

function rowText(blocker: PoActionBlockerDTO, fallback: BlockerRowFallback): BlockerRowText {
    const { cause, details } = blocker;
    const base = PO_BLOCKER_CAUSE_TEXT[cause];
    const itemName = blockerDetailText(details, "item_name");
    const named = itemName === null ? base : `${base}: ${itemName}`;
    switch (cause) {
        case "PAID_TERM":
        case "LEGACY_LINE": {
            const label = blockerDetailText(details, "draft_label");
            const names = label !== null ? [label] : blocker.item_slugs.flatMap((slug) => fallback.draftLabelOf?.(slug) ?? []);
            return { lines: [names.length > 0 ? `${base}: ${names.join(", ")}` : base], details: [] };
        }
        case "RESULT_OVER_LIMIT": {
            const count = blockerDetailText(details, "line_count");
            return { lines: [count === null ? base : `${base} (${count})`], details: [] };
        }
        case "SAME_ITEM_OTHER_MONTH_WO": {
            const periods = blockerDetailPeriods(details);
            return { lines: [itemName === null || periods === null ? named : `${named} (${periods})`], details: [] };
        }
        case "SAME_ITEM_OTHER_WO": {
            const workOrders = blockerDetailWorkOrders(details);
            return { lines: [named], details: workOrders === null ? [] : [workOrders] };
        }
        case "UNALLOCATED_QUANTITY": {
            const rest = blockerDetailNumber(details, "quantity");
            const unit = blockerDetailText(details, "unit");
            if (rest === null || itemName === null) return { lines: [base], details: [] };
            return { lines: [`${base}: sisa ${formatQuantity(rest)}${unit === null ? "" : ` ${unit}`} (${itemName})`], details: [] };
        }
        case "QUANTITY_MISMATCH": {
            const quantity = blockerDetailNumber(details, "quantity");
            const original = blockerDetailNumber(details, "original_quantity");
            const unit = blockerDetailText(details, "unit");
            const suffix = unit === null ? "" : ` ${unit}`;
            const pair = quantity === null || original === null ? [] : [`Qty ${formatQuantity(quantity)}${suffix} dari awal ${formatQuantity(original)}${suffix}`];
            return { lines: [named], details: pair };
        }
        case "BELOW_MIN_ORDER_QUANTITY": {
            const quantity = blockerDetailNumber(details, "quantity");
            const minimum = blockerDetailNumber(details, "min_quantity");
            const unit = blockerDetailText(details, "unit");
            const suffix = unit === null ? "" : ` ${unit}`;
            return { lines: [named], details: quantity === null || minimum === null ? [] : [`Qty ${formatQuantity(quantity)}${suffix}, MOQ ${formatQuantity(minimum)}${suffix}`] };
        }
        case "CURRENCY_ADJUSTMENT_NEEDED": {
            const link = blockerDetailText(details, "link_currency");
            const draft = blockerDetailText(details, "draft_currency");
            return { lines: [named], details: link === null || draft === null ? [] : [`Currency link ${link}, currency draft ${draft}`] };
        }
        case "ONE_ACTIVE_PO_PER_MONTH": {
            const message = blockerDetailText(details, "message");
            return { lines: [named], details: message === null ? [] : [message] };
        }
        default:
            return { lines: [named], details: itemName === null && !DRAFT_LEVEL_CAUSES.has(cause) && blocker.item_slugs.length > 0 ? [`${blocker.item_slugs.length} baris`] : [] };
    }
}

const currencyLineOf = (blocker: PoActionBlockerDTO): string[] => {
    const label = blocker.cause === "CURRENCY_MISMATCH" ? blockerDetailText(blocker.details, "draft_label") : null;
    const currency = blocker.cause === "CURRENCY_MISMATCH" ? blockerDetailText(blocker.details, "currency") : null;
    return label === null || currency === null ? [] : [`${label} menggunakan currency ${currency}`];
};

/**
 * The strip rows of a list of blockers (ui.md Blockers; api.md → Blocker details keys). An item cause gives one row per item, a
 * draft cause one row per draft. The currency rows of all drafts form one row with one line per draft. A missing key leaves its
 * name out, and the base cause text stays.
 */
export function blockerStripItems(blockers: readonly PoActionBlockerDTO[], fallback: BlockerRowFallback = {}): BlockerStripItem[] {
    const currencyLines = blockers.flatMap(currencyLineOf);
    const firstCurrency = blockers.findIndex((blocker) => blocker.cause === "CURRENCY_MISMATCH");
    const items: BlockerStripItem[] = [];
    blockers.forEach((blocker, index) => {
        let text = rowText(blocker, fallback);
        if (blocker.cause === "CURRENCY_MISMATCH") {
            if (firstCurrency !== index) return;
            text = { lines: text.lines, details: currencyLines.length > 0 ? currencyLines : fallback.currencyLines?.() ?? [] };
        }
        items.push({
            key: `${blocker.cause}-${index}`,
            lines: text.lines,
            details: text.details,
            owners: poBlockerOwnersText(blocker.owners),
            action: PO_BLOCKER_ACTION_TEXT[blocker.action],
        });
    });
    return items;
}
