import { beforeAll, afterAll, expect, test } from "bun:test";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import app from "../../../app.js";
import { env } from "../../../config/env.js";
import { redisClient } from "../../../config/redis.js";
import { rateLimitRequestKey } from "../../../middleware/rate.limit.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { ResponseOutletViewSchema } from "@erp/shared/outlet/view/view.schema";

let root = "";
const previousRoot = process.env.OUTLET_JSON_STORAGE_DIR;
const prefix = "OVIEW-";
const rows = [
    { outlet_code: `${prefix}A`, product_code: `${prefix}FG-A`, date: "2026-04-01", quantity: 0 },
    { outlet_code: `${prefix}B`, product_code: `${prefix}FG-A`, date: "2026-04-02", quantity: 2.75 },
    { outlet_code: `${prefix}A`, product_code: `${prefix}FG-B`, date: "2026-04-01", quantity: 5 },
];
let sales = "";
let bardat = "";
let upload = "";
const base = "/api/app/outlet";
test("limits repeated authorized grid requests before snapshot work, independently by kind", async () => {
    const previous = env.NODE_ENV;
    const keys = ["SALES", "BARDAT"].map((kind) => rateLimitRequestKey(`outlet-view-${kind}`, "127.0.0.1"));
    await redisClient.del(...keys);
    env.NODE_ENV = "production";
    try {
        for (let index = 0; index < 30; index++) {
            expect((await get("sales", upload)).status).toBe(403);
            expect((await get("sales", sales, "month=0&year=2026")).status).toBe(422);
        }
        const denied = await get("sales", sales);
        expect(denied.status).toBe(429);
        expect((await denied.json()).code).toBe("RATE_LIMIT_EXCEEDED");
        expect((await get("bardat", bardat)).status).toBe(200);
    } finally {
        env.NODE_ENV = previous;
        await redisClient.del(...keys);
    }
});
const get = (kind: string, token?: string, query = "month=4&year=2026&take=1") => app.request(`${base}/${kind}/grid?${query}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
async function token(perms: string[]) {
    return encryptAccess({ sub: TEST_STAFF_ID, role: "staff", email: "staff@test.local", perms, is_system: false });
}
beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "outlet-view-"));
    process.env.OUTLET_JSON_STORAGE_DIR = root;
    await mkdir(join(root, "sales"));
    await mkdir(join(root, "bardat"));
    await writeFile(join(root, "sales/2026-04.json"), JSON.stringify(rows));
    await writeFile(join(root, "bardat/2026-04.json"), JSON.stringify(rows));
    await prisma.outlet.create({ data: { code: `${prefix}A`, slug: "oview-a", name: "Historical Outlet", deleted_at: new Date() } });
    // S10 BR3: the name comes from the FG item with this SKU, also in Trash. `${prefix}FG-B` has no item, so it shows no name.
    const [category, unit, size] = await Promise.all([
        prisma.itemCategory.upsert({ where: { slug: "oview-ref" }, update: {}, create: { slug: "oview-ref", name: "OVIEW REF" } }),
        prisma.unit.upsert({ where: { slug: "oview-ref" }, update: {}, create: { slug: "oview-ref", name: "OVIEW REF UNIT" } }),
        prisma.finishGoodSize.upsert({ where: { size: 9944 }, update: {}, create: { size: 9944 } }),
    ]);
    await prisma.item.create({ data: { sku: `${prefix}FG-A`, type: "FG", name: "Historical FG", status: "DISCONTINUE", deleted_at: new Date(), category_id: category.id, unit_id: unit.id, size_id: size.id, gender: "WOMEN", updated_by: prefix } });
    sales = await token(["outlet:sales:read"]);
    bardat = await token(["outlet:bardat:read"]);
    upload = await token(["outlet:sales:upload", "outlet:bardat:upload"]);
});
afterAll(async () => {
    if (previousRoot === undefined) delete process.env.OUTLET_JSON_STORAGE_DIR;
    else process.env.OUTLET_JSON_STORAGE_DIR = previousRoot;
    await prisma.outlet.deleteMany({ where: { code: { startsWith: prefix } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: prefix } } });
    await prisma.itemCategory.deleteMany({ where: { slug: "oview-ref" } });
    await prisma.unit.deleteMany({ where: { slug: "oview-ref" } });
    await prisma.finishGoodSize.deleteMany({ where: { size: 9944 } });
    await rm(root, { recursive: true, force: true });
});
test("view permissions are read-only, kind specific and independent from upload", async () => {
    for (const kind of ["sales", "bardat"]) {
        expect((await get(kind)).status).toBe(401);
        expect((await get(kind, upload)).status).toBe(403);
    }
    expect((await get("sales", bardat)).status).toBe(403);
    expect((await get("bardat", sales)).status).toBe(403);
    expect((await get("bardat", bardat)).status).toBe(200);
});
async function data(query = "month=4&year=2026&take=1") {
    const res = await get("sales", sales, query);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    return ResponseOutletViewSchema.parse(body.data);
}
test("snapshot grid retains historical master, missing names, zero and stable paginated headers", async () => {
    const one = await data();
    const two = await data("month=4&year=2026&take=1&page=2");
    expect(one.total).toBe(2);
    expect(one.rows[0]?.product_name).toBe("Historical FG");
    expect(two.rows[0]?.product_name).toBeNull();
    expect(two.columns).toEqual(one.columns);
    const first = one.columns[0]!.key;
    const second = one.columns[1]!.key;
    expect(one.rows[0]?.values[first]).toBe(0);
    expect(two.rows[0]?.values[second]).toBeUndefined();
    expect(one.page_column_totals[first]).toBe(0);
    expect(two.page_column_totals[first]).toBe(5);
    expect(one.filtered_total_quantity).toBe(7.75);
    const bytes = await readFile(join(root, "sales/2026-04.json"));
    expect(one.revision).toBe(createHash("sha256").update(bytes).digest("hex"));
    expect(one.outlet_options).toHaveLength(2);
    expect(one.product_options).toHaveLength(2);
});
test("filters combine before pagination; full period options remain", async () => {
    const result = await data(`month=4&year=2026&search=historical&outlet_code=${prefix}B&product_code=${prefix}FG-A&date=2026-04-02`);
    expect(result.filtered_total_quantity).toBe(2.75);
    expect(result.total).toBe(1);
    expect(result.columns).toHaveLength(1);
    expect(result.outlet_options).toHaveLength(2);
    expect((await data("month=4&year=2026&page=99")).rows).toHaveLength(0);
});
test("missing period and no filter result differ; malformed query rejected", async () => {
    expect((await data("month=5&year=2026")).has_data).toBe(false);
    const empty = await data("month=4&year=2026&search=absent");
    expect(empty.has_data).toBe(true);
    expect(empty.rows).toHaveLength(0);
    for (const query of ["month=4&year=2026&date=2026-02-30", "month=4&year=2026&date=2026-05-01", "month=4&year=2026&take=501", "month=4&year=2026&take=100000", "month=../&year=2026", ""]) {
        expect((await get("sales", sales, query)).status).toBe(422);
    }
});
test("AC5, BR3: take 250 and 500 answer 200 and the response echoes the take", async () => {
    for (const take of [250, 500]) {
        const result = await data(`month=4&year=2026&take=${take}`);
        expect(result.take).toBe(take);
        expect(result.query.take).toBe(take);
    }
});
test("corrupt/duplicate/wrong-period files fail without path leaks; valid replacement refreshes", async () => {
    for (const raw of ["{", "[]", JSON.stringify([rows[0], rows[0]]), JSON.stringify([{ ...rows[0], date: "2026-05-01" }])]) {
        await writeFile(join(root, "sales/2026-06.json"), raw);
        const res = await get("sales", sales, "month=6&year=2026");
        expect(res.status).toBe(502);
        expect(await res.text()).not.toContain(root);
    }
    const original = await readFile(join(root, "sales/2026-04.json"));
    await writeFile(join(root, "sales/2026-04.json"), JSON.stringify([{ ...rows[0], quantity: 99 }]));
    expect((await data()).filtered_total_quantity).toBe(99);
    await writeFile(join(root, "sales/2026-04.json"), original);
});
