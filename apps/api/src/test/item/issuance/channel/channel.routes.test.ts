import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { getAllPermissions } from "../../../../lib/permissions.js";
import { createChannelItem, cleanupChannelItems } from "./channel-item.fixture.js";
import { ResponseIssuanceChannelSchema } from "../../../../modules/application/item/issuance/channel/channel.schema.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../../../test/setup.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);

let superToken: string;
let noPermToken: string;
let readOnlyToken: string;
let rmReadOnlyToken: string;
let manageOnlyToken: string;

async function cleanup() {
    const names = ["RT-CH-SALURAN-1", "RT-CH-SALURAN-2", "RT-CH-UPDATE", "RT-CH-DELETE"];
    const channels = await prisma.issuanceChannel.findMany({
        where: { name: { in: names } },
        select: { id: true },
    });
    if (channels.length > 0) {
        const ids = channels.map((c) => c.id);
        await prisma.itemIssuance.deleteMany({ where: { channel_id: { in: ids } } });
    }
    await cleanupChannelItems("RT-FG-ISSUE");
    if (channels.length > 0) {
        await prisma.issuanceChannel.deleteMany({ where: { id: { in: channels.map((c) => c.id) } } });
    }
}

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin",
        perms: ALL_PERMS, is_system: true, email: "superadmin@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff",
        perms: [], is_system: false, email: "staff@test.local",
    });
    readOnlyToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff",
        perms: ["item:fg-issuance:read"], is_system: false, email: "reader@test.local",
    });
    rmReadOnlyToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff",
        perms: ["item:rm-issuance:read"], is_system: false, email: "rm-reader@test.local",
    });
    manageOnlyToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff",
        perms: ["inventory:issuance-channel:manage"], is_system: false, email: "manager@test.local",
    });
    await cleanup();
});
afterAll(cleanup);

const BASE = "/api/app/item/issuance/channels";
const OLD_BASE = "/api/app/inventory/issuance/channels";
const auth = (t: string) => ({ Authorization: `Bearer ${t}`, "Content-Type": "application/json" });

