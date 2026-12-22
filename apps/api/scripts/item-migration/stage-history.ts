import { Prisma } from "@prisma/client";
import { hashLines, type ControlTotal } from "./control-totals.js";
import { asTotal, type HistoryBefore, type ItemMapEntry, type Stage, type StageContext } from "./stage.js";

type Tx = StageContext["tx"];
type Sum = { name: string; qty: string };

const compareText = (left: string, right: string) => (left < right ? -1 : left > right ? 1 : 0);

/**
 * The map of every old FG and RM id to its item as a derived table with the columns `source`, `old_id`, `item_id` (data.md §1).
 * A paired RM maps to the item of its FG (BR2). The map has one entry per legacy row, so a join on it never duplicates a row.
 */
const mapped = (itemMap: readonly ItemMapEntry[]): Prisma.Sql => Prisma.sql`(
    SELECT m.source, m.old_id, m.item_id
    FROM unnest(${itemMap.map((entry) => entry.source)}::text[], ${itemMap.map((entry) => entry.old_id)}::text[], ${itemMap.map((entry) => entry.item_id)}::text[])
        AS m(source, old_id, item_id))`;

/** The location of a legacy row by its kind (data.md §2): a Warehouse id, else an outlet id. Needs the joins `w` (warehouses) and `o` (outlets) on the location id. */
const outletOf = Prisma.sql`CASE WHEN w.id IS NULL THEN o.id END`;

/** `item | location | condition | quantity` of every live item balance (6a and 6g, AB8): one value that names every key, so a moved balance changes it. */
const balanceLines = Prisma.sql`
    SELECT item_id || '|' || COALESCE(warehouse_id, outlet_id) || '|' || stock_condition::text || '|' || qty::numeric(30, 2)::text AS line FROM item_stock_balances`;

const opnameLegacyLines = (itemMap: readonly ItemMapEntry[]): Prisma.Sql => Prisma.sql`
    SELECT t.id::text || '|' || m.item_id || '|' || t.system_qty::text || '|' || COALESCE(t.counted_qty::text, '') || '|' || COALESCE(t.initial_counted_qty::text, '') AS line
    FROM stock_opname_items t JOIN ${mapped(itemMap)} m ON m.source = t.entity_type::text AND m.old_id = t.entity_id
    WHERE t.stock_domain = 'LEGACY'`;

const opnameItemLines = (opnameIds: readonly string[]): Prisma.Sql => Prisma.sql`
    SELECT t.id::text || '|' || t.item_id || '|' || t.system_qty::text || '|' || COALESCE(t.counted_qty::text, '') || '|' || COALESCE(t.initial_counted_qty::text, '') AS line
    FROM stock_opname_items t WHERE t.stock_domain = 'ITEM' AND t.stock_opname_id::text = ANY(${opnameIds}::text[])`;

const transferQuantities = (alias: string): Prisma.Sql => {
    const t = Prisma.raw(alias);
    return Prisma.sql`${t}.stock_condition::text || '|' || ${t}.requested_qty::text || '|' || ${t}.reserved_qty::text || '|' || ${t}.prepared_qty::text || '|' || ${t}.sent_qty::text
        || '|' || ${t}.received_qty::text || '|' || ${t}.returned_qty::text || '|' || ${t}.lost_qty::text || '|' || ${t}.pending_qty::text`;
};

const transferLegacyLines = (itemMap: readonly ItemMapEntry[]): Prisma.Sql => Prisma.sql`
    SELECT t.id::text || '|' || m.item_id || '|' || ${transferQuantities("t")} AS line
    FROM stock_transfer_items t
    JOIN ${mapped(itemMap)} m ON m.source = CASE WHEN t.fg_id IS NOT NULL THEN 'FG' ELSE 'RM' END AND m.old_id = COALESCE(t.fg_id, t.rm_id)
    WHERE t.stock_domain = 'LEGACY'`;

