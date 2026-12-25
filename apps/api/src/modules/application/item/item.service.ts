import type { Prisma } from "@prisma/client";
import type { GENDER, ITEM_TYPE } from "@erp/shared/enums";
import type {
    QueryFgItemDTO,
    RequestCreateFgItemDTO,
    RequestCreateRmItemDTO,
    RequestFgRecipeDTO,
    RequestFgRecipeNewItemLineDTO,
    RequestUpdateFgItemDTO,
    RequestUpdateRmItemDTO,
    ResponseItemDTO,
} from "@erp/shared/item/item.schema";
import { ITEM_PREFERRED_REQUIRED_MESSAGE } from "@erp/shared/item/item-supplier.schema";
import type { PaginatedResponse } from "@erp/shared/types";
import prisma from "../../../config/prisma.js";
import { ConflictError, NotFoundError, ValidationError } from "../../../lib/errors.js";
import { getOrCreateSize, getOrCreateUnit } from "../../../lib/get-or-create.js";
import { PRODUCTION_RECIPE_GRAPH, SUPPLIER_CATEGORY, takeDomainLock, takeSharedDomainLock } from "../../../lib/locks.js";
import { isPrismaCheckViolationOn, isPrismaForeignKeyError, isPrismaUniqueErrorOn } from "../../../lib/prisma-errors.js";
import {
    assertNotOpenProdevMember,
    componentRefusals,
    conversionIdsOf,
    findOpenProdevMembers,
    findRecipeLoop,
    invalidComponentError,
    lockConversionsInOrder,
    lockItemsInOrder,
    normalizeLineUnits,
    readConversionTrees,
    recipeLoopError,
    replaceRecipe,
    type LockedItem,
    type RecipeLineInput,
} from "../../../lib/recipe-write.js";
import { countRecipeLines, findLineUnitUsage, lineUnitInUseError } from "../../../lib/recipe-usage.js";
import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import {
    assertGroupMoveFence, guardGroupMove, lockGroupMoveUnits, predictPlanningGroup, recordGroupMove,
} from "../forecast/internal/sign-off/recommendation-group-move.shared.js";
import { normalizeSlug } from "../../../lib/utils/normalize-slug.js";
import { GetPagination } from "../../../lib/utils/pagination.js";
import { findOrCreateItemCategories, findOrCreateItemCategory } from "./category/category.service.js";
import {
    applyForecastChange,
    ITEM_FORECAST_INCLUDE,
    mapItemForecast,
    prepareForecastChange,
    updateSetsForecast,
    writeForecastOnCreate,
    writeForecastScalars,
    type PreparedForecastChange,
} from "./item-forecast.service.js";
import { itemCreateData } from "./item-create.shared.js";
import { assertNotUsedInRecipe } from "./item-recipe-usage.service.js";
import {
    assertFragranceSupplierChange,
    assertPlanPurchaseAllowsRows,
    countItemSuppliers,
    ITEM_SUPPLIER_INCLUDE,
    mapItemSuppliers,
    mapReadableSuppliers,
    PREFERRED_CONSTRAINT,
    readableSupplierKinds,
    replaceItemSuppliers,
    resolveItemSuppliers,
    unrestrictedSupplierAccess,
    type ResolvedItemSuppliers,
    type SupplierReadAccess,
} from "./item-supplier.service.js";

// One service for FG and RM items. The caller passes the type from the route path (BR1);
// no body field ever sets or changes it. Controllers (T8) own the activity log (A04).

export type ItemTypeValue = (typeof ITEM_TYPE)[number];

export type CreateItemInput =
    | { type: "FG"; data: RequestCreateFgItemDTO }
    | { type: "RM"; data: RequestCreateRmItemDTO };

export type UpdateItemInput =
    | { type: "FG"; id: string; data: RequestUpdateFgItemDTO }
    | { type: "RM"; id: string; data: RequestUpdateRmItemDTO };

type TypeColumns = {
    size_id?: number;
    gender?: (typeof GENDER)[number];
    min_stock?: number | null;
    is_others?: boolean;
};

// The FG query holds every list field; the RM query is a subset of it.
export type ItemListQuery = QueryFgItemDTO;

const DEFAULT_TAKE = 25;

export const ITEM_INCLUDE = {
    category: { select: { id: true, slug: true, name: true } },
    unit: { select: { name: true } },
    size: { select: { size: true } },
    // BR16: the conversion of the item (id and name) comes in the same query as the row (D09).
    unit_conversion: { select: { id: true, name: true } },
} satisfies Prisma.ItemInclude;

// The create, edit, and detail response also reads the supplier rows (BR8 filters them out).
export const ITEM_DETAIL_INCLUDE = { ...ITEM_INCLUDE, ...ITEM_SUPPLIER_INCLUDE, ...ITEM_FORECAST_INCLUDE } satisfies Prisma.ItemInclude;

type ItemRow = Prisma.ItemGetPayload<{ include: typeof ITEM_INCLUDE }>;
type ItemDetailRow = Prisma.ItemGetPayload<{ include: typeof ITEM_DETAIL_INCLUDE }>;

export const mapItem = (row: ItemRow): ResponseItemDTO => ({
    id: row.id,
    sku: row.sku,
    type: row.type,
    name: row.name,
    category: row.category,
    unit: row.unit.name,
    status: row.status,
    description: row.description,
    size: row.size?.size ?? null,
    gender: row.gender,
    min_stock: row.min_stock === null ? null : Number(row.min_stock),
    is_others: row.is_others,
    unit_conversion: row.unit_conversion,
    plan_purchase: row.plan_purchase,
    special_test_required: row.special_test_required,
    version: row.version,
    updated_by: row.updated_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at,
});

