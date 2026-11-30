import {
    ProductionRecipeImportGroupResultSchema,
    ResponseProductionRecipeImportResultSchema,
    type ProductionRecipeImportGroupResultDTO,
    type ProductionRecipeImportIssueDTO,
    type ResponseProductionRecipeImportResultDTO,
} from "@erp/shared/production/recipe/import/import.schema";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import type { ProductionRecipeImportJobPayloadDTO } from "./import.schema.js";

// The result of a job lives in Redis for one hour (flow.md → Import, step 4; J10). The worker writes the groups.
export const PRODUCTION_RECIPE_IMPORT_RESULT_PREFIX = "production-recipe:import:result";
export const PRODUCTION_RECIPE_IMPORT_GROUPS_PREFIX = "production-recipe:import:groups";
const RESULT_TTL_SECONDS = 3_600;

/** Stores the groups done so far. The worker calls it after each commit, so a retry skips these groups (AB3). */
export const saveImportGroups = (
    payload: ProductionRecipeImportJobPayloadDTO,
    groups: readonly ProductionRecipeImportGroupResultDTO[],
): Promise<void> =>
    ImportCacheService.save(PRODUCTION_RECIPE_IMPORT_GROUPS_PREFIX, payload.import_id, groups, payload.actor_email, RESULT_TTL_SECONDS);

/** Stores the finished result. The status reads it when the job return value is not there yet. */
export const saveImportResult = (
    payload: ProductionRecipeImportJobPayloadDTO,
    result: ResponseProductionRecipeImportResultDTO,
): Promise<void> =>
    ImportCacheService.save(PRODUCTION_RECIPE_IMPORT_RESULT_PREFIX, payload.import_id, result, payload.actor_email, RESULT_TTL_SECONDS);

const resultFromGroups = (
    payload: ProductionRecipeImportJobPayloadDTO,
    groups: readonly ProductionRecipeImportGroupResultDTO[],
    orphanErrors: readonly ProductionRecipeImportIssueDTO[],
): ResponseProductionRecipeImportResultDTO => {
    const countOf = (outcome: ProductionRecipeImportGroupResultDTO["outcome"]): number =>
        groups.filter((group) => group.outcome === outcome).length;
    const rowsWhere = (applied: boolean): number =>
        groups
            .filter((group) => (group.outcome !== "skipped") === applied)
            .reduce((total, group) => total + group.row_count, 0);
    // BR29: a skipped group with only a warning and no reason is a pair-only recipe that was not created.
    const pairOnly = groups.filter((group) => group.outcome === "skipped" && group.reasons.length === 0 && group.warnings.length > 0).length;
    return ResponseProductionRecipeImportResultSchema.parse({
        import_id: payload.import_id,
        total_fg: payload.total_fg,
        total_rows: payload.total_rows,
        created: countOf("created"),
        replaced: countOf("replaced"),
        appended: countOf("appended"),
        skipped_fg: countOf("skipped"),
        rows_applied: rowsWhere(true),
        rows_skipped: payload.orphan_rows + rowsWhere(false),
        not_created_pair_only: pairOnly,
        groups,
        orphan_errors: [...orphanErrors],
    });
};

/** The groups that the worker stored so far. Empty before the worker runs. */
export const getImportGroups = async (payload: ProductionRecipeImportJobPayloadDTO): Promise<ProductionRecipeImportGroupResultDTO[]> => {
    const cached = await ImportCacheService.get<unknown>(PRODUCTION_RECIPE_IMPORT_GROUPS_PREFIX, payload.import_id, payload.actor_email);
    return cached ? ProductionRecipeImportGroupResultSchema.array().parse(cached) : [];
};

/** The stored result of a finished job, or the result built from the groups so far (api.md → Import status). */
export const getImportResult = async (
    payload: ProductionRecipeImportJobPayloadDTO,
    orphanErrors: readonly ProductionRecipeImportIssueDTO[],
): Promise<ResponseProductionRecipeImportResultDTO> => {
    const cached = await ImportCacheService.get<unknown>(PRODUCTION_RECIPE_IMPORT_RESULT_PREFIX, payload.import_id, payload.actor_email);
    if (cached) return ResponseProductionRecipeImportResultSchema.parse(cached);
    return resultFromGroups(payload, await getImportGroups(payload), orphanErrors);
};
