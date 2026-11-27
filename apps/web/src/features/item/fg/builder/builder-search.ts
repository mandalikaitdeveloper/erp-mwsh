import { ParamItemSchema } from "@erp/shared/item/item.schema";

/**
 * The `validateSearch` of the FG Builder route. It keeps a valid item `id` (edit mode).
 * An invalid or missing `id` is dropped, so the page opens in create mode.
 */
export function validateFgBuilderSearch(raw: Record<string, unknown>): { id?: string } {
  const parsed = ParamItemSchema.shape.id.safeParse(raw.id);
  return parsed.success ? { id: parsed.data } : {};
}

export type FgBuilderSearch = ReturnType<typeof validateFgBuilderSearch>;
