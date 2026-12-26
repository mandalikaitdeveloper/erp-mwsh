/** Planning and purchasing columns belong to grouped recommendations only. */
export function isMasterRmColumn(id: string): boolean {
    return !["total_need", "total_need_two_months", "recommendation", "workorder", "work_order_priority", "net_stock", "current_stock_open_po", "open_po_monthly", "total_po"].includes(id);
}
