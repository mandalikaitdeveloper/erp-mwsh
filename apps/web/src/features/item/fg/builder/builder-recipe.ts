import type { FieldPath } from "react-hook-form";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { parseRecipeQuantity, recipeQuantityText, refusedLineIndexes } from "@/features/production/recipe/recipe-form";
import type { RecipeLineLabel } from "@/features/production/recipe/components/recipe-sheet-lines";
import type { RequestFgRecipeDTO } from "@erp/shared/item/item.schema";
import type { ResponseProductionRecipeDTO } from "@erp/shared/production/recipe/recipe.schema";
import type { FgBuilderFormValues } from "./builder.schema";

// The recipe of the FG Builder (F2, BR27, BR49–BR55): form rows ↔ the `recipe` body, the edit dirty rule (N5),
// and the reading of the server refusals that name a recipe line.

export type FgBuilderRecipeValues = NonNullable<FgBuilderFormValues["recipe"]>;
export type FgBuilderRecipeLineValues = FgBuilderRecipeValues["items"][number];

/** The step before the editor adds a line. An empty create step sends no recipe (BR50). */
export const EMPTY_RECIPE_VALUES: FgBuilderRecipeValues = { description: "", items: [] };

/** The form rows of a stored recipe (BR50): quantity as text, `unit_id` null for the item unit (BR37). */
export function toRecipeFormValues(recipe: ResponseProductionRecipeDTO): FgBuilderRecipeValues {
  return {
    description: recipe.description ?? "",
    items: recipe.lines.map((line) => ({
      component_item_id: line.component_item_id,
      quantity: recipeQuantityText(line.quantity),
      unit_id: line.unit_id ?? null,
      use_size_calc: line.use_size_calc,
    })),
  };
}

// "10,85" and "10.85" are one quantity (BR3). A text that is not a number keeps its trimmed text.
function quantityKey(text: string): string {
  const parsed = parseRecipeQuantity(text);
  return Number.isFinite(parsed) ? String(parsed) : text.trim();
}

function lineKey(line: FgBuilderRecipeLineValues): string {
  const created = line.new_item
    ? [line.new_item.sku.trim(), line.new_item.name.trim(), line.new_item.category.trim(), line.new_item.unit.trim()]
    : null;
  return JSON.stringify([line.component_item_id, created, quantityKey(line.quantity), line.unit_id, line.use_size_calc]);
}

/**
 * N5: the step counts as changed when its description or its lines (order included) differ from the loaded recipe.
 * A missing step counts as the loaded one: nothing was typed.
 */
export function isRecipeChanged(current: FgBuilderRecipeValues | undefined, loaded: FgBuilderRecipeValues): boolean {
  if (current === undefined) return false;
  if (current.description.trim() !== loaded.description.trim()) return true;
  if (current.items.length !== loaded.items.length) return true;
  return current.items.some((line, index) => {
    const stored = loaded.items[index];
    return stored === undefined || lineKey(line) !== lineKey(stored);
  });
}

export type RecipeSendContext = {
  /** The editor holds `production:recipe:write` (BR49). */
  canWrite: boolean;
  /** An edit compares with the loaded recipe; a create sends the step when it holds a line. */
  edit: boolean;
  /** The loaded recipe of an edit; null while it is not loaded or its load failed (N5). */
  loaded: FgBuilderRecipeValues | null;
};

/**
 * The `recipe` of the save body, or undefined when the save sends none:
 * - no key (BR49), the status New Launching (BR55), or a step with no line (BR50);
 * - an edit whose recipe did not load, or whose step the editor did not change (N5, AC45).
 * A changed step sends the description and every line (BR9). A new RM line has no `unit_id` (BR51).
 */
export function toFgBuilderRecipeBody(values: FgBuilderFormValues, context: RecipeSendContext): RequestFgRecipeDTO | undefined {
  const recipe = values.recipe;
  if (!context.canWrite || values.status === "NEW_LAUNCHING" || recipe === undefined || recipe.items.length === 0) return undefined;
  if (context.edit && (context.loaded === null || !isRecipeChanged(recipe, context.loaded))) return undefined;

  const description = recipe.description.trim();
  return {
    description: description === "" ? null : description,
    items: recipe.items.map((line) => {
      const quantity = parseRecipeQuantity(line.quantity);
      if (line.new_item) {
        const { sku, name, category, unit } = line.new_item;
        return {
          new_item: { sku: sku.trim(), name: name.trim(), category: category.trim(), unit: unit.trim() },
          quantity,
          use_size_calc: line.use_size_calc,
        };
      }
      return { component_item_id: line.component_item_id, quantity, unit_id: line.unit_id, use_size_calc: line.use_size_calc };
    }),
  };
}

