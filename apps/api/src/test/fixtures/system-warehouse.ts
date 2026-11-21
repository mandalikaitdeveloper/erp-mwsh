import prisma from "../../config/prisma.js";

// The migration inserts the system Warehouse "Dalam Perjalanan" (ADR 0009) and the approval policy
// row (BR21). resetDatabase() keeps the Warehouse and puts the policy back; these helpers re-create
// either row when a test database was built without it, and give tests the Warehouse id.
export const IN_TRANSIT_SLUG = "dalam-perjalanan";

export async function ensureSystemWarehouse(): Promise<{ id: string; slug: string }> {
    const existing = await prisma.warehouse.findFirst({
        where: { stock_role: "IN_TRANSIT" },
        select: { id: true, slug: true },
    });
    if (existing) return existing;
    return prisma.warehouse.create({
        data: { slug: IN_TRANSIT_SLUG, name: "Dalam Perjalanan", type: [], stock_role: "IN_TRANSIT" },
        select: { id: true, slug: true },
    });
}

/** Both switches on at revision 1, like the first deploy. Removes the change history first. */
export async function resetTransferPolicy(): Promise<void> {
    await prisma.stockTransferApprovalPolicyChange.deleteMany();
    await prisma.stockTransferApprovalPolicy.upsert({
        where: { id: 1 },
        create: { id: 1, send_approval_enabled: true, receive_approval_enabled: true, revision: 1 },
        update: { send_approval_enabled: true, receive_approval_enabled: true, revision: 1 },
    });
}
