import type { Prisma, PrismaClient, PurchaseChargeBilledBy, PurchaseChargeTreatment, PurchaseOrderChargeType } from "@prisma/client";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";

export type PurchaseChargeCategorySeed = {
    slug: string;
    name: string;
    treatment: PurchaseChargeTreatment;
    billed_by: PurchaseChargeBilledBy;
    default_charge_type: PurchaseOrderChargeType | null;
    default_percent_value: number | null;
    is_system?: true;
};

// Starting set for Accounting; every row stays editable after seeding (except the system row's identity).
// LANDED_COST = capitalised into inventory cost; INPUT_VAT = creditable VAT; PREPAID_TAX = prepaid income
// tax; PERIOD_EXPENSE = expensed in the period. SUPPLIER rows count toward the payment-term basis.
export const PURCHASE_CHARGE_CATEGORY_SEEDS: readonly PurchaseChargeCategorySeed[] = [
    // Import: billed by forwarders, customs and banks, not by the supplier.
    { slug: "freight", name: "Freight", treatment: "LANDED_COST", billed_by: "THIRD_PARTY", default_charge_type: "FIXED", default_percent_value: null },
    { slug: "asuransi-pengiriman", name: "Asuransi Pengiriman", treatment: "LANDED_COST", billed_by: "THIRD_PARTY", default_charge_type: "FIXED", default_percent_value: null },
    { slug: "bea-masuk", name: "Bea Masuk", treatment: "LANDED_COST", billed_by: "THIRD_PARTY", default_charge_type: "FIXED", default_percent_value: null },
    { slug: "ppn-impor", name: "PPN Impor", treatment: "INPUT_VAT", billed_by: "THIRD_PARTY", default_charge_type: "FIXED", default_percent_value: null },
    { slug: "pph-22-impor", name: "PPh 22 Impor", treatment: "PREPAID_TAX", billed_by: "THIRD_PARTY", default_charge_type: "FIXED", default_percent_value: null },
    { slug: "jasa-forwarder-emkl", name: "Jasa Forwarder / EMKL", treatment: "LANDED_COST", billed_by: "THIRD_PARTY", default_charge_type: "FIXED", default_percent_value: null },
    { slug: "biaya-pelabuhan-thc", name: "Biaya Pelabuhan (THC / Handling)", treatment: "LANDED_COST", billed_by: "THIRD_PARTY", default_charge_type: "FIXED", default_percent_value: null },
    { slug: "demurrage", name: "Demurrage / Denda Penumpukan", treatment: "PERIOD_EXPENSE", billed_by: "THIRD_PARTY", default_charge_type: "FIXED", default_percent_value: null },
    { slug: "biaya-admin-bank", name: "Biaya Admin Bank / Transfer", treatment: "PERIOD_EXPENSE", billed_by: "THIRD_PARTY", default_charge_type: "FIXED", default_percent_value: null },
    // Local: on the supplier's invoice, so they are part of the supplier payable.
    { slug: "ppn-lokal-11", name: "PPN Lokal 11%", treatment: "INPUT_VAT", billed_by: "SUPPLIER", default_charge_type: "PERCENT", default_percent_value: 11 },
    { slug: "ongkos-kirim-lokal", name: "Ongkos Kirim Lokal", treatment: "LANDED_COST", billed_by: "SUPPLIER", default_charge_type: "FIXED", default_percent_value: null },
    { slug: "biaya-kemasan", name: "Biaya Kemasan / Packing", treatment: "LANDED_COST", billed_by: "SUPPLIER", default_charge_type: "FIXED", default_percent_value: null },
    // DISCOUNT = subtracted from the goods value and the supplier payable (po-discount BR1: billed by the supplier only).
    { slug: "diskon", name: "Diskon", treatment: "DISCOUNT", billed_by: "SUPPLIER", default_charge_type: null, default_percent_value: null },
    // System row that holds every charge created before categories existed.
    { slug: "legacy-other", name: "Biaya lain (legacy)", treatment: "LANDED_COST", billed_by: "SUPPLIER", default_charge_type: null, default_percent_value: null, is_system: true },
];

type SeedClient = PrismaClient | Prisma.TransactionClient;

// Idempotent: creates missing rows only, so names, classification or status changed by Accounting are kept.
// A seed row is skipped when its slug or its name (case-insensitive, as the master service compares) exists (po-discount AC19).
// Also grants the picker permission to Staff Purchasing, which the PO draft editor needs.
export async function seedPurchaseChargeCategories(client: SeedClient): Promise<{ created: number; permissionGranted: boolean }> {
    const rows = await client.purchaseChargeCategory.findMany({
        where: { OR: [
            { slug: { in: PURCHASE_CHARGE_CATEGORY_SEEDS.map((seed) => seed.slug) } },
            ...PURCHASE_CHARGE_CATEGORY_SEEDS.map((seed) => ({ name: { equals: seed.name, mode: "insensitive" as const } })),
        ] },
        select: { slug: true, name: true },
    });
    const existingSlugs = new Set(rows.map((row) => row.slug));
    const existingNames = new Set(rows.map((row) => row.name.toLowerCase()));
    let created = 0;
    for (const seed of PURCHASE_CHARGE_CATEGORY_SEEDS) {
        if (existingSlugs.has(seed.slug) || existingNames.has(seed.name.toLowerCase())) continue;
        await client.purchaseChargeCategory.upsert({ where: { slug: seed.slug }, update: {}, create: { ...seed } });
        created += 1;
    }
    const role = await client.role.findUnique({ where: { slug: "staff-purchasing" }, select: { permissions: true } });
    const permissionGranted = role !== null && !role.permissions.includes(PERMISSIONS.master.chargeCategoryRead);
    if (permissionGranted) {
        await client.role.update({ where: { slug: "staff-purchasing" }, data: { permissions: { push: PERMISSIONS.master.chargeCategoryRead } } });
    }
    return { created, permissionGranted };
}
