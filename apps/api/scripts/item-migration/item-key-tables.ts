/**
 * The 24 tables of ADR 0029 (README → Codebase findings): each holds an old key (`fg_id`, `rm_id`, or `entity_id`)
 * and the nullable `item_id` and `item_type`. The script sets `item_id` on them (BR11, stage 3). Before that stage
 * a row with `item_id` set means the migration already ran (BR12). The preconditions test checks that each name
 * has an `item_id` column.
 */
export const ITEM_KEY_TABLES = [
    // Forecast
    "forecasts", "fg_safety_stocks", "finish_good_forecast_params",
    // RM planning
    "raw_material_forecast_params", "rm_forecasts", "rm_safety_stocks", "rm_work_orders", "rm_need_overrides",
    "rm_recommendation_corrections", "rm_work_order_changes", "rm_planning_visibilities", "rm_planning_notes",
    "rm_planning_note_revisions", "rm_forecast_model_decisions",
    // PO and QC
    "purchase_order_items", "qc_incoming_items", "qc_lots",
    // Prodev and discontinue
    "prodev_projection_members", "prodev_sales_copies", "prodev_forecasts", "prodev_recommendation_corrections", "discontinue_anchors",
    // Documents
    "stock_transfer_items", "stock_opname_items",
] as const;

export type ItemKeyTable = (typeof ITEM_KEY_TABLES)[number];
