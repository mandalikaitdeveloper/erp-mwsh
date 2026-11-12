import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import prisma from "../../../../config/prisma.js";
import app from "../../../../app.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import * as issuanceService from "../../../../modules/application/inventory/issuance/fg/issuance.service.js";
import { TEST_STAFF_ID } from "../../../setup.js";

const ACTOR = "issuance.lock@test.local";
let fgSlug: string;
let fgId: string;
let firstCode: string;
let secondCode: string;
let firstId: number;
let secondId: number;
let lockToken: string;
let noPermToken: string;
// The latest closed period: issuance accepts no later month.
const { year, month } = latestClosedPeriod();

async function cleanup() {
    await prisma.fGIssuance.deleteMany({ where: { fg: { slug: "iss-lock-fg" } } });
    await prisma.finishGood.deleteMany({ where: { slug: "iss-lock-fg" } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: "ISS_LOCK_" } } });
}

async function seedRows() {
    await prisma.fGIssuance.deleteMany({ where: { fg_id: fgId } });
    await prisma.fGIssuance.createMany({
        data: [
            { fg_id: fgId, channel_id: firstId, year, month, qty: 10, created_by: ACTOR, updated_by: ACTOR },
            { fg_id: fgId, channel_id: secondId, year, month, qty: 20, created_by: ACTOR, updated_by: ACTOR },
        ],
    });
}

beforeAll(async () => {
    await cleanup();
    const fg = await prisma.finishGood.create({
        data: { code: "ISS-LOCK-FG", slug: "iss-lock-fg", name: "Issuance Lock FG", updated_by: ACTOR },
    });
    const first = await prisma.issuanceChannel.create({
        data: { code: "ISS_LOCK_A", name: "Lock A", created_by: ACTOR, updated_by: ACTOR },
    });
    const second = await prisma.issuanceChannel.create({
        data: { code: "ISS_LOCK_B", name: "Lock B", created_by: ACTOR, updated_by: ACTOR },
    });
    fgSlug = fg.slug;
    fgId = fg.id;
    firstCode = first.code;
    secondCode = second.code;
    firstId = first.id;
    secondId = second.id;
    lockToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", perms: ["inventory:fg-issuance:lock"],
        is_system: false, email: ACTOR,
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: ACTOR,
    });
});
afterAll(cleanup);

describe("issuance lock service", () => {
    test("locks one row", async () => {
        await seedRows();
        const result = await issuanceService.lock({ fg_slug: fgSlug, year, month, channel_code: firstCode, action: "lock" }, ACTOR);
        const rows = await prisma.fGIssuance.findMany({ where: { fg_id: fgId, year, month } });
        expect(result.affected).toBe(1);
        expect(rows.find((row) => row.channel_id === firstId)?.locked_by).toBe(ACTOR);
        expect(rows.find((row) => row.channel_id === secondId)?.locked_at).toBeNull();
    });

    test("locks and unlocks period-wide", async () => {
        await seedRows();
        expect((await issuanceService.lock({ fg_slug: fgSlug, year, month, action: "lock" }, ACTOR)).affected).toBe(2);
        expect((await issuanceService.lock({ fg_slug: fgSlug, year, month, action: "unlock" }, ACTOR)).affected).toBe(2);
        expect(await prisma.fGIssuance.count({ where: { fg_id: fgId, locked_at: { not: null } } })).toBe(0);
    });

    test("returns zero when period has no rows", async () => {
        expect((await issuanceService.lock({ fg_slug: fgSlug, year: 2020, month: 1, action: "lock" }, ACTOR)).affected).toBe(0);
    });

    test("rejects lock and unlock for the current month and later", async () => {
        const index = year * 12 + month;
        const notClosed = [index + 1, index + 2].map((value) => ({ year: Math.floor((value - 1) / 12), month: ((value - 1) % 12) + 1 }));

        for (const period of notClosed) {
            for (const action of ["lock", "unlock"] as const) {
                await expect(issuanceService.lock({ fg_slug: fgSlug, ...period, action }, ACTOR))
                    .rejects.toMatchObject({ statusCode: 400, code: "PERIOD_NOT_CLOSED" });
            }
        }
    });

});

const BASE = "/api/app/inventory/issuance/fg";
const auth = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });

describe("issuance lock routes", () => {
    test("POST /lock requires authentication and lock permission", async () => {
        const body = JSON.stringify({ fg_slug: fgSlug, year, month, action: "lock" });
        expect((await app.request(`${BASE}/lock`, { method: "POST", headers: { "Content-Type": "application/json" }, body })).status).toBe(401);
        expect((await app.request(`${BASE}/lock`, { method: "POST", headers: auth(noPermToken), body })).status).toBe(403);
    });

    test("POST /lock rejects an empty channel code", async () => {
        await seedRows();
        const response = await app.request(`${BASE}/lock`, {
            method: "POST",
            headers: auth(lockToken),
            body: JSON.stringify({ fg_slug: fgSlug, year, month, channel_code: "", action: "lock" }),
        });
        expect(response.status).toBe(400);
        expect(await prisma.fGIssuance.count({ where: { fg_id: fgId, locked_at: { not: null } } })).toBe(0);
    });

    test("POST /lock locks period-wide when channel code is omitted", async () => {
        await seedRows();
        const response = await app.request(`${BASE}/lock`, {
            method: "POST",
            headers: auth(lockToken),
            body: JSON.stringify({ fg_slug: fgSlug, year, month, action: "lock" }),
        });

        expect(response.status).toBe(200);
        expect((await response.json()).data.affected).toBe(2);
        expect(await prisma.fGIssuance.count({
            where: { fg_id: fgId, year, month, locked_at: { not: null } },
        })).toBe(2);
    });

    test("POST /lock locks and unlocks with exact permission", async () => {
        await seedRows();
        const lockResponse = await app.request(`${BASE}/lock`, {
            method: "POST",
            headers: auth(lockToken),
            body: JSON.stringify({ fg_slug: fgSlug, year, month, channel_code: firstCode, action: "lock" }),
        });
        expect(lockResponse.status).toBe(200);
        expect((await lockResponse.json()).data.affected).toBe(1);

        const unlockResponse = await app.request(`${BASE}/lock`, {
            method: "POST",
            headers: auth(lockToken),
            body: JSON.stringify({ fg_slug: fgSlug, year, month, channel_code: firstCode, action: "unlock" }),
        });
        expect(unlockResponse.status).toBe(200);
    });

});
