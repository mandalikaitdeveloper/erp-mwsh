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
