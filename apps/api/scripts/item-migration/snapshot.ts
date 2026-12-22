import type { Prisma } from "@prisma/client";
import { carriedFgStock, carriedRmStock, loadSkippedTrashStock, rmItemIsLive, type SkippedStock } from "./carried-stock.js";
import { rmLabelSql } from "./item-label.js";
import type { IssuanceCollision, LegacySnapshot, SupplierRow, UnknownLocation } from "./blockers.js";
import {
    loadDeletedAttachments, loadHistoryConditionDocumentChecks, loadHistoryFractional, loadHistoryLineCollisions, loadHistoryTransferConditions, loadHistoryUnknownLocations, type DeletedAttachment,
} from "./snapshot-history.js";
import { loadIncompleteItems, loadKeyCollisions, loadLongCategoryNames } from "./snapshot-items.js";
import { loadFractionalIssuances, loadFractionalStock, loadInvalidRecipeQuantities, loadRefusedStock } from "./snapshot-quantities.js";
import { emptyOverlay, type PairOverlay } from "./pair-overlay.js";
import { pairedFgSql } from "./pair-sql.js";

type Db = Pick<Prisma.TransactionClient, "$queryRaw" | "finishGood" | "rawMaterial" | "supplierMaterial">;

/** Row counts of the legacy source (the report prints them next to the planned item counts). `stock_rows` leaves out the keys of items in Trash (Q40). */
export type SourceCounts = {
    fg: number;
    rm: number;
    rm_paired: number;
    categories: number;
    supplier_rows: number;
    recipes: number;
    recipe_lines: number;
    issuance_rows: number;
    stock_rows: number;
};

/**
 * Reads the legacy rows that the identity map and the blockers need, in the read-only transaction of the dry run.
 * Masters and supplier rows are small; the two collision checks and the counts are set-based SQL (D09).
 */
