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

// BR15: the supplier rows before and after as JSON tuples (slug, unit price, currency, MOQ,
// lead time, preferred), preferred first as the response returns them.
const supplierValue = (item: ResponseItemDTO): string =>
    JSON.stringify((item.suppliers ?? []).map((row) => [
        row.supplier_slug,
        row.unit_price,
        row.currency,
        row.min_buy,
        row.lead_time,
        row.is_preferred,
    ]));

export const describeItemCreate = (item: ResponseItemDTO): string =>
    `Created ${item.type} item ${JSON.stringify(item.sku)}`;

export const describeItemUpdate = (before: ResponseItemDTO, after: ResponseItemDTO): string => {
    const changes = TRACKED_FIELDS.filter((field) => valueOf(before, field) !== valueOf(after, field)).map(
        (field) => `${field} ${valueOf(before, field)} -> ${valueOf(after, field)}`,
    );
    const suppliersBefore = supplierValue(before);
    if (suppliersBefore !== supplierValue(after)) changes.push(`suppliers ${suppliersBefore} -> ${supplierValue(after)}`);
    const head = `Updated ${after.type} item ${JSON.stringify(before.sku)}`;
    return changes.length > 0 ? `${head}: ${changes.join(", ")}` : `${head}: no field changed`;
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
export const ACTIVITY_DESCRIPTION_MAX = 255;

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
