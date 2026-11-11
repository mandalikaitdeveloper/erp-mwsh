import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PURCHASE_CHARGE_CATEGORY_SEEDS, seedPurchaseChargeCategories } from "../../../../prisma/seed-data/purchase-charge-categories.js";

const seededSlugs = PURCHASE_CHARGE_CATEGORY_SEEDS.filter((seed) => !seed.is_system).map((seed) => seed.slug);
const READ = PERMISSIONS.master.chargeCategoryRead;
const ROLE_SLUG = "staff-purchasing";
const FIXTURE_DIVISION_SLUG = "cc-seed-purchasing";
let restorePermissions: string[] | null = null;
let createdRoleFixture = false;

const cleanup = async () => {
    await prisma.purchaseChargeCategory.deleteMany({ where: { slug: { in: seededSlugs }, charges: { none: {} } } });
    if (restorePermissions) {
        await prisma.role.update({ where: { slug: ROLE_SLUG }, data: { permissions: restorePermissions } });
        restorePermissions = null;
    }
    if (createdRoleFixture) {
        await prisma.role.deleteMany({ where: { slug: ROLE_SLUG } });
        await prisma.division.deleteMany({ where: { slug: FIXTURE_DIVISION_SLUG } });
        createdRoleFixture = false;
    }
};
beforeEach(cleanup);
afterEach(cleanup);

// The test DB does not hold dev fixtures. Create the Role this seed targets when it is missing.
async function staffPurchasingRole() {
    const existing = await prisma.role.findUnique({ where: { slug: ROLE_SLUG } });
    if (existing) return existing;
    const division = await prisma.division.create({ data: { name: "CC Seed Purchasing", slug: FIXTURE_DIVISION_SLUG } });
    const staff = await prisma.position.findUniqueOrThrow({ where: { slug: "staff" } });
    createdRoleFixture = true;
    return prisma.role.create({ data: { slug: ROLE_SLUG, division_id: division.id, position_id: staff.id, permissions: [] } });
}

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

    test("a new deployment gets the 'Diskon' category as a supplier discount without a default", async () => {
        await seedPurchaseChargeCategories(prisma);

        expect(await prisma.purchaseChargeCategory.findUniqueOrThrow({ where: { slug: "diskon" } }))
            .toMatchObject({ name: "Diskon", treatment: "DISCOUNT", billed_by: "SUPPLIER", default_charge_type: null, default_percent_value: null });
    });

    test("AC19: a deployment that already has a category named 'Diskon' gets no new row and the seed does not fail", async () => {
        await prisma.purchaseChargeCategory.create({ data: { slug: "cc-seed-diskon-lama", name: "diskon", treatment: "LANDED_COST", billed_by: "SUPPLIER" } });
        try {
            const result = await seedPurchaseChargeCategories(prisma);

            expect(result.created).toBe(seededSlugs.length - 1);
            expect(await prisma.purchaseChargeCategory.findUnique({ where: { slug: "diskon" } })).toBeNull();
            expect(await prisma.purchaseChargeCategory.findUniqueOrThrow({ where: { slug: "cc-seed-diskon-lama" } })).toMatchObject({ treatment: "LANDED_COST" });
        } finally {
            await prisma.purchaseChargeCategory.deleteMany({ where: { slug: "cc-seed-diskon-lama" } });
        }
    });

    test("AC19: an existing slug 'diskon' with another name is kept as it is", async () => {
        await prisma.purchaseChargeCategory.create({ data: { slug: "diskon", name: "Potongan Supplier", treatment: "LANDED_COST", billed_by: "SUPPLIER" } });

        await seedPurchaseChargeCategories(prisma);

        expect(await prisma.purchaseChargeCategory.findUniqueOrThrow({ where: { slug: "diskon" } })).toMatchObject({ name: "Potongan Supplier", treatment: "LANDED_COST" });
    });

    test("grants the picker permission to the Staff Purchasing Role once, keeping its other permissions", async () => {
        const role = await staffPurchasingRole();
        restorePermissions = role.permissions;
        await prisma.role.update({ where: { slug: ROLE_SLUG }, data: { permissions: ["purchase:po:local:read"] } });
        expect((await seedPurchaseChargeCategories(prisma)).permissionGranted).toBe(true);
        expect((await seedPurchaseChargeCategories(prisma)).permissionGranted).toBe(false);
        expect((await prisma.role.findUniqueOrThrow({ where: { slug: ROLE_SLUG } })).permissions).toEqual(["purchase:po:local:read", READ]);
    });
});
