import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { ResponseWarehouseSchema } from "../../modules/application/warehouse/warehouse.schema.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);

let superToken: string;
let noPermToken: string;

async function cleanup() {
    await prisma.warehouse.deleteMany({ where: { name: { startsWith: "RT-WH-" } } });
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
    await cleanup();
});
afterAll(cleanup);

const auth = (t: string) => ({ Authorization: `Bearer ${t}`, "Content-Type": "application/json" });

describe("warehouse routes", () => {
    test("GET / without perm → 403", async () => {
        const res = await app.request("/api/app/warehouse", { headers: auth(noPermToken) });
        expect(res.status).toBe(403);
    });

    test("POST / creates → 201 and valid Response shape", async () => {
        const res = await app.request("/api/app/warehouse", {
            method: "POST",
            headers: auth(superToken),
            body: JSON.stringify({ name: "RT-WH-Jakarta", type: ["RAW_MATERIAL"] }),
        });
        expect(res.status).toBe(201);
        const body = await res.json();
        expect(ResponseWarehouseSchema.safeParse(body.data).success).toBe(true);
    });

    test("GET /:slug → 200; unknown → 404", async () => {
        const ok = await app.request("/api/app/warehouse/rt-wh-jakarta", { headers: auth(superToken) });
        expect(ok.status).toBe(200);
        const miss = await app.request("/api/app/warehouse/does-not-exist", { headers: auth(superToken) });
        expect(miss.status).toBe(404);
    });

    test("PUT /:slug updates → 200", async () => {
        const res = await app.request("/api/app/warehouse/rt-wh-jakarta", {
            method: "PUT",
            headers: auth(superToken),
            body: JSON.stringify({ name: "RT-WH-Jakarta Pusat" }),
        });
        expect(res.status).toBe(200);
    });

    test("DELETE /:slug soft-deletes → 200, then PATCH /restore/:slug → 200, then DELETE /clean → 200", async () => {
        const del = await app.request("/api/app/warehouse/rt-wh-jakarta", {
            method: "DELETE", headers: auth(superToken),
        });
        expect(del.status).toBe(200);

        const restore = await app.request("/api/app/warehouse/restore/rt-wh-jakarta", {
            method: "PATCH", headers: auth(superToken),
        });
        expect(restore.status).toBe(200);

        // soft-delete again so /clean has something to purge
        await app.request("/api/app/warehouse/rt-wh-jakarta", { method: "DELETE", headers: auth(superToken) });
        const clean = await app.request("/api/app/warehouse/clean", {
            method: "DELETE", headers: auth(superToken),
        });
        expect(clean.status).toBe(200);
    });
});
