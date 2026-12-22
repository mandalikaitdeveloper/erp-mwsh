import type { Prisma } from "@prisma/client";
import type { HistoryConditionDocumentCheck, HistoryFractional, HistoryLineCollision, HistoryTransferCondition, HistoryUnknownLocation } from "./blockers.js";
import { rmLabelSql } from "./item-label.js";
import { pairedFgSql } from "./pair-sql.js";

type Db = Pick<Prisma.TransactionClient, "$queryRaw">;

/** An attachment with `deleted_at` set: the script does not copy it and the dry run lists it (data.md §9, ASSUMPTION A7). */
export type DeletedAttachment = { id: string; document_number: string; file_key: string };

/**
 * Two lines of one LEGACY opname or transfer that land on one FG item: the line of an FG and the line of its paired RM (BR2).
 * A transfer line also needs the same condition (unique key `transfer, item, condition`). The script never sums them (BR32). Set-based (D09).
 */
export async function loadHistoryLineCollisions(db: Db): Promise<HistoryLineCollision[]> {
    return db.$queryRaw<HistoryLineCollision[]>`
        SELECT 'OPNAME' AS kind, o.document_number, fg.code AS sku
        FROM (
            SELECT l.stock_opname_id, COALESCE(CASE WHEN l.entity_type = 'FG' THEN l.entity_id END, ${pairedFgSql()}) AS fg_id
            FROM stock_opname_items l LEFT JOIN raw_materials rm ON l.entity_type = 'RM' AND rm.id = l.entity_id
            WHERE l.stock_domain = 'LEGACY'
        ) t
        JOIN stock_opnames o ON o.id = t.stock_opname_id
        JOIN finish_goods fg ON fg.id = t.fg_id
        GROUP BY o.document_number, fg.code HAVING count(*) > 1
        UNION ALL
        SELECT 'TRANSFER', tr.document_number, fg.code
        FROM (
            SELECT l.transfer_id, l.stock_condition, COALESCE(l.fg_id, ${pairedFgSql()}) AS fg_id
            FROM stock_transfer_items l LEFT JOIN raw_materials rm ON rm.id = l.rm_id
            WHERE l.stock_domain = 'LEGACY'
        ) t
        JOIN stock_transfers tr ON tr.id = t.transfer_id
        JOIN finish_goods fg ON fg.id = t.fg_id
        GROUP BY tr.document_number, fg.code, t.stock_condition HAVING count(*) > 1
        ORDER BY 1, 2, 3`;
}

/**
 * Paired RM quantities with decimals in a LEGACY opname line (system, counted, initial count), a LEGACY transfer line, or a condition
 * document. They become FG quantities, and FG quantities are whole numbers (`stock_opname_items_*_qty_check`,
 * `item_stock_cd_whole_qty_check`). A transfer line has no such CHECK, so this blocker is its only guard (BR32). Set-based (D09).
 */
export async function loadHistoryFractional(db: Db): Promise<HistoryFractional[]> {
    return db.$queryRaw<HistoryFractional[]>`
        SELECT 'OPNAME' AS kind, o.document_number, fg.code AS sku,
               COALESCE(
                   CASE WHEN l.system_qty <> trunc(l.system_qty) THEN l.system_qty END,
                   CASE WHEN l.counted_qty <> trunc(l.counted_qty) THEN l.counted_qty END,
                   CASE WHEN l.initial_counted_qty <> trunc(l.initial_counted_qty) THEN l.initial_counted_qty END)::text AS qty
        FROM stock_opname_items l
        JOIN stock_opnames o ON o.id = l.stock_opname_id
        JOIN raw_materials rm ON l.entity_type = 'RM' AND rm.id = l.entity_id
        JOIN finish_goods fg ON fg.id = ${pairedFgSql()}
        WHERE l.stock_domain = 'LEGACY'
          AND (l.system_qty <> trunc(l.system_qty) OR l.counted_qty <> trunc(l.counted_qty) OR l.initial_counted_qty <> trunc(l.initial_counted_qty))
        UNION ALL
        SELECT 'TRANSFER', tr.document_number, fg.code,
               COALESCE(
                   CASE WHEN l.requested_qty <> trunc(l.requested_qty) THEN l.requested_qty END,
                   CASE WHEN l.prepared_qty <> trunc(l.prepared_qty) THEN l.prepared_qty END,
                   CASE WHEN l.sent_qty <> trunc(l.sent_qty) THEN l.sent_qty END,
                   CASE WHEN l.received_qty <> trunc(l.received_qty) THEN l.received_qty END,
                   CASE WHEN l.returned_qty <> trunc(l.returned_qty) THEN l.returned_qty END,
                   CASE WHEN l.lost_qty <> trunc(l.lost_qty) THEN l.lost_qty END,
                   CASE WHEN l.pending_qty <> trunc(l.pending_qty) THEN l.pending_qty END)::text
        FROM stock_transfer_items l
        JOIN stock_transfers tr ON tr.id = l.transfer_id
        JOIN raw_materials rm ON rm.id = l.rm_id
        JOIN finish_goods fg ON fg.id = ${pairedFgSql()}
        WHERE l.stock_domain = 'LEGACY'
          AND (l.requested_qty <> trunc(l.requested_qty) OR l.prepared_qty <> trunc(l.prepared_qty)
               OR l.sent_qty <> trunc(l.sent_qty) OR l.received_qty <> trunc(l.received_qty)
               OR l.returned_qty <> trunc(l.returned_qty) OR l.lost_qty <> trunc(l.lost_qty) OR l.pending_qty <> trunc(l.pending_qty))
        UNION ALL
        SELECT 'CONDITION', d.document_number, fg.code, d.qty::text
        FROM stock_condition_documents d
        JOIN raw_materials rm ON d.entity_type = 'RM' AND rm.id = d.entity_id
        JOIN finish_goods fg ON fg.id = ${pairedFgSql()}
        WHERE d.qty <> trunc(d.qty)
        ORDER BY 1, 2, 3`;
}

