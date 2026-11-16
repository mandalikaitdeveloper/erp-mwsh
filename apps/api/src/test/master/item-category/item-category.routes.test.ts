import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { ResponseCategorySchema } from "@erp/shared/master/fg-category/fg-category.schema";
import { ResponseRMCategorySchema } from "@erp/shared/master/rm-category/rm-category.schema";
import { TEST_STAFF_ID } from "../../setup.js";

const PREFIX = "ITCAT-ROUTE-";
const ROUTES = ["/api/app/master/fg-category", "/api/app/master/rm-category"] as const;
let noPermToken = "";

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

type CategoryList = { data: { items: { slug: string; name: string }[]; total: number } };

async function cleanup(): Promise<void> {
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { slug: { startsWith: PREFIX.toLowerCase() } } });
}

beforeAll(async () => {
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms: [],
        is_system: false,
        email: "itcat-route-staff@test.local",
    });
    await cleanup();
    await prisma.itemCategory.createMany({
        data: [
            { slug: `${PREFIX.toLowerCase()}parfum`, name: `${PREFIX}Parfum` },
            { slug: `${PREFIX.toLowerCase()}botol`, name: `${PREFIX}Botol` },
        ],
    });
});

afterAll(cleanup);

describe("master category lookups read item_categories", () => {
    for (const path of ROUTES) {
        test(`${path}: 200 without a permission key, shared response shape`, async () => {
            const response = await app.request(`${path}?search=${PREFIX}`, { headers: auth(noPermToken) });

            expect(response.status).toBe(200);
            const body = (await response.json()) as CategoryList;
            expect(body.data.total).toBe(2);
            expect(body.data.items.map(({ name }) => name)).toEqual([`${PREFIX}Botol`, `${PREFIX}Parfum`]);
            for (const row of body.data.items) {
                expect(ResponseCategorySchema.safeParse(row).success).toBe(true);
                expect(ResponseRMCategorySchema.safeParse(row).success).toBe(true);
            }
        });

        test(`${path}: 401 without a token`, async () => {
            const response = await app.request(path);

            expect(response.status).toBe(401);
        });
    }

    test("both routes return the one list (rows exist only in item_categories)", async () => {
        const [fg, rm] = await Promise.all(
            ROUTES.map(async (path) => {
                const response = await app.request(`${path}?search=${PREFIX}&take=50`, {
                    headers: auth(noPermToken),
                });
                return (await response.json()) as CategoryList;
            }),
        );

        expect(fg?.data.items).toEqual(rm?.data.items);
        expect(fg?.data.total).toBe(2);
    });

    test("paginates the one list with take and page", async () => {
        const response = await app.request(`${ROUTES[0]}?search=${PREFIX}&take=1&page=2`, {
            headers: auth(noPermToken),
        });

        const body = (await response.json()) as CategoryList;
        expect(body.data.total).toBe(2);
        expect(body.data.items.map(({ name }) => name)).toEqual([`${PREFIX}Parfum`]);
    });
});
