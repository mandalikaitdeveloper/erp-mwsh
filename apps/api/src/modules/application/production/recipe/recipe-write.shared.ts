import type { Prisma, ProductionRecipe } from "@prisma/client";
import type { ResponseProductionRecipeDTO } from "@erp/shared/production/recipe/recipe.schema";
import { formatRatio, quantityInItemUnit, type UnitOption } from "@erp/shared/lib/unit-ratio";
import { ConflictError, NotFoundError } from "../../../../lib/errors.js";
import {
    conversionIdsOf,
    optionsOfComponent,
    readConversionTrees,
    unitOptionsByComponent,
    type ConversionTrees,
    type LockedItem,
} from "../../../../lib/recipe-write.js";

// The lock, check, and write steps of a save live in src/lib/recipe-write.ts (N2). This file keeps the steps that
// only the production recipe feature needs: the target and version checks, the version bump, and the saved detail.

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
            id: line.id,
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