// Purchase data (S2): the readable supplier rows and the BR8 edit flag.
export const mapItemDetail = (row: ItemDetailRow, access: SupplierReadAccess): ResponseItemDTO => ({
    ...mapItem(row),
    ...mapItemSuppliers(row.suppliers, access),
    // S8 BR12: the Forecast Group and parameters of an FG item. An RM item never holds them.
    ...(row.type === "FG" ? { forecast: mapItemForecast(row.forecast_params) } : {}),
});

export const itemNotFound = () => new NotFoundError("Item tidak ditemukan", "NOT_FOUND");

// The row the edit locks before it checks the version and the setting (D14).
type LockedItemRow = {
    id: string;
    sku: string;
    type: ItemTypeValue;
    deleted_at: Date | null;
    version: number;
    status: "ACTIVE" | "DISCONTINUE" | "NEW_LAUNCHING";
    is_others: boolean;
    plan_purchase: boolean;
    unit_conversion_id: number | null;
};

export const staleVersion = () =>
    new ConflictError("Item sudah berubah. Muat ulang lalu coba lagi.", "STALE_VERSION");

// BR2: the unique key on `sku` decides, there is no check-then-act (D13). The details
// have the shape of a validation issue, so the form maps the error onto the `sku` field.
const SKU_TAKEN_MESSAGE = "SKU sudah dipakai item lain";
const skuTaken = () =>
    new ConflictError(SKU_TAKEN_MESSAGE, "SKU_TAKEN", [{ code: "custom", path: ["sku"], message: SKU_TAKEN_MESSAGE }]);

const rethrowSkuTaken = (error: unknown): never => {
    if (isPrismaUniqueErrorOn(error, "sku")) throw skuTaken();
    throw error;
};

// N5: the deferred trigger refuses a supplier list without a preferred row at commit. The contract
// refuses the same input first, so this answer covers only a writer that bypasses the contract (E03).
const preferredRequiredError = () =>
    new ValidationError("Validasi gagal", [
        { code: "custom", path: ["suppliers"], message: ITEM_PREFERRED_REQUIRED_MESSAGE },
    ]);

// qc special-test-required BR1, BR2, AB2: only a purchasable item holds the flag (an RM item, or an FG item with plan_purchase).
// An FG edit that turns plan_purchase off clears it. The CHECK `items_special_test_required_purchasable_check` is the last guard.
const SPECIAL_TEST_NOT_PURCHASABLE_MESSAGE = "Wajib uji khusus hanya untuk item yang direncanakan pembelian";
const specialTestNotPurchasable = () =>
    new ValidationError(
        SPECIAL_TEST_NOT_PURCHASABLE_MESSAGE,
        [{ code: "custom", path: ["special_test_required"], message: SPECIAL_TEST_NOT_PURCHASABLE_MESSAGE }],
        422,
        "ITEM_SPECIAL_TEST_NOT_PURCHASABLE",
    );

const SPECIAL_TEST_CHECK = "items_special_test_required_purchasable_check";

const resolveSpecialTestRequired = (
    type: ItemTypeValue,
    planPurchase: boolean,
    requested: boolean | undefined,
    stored: { special_test_required: boolean; plan_purchase: boolean },
): boolean => {
    if (type === "RM" || planPurchase) return requested ?? stored.special_test_required;
    // An FG item without plan_purchase: the form turning it off clears the flag whatever the body holds (AC3).
    if (requested === true && !stored.plan_purchase) throw specialTestNotPurchasable();
    return false;
};

// Unit conversion (BR7, BR14): the item unit equals the base unit of its conversion. The checks run
// on the final state before the write; the composite FK on `items` is the guard for a race (D14).
const UNIT_CONVERSION_FK = "items_unit_conversion_id_unit_id_fkey";

const conversionFieldError = (field: "unit" | "unit_conversion_id", message: string) =>
    new ValidationError("Validasi gagal", [{ code: "custom", path: [field], message }]);

const conversionNotFound = () => conversionFieldError("unit_conversion_id", "Konversi tidak ditemukan");
const conversionBaseMismatch = () =>
    conversionFieldError("unit_conversion_id", "Satuan item harus sama dengan satuan dasar konversi");
const unitBlockedByConversion = () =>
    conversionFieldError("unit", "Satuan harus sama dengan satuan dasar konversi. Hapus konversi dulu");

// `requested`: the body value (undefined = omitted, null = clear, a number = set). `stored`: the id on the
// locked row, null on create. The omitted value keeps the stored id (N3). Returns the id to write.
const assertConversionMatchesUnit = async (
    tx: Prisma.TransactionClient,
    unitId: number,
    requested: number | null | undefined,
    stored: number | null,
): Promise<number | null> => {
    const conversionId = requested === undefined ? stored : requested;
    if (conversionId === null) return null;
    const conversion = await tx.unitConversion.findUnique({ where: { id: conversionId }, select: { base_unit_id: true } });
    if (!conversion) throw conversionNotFound();
    if (conversion.base_unit_id !== unitId) {
        // BR14: a stored conversion that the new unit no longer matches is a unit error. A conversion
        // the body selects is a conversion error (BR7).
        throw conversionId === stored ? unitBlockedByConversion() : conversionBaseMismatch();
    }
    return conversionId;
};

