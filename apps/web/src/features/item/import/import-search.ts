import { ParamItemImportSchema } from "@erp/shared/item/import/import.schema";

/**
 * The `validateSearch` of the import routes. It keeps a valid `import_id` and drops any other
 * value, so an invalid URL value opens the page with no preview (ui.md → Preview table).
 */
export function validateItemImportSearch(raw: Record<string, unknown>): { import_id?: string } {
  const parsed = ParamItemImportSchema.safeParse({ import_id: raw.import_id });
  return parsed.success ? { import_id: parsed.data.import_id } : {};
}

export type ItemImportSearch = ReturnType<typeof validateItemImportSearch>;
