import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { z } from "zod";
import { ResponseItemCategorySchema } from "@erp/shared/item/category/category.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";

const PREFIX = "ICR-";
const URL = "/api/app/item/category";
let noPermToken = "";

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

async function cleanup(): Promise<void> {
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
}

beforeAll(async () => {
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms: [],
        is_system: false,
        email: "item-category-route@test.local",
    });
    await cleanup();
    await prisma.itemCategory.createMany({
        data: [
            { name: `${PREFIX}Botol`, slug: "icr-botol" },
            { name: `${PREFIX}Aroma`, slug: "icr-aroma" },
        ],
    });
});

afterAll(cleanup);

describe("item category routes", () => {
    test("answers 401 without a token", async () => {
        const response = await app.request(URL);

        expect(response.status).toBe(401);
    });

    test("answers 200 to an active account without a permission (S01 global lookup read)", async () => {
        const response = await app.request(`${URL}?search=${PREFIX}`, { headers: auth(noPermToken) });

        expect(response.status).toBe(200);
        const body = (await response.json()) as { data: unknown };
        const rows = z.array(ResponseItemCategorySchema).parse(body.data);
        expect(rows.map((row) => row.name)).toEqual([`${PREFIX}Aroma`, `${PREFIX}Botol`]);
    });

    test("filters by search and bounds the list with take", async () => {
        const response = await app.request(`${URL}?search=${PREFIX}&take=1`, { headers: auth(noPermToken) });

        const body = (await response.json()) as { data: { name: string }[] };
        expect(response.status).toBe(200);
        expect(body.data.map((row) => row.name)).toEqual([`${PREFIX}Aroma`]);
    });

    test("answers 422 for a take above 100", async () => {
        const response = await app.request(`${URL}?take=101`, { headers: auth(noPermToken) });

        expect(response.status).toBe(422);
    });

    test("has no write route for the lookup", async () => {
        const response = await app.request(URL, {
            method: "POST",
            headers: { ...auth(noPermToken), "Content-Type": "application/json" },
            body: JSON.stringify({ name: `${PREFIX}Nope` }),
        });

        expect(response.status).toBe(404);
        expect(await prisma.itemCategory.count({ where: { name: `${PREFIX}Nope` } })).toBe(0);
    });
});
