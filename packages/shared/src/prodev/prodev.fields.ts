import { z } from "zod";
import { zListTake, zQueryNumber } from "../lib/boundary.js";
import { ForecastRoleEnumSchema } from "../enums.js";
import { startsWithSpreadsheetFormula } from "../lib/spreadsheet-formula.js";
import { ItemSkuSchema } from "../item/item.schema.js";
import {
  PRODUCTION_RECIPE_MAX_LINES, ProductionRecipeLineInputSchema, ResponseProductionRecipeDetailLineSchema,
} from "../production/recipe/recipe.schema.js";

// Field building blocks shared by the Prodev schemas. Bounds follow the module docs (S06, S22).
export const MAX_PRODEV_MEMBERS = 20;
// S9a ID7: a member recipe is an item recipe, so it follows the item recipe line cap (100).
export const MAX_PRODEV_BOM_ITEMS = PRODUCTION_RECIPE_MAX_LINES;
export const MAX_PRODEV_ROWS = 100;

export const prodevPageFields = {
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1).max(100)).default(20),
};
// Paged lists of Prodev (ADR 0026): take 1-500, default 25. Option lookups keep `prodevPageFields`.
export const prodevListPageFields = {
  page: prodevPageFields.page,
  take: zListTake,
};
export const prodevSearch = z.string().trim().max(100);
// S9a (ID4): every item is named by its item id; items have no slug (fg-items ID6).
export const prodevItemId = z.guid("Item tidak valid");
// A new FG item SKU follows the item SKU rule (BR4). The group abbreviation keeps the FG code rule (S06).
export const prodevSku = ItemSkuSchema;
export const prodevGroupAbbreviation = z.string()
  .min(1, "CODE wajib diisi")
  .max(100, "Maksimal 100 karakter")
  .refine((value) => !startsWithSpreadsheetFormula(value), "CODE tidak boleh diawali ', =, +, -, @, tab, atau CR");
export const prodevMonth = z.number().int().min(1).max(12);
export const prodevYear = z.number().int().min(2000).max(2100);
export const prodevVersion = z.number().int().positive();

// One member recipe line: the item recipe line, taken by import so Prodev and the production recipe cannot drift
// (S9a BR7: unit per line, use_size_calc).
export const prodevBomItemRequest = ProductionRecipeLineInputSchema;
export const prodevBomItemResponse = ResponseProductionRecipeDetailLineSchema;

// An item in a Prodev response: id, SKU, and name (BR19).
export const prodevItemRef = {
  item_id: z.guid(),
  sku: z.string(),
  name: z.string(),
};

export const prodevSalesMonth = z.object({
  year: z.number().int(),
  month: prodevMonth,
  qty: z.number().int(),
});

export const prodevRole = ForecastRoleEnumSchema.nullable();
