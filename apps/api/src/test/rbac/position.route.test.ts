import { afterAll, describe, test, expect, beforeAll } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const PREFIX = `rptst-${Date.now()}`;
const ACTOR_EMAIL = `${PREFIX}@test.local`;
let superToken: string;
let noPermToken: string;

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS, is_system: true, email: ACTOR_EMAIL });
    noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "staff@test.local" });
});

afterAll(async () => {
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR_EMAIL } });
    await prisma.position.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.division.deleteMany({ where: { slug: { startsWith: PREFIX } } });
});

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const json = { "Content-Type": "application/json" };

describe("GET /api/app/rbac/positions", () => {
    test("401 without token", async () => {
        const res = await app.request("/api/app/rbac/positions");
        expect(res.status).toBe(401);
    });

    test("403 without permission", async () => {
        const res = await app.request("/api/app/rbac/positions", { headers: auth(noPermToken) });
        expect(res.status).toBe(403);
    });
});

describe("POST /api/app/rbac/positions", () => {
    test("201 creates position with server-generated slug", async () => {
        const div = await prisma.division.create({
            data: { name: "PosRouteDiv", slug: `${PREFIX}-prd` },
        });
        const name = `${PREFIX} Test Position`;
        const res = await app.request("/api/app/rbac/positions", {
            method: "POST",
            headers: { ...auth(superToken), ...json },
            body: JSON.stringify({
                division_id: div.id,
                name,
                permissions: [],
            }),
        });
        expect(res.status).toBe(201);
        const body = (await res.json()) as { data: { id: string; slug: string } };
        expect(body.data.slug).toBe(`${PREFIX}-test-position`);
        await prisma.position.delete({ where: { id: body.data.id } });
        await prisma.division.delete({ where: { id: div.id } });
    });

    test("ignores client-supplied slug in body", async () => {
        const div = await prisma.division.create({
            data: { name: "PosIgnoreSlugDiv", slug: `${PREFIX}-pisd` },
        });
        const name = `${PREFIX} Ignore Slug Pos`;
        const res = await app.request("/api/app/rbac/positions", {
            method: "POST",
            headers: { ...auth(superToken), ...json },
            body: JSON.stringify({
                division_id: div.id,
                name,
                slug: "client-slug-should-be-ignored",
                permissions: [],
            }),
        });
        expect(res.status).toBe(201);
        const body = (await res.json()) as { data: { id: string; slug: string } };
        expect(body.data.slug).toBe(`${PREFIX}-ignore-slug-pos`);
        expect(body.data.slug).not.toBe("client-slug-should-be-ignored");
        await prisma.position.delete({ where: { id: body.data.id } });
        await prisma.division.delete({ where: { id: div.id } });
    });

    test("422 on invalid permission key at create", async () => {
        // Create must validate keys the same way PUT /:id/permissions does —
        // otherwise unknown/legacy keys enter the DB through the create path.
        const div = await prisma.division.create({
            data: { name: "PosBadPermDiv", slug: `${PREFIX}-pbpd` },
        });
        const res = await app.request("/api/app/rbac/positions", {
            method: "POST",
            headers: { ...auth(superToken), ...json },
            body: JSON.stringify({
                division_id: div.id,
                name: `${PREFIX} Bad Perm Pos`,
                permissions: ["inventory:view"],
            }),
        });
        expect(res.status).toBe(422);
        await prisma.division.delete({ where: { id: div.id } });
    });

    test("409 on duplicate name", async () => {
        const div = await prisma.division.create({
            data: { name: "PosDupDiv", slug: `${PREFIX}-pdd` },
        });
        const name = `${PREFIX} Dup Position`;
        await prisma.position.create({
            data: { division_id: div.id, name, slug: `${PREFIX}-dup-seed`, permissions: [] },
        });
        const res = await app.request("/api/app/rbac/positions", {
            method: "POST",
            headers: { ...auth(superToken), ...json },
            body: JSON.stringify({ division_id: div.id, name, permissions: [] }),
        });
        expect(res.status).toBe(409);
        await prisma.position.deleteMany({ where: { division_id: div.id } });
        await prisma.division.delete({ where: { id: div.id } });
    });

    test("404 for a missing Division", async () => {
        const res = await app.request("/api/app/rbac/positions", {
            method: "POST",
            headers: { ...auth(superToken), ...json },
            body: JSON.stringify({
                division_id: "11111111-1111-4111-8111-111111111111",
                name: `${PREFIX} Missing Division`,
                permissions: [],
            }),
        });
        expect(res.status).toBe(404);
    });

    test("404 for a hidden Division", async () => {
        const hidden = await prisma.division.create({
            data: {
                name: `${PREFIX} Hidden Division`,
                slug: `${PREFIX}-hidden-division`,
                deleted_at: new Date(),
            },
        });
        const res = await app.request("/api/app/rbac/positions", {
            method: "POST",
            headers: { ...auth(superToken), ...json },
            body: JSON.stringify({
                division_id: hidden.id,
                name: `${PREFIX} Hidden Target`,
                permissions: [],
            }),
        });
        expect(res.status).toBe(404);
    });

    test("strips is_system on create and update", async () => {
        const div = await prisma.division.create({
            data: { name: `${PREFIX} System Boundary Division`, slug: `${PREFIX}-system-boundary-div` },
        });
        const createRes = await app.request("/api/app/rbac/positions", {
            method: "POST",
            headers: { ...auth(superToken), ...json },
            body: JSON.stringify({
                division_id: div.id,
                name: `${PREFIX} System Boundary`,
                permissions: [],
                is_system: true,
            }),
        });
        expect(createRes.status).toBe(201);
        const createdBody = (await createRes.json()) as { data: { id: string; is_system: boolean } };
        expect(createdBody.data.is_system).toBe(false);
        expect(
            (await prisma.position.findUniqueOrThrow({ where: { id: createdBody.data.id } })).is_system,
        ).toBe(false);

        const updateRes = await app.request(`/api/app/rbac/positions/${createdBody.data.id}`, {
            method: "PATCH",
            headers: { ...auth(superToken), ...json },
            body: JSON.stringify({ is_system: true }),
        });
        expect(updateRes.status).toBe(200);
        const updatedBody = (await updateRes.json()) as { data: { is_system: boolean } };
        expect(updatedBody.data.is_system).toBe(false);
        expect(
            (await prisma.position.findUniqueOrThrow({ where: { id: createdBody.data.id } })).is_system,
        ).toBe(false);
    });
});

