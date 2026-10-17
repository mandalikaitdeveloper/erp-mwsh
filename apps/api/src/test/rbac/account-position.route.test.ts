import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../setup.js";

const BASE = "/api/app/rbac/accounts";
const PREFIX = `raptst-${Date.now()}`;
const ACTOR_EMAIL = `${PREFIX}@test.local`;
const json = { "Content-Type": "application/json" };

let accountAssignToken: string;
let noPermToken: string;
let targetAccountId: string;
let validPositionId: string;
let systemToken: string;
let selfAssignToken: string;
let systemPositionId: string;
let protectedAccountId: string;
let revokeAccountId: string;
let systemTargetAccountId: string;

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
    accountAssignToken = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "account-manager",
        perms: ["system:account:assign"],
        is_system: false,
        email: ACTOR_EMAIL,
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms: [],
        is_system: false,
        email: "staff@test.local",
    });

    const division = await prisma.division.create({
        data: { name: `${PREFIX} Division`, slug: `${PREFIX}-division` },
    });
    const initialPosition = await prisma.position.create({
        data: {
            division_id: division.id,
            name: `${PREFIX} Initial Position`,
            slug: `${PREFIX}-initial-position`,
            permissions: [],
        },
    });
    const targetPosition = await prisma.position.create({
        data: {
            division_id: division.id,
            name: `${PREFIX} Target Position`,
            slug: `${PREFIX}-target-position`,
            permissions: [],
        },
    });
    validPositionId = targetPosition.id;
    const account = await prisma.account.create({
        data: {
            email: `${PREFIX}@test.local`,
            password: "dummy-not-used-in-token-tests",
            status: "ACTIVE",
            position_id: initialPosition.id,
        },
    });
    targetAccountId = account.id;

    const systemPosition = await prisma.position.create({
        data: {
            division_id: division.id,
            name: `${PREFIX} System Position`,
            slug: `${PREFIX}-system-position`,
            permissions: [],
            is_system: true,
        },
    });
    systemPositionId = systemPosition.id;

    const createAccount = async (suffix: string, positionId: string) =>
        (
            await prisma.account.create({
                data: {
                    email: `${PREFIX}-${suffix}@test.local`,
                    password: "dummy-not-used-in-token-tests",
                    status: "ACTIVE",
                    position_id: positionId,
                },
            })
        ).id;
    protectedAccountId = await createAccount("protected", systemPosition.id);
    revokeAccountId = await createAccount("revoke", initialPosition.id);
    systemTargetAccountId = await createAccount("system-target", initialPosition.id);

    await prisma.refreshToken.create({
        data: {
            jti: `${PREFIX}-jti`,
            family_id: PREFIX.slice(0, 32),
            account_id: revokeAccountId,
            expires_at: new Date(Date.now() + 60 * 60 * 1000),
        },
    });

    systemToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID,
        role: "superadmin",
        perms: [],
        is_system: true,
        email: ACTOR_EMAIL,
    });
    selfAssignToken = await encryptAccess({
        sub: targetAccountId,
        role: "account-manager",
        perms: ["system:account:assign"],
        is_system: false,
        email: ACTOR_EMAIL,
    });
});

afterAll(async () => {
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR_EMAIL } });
    await prisma.account.deleteMany({ where: { email: { startsWith: PREFIX } } });
    await prisma.position.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.division.deleteMany({ where: { slug: { startsWith: PREFIX } } });
});

