import prisma from "../../config/prisma.js";

// Migration M1 (warehouses_one_qc_incoming_key) allows one QC_INCOMING Warehouse, live or trashed
// (po-qc-items BR35). Every test that needs the QC Warehouse calls this helper: it returns the
// one row, or creates it.
// The preload resets the database once per bun process, not once per test file, so the row can come from an
// earlier file of the same run. A trashed row still blocks a second one (BR35), so a test that trashed the
// QC Warehouse gets it back live here. A row that `demoteQcWarehouse` made STANDARD gets the role back.
export const QC_WAREHOUSE_SLUG = "qc-warehouse-test";

export async function ensureQcWarehouse(): Promise<{ id: string; slug: string }> {
    const existing = await prisma.warehouse.findFirst({
        where: { stock_role: "QC_INCOMING" },
        select: { id: true, slug: true, deleted_at: true },
    });
    if (existing) {
        if (existing.deleted_at !== null) await prisma.warehouse.update({ where: { id: existing.id }, data: { deleted_at: null } });
        return { id: existing.id, slug: existing.slug };
    }
    const demoted = await prisma.warehouse.findUnique({ where: { slug: QC_WAREHOUSE_SLUG }, select: { id: true, slug: true } });
    if (demoted) {
        await prisma.warehouse.update({ where: { id: demoted.id }, data: { stock_role: "QC_INCOMING", deleted_at: null } });
        return demoted;
    }
    return prisma.warehouse.create({
        data: { slug: QC_WAREHOUSE_SLUG, name: "Gudang QC Test", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" },
        select: { id: true, slug: true },
    });
}

// For a test that gives the QC_INCOMING role to another row (a role change or a service create): the QC row of an
// earlier test or file would make that write fail on `warehouses_one_qc_incoming_key`. The row stays, as STANDARD;
// `ensureQcWarehouse` gives the role back when a later test needs the QC Warehouse.
export async function demoteQcWarehouse(): Promise<void> {
    await prisma.warehouse.updateMany({ where: { stock_role: "QC_INCOMING" }, data: { stock_role: "STANDARD", deleted_at: null } });
}
