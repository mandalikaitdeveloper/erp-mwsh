import prisma from "../../config/prisma.js";

// Migration M1 (warehouses_one_qc_incoming_key) allows one QC_INCOMING Warehouse, live or trashed
// (po-qc-items BR35). Every test that needs the QC Warehouse calls this helper: it returns the
// one row, or creates it. resetDatabase() runs once per test file, so the row stays for the file.
export const QC_WAREHOUSE_SLUG = "qc-warehouse-test";

export async function ensureQcWarehouse(): Promise<{ id: string; slug: string }> {
    const existing = await prisma.warehouse.findFirst({
        where: { stock_role: "QC_INCOMING" },
        select: { id: true, slug: true },
    });
    if (existing) return existing;
    return prisma.warehouse.create({
        data: { slug: QC_WAREHOUSE_SLUG, name: "Gudang QC Test", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" },
        select: { id: true, slug: true },
    });
}