describe("PATCH /api/app/rbac/positions/:id", () => {
    test("404 moving a Position to a hidden Division keeps its original Division", async () => {
        const originalDivision = await prisma.division.create({
            data: {
                name: `${PREFIX} Original Update Division`,
                slug: `${PREFIX}-original-update-division`,
            },
        });
        const hiddenDivision = await prisma.division.create({
            data: {
                name: `${PREFIX} Hidden Route Update Division`,
                slug: `${PREFIX}-hidden-route-update-division`,
                deleted_at: new Date(),
            },
        });
        const position = await prisma.position.create({
            data: {
                division_id: originalDivision.id,
                name: `${PREFIX} Hidden Move Route`,
                slug: `${PREFIX}-hidden-move-route`,
                permissions: [],
            },
        });

        const res = await app.request(`/api/app/rbac/positions/${position.id}`, {
            method: "PATCH",
            headers: { ...auth(superToken), ...json },
            body: JSON.stringify({ division_id: hiddenDivision.id }),
        });
        expect(res.status).toBe(404);

        const persisted = await prisma.position.findUniqueOrThrow({
            where: { id: position.id },
            select: { division_id: true },
        });
        expect(persisted.division_id).toBe(originalDivision.id);
    });
});

describe("PUT /api/app/rbac/positions/:id/permissions", () => {
    test("200 replaces permissions", async () => {
        const div = await prisma.division.create({
            data: { name: "PermRouteDiv", slug: `${PREFIX}-prd2` },
        });
        const pos = await prisma.position.create({
            data: { division_id: div.id, name: "PP", slug: `${PREFIX}-pp`, permissions: [] },
        });
        const res = await app.request(`/api/app/rbac/positions/${pos.id}/permissions`, {
            method: "PUT",
            headers: { ...auth(superToken), ...json },
            body: JSON.stringify({ permissions: ["system:division:manage"] }),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { permissions: string[] } };
        expect(body.data.permissions).toContain("system:division:manage");
        await prisma.position.delete({ where: { id: pos.id } });
        await prisma.division.delete({ where: { id: div.id } });
    });

    test("422 on invalid permission key", async () => {
        const div = await prisma.division.create({
            data: { name: "BadPermDiv", slug: `${PREFIX}-bpd` },
        });
        const pos = await prisma.position.create({
            data: { division_id: div.id, name: "BP", slug: `${PREFIX}-bp`, permissions: [] },
        });
        const res = await app.request(`/api/app/rbac/positions/${pos.id}/permissions`, {
            method: "PUT",
            headers: { ...auth(superToken), ...json },
            body: JSON.stringify({ permissions: ["invalid:key:xxx"] }),
        });
        expect(res.status).toBe(422);
        await prisma.position.delete({ where: { id: pos.id } });
        await prisma.division.delete({ where: { id: div.id } });
    });
});