// BR47, N6: the units that a conversion offers, read after its row is locked `FOR SHARE`. A conversion edit holds that row,
// so this waits for it and reads the committed levels; the edit's line query then sees this item (flow.md → F1 delta → Races).
const lockConversionUnits = async (tx: Prisma.TransactionClient, conversionId: number): Promise<number[]> => {
    const [locked] = await tx.$queryRaw<Array<{ base_unit_id: number }>>`
        SELECT base_unit_id FROM unit_conversions WHERE id = ${conversionId} FOR SHARE`;
    if (!locked) throw conversionNotFound();
    const levels = await tx.unitConversionLevel.findMany({
        where: { conversion_id: conversionId },
        select: { parent_unit_id: true, child_unit_id: true },
    });
    return [...new Set([locked.base_unit_id, ...levels.flatMap((level) => [level.parent_unit_id, level.child_unit_id])])];
};

// BR47: a conversion change (a clear, or another conversion) keeps every unit that a recipe line of this component uses.
// It runs after the item row lock, which serializes it with a recipe save (`FOR UPDATE` on the component).
const assertLineUnitsKept = async (
    tx: Prisma.TransactionClient,
    itemId: string,
    from: number | null,
    to: number | null,
): Promise<void> => {
    if (from === to) return;
    const keptUnitIds = to === null ? [] : await lockConversionUnits(tx, to);
    const usage = await findLineUnitUsage(tx, { componentId: itemId, keptUnitIds });
    if (usage.length > 0) throw lineUnitInUseError(usage);
};

// D14: a parallel delete or base change of the conversion wins at the composite FK.
// Prisma reports the constraint in the message or in `meta` (adapter error); the name picks this FK only.
const isConversionForeignKeyViolation = (error: unknown): boolean => {
    if (!isPrismaForeignKeyError(error)) return false;
    const { message, meta } = error as { message?: unknown; meta?: unknown };
    return String(message).includes(UNIT_CONVERSION_FK) || JSON.stringify(meta ?? {}).includes(UNIT_CONVERSION_FK);
};

export const buildWhere = (
    type: ItemTypeValue,
    query: ItemListQuery,
    access: SupplierReadAccess = unrestrictedSupplierAccess,
): Prisma.ItemWhereInput => {
    const view = query.view ?? "main";
    const and: Prisma.ItemWhereInput[] = [{ type }];
    if (view === "trash") and.push({ deleted_at: { not: null } });
    else {
        and.push({ deleted_at: null });
        if (view === "discontinue") and.push({ status: "DISCONTINUE" });
        else and.push({ status: { not: "DISCONTINUE" } });
    }
    if (query.status) and.push({ status: query.status });
    if (query.category_id !== undefined) and.push({ category_id: Number(query.category_id) });
    if (query.unit_id !== undefined) and.push({ unit_id: Number(query.unit_id) });
    if (query.is_others !== undefined) and.push({ is_others: query.is_others === true || query.is_others === "true" });
    // The route schema of the type decides who may send these two (the RM query refuses them).
    if (query.size !== undefined) and.push({ size: { size: Number(query.size) } });
    if (query.gender) and.push({ gender: query.gender });
    // BR11: FG only. The RM query refuses the field, so it never reaches here.
    if (query.plan_purchase !== undefined) {
        and.push({ plan_purchase: query.plan_purchase === true || query.plan_purchase === "true" });
    }
    // S8 BR12: FG only (the RM query refuses it). `none` = FG items without a group; an item without a parameter row has none.
    if (query.forecast_group_id !== undefined) {
        and.push(query.forecast_group_id === "none"
            ? { forecast_params: { none: { forecast_group_id: { not: null } } } }
            : { forecast_params: { some: { forecast_group_id: query.forecast_group_id } } });
    }
    // BR8, BR12: one supplier filter, and only the supplier kinds the actor can read match.
    if (query.supplier_slug) {
        and.push({ suppliers: { some: { supplier: { slug: query.supplier_slug, OR: readableSupplierKinds(access) } } } });
    }
    // BR27, BR12: one statement; the unit, category, and readable supplier names join into the
    // same query (D09).
    if (query.search) {
        const contains = { contains: query.search, mode: "insensitive" } as const;
        and.push({
            OR: [
                { sku: contains },
                { name: contains },
                { unit: { name: contains } },
                { category: { name: contains } },
                { suppliers: { some: { supplier: { name: contains, OR: readableSupplierKinds(access) } } } },
            ],
        });
    }
    return { AND: and };
};

// D05: the sort key is a closed enum. `category` sorts by the category name; the id breaks ties.
export const buildOrderBy = (
    sortBy: ItemListQuery["sortBy"] = "updated_at",
    sortOrder: "asc" | "desc" = "desc",
): Prisma.ItemOrderByWithRelationInput[] => [
    sortBy === "category" ? { category: { name: sortOrder } } : { [sortBy]: sortOrder },
    { id: "asc" },
];

// N5: one list query with the supplier rows of the page, plus the count. A row has at most 5
// suppliers, so the list stays one query (D09); the mapping drops the rows the actor cannot read (S10).
// BR36: the FG list and detail show the number of lines of each recipe. One grouped query per page (D09).
// Without `production:recipe:read` the value is null. RM rows keep the field absent.
const withRecipeLineCounts = async (
    type: ItemTypeValue,
    items: ResponseItemDTO[],
    readRecipe: boolean,
): Promise<ResponseItemDTO[]> => {
    if (type !== "FG") return items;
    if (!readRecipe) return items.map((item) => ({ ...item, recipe_line_count: null }));
    const counts = await countRecipeLines(prisma, items.map((item) => item.id));
    return items.map((item) => ({ ...item, recipe_line_count: counts.get(item.id) ?? 0 }));
};