const transferItemLines = (transferIds: readonly string[]): Prisma.Sql => Prisma.sql`
    SELECT t.id::text || '|' || t.item_id || '|' || ${transferQuantities("t")} AS line
    FROM stock_transfer_items t WHERE t.stock_domain = 'ITEM' AND t.transfer_id::text = ANY(${transferIds}::text[])`;

/** Hash lines of the condition documents and their live attachments, on the legacy side (data.md §9, `history_condition_document_hash`). */
const conditionLegacyLines = (itemMap: readonly ItemMapEntry[]): Prisma.Sql => Prisma.sql`
    SELECT d.id::text || '|' || m.item_id || '|' || d.location_id || '|' || d.from_condition::text || '|' || d.to_condition::text || '|' || d.qty::numeric(30, 2)::text || '|' || d.status::text AS line
    FROM stock_condition_documents d JOIN ${mapped(itemMap)} m ON m.source = d.entity_type::text AND m.old_id = d.entity_id
    UNION ALL
    SELECT 'A|' || a.id::text || '|' || a.document_id::text || '|' || a.file_key FROM stock_document_attachments a WHERE a.deleted_at IS NULL`;

const conditionItemLines = (documentIds: readonly string[]): Prisma.Sql => Prisma.sql`
    SELECT d.id::text || '|' || d.item_id || '|' || COALESCE(d.warehouse_id, d.outlet_id) || '|' || d.from_condition::text || '|' || d.to_condition::text || '|' || d.qty::numeric(30, 2)::text || '|' || d.status::text AS line
    FROM item_stock_condition_documents d WHERE d.id::text = ANY(${documentIds}::text[])
    UNION ALL
    SELECT 'A|' || a.id::text || '|' || a.document_id::text || '|' || a.file_key FROM item_stock_document_attachments a WHERE a.document_id::text = ANY(${documentIds}::text[])`;

const movementLegacyLines = (itemMap: readonly ItemMapEntry[]): Prisma.Sql => Prisma.sql`
    SELECT s.id::text || '|' || m.item_id || '|' || s.location_id || '|' || s.stock_condition::text || '|' || s.type::text || '|' || s.qty::text || '|' || s.qty_before::text
        || '|' || s.qty_after::text || '|' || s.created_at::text AS line
    FROM stock_movements s JOIN ${mapped(itemMap)} m ON m.source = s.entity_type::text AND m.old_id = s.entity_id`;

const movementItemLines = Prisma.sql`
    SELECT id::text || '|' || item_id || '|' || COALESCE(warehouse_id, outlet_id) || '|' || stock_condition::text || '|' || movement_type::text || '|' || qty::text || '|' || qty_before::text
        || '|' || qty_after::text || '|' || created_at::text AS line
    FROM item_stock_history_movements`;

const snapshotLegacyLines = (itemMap: readonly ItemMapEntry[]): Prisma.Sql => Prisma.sql`
    SELECT 'FG|' || s.id::text || '|' || m.item_id || '|' || s.location_id || '|' || s.stock_condition::text || '|' || s.period_month::text || '|' || s.qty::numeric(30, 2)::text AS line
    FROM fg_stocks s JOIN ${mapped(itemMap)} m ON m.source = 'FG' AND m.old_id = s.fg_id
    UNION ALL
    SELECT 'RM|' || s.id::text || '|' || m.item_id || '|' || s.location_id || '|' || s.stock_condition::text || '|' || s.period_month::text || '|' || s.qty::numeric(30, 2)::text
    FROM rm_stocks s JOIN ${mapped(itemMap)} m ON m.source = 'RM' AND m.old_id = s.rm_id`;

const snapshotItemLines = Prisma.sql`
    SELECT source_type::text || '|' || source_id::text || '|' || item_id || '|' || COALESCE(warehouse_id, outlet_id) || '|' || stock_condition::text || '|' || period_month::text || '|' || qty::numeric(30, 2)::text AS line
    FROM item_stock_history_snapshots`;