describe("PATCH /api/app/rbac/accounts/:id/position", () => {
    test("422 for an invalid account id", async () => {
        const res = await app.request(`${BASE}/not-a-guid/position`, {
            method: "PATCH",
            headers: { ...auth(accountAssignToken), ...json },
            body: JSON.stringify({ position_id: validPositionId }),
        });
        expect(res.status).toBe(422);
    });

    test("401 without token", async () => {
        const res = await app.request(`${BASE}/${targetAccountId}/position`, {
            method: "PATCH",
            headers: json,
            body: JSON.stringify({ position_id: validPositionId }),
        });
        expect(res.status).toBe(401);
    });

    test("403 without account assignment permission", async () => {
        const res = await app.request(`${BASE}/${targetAccountId}/position`, {
            method: "PATCH",
            headers: { ...auth(noPermToken), ...json },
            body: JSON.stringify({ position_id: validPositionId }),
        });
        expect(res.status).toBe(403);
    });

    test("422 for an invalid JSON body", async () => {
        const res = await app.request(`${BASE}/${targetAccountId}/position`, {
            method: "PATCH",
            headers: { ...auth(accountAssignToken), ...json },
            body: JSON.stringify({ position_id: "not-a-guid" }),
        });
        expect(res.status).toBe(422);
    });

    test("404 for a missing Position", async () => {
        const res = await app.request(`${BASE}/${targetAccountId}/position`, {
            method: "PATCH",
            headers: { ...auth(accountAssignToken), ...json },
            body: JSON.stringify({ position_id: "11111111-1111-4111-8111-111111111111" }),
        });
        expect(res.status).toBe(404);
    });

    test("404 for a missing Account", async () => {
        const res = await app.request(`${BASE}/11111111-1111-4111-8111-111111111112/position`, {
            method: "PATCH",
            headers: { ...auth(accountAssignToken), ...json },
            body: JSON.stringify({ position_id: validPositionId }),
        });
        expect(res.status).toBe(404);
    });

    test("200 assigns the Position", async () => {
        const res = await app.request(`${BASE}/${targetAccountId}/position`, {
            method: "PATCH",
            headers: { ...auth(accountAssignToken), ...json },
            body: JSON.stringify({ position_id: validPositionId }),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as {
            data: { id: string; email: string; position_id: string };
        };
        expect(body.data).toEqual({
            id: targetAccountId,
            position_id: validPositionId,
            email: `${PREFIX}@test.local`,
        });
        expect(
            (await prisma.account.findUniqueOrThrow({ where: { id: targetAccountId } })).position_id,
        ).toBe(validPositionId);
    });
});

describe("PATCH /api/app/rbac/accounts/:id/position — protection (#108)", () => {
    const assign = (token: string, accountId: string, positionId: string) =>
        app.request(`${BASE}/${accountId}/position`, {
            method: "PATCH",
            headers: { ...auth(token), ...json },
            body: JSON.stringify({ position_id: positionId }),
        });

    test("403 when a non-system actor assigns a system Position", async () => {
        const res = await assign(accountAssignToken, systemTargetAccountId, systemPositionId);
        expect(res.status).toBe(403);
        expect(
            (await prisma.account.findUniqueOrThrow({ where: { id: systemTargetAccountId } })).position_id,
        ).not.toBe(systemPositionId);
    });

    test("403 when a non-system actor changes an account that holds a system Position", async () => {
        const res = await assign(accountAssignToken, protectedAccountId, validPositionId);
        expect(res.status).toBe(403);
        expect(
            (await prisma.account.findUniqueOrThrow({ where: { id: protectedAccountId } })).position_id,
        ).toBe(systemPositionId);
    });

    test("403 when the actor changes the own account", async () => {
        const res = await assign(selfAssignToken, targetAccountId, validPositionId);
        expect(res.status).toBe(403);
    });

    test("200 revokes the refresh tokens of the target account", async () => {
        const res = await assign(accountAssignToken, revokeAccountId, validPositionId);
        expect(res.status).toBe(200);
        const active = await prisma.refreshToken.count({
            where: { account_id: revokeAccountId, revoked_at: null },
        });
        expect(active).toBe(0);
    });

    test("200 when a system actor assigns a system Position", async () => {
        const res = await assign(systemToken, systemTargetAccountId, systemPositionId);
        expect(res.status).toBe(200);
        expect(
            (await prisma.account.findUniqueOrThrow({ where: { id: systemTargetAccountId } })).position_id,
        ).toBe(systemPositionId);
    });
});

describe("PATCH /api/app/rbac/accounts/:id/position — concurrent system assignment (#108 F1)", () => {
    test("403 when a system Position is committed while the request waits", async () => {
        const raceAccount = await prisma.account.create({
            data: {
                email: `${PREFIX}-race@test.local`,
                password: "dummy-not-used-in-token-tests",
                status: "ACTIVE",
                position_id: validPositionId,
            },
        });

        let request: Promise<Response> | undefined;
        await prisma.$transaction(async (tx) => {
            await tx.account.update({
                where: { id: raceAccount.id },
                data: { position_id: systemPositionId },
            });
            request = Promise.resolve(
                app.request(`${BASE}/${raceAccount.id}/position`, {
                    method: "PATCH",
                    headers: { ...auth(accountAssignToken), ...json },
                    body: JSON.stringify({ position_id: validPositionId }),
                }),
            );
            await new Promise((resolve) => setTimeout(resolve, 300));
        });

        const res = await request!;
        expect(res.status).toBe(403);
        expect(
            (await prisma.account.findUniqueOrThrow({ where: { id: raceAccount.id } })).position_id,
        ).toBe(systemPositionId);
    });
});
