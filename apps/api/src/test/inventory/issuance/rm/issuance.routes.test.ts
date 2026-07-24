import { afterAll, beforeAll, describe, test, expect } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { getAllPermissions } from "../../../../lib/permissions.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../../../test/setup.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const BASE = "/api/app/inventory/issuance/rm";

let superToken: string;
let noPermToken: string;
let readToken: string;
let writeToken: string;

async function cleanup() {
    await prisma.rMIssuance.deleteMany({ where: { rm: { slug: { startsWith: "rt-rm-iss-" } } } });
    await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: "rt-rm-iss-" } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: "RT-RM-ISS-" } } });
}

async function createFixtures() {
    const cat = await prisma.rawMatCategories.upsert({
        where: { slug: "rt-rm-iss-cat" },
        update: {},
        create: { slug: "rt-rm-iss-cat", name: "RT RM Iss Cat" },
    });
    const unit = await prisma.unit.upsert({
        where: { slug: "pcs" },
        update: {},
        create: { slug: "pcs", name: "PCS" },
    });
    const rm = await prisma.rawMaterial.create({
        data: {
            slug: "rt-rm-iss-01", barcode: "RT-RM-ISS-01",
            name: "RT RM Issuance", is_can_forecast: true,
            raw_mat_categories_id: cat.id, unit_id: unit.id,
            updated_by: "test",
        },
    });
    const ch = await prisma.issuanceChannel.create({
        data: { code: "RT-RM-ISS-CH", name: "RT RM Iss Ch", created_by: "test", updated_by: "test" },
    });
    return { rm, ch };
}

const json = (token: string) => ({
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
});

const current = { year: 2026, month: 7 };
const body = (ch: { code: string }) => ({
    rm_slug: "rt-rm-iss-01", ...current, channels: [{ channel_code: ch.code, qty: 10 }],
});

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin",
        perms: ALL_PERMS, is_system: true, email: "super@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff",
        perms: [], is_system: false, email: "staff@test.local",
    });
    readToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff",
        perms: ["inventory:rm-issuance:read"], is_system: false, email: "staff@test.local",
    });
    writeToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff",
        perms: ["inventory:rm-issuance:write", "inventory:rm-issuance:read"], is_system: false, email: "staff@test.local",
    });
});

afterAll(cleanup);

describe("RM Issuance routes", () => {
    test("GET / requires auth", async () => {
        const res = await app.request(BASE, { method: "GET" });
        expect(res.status).toBe(401);
    });

    test("GET / with exact read permission → 200", async () => {
        const res = await app.request(BASE, { headers: json(readToken) });
        expect(res.status).toBe(200);
    });

    test("GET / with no perm → 403", async () => {
        const res = await app.request(BASE, { headers: json(noPermToken) });
        expect(res.status).toBe(403);
    });

    test("PUT / with exact write permission → 200", async () => {
        const { rm, ch } = await createFixtures();
        const res = await app.request(BASE, {
            method: "PUT", headers: json(writeToken),
            body: JSON.stringify(body(ch)),
        });
        expect(res.status).toBe(200);
        await cleanup();
    });

    test("PUT / without write → 403", async () => {
        const res = await app.request(BASE, {
            method: "PUT", headers: json(readToken),
            body: JSON.stringify(body({ code: "X" })),
        });
        expect(res.status).toBe(403);
    });

    test("PUT / unknown RM → 404", async () => {
        const res = await app.request(BASE, {
            method: "PUT", headers: json(superToken),
            body: JSON.stringify({ rm_slug: "no-rm", ...current, channels: [{ channel_code: "X", qty: 1 }] }),
        });
        expect(res.status).toBe(404);
    });

    test("PUT / locked period → 409", async () => {
        const { rm, ch } = await createFixtures();
        await prisma.rMIssuance.create({
            data: { rm_id: rm.id, channel_id: ch.id, ...current, qty: 5, locked_at: new Date(), locked_by: "test", created_by: "test" },
        });
        await prisma.rMIssuance.updateMany({ where: { rm_id: rm.id }, data: { locked_at: new Date(), locked_by: "test" } });
        const res = await app.request(BASE, {
            method: "PUT", headers: json(superToken),
            body: JSON.stringify(body(ch)),
        });
        expect(res.status).toBe(409);
        await cleanup();
    });

    test("GET /rekap returns data → 200", async () => {
        const { rm, ch } = await createFixtures();
        await prisma.rMIssuance.create({
            data: { rm_id: rm.id, channel_id: ch.id, ...current, qty: 12.5, created_by: "test" },
        });
        const res = await app.request(`${BASE}/rekap?year=${current.year}&month=${current.month}`, {
            headers: json(superToken),
        });
        expect(res.status).toBe(200);
        await cleanup();
    });

    test("old FG path returns 404", async () => {
        const res = await app.request("/api/app/inventory/fg/issuance", { headers: json(superToken) });
        expect(res.status).toBe(404);
    });
});
