import { z } from "zod";
import { zListTake, zQueryNumber } from "../lib/boundary.js";
import { ForecastRoleEnumSchema } from "../enums.js";
import { RequestFGRecipeSchema, ResponseFGRecipeSchema } from "../forecast/recipe/recipe.schema.js";
import { FG_CODE_SCHEMA } from "../inventory/fg/fg.schema.js";

// Field building blocks shared by the Prodev schemas. Bounds follow the module docs (S06, S22).
export const MAX_PRODEV_MEMBERS = 20;
export const MAX_PRODEV_BOM_ITEMS = 200;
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
export const prodevFgSlug = z.string().trim().min(1).max(150);
export const prodevRmSlug = z.string().trim().min(1).max(150);
// A new FG code and the group abbreviation follow the FG code rule, so a code built from them is valid (BR24, S06).
export const prodevFgCode = FG_CODE_SCHEMA;
export const prodevGroupAbbreviation = FG_CODE_SCHEMA;
export const prodevMonth = z.number().int().min(1).max(12);
export const prodevYear = z.number().int().min(2000).max(2100);
export const prodevVersion = z.number().int().positive();

// One BOM line: the Recipe rules, taken by import so Prodev and Recipes cannot drift (BR15).
export const prodevBomItemRequest = RequestFGRecipeSchema.shape.items.element;
export const prodevBomItemResponse = ResponseFGRecipeSchema.shape.items.element;

export const prodevFgRef = {
  fg_slug: z.string(),
  fg_code: z.string().nullable(),
  fg_name: z.string(),
};

export const prodevSalesMonth = z.object({
  year: z.number().int(),
  month: prodevMonth,
  qty: z.number().int(),
});

export const prodevRole = ForecastRoleEnumSchema.nullable();

/** Paged list envelope: the items, the paging numbers, and the echoed query. */
export const prodevListShape = <Item extends z.ZodType, Query extends z.ZodType>(item: Item, query: Query) => ({
  items: z.array(item),
  total: z.number().int().min(0),
  page: z.number().int().min(1),
  take: z.number().int().min(1),
  query,
});