/** Stage 6a: the hash of every item balance, and what the later stages change in the source (the "before" side of the totals). */
async function readBefore(tx: Tx, itemMap: readonly ItemMapEntry[]): Promise<HistoryBefore> {
    const opnames = await tx.$queryRaw<Array<{ id: string }>>`SELECT id::text AS id FROM stock_opnames WHERE stock_domain = 'LEGACY' ORDER BY id`;
    const transfers = await tx.$queryRaw<Array<{ id: string }>>`SELECT id::text AS id FROM stock_transfers WHERE stock_domain = 'LEGACY' ORDER BY id`;
    const documents = await tx.$queryRaw<Array<{ id: string }>>`SELECT id::text AS id FROM stock_condition_documents ORDER BY id`;
    const [counts] = await tx.$queryRaw<Array<{ opname_lines: number; transfer_lines: number; attachments: number; receipt_links: number }>>`
        SELECT (SELECT count(*) FROM stock_opname_items WHERE stock_domain = 'LEGACY')::int AS opname_lines,
               (SELECT count(*) FROM stock_transfer_items WHERE stock_domain = 'LEGACY')::int AS transfer_lines,
               (SELECT count(*) FROM stock_document_attachments WHERE deleted_at IS NULL)::int AS attachments,
               (SELECT count(*) FROM purchase_receipt_items WHERE stock_movement_id IS NOT NULL)::int AS receipt_links`;
    return {
        balance_hash: await hashLines(tx, balanceLines),
        opname_ids: opnames.map((row) => row.id),
        transfer_ids: transfers.map((row) => row.id),
        condition_document_ids: documents.map((row) => row.id),
        opname_lines: counts!.opname_lines,
        transfer_lines: counts!.transfer_lines,
        attachments: counts!.attachments,
        opname_line_hash: await hashLines(tx, opnameLegacyLines(itemMap)),
        transfer_line_hash: await hashLines(tx, transferLegacyLines(itemMap)),
        receipt_links: counts!.receipt_links,
    };
}

/** Stage 6b: legacy condition documents and their live attachments to the item tables, same ids (BR32). A deleted attachment is not copied (A7). */
async function copyConditionDocuments(tx: Tx, itemMap: readonly ItemMapEntry[]): Promise<void> {
    await tx.$executeRaw`
        INSERT INTO item_stock_condition_documents (
            id, slug, document_number, version, status, operation, item_id, item_type, warehouse_id, outlet_id, from_condition, to_condition, qty,
            occurred_on, reason, notes, idempotency_scope, idempotency_key, request_hash, reversal_of_id, created_by, created_at, updated_at)
        SELECT d.id, d.slug, d.document_number, d.version, d.status, d.operation, m.item_id, i.type, w.id, ${outletOf}, d.from_condition, d.to_condition, d.qty,
               d.occurred_on, d.reason, d.notes, d.idempotency_scope, d.idempotency_key, d.request_hash, d.reversal_of_id, d.created_by, d.created_at, d.updated_at
        FROM stock_condition_documents d
        JOIN ${mapped(itemMap)} m ON m.source = d.entity_type::text AND m.old_id = d.entity_id
        JOIN items i ON i.id = m.item_id
        LEFT JOIN warehouses w ON w.id = d.location_id
        LEFT JOIN outlets o ON o.id = d.location_id`;
    await tx.$executeRaw`
        INSERT INTO item_stock_document_attachments (id, slug, document_id, title, file_key, original_name, mime_type, size_bytes, uploaded_by, idempotency_key, request_hash, created_at)
        SELECT a.id, a.slug, a.document_id, a.title, a.file_key, a.original_name, a.mime_type, a.size_bytes, a.uploaded_by, a.idempotency_key, a.request_hash, a.created_at
        FROM stock_document_attachments a WHERE a.deleted_at IS NULL`;
}

