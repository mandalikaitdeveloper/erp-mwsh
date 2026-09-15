import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";

const PREFIX = "UNIT-ROUTE-";
const ALL_PERMS = getAllPermissions().map((permission) => permission.key);
let superToken = "";
let noPermToken = "";

const auth = (token: string) => ({
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
});

async function cleanup(): Promise<void> {
    await prisma.unit.deleteMany({ where: { name: { startsWith: PREFIX } } });
}

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID,
        role: "superadmin",
        perms: ALL_PERMS,
        is_system: true,
        email: "unit-route-super@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms: [],
        is_system: false,
        email: "unit-route-staff@test.local",
    });
    await cleanup();
});

afterAll(cleanup);

describe("master unit routes", () => {
    test("requires the unit read permission", async () => {
        const response = await app.request("/api/app/master/unit", {
            headers: auth(noPermToken),
        });

        expect(response.status).toBe(403);
    });

    test("supports authorized create, list, detail, update, and delete", async () => {
        const createResponse = await app.request("/api/app/master/unit", {
            method: "POST",
            headers: auth(superToken),
            body: JSON.stringify({ name: `${PREFIX} Kilogram` }),
        });
        expect(createResponse.status).toBe(201);
        const createdBody = (await createResponse.json()) as {
            data: { id: number; name: string; slug: string };
        };

        const listResponse = await app.request(
            "/api/app/master/unit?search=UNIT-ROUTE-&sortBy=name&sortOrder=asc",
            { headers: auth(superToken) },
        );
        expect(listResponse.status).toBe(200);

        const detailResponse = await app.request(
            `/api/app/master/unit/${createdBody.data.id}`,
            { headers: auth(superToken) },
        );
        expect(detailResponse.status).toBe(200);

        const updateResponse = await app.request(
            `/api/app/master/unit/${createdBody.data.id}`,
            {
                method: "PUT",
                headers: auth(superToken),
                body: JSON.stringify({ name: `${PREFIX} Gram` }),
            },
        );
        expect(updateResponse.status).toBe(200);

        const deleteResponse = await app.request(
            `/api/app/master/unit/${createdBody.data.id}`,
            { method: "DELETE", headers: auth(superToken) },
        );
        expect(deleteResponse.status).toBe(200);
    });

    test("supports authorized bulk delete and rejects it without delete permission", async () => {
        const first = await prisma.unit.create({
            data: { name: `${PREFIX} Bulk One`, slug: `${PREFIX.toLowerCase()}bulk-one` },
        });
        const second = await prisma.unit.create({
            data: { name: `${PREFIX} Bulk Two`, slug: `${PREFIX.toLowerCase()}bulk-two` },
        });

        const response = await app.request("/api/app/master/unit/bulk", {
            method: "DELETE",
            headers: auth(superToken),
            body: JSON.stringify({ ids: [first.id, second.id] }),
        });
        expect(response.status).toBe(200);

        const forbiddenResponse = await app.request("/api/app/master/unit/bulk", {
            method: "DELETE",
            headers: auth(noPermToken),
            body: JSON.stringify({ ids: [first.id] }),
        });
        expect(forbiddenResponse.status).toBe(403);
    });

    test("rejects invalid unit input before the service", async () => {
        const response = await app.request("/api/app/master/unit", {
            method: "POST",
            headers: auth(superToken),
            body: JSON.stringify({ name: "" }),
        });

        expect(response.status).toBe(422);
    });
});
