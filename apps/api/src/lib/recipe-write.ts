import type { Prisma, ProductionRecipe } from "@prisma/client";
import type { RequestSaveProductionRecipeDTO } from "@erp/shared/production/recipe/recipe.schema";
import { unitOptionsFor, type ConversionTreeInput, type UnitOption } from "@erp/shared/lib/unit-ratio";
import { ConflictError, ValidationError } from "./errors.js";

// The recipe write steps shared by the production recipe feature and the item feature (item FG builder, N2).
// The steps keep the lock order of flow.md → Save: graph lock, item rows, conversions, then the checks and the writes (D14).
// Each function takes the transaction client `tx` or a `db` slice, so it joins the transaction of its caller (A05).

// Row of the FG item and of each component, read under `FOR UPDATE` (flow.md → Save, D14).
export type LockedItem = {
    id: string;
    sku: string;
    name: string;
    type: "FG" | "RM";
    status: "ACTIVE" | "DISCONTINUE" | "NEW_LAUNCHING";
    deleted_at: Date | null;
    version: number;
    is_others: boolean;
    plan_purchase: boolean;
    unit: string;
    // F1: the item unit and its conversion decide the units a line can use (BR37, BR38).
    unit_id: number;
    unit_conversion_id: number | null;
};

// api.md: the reasons of `details.lines[]` on a 400 INVALID_RECIPE_COMPONENT.
export type RecipeLineReason = "UNKNOWN" | "SELF" | "TRASHED" | "OTHERS" | "NOT_BOUGHT";
export type LineRefusal = { index: number; reason: RecipeLineReason };
// api.md: `details.lines[]` of a 400 INVALID_RECIPE_UNIT.
export type UnitRefusal = { index: number };

export type RecipeLineInput = RequestSaveProductionRecipeDTO["items"][number];

/** Locks the rows of `ids` in id order (D14). The caller reads `deleted_at` and the other flags only after this call (L354). */
export async function lockItemsInOrder(tx: Prisma.TransactionClient, ids: string[]): Promise<Map<string, LockedItem>> {
    const rows = await tx.$queryRaw<LockedItem[]>`
        SELECT i.id, i.sku, i.name, i.type, i.status, i.deleted_at, i.version, i.is_others, i.plan_purchase, u.name AS unit,
               i.unit_id, i.unit_conversion_id
        FROM items i
        JOIN units u ON u.id = i.unit_id
        WHERE i.id = ANY(${ids}::text[])
        ORDER BY i.id
        FOR UPDATE OF i`;
    return new Map(rows.map((row) => [row.id, row]));
}

/** S9a BR14: the 409 text of a write outside Prodev that hits a member item of an `OPEN` Projection (api.md). */
export const PRODEV_MANAGED_MESSAGE = "Item dikelola Prodev";

/** The OPEN Projection that manages an item: its id and its name (the name of its Forecast Group). */
export type OpenProdevMembership = { id: string; name: string };

/** The reason of an import row error for a managed item: "Item dikelola Prodev: <Projection>" (BR14, N9). */
export const prodevManagedReason = (membership: OpenProdevMembership): string => `${PRODEV_MANAGED_MESSAGE}: ${membership.name}`;

/**
 * Item ids of `itemIds` that are members of an `OPEN` Projection, with that Projection, in one query (D09). A member row of
 * an old Projection has no `item_id` and never matches (BR1). The caller holds the item row locks (`FOR UPDATE`) first and
 * calls this in a later statement: a Prodev write commits its membership while it holds the same row lock, so this read
 * never misses a committed membership (BR20, N7).
 */
export async function findOpenProdevMembers(
    db: Pick<Prisma.TransactionClient, "$queryRaw">,
    itemIds: readonly string[],
): Promise<Map<string, OpenProdevMembership>> {
    if (itemIds.length === 0) return new Map();
    const ids = [...new Set(itemIds)];
    const rows = await db.$queryRaw<Array<{ item_id: string; projection_id: string; projection_name: string }>>`
        SELECT m.item_id, p.id AS projection_id, g.name AS projection_name
        FROM prodev_projection_members m
        JOIN prodev_projections p ON p.id = m.projection_id
        JOIN forecast_groups g ON g.id = p.forecast_group_id
        WHERE m.item_id = ANY(${ids}::text[]) AND p.status = 'OPEN'`;
    return new Map(rows.map((row) => [row.item_id, { id: row.projection_id, name: row.projection_name }]));
}

/** Throws 409 when the item is a member of an `OPEN` Projection. Call it after the item row lock (BR14). */
export async function assertNotOpenProdevMember(db: Pick<Prisma.TransactionClient, "$queryRaw">, itemId: string): Promise<void> {
    if ((await findOpenProdevMembers(db, [itemId])).size > 0) throw new ConflictError(PRODEV_MANAGED_MESSAGE);
}

