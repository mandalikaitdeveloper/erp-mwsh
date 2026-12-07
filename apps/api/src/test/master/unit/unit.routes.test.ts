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
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.unitConversionLevel.deleteMany({ where: { conversion: { name: { startsWith: PREFIX } } } });
    await prisma.unitConversion.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { slug: { startsWith: PREFIX.toLowerCase() } } });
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
    test("lets an active account without a permission read the unit list (S01 global lookup read)", async () => {
        await prisma.unit.create({ data: { name: `${PREFIX} Liter`, slug: `${PREFIX.toLowerCase()}liter` } });

        const response = await app.request("/api/app/master/unit?search=UNIT-ROUTE-", {
            headers: auth(noPermToken),
        });

        expect(response.status).toBe(200);
        const body = (await response.json()) as { data: { items: { name: string }[] } };
        expect(body.data.items.map(({ name }) => name)).toContain(`${PREFIX} Liter`);
    });

    test("requires a token on every unit endpoint", async () => {
        const unit = await prisma.unit.create({ data: { name: `${PREFIX} Meter`, slug: `${PREFIX.toLowerCase()}meter` } });
        const endpoints = [
            { method: "GET", path: "/api/app/master/unit" },
            { method: "POST", path: "/api/app/master/unit", body: { name: `${PREFIX} Anonymous` } },
            { method: "GET", path: `/api/app/master/unit/${unit.id}` },
            { method: "PUT", path: `/api/app/master/unit/${unit.id}`, body: { name: `${PREFIX} Renamed` } },
            { method: "DELETE", path: "/api/app/master/unit/bulk", body: { ids: [unit.id] } },
            { method: "DELETE", path: `/api/app/master/unit/${unit.id}` },
        ];

        const statuses = await Promise.all(endpoints.map(async ({ method, path, body }) => {
            const response = await app.request(path, {
                method,
                headers: { "Content-Type": "application/json" },
                body: body ? JSON.stringify(body) : undefined,
            });
            return `${method} ${path} ${response.status}`;
        }));

        expect(statuses).toEqual(endpoints.map(({ method, path }) => `${method} ${path} 401`));
        expect(await prisma.unit.findUnique({ where: { id: unit.id } })).toMatchObject({ name: `${PREFIX} Meter` });
    });

    test("keeps the unit permissions on detail, create, update, and delete", async () => {
        const unit = await prisma.unit.create({ data: { name: `${PREFIX} Box`, slug: `${PREFIX.toLowerCase()}box` } });
        const endpoints = [
            { method: "GET", path: `/api/app/master/unit/${unit.id}` },
            { method: "POST", path: "/api/app/master/unit", body: { name: `${PREFIX} Forbidden` } },
            { method: "PUT", path: `/api/app/master/unit/${unit.id}`, body: { name: `${PREFIX} Renamed` } },
            { method: "DELETE", path: `/api/app/master/unit/${unit.id}` },
        ];

        const statuses = await Promise.all(endpoints.map(async ({ method, path, body }) => {
            const response = await app.request(path, {
                method,
                headers: auth(noPermToken),
                body: body ? JSON.stringify(body) : undefined,
            });
            return `${method} ${path} ${response.status}`;
        }));

        expect(statuses).toEqual(endpoints.map(({ method, path }) => `${method} ${path} 403`));
        expect(await prisma.unit.findUnique({ where: { id: unit.id } })).toMatchObject({ name: `${PREFIX} Box` });
        expect(await prisma.unit.count({ where: { name: `${PREFIX} Forbidden` } })).toBe(0);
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

    test("AC3: answers 409 UNIT_NAME_TAKEN with a name detail for a look-alike unit", async () => {
        await prisma.unit.create({ data: { name: `${PREFIX}Ton`, slug: `${PREFIX.toLowerCase()}ton` } });

        const response = await app.request("/api/app/master/unit", {
            method: "POST",
            headers: auth(superToken),
            body: JSON.stringify({ name: ` ${PREFIX}ton ` }),
        });

        expect(response.status).toBe(409);
        const body = (await response.json()) as {
            code: string;
            details: { path: string[]; message: string }[];
        };
        expect(body.code).toBe("UNIT_NAME_TAKEN");
        expect(body.details[0]?.path).toEqual(["name"]);
    });

    test("AC16: answers 409, never 500, when an item uses the unit", async () => {
        const unit = await prisma.unit.create({ data: { name: `${PREFIX} Roll`, slug: `${PREFIX.toLowerCase()}roll` } });
        const category = await prisma.itemCategory.create({
            data: { slug: `${PREFIX.toLowerCase()}cat`, name: `${PREFIX} Category` },
        });
        await prisma.item.create({
            data: { sku: `${PREFIX}RM-1`, type: "RM", name: `${PREFIX} Item`, category_id: category.id, unit_id: unit.id },
        });

        const single = await app.request(`/api/app/master/unit/${unit.id}`, { method: "DELETE", headers: auth(superToken) });
        const bulk = await app.request("/api/app/master/unit/bulk", {
            method: "DELETE",
            headers: auth(superToken),
            body: JSON.stringify({ ids: [unit.id] }),
        });

        expect(single.status).toBe(409);
        expect(bulk.status).toBe(409);
        expect(await prisma.unit.findUnique({ where: { id: unit.id } })).not.toBeNull();
    });

    test("AC16: answers 409 for a conversion level unit that no item uses", async () => {
        const base = await prisma.unit.create({ data: { name: `${PREFIX} Kg`, slug: `${PREFIX.toLowerCase()}kg` } });
        const pack = await prisma.unit.create({ data: { name: `${PREFIX} Pack`, slug: `${PREFIX.toLowerCase()}pack` } });
        await prisma.unitConversion.create({
            data: {
                name: `${PREFIX} Conversion`,
                base_unit_id: base.id,
                levels: { create: [{ parent_unit_id: base.id, child_unit_id: pack.id, parent_quantity: 5000, child_quantity: 150 }] },
            },
        });

        const packResponse = await app.request(`/api/app/master/unit/${pack.id}`, { method: "DELETE", headers: auth(superToken) });
        const baseResponse = await app.request(`/api/app/master/unit/${base.id}`, { method: "DELETE", headers: auth(superToken) });

        expect(packResponse.status).toBe(409);
        expect(baseResponse.status).toBe(409);
        expect(await prisma.unit.findUnique({ where: { id: pack.id } })).not.toBeNull();
    });
});
