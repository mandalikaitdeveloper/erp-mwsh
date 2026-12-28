import type { SupplierCurrencyDTO } from "@erp/shared";
import type { PoActionBlockerDTO } from "@erp/shared/purchase/po/po-action.schema";
import type { ResponseMergePreviewDTO } from "@erp/shared/purchase/po/merge/merge.schema";
import type { BlockerStripItem } from "@/components/ui/blocker-strip";
import { formatQuantity } from "@/lib/utils";
import { formatCurrencyAmount, formatUnitPrice } from "@/lib/utils/currency";
import { formatSignOffPeriod } from "@/lib/utils/print-signature";
import { PO_BLOCKER_ACTION_TEXT, PO_BLOCKER_CAUSE_TEXT, poBlockerOwnersText } from "@/features/purchase/po/po-blocker-text";
import { PURCHASE_ORDER_PRIORITY_SUMMARY_LABELS, RM_WORK_ORDER_PRIORITY_LABELS } from "@/features/purchase/po/po.labels";

type Period = { year: number; month: number };
type DifferenceValue = ResponseMergePreviewDTO["differences"][number]["result"];
type PreviewDraft = ResponseMergePreviewDTO["drafts"][number];

/** "Desember 2026, Januari 2027": the periods of a draft or of the result, oldest first as the server sends them. */
export const periodsText = (periods: readonly Period[]): string =>
    periods.length === 0 ? "–" : periods.map((period) => formatSignOffPeriod(period.month, period.year)).join(", ");