/** What a line shows about its component, keyed by component id: the row of the recipe sheet reads it (N6). */
export function toRecipeLineLabels(recipe: ResponseProductionRecipeDTO): Record<string, RecipeLineLabel> {
  const labels: Record<string, RecipeLineLabel> = {};
  for (const line of recipe.lines) {
    labels[line.component_item_id] = {
      sku: line.component_sku,
      name: line.component_name,
      type: line.component_type,
      unit: line.component_unit,
      unitOptions: line.unit_options ?? [],
      valid: line.valid,
      invalidReason: line.invalid_reason,
    };
  }
  return labels;
}

/** A server path or a form field name that belongs to the step "Resep". It narrows the path for `form.setError`. */
export function isRecipeFieldPath(path: string): path is FieldPath<FgBuilderFormValues> {
  return path === "recipe" || path.startsWith("recipe.");
}

/** The count of new RM items a recipe body creates: the success toast names it (ui.md F2, Success). */
export function newRecipeItemCount(recipe: RequestFgRecipeDTO | undefined): number {
  return recipe ? recipe.items.filter((line) => "new_item" in line).length : 0;
}

/** A 400 refusal of the recipe: a line (the row shows it) or a loop (the step shows the chain text). */
export type RecipeRefusal =
  | { kind: "component" | "unit"; message: string; indexes: number[] }
  | { kind: "loop"; message: string };

/** Reads INVALID_RECIPE_COMPONENT, INVALID_RECIPE_UNIT, and RECIPE_LOOP. The line index is the index in `recipe.items` (AC115, AC116). */
export function recipeRefusal(error: unknown): RecipeRefusal | null {
  if (!(error instanceof ApiClientError)) return null;
  const component = refusedLineIndexes(error, "INVALID_RECIPE_COMPONENT");
  if (component) return { kind: "component", message: error.message, indexes: component };
  const unit = refusedLineIndexes(error, "INVALID_RECIPE_UNIT");
  if (unit) return { kind: "unit", message: error.message, indexes: unit };
  if (error.status === 400 && apiErrorCode(error) === "RECIPE_LOOP") return { kind: "loop", message: error.message };
  return null;
}

/** Shown when the save answers 403: no `production:recipe:write` for the recipe, or no `item:rm:write` for a new RM item (AB17, AB24). */
export const SAVE_DENIED_MESSAGE = "Anda tidak punya izin menyimpan resep atau bahan baru.";

/** A 403 of the save. Nothing was saved and no field is wrong, so the panel shows one fixed text and keeps its step. */
export function isSaveDenied(error: unknown): boolean {
  return error instanceof ApiClientError && error.status === 403;
}

export type SkuTakenIssue = { path: string; message: string };

/**
 * The issues of a 409 SKU_TAKEN: one per taken SKU, with the dotted path `sku` or `recipe.items.<i>.new_item.sku` (AC55).
 * Empty when the body holds no details.
 */
export function skuTakenIssues(error: unknown): SkuTakenIssue[] {
  if (!(error instanceof ApiClientError) || error.status !== 409 || apiErrorCode(error) !== "SKU_TAKEN") return [];
  const body: unknown = error.body;
  if (typeof body !== "object" || body === null || !("details" in body) || !Array.isArray(body.details)) return [];
  const issues: SkuTakenIssue[] = [];
  for (const entry of body.details as unknown[]) {
    if (typeof entry !== "object" || entry === null || !("path" in entry) || !("message" in entry)) continue;
    const { path, message } = entry;
    if (typeof message !== "string") continue;
    if (Array.isArray(path)) issues.push({ path: path.join("."), message });
    else if (typeof path === "string") issues.push({ path, message });
  }
  return issues;
}
