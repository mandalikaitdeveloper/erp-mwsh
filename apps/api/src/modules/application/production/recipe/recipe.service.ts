import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import type {
    RequestSaveProductionRecipeDTO,
    ResponseProductionRecipeComponentDTO,
    ResponseProductionRecipeDTO,
    ResponseProductionRecipeListDTO,
    ResponseProductionRecipeReportDTO,
} from "@erp/shared/production/recipe/recipe.schema";
import { NotFoundError } from "../../../../lib/errors.js";
import { PRODUCTION_RECIPE_GRAPH, takeDomainLock } from "../../../../lib/locks.js";
import { countRecipeLines, deleteRecipeOfItem } from "../../../../lib/recipe-usage.js";
import { readComponentDetail, type ComponentReadAccess } from "./recipe-component.shared.js";
import { resolvePeriod, type PeriodQuery } from "./recipe-history.shared.js";
import { findRecipeComponents, type RecipeLookupQuery, type RecipeLookupResult } from "./recipe-lookup.shared.js";
import { listRecipeItems, readRecipeDetail, type RecipeListQuery } from "./recipe-read.shared.js";
import { REPORT_TX_MAX_WAIT_MS, REPORT_TX_TIMEOUT_MS, serializeTableReportCsv } from "../../../../lib/table-report.js";
import { readRecipeReport, type RecipeReportRequest } from "./recipe-report.shared.js";
import {
    assertNotOpenProdevMember,
    componentRefusals,
    conversionIdsOf,
    findRecipeLoop,
    invalidComponentError,
    lockConversionsInOrder,
    lockItemsInOrder,
    normalizeLineUnits,
    readConversionTrees,
    recipeLoopError,
    replaceRecipe,
} from "../../../../lib/recipe-write.js";
import { bumpItemVersion, readSavedRecipe, requireFgRecipeTarget, requireVersion } from "./recipe-write.shared.js";

// Bounds of the recipe writers (backend-database): the lock waits fit inside the timeout.
const TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 };

export type SavedRecipe = {
    action: "CREATE" | "UPDATE";
    sku: string;
    lineCount: number;
    detail: ResponseProductionRecipeDTO;
};

/** PUT: replaces the description and the lines of one FG item (BR9, BR33–BR35). */
export async function saveProductionRecipe(
    itemId: string,
    input: RequestSaveProductionRecipeDTO,
    actorEmail: string,
): Promise<SavedRecipe> {
    return prisma.$transaction(async (tx) => {
        // Step 1: the graph lock comes first, before any item row lock (flow.md → Lock order).
        await takeDomainLock(tx, PRODUCTION_RECIPE_GRAPH);
        // Step 2: the FG item and every component, in one statement ordered by id (D14).
        const componentIds = [...new Set(input.items.map((line) => line.component_item_id))];
        const locked = await lockItemsInOrder(tx, [...new Set([itemId, ...componentIds])]);
        // Step 2a (S9a BR14, AC11): a member of an OPEN Projection answers 409 before `requireFgRecipeTarget` answers 404.
        await assertNotOpenProdevMember(tx, itemId);
        // Step 2b (F1, N4): the conversions of the components `FOR SHARE` in id order, then their levels in one query.
        const conversionIds = conversionIdsOf(componentIds.map((id) => locked.get(id)));
        await lockConversionsInOrder(tx, conversionIds);
        const trees = await readConversionTrees(tx, conversionIds);
        // Step 3: every check reads the rows under the locks (L354, L233).
        const fg = requireFgRecipeTarget(locked.get(itemId));
        requireVersion(fg.version, input.version);
        const refusals = componentRefusals(itemId, input.items, locked);
        if (refusals.length > 0) throw invalidComponentError(refusals);
        // BR37, BR38: the unit check runs after the component check; a unit equal to the item unit becomes null.
        const items = normalizeLineUnits(input.items, locked, trees);
        const loop = await findRecipeLoop(tx, itemId, componentIds);
        if (loop) throw await recipeLoopError(tx, loop);
        // Step 4: the writes. The version bump runs last (D12).
        const hadLines = ((await countRecipeLines(tx, [itemId])).get(itemId) ?? 0) > 0;
        const header = await replaceRecipe(tx, itemId, { description: input.description, items }, actorEmail);
        await bumpItemVersion(tx, itemId, fg.version, actorEmail);
        const detail = await readSavedRecipe(tx, fg, header, fg.version + 1, trees);
        return { action: hadLines ? "UPDATE" : "CREATE", sku: fg.sku, lineCount: detail.line_count, detail };
    }, TX_OPTIONS);
}