// F1 (flow.md → F1 delta → Save, N4): the conversions of the locked components are read `FOR SHARE` in id order, after the item
// locks. A running conversion edit holds its row, so the share lock waits and the read sees the committed levels.
export async function lockConversionsInOrder(tx: Prisma.TransactionClient, ids: number[]): Promise<void> {
    if (ids.length === 0) return;
    await tx.$queryRaw`SELECT id FROM unit_conversions WHERE id = ANY(${ids}::int[]) ORDER BY id FOR SHARE`;
}

/** The distinct conversion ids of the given items, in id order. */
export function conversionIdsOf(items: Iterable<{ unit_conversion_id: number | null } | undefined>): number[] {
    const ids = new Set<number>();
    for (const item of items) {
        if (item?.unit_conversion_id != null) ids.add(item.unit_conversion_id);
    }
    return [...ids].sort((left, right) => left - right);
}

export type ConversionTrees = Map<number, ConversionTreeInput>;

/** The base unit and the levels of each conversion, in one query (D09). The levels keep row order, which is the tree order. */
export async function readConversionTrees(db: Pick<Prisma.TransactionClient, "unitConversion">, ids: number[]): Promise<ConversionTrees> {
    if (ids.length === 0) return new Map();
    const unit = { select: { id: true, name: true } } as const;
    const rows = await db.unitConversion.findMany({
        where: { id: { in: ids } },
        select: {
            id: true,
            base_unit: unit,
            levels: {
                orderBy: { id: "asc" },
                select: { parent_unit: unit, parent_quantity: true, child_unit: unit, child_quantity: true },
            },
        },
    });
    return new Map(rows.map((row): [number, ConversionTreeInput] => [
        row.id,
        {
            base_unit: row.base_unit,
            levels: row.levels.map((level) => ({
                parent_unit: level.parent_unit,
                parent_quantity: level.parent_quantity.toFixed(6),
                child_unit: level.child_unit,
                child_quantity: level.child_quantity.toFixed(6),
            })),
        },
    ]));
}

// The fields of an item row that decide its unit options.
export type UnitHolder = { id: string; unit_id: number; unit_conversion_id: number | null; unit: { name: string } };

/** BR43: the unit options of each component, keyed by item id. A conversion that is not in `trees` is an internal error (BR46, BR47). */
export function unitOptionsByComponent(components: Iterable<UnitHolder>, trees: ConversionTrees): Map<string, UnitOption[]> {
    const byItem = new Map<string, UnitOption[]>();
    for (const component of components) {
        if (byItem.has(component.id)) continue;
        const tree = component.unit_conversion_id === null ? null : trees.get(component.unit_conversion_id);
        if (tree === undefined) throw new Error(`Unit conversion ${component.unit_conversion_id} of item ${component.id} was not read`);
        byItem.set(component.id, unitOptionsFor({ id: component.unit_id, name: component.unit.name }, tree));
    }
    return byItem;
}

export function optionsOfComponent(optionsByItem: Map<string, UnitOption[]>, itemId: string): UnitOption[] {
    const options = optionsByItem.get(itemId);
    if (!options) throw new Error(`Unit options of item ${itemId} were not built`);
    return options;
}

// BR6, BR11: the component rules. A component is a live item with Others off, an RM item or a bought FG item.
function componentReason(fgId: string, componentId: string, component: LockedItem | undefined): RecipeLineReason | null {
    if (componentId === fgId) return "SELF";
    if (!component) return "UNKNOWN";
    if (component.deleted_at !== null) return "TRASHED";
    if (component.is_others) return "OTHERS";
    if (component.type === "FG" && !component.plan_purchase) return "NOT_BOUGHT";
    return null;
}

export function componentRefusals(
    fgId: string,
    lines: RecipeLineInput[],
    locked: Map<string, LockedItem>,
): LineRefusal[] {
    return lines.flatMap((line, index) => {
        const reason = componentReason(fgId, line.component_item_id, locked.get(line.component_item_id));
        return reason ? [{ index, reason }] : [];
    });
}

export function invalidComponentError(refusals: LineRefusal[]): ValidationError {
    return new ValidationError(
        "Satu atau lebih bahan baku tidak ditemukan atau tidak valid",
        { lines: refusals },
        400,
        "INVALID_RECIPE_COMPONENT",
    );
}

export function invalidUnitError(refusals: UnitRefusal[]): ValidationError {
    return new ValidationError("Satuan tidak ada di konversi bahan", { lines: refusals }, 400, "INVALID_RECIPE_UNIT");
}