/** Stage 6c: one history row per legacy movement, same id (BR30). The item ledger is not called, so no balance moves. */
async function copyMovements(tx: Tx, itemMap: readonly ItemMapEntry[]): Promise<void> {
    await tx.$executeRaw`
        INSERT INTO item_stock_history_movements (
            id, item_id, item_type, source_type, warehouse_id, outlet_id, stock_condition, movement_type, qty, qty_before, qty_after, reason, correction_of_id,
            ref_type, ref_id, condition_document_id, posting_group_id, idempotency_scope, idempotency_key, request_hash, period_month, actor, created_at)
        SELECT s.id, m.item_id, i.type, s.entity_type::text::"ItemType", w.id, ${outletOf}, s.stock_condition, s.type, s.qty, s.qty_before, s.qty_after, s.reason, s.correction_of_id,
               s.ref_type, s.ref_id, s.condition_document_id, s.posting_group_id, s.idempotency_scope, s.idempotency_key, s.request_hash, s.period_month, s.created_by, s.created_at
        FROM stock_movements s
        JOIN ${mapped(itemMap)} m ON m.source = s.entity_type::text AND m.old_id = s.entity_id
        JOIN items i ON i.id = m.item_id
        LEFT JOIN warehouses w ON w.id = s.location_id
        LEFT JOIN outlets o ON o.id = s.location_id`;
}

/** Stage 6d: one snapshot row per `fg_stocks` and `rm_stocks` row, every month, none merged (BR31). */
async function copySnapshots(tx: Tx, itemMap: readonly ItemMapEntry[]): Promise<void> {
    await tx.$executeRaw`
        INSERT INTO item_stock_history_snapshots (id, source_type, source_id, item_id, item_type, warehouse_id, outlet_id, stock_condition, period_month, qty, qty_before, actor, recorded_at)
        SELECT gen_random_uuid(), s.source_type::"ItemType", s.id, m.item_id, i.type, w.id, ${outletOf}, s.stock_condition, s.period_month, s.qty, s.qty_before, s.updated_by, s.updated_at
        FROM (
            SELECT 'FG' AS source_type, id, fg_id AS old_id, location_id, stock_condition, period_month, qty::numeric AS qty, qty_before::numeric AS qty_before, updated_by, updated_at FROM fg_stocks
            UNION ALL
            SELECT 'RM', id, rm_id, location_id, stock_condition, period_month, qty, qty_before, updated_by, updated_at FROM rm_stocks
        ) s
        JOIN ${mapped(itemMap)} m ON m.source = s.source_type AND m.old_id = s.old_id
        JOIN items i ON i.id = m.item_id
        LEFT JOIN warehouses w ON w.id = s.location_id
        LEFT JOIN outlets o ON o.id = s.location_id`;
}

/**
 * Stage 6e: LEGACY opnames and transfers become ITEM documents in place (BR32). Header and lines change in one statement: the composite key
 * `(id, stock_domain)` is `ON UPDATE RESTRICT`, so a header change alone fails while lines still name the old domain. The statement posts nothing.
 */
async function convertDocuments(tx: Tx, itemMap: readonly ItemMapEntry[]): Promise<void> {
    await tx.$executeRaw`
        WITH header AS (UPDATE stock_opnames SET stock_domain = 'ITEM', stock_period = NULL WHERE stock_domain = 'LEGACY' RETURNING id),
             line AS (
                UPDATE stock_opname_items t
                SET stock_domain = 'ITEM', item_id = m.item_id, item_type = i.type, entity_type = NULL, entity_id = NULL
                FROM ${mapped(itemMap)} m JOIN items i ON i.id = m.item_id
                WHERE t.stock_domain = 'LEGACY' AND m.source = t.entity_type::text AND m.old_id = t.entity_id
                RETURNING t.id)
        SELECT (SELECT count(*) FROM header) AS headers, (SELECT count(*) FROM line) AS lines`;
    await tx.$executeRaw`
        WITH header AS (UPDATE stock_transfers SET stock_domain = 'ITEM' WHERE stock_domain = 'LEGACY' RETURNING id),
             line AS (
                UPDATE stock_transfer_items t
                SET stock_domain = 'ITEM', item_id = m.item_id, item_type = i.type, fg_id = NULL, rm_id = NULL
                FROM ${mapped(itemMap)} m JOIN items i ON i.id = m.item_id
                WHERE t.stock_domain = 'LEGACY' AND m.source = CASE WHEN t.fg_id IS NOT NULL THEN 'FG' ELSE 'RM' END AND m.old_id = COALESCE(t.fg_id, t.rm_id)
                RETURNING t.id)
        SELECT (SELECT count(*) FROM header) AS headers, (SELECT count(*) FROM line) AS lines`;
}

