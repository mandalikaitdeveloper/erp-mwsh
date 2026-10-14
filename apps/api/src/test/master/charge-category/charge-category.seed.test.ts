import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PURCHASE_CHARGE_CATEGORY_SEEDS, seedPurchaseChargeCategories } from "../../../../prisma/seed-data/purchase-charge-categories.js";

const seededSlugs = PURCHASE_CHARGE_CATEGORY_SEEDS.filter((seed) => !seed.is_system).map((seed) => seed.slug);
const READ = PERMISSIONS.master.chargeCategoryRead;
let restorePermissions: string[] | null = null;

const cleanup = async () => {
    await prisma.purchaseChargeCategory.deleteMany({ where: { slug: { in: seededSlugs }, charges: { none: {} } } });
    if (restorePermissions) {
        await prisma.position.update({ where: { slug: "staff-purchasing" }, data: { permissions: restorePermissions } });
        restorePermissions = null;
    }
};
beforeEach(cleanup);
afterEach(cleanup);

describe("seedPurchaseChargeCategories", () => {
    test("creates every category with its classification and is idempotent", async () => {
        const first = await seedPurchaseChargeCategories(prisma);
        const second = await seedPurchaseChargeCategories(prisma);
        expect(first.created).toBe(seededSlugs.length);
        expect(second.created).toBe(0);
        const rows = await prisma.purchaseChargeCategory.findMany({ where: { slug: { in: PURCHASE_CHARGE_CATEGORY_SEEDS.map((seed) => seed.slug) } } });
        expect(rows).toHaveLength(PURCHASE_CHARGE_CATEGORY_SEEDS.length);
        expect(rows.find((row) => row.slug === "ppn-lokal-11")).toMatchObject({ treatment: "INPUT_VAT", billed_by: "SUPPLIER", default_charge_type: "PERCENT" });
        expect(rows.find((row) => row.slug === "pph-22-impor")).toMatchObject({ treatment: "PREPAID_TAX", billed_by: "THIRD_PARTY" });
        expect(rows.find((row) => row.slug === "biaya-admin-bank")).toMatchObject({ treatment: "PERIOD_EXPENSE" });
        expect(rows.find((row) => row.slug === "legacy-other")).toMatchObject({ is_system: true });
    });

    test("never overwrites a category Accounting already changed", async () => {
        await seedPurchaseChargeCategories(prisma);
        await prisma.purchaseChargeCategory.update({ where: { slug: "freight" }, data: { name: "Freight Laut", billed_by: "SUPPLIER", is_active: false } });
        await seedPurchaseChargeCategories(prisma);
        expect(await prisma.purchaseChargeCategory.findUniqueOrThrow({ where: { slug: "freight" } })).toMatchObject({ name: "Freight Laut", billed_by: "SUPPLIER", is_active: false });
    });

    test("grants the picker permission to Staff Purchasing once, keeping its other permissions", async () => {
        const position = await prisma.position.findUnique({ where: { slug: "staff-purchasing" } });
        if (!position) throw new Error("test DB must have the staff-purchasing position");
        restorePermissions = position.permissions;
        await prisma.position.update({ where: { slug: "staff-purchasing" }, data: { permissions: ["purchase:po:local:read"] } });
        expect((await seedPurchaseChargeCategories(prisma)).permissionGranted).toBe(true);
        expect((await seedPurchaseChargeCategories(prisma)).permissionGranted).toBe(false);
        expect((await prisma.position.findUniqueOrThrow({ where: { slug: "staff-purchasing" } })).permissions).toEqual(["purchase:po:local:read", READ]);
    });
});
