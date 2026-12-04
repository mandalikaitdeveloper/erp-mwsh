import { afterAll, beforeAll, expect, test } from "bun:test";
import app from "../../../app.js";
import { env } from "../../../config/env.js";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import { rateLimitRequestKey } from "../../../middleware/rate.limit.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { ResponseOutletStockSchema, ResponseOutletStockDetailSchema } from "@erp/shared/outlet/stock/stock.schema";

const P = "OSTKR-";
const base = "/api/app/outlet/stock";
let stock = "";
let outletOnly = "";

const token = (perms: string[]) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", email: "staff@test.local", perms, is_system: false });
const get = (path: string, auth?: string) =>
    app.request(`${base}${path}`, { headers: auth ? { Authorization: `Bearer ${auth}` } : {} });

async function cleanupBig() {
    const outlets = await prisma.outlet.findMany({ where: { code: { startsWith: P } }, select: { id: true } });
    await prisma.fGStock.deleteMany({ where: { location_id: { in: outlets.map((row) => row.id) } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: P } } });
}

beforeAll(async () => {
    await cleanupBig();
    await prisma.outlet.deleteMany({ where: { code: { startsWith: P } } });
    await prisma.outlet.create({ data: { code: `${P}A`, slug: "ostkr-a", name: "OSTKR A" } });
    stock = await token(["outlet:stock:read"]);
    outletOnly = await token(["outlet:read"]);
});

afterAll(async () => {
    await cleanupBig();
    await prisma.outlet.deleteMany({ where: { code: { startsWith: P } } });
});

test("both endpoints: 401 anonymous, 403 without outlet:stock:read", async () => {
    for (const path of ["", "/ostkr-a"]) {
        expect((await get(path)).status).toBe(401);
        expect((await get(path, outletOnly)).status).toBe(403);
    }
});

test("summary returns 200 with a contract-valid paginated body", async () => {
    const res = await get(`?search=${P}`, stock);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = await res.json();
    expect(body.data.total).toBe(1);
    expect(ResponseOutletStockSchema.array().safeParse(body.data.items).success).toBe(true);
});

test("detail returns 200 with a contract-valid body", async () => {
    const res = await get("/ostkr-a?include_zero=true", stock);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = await res.json();
    expect(ResponseOutletStockDetailSchema.safeParse(body.data).success).toBe(true);
});

test("detail keeps a year below 0100 literal in period_month", async () => {
    const res = await get("/ostkr-a?period_month=0050-03", stock);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.period_month).toBe("0050-03");
    expect(ResponseOutletStockDetailSchema.safeParse(body.data).success).toBe(true);
});

test("two GOOD rows of 600,000,000 return 200 and pass the shared response schemas", async () => {
    await cleanupBig();
    const outlet = await prisma.outlet.create({ data: { code: `${P}BIG`, slug: "ostkr-big", name: "OSTKR BIG" } });
    const fg = (code: string) => prisma.finishGood.create({ data: { code: `${P}${code}`, slug: `ostkr-${code.toLowerCase()}`, name: `OSTKR ${code}` } });
    const [fg1, fg2] = [await fg("FG1"), await fg("FG2")];
    const period_month = new Date("2026-10-01T00:00:00.000Z");
    await prisma.fGStock.createMany({ data: [fg1, fg2].map((row) => ({ fg_id: row.id, location_id: outlet.id, stock_condition: "GOOD" as const, period_month, qty: 600_000_000 })) });

    const summary = await get(`?search=${P}BIG&period_month=2026-10`, stock);
    expect(summary.status).toBe(200);
    const summaryBody = await summary.json();
    expect(summaryBody.data.items[0]).toMatchObject({ total_qty: 1_200_000_000, good_qty: 1_200_000_000, physical_qty: 1_200_000_000, available_qty: 1_200_000_000 });
    expect(ResponseOutletStockSchema.array().safeParse(summaryBody.data.items).success).toBe(true);

    const detail = await get("/ostkr-big?period_month=2026-10", stock);
    expect(detail.status).toBe(200);
    const detailBody = await detail.json();
    expect(detailBody.data.summary).toMatchObject({ total_qty: 1_200_000_000, good_qty: 1_200_000_000, available_qty: 1_200_000_000 });
    expect(ResponseOutletStockDetailSchema.safeParse(detailBody.data).success).toBe(true);
});

test("invalid query returns 422 and unknown slug returns 404", async () => {
    expect((await get("?period_month=2026-13", stock)).status).toBe(422);
    expect((await get("?take=501", stock)).status).toBe(422);
    expect((await get("/ostkr-a?include_zero=yes", stock)).status).toBe(422);
    expect((await get("/ostkr-missing", stock)).status).toBe(404);
});

test("summary and detail take: 500 is accepted, 501 is 422 VALIDATION_ERROR, and no take answers 25 (ADR 0026)", async () => {
    for (const path of ["", "/ostkr-a"]) {
        const max = await get(`${path}?take=500`, stock);
        expect(max.status).toBe(200);
        expect((await max.json()).data.take).toBe(500);
        const over = await get(`${path}?take=501`, stock);
        expect(over.status).toBe(422);
        expect((await over.json()).code).toBe("VALIDATION_ERROR");
        expect((await (await get(path, stock)).json()).data.take).toBe(25);
    }
});

test("GET /outlet/:slug still resolves after the /stock mount", async () => {
    const res = await app.request("/api/app/outlet/ostkr-a", { headers: { Authorization: `Bearer ${await token(["outlet:read"])}` } });
    expect(res.status).toBe(200);
});

test("summary and detail share one read budget after permission checks", async () => {
    const previous = env.NODE_ENV;
    const key = rateLimitRequestKey("outlet-stock", `account:${TEST_STAFF_ID}`);
    await redisClient.del(key);
    env.NODE_ENV = "production";
    try {
        for (let index = 0; index < 30; index++) {
            const path = index % 2 ? "/ostkr-a" : "";
            expect((await get(path, outletOnly)).status).toBe(403);
            expect((await get(path, stock)).status).toBe(200);
        }
        for (const path of ["", "/ostkr-a"]) {
            const response = await get(path, stock);
            expect(response.status).toBe(429);
            expect((await response.json()).code).toBe("RATE_LIMIT_EXCEEDED");
        }
        // A valid Bearer token counts per account, not per connection IP.
        expect(await redisClient.exists(key)).toBe(1);
    } finally {
        env.NODE_ENV = previous;
        await redisClient.del(key);
    }
});