describe("Item Issuance Channel routes", () => {
    test("GET / without a token → 401", async () => {
        const res = await app.request(BASE);
        expect(res.status).toBe(401);
    });

    test("the old inventory path is gone → 404", async () => {
        const res = await app.request(OLD_BASE, { headers: auth(manageOnlyToken) });
        expect(res.status).toBe(404);
    });

    test("GET / with a legacy inventory read key only → 403", async () => {
        const legacyToken = await encryptAccess({
            sub: TEST_STAFF_ID, role: "staff",
            perms: ["inventory:fg-issuance:read", "inventory:rm-issuance:read"], is_system: false, email: "legacy@test.local",
        });
        const res = await app.request(BASE, { headers: auth(legacyToken) });
        expect(res.status).toBe(403);
    });

    test("GET / without perm → 403", async () => {
        const res = await app.request(BASE, { headers: auth(noPermToken) });
        expect(res.status).toBe(403);
    });

    test("GET / with read-only perm (no manage) → 200", async () => {
        const res = await app.request(BASE, { headers: auth(readOnlyToken) });
        expect(res.status).toBe(200);
    });

    test("GET / with RM read-only perm (no manage) → 200", async () => {
        const res = await app.request(BASE, { headers: auth(rmReadOnlyToken) });
        expect(res.status).toBe(200);
    });

    test("GET / with manage-only perm (no read) → 200", async () => {
        const res = await app.request(BASE, { headers: auth(manageOnlyToken) });
        expect(res.status).toBe(200);
    });

    test("POST / with read-only perm (no manage) → 403", async () => {
        const res = await app.request(BASE, {
            method: "POST",
            headers: auth(readOnlyToken),
            body: JSON.stringify({ code: "RT-CH-DENIED", name: "RT-CH-DENIED" }),
        });
        expect(res.status).toBe(403);
    });

    test("PATCH /:id with read-only perm (no manage) → 403 and the row stays", async () => {
        const created = await prisma.issuanceChannel.create({ data: { code: "RT-CH-DENIED-PATCH", name: "RT-CH-SALURAN-1", created_by: "test" } });
        try {
            const res = await app.request(`${BASE}/${created.id}`, {
                method: "PATCH",
                headers: auth(readOnlyToken),
                body: JSON.stringify({ name: "RT-CH-UPDATE" }),
            });
            expect(res.status).toBe(403);
            expect((await prisma.issuanceChannel.findUniqueOrThrow({ where: { id: created.id } })).name).toBe("RT-CH-SALURAN-1");
        } finally {
            await prisma.issuanceChannel.deleteMany({ where: { id: created.id } });
        }
    });

    test("DELETE /:id with read-only perm (no manage) → 403 and the row stays", async () => {
        const created = await prisma.issuanceChannel.create({ data: { code: "RT-CH-DENIED-DELETE", name: "RT-CH-SALURAN-1", created_by: "test" } });
        try {
            const res = await app.request(`${BASE}/${created.id}`, { method: "DELETE", headers: auth(readOnlyToken) });
            expect(res.status).toBe(403);
            expect(await prisma.issuanceChannel.count({ where: { id: created.id } })).toBe(1);
        } finally {
            await prisma.issuanceChannel.deleteMany({ where: { id: created.id } });
        }
    });

    test("POST / creates → 201 and valid Response shape", async () => {
        const res = await app.request(BASE, {
            method: "POST",
            headers: auth(superToken),
            body: JSON.stringify({ code: "RT-CH-001", name: "RT-CH-SALURAN-1" }),
        });
        expect(res.status).toBe(201);
        const body = await res.json();
        expect(ResponseIssuanceChannelSchema.safeParse(body.data).success).toBe(true);
        expect(body.data.code).toBe("RT-CH-001");
        expect(body.data.is_active).toBe(true);
    });

    test("POST / duplicate code → 400", async () => {
        const res = await app.request(BASE, {
            method: "POST",
            headers: auth(superToken),
            body: JSON.stringify({ code: "RT-CH-001", name: "RT-CH-SALURAN-2" }),
        });
        expect(res.status).toBe(400);
    });

    test("GET / lists → 200 with paginated response", async () => {
        const res = await app.request(BASE, { headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(Array.isArray(body.data.items)).toBe(true);
        expect(body.data.items.length).toBeGreaterThanOrEqual(1);
    });

    test("GET / supports page and take", async () => {
        const res = await app.request(`${BASE}?page=2&take=1`, { headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.page).toBe(2);
        expect(body.data.take).toBe(1);
        expect(body.data.items.length).toBeLessThanOrEqual(1);
    });

    test("GET /:id detail → 200", async () => {
        const ch = await prisma.issuanceChannel.findFirstOrThrow({ where: { code: "RT-CH-001" } });
        const res = await app.request(`${BASE}/${ch.id}`, { headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(ResponseIssuanceChannelSchema.safeParse(body.data).success).toBe(true);
    });

    test("GET /:id unknown → 404", async () => {
        const res = await app.request(`${BASE}/999999`, { headers: auth(superToken) });
        expect(res.status).toBe(404);
    });

    test("GET /:id with read-only perm (no manage) → 200", async () => {
        const ch = await prisma.issuanceChannel.findFirstOrThrow({ where: { code: "RT-CH-001" } });
        const res = await app.request(`${BASE}/${ch.id}`, { headers: auth(readOnlyToken) });
        expect(res.status).toBe(200);
    });

    test("PATCH /:id updates name → 200", async () => {
        const ch = await prisma.issuanceChannel.findFirstOrThrow({ where: { code: "RT-CH-001" } });
        const res = await app.request(`${BASE}/${ch.id}`, {
            method: "PATCH",
            headers: auth(superToken),
            body: JSON.stringify({ name: "RT-CH-UPDATE" }),
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.name).toBe("RT-CH-UPDATE");
    });

    test("PATCH /:id rejects code changes", async () => {
        const ch = await prisma.issuanceChannel.findFirstOrThrow({ where: { code: "RT-CH-001" } });
        const res = await app.request(`${BASE}/${ch.id}`, {
            method: "PATCH",
            headers: auth(superToken),
            body: JSON.stringify({ code: "RT-CH-CHANGED" }),
        });
        expect(res.status).toBe(400);
        expect((await prisma.issuanceChannel.findUniqueOrThrow({ where: { id: ch.id } })).code).toBe("RT-CH-001");
    });

    test("PATCH /:id toggle is_active → 200", async () => {
        const ch = await prisma.issuanceChannel.findFirstOrThrow({ where: { code: "RT-CH-001" } });
        const res = await app.request(`${BASE}/${ch.id}`, {
            method: "PATCH",
            headers: auth(superToken),
            body: JSON.stringify({ is_active: false }),
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.is_active).toBe(false);
    });

    test("GET /?is_active=false filters → 200", async () => {
        const res = await app.request(`${BASE}?is_active=false`, { headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = await res.json();
        for (const item of body.data.items) {
            expect(item.is_active).toBe(false);
        }
    });

    test("DELETE /:id hard-deletes → 200", async () => {
        const ch = await prisma.issuanceChannel.create({
            data: {
                code: "RT-CH-DEL",
                name: "RT-CH-DELETE",
                created_by: "test",
                updated_by: "test",
            },
        });
        const res = await app.request(`${BASE}/${ch.id}`, {
            method: "DELETE",
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.deleted).toBe(true);
    });

    test("DELETE /:id with issuances → 409 CHANNEL_HAS_ISSUANCES", async () => {
        const ch = await prisma.issuanceChannel.findFirstOrThrow({ where: { code: "RT-CH-001" } });
        const fg = await createChannelItem("RT-FG-ISSUE", "FG");
        await prisma.itemIssuance.create({
            data: {
                item_id: fg.id,
                item_type: fg.type,
                channel_id: ch.id,
                year: 2026,
                month: 7,
                qty: 10,
                created_by: "test",
            },
        });
        const res = await app.request(`${BASE}/${ch.id}`, {
            method: "DELETE",
            headers: auth(superToken),
        });
        expect(res.status).toBe(409);
        const body = await res.json();
        expect(body.error).toBe("ConflictError");
        expect(body.message).toBe("Channel tidak dapat dihapus karena masih memiliki data pengeluaran");
    });
});