export const listItems = async (
    type: ItemTypeValue,
    query: ItemListQuery,
    access: SupplierReadAccess = unrestrictedSupplierAccess,
    readRecipe = false,
): Promise<PaginatedResponse<ResponseItemDTO, ItemListQuery>> => {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? DEFAULT_TAKE));
    const where = buildWhere(type, query, access);

    const [rows, total] = await Promise.all([
        prisma.item.findMany({
            where,
            include: ITEM_DETAIL_INCLUDE,
            orderBy: buildOrderBy(query.sortBy, query.sortOrder),
            skip,
            take,
        }),
        prisma.item.count({ where }),
    ]);
    // S8 BR12: the FG list shows the Forecast Group; the parameter rows come in the same query (D09). An RM row has no `forecast`.
    const items = rows.map((row) => ({
        ...mapItem(row),
        suppliers: mapReadableSuppliers(row.suppliers, access),
        ...(row.type === "FG" ? { forecast: mapItemForecast(row.forecast_params) } : {}),
    }));
    return {
        items: await withRecipeLineCounts(type, items, readRecipe),
        total,
        page,
        take,
        query,
    };
};

export const getItem = async (
    type: ItemTypeValue,
    id: string,
    access: SupplierReadAccess = unrestrictedSupplierAccess,
    readRecipe = false,
): Promise<ResponseItemDTO> => {
    const row = await prisma.item.findFirst({
        where: { id, type, deleted_at: null },
        include: ITEM_DETAIL_INCLUDE,
    });
    if (!row) throw itemNotFound();
    const [item] = await withRecipeLineCounts(type, [mapItemDetail(row, access)], readRecipe);
    // S9a BR14, AC20: the FG item detail names the OPEN Projection that manages the item, null for a non-member (N2).
    if (type === "FG") {
        const membership = (await findOpenProdevMembers(prisma, [id])).get(id);
        return { ...item!, prodev_projection: membership ?? null };
    }
    return item!;
};

// Unit and size follow the FG and RM services: a name or number that is not in the master
// list is added (`fg.service.ts:264,272`, `rm.service.ts:152`; `lib/get-or-create.ts`).
const typeColumns = async (
    tx: Prisma.TransactionClient,
    input: CreateItemInput | UpdateItemInput,
): Promise<TypeColumns> => {
    if (input.type === "FG") {
        const size = await getOrCreateSize(tx, input.data.size);
        return { size_id: size.id, gender: input.data.gender, is_others: input.data.is_others ?? false };
    }
    return { min_stock: input.data.min_stock ?? null, is_others: input.data.is_others ?? false };
};

// BR21: two writers that create the same new unit or category at once: the loser hits the unique
// `slug` key and Postgres aborts its transaction. One retry then finds the row the winner made (D13).
const retryOnMasterSlugRace = async <T>(run: () => Promise<T>): Promise<T> => {
    try {
        return await run();
    } catch (error) {
        if (!isPrismaUniqueErrorOn(error, "slug")) throw error;
        return run();
    }
};

// F2 (BR27, flow.md → F2 delta): the FG Builder save with a `recipe` writes the FG item, the new RM items, and the recipe in one
// transaction. The lock waits of the recipe writers fit inside the timeout (as recipe.service.ts).
const RECIPE_TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 };

type RecipeLine = RequestFgRecipeDTO["items"][number];
const isNewItemLine = (line: RecipeLine): line is RequestFgRecipeNewItemLineDTO => "new_item" in line;

const recipeOf = (input: CreateItemInput | UpdateItemInput): RequestFgRecipeDTO | undefined =>
    input.type === "FG" ? input.data.recipe : undefined;

// The ids of the lines that name an existing component, in the order sent (BR35 allows a repeat).
const existingComponentIds = (recipe: RequestFgRecipeDTO): string[] => [
    ...new Set(recipe.items.flatMap((line) => (isNewItemLine(line) ? [] : [line.component_item_id]))),
];

/** What a save with a recipe wrote, for the activity log (A-F2-2). */
export type SavedBuilderRecipe = { action: "CREATE" | "UPDATE"; lineCount: number; newItemSkus: string[] };
/** The response item and, when the body held `recipe`, what the recipe step wrote. */
export type ItemWriteOutcome = { item: ResponseItemDTO; recipe?: SavedBuilderRecipe; forecastSaved?: boolean };

// Units of the new RM items: two statements for any number of names (D09, as `findOrCreateItemCategories`).
// The insert skips a duplicate slug without a P2002 (D13); a name whose slug repeats keeps the first spelling.
const findOrCreateUnits = async (
    tx: Prisma.TransactionClient,
    names: readonly string[],
): Promise<Map<string, { id: number; name: string }>> => {
    const bySlug = new Map<string, string>();
    for (const name of names) {
        const trimmed = name.trim();
        const slug = normalizeSlug(trimmed);
        if (!bySlug.has(slug)) bySlug.set(slug, trimmed);
    }
    await tx.unit.createMany({ data: [...bySlug].map(([slug, name]) => ({ slug, name })), skipDuplicates: true });
    const rows = await tx.unit.findMany({ where: { slug: { in: [...bySlug.keys()] } }, select: { id: true, slug: true, name: true } });
    return new Map(rows.map((row) => [row.slug, row]));
};