export async function loadSnapshot(
    db: Db, month: string, overlay: PairOverlay = emptyOverlay(),
): Promise<{ snapshot: LegacySnapshot; counts: SourceCounts; stock_skipped_trash: SkippedStock[]; history_deleted_attachments: DeletedAttachment[] }> {
    const fgs = await db.finishGood.findMany({
        select: { id: true, code: true, name: true, status: true, deleted_at: true }, orderBy: { code: "asc" },
    });
    const rms = await db.rawMaterial.findMany({
        select: { id: true, barcode: true, name: true, paired_fg_id: true, deleted_at: true }, orderBy: [{ barcode: "asc" }, { id: "asc" }],
    });
    const materials = await db.supplierMaterial.findMany({
        select: { raw_material_id: true, is_preferred: true, lead_time: true, supplier: { select: { code: true } } },
        orderBy: [{ raw_material_id: "asc" }, { supplier_id: "asc" }],
    });
    const supplier_rows: SupplierRow[] = materials.map((row) => ({
        rm_id: row.raw_material_id, supplier_code: row.supplier.code, is_preferred: row.is_preferred, lead_time: row.lead_time,
    }));

    // An FG row and a paired RM row on one item_issuances key (item, channel, year, month) is Q20.
    const issuance_collisions = await db.$queryRaw<IssuanceCollision[]>`
        SELECT fg.code AS sku, ic.code AS channel_code, f.year::int AS year, f.month::int AS month
        FROM fg_issuances f
        JOIN finish_goods fg ON fg.id = f.fg_id
        JOIN raw_materials rm ON ${pairedFgSql()} = f.fg_id
        JOIN rm_issuances r ON r.rm_id = rm.id AND r.channel_id = f.channel_id AND r.year = f.year AND r.month = f.month
        JOIN issuance_channels ic ON ic.id = f.channel_id
        ORDER BY fg.code, ic.code, f.year, f.month`;

    // A stock location is a Warehouse id or an outlet id (data.md §2). Zero rows are not copied, so they cannot block.
    const unknown_locations = await db.$queryRaw<UnknownLocation[]>`
        SELECT sku, location_id, stock_condition FROM (
            SELECT fg.code AS sku, s.location_id, s.stock_condition::text AS stock_condition
            FROM ${carriedFgStock(month)} s JOIN finish_goods fg ON fg.id = s.fg_id
            WHERE s.qty <> 0 AND fg.deleted_at IS NULL
              AND NOT EXISTS (SELECT 1 FROM warehouses w WHERE w.id = s.location_id)
              AND NOT EXISTS (SELECT 1 FROM outlets o WHERE o.id = s.location_id)
            UNION ALL
            SELECT ${rmLabelSql({ paired: true })}, s.location_id, s.stock_condition::text
            FROM ${carriedRmStock(month)} s
            JOIN raw_materials rm ON rm.id = s.rm_id
            LEFT JOIN finish_goods pfg ON pfg.id = ${pairedFgSql()}
            WHERE s.qty <> 0 AND ${rmItemIsLive}
              AND NOT EXISTS (SELECT 1 FROM warehouses w WHERE w.id = s.location_id)
              AND NOT EXISTS (SELECT 1 FROM outlets o WHERE o.id = s.location_id)
        ) unknown ORDER BY 1, 2, 3`;

    const [counts] = await db.$queryRaw<SourceCounts[]>`
        SELECT
            (SELECT count(*) FROM finish_goods)::int AS fg,
            (SELECT count(*) FROM raw_materials)::int AS rm,
            (SELECT count(*) FROM raw_materials rm WHERE ${pairedFgSql()} IS NOT NULL)::int AS rm_paired,
            (SELECT count(DISTINCT lower(btrim(name))) FROM (
                SELECT name FROM finish_good_categories UNION ALL SELECT name FROM raw_mat_categories) category)::int AS categories,
            (SELECT count(*) FROM supplier_materials)::int AS supplier_rows,
            (SELECT count(*) FROM fg_recipes)::int AS recipes,
            (SELECT count(*) FROM fg_recipe_items)::int AS recipe_lines,
            ((SELECT count(*) FROM fg_issuances) + (SELECT count(*) FROM rm_issuances))::int AS issuance_rows,
            ((SELECT count(*) FROM ${carriedFgStock(month)} fg_carried JOIN finish_goods fg ON fg.id = fg_carried.fg_id
                    WHERE fg_carried.qty <> 0 AND fg.deleted_at IS NULL)
                + (SELECT count(*) FROM ${carriedRmStock(month)} rm_carried JOIN raw_materials rm ON rm.id = rm_carried.rm_id
                    LEFT JOIN finish_goods pfg ON pfg.id = ${pairedFgSql()} WHERE rm_carried.qty <> 0 AND ${rmItemIsLive}))::int AS stock_rows`;

    return {
        snapshot: {
            fgs: fgs.map((fg) => ({ id: fg.id, code: fg.code, name: fg.name, status: fg.status, deleted_at: fg.deleted_at })),
            rms: rms.map((rm) => ({ id: rm.id, barcode: rm.barcode, name: rm.name, paired_fg_id: rm.paired_fg_id ?? overlay.pairs.get(rm.id) ?? null, deleted_at: rm.deleted_at })),
            supplier_rows,
            issuance_collisions,
            unknown_locations,
            key_collisions: await loadKeyCollisions(db),
            incomplete_items: await loadIncompleteItems(db),
            category_names_too_long: await loadLongCategoryNames(db),
            issuance_fractional: await loadFractionalIssuances(db),
            recipe_quantity_invalid: await loadInvalidRecipeQuantities(db),
            stock_fractional: await loadFractionalStock(db, month),
            stock_refused: await loadRefusedStock(db, month),
            history_line_collisions: await loadHistoryLineCollisions(db),
            history_qty_fractional: await loadHistoryFractional(db),
            history_location_unknown: await loadHistoryUnknownLocations(db),
            history_transfer_condition: await loadHistoryTransferConditions(db),
            history_condition_document_check: await loadHistoryConditionDocumentChecks(db),
        },
        counts: counts!,
        stock_skipped_trash: await loadSkippedTrashStock(db, month),
        history_deleted_attachments: await loadDeletedAttachments(db),
    };
}
