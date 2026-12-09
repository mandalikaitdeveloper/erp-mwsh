import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";
import * as outletService from "../../modules/application/outlet/outlet.service.js";
import * as warehouseService from "../../modules/application/warehouse/warehouse.service.js";
import { listUnits } from "../../modules/application/master/unit/unit.service.js";
import * as chargeCategoryService from "../../modules/application/master/charge-category/charge-category.service.js";
import { listDivisions } from "../../modules/application/rbac/division/division.service.js";
import { listCategories } from "../../modules/application/master/fg-category/fg-category.service.js";
import * as integrationClientService from "../../modules/application/integration-client/integration-client.service.js";
import * as userService from "../../modules/application/user/user.service.js";
import { listMasterUsers } from "../../modules/application/master/user/user.service.js";
import * as stockConditionService from "../../modules/application/inventory/stock-condition/stock-condition.service.js";
import * as rejectService from "../../modules/application/inventory/fg/stock/reject/reject.service.js";

// D10: a paged list orders rows with equal sort values by a unique key, so a row never appears on
// two pages and never drops between them. Each case inserts the later key first: without the
// tie-break, Postgres returns the rows in insert order.
const P = "ltb";
const SAME = new Date("2026-01-01T00:00:00.000Z");

async function cleanup(): Promise<void> {
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: `${P}-` } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: `${P}-` } } });
    await prisma.unit.deleteMany({ where: { slug: { startsWith: `${P}-` } } });
    await prisma.purchaseChargeCategory.deleteMany({ where: { slug: { startsWith: `${P}-` } } });
    await prisma.division.deleteMany({ where: { slug: { startsWith: `${P}-` } } });
    await prisma.finishGoodCategory.deleteMany({ where: { slug: { startsWith: `${P}-` } } });
    await prisma.integrationClient.deleteMany({ where: { code: { startsWith: `${P.toUpperCase()}-` } } });
    await prisma.user.deleteMany({ where: { account: { email: { startsWith: `${P}-` } } } });
    await prisma.account.deleteMany({ where: { email: { startsWith: `${P}-` } } });
    await prisma.stockConditionDocument.deleteMany({ where: { document_number: { startsWith: "LTB-" } } });
}

beforeEach(cleanup);
afterEach(cleanup);

