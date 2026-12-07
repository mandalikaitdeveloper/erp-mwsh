import type { Prisma, ProductionRecipe } from "@prisma/client";
import type { RequestSaveProductionRecipeDTO, ResponseProductionRecipeDTO } from "@erp/shared/production/recipe/recipe.schema";
import {
    formatRatio,
    quantityInItemUnit,
    unitOptionsFor,
    type ConversionTreeInput,
    type UnitOption,
} from "@erp/shared/lib/unit-ratio";
import { ConflictError, NotFoundError, ValidationError } from "../../../../lib/errors.js";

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

type LineUnitRow = { quantity: Prisma.Decimal; unit_id: number | null; component: { unit: { name: string } } };

/** BR37, BR39: the line unit and its value in the item unit, computed exactly and rounded once for display. */
export function lineUnitFields(row: LineUnitRow, options: UnitOption[]): { unit_id: number | null; unit: string; quantity_in_item_unit: string } {
    const option = row.unit_id === null ? options[0] : options.find((entry) => entry.unit_id === row.unit_id);
    if (!option) throw new Error(`Recipe line unit ${row.unit_id} is not a unit of its component`);
    return {
        unit_id: row.unit_id,
        unit: row.unit_id === null ? row.component.unit.name : option.name,
        quantity_in_item_unit: formatRatio(quantityInItemUnit(row.quantity.toFixed(6), option.ratio)),
    };
}

const staleRecipe = () =>
    new ConflictError("Resep sudah berubah. Muat ulang lalu coba lagi.", "STALE_VERSION");

/** BR5: a recipe belongs to a live FG item with ACTIVE or DISCONTINUE. Anything else answers 404. */
export function requireFgRecipeTarget(fg: LockedItem | undefined): LockedItem {
    if (!fg || fg.type !== "FG" || fg.deleted_at !== null || fg.status === "NEW_LAUNCHING") {
        throw new NotFoundError("Item tidak ditemukan", "ITEM_NOT_FOUND");
    }
    return fg;
}

/** BR33: the version the sheet loaded must equal the stored item version. */
export function requireVersion(stored: number, sent: number): void {
    if (stored !== sent) throw staleRecipe();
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

/** BR33, D12: bump the item version. With `expected`, the write is a guarded update and a miss answers 409. */
export async function bumpItemVersion(
    tx: Prisma.TransactionClient,
    itemId: string,
    expected: number | null,
    actorEmail: string,
): Promise<void> {
    const where = expected === null ? { id: itemId } : { id: itemId, version: expected };
    const { count } = await tx.item.updateMany({
        where,
        data: { version: { increment: 1 }, updated_by: actorEmail },
    });
    if (count !== 1) throw staleRecipe();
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

/**
 * The detail after a save, read from the rows the save wrote (api.md: Save response). The save passes the levels it
 * already read under its locks; a read passes none and reads them in its own snapshot.
 */
export async function readSavedRecipe(
    tx: Prisma.TransactionClient,
    fg: LockedItem,
    header: Pick<ProductionRecipe, "description" | "updated_by" | "updated_at">,
    version: number,
    levels?: ConversionTrees,
): Promise<ResponseProductionRecipeDTO> {
    const lines = await tx.productionRecipeLine.findMany({
        where: { recipe_item_id: fg.id },
        orderBy: { id: "asc" },
        include: { component: { include: { unit: true } } },
    });
    const trees = levels ?? await readConversionTrees(tx, conversionIdsOf(lines.map((line) => line.component)));
    const optionsByItem = unitOptionsByComponent(lines.map((line) => line.component), trees);
    return {
        item_id: fg.id,
        sku: fg.sku,
        name: fg.name,
        unit: fg.unit,
        status: fg.status,
        description: header.description,
        line_count: lines.length,
        lines: lines.map((line) => ({
            component_item_id: line.component_item_id,
            component_sku: line.component.sku,
            component_name: line.component.name,
            component_unit: line.component.unit.name,
            component_type: line.component.type,
            quantity: Number(line.quantity),
            ...lineUnitFields(line, optionsOfComponent(optionsByItem, line.component_item_id)),
            unit_options: optionsOfComponent(optionsByItem, line.component_item_id),
            use_size_calc: line.use_size_calc,
            valid: true,
            invalid_reason: null,
        })),
        updated_by: header.updated_by,
        updated_at: header.updated_at,
        version,
    };
}