// BR51: an inline new RM item has the four fields of the form. The other columns take the RM create defaults: ACTIVE, Others
// off, no conversion, no minimum stock, no supplier rows. One insert for all of them (D09); the unique key on `sku` decides (D13).
// The result is keyed by the index of the line in `recipe.items`, in the shape of a locked row (BR6, BR38 read it).
const insertNewItems = async (
    tx: Prisma.TransactionClient,
    recipe: RequestFgRecipeDTO,
    actorEmail: string,
): Promise<Map<number, LockedItem>> => {
    const entries = recipe.items.flatMap((line, index) => (isNewItemLine(line) ? [{ index, item: line.new_item }] : []));
    if (entries.length === 0) return new Map();
    const categories = await findOrCreateItemCategories(tx, entries.map(({ item }) => item.category));
    const units = await findOrCreateUnits(tx, entries.map(({ item }) => item.unit));
    const resolved = entries.map(({ index, item }) => {
        const category = categories.get(normalizeSlug(item.category.trim()));
        const unit = units.get(normalizeSlug(item.unit.trim()));
        if (!category || !unit) throw new Error(`Category or unit of the new item ${item.sku} is missing after the create`);
        return { index, item, category, unit };
    });
    const created = await tx.item.createManyAndReturn({
        data: resolved.map(({ item, category, unit }) => ({
            sku: item.sku,
            type: "RM" as const,
            name: item.name,
            category_id: category.id,
            unit_id: unit.id,
            updated_by: actorEmail,
        })),
        select: { id: true, sku: true },
    });
    const idBySku = new Map(created.map((row) => [row.sku, row.id]));
    return new Map(resolved.map(({ index, item, unit }): [number, LockedItem] => {
        const id = idBySku.get(item.sku);
        if (id === undefined) throw new Error(`The new item ${item.sku} was not returned by the insert`);
        return [index, {
            id,
            sku: item.sku,
            name: item.name,
            type: "RM",
            status: "ACTIVE",
            deleted_at: null,
            version: 1,
            is_others: false,
            plan_purchase: false,
            unit: unit.name,
            unit_id: unit.id,
            unit_conversion_id: null,
        }];
    }));
};

type RecipeWrite = {
    fgId: string;
    recipe: RequestFgRecipeDTO;
    // The rows `lockItemsInOrder` locked: the FG item (edit) and every existing component.
    locked: Map<string, LockedItem>;
    isEdit: boolean;
    actorEmail: string;
};

// F2 N3: runs after the FG item write, under the graph lock and the item row locks. The order is the one of the recipe save:
// new RM items, conversions `FOR SHARE`, component refusals (BR6), units (BR38), loop (BR34, edit only), then the replace.
// The item write bumped the version once (BR53), so the replace does not bump it again. Every error rolls the whole save back (BR27).
const writeBuilderRecipe = async (tx: Prisma.TransactionClient, write: RecipeWrite): Promise<SavedBuilderRecipe> => {
    const { fgId, recipe, isEdit, actorEmail } = write;
    const existingIds = existingComponentIds(recipe);
    const newItems = await insertNewItems(tx, recipe, actorEmail);
    const conversionIds = conversionIdsOf(existingIds.map((id) => write.locked.get(id)));
    await lockConversionsInOrder(tx, conversionIds);
    const trees = await readConversionTrees(tx, conversionIds);

    // A new item joins the locked rows and its line names its id, so every index below is the index in `recipe.items` (N4).
    const rows = new Map(write.locked);
    const lines = recipe.items.map((line, index): RecipeLineInput => {
        if (!isNewItemLine(line)) return line;
        const created = newItems.get(index);
        if (!created) throw new Error(`The new item of recipe line ${index} was not created`);
        rows.set(created.id, created);
        return { component_item_id: created.id, quantity: line.quantity, use_size_calc: line.use_size_calc ?? false };
    });
    const refusals = componentRefusals(fgId, lines, rows);
    if (refusals.length > 0) throw invalidComponentError(refusals);
    const normalized = normalizeLineUnits(lines, rows, trees);
    if (isEdit) {
        // A new FG item cannot close a loop: no recipe holds it yet.
        const loop = await findRecipeLoop(tx, fgId, existingIds);
        if (loop) throw await recipeLoopError(tx, loop);
    }
    const hadLines = isEdit && ((await countRecipeLines(tx, [fgId])).get(fgId) ?? 0) > 0;
    await replaceRecipe(tx, fgId, { description: recipe.description, items: normalized }, actorEmail);
    return {
        action: hadLines ? "UPDATE" : "CREATE",
        lineCount: normalized.length,
        newItemSkus: [...newItems.values()].map((created) => created.sku),
    };
};

// The SKUs a save with a recipe sends, each with the path that the form maps onto a field (AC55, AB26).
type SentSku = { sku: string; path: Array<string | number> };

const sentSkus = (recipe: RequestFgRecipeDTO, fgSku?: string): SentSku[] => [
    ...(fgSku === undefined ? [] : [{ sku: fgSku, path: ["sku"] }]),
    ...recipe.items.flatMap((line, index): SentSku[] =>
        isNewItemLine(line) ? [{ sku: line.new_item.sku, path: ["recipe", "items", index, "new_item", "sku"] }] : []),
];

// D13: the unique key decided and the transaction rolled back. One read of the sent SKUs names each taken one, so the form
// shows one error per field (api.md: 409 SKU_TAKEN). A SKU that the read does not find was freed since: the generic answer stays.
const skuTakenOf = async (sent: SentSku[]): Promise<ConflictError> => {
    const rows = await prisma.item.findMany({ where: { sku: { in: sent.map(({ sku }) => sku) } }, select: { sku: true } });
    const taken = new Set(rows.map((row) => row.sku));
    const issues = sent
        .filter(({ sku }) => taken.has(sku))
        .map(({ path }) => ({ code: "custom", path, message: SKU_TAKEN_MESSAGE }));
    return issues.length === 0 ? skuTaken() : new ConflictError(SKU_TAKEN_MESSAGE, "SKU_TAKEN", issues);
};

