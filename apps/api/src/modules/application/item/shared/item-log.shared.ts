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
] as const;

const valueOf = (item: ResponseItemDTO, field: (typeof TRACKED_FIELDS)[number]): string =>
    JSON.stringify(field === "category" ? item.category.name : item[field]);

export const describeItemCreate = (item: ResponseItemDTO): string =>
    `Created ${item.type} item ${JSON.stringify(item.sku)}`;

export const describeItemUpdate = (before: ResponseItemDTO, after: ResponseItemDTO): string => {
    const changes = TRACKED_FIELDS.filter((field) => valueOf(before, field) !== valueOf(after, field)).map(
        (field) => `${field} ${valueOf(before, field)} -> ${valueOf(after, field)}`,
    );
    const head = `Updated ${after.type} item ${JSON.stringify(before.sku)}`;
    return changes.length > 0 ? `${head}: ${changes.join(", ")}` : `${head}: no field changed`;
};

export const describeItemTrash = (item: ResponseItemDTO): string =>
    `Moved ${item.type} item ${JSON.stringify(item.sku)} to Trash`;

export const describeItemRestore = (item: ResponseItemDTO): string =>
    `Restored ${item.type} item ${JSON.stringify(item.sku)} from Trash`;

export const describePermanentDelete = (type: ResponseItemDTO["type"], sku: string): string =>
    `Permanently deleted ${type} item ${JSON.stringify(sku)} from Trash`;

export const describeBulkOthers = (type: ResponseItemDTO["type"], isOthers: boolean, skus: string[]): string =>
    `Set Others ${isOthers ? "on" : "off"} on ${skus.length} ${type} items: ${skus.map((sku) => JSON.stringify(sku)).join(", ")}`;

export const describeCleanTrash = (type: ResponseItemDTO["type"], count: number, skus: string[]): string =>
    `Cleaned ${count} ${type} items from Trash${count > 0 ? `: ${skus.map((sku) => JSON.stringify(sku)).join(", ")}` : ""}`;

export const describeBulkStatus = (
    type: ResponseItemDTO["type"],
    status: ResponseItemDTO["status"],
    skus: string[],
): string => `Set status ${status} on ${skus.length} ${type} items: ${skus.map((sku) => JSON.stringify(sku)).join(", ")}`;

// S18: the report log names the type, the scope, and the column count. It never holds a row value.
export const describeItemReport = (
    type: "FG" | "RM",
    request: { scope: "ALL" | "SELECTED"; columns?: readonly string[] | undefined },
): string => `Report ${type.toLowerCase()} item: csv, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`;