const dayFormat = new Intl.DateTimeFormat("id-ID", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
const ISO_DAY = /^\d{4}-\d{2}-\d{2}/;

/** ui.md U6 wording: "10 Jan 2027". Anything that is not an ISO day stays as the server sent it. */
const dayText = (value: string): string => (ISO_DAY.test(value) ? dayFormat.format(new Date(value)) : value);

/** The Priority badge text of a draft (PU1 BR4). A draft without line has none. */
export const prioritySummaryText = (summary: PreviewDraft["priority_summary"]): string | null =>
    summary === null ? null : PURCHASE_ORDER_PRIORITY_SUMMARY_LABELS[summary];

type Kind = "date" | "money" | "unit_price" | "priority" | "text";
/** The `differences[].field` keys of the ARC table (api.md → Merge differences). Any other field shows its raw name. */
const DIFFERENCE_FIELDS: Readonly<Record<string, { label: string; lineLabel?: string; kind: Kind }>> = {
    exchange_rate: { label: "Kurs", kind: "text" },
    po_date: { label: "Tanggal PO", kind: "date" },
    expected_delivery_date: { label: "ETA", kind: "date" },
    payment_terms: { label: "Termin pembayaran", kind: "text" },
    charges: { label: "Biaya dan diskon", kind: "money" },
    vat: { label: "PPN", kind: "text" },
    notes: { label: "Catatan", lineLabel: "Catatan baris", kind: "text" },
    unit_price: { label: "Harga satuan", kind: "unit_price" },
    manual_priority: { label: "Priority baris", kind: "priority" },
};

const priorityLabel = (value: string): string =>
    value === "PRIORITY" || value === "NON_PRIORITY" ? RM_WORK_ORDER_PRIORITY_LABELS[value] : value;

function valueText(kind: Kind, value: DifferenceValue, currency: SupplierCurrencyDTO): string {
    if (value === null) return "kosong";
    if (typeof value === "boolean") return value ? "Ya" : "Tidak";
    if (typeof value === "number") {
        if (kind === "money") return formatCurrencyAmount(value, currency);
        if (kind === "unit_price") return formatUnitPrice(value, currency);
        return formatQuantity(value, 4);
    }
    if (kind === "date") return dayText(value);
    if (kind === "priority") return priorityLabel(value);
    return value;
}

export interface DifferenceItem {
    key: string;
    label: string;
    /** One text per draft that holds a value: "10 Jan 2027 (DPO-001)". */
    values: string[];
    result: string;
}

/**
 * The rows of "Perbedaan" (BR8, BR24): the value of each draft and the value that the merge keeps. A draft without a value stays
 * out. A line row names `line_slug` only: `itemNameOf` gives the item name of that line of the main draft.
 */
export function differenceItems(
    preview: ResponseMergePreviewDTO,
    currency: SupplierCurrencyDTO,
    itemNameOf: (lineSlug: string) => string | undefined = () => undefined,
): DifferenceItem[] {
    const labelOf = new Map(preview.drafts.map((draft) => [draft.slug, draft.label]));
    return preview.differences.map((difference, index) => {
        const known = DIFFERENCE_FIELDS[difference.field];
        const kind = known?.kind ?? "text";
        const fieldLabel = difference.line_slug === null ? known?.label : (known?.lineLabel ?? known?.label);
        const itemName = difference.line_slug === null ? undefined : itemNameOf(difference.line_slug);
        return {
            key: `${difference.field}-${difference.line_slug ?? "header"}-${index}`,
            label: `${fieldLabel ?? difference.field}${itemName === undefined ? "" : ` (${itemName})`}`,
            values: difference.values
                .filter((entry) => entry.value !== null)
                .map((entry) => `${valueText(kind, entry.value, currency)} (${labelOf.get(entry.slug) ?? entry.slug})`),
            result: difference.result === null && kind === "money" ? "tidak dibawa" : valueText(kind, difference.result, currency),
        };
    });
}

/** "3 draft · 3 RM · Rp3.100.000 · Mixed Priority · Termin 30% Rp780.000, 70% Rp1.820.000". Empty without a result. */
export function summaryText(preview: ResponseMergePreviewDTO, currency: SupplierCurrencyDTO): string | null {
    const { result } = preview;
    if (result === null) return null;
    const parts = [`${preview.drafts.length} draft`, `${result.lines.length} RM`, formatCurrencyAmount(result.total_amount, currency)];
    const priority = prioritySummaryText(result.priority_summary);
    if (priority !== null) parts.push(priority);
    if (result.payment_terms.length > 0) {
        parts.push(`Termin ${result.payment_terms.map((term) => `${formatQuantity(term.percent_of_total)}% ${formatCurrencyAmount(term.amount, currency)}`).join(", ")}`);
    }
    return parts.join(" · ");
}

type Details = NonNullable<PoActionBlockerDTO["details"]>;
/** A `details` key of the ARC table (api.md → Blocker details keys): a text or a number as text. */
const detailText = (details: PoActionBlockerDTO["details"], key: string): string | null => {
    const value = (details as Details | null)?.[key];
    if (typeof value === "string" && value !== "") return value;
    if (typeof value === "number") return String(value);
    return null;
};
/** `periods`: an array of `{ year, month }`, oldest first. */
const detailPeriods = (details: PoActionBlockerDTO["details"]): string | null => {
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

interface BlockerContext {
    drafts: readonly { slug: string; label: string }[];
    /** The currency of each draft as the page read it, by slug. */
    currencyOf: (slug: string) => string | undefined;
}

/**
 * The strip rows of a merge refusal (BR20). The cause text and the names it holds come from the `details` keys of the ARC table:
 * `item_name`, `draft_label`, `currency`, `line_count`, `periods`. A draft cause comes as one blocker per draft; the currency
 * rows of all drafts form one strip row with one line per draft. Without the keys, the base text shows, and the currency lines
 * come from the drafts that the page read. A name the server does not send stays out.
 */
export function mergeBlockerItems(blockers: readonly PoActionBlockerDTO[], context: BlockerContext): BlockerStripItem[] {
    const labelOf = new Map(context.drafts.map((draft) => [draft.slug, draft.label]));
    const currencyLines = blockers.flatMap((blocker) => {
        const label = blocker.cause === "CURRENCY_MISMATCH" ? detailText(blocker.details, "draft_label") : null;
        const currency = blocker.cause === "CURRENCY_MISMATCH" ? detailText(blocker.details, "currency") : null;
        return label === null || currency === null ? [] : [`${label} menggunakan currency ${currency}`];
    });
    const items: BlockerStripItem[] = [];
    blockers.forEach((blocker, index) => {
        const base = PO_BLOCKER_CAUSE_TEXT[blocker.cause];
        let lines = [base];
        let details: string[] = [];
        const itemName = detailText(blocker.details, "item_name");
        if (blocker.cause === "CURRENCY_MISMATCH") {
            // One row for every currency blocker: the first one carries the lines of all of them.
            if (blockers.findIndex((other) => other.cause === "CURRENCY_MISMATCH") !== index) return;
            details = currencyLines.length > 0 ? currencyLines : context.drafts.flatMap((draft) => {
                const currency = context.currencyOf(draft.slug);
                return currency === undefined ? [] : [`${draft.label} menggunakan currency ${currency}`];
            });
        } else if (blocker.cause === "PAID_TERM" || blocker.cause === "LEGACY_LINE") {
            const label = detailText(blocker.details, "draft_label");
            const names = label !== null ? [label] : blocker.item_slugs.flatMap((slug) => labelOf.get(slug) ?? []);
            if (names.length > 0) lines = [`${base}: ${names.join(", ")}`];
        } else if (blocker.cause === "RESULT_OVER_LIMIT") {
            const count = detailText(blocker.details, "line_count");
            if (count !== null) lines = [`${base} (${count})`];
        } else if (blocker.cause === "SAME_ITEM_OTHER_MONTH_WO" && itemName !== null) {
            const periods = detailPeriods(blocker.details);
            lines = [`${base}: ${itemName}${periods === null ? "" : ` (${periods})`}`];
        } else if (blocker.cause === "SAME_ITEM_OTHER_WO" && itemName !== null) {
            lines = [`${base}: ${itemName}`];
        }
        items.push({
            key: `${blocker.cause}-${index}`,
            lines,
            details,
            owners: poBlockerOwnersText(blocker.owners),
            action: PO_BLOCKER_ACTION_TEXT[blocker.action],
        });
    });
    return items;
}
