import type { ResponseItemDTO } from "@erp/shared/item/item.schema";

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
] as const;

const valueOf = (item: ResponseItemDTO, field: (typeof TRACKED_FIELDS)[number]): string =>
    JSON.stringify(field === "category" ? item.category.name : item[field]);

// BR15: the supplier row fields that the activity log tracks (data.md → "Supplier rows").
const SUPPLIER_FIELDS = ["unit_price", "currency", "min_buy", "lead_time", "is_preferred"] as const;

// S02: the activity description column holds 255 characters and the logger cuts the rest.
export const ACTIVITY_DESCRIPTION_MAX = 255;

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

// The item fields come first, then the supplier deltas. When the deltas alone would pass the
// column limit, the log keeps as many as fit and names the rest, so no value is silently cut.
const withSupplierDeltas = (head: string, changes: readonly string[], deltas: readonly string[]): string => {
    if (deltas.length === 0) return changes.length > 0 ? `${head}: ${changes.join(", ")}` : `${head}: no field changed`;
    let description = changes.length > 0 ? `${head}: ${changes.join(", ")}` : head;
    const firstLead = changes.length > 0 ? ", suppliers " : ": suppliers ";
    let listed = 0;
    for (const delta of deltas) {
        const hidden = deltas.length - listed - 1;
        const tail = hidden > 0 ? `; dan ${hidden} perubahan supplier lainnya` : "";
        const lead = listed === 0 ? firstLead : "; ";
        if (`${description}${lead}${delta}${tail}`.length > ACTIVITY_DESCRIPTION_MAX) break;
        description = `${description}${lead}${delta}`;
        listed += 1;
    }
    const hidden = deltas.length - listed;
    if (hidden === 0) return description;
    const lead = listed === 0 ? firstLead : "; ";
    return `${description}${lead}dan ${hidden} perubahan supplier lainnya`;
};

export const describeItemCreate = (item: ResponseItemDTO): string =>
    `Created ${item.type} item ${JSON.stringify(item.sku)}`;

export const describeItemUpdate = (before: ResponseItemDTO, after: ResponseItemDTO): string => {
    const changes = TRACKED_FIELDS.filter((field) => valueOf(before, field) !== valueOf(after, field)).map(
        (field) => `${field} ${valueOf(before, field)} -> ${valueOf(after, field)}`,
    );
    const head = `Updated ${after.type} item ${JSON.stringify(before.sku)}`;
    return withSupplierDeltas(head, changes, supplierDeltas(before, after));
};

export const describeItemTrash = (item: ResponseItemDTO): string =>
    `Moved ${item.type} item ${JSON.stringify(item.sku)} to Trash`;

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

export const describeBulkPlanPurchase = (type: ResponseItemDTO["type"], planPurchase: boolean, skus: string[]): string =>
    withSkus(`Set Rencanakan Pembelian ${planPurchase ? "on" : "off"} on ${skus.length} ${type} items`, skus);

export const describeCleanTrash = (type: ResponseItemDTO["type"], count: number, skus: string[], skipped = 0): string =>
    withSkus(`Cleaned ${count} ${type} items from Trash${skipped > 0 ? `, skipped ${skipped} with issuance` : ""}`, skus);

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