/** DELETE: hard deletes the recipe and its lines; the FG item stays (BR10). No version check (BR33). */
export async function deleteProductionRecipe(itemId: string, actorEmail: string): Promise<{ sku: string; lineCount: number }> {
    return prisma.$transaction(async (tx) => {
        // No graph lock: removing edges cannot close a loop (flow.md → Delete).
        const locked = await lockItemsInOrder(tx, [itemId]);
        // S9a BR14, AC11: after the item row lock, before the target check.
        await assertNotOpenProdevMember(tx, itemId);
        const fg = requireFgRecipeTarget(locked.get(itemId));
        const lineCount = await deleteRecipeOfItem(tx, itemId);
        if (lineCount === 0) throw new NotFoundError("Resep belum ada", "ITEM_NOT_FOUND");
        await bumpItemVersion(tx, itemId, null, actorEmail);
        return { sku: fg.sku, lineCount };
    }, TX_OPTIONS);
}

// The reads run in one REPEATABLE READ transaction, so a page and its counts show one state (flow.md → Reads).
const READ_OPTIONS = { ...TX_OPTIONS, isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead };

/** GET list: one page of FG items with their recipes and the "Sales" history (BR13, BR28). */
export async function listProductionRecipes(query: RecipeListQuery): Promise<ResponseProductionRecipeListDTO> {
    return prisma.$transaction((tx) => listRecipeItems(tx, query), READ_OPTIONS);
}

/** GET detail: one recipe for the edit sheet (BR9, BR11, BR33). */
export async function getProductionRecipe(itemId: string): Promise<ResponseProductionRecipeDTO> {
    return prisma.$transaction((tx) => readRecipeDetail(tx, itemId), READ_OPTIONS);
}

/** GET component: the component detail page of one item (BR28). */
export async function getComponentRecipe(
    itemId: string,
    query: PeriodQuery,
    access: ComponentReadAccess,
): Promise<ResponseProductionRecipeComponentDTO> {
    return prisma.$transaction(async (tx) => {
        const detail = await readComponentDetail(tx, itemId, resolvePeriod(query), access);
        if (!detail) throw new NotFoundError("Item tidak ditemukan", "ITEM_NOT_FOUND");
        return detail;
    }, READ_OPTIONS);
}

/** GET lookup: the eligible components of the recipe sheet, one page (BR6, BR12). The levels of their conversions read in the same snapshot (BR43). */
export async function lookupRecipeComponents(query: RecipeLookupQuery): Promise<RecipeLookupResult> {
    return prisma.$transaction((tx) => findRecipeComponents(tx, query), READ_OPTIONS);
}

// The report bounds are the table report bounds (lib/table-report.ts, S22): the 50,000 row cap reads more than a page.
const REPORT_OPTIONS = {
    isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    maxWait: REPORT_TX_MAX_WAIT_MS,
    timeout: REPORT_TX_TIMEOUT_MS,
};

/** POST report: the recipe lines of the filter or of the selection, one read-only snapshot (BR15, AC21–AC23). */
export async function reportProductionRecipe(request: RecipeReportRequest): Promise<ResponseProductionRecipeReportDTO> {
    return prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        return readRecipeReport(tx, request);
    }, REPORT_OPTIONS);
}

/** POST report/csv: the same rows as the print, as CSV bytes (BR15, AB2). */
export async function reportProductionRecipeCsv(request: RecipeReportRequest): Promise<Buffer> {
    return serializeTableReportCsv(await reportProductionRecipe(request));
}