/** Legacy movements, snapshot rows, and condition documents at a location id that is neither a Warehouse nor an outlet, counted per location (data.md §2). */
export async function loadHistoryUnknownLocations(db: Db): Promise<HistoryUnknownLocation[]> {
    return db.$queryRaw<HistoryUnknownLocation[]>`
        SELECT source, location_id, count(*)::int AS rows FROM (
            SELECT 'MOVEMENT' AS source, location_id FROM stock_movements
            UNION ALL SELECT 'SNAPSHOT', location_id FROM fg_stocks
            UNION ALL SELECT 'SNAPSHOT', location_id FROM rm_stocks
            UNION ALL SELECT 'CONDITION_DOCUMENT', location_id FROM stock_condition_documents
        ) history
        WHERE NOT EXISTS (SELECT 1 FROM warehouses w WHERE w.id = history.location_id)
          AND NOT EXISTS (SELECT 1 FROM outlets o WHERE o.id = history.location_id)
        GROUP BY source, location_id
        ORDER BY source, location_id`;
}

/**
 * LEGACY transfer lines of an unpaired RM item in a condition other than GOOD. An RM item line allows GOOD only
 * (CHECK `stock_transfer_items_item_condition_check`); a paired RM line becomes an FG line, which allows REJECT. Set-based (D09).
 */
export async function loadHistoryTransferConditions(db: Db): Promise<HistoryTransferCondition[]> {
    return db.$queryRaw<HistoryTransferCondition[]>`
        SELECT tr.document_number, ${rmLabelSql({ paired: false })} AS sku, l.stock_condition::text AS stock_condition
        FROM stock_transfer_items l
        JOIN stock_transfers tr ON tr.id = l.transfer_id
        JOIN raw_materials rm ON rm.id = l.rm_id
        WHERE l.stock_domain = 'LEGACY' AND ${pairedFgSql()} IS NULL AND l.stock_condition <> 'GOOD'
        ORDER BY tr.document_number, 2, 3`;
}

/**
 * Legacy condition documents that a CHECK of `item_stock_condition_documents` refuses after the copy (Q68): an RM that maps to no FG item
 * (`item_stock_cd_item_type_check`), or an outlet document outside the directions of `item_stock_cd_outlet_direction_check`. Set-based (D09).
 */
export async function loadHistoryConditionDocumentChecks(db: Db): Promise<HistoryConditionDocumentCheck[]> {
    return db.$queryRaw<HistoryConditionDocumentCheck[]>`
        SELECT t.reason, t.document_number, t.sku FROM (
            SELECT 'RM_UNPAIRED' AS reason, d.document_number, ${rmLabelSql({ paired: false })} AS sku
            FROM stock_condition_documents d
            JOIN raw_materials rm ON d.entity_type = 'RM' AND rm.id = d.entity_id
            WHERE ${pairedFgSql()} IS NULL
            UNION ALL
            SELECT 'OUTLET_DIRECTION', d.document_number, COALESCE(fg.code, pfg.code, ${rmLabelSql({ paired: false })})
            FROM stock_condition_documents d
            JOIN outlets o ON o.id = d.location_id
            LEFT JOIN warehouses w ON w.id = d.location_id
            LEFT JOIN finish_goods fg ON d.entity_type = 'FG' AND fg.id = d.entity_id
            LEFT JOIN raw_materials rm ON d.entity_type = 'RM' AND rm.id = d.entity_id
            LEFT JOIN finish_goods pfg ON pfg.id = ${pairedFgSql()}
            WHERE w.id IS NULL
              AND NOT ((d.operation = 'RECLASSIFY' AND d.from_condition = 'GOOD' AND d.to_condition = 'RETURN')
                    OR (d.operation = 'REVERSAL' AND d.from_condition = 'RETURN' AND d.to_condition = 'GOOD'))
        ) t
        ORDER BY t.reason, t.document_number`;
}

/** Deleted attachments of the legacy condition documents (the script skips them; the dry run and the report list them). */
export async function loadDeletedAttachments(db: Db): Promise<DeletedAttachment[]> {
    return db.$queryRaw<DeletedAttachment[]>`
        SELECT a.id::text AS id, d.document_number, a.file_key
        FROM stock_document_attachments a JOIN stock_condition_documents d ON d.id = a.document_id
        WHERE a.deleted_at IS NOT NULL
        ORDER BY d.document_number, a.id`;
}

/** One line per skipped attachment for the printed report; empty when none. */
export function formatDeletedAttachments(rows: readonly DeletedAttachment[]): string[] {
    if (rows.length === 0) return [];
    return [
        `Lampiran yang sudah dihapus tidak disalin: ${rows.length} (id, dokumen kondisi, file_key)`,
        ...rows.map((row) => `  - ${row.id} ${row.document_number} ${row.file_key}`),
    ];
}
