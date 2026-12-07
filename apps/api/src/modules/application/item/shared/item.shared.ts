import type { Prisma } from "@prisma/client";
import type { GENDER, ITEM_TYPE } from "@erp/shared/enums";
import type {
    QueryFgItemDTO,
    RequestCreateFgItemDTO,
    RequestCreateRmItemDTO,
    RequestUpdateFgItemDTO,
    RequestUpdateRmItemDTO,
    ResponseItemDTO,
} from "@erp/shared/item/item.schema";
import { ITEM_PREFERRED_REQUIRED_MESSAGE } from "@erp/shared/item/item-supplier.schema";
import type { PaginatedResponse } from "@erp/shared/types";
import prisma from "../../../../config/prisma.js";
import { ConflictError, NotFoundError, ValidationError } from "../../../../lib/errors.js";
import { getOrCreateSize, getOrCreateUnit } from "../../../../lib/get-or-create.js";
import { isPrismaCheckViolationOn, isPrismaForeignKeyError, isPrismaUniqueErrorOn } from "../../../../lib/prisma-errors.js";
import { countRecipeLines, findLineUnitUsage, lineUnitInUseError } from "../../../../lib/recipe-usage.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { findOrCreateItemCategory } from "../category/category.service.js";
import { assertNotUsedInRecipe } from "./item-recipe-usage.shared.js";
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
} from "./item-supplier.shared.js";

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
export const ITEM_DETAIL_INCLUDE = { ...ITEM_INCLUDE, ...ITEM_SUPPLIER_INCLUDE } satisfies Prisma.ItemInclude;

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
});

export const itemNotFound = () => new NotFoundError("Item tidak ditemukan", "NOT_FOUND");

// The row the edit locks before it checks the version and the setting (D14).
type LockedItemRow = {
    id: string;
    sku: string;
    type: ItemTypeValue;
    deleted_at: Date | null;
    version: number;
    plan_purchase: boolean;
    unit_conversion_id: number | null;
};

export const staleVersion = () =>
    new ConflictError("Item sudah berubah. Muat ulang lalu coba lagi.", "STALE_VERSION");

// BR2: the unique key on `sku` decides, there is no check-then-act (D13). The details
// have the shape of a validation issue, so the form maps the error onto the `sku` field.
const skuTaken = () =>
    new ConflictError("SKU sudah dipakai item lain", "SKU_TAKEN", [
        { code: "custom", path: ["sku"], message: "SKU sudah dipakai item lain" },
    ]);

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
    const items = rows.map((row) => ({ ...mapItem(row), suppliers: mapReadableSuppliers(row.suppliers, access) }));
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

export const createItem = async (
    input: CreateItemInput,
    actorEmail: string,
    access: SupplierReadAccess = unrestrictedSupplierAccess,
): Promise<ResponseItemDTO> => {
    const { data } = input;
    try {
        const row = await retryOnMasterSlugRace(() => prisma.$transaction(async (tx) => {
            // Flow steps 1, 3, 4: resolve and lock the suppliers, BR8 on the incoming rows, and
            // BR6 on the state the create writes (plan_purchase defaults to false).
            const resolved = data.suppliers?.length
                ? await resolveItemSuppliers(tx, data.suppliers)
                : undefined;
            if (resolved) await assertFragranceSupplierChange(tx, access, resolved.incomingFragranceIds);
            const planPurchase = input.type === "FG" ? (input.data.plan_purchase ?? false) : false;
            // BR6 is an FG rule: an RM item holds rows with no setting at all (BR2).
            if (input.type === "FG") assertPlanPurchaseAllowsRows(planPurchase, resolved?.rows.size ?? 0);

            const category = await findOrCreateItemCategory(tx, data.category);
            const unit = await getOrCreateUnit(tx, data.unit.trim());
            const unitConversionId = await assertConversionMatchesUnit(tx, unit.id, data.unit_conversion_id, null);
            const columns = await typeColumns(tx, input);
            const created = await tx.item.create({
                data: {
                    sku: data.sku,
                    type: input.type,
                    name: data.name,
                    category_id: category.id,
                    unit_id: unit.id,
                    unit_conversion_id: unitConversionId,
                    status: data.status ?? "ACTIVE",
                    description: data.description ?? null,
                    plan_purchase: planPurchase,
                    ...columns,
                    updated_by: actorEmail,
                },
                select: { id: true },
            });
            if (resolved) await replaceItemSuppliers(tx, created.id, resolved);
            return tx.item.findUniqueOrThrow({ where: { id: created.id }, include: ITEM_DETAIL_INCLUDE });
        }));
        return mapItemDetail(row, access);
    } catch (error) {
        if (isPrismaCheckViolationOn(error, PREFERRED_CONSTRAINT)) throw preferredRequiredError();
        if (isConversionForeignKeyViolation(error)) throw conversionNotFound();
        return rethrowSkuTaken(error);
    }
};

// D12, D14, N4: with purchase data the edit is one locked check-then-act in the lock order of
// `docs/modules/item/purchase/flow.md` → "Edit with supplier rows". `type` is never written (BR1).
export const updateItem = async (
    input: UpdateItemInput,
    actorEmail: string,
    access: SupplierReadAccess = unrestrictedSupplierAccess,
): Promise<ResponseItemDTO> => {
    const { id, data } = input;
    try {
        const row = await prisma.$transaction(async (tx) => {
            const suppliersInput = data.suppliers;
            // Step 1: the supplier rows and the supplier locks come before the item row (D14).
            const resolved: ResolvedItemSuppliers | undefined = suppliersInput === undefined
                ? undefined
                : suppliersInput.length > 0
                    ? await resolveItemSuppliers(tx, suppliersInput)
                    : { rows: new Map(), createdSupplierIds: new Set(), incomingFragranceIds: [] };
            // Step 2: lock the item row, then check live, the path type, and the version.
            const [locked] = await tx.$queryRaw<LockedItemRow[]>`
                SELECT id, sku, type, deleted_at, version, plan_purchase, unit_conversion_id FROM items WHERE id = ${id} FOR UPDATE`;
            if (!locked || locked.type !== input.type || locked.deleted_at !== null) throw itemNotFound();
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
                    ...columns,
                    version: { increment: 1 },
                    updated_by: actorEmail,
                },
            });
            // Step 5: rows stay when the body omits `suppliers`; otherwise the set is replaced.
            if (resolved) await replaceItemSuppliers(tx, id, resolved);
            return tx.item.findUniqueOrThrow({ where: { id }, include: ITEM_DETAIL_INCLUDE });
        });
        return mapItemDetail(row, access);
    } catch (error) {
        if (isPrismaCheckViolationOn(error, PREFERRED_CONSTRAINT)) throw preferredRequiredError();
        if (isConversionForeignKeyViolation(error)) throw conversionNotFound();
        return rethrowSkuTaken(error);
    }
};
