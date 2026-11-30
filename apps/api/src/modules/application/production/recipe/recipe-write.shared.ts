import type { Prisma, ProductionRecipe } from "@prisma/client";
import type { RequestSaveProductionRecipeDTO, ResponseProductionRecipeDTO } from "@erp/shared/production/recipe/recipe.schema";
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
};

// api.md: the reasons of `details.lines[]` on a 400 INVALID_RECIPE_COMPONENT.
export type RecipeLineReason = "UNKNOWN" | "SELF" | "TRASHED" | "OTHERS" | "NOT_BOUGHT";
export type LineRefusal = { index: number; reason: RecipeLineReason };

export type RecipeLineInput = RequestSaveProductionRecipeDTO["items"][number];

/** Locks the rows of `ids` in id order (D14). The caller reads `deleted_at` and the other flags only after this call (L354). */
export async function lockItemsInOrder(tx: Prisma.TransactionClient, ids: string[]): Promise<Map<string, LockedItem>> {
    const rows = await tx.$queryRaw<LockedItem[]>`
        SELECT i.id, i.sku, i.name, i.type, i.status, i.deleted_at, i.version, i.is_others, i.plan_purchase, u.name AS unit
        FROM items i
        JOIN units u ON u.id = i.unit_id
        WHERE i.id = ANY(${ids}::text[])
        ORDER BY i.id
        FOR UPDATE OF i`;
    return new Map(rows.map((row) => [row.id, row]));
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
            use_size_calc: line.use_size_calc ?? false,
        })),
    });
    return header;
}

/** The detail after a save, read from the rows the save wrote (api.md: Save response). */
export async function readSavedRecipe(
    tx: Prisma.TransactionClient,
    fg: LockedItem,
    header: Pick<ProductionRecipe, "description" | "updated_by" | "updated_at">,
    version: number,
): Promise<ResponseProductionRecipeDTO> {
    const lines = await tx.productionRecipeLine.findMany({
        where: { recipe_item_id: fg.id },
        orderBy: { id: "asc" },
        include: { component: { include: { unit: true } } },
    });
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
            use_size_calc: line.use_size_calc,
            valid: true,
            invalid_reason: null,
        })),
        updated_by: header.updated_by,
        updated_at: header.updated_at,
        version,
    };
}
