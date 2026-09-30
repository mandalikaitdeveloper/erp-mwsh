import prisma from "../../../../../config/prisma.js";
import {
  RecipeImportGroupResultSchema,
  RecipeImportIssueSchema,
  ResponseFGRecipeImportResultSchema,
  type RecipeImportGroupResultDTO,
  type ResponseFGRecipeImportResultDTO,
} from "@erp/shared/forecast/recipe/import/import.schema";
import type { FGRecipeImportJobPayloadDTO } from "./import.schema.js";

export const hasImportCheckpoints = async (id: string): Promise<boolean> =>
  (await prisma.fGRecipeImportCheckpoint.count({ where: { import_id: id } })) > 0;

export const summarizeImportCheckpoints = async (
  payload: FGRecipeImportJobPayloadDTO,
): Promise<ResponseFGRecipeImportResultDTO> => {
  const stored = await prisma.fGRecipeImportCheckpoint.findMany({
    where: { import_id: payload.import_id },
    orderBy: { fg_code: "asc" },
  });
  const groups = stored.map((row) => RecipeImportGroupResultSchema.parse({
    fg_code: row.fg_code,
    outcome: row.outcome,
    row_count: row.row_count,
    reasons: RecipeImportIssueSchema.array().parse(row.reasons),
  }));
  const byOutcome = (outcome: RecipeImportGroupResultDTO["outcome"]): number =>
    groups.filter((group) => group.outcome === outcome).length;

  return ResponseFGRecipeImportResultSchema.parse({
    import_id: payload.import_id,
    total_fg: payload.total_fg,
    total_rows: payload.total_rows,
    created: byOutcome("created"),
    replaced: byOutcome("replaced"),
    appended: byOutcome("appended"),
    skipped_fg: byOutcome("skipped"),
    rows_applied: groups.filter((group) => group.outcome !== "skipped").reduce((n, group) => n + group.row_count, 0),
    rows_skipped: payload.orphan_rows + groups.filter((group) => group.outcome === "skipped").reduce((n, group) => n + group.row_count, 0),
    groups,
    orphan_errors: payload.orphan_errors,
  });
};
