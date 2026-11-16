import { afterEach, beforeAll, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { TEST_STAFF_ID } from "../setup.js";
import { ImportCacheService } from "../../lib/utils/import.cache.js";
import { redisClient } from "../../config/redis.js";
import { rmImportQueue } from "../../modules/application/inventory/rm/import/queue/rm-import.queue.js";
import { deleteItems } from "./fg/fg-item.fixture.js";
import type { ResponseRMImportPreviewDTO } from "@erp/shared/inventory/rm/import/import.schema";

const prefix = "FC-PERM-";
const actor = "forecast-permissions@test.local";
async function token(perms: string[], is_system = false) {
    return encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system, email: actor });
}
async function request(path: string, method: string, perms: string[], body: object, system = false) {
    return app.request(path, { method, headers: { Authorization: `Bearer ${await token(perms, system)}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
}
async function cleanup() {
    const where = { OR: [{ sku: { startsWith: prefix } }, { name: { startsWith: prefix } }] };
    const ids = (await prisma.item.findMany({ where, select: { id: true } })).map((row) => row.id);
    // Recipes of builder items restrict their items (history): remove them first.
    await prisma.fGRecipeItem.deleteMany({ where: { OR: [{ fg_id: { in: ids } }, { rm_id: { in: ids } }] } });
    await prisma.fGRecipe.deleteMany({ where: { fg_id: { in: ids } } });
    await deleteItems(where);
}
beforeAll(cleanup);
afterEach(cleanup);

for (const kind of ["fg", "rm"] as const) {
    const base = `/api/app/inventory/${kind}`;
    const write = `inventory:${kind}:write`;
    const forecastWrite = `inventory:${kind}-forecast:write`;
    const body = kind === "fg" ? { sku: `${prefix}FG`, name: `${prefix}FG`, size: 100 } : { sku: `${prefix}RM`, name: `${prefix}RM`, unit: "PCS" };
    const fields = kind === "fg" ? [{ z_value: null }, { lead_time: 0 }, { distribution_percentage: 0 }, { safety_percentage: null }] : [{ z_value: null }, { z_value: 0 }];

    test(`${kind} create requires forecast write for explicit parameters, including null and zero`, async () => {
        for (const field of fields) {
            expect((await request(base, "POST", [write, `inventory:${kind}-forecast:read`], { ...body, ...field })).status).toBe(403);
        }
        expect(await prisma.item.count({ where: { sku: body.sku } })).toBe(0);
    });

    test(`${kind} master-only create and edit preserve forecast values`, async () => {
        const created = await request(base, "POST", [write, forecastWrite], { ...body, z_value: 2.33 });
        expect(created.status).toBe(201);
        const data: { data: { slug: string } } = await created.json();
        const path = `${base}/${data.data.slug}`;
        for (const field of fields) {
            expect((await request(path, kind === "fg" ? "PATCH" : "PUT", [write], { name: `${prefix}blocked`, ...field })).status).toBe(403);
        }
        expect((await request(path, kind === "fg" ? "PATCH" : "PUT", [write], { description: "ordinary master edit", ...(kind === "rm" ? { name: `${prefix}edited` } : {}) })).status).toBe(200);
        const row = await prisma.item.findUniqueOrThrow({
            where: { slug: data.data.slug },
            include: { fg_detail: { include: { forecast_param: true } }, rm_detail: { include: { forecast_param: true } } },
        });
        const param = kind === "fg" ? row.fg_detail?.forecast_param : row.rm_detail?.forecast_param;
        expect(param?.z_value?.toNumber()).toBe(2.33);
        expect(row.name).not.toBe(`${prefix}blocked`);
        expect((await request(path, kind === "fg" ? "PATCH" : "PUT", [forecastWrite], { z_value: 3 })).status).toBe(403);
        expect((await request(path, kind === "fg" ? "PATCH" : "PUT", [write, forecastWrite], { z_value: 3 })).status).toBe(200);
    });

    test(`${kind} omitted parameters allow defaults and system claims bypass both write gates`, async () => {
        expect((await request(base, "POST", [write], body)).status).toBe(201);
        await cleanup();
        expect((await request(base, "POST", [], { ...body, z_value: 2 }, true)).status).toBe(201);
    });
}

test("FG builder blocks parameter payload without forecast write before creating records", async () => {
    expect((await request("/api/app/inventory/fg/builder", "POST", ["inventory:fg:write"], { fg: { sku: `${prefix}BUILDER`, name: `${prefix}BUILDER`, size: 100, lead_time: 0 } })).status).toBe(403);
    expect(await prisma.item.count({ where: { sku: `${prefix}BUILDER` } })).toBe(0);
});

test("FG import execution requires forecast write because every import writes planning parameters", async () => {
    expect((await request("/api/app/inventory/fg/import/execute", "POST", ["inventory:fg:write"], { import_id: crypto.randomUUID(), mode: "update" })).status).toBe(403);
});

test("builder NEW RM Z-value requires the RM forecast write permission", async () => {
    const body = { fg: { sku: `${prefix}BUILDER-RM`, name: `${prefix}BUILDER-RM`, size: 100 }, recipe: { items: [{ mode: "NEW", quantity: 1, rm: { sku: `${prefix}NEW-RM`, name: `${prefix}NEW-RM`, unit: "PCS", z_value: 2 } }] } };
    const perms = ["inventory:fg:write", "inventory:rm:write", "forecast:recipe:write"];
    expect((await request("/api/app/inventory/fg/builder", "POST", perms, body)).status).toBe(403);
    expect(await prisma.item.count({ where: { name: `${prefix}NEW-RM` } })).toBe(0);
    expect((await request("/api/app/inventory/fg/builder", "POST", [...perms, "inventory:rm-forecast:write"], body)).status).toBe(201);
});

test("RM import denies an explicit zero Z-value, releases lock, and permits authorized retry or omitted Z-value", async () => {
    for (const z_value of [0, undefined]) {
        const id = crypto.randomUUID();
        const preview: ResponseRMImportPreviewDTO = {
            import_id: id, total: 1, valid: 1, invalid: 0, createdAt: Date.now(),
            rows: [{ slug: null, sku: `${prefix}IMPORT`, name: `${prefix}IMPORT`, category: "", unit: "PCS", min_buy: 0, min_stock: 0, lead_time: 0, supplier: null, price: 0, is_others: false, z_value, errors: [], warnings: [] }],
        };
        await ImportCacheService.save("rm:import", id, preview, actor);
        try {
            const body = { import_id: id, mode: "update" };
            const response = await request("/api/app/inventory/rm/import/execute", "POST", ["inventory:rm:write"], body);
            expect(response.status).toBe(z_value === undefined ? 202 : 403);
            if (z_value !== undefined) {
                expect(await redisClient.exists(`rm:import:lock:${id}`)).toBe(0);
                expect(await rmImportQueue.getJob(id)).toBeUndefined();
                expect((await request("/api/app/inventory/rm/import/execute", "POST", ["inventory:rm:write", "inventory:rm-forecast:write"], body)).status).toBe(202);
            }
        } finally {
            await (await rmImportQueue.getJob(id))?.remove();
            await ImportCacheService.remove("rm:import", id);
            await redisClient.del(`rm:import:lock:${id}`);
        }
    }
});