/** Stage 6f: a receipt line that pointed at a legacy movement points at its history row (BR33). Both ids are the same number. */
async function moveReceiptLinks(tx: Tx): Promise<void> {
    await tx.$executeRaw`
        UPDATE purchase_receipt_items SET item_stock_history_movement_id = stock_movement_id, stock_movement_id = NULL WHERE stock_movement_id IS NOT NULL`;
}

/** Sums by name: `period:type` or `period:condition`. A name on one side only reads 0.00 on the other, so a lost group shows as a mismatch. */
function quantityTotals(prefix: string, source: readonly Sum[], target: readonly Sum[]): ControlTotal[] {
    const sourceByName = new Map(source.map((row) => [row.name, row.qty] as const));
    const targetByName = new Map(target.map((row) => [row.name, row.qty] as const));
    const names = [...new Set([...sourceByName.keys(), ...targetByName.keys()])].sort(compareText);
    return names.map((name): ControlTotal => ({ name: `${prefix}:${name}`, source: sourceByName.get(name) ?? "0.00", target: targetByName.get(name) ?? "0.00" }));
}

/**
 * The S12f history stages 6a–6g (data.md §9, flow.md §6): hash of every item balance, condition documents, history movements, history snapshots,
 * LEGACY documents to ITEM, receipt links, and the control totals of BR35. Each step is one set-based statement (D09). No step calls the item ledger,
 * so no balance moves; the balance hash before and after proves it (AB8). The stage runs after stage 5, inside the one transaction of `apply.ts`.
 */
