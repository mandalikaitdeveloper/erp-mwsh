import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import type { ItemTypeValue } from "../shared/item.shared.js";

// One rule for the preview and the worker (BR10): the SKU decides, and the type of the existing row
// must match the type of the import. A SKU of the other type is a row error, live or in Trash (BR2).
// Unit conversion BR14 (N6): an item with a conversion keeps the base unit of that conversion. The
// import never sets or clears a conversion, so a row that moves the item to another unit is a row error.

export type ExistingImportItem = {
    type: ItemTypeValue;
    deleted_at: Date | null;
    // The slug of the base unit of the stored conversion; null or absent when the item has none.
    conversion_base_unit_slug?: string | null;
};

export type ImportClassification =
    | { result: "create" | "update" | "restore" }
    | { result: "error"; message: string };

export const SKU_TAKEN_MESSAGE = "SKU sudah dipakai item lain";
export const UNIT_CONVERSION_BASE_MESSAGE = "Satuan harus sama dengan satuan dasar konversi item. Hapus konversi di item dulu";

// The slug rule is the one of the unit master (`findOrCreateUnits`), so the match ignores case and spacing.
const movesAwayFromConversionBase = (existing: ExistingImportItem, unit: string): boolean =>
    !!existing.conversion_base_unit_slug && normalizeSlug(unit.trim()) !== existing.conversion_base_unit_slug;

export const classifyImportRow = (
    type: ItemTypeValue,
    existing: ExistingImportItem | undefined,
    unit?: string,
): ImportClassification => {
    if (!existing) return { result: "create" };
    if (existing.type !== type) return { result: "error", message: `SKU sudah dipakai item ${existing.type}` };
    if (unit !== undefined && movesAwayFromConversionBase(existing, unit)) {
        return { result: "error", message: UNIT_CONVERSION_BASE_MESSAGE };
    }
    return { result: existing.deleted_at === null ? "update" : "restore" };
};
