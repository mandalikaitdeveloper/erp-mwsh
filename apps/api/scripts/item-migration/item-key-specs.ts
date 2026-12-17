import { ITEM_KEY_TABLES } from "./item-key-tables.js";

/** What an old key is: an FG id (`finish_goods.id`) or an RM id (`raw_materials.id`; a paired RM maps to its FG item, BR2). */
export type KeyKind = "FG" | "RM";

/** One old key column and the columns that replace it. `type` is NULL on a table without an `item_type` column. */
export type KeyColumn = { old: string; item: string; type: string | null; kind: KeyKind };

/** A mirror unique key of the item: `item_id` plus `columns`, for the rows that match the optional partial-index `where` (alias `t`). */
export type MirrorKey = { columns: readonly string[]; where?: string };

/** `cluster`: tables whose foreign keys name each other's old and item keys; one statement moves a whole cluster (D13). */
export type KeyTableSpec = {
    table: string; keys: readonly KeyColumn[]; mirrors: readonly MirrorKey[]; cluster?: "PO" | "PRODEV";
    /** A PO line: CHECK `purchase_order_items_item_unit_check` asks for the line unit and the factor when `item_id` is set. */
    lineUnit?: true;
};

const fg = (old = "fg_id", item = "item_id", type: string | null = "item_type"): KeyColumn => ({ old, item, type, kind: "FG" });
const rm = (old = "rm_id", item = "item_id", type: string | null = "item_type"): KeyColumn => ({ old, item, type, kind: "RM" });
const PERIOD = { columns: ["month", "year"] } as const;

/**
 * The 22 tables of ADR 0029 that stage 3 updates (BR11, Q22). The other two tables of the list of 24,
 * `stock_transfer_items` and `stock_opname_items`, keep their LEGACY lines frozen (Q21): CHECK `*_identity_check`.
 * Each mirror key is a unique index on `item_id` in `schema.prisma`; the old key has the same index on the old column.
 */
export const KEY_TABLE_SPECS: readonly KeyTableSpec[] = [
    { table: "forecasts", keys: [fg()], mirrors: [PERIOD] },
    { table: "fg_safety_stocks", keys: [fg()], mirrors: [PERIOD] },
    { table: "finish_good_forecast_params", keys: [fg()], mirrors: [{ columns: [] }] },
    { table: "discontinue_anchors", keys: [fg(), rm("anchor_rm_id", "anchor_item_id", "anchor_item_type")], mirrors: [PERIOD] },
    { table: "raw_material_forecast_params", keys: [rm()], mirrors: [{ columns: [] }] },
    { table: "rm_forecasts", keys: [rm()], mirrors: [PERIOD] },
    { table: "rm_safety_stocks", keys: [rm()], mirrors: [PERIOD] },
    {
        table: "rm_work_orders", keys: [rm()],
        mirrors: [
            { columns: ["month", "year"], where: `t."source" = 'GENERAL'` },
            { columns: ["month", "year"], where: `t."source" = 'DISCONTINUE'` },
            { columns: ["month", "year", "prodev_projection_id"], where: `t."source" = 'PRODEV'` },
        ],
    },
    { table: "rm_need_overrides", keys: [rm()], mirrors: [PERIOD] },
    { table: "rm_recommendation_corrections", keys: [rm()], mirrors: [PERIOD] },
    { table: "rm_work_order_changes", keys: [rm()], mirrors: [] },
    { table: "rm_planning_visibilities", keys: [rm()], mirrors: [PERIOD] },
    { table: "rm_planning_notes", keys: [rm()], mirrors: [PERIOD] },
    { table: "rm_planning_note_revisions", keys: [rm()], mirrors: [] },
    { table: "rm_forecast_model_decisions", keys: [rm()], mirrors: [{ columns: ["year", "month"] }] },
    { table: "prodev_recommendation_corrections", keys: [rm()], mirrors: [{ columns: ["projection_id"] }] },
    // PO and QC: the composite foreign keys (po_item_id, po_id, rm_id) and (…, item_id) tie these three tables together.
    { table: "purchase_order_items", keys: [rm()], mirrors: [{ columns: ["po_id"] }], cluster: "PO", lineUnit: true },
    { table: "qc_incoming_items", keys: [rm()], mirrors: [], cluster: "PO" },
    { table: "qc_lots", keys: [rm()], mirrors: [], cluster: "PO" },
    // Prodev: prodev_sales_copies and prodev_forecasts reference prodev_projection_members by fg_id and by item_id.
    { table: "prodev_projection_members", keys: [fg(), fg("reference_fg_id", "reference_item_id", "reference_item_type")], mirrors: [{ columns: [] }], cluster: "PRODEV" },
    { table: "prodev_sales_copies", keys: [fg("fg_id", "item_id", null)], mirrors: [{ columns: ["year", "month"] }], cluster: "PRODEV" },
    { table: "prodev_forecasts", keys: [fg("fg_id", "item_id", null)], mirrors: [{ columns: ["year", "month"] }], cluster: "PRODEV" },
];

/** The two tables of ADR 0029 whose LEGACY lines the script never touches (Q21), with the old-key condition of a legacy line. */
export const FROZEN_LEGACY_TABLES = [
    { table: "stock_transfer_items", legacy: `"stock_domain" = 'LEGACY'` },
    { table: "stock_opname_items", legacy: `"stock_domain" = 'LEGACY'` },
] as const;

// The spec list and the frozen tables together are the 24 tables of ADR 0029.
const covered = new Set<string>([...KEY_TABLE_SPECS.map((spec) => spec.table), ...FROZEN_LEGACY_TABLES.map((entry) => entry.table)]);
if (covered.size !== ITEM_KEY_TABLES.length || ITEM_KEY_TABLES.some((table) => !covered.has(table))) {
    throw new Error("KEY_TABLE_SPECS and FROZEN_LEGACY_TABLES must cover exactly the tables of ITEM_KEY_TABLES");
}
