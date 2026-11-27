import { ParamItemIssuanceImportSchema } from "@erp/shared/item/issuance/import/import.schema";

/**
 * The `validateSearch` of the issuance import routes. It keeps a valid `import_id` and drops any other value,
 * so an invalid URL value opens the page with no preview (ui.md → Preview table). The key is set to undefined,
 * because the router merges the raw search of a parent route into the result (A16).
 */
export function validateIssuanceImportSearch(raw: Record<string, unknown>): { import_id?: string | undefined } {
  const parsed = ParamItemIssuanceImportSchema.safeParse({ import_id: raw.import_id });
  return { import_id: parsed.success ? parsed.data.import_id : undefined };
}

export type IssuanceImportSearch = ReturnType<typeof validateIssuanceImportSearch>;
