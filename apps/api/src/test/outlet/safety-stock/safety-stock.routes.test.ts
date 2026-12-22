import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import app from "../../../app.js";
import { env } from "../../../config/env.js";
import { redisClient } from "../../../config/redis.js";
import { rateLimitRequestKey } from "../../../middleware/rate.limit.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { ResponseOutletSafetyStockSchema, ResponseOutletSafetyStockSummarySchema } from "@erp/shared/outlet/safety-stock/safety-stock.schema";

const prefix = "OSSR-";
const base = "/api/app/outlet/sales/safety-stock";
const previousRoot = process.env.OUTLET_JSON_STORAGE_DIR;
let root = "";
let sales = "";
let upload = "";
let bardat = "";

const rows = [
    { outlet_code: `${prefix}A`, product_code: `${prefix}FG-1`, date: "2026-11-03", quantity: 11 },
    { outlet_code: `${prefix}A`, product_code: `${prefix}FG-1`, date: "2026-11-10", quantity: 9 },
    { outlet_code: `${prefix}A`, product_code: `${prefix}FG-1`, date: "2026-11-17", quantity: 15 },
    { outlet_code: `${prefix}A`, product_code: `${prefix}FG-1`, date: "2026-11-24", quantity: 10 },
];

async function token(perms: string[]) {
    return encryptAccess({ sub: TEST_STAFF_ID, role: "staff", email: "staff@test.local", perms, is_system: false });
}
const get = (path: string, auth?: string) => app.request(`${base}${path}`, { headers: auth ? { Authorization: `Bearer ${auth}` } : {} });

test("detail and summary share one heavy-read budget after permission checks", async () => {
    const previous = env.NODE_ENV;
    const key = rateLimitRequestKey("outlet-sales-safety-stock", "127.0.0.1");
    await redisClient.del(key);
    env.NODE_ENV = "production";
    try {
        for (let index = 0; index < 30; index++) {
            const path = index % 2 ? "/summary" : "";
            expect((await get(`${path}?month=0&year=2026`, upload)).status).toBe(403);
            expect((await get(`${path}?month=0&year=2026`, sales)).status).toBe(422);
        }
        for (const path of ["", "/summary"]) {
            const response = await get(`${path}?month=11&year=2026`, sales);
            expect(response.status).toBe(429);
            expect((await response.json()).code).toBe("RATE_LIMIT_EXCEEDED");
        }
    } finally {
        env.NODE_ENV = previous;
        await redisClient.del(key);
    }
});

beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "outlet-safety-routes-"));
    process.env.OUTLET_JSON_STORAGE_DIR = root;
    await mkdir(join(root, "sales"));
    await writeFile(join(root, "sales/2026-11.json"), JSON.stringify(rows));
    await prisma.outlet.create({ data: { code: `${prefix}A`, slug: "ossr-a", name: "Toko Rute" } });
    const [category, unit, size] = await Promise.all([
        prisma.itemCategory.upsert({ where: { slug: "ossr-ref" }, update: {}, create: { slug: "ossr-ref", name: "OSSR REF" } }),
        prisma.unit.upsert({ where: { slug: "ossr-ref" }, update: {}, create: { slug: "ossr-ref", name: "OSSR REF UNIT" } }),
        prisma.finishGoodSize.upsert({ where: { size: 9945 }, update: {}, create: { size: 9945 } }),
    ]);
    await prisma.item.create({ data: { sku: `${prefix}FG-1`, type: "FG", name: "FG Rute", category_id: category.id, unit_id: unit.id, size_id: size.id, gender: "WOMEN", updated_by: prefix } });
    sales = await token(["outlet:sales:read"]);
    upload = await token(["outlet:sales:upload", "outlet:bardat:upload"]);
    bardat = await token(["outlet:bardat:read"]);
});

afterAll(async () => {
    if (previousRoot === undefined) delete process.env.OUTLET_JSON_STORAGE_DIR;
    else process.env.OUTLET_JSON_STORAGE_DIR = previousRoot;
    await prisma.outlet.deleteMany({ where: { code: { startsWith: prefix } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: prefix } } });
    await prisma.itemCategory.deleteMany({ where: { slug: "ossr-ref" } });
    await prisma.unit.deleteMany({ where: { slug: "ossr-ref" } });
    await prisma.finishGoodSize.deleteMany({ where: { size: 9945 } });
    await rm(root, { recursive: true, force: true });
});

test("both endpoints require outlet:sales:read: anonymous 401, upload-only and bardat-read 403", async () => {
    for (const path of ["", "/summary"]) {
        expect((await get(`${path}?month=11&year=2026`)).status).toBe(401);
        expect((await get(`${path}?month=11&year=2026`, upload)).status).toBe(403);
        expect((await get(`${path}?month=11&year=2026`, bardat)).status).toBe(403);
    }
});

test("invalid query is rejected with 422 for unsupported levels, empty status and bad months", async () => {
    for (const query of ["month=11&year=2026&service_level=82", "month=13&year=2026", "month=11&year=2026&status=", "month=11&year=2026&take=501", "month=11&year=2026&take=100000"]) {
        expect((await get(`?${query}`, sales)).status).toBe(422);
    }
});

test("AC7, BR4: the detail and the summary answer 200 at take 500 and 422 at take 501", async () => {
    for (const path of ["", "/summary"]) {
        const ok = await get(`${path}?month=11&year=2026&take=500`, sales);
        const over = await get(`${path}?month=11&year=2026&take=501`, sales);

        expect([path, ok.status, over.status]).toEqual([path, 200, 422]);
        expect(((await ok.json()) as { data: { take: number } }).data.take).toBe(500);
    }
});

test("AC8: a status outside the item statuses is rejected with 422 on both endpoints", async () => {
    for (const path of ["", "/summary"]) {
        for (const status of ["FAVOURITE", "PENDING", "ACTIVE,FAVOURITE"]) {
            expect((await get(`${path}?month=11&year=2026&status=${status}`, sales)).status).toBe(422);
        }
    }
});

test("detail returns 200 with no-store and a payload that parses against the shared contract", async () => {
    const res = await get("?month=11&year=2026", sales);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    const parsed = ResponseOutletSafetyStockSchema.parse(body.data);
    expect(parsed.data[0]).toMatchObject({ outlet_code: `${prefix}A`, safety_stock: 2, weeks: [11, 9, 15, 10] });
    expect(parsed.reconciliation.delta).toBe(0);
});

test("summary returns 200 with no-store and a payload that parses against the shared contract", async () => {
    const res = await get("/summary?month=11&year=2026", sales);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const parsed = ResponseOutletSafetyStockSummarySchema.parse((await res.json()).data);
    expect(parsed.data[0]).toMatchObject({ product_code: `${prefix}FG-1`, total_sales: 45, safety_stock: 2 });
});

test("an absent month returns 200 with has_data false instead of an error", async () => {
    const res = await get("?month=5&year=2026", sales);
    expect(res.status).toBe(200);
    expect((await res.json()).data.has_data).toBe(false);
});

test("a corrupt Sales file fails with a sanitized storage error and no path in the body", async () => {
    await writeFile(join(root, "sales/2026-10.json"), "{");
    const res = await get("?month=10&year=2026", sales);
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain(root);
});

test("the new mount does not shadow the existing Sales grid", async () => {
    const res = await app.request("/api/app/outlet/sales/grid?month=11&year=2026", { headers: { Authorization: `Bearer ${sales}` } });
    expect(res.status).toBe(200);
});