export const createItemWithOutcome = async (
    input: CreateItemInput,
    actorEmail: string,
    access: SupplierReadAccess = unrestrictedSupplierAccess,
): Promise<ItemWriteOutcome> => {
    const { data } = input;
    const recipe = recipeOf(input);
    try {
        const { row, saved } = await retryOnMasterSlugRace(() => prisma.$transaction(async (tx) => {
            // F2 N3: the graph lock is the first statement of a save with a recipe (flow.md → Lock order).
            if (recipe) await takeDomainLock(tx, PRODUCTION_RECIPE_GRAPH);
            // Flow steps 1, 3, 4: resolve and lock the suppliers, BR8 on the incoming rows, and
            // BR6 on the state the create writes (plan_purchase defaults to false).
            const resolved = data.suppliers?.length
                ? await resolveItemSuppliers(tx, data.suppliers)
                : undefined;
            // F2 N3: the existing components lock after the suppliers, in id order, before any insert.
            const locked = recipe ? await lockItemsInOrder(tx, existingComponentIds(recipe)) : undefined;
            if (resolved) await assertFragranceSupplierChange(tx, access, resolved.incomingFragranceIds);
            const planPurchase = input.type === "FG" ? (input.data.plan_purchase ?? false) : false;
            // BR6 is an FG rule: an RM item holds rows with no setting at all (BR2).
            if (input.type === "FG") assertPlanPurchaseAllowsRows(planPurchase, resolved?.rows.size ?? 0);
            const specialTestRequired = resolveSpecialTestRequired(input.type, planPurchase, data.special_test_required, {
                special_test_required: false,
                plan_purchase: false,
            });

            const category = await findOrCreateItemCategory(tx, data.category);
            const unit = await getOrCreateUnit(tx, data.unit.trim());
            const unitConversionId = await assertConversionMatchesUnit(tx, unit.id, data.unit_conversion_id, null);
            const columns = await typeColumns(tx, input);
            const created = await tx.item.create({
                // N6: the column mapping is shared with the batched FG create of Prodev (`item-create.shared.ts`).
                data: itemCreateData(
                    {
                        sku: data.sku,
                        type: input.type,
                        name: data.name,
                        category_id: category.id,
                        unit_id: unit.id,
                        unit_conversion_id: unitConversionId,
                        status: data.status,
                        description: data.description,
                        plan_purchase: planPurchase,
                        special_test_required: specialTestRequired,
                        ...columns,
                    },
                    actorEmail,
                ),
                select: { id: true },
            });
            if (resolved) await replaceItemSuppliers(tx, created.id, resolved);
            // S8 BR12, AC19b: every new FG item gets its parameter row, with the defaults when the body has no `forecast`.
            if (input.type === "FG") {
                await writeForecastOnCreate(tx, { id: created.id, status: data.status ?? "ACTIVE" }, input.data.forecast, actorEmail);
            }
            const saved = recipe && locked
                ? await writeBuilderRecipe(tx, { fgId: created.id, recipe, locked, isEdit: false, actorEmail })
                : undefined;
            const row = await tx.item.findUniqueOrThrow({ where: { id: created.id }, include: ITEM_DETAIL_INCLUDE });
            return { row, saved };
        }, recipe ? RECIPE_TX_OPTIONS : undefined));
        return { item: mapItemDetail(row, access), ...(saved ? { recipe: saved } : {}), ...(input.type === "FG" && input.data.forecast ? { forecastSaved: true } : {}) };
    } catch (error) {
        if (isPrismaCheckViolationOn(error, PREFERRED_CONSTRAINT)) throw preferredRequiredError();
        if (isPrismaCheckViolationOn(error, SPECIAL_TEST_CHECK)) throw specialTestNotPurchasable();
        if (isConversionForeignKeyViolation(error)) throw conversionNotFound();
        if (recipe && isPrismaUniqueErrorOn(error, "sku")) throw await skuTakenOf(sentSkus(recipe, data.sku));
        return rethrowSkuTaken(error);
    }
};

export const createItem = async (
    input: CreateItemInput,
    actorEmail: string,
    access: SupplierReadAccess = unrestrictedSupplierAccess,
): Promise<ResponseItemDTO> => (await createItemWithOutcome(input, actorEmail, access)).item;

// D12, D14, N4: with purchase data the edit is one locked check-then-act in the lock order of
// `docs/modules/item/purchase/flow.md` → "Edit with supplier rows". `type` is never written (BR1).
// F2 N3: with a `recipe`, one statement locks the FG item and every existing component in id order, in place of the single-row
// lock (D14). The other rows go on as the recipe save locks them.
const lockEditRows = async (
    tx: Prisma.TransactionClient,
    id: string,
    recipe: RequestFgRecipeDTO | undefined,
): Promise<{ locked: LockedItemRow | undefined; rows: Map<string, LockedItem> }> => {
    if (recipe) {
        const rows = await lockItemsInOrder(tx, [...new Set([id, ...existingComponentIds(recipe)])]);
        return { locked: rows.get(id), rows };
    }
    const [locked] = await tx.$queryRaw<LockedItemRow[]>`
        SELECT id, sku, type, deleted_at, version, status, is_others, plan_purchase, unit_conversion_id FROM items WHERE id = ${id} FOR UPDATE`;
    return { locked, rows: new Map() };
};

