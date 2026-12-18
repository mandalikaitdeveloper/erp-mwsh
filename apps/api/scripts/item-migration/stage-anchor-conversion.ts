import { planAnchorConversions } from "./anchor-conversion.js";
import type { ControlTotal } from "./control-totals.js";
import { asTotal, MigrationRefusal, SCRIPT_ACTOR, type Stage } from "./stage.js";

/**
 * Stage 2b (Q27, X5): the unit conversion of each KA item and the line unit of each KT recipe line that uses it.
 * It runs after stage 2 wrote the recipe lines. Without it the KA need is read as KG directly and is too high by the
 * factor `1 / stock_per_anchor_unit` (the recipe line quantity counts sheets).
 */
export const anchorConversionStage: Stage = {
    name: "anchor-conversion",

    async run({ tx, identity, itemIdByRef }) {
        const plan = await planAnchorConversions(tx, identity);
        if (plan.problems.length > 0) {
            throw new MigrationRefusal([`DITOLAK: ${plan.problems.length} konversi KA tidak bisa dibuat, tidak ada yang ditulis.`, ...plan.problems]);
        }
        if (plan.conversions.length === 0) return;

        // Units: the sheet and the piece sizes. An existing unit with the same slug is reused (one statement, no loop).
        const wanted = new Map<string, string>();
        for (const conversion of plan.conversions) {
            wanted.set(conversion.sheet.slug, conversion.sheet.name);
            for (const piece of conversion.pieces) wanted.set(piece.slug, piece.name);
        }
        await tx.unit.createMany({ data: [...wanted].map(([slug, name]) => ({ slug, name })), skipDuplicates: true });
        const unitIdBySlug = new Map((await tx.unit.findMany({ where: { slug: { in: [...wanted.keys()] } }, select: { id: true, slug: true } })).map((unit) => [unit.slug, unit.id] as const));

        // BR3: the base unit is never a child of its own conversion.
        const clash = plan.conversions.filter((conversion) => unitIdBySlug.get(conversion.sheet.slug) === conversion.base_unit_id
            || conversion.pieces.some((piece) => unitIdBySlug.get(piece.slug) === conversion.base_unit_id));
        if (clash.length > 0) {
            throw new MigrationRefusal([
                `DITOLAK: ${clash.length} konversi KA memakai unit KA sebagai unit turunan, tidak ada yang ditulis.`,
                ...clash.map((conversion) => `  - Konversi KA "${conversion.name}": satuan ${conversion.sheet.name} sama dengan unit KA`),
            ]);
        }

        const created = await tx.unitConversion.createManyAndReturn({
            data: plan.conversions.map((conversion) => ({ name: conversion.name, base_unit_id: conversion.base_unit_id, updated_by: SCRIPT_ACTOR })),
            select: { id: true, name: true },
        });
        const conversionIdByName = new Map(created.map((row) => [row.name, row.id] as const));

        const levels = plan.conversions.flatMap((conversion) => {
            const conversionId = conversionIdByName.get(conversion.name)!;
            const sheetUnitId = unitIdBySlug.get(conversion.sheet.slug)!;
            return [
                { conversion_id: conversionId, parent_unit_id: conversion.base_unit_id, parent_quantity: conversion.sheet_parent_quantity, child_unit_id: sheetUnitId, child_quantity: conversion.sheet_child_quantity },
                ...conversion.pieces.map((piece) => ({
                    conversion_id: conversionId, parent_unit_id: sheetUnitId, parent_quantity: "1", child_unit_id: unitIdBySlug.get(piece.slug)!, child_quantity: piece.yield,
                })),
            ];
        });
        await tx.unitConversionLevel.createMany({ data: levels });

        // One UPDATE per table (no loop): the KA item selects its conversion; each recipe line of the KA takes the sheet as its unit.
        const kaItemIds = plan.conversions.map((conversion) => itemIdByRef.get(conversion.ka_ref)!);
        const conversionIds = plan.conversions.map((conversion) => conversionIdByName.get(conversion.name)!);
        const sheetUnitIds = plan.conversions.map((conversion) => unitIdBySlug.get(conversion.sheet.slug)!);
        await tx.$executeRaw`
            UPDATE items SET unit_conversion_id = pair.conversion_id
            FROM unnest(${kaItemIds}::text[], ${conversionIds}::int[]) AS pair(item_id, conversion_id)
            WHERE items.id = pair.item_id`;
        await tx.$executeRaw`
            UPDATE production_recipe_lines SET unit_id = pair.unit_id
            FROM unnest(${kaItemIds}::text[], ${sheetUnitIds}::int[]) AS pair(item_id, unit_id)
            WHERE production_recipe_lines.component_item_id = pair.item_id`;
    },

    async totals({ tx }) {
        // The source side reads the frozen anchor tables and the legacy recipe lines with its own SQL.
        // A line whose RM is the pair of its own FG is the self line of BR8 and is not migrated.
        const [source] = await tx.$queryRaw<Array<{ conversions: number; line_units: number }>>`
            SELECT
                (SELECT count(*) FROM rm_anchor_groups g WHERE EXISTS (
                    SELECT 1 FROM rm_anchor_group_items i WHERE i.group_id = g.id AND i.role = 'ANCHOR'))::int AS conversions,
                (SELECT count(*) FROM fg_recipe_items line
                    JOIN raw_materials rm ON rm.id = line.rm_id
                    WHERE rm.paired_fg_id IS DISTINCT FROM line.fg_id
                      AND line.rm_id IN (SELECT rm_id FROM rm_anchor_group_items WHERE role = 'ANCHOR'))::int AS line_units`;
        // The item table is empty before the run (precondition), so every conversion that an item selects belongs to this stage.
        const [target] = await tx.$queryRaw<Array<{ conversions: number; line_units: number }>>`
            SELECT
                (SELECT count(*) FROM unit_conversions WHERE id IN (SELECT unit_conversion_id FROM items WHERE unit_conversion_id IS NOT NULL))::int AS conversions,
                (SELECT count(*) FROM production_recipe_lines WHERE unit_id IS NOT NULL)::int AS line_units`;
        return [
            { name: "anchor_conversions", source: asTotal(source!.conversions), target: asTotal(target!.conversions) },
            { name: "anchor_line_units", source: asTotal(source!.line_units), target: asTotal(target!.line_units) },
        ] satisfies ControlTotal[];
    },
};
