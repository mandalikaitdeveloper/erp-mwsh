import { ParamItemSchema } from "@erp/shared/item/item.schema";
import { validateItemListSearch } from "@/features/item/item-search";

/** The FG Builder side panel of the FG list (ui.md → FG Builder). `create` has no item; `edit` names one. */
export interface FgPanelSearch {
  panel?: "create" | "edit";
  id?: string;
}

/**
 * Keeps a valid panel. `panel=edit` needs a valid item `id`; without one no panel opens.
 * `panel=create` ignores an `id`. Any other `panel` value opens no panel.
 * Both keys are always returned, undefined when unset, so a raw parent value cannot win the merge (A16).
 */
export function validateFgPanelSearch(raw: Record<string, unknown>): FgPanelSearch {
  if (raw.panel === "create") return { panel: "create", id: undefined };
  if (raw.panel === "edit") {
    const parsed = ParamItemSchema.shape.id.safeParse(raw.id);
    if (parsed.success) return { panel: "edit", id: parsed.data };
  }
  return { panel: undefined, id: undefined };
}

/** The `validateSearch` of the FG list route: the list filters and the panel state. */
export function validateFgListSearch(raw: Record<string, unknown>) {
  return { ...validateItemListSearch(raw), ...validateFgPanelSearch(raw) };
}

/**
 * The `validateSearch` of the old FG Builder route `/item/fg/builder`. It keeps a valid item `id`,
 * and its redirect reads it. An invalid or missing `id` is dropped, so the redirect opens create.
 */
export function validateFgBuilderSearch(raw: Record<string, unknown>): { id?: string } {
  const parsed = ParamItemSchema.shape.id.safeParse(raw.id);
  return parsed.success ? { id: parsed.data } : {};
}

// Search updaters for navigate. Each keeps the list filters and changes only the panel state.
export function openCreatePanel<T extends object>(prev: T): T & FgPanelSearch {
  return { ...prev, panel: "create", id: undefined };
}

export function openEditPanel(id: string) {
  return <T extends object>(prev: T): T & FgPanelSearch => ({ ...prev, panel: "edit", id });
}

export function closePanelSearch<T extends object>(prev: T): T & FgPanelSearch {
  return { ...prev, panel: undefined, id: undefined };
}
