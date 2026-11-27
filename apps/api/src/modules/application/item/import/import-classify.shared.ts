import type { ItemTypeValue } from "../shared/item.shared.js";

// One rule for the preview and the worker (BR10): the SKU decides, and the type of the existing row
// must match the type of the import. A SKU of the other type is a row error, live or in Trash (BR2).

export type ExistingImportItem = { type: ItemTypeValue; deleted_at: Date | null };

export type ImportClassification =
    | { result: "create" | "update" | "restore" }
    | { result: "error"; message: string };

export const SKU_TAKEN_MESSAGE = "SKU sudah dipakai item lain";

export const classifyImportRow = (type: ItemTypeValue, existing: ExistingImportItem | undefined): ImportClassification => {
    if (!existing) return { result: "create" };
    if (existing.type !== type) return { result: "error", message: `SKU sudah dipakai item ${existing.type}` };
    return { result: existing.deleted_at === null ? "update" : "restore" };
};
