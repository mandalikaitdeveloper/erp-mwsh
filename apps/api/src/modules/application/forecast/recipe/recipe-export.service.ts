import { Prisma } from "@prisma/client";
import { BadRequestError } from "../../../../lib/errors.js";
import prisma from "../../../../config/prisma.js";
import type { QueryFGRecipeExportDTO, ResponseFGRecipeReportDTO } from "./recipe.schema.js";
import {
  encodeRecipeCsvText,
  FG_RECIPE_IMPORT_HEADERS,
} from "@erp/shared/forecast/recipe/import/import.schema";
import { FG_RECIPE_INCLUDE, mapRecipeResponse, recipeOrderSql, recipeWhereSql } from "./recipe-read.shared.js";
import type { FGWithRecipe } from "./recipe-read.shared.js";

export const EXPORT_MAX_ROWS = 50_000;

const exportColumns = [
  { key: "fg_code", header: FG_RECIPE_IMPORT_HEADERS.fg_code },
  { key: "fg_name", header: FG_RECIPE_IMPORT_HEADERS.fg_name },
  { key: "fg_unit", header: FG_RECIPE_IMPORT_HEADERS.fg_unit },
  { key: "description", header: FG_RECIPE_IMPORT_HEADERS.description },
  { key: "rm_barcode", header: FG_RECIPE_IMPORT_HEADERS.rm_barcode },
  { key: "rm_name", header: FG_RECIPE_IMPORT_HEADERS.rm_name },
  { key: "rm_unit", header: FG_RECIPE_IMPORT_HEADERS.rm_unit },
  { key: "quantity", header: FG_RECIPE_IMPORT_HEADERS.quantity },
  { key: "use_size_calc", header: FG_RECIPE_IMPORT_HEADERS.use_size_calc },
] as const satisfies ReadonlyArray<{ key: keyof ResponseFGRecipeReportDTO; header: string }>;

const escapeCsvCell = (value: string | number | null): string => {
  const source = value === null
    ? ""
    : typeof value === "number"
      ? String(value)
      : encodeRecipeCsvText(value);
  return /[",\r\n]/.test(source) ? `"${source.replaceAll('"', '""')}"` : source;
};

const readReportRows = async (
  tx: Prisma.TransactionClient,
  query: QueryFGRecipeExportDTO,
): Promise<ResponseFGRecipeReportDTO[]> => {
  const whereSql = recipeWhereSql(query);
  const orderSql = recipeOrderSql(query);
  const ids = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT fg.id
    FROM "finish_goods" fg
    LEFT JOIN "fg_recipes" fr ON fr.fg_id = fg.id
    ${whereSql}
    ORDER BY ${orderSql}
  `);
  if (ids.length === 0) return [];

  const rows = await tx.finishGood.findMany({
    where: { id: { in: ids.map((row) => row.id) } },
    include: FG_RECIPE_INCLUDE,
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  const ordered = ids
    .map(({ id }) => byId.get(id))
    .filter((row): row is FGWithRecipe => row != null);

  return ordered.flatMap((fg): ResponseFGRecipeReportDTO[] => {
    const recipe = mapRecipeResponse(fg);
    if (recipe.items.length === 0) {
      return query.recipe_state === "without_recipe"
        ? [{
            fg_code: recipe.fg_code,
            fg_name: recipe.fg_name,
            fg_unit: recipe.fg_unit,
            description: recipe.description,
            rm_barcode: null,
            rm_name: null,
            rm_unit: null,
            quantity: null,
            use_size_calc: null,
          }]
        : [];
    }
    return query.recipe_state === "with_recipe"
      ? recipe.items.map((item) => ({
          fg_code: recipe.fg_code,
          fg_name: recipe.fg_name,
          fg_unit: recipe.fg_unit,
          description: recipe.description,
          rm_barcode: item.rm_barcode,
          rm_name: item.rm_name,
          rm_unit: item.rm_unit,
          quantity: item.quantity,
          use_size_calc: item.use_size_calc,
        }))
      : [];
  });
};

export const exportRows = async (
  query: QueryFGRecipeExportDTO,
): Promise<ResponseFGRecipeReportDTO[]> => prisma.$transaction(async (tx) => {
  await tx.$executeRaw`SET TRANSACTION READ ONLY`;
  const whereSql = recipeWhereSql(query.recipe_state === "with_recipe" ? { ...query, recipe_state: "all" } : query);
  const countQuery = query.recipe_state === "with_recipe"
    ? Prisma.sql`SELECT COUNT(*)::bigint AS total FROM "finish_goods" fg JOIN "fg_recipe_items" ri ON ri.fg_id = fg.id ${whereSql}`
    : Prisma.sql`SELECT COUNT(*)::bigint AS total FROM "finish_goods" fg ${whereSql}`;
  const [count] = await tx.$queryRaw<Array<{ total: bigint }>>(countQuery);
  if (Number(count?.total ?? 0) > EXPORT_MAX_ROWS) {
    throw new BadRequestError("Data terlalu besar. Persempit pencarian; maksimal 50.000 baris.");
  }
  return readReportRows(tx, query);
}, {
  isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
  maxWait: 10_000,
  timeout: 120_000,
});

export const exportCsv = async (query: QueryFGRecipeExportDTO): Promise<Buffer> => {
  const rows = await exportRows(query);
  const columns = query.recipe_state === "without_recipe" ? exportColumns.slice(0, 3) : exportColumns;
  const lines = [columns.map(({ header }) => header).join(",")];
  for (const row of rows) {
    const values: ResponseFGRecipeReportDTO = row;
    const cells: Array<string | number | null> = columns.map(({ key }) => {
      if (key === "use_size_calc") return values.use_size_calc === null ? null : values.use_size_calc ? "TRUE" : "FALSE";
      return values[key];
    });
    lines.push(cells.map(escapeCsvCell).join(","));
  }
  return Buffer.from(`\uFEFF${lines.join("\r\n")}\r\n`, "utf8");
};