/**
 * BR37, BR38: each non-null `unit_id` must be a unit of its component's options. A unit equal to the item unit
 * is stored as null, the item unit. Runs after the component check, under the item and conversion locks.
 */
export function normalizeLineUnits(
    lines: RecipeLineInput[],
    locked: Map<string, LockedItem>,
    trees: ConversionTrees,
): RecipeLineInput[] {
    const optionsByItem = unitOptionsByComponent(
        lines.flatMap((line) => {
            const component = locked.get(line.component_item_id);
            return component ? [{ ...component, unit: { name: component.unit } }] : [];
        }),
        trees,
    );
    const refusals: UnitRefusal[] = [];
    const normalized = lines.map((line, index): RecipeLineInput => {
        const component = locked.get(line.component_item_id);
        if (line.unit_id === undefined || line.unit_id === null || !component) return { ...line, unit_id: null };
        if (line.unit_id === component.unit_id) return { ...line, unit_id: null };
        if (!optionsByItem.get(component.id)?.some((option) => option.unit_id === line.unit_id)) refusals.push({ index });
        return line;
    });
    if (refusals.length > 0) throw invalidUnitError(refusals);
    return normalized;
}

/** Replaces the header and every line of one FG item. The lines keep the saved order (ids follow `createMany`). */
export async function replaceRecipe(
    tx: Prisma.TransactionClient,
    itemId: string,
    input: { description?: string | null; items: RecipeLineInput[] },
    actorEmail: string,
): Promise<ProductionRecipe> {
    const description = input.description ?? null;
    const header = await tx.productionRecipe.upsert({
        where: { item_id: itemId },
        create: { item_id: itemId, item_type: "FG", description, created_by: actorEmail, updated_by: actorEmail },
        update: { description, updated_by: actorEmail },
    });
    await tx.productionRecipeLine.deleteMany({ where: { recipe_item_id: itemId } });
    await tx.productionRecipeLine.createMany({
        data: input.items.map((line) => ({
            recipe_item_id: itemId,
            component_item_id: line.component_item_id,
            quantity: line.quantity,
            unit_id: line.unit_id ?? null,
            use_size_calc: line.use_size_calc ?? false,
        })),
    });
    return header;
}

/** One FG item and the lines that replace its recipe, in a batched write (N5). The lines are already normalized. */
export type RecipeWriteRow = { itemId: string; items: RecipeLineInput[] };

/**
 * Replaces the header and every line of many FG items in 4 statements, whatever the row count (D09, N5): header `createMany`
 * with `skipDuplicates`, header `updateMany`, line `deleteMany`, line `createMany`. The header description is not written:
 * a batch keeps the stored description. The caller holds the graph lock and the item locks (D14).
 */
export async function replaceRecipes(tx: Prisma.TransactionClient, rows: RecipeWriteRow[], actorEmail: string): Promise<void> {
    if (rows.length === 0) return;
    const itemIds = rows.map((row) => row.itemId);
    await tx.productionRecipe.createMany({
        data: itemIds.map((item_id) => ({ item_id, item_type: "FG" as const, created_by: actorEmail, updated_by: actorEmail })),
        skipDuplicates: true,
    });
    await tx.productionRecipe.updateMany({ where: { item_id: { in: itemIds } }, data: { updated_by: actorEmail } });
    await tx.productionRecipeLine.deleteMany({ where: { recipe_item_id: { in: itemIds } } });
    await tx.productionRecipeLine.createMany({
        data: rows.flatMap((row) =>
            row.items.map((line) => ({
                recipe_item_id: row.itemId,
                component_item_id: line.component_item_id,
                quantity: line.quantity,
                unit_id: line.unit_id ?? null,
                use_size_calc: line.use_size_calc ?? false,
            }))),
    });
}

/**
 * BR5: the targets that a recipe write refuses, in the order given: unknown, not FG, in Trash, or `NEW_LAUNCHING`.
 * A caller that owns the item (Prodev, for a member of an `OPEN` Projection, BR7) passes `allowNewLaunching`.
 */
export function recipeTargetRefusals(
    itemIds: string[],
    locked: Map<string, LockedItem>,
    options: { allowNewLaunching?: boolean } = {},
): string[] {
    return itemIds.filter((id) => {
        const item = locked.get(id);
        if (!item || item.type !== "FG" || item.deleted_at !== null) return true;
        return item.status === "NEW_LAUNCHING" && !options.allowNewLaunching;
    });
}

// Most steps one chain walks. The stored graph is acyclic, so the bound only guards corrupt data.
const CHAIN_DEPTH_LIMIT = 100;

/**
 * BR34: the chain from the FG item through the new components back to the FG item, or null.
 * One recursive query, run under the graph lock. The stored lines of the FG item are replaced by
 * the save, so the walk never follows them (flow.md → Loop check).
 */
