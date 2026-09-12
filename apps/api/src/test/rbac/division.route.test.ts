import { describe, test, expect, beforeAll } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const PREFIX = `rdtst-${Date.now()}`;
let superToken: string;
let noPermToken: string;
let positionManagerToken: string;

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS, is_system: true, email: "superadmin@test.local" });
    noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "staff@test.local" });
    positionManagerToken = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "position-manager",
        perms: ["system:position:manage"],
        is_system: false,
        email: "staff@test.local",
    });
});

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const json = { "Content-Type": "application/json" };

describe("POST /api/app/rbac/divisions", () => {
    test("201 creates division with server-generated slug", async () => {
        const name = `${PREFIX} Route Test Div`;
        const res = await app.request("/api/app/rbac/divisions", {
            method: "POST",
            headers: { ...auth(superToken), ...json },
            body: JSON.stringify({ name }),
        });
        expect(res.status).toBe(201);
        const body = (await res.json()) as { data: { id: string; slug: string } };
        expect(body.data.slug).toBe(`${PREFIX}-route-test-div`);
        await prisma.division.delete({ where: { id: body.data.id } });
    });

    test("ignores client-supplied slug in body", async () => {
        const name = `${PREFIX} Ignore Slug`;
        const res = await app.request("/api/app/rbac/divisions", {
            method: "POST",
            headers: { ...auth(superToken), ...json },
            body: JSON.stringify({ name, slug: "client-slug-should-be-ignored" }),
        });
        expect(res.status).toBe(201);
        const body = (await res.json()) as { data: { id: string; slug: string } };
        expect(body.data.slug).toBe(`${PREFIX}-ignore-slug`);
        expect(body.data.slug).not.toBe("client-slug-should-be-ignored");
        await prisma.division.delete({ where: { id: body.data.id } });
    });

    test("409 on duplicate name", async () => {
        const name = `${PREFIX} Dup`;
        await prisma.division.create({ data: { name, slug: `${PREFIX}-dup-seed` } });
        const res = await app.request("/api/app/rbac/divisions", {
            method: "POST",
            headers: { ...auth(superToken), ...json },
            body: JSON.stringify({ name }),
        });
        expect(res.status).toBe(409);
        await prisma.division.deleteMany({ where: { name } });
    });
});

describe("GET /api/app/rbac/divisions", () => {
    test("200 returns paginated list", async () => {
        const res = await app.request("/api/app/rbac/divisions", { headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { items: unknown[]; total: number } };
        expect(body.data).toHaveProperty("items");
        expect(body.data).toHaveProperty("total");
    });

    test("401 without token", async () => {
        const res = await app.request("/api/app/rbac/divisions");
        expect(res.status).toBe(401);
    });

    test("403 without permission", async () => {
        const res = await app.request("/api/app/rbac/divisions", { headers: auth(noPermToken) });
        expect(res.status).toBe(403);
    });

    test("200 with Position management permission only", async () => {
        const res = await app.request("/api/app/rbac/divisions", {
            headers: auth(positionManagerToken),
        });
        expect(res.status).toBe(200);
    });

    test("403 on Division mutation with Position management permission only", async () => {
        const res = await app.request("/api/app/rbac/divisions", {
            method: "POST",
            headers: { ...auth(positionManagerToken), ...json },
            body: JSON.stringify({ name: `${PREFIX} Forbidden Mutation` }),
        });
        expect(res.status).toBe(403);
    });
});