export const historyStage: Stage = {
    name: "history",

    async run(context) {
        const { tx, itemMap } = context;
        context.history = await readBefore(tx, itemMap);
        await copyConditionDocuments(tx, itemMap);
        await copyMovements(tx, itemMap);
        await copySnapshots(tx, itemMap);
        await convertDocuments(tx, itemMap);
        await moveReceiptLinks(tx);
    },

    async totals(context) {
        const { tx, itemMap, history } = context;
        if (!history) throw new Error("The history totals need the run of the history stage first");

        const movementSource = await tx.$queryRaw<Sum[]>`
            SELECT to_char(period_month, 'YYYY-MM') || ':' || type::text AS name, sum(qty)::numeric(30, 2)::text AS qty FROM stock_movements GROUP BY 1`;
        const movementTarget = await tx.$queryRaw<Sum[]>`
            SELECT to_char(period_month, 'YYYY-MM') || ':' || movement_type::text AS name, sum(qty)::numeric(30, 2)::text AS qty FROM item_stock_history_movements GROUP BY 1`;
        const snapshotSource = await tx.$queryRaw<Sum[]>`
            SELECT to_char(period_month, 'YYYY-MM') || ':' || stock_condition::text AS name, sum(qty)::numeric(30, 2)::text AS qty FROM (
                SELECT period_month, stock_condition, qty::numeric AS qty FROM fg_stocks UNION ALL SELECT period_month, stock_condition, qty FROM rm_stocks) s GROUP BY 1`;
        const snapshotTarget = await tx.$queryRaw<Sum[]>`
            SELECT to_char(period_month, 'YYYY-MM') || ':' || stock_condition::text AS name, sum(qty)::numeric(30, 2)::text AS qty FROM item_stock_history_snapshots GROUP BY 1`;
        const [rows] = await tx.$queryRaw<Array<Record<string, number>>>`
            SELECT (SELECT count(*) FROM stock_movements)::int AS movement_source, (SELECT count(*) FROM item_stock_history_movements)::int AS movement_target,
                   (SELECT count(*) FROM fg_stocks)::int + (SELECT count(*) FROM rm_stocks)::int AS snapshot_source,
                   (SELECT count(*) FROM item_stock_history_snapshots)::int AS snapshot_target,
                   (SELECT count(*) FROM stock_opnames WHERE stock_domain = 'ITEM' AND id::text = ANY(${history.opname_ids}::text[]))::int AS opname_target,
                   (SELECT count(*) FROM stock_opname_items WHERE stock_domain = 'ITEM' AND item_id IS NOT NULL AND stock_opname_id::text = ANY(${history.opname_ids}::text[]))::int AS opname_line_target,
                   (SELECT count(*) FROM stock_transfers WHERE stock_domain = 'ITEM' AND id::text = ANY(${history.transfer_ids}::text[]))::int AS transfer_target,
                   (SELECT count(*) FROM stock_transfer_items WHERE stock_domain = 'ITEM' AND item_id IS NOT NULL AND transfer_id::text = ANY(${history.transfer_ids}::text[]))::int AS transfer_line_target,
                   (SELECT count(*) FROM item_stock_condition_documents WHERE id::text = ANY(${history.condition_document_ids}::text[]))::int AS condition_target,
                   (SELECT count(*) FROM item_stock_document_attachments WHERE document_id::text = ANY(${history.condition_document_ids}::text[]))::int AS attachment_target,
                   (SELECT count(*) FROM purchase_receipt_items WHERE item_stock_history_movement_id IS NOT NULL)::int AS receipt_target,
                   ((SELECT count(*) FROM stock_opnames WHERE stock_domain = 'LEGACY') + (SELECT count(*) FROM stock_transfers WHERE stock_domain = 'LEGACY'))::int AS legacy_left`;
        const count = rows!;

        return [
            { name: "history_movement_rows", source: asTotal(count.movement_source!), target: asTotal(count.movement_target!) },
            ...quantityTotals("history_movement_qty", movementSource, movementTarget),
            { name: "history_snapshot_rows", source: asTotal(count.snapshot_source!), target: asTotal(count.snapshot_target!) },
            ...quantityTotals("history_snapshot_qty", snapshotSource, snapshotTarget),
            { name: "history_documents:OPNAME", source: asTotal(history.opname_ids.length), target: asTotal(count.opname_target!) },
            { name: "history_document_lines:OPNAME", source: asTotal(history.opname_lines), target: asTotal(count.opname_line_target!) },
            { name: "history_documents:TRANSFER", source: asTotal(history.transfer_ids.length), target: asTotal(count.transfer_target!) },
            { name: "history_document_lines:TRANSFER", source: asTotal(history.transfer_lines), target: asTotal(count.transfer_line_target!) },
            { name: "history_documents:CONDITION", source: asTotal(history.condition_document_ids.length), target: asTotal(count.condition_target!) },
            { name: "history_document_lines:CONDITION", source: asTotal(history.attachments), target: asTotal(count.attachment_target!) },
            { name: "history_receipt_links", source: asTotal(history.receipt_links), target: asTotal(count.receipt_target!) },
            { name: "legacy_documents_left", source: "0", target: asTotal(count.legacy_left!) },
            { name: "live_balance_hash", source: history.balance_hash, target: await hashLines(tx, balanceLines) },
            { name: "history_movement_hash", source: await hashLines(tx, movementLegacyLines(itemMap)), target: await hashLines(tx, movementItemLines) },
            { name: "history_snapshot_hash", source: await hashLines(tx, snapshotLegacyLines(itemMap)), target: await hashLines(tx, snapshotItemLines) },
            { name: "history_document_line_hash:OPNAME", source: history.opname_line_hash, target: await hashLines(tx, opnameItemLines(history.opname_ids)) },
            { name: "history_document_line_hash:TRANSFER", source: history.transfer_line_hash, target: await hashLines(tx, transferItemLines(history.transfer_ids)) },
            {
                name: "history_condition_document_hash",
                source: await hashLines(tx, conditionLegacyLines(itemMap)), target: await hashLines(tx, conditionItemLines(history.condition_document_ids)),
            },
        ];
    },
};