export async function findRecipeLoop(
    tx: Prisma.TransactionClient,
    fgId: string,
    componentIds: string[],
): Promise<string[] | null> {
    const [row] = await tx.$queryRaw<Array<{ chain: string[] }>>`
        WITH RECURSIVE reach(item_id, chain) AS (
            SELECT component, ARRAY[${fgId}, component]::text[]
            FROM unnest(${componentIds}::text[]) AS component
            UNION ALL
            SELECT l.component_item_id, reach.chain || l.component_item_id
            FROM production_recipe_lines l
            JOIN reach ON l.recipe_item_id = reach.item_id
            WHERE l.recipe_item_id <> ${fgId} AND cardinality(reach.chain) < ${CHAIN_DEPTH_LIMIT}
        )
        SELECT chain FROM reach WHERE item_id = ${fgId} LIMIT 1`;
    return row?.chain ?? null;
}

/** A stored recipe line with the SKUs of both items, for the loop walk and its message (BR34). */
export type LoopEdge = { from_id: string; from_sku: string; to_id: string; to_sku: string };

/**
 * BR34, flow.md → Import step 3: every stored line reachable from the seed ids, in one recursive query
 * per chunk. The seeds are the FG items and the components of the chunk, so the walk starts from each FG's own lines.
 */
export async function readReachableLoopEdges(tx: Prisma.TransactionClient, seedIds: string[]): Promise<LoopEdge[]> {
    if (seedIds.length === 0) return [];
    return tx.$queryRaw<LoopEdge[]>`
        WITH RECURSIVE reach(recipe_item_id, component_item_id) AS (
            SELECT l.recipe_item_id, l.component_item_id
            FROM production_recipe_lines l
            WHERE l.recipe_item_id = ANY(${seedIds}::text[])
            UNION
            SELECT l.recipe_item_id, l.component_item_id
            FROM production_recipe_lines l
            JOIN reach r ON l.recipe_item_id = r.component_item_id
        )
        SELECT r.recipe_item_id AS from_id, fi.sku AS from_sku, r.component_item_id AS to_id, ci.sku AS to_sku
        FROM reach r
        JOIN items fi ON fi.id = r.recipe_item_id
        JOIN items ci ON ci.id = r.component_item_id`;
}

const appendEdge = (graph: Map<string, string[]>, from: string, to: string): void => {
    const next = graph.get(from);
    if (next) next.push(to);
    else graph.set(from, [to]);
};

// The chain from `start` back to `start` over `graph`, or null. Depth-first; a node is expanded once per start.
const chainBackTo = (graph: Map<string, string[]>, start: string): string[] | null => {
    const seen = new Set<string>();
    const walk = (node: string, path: string[]): string[] | null => {
        for (const next of graph.get(node) ?? []) {
            if (next === start) return [...path, next];
            if (seen.has(next)) continue;
            seen.add(next);
            const found = walk(next, [...path, next]);
            if (found) return found;
        }
        return null;
    };
    return walk(start, [start]);
};

/**
 * BR34, BR20 (N5): the loop check over every member of one write. One `readReachableLoopEdges` query reads the stored lines;
 * the stored lines of each member are dropped, because the write replaces them; the new lines join; the walk runs in memory.
 * Returns the first chain that returns to its member (ids, ends with the start), or null. Run under the graph lock.
 */
export async function findBatchRecipeLoop(tx: Prisma.TransactionClient, writes: RecipeWriteRow[]): Promise<string[] | null> {
    const members = new Set(writes.map((write) => write.itemId));
    const componentIds = writes.flatMap((write) => write.items.map((line) => line.component_item_id));
    const stored = await readReachableLoopEdges(tx, [...new Set([...members, ...componentIds])]);
    const graph = new Map<string, string[]>();
    for (const edge of stored) {
        if (!members.has(edge.from_id)) appendEdge(graph, edge.from_id, edge.to_id);
    }
    for (const write of writes) {
        for (const line of write.items) appendEdge(graph, write.itemId, line.component_item_id);
    }
    for (const write of writes) {
        const chain = chainBackTo(graph, write.itemId);
        if (chain) return chain;
    }
    return null;
}

/** The 400 of a loop, with the SKUs of the chain (api.md: `details.chain[]`). */
export async function recipeLoopError(tx: Prisma.TransactionClient, chainIds: string[]): Promise<ValidationError> {
    const items = await tx.item.findMany({ where: { id: { in: chainIds } }, select: { id: true, sku: true } });
    const skuById = new Map(items.map((item) => [item.id, item.sku]));
    const chain = chainIds.map((id) => skuById.get(id) ?? id);
    return new ValidationError(`Resep berputar: ${chain.join(" → ")}`, { chain }, 400, "RECIPE_LOOP");
}
