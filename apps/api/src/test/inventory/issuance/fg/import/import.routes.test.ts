import { beforeAll, afterEach, describe, expect, mock, test } from "bun:test";
import prisma from "../../../../../config/prisma.js";
import { redisClient } from "../../../../../config/redis.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import { fgIssuanceImportQueue } from "../../../../../modules/application/inventory/issuance/fg/import/queue/issuance-import.queue.js";
import { ResponseFGIssuanceImportPreviewSchema } from "@erp/shared/inventory/issuance/fg/import/import.schema";
import app from "../../../../../app.js";
import { encryptAccess } from "../../../../../lib/paseto.js";
import { getAllPermissions } from "../../../../../lib/permissions.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../../setup.js";

const BASE = "/api/app/inventory/issuance/fg/import";
const ALL_PERMS = getAllPermissions().map((permission) => permission.key);
let superToken: string;
let noPermToken: string;

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS,
        is_system: true, email: "superadmin@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", perms: [],
        is_system: false, email: "staff@test.local",
    });
});

afterEach(() => mock.restore());

const auth = (token: string): HeadersInit => ({ Authorization: `Bearer ${token}` });

describe("FG issuance import routes", () => {
    test("preview requires auth and import permission", async () => {
        const form = new FormData();
        form.append("file", new File(["CODE,QTY\nFG-001,1"], "import.csv", { type: "text/csv" }));
        expect((await app.request(`${BASE}/preview`, { method: "POST", body: form })).status).toBe(401);
        const denied = new FormData();
        denied.append("file", new File(["CODE,QTY\nFG-001,1"], "import.csv", { type: "text/csv" }));
        expect((await app.request(`${BASE}/preview`, { method: "POST", headers: auth(noPermToken), body: denied })).status).toBe(403);
    });

    test("execute validates payload before handler", async () => {
        const response = await app.request(`${BASE}/execute`, {
            method: "POST",
            headers: { ...auth(superToken), "content-type": "application/json" },
            body: JSON.stringify({ import_id: "not-a-uuid", year: 2026, month: 7 }),
        });
        expect(response.status).toBe(400);
    });

    test("preview route returns 201 with valid fixture", async () => {
        const form = new FormData();
        form.append("file", new File(["CODE,QTY\nUNKNOWN-FG,1"], "import.csv", { type: "text/csv" }));
        const response = await app.request(`${BASE}/preview`, {
            method: "POST", headers: auth(superToken), body: form,
        });
        expect(response.status).toBe(201);
        expect((await response.json()).data.total).toBe(1);
    });

    test("preview rejects invalid MIME type", async () => {
        const form = new FormData();
        form.append("file", new File(["CODE,QTY\nFG-001,1"], "import.json", { type: "application/json" }));
        const response = await app.request(`${BASE}/preview`, {
            method: "POST", headers: auth(superToken), body: form,
        });
        expect(response.status).toBe(400);
    });

    test("preview returns 400 for malformed CSV", async () => {
        const form = new FormData();
        form.append("file", new File(['CODE,QTY\n"unterminated,1\n'], "import.csv", { type: "text/csv" }));
        const response = await app.request(`${BASE}/preview`, {
            method: "POST", headers: auth(superToken), body: form,
        });

        expect(response.status).toBe(400);
        const body = await response.json();
        expect(body).toMatchObject({
            success: false,
            error: "BadRequestError",
            message: "Format CSV tidak valid",
        });
        expect(JSON.stringify(body)).not.toContain("CsvError");
        expect(JSON.stringify(body)).not.toContain("CSV_QUOTE_NOT_CLOSED");
    });

    test("preview rejects oversized multipart before parsing", async () => {
        const response = await app.request(`${BASE}/preview`, {
            method: "POST",
            headers: {
                ...auth(superToken),
                "content-type": "multipart/form-data; boundary=test",
                "content-length": String(12 * 1024 * 1024),
            },
            body: "--test--",
        });
        expect(response.status).toBe(413);
    });
});

