import type { ResponseItemDTO } from "@erp/shared/item/item.schema";
import { withoutControlChars } from "../../../lib/log-text.js";

// AC20: the activity description names every changed field with its old and new value.
// JSON.stringify quotes each value and escapes control characters from user input.
const TRACKED_FIELDS = [
    "sku",
    "name",
    "category",
    "unit",
    "status",
    "description",
    "size",
    "gender",
    "min_stock",
    "is_others",
    // BR15: the FG setting "Rencanakan Pembelian" is logged like the other fields.
    "plan_purchase",
    // qc special-test-required BR3: the flag "Wajib uji khusus".
    "special_test_required",
] as const;

const valueOf = (item: ResponseItemDTO, field: (typeof TRACKED_FIELDS)[number]): string =>
    JSON.stringify(field === "category" ? item.category.name : item[field]);

// BR15: the supplier row fields that the activity log tracks (data.md → "Supplier rows").
const SUPPLIER_FIELDS = ["unit_price", "currency", "min_buy", "lead_time", "is_preferred"] as const;

// S02: the activity description column holds 255 characters and the logger cuts the rest.
export const ACTIVITY_DESCRIPTION_MAX = 255;

// BR12, W2-1: the logger prepends "[act-as <target email>] " before its own 255 cap, so a
// description must budget what remains of the column. The prefix mirrors
// `lib/activity-logger.ts` → `describeFor`; that file owns the cap, this one keeps the room.
export const activityDescriptionBudget = (actAsTargetEmail?: string): number =>
    ACTIVITY_DESCRIPTION_MAX - (actAsTargetEmail === undefined ? 0 : `[act-as ${actAsTargetEmail}] `.length);

type SupplierRow = NonNullable<ResponseItemDTO["suppliers"]>[number];

const supplierFieldChanges = (before: SupplierRow, after: SupplierRow): string =>
    SUPPLIER_FIELDS.filter((field) => before[field] !== after[field])
        .map((field) => `${field} ${JSON.stringify(before[field])} -> ${JSON.stringify(after[field])}`)
        .join(", ");

// BR15, W-B1a-1: only a changed row enters the description, so one change among the five rows is
// never cut by the 255-character column. The order follows the response: preferred first, then the
// supplier name, then the id.
const supplierDeltas = (before: ResponseItemDTO, after: ResponseItemDTO): string[] => {
    const afterBySlug = new Map((after.suppliers ?? []).map((row) => [row.supplier_slug, row]));
    const deltas: string[] = [];
    for (const row of before.suppliers ?? []) {
        const next = afterBySlug.get(row.supplier_slug);
        if (!next) {
            deltas.push(`-${row.supplier_slug}`);
            continue;
        }
        afterBySlug.delete(row.supplier_slug);
        const fields = supplierFieldChanges(row, next);
        if (fields.length > 0) deltas.push(`~${row.supplier_slug} ${fields}`);
    }
    for (const slug of afterBySlug.keys()) deltas.push(`+${slug}`);
    return deltas;
};

const OMITTED_SUPPLIERS = (hidden: number): string => `dan ${hidden} perubahan supplier lainnya`;
const OMITTED_FIELDS = (hidden: number): string => `dan ${hidden} field lainnya`;
// Characters held back from the item fields for one supplier delta beside its omitted count.
const SUPPLIER_ROOM = 40;

// Keeps as many entries as fit in `budget` and names the rest, so a count is never cut in half.
const listWithin = (
    entries: readonly string[],
    budget: number,
    omitted: (hidden: number) => string,
    separator = ", ",
): string => {
    let text = "";
    let shown = 0;
    for (const entry of entries) {
        const hidden = entries.length - shown - 1;
        const tail = hidden > 0 ? `${separator}${omitted(hidden)}` : "";
        const candidate = text === "" ? `${entry}${tail}` : `${text}${separator}${entry}${tail}`;
        if (candidate.length > budget) break;
        text = text === "" ? entry : `${text}${separator}${entry}`;
        shown += 1;
    }
    if (shown === entries.length) return text;
    const hidden = entries.length - shown;
    const summary = text === "" ? omitted(hidden) : `${text}${separator}${omitted(hidden)}`;
    return summary.length > budget ? text : summary;
};

