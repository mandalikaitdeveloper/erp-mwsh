import {
  RecipeImportGroupResultSchema,
  RecipeImportIssueSchema,
  ResponseFGRecipeImportResultSchema,
  type RecipeImportGroupResultDTO,
  type ResponseFGRecipeImportResultDTO,
} from "@erp/shared/forecast/recipe/import/import.schema";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import type { FGRecipeImportJobPayloadDTO } from "./import.schema.js";

export const RECIPE_IMPORT_RESULT_PREFIX = "recipe:import:result";
export const RECIPE_IMPORT_GROUPS_PREFIX = "recipe:import:groups";

const emptyResult = (payload: FGRecipeImportJobPayloadDTO): ResponseFGRecipeImportResultDTO =>
  ResponseFGRecipeImportResultSchema.parse({
    import_id: payload.import_id,
    total_fg: payload.total_fg,
    total_rows: payload.total_rows,
    created: 0,
    replaced: 0,
    appended: 0,
    skipped_fg: 0,
    rows_applied: 0,
    rows_skipped: payload.orphan_rows,
    groups: [],
    orphan_errors: payload.orphan_errors,
  });

const resultFromGroups = (payload: FGRecipeImportJobPayloadDTO, groups: readonly RecipeImportGroupResultDTO[]): ResponseFGRecipeImportResultDTO => {
  const byOutcome = (outcome: RecipeImportGroupResultDTO["outcome"]): number => groups.filter((group) => group.outcome === outcome).length;
  return ResponseFGRecipeImportResultSchema.parse({
    import_id: payload.import_id,
    total_fg: payload.total_fg,
    total_rows: payload.total_rows,
    created: byOutcome("created"),
    replaced: byOutcome("replaced"),
    appended: byOutcome("appended"),
    skipped_fg: byOutcome("skipped"),
    rows_applied: groups.filter((group) => group.outcome !== "skipped").reduce((total, group) => total + group.row_count, 0),
    rows_skipped: payload.orphan_rows + groups.filter((group) => group.outcome === "skipped").reduce((total, group) => total + group.row_count, 0),
    groups,
    orphan_errors: payload.orphan_errors,
  });
};

export const getImportResult = async (payload: FGRecipeImportJobPayloadDTO): Promise<ResponseFGRecipeImportResultDTO> => {
  const cached = await ImportCacheService.get<unknown>(RECIPE_IMPORT_RESULT_PREFIX, payload.import_id, payload.actor_email);
  if (!cached) {
    const groups = await getImportGroups(payload);
    return groups.length > 0 ? resultFromGroups(payload, groups) : emptyResult(payload);
  }
  return ResponseFGRecipeImportResultSchema.parse(cached);
};

export const getImportGroups = async (payload: FGRecipeImportJobPayloadDTO): Promise<RecipeImportGroupResultDTO[]> => {
  const cached = await ImportCacheService.get<unknown>(RECIPE_IMPORT_GROUPS_PREFIX, payload.import_id, payload.actor_email);
  return cached ? RecipeImportGroupResultSchema.array().parse(cached) : [];
};

export const saveImportGroups = async (
  payload: FGRecipeImportJobPayloadDTO,
  groups: readonly RecipeImportGroupResultDTO[],
): Promise<void> => {
  await ImportCacheService.save(RECIPE_IMPORT_GROUPS_PREFIX, payload.import_id, groups, payload.actor_email, 3_600);
};

export const saveImportResult = async (
  payload: FGRecipeImportJobPayloadDTO,
  groups: readonly RecipeImportGroupResultDTO[],
): Promise<ResponseFGRecipeImportResultDTO> => {
  const result = resultFromGroups(payload, groups.map((group) => RecipeImportGroupResultSchema.parse({
    fg_code: group.fg_code,
    outcome: group.outcome,
    row_count: group.row_count,
    reasons: RecipeImportIssueSchema.array().parse(group.reasons),
  })));
  await ImportCacheService.save(RECIPE_IMPORT_RESULT_PREFIX, payload.import_id, result, payload.actor_email, 3_600);
  return result;
};