// BR14: the fields that a Prodev member keeps while its Projection is OPEN. A name or category edit stays allowed.
const changesProdevOwnedField = (data: RequestUpdateFgItemDTO, stored: Pick<LockedItemRow, "status" | "is_others">): boolean =>
    (data.status !== undefined && data.status !== stored.status)
    || (data.is_others ?? false) !== stored.is_others
    || data.forecast_change !== undefined
    || data.recipe !== undefined;

type PreferredSupplierKind = { is_fragrance: boolean; source: "LOCAL" | "IMPORT" };

// README BR3, A14: the preferred supplier that the item has after the save, as the planning group reads it (the kind and the
// source of the supplier, never a deleted supplier). Without a `suppliers` field the stored preferred row stays. An entry
// that names no live supplier gives no row: `resolveItemSuppliers` answers it later and rolls the save back.
const preferredKindsAfterSave = async (
    tx: Prisma.TransactionClient,
    id: string,
    suppliers: UpdateItemInput["data"]["suppliers"],
): Promise<PreferredSupplierKind[]> => {
    if (suppliers === undefined) {
        const rows = await tx.itemSupplier.findMany({
            where: { item_id: id, is_preferred: true, supplier: { deleted_at: null } },
            select: { supplier: { select: { is_fragrance: true, source: true } } },
        });
        return rows.map((row) => row.supplier);
    }
    const preferred = suppliers.filter((entry) => entry.is_preferred);
    const slugOf = (entry: (typeof preferred)[number]): string | null =>
        entry.supplier_slug ?? (entry.supplier ? normalizeSlug(entry.supplier.name) : null);
    const slugs = preferred.flatMap((entry) => slugOf(entry) ?? []);
    const live = slugs.length === 0 ? [] : await tx.supplier.findMany({
        where: { slug: { in: slugs }, deleted_at: null },
        select: { slug: true, is_fragrance: true, source: true },
    });
    const bySlug = new Map(live.map((row) => [row.slug, row]));
    return preferred.flatMap((entry): PreferredSupplierKind[] => {
        const slug = slugOf(entry);
        const found = slug === null ? undefined : bySlug.get(slug);
        if (found) return [found];
        // An inline supplier that does not exist yet is created here as a non-fragrance supplier (BR7).
        return !entry.supplier_slug && entry.supplier ? [{ is_fragrance: false, source: entry.supplier.source ?? "LOCAL" }] : [];
    });
};

// The planning group that the item has after this save (BR10, BR11). Empty map when the item is not live: the save answers 404.
const predictGroupAfterSave = async (tx: Prisma.TransactionClient, input: UpdateItemInput): Promise<Map<string, RmPlanningGroupDTO>> => {
    const { id, data } = input;
    const stored = await tx.item.findFirst({ where: { id, type: input.type, deleted_at: null }, select: { sku: true, type: true, plan_purchase: true } });
    if (!stored) return new Map();
    const planPurchase = input.type === "FG" ? (input.data.plan_purchase ?? stored.plan_purchase) : false;
    const preferred = await preferredKindsAfterSave(tx, id, data.suppliers);
    return new Map([[id, predictPlanningGroup(stored, { planPurchase, categorySlug: normalizeSlug(data.category.trim()), preferred })]]);
};

