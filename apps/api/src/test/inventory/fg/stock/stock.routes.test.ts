import { describe, test, expect, beforeAll, afterEach } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { getAllPermissions } from "../../../../lib/permissions.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../../setup.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const FG_READ_PERMS = ALL_PERMS.filter((p) => p !== "inventory:fg:write" && p !== "inventory:fg:delete" && p !== "inventory:fg-stock:write");

let superToken: string;
let noPermToken: string;
let readOnlyToken: string;

async function cleanup() {
    await prisma.stockMovement.deleteMany();
    await prisma.fGStock.deleteMany();
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "RT-STK-" } } });
}

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS,
        is_system: true, email: "superadmin@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", perms: [],
        is_system: false, email: "staff@test.local",
    });
    readOnlyToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: FG_READ_PERMS,
        is_system: false, email: "superadmin@test.local",
    });
});

afterEach(cleanup);

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ ...auth(t), "content-type": "application/json" });

describe("GET /api/app/inventory/fg/stock", () => {
    test("401 without token", async () => {
        expect((await app.request("/api/app/inventory/fg/stock")).status).toBe(401);
    });

    test("403 without inventory:fg-stock:read", async () => {
        const res = await app.request("/api/app/inventory/fg/stock", { headers: auth(noPermToken) });
        expect(res.status).toBe(403);
    });

    test("200 returns paginated list", async () => {
        const res = await app.request("/api/app/inventory/fg/stock", { headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = await res.json() as { data: { items: unknown[]; total: number; page: number; take: number } };
        expect(Array.isArray(body.data.items)).toBe(true);
        expect(typeof body.data.total).toBe("number");
        expect(body.data.page).toBe(1);
    });
});

describe("GET /api/app/inventory/fg/stock/summary", () => {
    test("200 returns summary", async () => {
        const res = await app.request("/api/app/inventory/fg/stock/summary", { headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = await res.json() as { data: { items: unknown[]; total: number; page: number; take: number } };
        expect(Array.isArray(body.data.items)).toBe(true);
        expect(typeof body.data.total).toBe("number");
    });
});

describe("POST /api/app/inventory/fg/stock/adjust", () => {
    let fgSlug: string;
    let whSlug: string;

    beforeAll(async () => {
        const fg = await prisma.finishGood.create({
            data: {
                code: "RT-STK-FG", slug: "rt-stk-fg", name: "Route Stock FG",
                category: { connectOrCreate: { where: { slug: "rt-stk-cat" }, create: { slug: "rt-stk-cat", name: "RT-StkCat" } } },
                size: { connectOrCreate: { where: { size: 77501 }, create: { size: 77501 } } },
                unit: { connectOrCreate: { where: { slug: "pcs" }, create: { slug: "pcs", name: "PCS" } } },
            },
        });
        fgSlug = fg.slug;
        const wh = await prisma.warehouse.upsert({
            where: { slug: "stkrt-wh-fg" },
            update: {},
            create: { slug: "stkrt-wh-fg", name: "STKRT WH FG", type: ["FINISH_GOODS"], updated_by: "superadmin@test.local" },
        });
        whSlug = wh.slug;
    });

    test("201 on successful adjust", async () => {
        const res = await app.request("/api/app/inventory/fg/stock/adjust", {
            method: "POST",
            headers: json(superToken),
            body: JSON.stringify({
                fg_slug: fgSlug,
                location_slug: whSlug,
                mode: "IN",
                qty: 20,
                reason: "Route test opening",
                idempotency_key: crypto.randomUUID(),
            }),
        });
        expect(res.status).toBe(201);
        const body = await res.json() as { data: { fg_code: string; qty: number } };
        expect(body.data.fg_code).toBe("RT-STK-FG");
        expect(body.data.qty).toBe(20);
    });

    test("403 without inventory:fg-stock:write", async () => {
        const res = await app.request("/api/app/inventory/fg/stock/adjust", {
            method: "POST",
            headers: json(readOnlyToken),
            body: JSON.stringify({ fg_slug: fgSlug, location_slug: whSlug, mode: "IN", qty: 1, reason: "Test", idempotency_key: crypto.randomUUID() }),
        });
        expect(res.status).toBe(403);
    });
});
