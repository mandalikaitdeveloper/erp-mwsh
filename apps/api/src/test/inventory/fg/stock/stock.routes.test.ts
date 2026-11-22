import { describe, test, expect, beforeAll, beforeEach, afterEach } from "bun:test";
import { addPeriodMonths, currentPeriodMonth as businessMonth } from "@erp/shared/lib/period-month";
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
    const SUMMARY = "/api/app/inventory/fg/stock/summary";
    // Months come from the Jakarta business month, never literal (T06).
    const monthAt = (offset: number) => addPeriodMonths(businessMonth(), offset);
    type SummaryBody = { data: { items: { months: { period_month: string }[] }[] }; code?: string };

    beforeEach(async () => {
        await prisma.finishGood.create({
            data: {
                code: "RT-STK-SUM", slug: "rt-stk-sum", name: "Route Summary FG",
                category: { connectOrCreate: { where: { slug: "rt-stk-cat" }, create: { slug: "rt-stk-cat", name: "RT-StkCat" } } },
                size: { connectOrCreate: { where: { size: 77501 }, create: { size: 77501 } } },
                unit: { connectOrCreate: { where: { slug: "pcs" }, create: { slug: "pcs", name: "PCS" } } },
            },
        });
    });

    test("401 without token", async () => {
        expect((await app.request(SUMMARY)).status).toBe(401);
    });

    test("403 without inventory:fg-stock:read", async () => {
        expect((await app.request(SUMMARY, { headers: auth(noPermToken) })).status).toBe(403);
    });

    test("200 returns summary", async () => {
        const res = await app.request(SUMMARY, { headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = await res.json() as { data: { items: unknown[]; total: number; page: number; take: number } };
        expect(Array.isArray(body.data.items)).toBe(true);
        expect(typeof body.data.total).toBe("number");
    });

    test("200 with a range returns exactly those months, ascending", async () => {
        const res = await app.request(`${SUMMARY}?search=RT-STK-SUM&period_month=${monthAt(-2)}&period_month_to=${monthAt(0)}`, { headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = await res.json() as SummaryBody;
        expect(body.data.items[0]!.months.map((m) => m.period_month)).toEqual([monthAt(-2), monthAt(-1), monthAt(0)]);
    });

    test("422 for a malformed period_month", async () => {
        const res = await app.request(`${SUMMARY}?period_month=2026-13`, { headers: auth(superToken) });
        expect(res.status).toBe(422);
    });

    test("400 when period_month is after period_month_to", async () => {
        const res = await app.request(`${SUMMARY}?period_month=${monthAt(0)}&period_month_to=${monthAt(-2)}`, { headers: auth(superToken) });
        expect(res.status).toBe(400);
    });

    test("400 for a range above 12 months", async () => {
        const res = await app.request(`${SUMMARY}?period_month=${monthAt(-12)}&period_month_to=${monthAt(0)}`, { headers: auth(superToken) });
        expect(res.status).toBe(400);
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

    // afterEach cleanup removes the fixture FG, so each idempotency test restores it.
    const restoreFg = () => prisma.finishGood.upsert({
        where: { slug: "rt-stk-fg" },
        update: { deleted_at: null },
        create: { code: "RT-STK-FG", slug: "rt-stk-fg", name: "Route Stock FG" },
    });

    test("identical HTTP retry returns 201 then 200 with one movement and one activity log (ST-05)", async () => {
        await restoreFg();
        const reason = `Route idem ${crypto.randomUUID()}`;
        const body = JSON.stringify({ fg_slug: fgSlug, location_slug: whSlug, mode: "IN", qty: 2, reason, idempotency_key: crypto.randomUUID() });
        const first = await app.request("/api/app/inventory/fg/stock/adjust", { method: "POST", headers: json(superToken), body });
        const retry = await app.request("/api/app/inventory/fg/stock/adjust", { method: "POST", headers: json(superToken), body });
        expect(first.status).toBe(201);
        expect(retry.status).toBe(200);
        const firstBody = await first.json() as { data: { movement_id: number; replayed: boolean } };
        const retryBody = await retry.json() as { data: { movement_id: number; replayed: boolean } };
        expect(firstBody.data.replayed).toBe(false);
        expect(retryBody.data).toMatchObject({ movement_id: firstBody.data.movement_id, replayed: true });
        expect(await prisma.stockMovement.count({ where: { reason } })).toBe(1);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: reason } } })).toBe(1);
    });

    test("409 for the same key with a different payload; 422 without a key", async () => {
        await restoreFg();
        const key = crypto.randomUUID();
        const send = (payload: Record<string, unknown>) => app.request("/api/app/inventory/fg/stock/adjust", {
            method: "POST", headers: json(superToken), body: JSON.stringify(payload),
        });
        const base = { fg_slug: fgSlug, location_slug: whSlug, mode: "IN", qty: 2, reason: "Route conflict" };
        expect((await send({ ...base, idempotency_key: key })).status).toBe(201);
        const conflict = await send({ ...base, qty: 3, idempotency_key: key });
        expect(conflict.status).toBe(409);
        expect(await conflict.json()).toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
        expect((await send(base)).status).toBe(422);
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

describe("removed FG stock CSV import (BR25, AC35)", () => {
    const stock = "/api/app/inventory/fg/stock";
    const base = `${stock}/import`;
    const uuid = crypto.randomUUID();
    const paths: Array<[string, string]> = [
        ["GET", `${base}/template`],
        ["POST", `${base}/preview`],
        ["GET", `${base}/preview/${uuid}`],
        ["POST", `${base}/execute`],
        ["GET", `${base}/status/${uuid}`],
    ];
    for (const [method, path] of paths) {
        test(`${method} ${path.replace(uuid, ":import_id")} answers 404`, async () => {
            const res = await app.request(path, { method, headers: json(superToken), body: method === "POST" ? "{}" : undefined });
            expect(res.status).toBe(404);
        });
    }
});