export const updateItemWithOutcome = async (
    input: UpdateItemInput,
    actorEmail: string,
    access: SupplierReadAccess = unrestrictedSupplierAccess,
): Promise<ItemWriteOutcome> => {
    const { id, data } = input;
    const recipe = recipeOf(input);
    try {
        const { row, saved } = await prisma.$transaction(async (tx) => {
            // F2 N3: the graph lock is the first statement of a save with a recipe (flow.md → Lock order).
            if (recipe) await takeDomainLock(tx, PRODUCTION_RECIPE_GRAPH);
            const suppliersInput = data.suppliers;
            // Recommendation approval BR3, A14 (flow.md → Planning group move, steps 1 and 2): a save that moves the item to
            // another planning group takes the EXCLUSIVE locks of the units of every month before the supplier and item rows.
            // A save that keeps the group takes none (PV1). The shared SUPPLIER_CATEGORY lock is lock 1 of the order. B1-R1-F1: a save
            // with `suppliers` takes it BEFORE the prediction reads the `source` and the kind of the candidate supplier. A supplier
            // write takes the lock exclusive, so the prediction never comes from before a committed supplier change.
            if (suppliersInput !== undefined) await takeSharedDomainLock(tx, SUPPLIER_CATEGORY);
            const groupMove = await lockGroupMoveUnits(tx, await predictGroupAfterSave(tx, input));
            // Step 1: the supplier rows and the supplier locks come before the item row (D14).
            const resolved: ResolvedItemSuppliers | undefined = suppliersInput === undefined
                ? undefined
                : suppliersInput.length > 0
                    ? await resolveItemSuppliers(tx, suppliersInput)
                    : { rows: new Map(), createdSupplierIds: new Set(), incomingFragranceIds: [] };
            // S8 BR12: a group change fences its groups before the item rows, as the group save of Settings does. C1-R1-F7: after
            // the unit locks and the supplier rows, the order of the item import (units, suppliers, forecast groups, items), so
            // the two writers never wait for each other's group row and unit lock.
            const groupChange: PreparedForecastChange | undefined = input.type === "FG" && input.data.forecast_change
                ? await prepareForecastChange(tx, input.data.forecast_change, actorEmail)
                : undefined;
            // Step 2: lock the item row, then check live, the path type, and the version.
            const { locked, rows } = await lockEditRows(tx, id, recipe);
            if (!locked || locked.type !== input.type || locked.deleted_at !== null) throw itemNotFound();
            // Step 3 of the move: the group and the months are read again under the item lock (AB15, AC40b, AC40c).
            await assertGroupMoveFence(tx, groupMove);
            // S9a BR14, D14: after the item row lock, a member of an OPEN Projection refuses a change of its status, Others
            // flag, Forecast Group, role, or recipe. The read runs in its own statement, so it sees a committed membership.
            // The edit writes `is_others` from the body and resets it to false when the body omits it (`typeColumns`).
            if (input.type === "FG" && changesProdevOwnedField(input.data, locked)) await assertNotOpenProdevMember(tx, id);
            if (locked.version !== data.version) throw staleVersion();
            // Step 3: BR8 after the lock, so a fragrance row that just committed is seen.
            if (resolved) await assertFragranceSupplierChange(tx, access, resolved.incomingFragranceIds, id);
            // Step 4: BR6 on the final state: the sent value, or the stored one when omitted.
            // It is an FG rule: an RM item holds rows with no setting at all (BR2).
            const planPurchase = input.type === "FG" ? (input.data.plan_purchase ?? locked.plan_purchase) : false;
            if (input.type === "FG") {
                const rowCount = resolved ? resolved.rows.size : await countItemSuppliers(tx, id);
                assertPlanPurchaseAllowsRows(planPurchase, rowCount);
            }
            // qc special-test-required BR1, BR2: read under the item row lock. The recipe lock query holds no flag column.
            const { special_test_required: storedSpecialTest } = await tx.item.findUniqueOrThrow({
                where: { id },
                select: { special_test_required: true },
            });
            const specialTestRequired = resolveSpecialTestRequired(input.type, planPurchase, data.special_test_required, {
                special_test_required: storedSpecialTest,
                plan_purchase: locked.plan_purchase,
            });
            // Step 5 (BR30): the setting turns off on a live component only when no live recipe uses it.
            if (input.type === "FG" && locked.plan_purchase && planPurchase === false) {
                await assertNotUsedInRecipe(tx, [{ id, sku: locked.sku }]);
            }

            const category = await findOrCreateItemCategory(tx, data.category);
            const unit = await getOrCreateUnit(tx, data.unit.trim());
            const unitConversionId = await assertConversionMatchesUnit(
                tx,
                unit.id,
                data.unit_conversion_id,
                locked.unit_conversion_id,
            );
            await assertLineUnitsKept(tx, id, locked.unit_conversion_id, unitConversionId);
            const columns = await typeColumns(tx, input);
            // Steps 4 and 5 of the move, before the first write: a locked unit or a WO that cannot move answers 409.
            const moved = await guardGroupMove(tx, groupMove);
            await tx.item.update({
                where: { id },
                data: {
                    name: data.name,
                    category_id: category.id,
                    unit_id: unit.id,
                    unit_conversion_id: unitConversionId,
                    status: data.status,
                    description: data.description ?? null,
                    plan_purchase: planPurchase,
                    special_test_required: specialTestRequired,
                    ...columns,
                    version: { increment: 1 },
                    updated_by: actorEmail,
                },
            });
            // Step 5: rows stay when the body omits `suppliers`; otherwise the set is replaced.
            if (resolved) await replaceItemSuppliers(tx, id, resolved);
            // Steps 6 and 7 of the move: the move events and the end of an empty confirmation, in this transaction.
            await recordGroupMove(tx, groupMove, moved, actorEmail);
            if (input.type === "FG") {
                if (groupChange) await applyForecastChange(tx, { id, status: data.status ?? "ACTIVE" }, groupChange, actorEmail);
                if (input.data.z_value !== undefined || input.data.lead_time !== undefined || input.data.safety_percentage !== undefined) {
                    await writeForecastScalars(tx, id, input.data);
                }
            }
            const saved = recipe
                ? await writeBuilderRecipe(tx, { fgId: id, recipe, locked: rows, isEdit: true, actorEmail })
                : undefined;
            const row = await tx.item.findUniqueOrThrow({ where: { id }, include: ITEM_DETAIL_INCLUDE });
            return { row, saved };
        }, recipe ? RECIPE_TX_OPTIONS : undefined);
        return { item: mapItemDetail(row, access), ...(saved ? { recipe: saved } : {}), ...(input.type === "FG" && updateSetsForecast(input.data) ? { forecastSaved: true } : {}) };
    } catch (error) {
        if (isPrismaCheckViolationOn(error, PREFERRED_CONSTRAINT)) throw preferredRequiredError();
        if (isPrismaCheckViolationOn(error, SPECIAL_TEST_CHECK)) throw specialTestNotPurchasable();
        if (isConversionForeignKeyViolation(error)) throw conversionNotFound();
        // The edit sends no FG SKU (BR20): only the new RM SKUs can collide.
        if (recipe && isPrismaUniqueErrorOn(error, "sku")) throw await skuTakenOf(sentSkus(recipe));
        return rethrowSkuTaken(error);
    }
};

export const updateItem = async (
    input: UpdateItemInput,
    actorEmail: string,
    access: SupplierReadAccess = unrestrictedSupplierAccess,
): Promise<ResponseItemDTO> => (await updateItemWithOutcome(input, actorEmail, access)).item;