describe("FG multi-channel import HTTP boundary", () => {
    const ids = new Set<string>();
    afterEach(async () => {
        for (const id of ids) {
            await redisClient.del(`fg:issuance:import:lock:${id}`);
            await ImportCacheService.remove("fg:issuance:import", id);
            await (await fgIssuanceImportQueue.getJob(id))?.remove();
        }
        ids.clear();
        await prisma.finishGood.deleteMany({ where: { code: { startsWith: "ISS-ROUTE-" } } });
        await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: "ISS_ROUTE_" } } });
    });
    const upload = (csv: string) => {
        const form = new FormData(); form.append("file", new File([csv], "multi.csv", { type: "text/csv" }));
        return app.request(`${BASE}/preview`, { method: "POST", headers: auth(superToken), body: form });
    };
    const execute = (id: string, extra = {}) => app.request(`${BASE}/execute`, {
        method: "POST", headers: { ...auth(superToken), "content-type": "application/json" },
        body: JSON.stringify({ import_id: id, year: 2026, month: 7, ...extra }),
    });
    test("preview matches shared response and execute uses cached channels, rejecting override and concurrent requests", async () => {
        await prisma.finishGood.create({ data: { code: "ISS-ROUTE-FG", slug: "iss-route-fg", name: "Route", updated_by: "superadmin@test.local" } });
        await prisma.issuanceChannel.create({ data: { code: "ISS_ROUTE_A", name: "A", created_by: "superadmin@test.local" } });
        const response = await upload("SKU,ISS_ROUTE_A\nISS-ROUTE-FG,0");
        expect(response.status).toBe(201);
        const body = await response.json();
        const preview = ResponseFGIssuanceImportPreviewSchema.parse(body.data); ids.add(preview.import_id);
        expect(preview).toMatchObject({ mode: "multi", valid: 1 });
        expect((await execute(preview.import_id, { channel_code: "ALL" })).status).toBe(400);
        expect((await execute(preview.import_id)).status).toBe(202);
        expect((await execute(preview.import_id)).status).toBe(409);
        const foreignToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["inventory:fg-issuance:import"], is_system: false, email: "staff@test.local" });
        expect((await app.request(`${BASE}/preview/${preview.import_id}`, { headers: auth(foreignToken) })).status).toBe(404);
        expect((await app.request(`${BASE}/status/${preview.import_id}`, { headers: auth(foreignToken) })).status).toBe(404);
    });
    test("headers, malformed widths, row cap and expanded-entry cap return documented statuses", async () => {
        expect((await upload("SKU,ALL\nFG,1")).status).toBe(400);
        expect((await upload("SKU,UNKNOWN\nFG,1")).status).toBe(400);
        expect((await upload("SKU,UNKNOWN\nFG,1,2")).status).toBe(400);
        expect((await upload("SKU,A\n" + Array.from({ length: 5001 }, (_, i) => `FG-${i},1`).join("\n"))).status).toBe(413);
        await prisma.issuanceChannel.createMany({ data: Array.from({ length: 11 }, (_, i) => ({ code: `ISS_ROUTE_${i}`, name: `${i}`, created_by: "superadmin@test.local" })) });
        const header = "SKU," + Array.from({ length: 11 }, (_, i) => `ISS_ROUTE_${i}`).join(",");
        expect((await upload(header + "\n" + Array.from({ length: 4546 }, (_, i) => `FG-${i},` + Array(11).fill("1").join(",")).join("\n"))).status).toBe(413);
    });
});

describe("FG import result and file-size boundaries", () => {
    test("a file above 10 MB but below multipart body limit returns 413", async () => {
        const form = new FormData();
        form.append("file", new File([new Uint8Array(10 * 1024 * 1024 + 1)], "large.csv", { type: "text/csv" }));
        expect((await app.request(`${BASE}/preview`, { method: "POST", headers: auth(superToken), body: form })).status).toBe(413);
    });
    test("corrupt present result returns safe 400 instead of a completed response without result", async () => {
        const id = crypto.randomUUID();
        const job = await fgIssuanceImportQueue.add("fg-issuance-import", { import_id: id, actorEmail: "superadmin@test.local", year: 2026, month: 7, channel_code: "ALL" }, { jobId: id });
        try {
            await redisClient.hset(fgIssuanceImportQueue.toKey(id), "returnvalue", JSON.stringify({ token: "private-content" }));
            const response = await app.request(`${BASE}/status/${id}`, { headers: auth(superToken) });
            expect(response.status).toBe(400);
            const body = await response.json();
            expect(body.code).toBe("INVALID_IMPORT_RESULT");
            expect(JSON.stringify(body)).not.toContain("private-content");
        } finally { await job.remove(); }
    });
});