// The item fields come first, then the supplier deltas. W2-1: the supplier rows carry the audit
// need of BR15, so their block reserves room for the omitted count; when the column is tight the
// item fields shorten in front of it and the supplier count stays whole.
const withSupplierDeltas = (
    head: string,
    changes: readonly string[],
    deltas: readonly string[],
    budget: number,
): string => {
    const prefix = `${head}: `;
    if (deltas.length === 0) {
        if (changes.length === 0) return `${prefix}no field changed`;
        const text = listWithin(changes, budget - prefix.length, OMITTED_FIELDS);
        return text === "" ? head : `${prefix}${text}`;
    }
    const supplierLead = "suppliers ";
    const itemSupplierLead = ", suppliers ";
    const tail = (hidden: number): string => (hidden > 0 ? `; ${OMITTED_SUPPLIERS(hidden)}` : "");
    // The supplier block keeps room for one delta next to its count, so the item fields give way
    // first. The reserve is a character count, not money: no rounding primitive applies (R013).
    const itemBudget = Math.max(
        0,
        budget - prefix.length - supplierLead.length - tail(deltas.length).length - SUPPLIER_ROOM,
    );
    const itemText = changes.length > 0 && itemBudget > 0 ? listWithin(changes, itemBudget, OMITTED_FIELDS) : "";
    const lead = itemText === "" ? supplierLead : itemSupplierLead;
    const supplierBudget = budget - prefix.length - itemText.length - lead.length;
    const supplierText = listWithin(deltas, supplierBudget, OMITTED_SUPPLIERS, "; ");
    if (supplierText === "") return itemText === "" ? head : `${prefix}${itemText}`;
    return `${prefix}${itemText}${lead}${supplierText}`;
};

export const describeItemCreate = (item: Pick<ResponseItemDTO, "type" | "sku">): string =>
    `Created ${item.type} item ${JSON.stringify(item.sku)}`;

// F2 A-F2-2: the FG Builder writes one row per new RM item (the text of an RM create) and one recipe row.
// S26, L139: the SKU is user input, so it loses its control characters before it enters the line.
export const describeBuilderRecipe = (sku: string, lineCount: number): string =>
    `Resep ${withoutControlChars(sku)}: ${lineCount} bahan`;

export const describeItemUpdate = (
    before: ResponseItemDTO,
    after: ResponseItemDTO,
    maxLength = ACTIVITY_DESCRIPTION_MAX,
): string => {
    const changes = TRACKED_FIELDS.filter((field) => valueOf(before, field) !== valueOf(after, field)).map(
        (field) => `${field} ${valueOf(before, field)} -> ${valueOf(after, field)}`,
    );
    const head = `Updated ${after.type} item ${JSON.stringify(before.sku)}`;
    return withSupplierDeltas(head, changes, supplierDeltas(before, after), maxLength);
};

export const describeItemTrash = (item: ResponseItemDTO): string =>
    `Moved ${item.type} item ${JSON.stringify(item.sku)} to Trash`;

// BR36: one row names both the Trash and the deleted recipe. Without a recipe the row names the Trash only (S02).
export const describeItemTrashWithRecipe = (item: ResponseItemDTO, removedLines: number): string =>
    removedLines > 0
        ? `Moved ${item.type} item ${JSON.stringify(item.sku)} to Trash and deleted its recipe (${removedLines} lines)`
        : describeItemTrash(item);

export const describeItemRestore = (item: ResponseItemDTO): string =>
    `Restored ${item.type} item ${JSON.stringify(item.sku)} from Trash`;

