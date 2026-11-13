/** Planning and purchasing columns belong to grouped recommendations only. */
export function isMasterRmColumn(id: string): boolean {
    return !["total_need", "total_need_two_months", "recommendation", "recommendation_base", "workorder", "net_stock", "in_qc", "current_stock_open_po", "open_po_monthly", "total_po"].includes(id);
}
