import { afterEach, beforeAll, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { TEST_STAFF_ID } from "../setup.js";
import { ImportCacheService } from "../../lib/utils/import.cache.js";
import { redisClient } from "../../config/redis.js";
import { rmImportQueue } from "../../modules/application/inventory/rm/import/queue/rm-import.queue.js";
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
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: prefix } } });
    await prisma.rawMaterial.deleteMany({ where: { name: { startsWith: prefix } } });
}
beforeAll(cleanup);
afterEach(cleanup);

// FG forecast parameters left the old FG master (S8 BR13); only the RM gates remain here.
for (const kind of ["rm"] as const) {
    const base = `/api/app/inventory/${kind}`;
    const write = `inventory:${kind}:write`;
    const forecastWrite = `inventory:${kind}-forecast:write`;
    const body = { name: `${prefix}RM`, unit: "PCS" };
    const fields = [{ z_value: null }, { z_value: 0 }];

    test(`${kind} create requires forecast write for explicit parameters, including null and zero`, async () => {
        for (const field of fields) {
            expect((await request(base, "POST", [write, `inventory:${kind}-forecast:read`], { ...body, ...field })).status).toBe(403);
        }
        expect(await prisma.rawMaterial.count({ where: { name: body.name } })).toBe(0);
    });

    test(`${kind} master-only create and edit preserve forecast values`, async () => {
        const created = await request(base, "POST", [write, forecastWrite], { ...body, z_value: 2.33 });
        expect(created.status).toBe(201);
        const data: { data: { slug: string } } = await created.json();
        const path = `${base}/${data.data.slug}`;
        for (const field of fields) {
            expect((await request(path, "PUT", [write], { name: `${prefix}blocked`, ...field })).status).toBe(403);
        }
        expect((await request(path, "PUT", [write], { description: "ordinary master edit", name: `${prefix}edited` })).status).toBe(200);
        const row = await prisma.rawMaterial.findUniqueOrThrow({ where: { slug: data.data.slug }, include: { forecast_param: true } });
        expect(row.forecast_param?.z_value?.toNumber()).toBe(2.33);
        expect(row.name).not.toBe(`${prefix}blocked`);
        expect((await request(path, "PUT", [forecastWrite], { z_value: 3 })).status).toBe(403);
        expect((await request(path, "PUT", [write, forecastWrite], { z_value: 3 })).status).toBe(200);
    });

    test(`${kind} omitted parameters allow defaults and system claims bypass both write gates`, async () => {
        expect((await request(base, "POST", [write], body)).status).toBe(201);
        await cleanup();
        expect((await request(base, "POST", [], { ...body, z_value: 2 }, true)).status).toBe(201);
    });
}

test("FG builder needs no forecast key and ignores a parameter payload (BR13)", async () => {
    const res = await request("/api/app/inventory/fg/builder", "POST", ["inventory:fg:write"], { fg: { code: `${prefix}BUILDER`, name: `${prefix}BUILDER`, size: 100, lead_time: 0 } });
    expect(res.status).toBe(201);
    expect(await prisma.finishGoodForecastParam.count({ where: { fg: { code: `${prefix}BUILDER` }, item_id: null } })).toBe(0);
});

test("FG create and edit need no forecast key and ignore a parameter payload (BR13)", async () => {
    const created = await request("/api/app/inventory/fg", "POST", ["inventory:fg:write"], { code: `${prefix}FG`, name: `${prefix}FG`, size: 100, z_value: 2.33, lead_time: 0 });
    expect(created.status).toBe(201);
    const data: { data: { slug: string } } = await created.json();
    expect((await request(`/api/app/inventory/fg/${data.data.slug}`, "PATCH", ["inventory:fg:write"], { description: "edit", safety_percentage: 9 })).status).toBe(200);
    expect(await prisma.finishGoodForecastParam.count({ where: { fg: { code: `${prefix}FG` }, item_id: null } })).toBe(0);
});

test("FG import execution needs only the FG write key because the import writes no planning parameter (BR13)", async () => {
    expect((await request("/api/app/inventory/fg/import/execute", "POST", ["inventory:fg:write"], { import_id: crypto.randomUUID(), mode: "update" })).status).not.toBe(403);
});

test("builder NEW RM Z-value requires the RM forecast write permission", async () => {
    const body = { fg: { code: `${prefix}BUILDER-RM`, name: `${prefix}BUILDER-RM`, size: 100 }, recipe: { items: [{ mode: "NEW", quantity: 1, rm: { name: `${prefix}NEW-RM`, unit: "PCS", z_value: 2 } }] } };
    const perms = ["inventory:fg:write", "inventory:rm:write", "forecast:recipe:write"];
    expect((await request("/api/app/inventory/fg/builder", "POST", perms, body)).status).toBe(403);
    expect(await prisma.rawMaterial.count({ where: { name: `${prefix}NEW-RM` } })).toBe(0);
    expect((await request("/api/app/inventory/fg/builder", "POST", [...perms, "inventory:rm-forecast:write"], body)).status).toBe(201);
});

test("RM import denies an explicit zero Z-value, releases lock, and permits authorized retry or omitted Z-value", async () => {
    for (const z_value of [0, undefined]) {
        const id = crypto.randomUUID();
        const preview: ResponseRMImportPreviewDTO = {
            import_id: id, total: 1, valid: 1, invalid: 0, createdAt: Date.now(),
            rows: [{ slug: null, barcode: `${prefix}IMPORT`, name: `${prefix}IMPORT`, category: "", unit: "PCS", min_buy: 0, min_stock: 0, lead_time: 0, supplier: null, price: 0, is_others: false, z_value, errors: [], warnings: [] }],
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