export const describePermanentDelete = (type: ResponseItemDTO["type"], sku: string): string =>
    `Permanently deleted ${type} item ${JSON.stringify(sku)} from Trash`;

// S02: the activity description column holds 255 characters and the logger cuts the rest. A bulk
// action writes the count, as many quoted SKUs as fit, and "dan N lainnya" for the rest, so the
// count is never cut.
const withSkus = (head: string, skus: readonly string[]): string => {
    const quoted = skus.map((sku) => JSON.stringify(sku));
    const rest = (shown: number): string => (shown < quoted.length ? ` dan ${quoted.length - shown} lainnya` : "");
    let shown = 0;
    let list = "";
    while (shown < quoted.length) {
        const next = `${list}${shown === 0 ? "" : ", "}${quoted[shown]}`;
        if (`${head}: ${next}${rest(shown + 1)}`.length > ACTIVITY_DESCRIPTION_MAX) break;
        list = next;
        shown += 1;
    }
    if (quoted.length === 0) return head;
    return shown === 0 ? `${head}${rest(0)}` : `${head}: ${list}${rest(shown)}`;
};

export const describeBulkOthers = (type: ResponseItemDTO["type"], isOthers: boolean, skus: string[]): string =>
    withSkus(`Set Others ${isOthers ? "on" : "off"} on ${skus.length} ${type} items`, skus);

// qc special-test-required BR3: turning the setting off also clears "Wajib uji khusus". The SKUs whose flag was on are the ones
// worth naming, so they take the list; the count of all rows stays in the head.
export const describeBulkPlanPurchase = (
    type: ResponseItemDTO["type"],
    planPurchase: boolean,
    skus: string[],
    clearedSkus: readonly string[] = [],
): string => {
    const head = `Set Rencanakan Pembelian ${planPurchase ? "on" : "off"} on ${skus.length} ${type} items`;
    return clearedSkus.length === 0
        ? withSkus(head, skus)
        : withSkus(`${head}; cleared Wajib uji khusus on ${clearedSkus.length}`, clearedSkus);
};

// BR26, F4, BR19: each skipped Trash item counts once, under its first reason in this order: issuance, stock, recipe,
// component, forecast (S8: an FG item keeps its forecast parameter row, a Restrict key, so it never leaves Trash),
// then purchase (S4-1 D11: a PO line holds a Restrict key and is never deleted).
export type CleanTrashSkips = { issuance: number; stock: number; recipe: number; component: number; forecast: number; purchase: number };

export const describeCleanTrash = (
    type: ResponseItemDTO["type"],
    count: number,
    skus: string[],
    skips: CleanTrashSkips = { issuance: 0, stock: 0, recipe: 0, component: 0, forecast: 0, purchase: 0 },
): string => {
    const skipped = skips.issuance + skips.stock + skips.recipe + skips.component + skips.forecast + skips.purchase;
    const forecastNote = skips.forecast > 0 ? `, forecast ${skips.forecast}` : "";
    const purchaseNote = skips.purchase > 0 ? `, purchase ${skips.purchase}` : "";
    const note = skipped > 0
        ? `, skipped ${skipped} (issuance ${skips.issuance}, stock ${skips.stock}, recipe ${skips.recipe}, component ${skips.component}${forecastNote}${purchaseNote})`
        : "";
    return withSkus(`Cleaned ${count} ${type} items from Trash${note}`, skus);
};

export const describeBulkStatus = (
    type: ResponseItemDTO["type"],
    status: ResponseItemDTO["status"],
    skus: string[],
): string => withSkus(`Set status ${status} on ${skus.length} ${type} items`, skus);

// S18: the report log names the type, the scope, and the column count. It never holds a row value.
export const describeItemReport = (
    type: "FG" | "RM",
    request: { scope: "ALL" | "SELECTED"; columns?: readonly string[] | undefined },
): string => `Report ${type.toLowerCase()} item: csv, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`;