describe("paged lists break ties by a unique key", () => {
    test("outlet list sorted by name", async () => {
        for (const key of ["z", "a"]) await prisma.outlet.create({ data: { slug: `${P}-${key}`, code: `LTB-${key}`, name: "LTB Tie" } });

        const page = await outletService.list({ search: "LTB-", sortBy: "name", sortOrder: "asc", page: 1, take: 25 });

        expect(page.items.map((row) => row.slug)).toEqual([`${P}-a`, `${P}-z`]);
    });

    test("warehouse list sorted by name", async () => {
        for (const key of ["z", "a"]) await prisma.warehouse.create({ data: { slug: `${P}-${key}`, name: "LTB Tie Warehouse" } });

        const page = await warehouseService.list({ search: "LTB Tie Warehouse", sortBy: "name", sortOrder: "asc", page: 1, take: 25 }, { all: true });

        expect(page.items.map((row) => row.slug)).toEqual([`${P}-a`, `${P}-z`]);
    });

    test("unit list sorted by name", async () => {
        for (const key of ["z", "a"]) await prisma.unit.create({ data: { slug: `${P}-${key}`, name: "LTB Tie Unit" } });

        const page = await listUnits({ search: "LTB Tie Unit", sortBy: "name", sortOrder: "asc", page: 1, take: 25 });

        expect(page.items.map((row) => row.slug)).toEqual([`${P}-a`, `${P}-z`]);
    });

    test("charge category list sorted by created_at", async () => {
        for (const key of ["z", "a"]) {
            await prisma.purchaseChargeCategory.create({
                data: { slug: `${P}-${key}`, name: `LTB Tie Charge ${key}`, treatment: "LANDED_COST", billed_by: "SUPPLIER", created_at: SAME },
            });
        }

        const page = await chargeCategoryService.list({ search: "LTB Tie Charge", sortBy: "created_at", sortOrder: "asc", page: 1, take: 25 });

        expect(page.items.map((row) => row.slug)).toEqual([`${P}-a`, `${P}-z`]);
    });

    test("division list sorted by name", async () => {
        for (const key of ["z", "a"]) await prisma.division.create({ data: { slug: `${P}-${key}`, name: "LTB Tie Division" } });

        const page = await listDivisions({ search: "LTB Tie Division", page: 1, take: 20 }, { perms: [], is_system: true });

        expect(page.items.map((row) => row.slug)).toEqual([`${P}-a`, `${P}-z`]);
    });

    test("FG category list sorted by name", async () => {
        for (const key of ["z", "a"]) await prisma.finishGoodCategory.create({ data: { slug: `${P}-${key}`, name: "LTB Tie Category" } });

        const page = await listCategories({ search: "LTB Tie Category", page: 1, take: 20 });

        expect(page.items.map((row) => row.slug)).toEqual([`${P}-a`, `${P}-z`]);
    });

    test("integration client list sorted by name", async () => {
        for (const key of ["Z", "A"]) {
            await prisma.integrationClient.create({ data: { code: `LTB-${key}`, name: "LTB Tie Client", created_by: "ltb@test.local" } });
        }

        const page = await integrationClientService.list({ search: "LTB-", page: 1, take: 25 });

        expect(page.items.map((row) => row.code)).toEqual(["LTB-A", "LTB-Z"]);
    });

    test("account list sorted by created_at", async () => {
        const { role_id } = await prisma.account.findUniqueOrThrow({ where: { id: TEST_STAFF_ID }, select: { role_id: true } });
        // The list sorts by created_at descending; a backward index scan returns ties newest first, so insert "a" first.
        for (const key of ["a", "z"]) {
            await prisma.account.create({ data: { email: `${P}-${key}@test.local`, password: "x", role_id, created_at: SAME } });
        }

        const page = await userService.list({ search: `${P}-`, page: 1, take: 20 }, TEST_SUPERADMIN_ID);

        expect(page.items.map((row) => row.email)).toEqual([`${P}-a@test.local`, `${P}-z@test.local`]);
    });

    test("master user list sorted by first name", async () => {
        const { role_id } = await prisma.account.findUniqueOrThrow({ where: { id: TEST_STAFF_ID }, select: { role_id: true } });
        for (const key of ["z", "a"]) {
            await prisma.account.create({
                data: { email: `${P}-${key}@test.local`, password: "x", role_id, status: "ACTIVE", user: { create: { first_name: "Ltbtie" } } },
            });
        }

        const page = await listMasterUsers({ search: `${P}-`, page: 1, take: 20 });

        expect(page.items.map((row) => row.email)).toEqual([`${P}-a@test.local`, `${P}-z@test.local`]);
    });

    const conditionDocument = (key: string) => ({
        slug: `${P}-doc-${key}`, document_number: `LTB-${key.toUpperCase()}`, operation: "RECLASSIFY" as const,
        entity_type: "FG" as const, entity_id: "ltb-fg", location_type: "WAREHOUSE" as const, location_id: "ltb-wh",
        from_condition: "GOOD" as const, to_condition: "REJECT" as const, qty: 1, occurred_on: SAME, reason: "uji",
        posting_group_id: crypto.randomUUID(), idempotency_scope: "ltb", idempotency_key: crypto.randomUUID(),
        request_hash: "l".repeat(64), created_by: "ltb@test.local", created_at: SAME,
    });

    test("stock condition document list sorted by created_at", async () => {
        for (const key of ["z", "a"]) await prisma.stockConditionDocument.create({ data: conditionDocument(key) });

        const page = await stockConditionService.list({ search: "LTB-", sortBy: "created_at", sortOrder: "asc", page: 1, take: 25 });

        expect(page.items.map((row) => row.document_number)).toEqual(["LTB-A", "LTB-Z"]);
    });

    test("FG reject list sorted by created_at", async () => {
        for (const key of ["z", "a"]) await prisma.stockConditionDocument.create({ data: conditionDocument(key) });

        const page = await rejectService.list({ search: "LTB-", sortBy: "created_at", sortOrder: "asc", page: 1, take: 25 });

        expect(page.items.map((row) => row.document_number)).toEqual(["LTB-A", "LTB-Z"]);
    });
});
