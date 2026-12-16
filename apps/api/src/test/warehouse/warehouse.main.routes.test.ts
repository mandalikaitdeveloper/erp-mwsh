import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { ResponseWarehouseSchema } from "../../modules/application/warehouse/warehouse.schema.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../setup.js";
import { ensureSystemWarehouse } from "../fixtures/system-warehouse.js";
import { setMainWarehouse } from "../fixtures/main-warehouse.js";
import {
    actAsTokenFor,
    cleanupActAsPair,
    codeOf,
    createActAsPair,
    endActAs,
} from "../forecast/sign-off/sign-off.route-helpers.js";

// Route tests of POST /api/app/warehouse/:slug/main (supply api.md → Main mark (S4-2), BR9–BR13, AC16–AC19).
// Real Postgres through app.request(). Keys come from tokens with is_system false, so each 403 is real.

const BASE = "/api/app/warehouse";
const PREFIX = "RT-MN-";
const ALL_PERMS = getAllPermissions().map((p) => p.key);

type Account = { accountId: string; email: string };
let superToken: string;
let updateToken: string;
let scopedToken: string;
let noUpdateToken: string;
let pair: { actor: Account; target: Account } | undefined;

const tokenOf = (perms: string[]) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });

const headers = (token?: string) => ({
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
});
const postMain = (slug: string, body: unknown, token?: string) =>
    app.request(`${BASE}/${slug}/main`, { method: "POST", headers: headers(token), body: JSON.stringify(body) });

const seed = (key: string, over: Partial<{ type: Array<"RAW_MATERIAL" | "FINISH_GOODS">; stock_role: "STANDARD" | "QC_INCOMING" }> = {}) =>
    prisma.warehouse.create({
        data: {
            slug: `${PREFIX.toLowerCase()}${key}`,
            name: `${PREFIX}${key}`,
            type: over.type ?? ["RAW_MATERIAL", "FINISH_GOODS"],
            stock_role: over.stock_role ?? "STANDARD",
        },
    });

async function cleanup() {
    await prisma.warehouse.updateMany({ where: { name: { startsWith: PREFIX } }, data: { main_kind: null } });
    await prisma.warehouseSupply.deleteMany({ where: { warehouse: { name: { startsWith: PREFIX } } } });
    await prisma.warehouse.deleteMany({ where: { name: { startsWith: PREFIX }, stock_role: "STANDARD" } });
    await prisma.loggingActivity.deleteMany({ where: { description: { contains: PREFIX.toLowerCase() } } });
}

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS, is_system: true, email: "superadmin@test.local",
    });
    updateToken = await tokenOf(["warehouse:read", "warehouse:update"]);
    // AC19: a scoped read key does not open the move, because the move also changes the old holder.
    scopedToken = await tokenOf(["warehouse:read:a", "warehouse:update"]);
    noUpdateToken = await tokenOf(["warehouse:read"]);
    await cleanup();
});
beforeEach(async () => {
    // The mark is global: another file of the run can leave a holder.
    await prisma.warehouse.updateMany({ where: { main_kind: { not: null } }, data: { main_kind: null } });
});
afterEach(cleanup);
afterAll(async () => {
    await cleanup();
    await cleanupActAsPair();
});

describe("POST /:slug/main, access", () => {
    test("without a token → 401", async () => {
        const target = await seed("a");
        const res = await postMain(target.slug, { main_kind: "RAW_MATERIAL" });
        expect(res.status).toBe(401);
    });

    test("without warehouse:update → 403, no write", async () => {
        const target = await seed("a");
        const res = await postMain(target.slug, { main_kind: "RAW_MATERIAL" }, noUpdateToken);
        expect(res.status).toBe(403);
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: target.id } })).main_kind).toBeNull();
    });

    test("warehouse:read:a with warehouse:update → 403 (all scope needed, AC19), no write", async () => {
        const target = await seed("a");
        const res = await postMain(target.slug, { main_kind: "RAW_MATERIAL" }, scopedToken);
        expect(res.status).toBe(403);
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: target.id } })).main_kind).toBeNull();
    });

    test("an act-as session → 403 ACT_AS_BLOCKED (S14), no write", async () => {
        const target = await seed("a");
        pair = await createActAsPair(["warehouse:read", "warehouse:update"]);
        try {
            const token = await actAsTokenFor(pair.actor, pair.target, ["warehouse:read", "warehouse:update"]);
            const res = await postMain(target.slug, { main_kind: "RAW_MATERIAL" }, token);
            expect(res.status).toBe(403);
            expect(await codeOf(res)).toBe("ACT_AS_BLOCKED");
            expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: target.id } })).main_kind).toBeNull();
        } finally {
            await endActAs(pair.actor);
        }
    });
});

describe("POST /:slug/main, body (AC19: no request clears a mark)", () => {
    test.each([
        ["null", { main_kind: null }],
        ["another value", { main_kind: "SEMI_FINISH" }],
        ["an unknown key", { main_kind: "RAW_MATERIAL", extra: 1 }],
        ["an empty body", {}],
    ])("%s → 422 VALIDATION_ERROR", async (_label, body) => {
        const target = await seed("a");
        const res = await postMain(target.slug, body, updateToken);
        expect(res.status).toBe(422);
        expect(await codeOf(res)).toBe("VALIDATION_ERROR");
    });

    test("{ main_kind: null } never clears a holder", async () => {
        const holder = await seed("a");
        await setMainWarehouse("RAW_MATERIAL", holder.id);
        const res = await postMain(holder.slug, { main_kind: null }, updateToken);
        expect(res.status).toBe(422);
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: holder.id } })).main_kind).toBe("RAW_MATERIAL");
    });
});

describe("POST /:slug/main, target", () => {
    test("the system row → 404", async () => {
        const system = await ensureSystemWarehouse();
        const res = await postMain(system.slug, { main_kind: "RAW_MATERIAL" }, updateToken);
        expect(res.status).toBe(404);
    });

    test("an unknown slug → 404", async () => {
        const res = await postMain("rt-mn-does-not-exist", { main_kind: "RAW_MATERIAL" }, updateToken);
        expect(res.status).toBe(404);
    });

    test("a Warehouse that cannot hold the mark → 422 WAREHOUSE_MAIN_INVALID", async () => {
        const target = await seed("rm-only", { type: ["RAW_MATERIAL"] });
        const res = await postMain(target.slug, { main_kind: "FINISH_GOODS" }, updateToken);
        expect(res.status).toBe(422);
        expect(await codeOf(res)).toBe("WAREHOUSE_MAIN_INVALID");
    });
});

describe("POST /:slug/main, move", () => {
    test("200 returns ResponseWarehouseSchema with main_kind, no previous holder", async () => {
        const target = await seed("a");
        const res = await postMain(target.slug, { main_kind: "RAW_MATERIAL" }, updateToken);
        expect(res.status).toBe(200);
        const body = await res.json();
        const parsed = ResponseWarehouseSchema.safeParse(body.data);
        expect(parsed.success).toBe(true);
        expect(body.data.main_kind).toBe("RAW_MATERIAL");
        expect(body.data.slug).toBe(target.slug);
    });

    test("a move to B takes the mark from A (AC16) and logs both holders (S02)", async () => {
        const a = await seed("a");
        const b = await seed("b");
        expect((await postMain(a.slug, { main_kind: "FINISH_GOODS" }, superToken)).status).toBe(200);
        await prisma.loggingActivity.deleteMany({ where: { description: { contains: PREFIX.toLowerCase() } } });

        const res = await postMain(b.slug, { main_kind: "FINISH_GOODS" }, superToken);
        expect(res.status).toBe(200);
        expect((await res.json()).data.main_kind).toBe("FINISH_GOODS");
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: a.id } })).main_kind).toBeNull();
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: b.id } })).main_kind).toBe("FINISH_GOODS");

        const logs = await prisma.loggingActivity.findMany({
            where: { description: { contains: PREFIX.toLowerCase() }, email: "superadmin@test.local" },
            orderBy: { created_at: "asc" },
        });
        const text = logs.map((l) => l.description);
        const newLine = text.find((d) => d.includes(`#${b.slug}`));
        const oldLine = text.find((d) => d.includes(`#${a.slug}`));
        expect(newLine).toContain("FINISH_GOODS");
        expect(newLine).toContain("null");
        expect(oldLine).toContain("FINISH_GOODS");
        expect(oldLine).toContain("null");
        expect(logs.every((l) => l.activity === "UPDATE")).toBe(true);
        expect(logs).toHaveLength(2);
    });

    test("a first mark logs one row (no old holder)", async () => {
        const a = await seed("a");
        await postMain(a.slug, { main_kind: "RAW_MATERIAL" }, superToken);
        const logs = await prisma.loggingActivity.findMany({ where: { description: { contains: PREFIX.toLowerCase() } } });
        expect(logs).toHaveLength(1);
        expect(logs[0]?.description).toContain(`#${a.slug}`);
    });

    test("a repeat move → 200, no write and no activity log", async () => {
        const a = await seed("a");
        await postMain(a.slug, { main_kind: "RAW_MATERIAL" }, superToken);
        await prisma.loggingActivity.deleteMany({ where: { description: { contains: PREFIX.toLowerCase() } } });
        const before = await prisma.warehouse.findUniqueOrThrow({ where: { id: a.id } });

        const res = await postMain(a.slug, { main_kind: "RAW_MATERIAL" }, superToken);
        expect(res.status).toBe(200);
        expect((await res.json()).data.main_kind).toBe("RAW_MATERIAL");
        const after = await prisma.warehouse.findUniqueOrThrow({ where: { id: a.id } });
        expect(after.updated_at.getTime()).toBe(before.updated_at.getTime());
        expect(await prisma.loggingActivity.count({ where: { description: { contains: PREFIX.toLowerCase() } } })).toBe(0);
    });
});

describe("main_kind on the readers and the writers it must not touch (L216)", () => {
    test("GET / and GET /:slug carry main_kind", async () => {
        const holder = await seed("a");
        const other = await seed("b");
        await setMainWarehouse("RAW_MATERIAL", holder.id);

        const detail = await app.request(`${BASE}/${holder.slug}`, { headers: headers(superToken) });
        expect(detail.status).toBe(200);
        expect((await detail.json()).data.main_kind).toBe("RAW_MATERIAL");

        const list = await app.request(`${BASE}?search=${PREFIX}&take=50`, { headers: headers(superToken) });
        expect(list.status).toBe(200);
        const rows = (await list.json()).data.items as Array<{ slug: string; main_kind: string | null }>;
        const byslug = new Map(rows.map((r) => [r.slug, r.main_kind]));
        expect(byslug.get(holder.slug)).toBe("RAW_MATERIAL");
        expect(byslug.get(other.slug)).toBeNull();
    });

    test("PUT drops a main_kind key: the mark stays", async () => {
        const target = await seed("a");
        const res = await app.request(`${BASE}/${target.slug}`, {
            method: "PUT", headers: headers(superToken), body: JSON.stringify({ name: `${PREFIX}a2`, main_kind: "RAW_MATERIAL" }),
        });
        expect(res.status).toBe(200);
        expect((await res.json()).data.main_kind).toBeNull();
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: target.id } })).main_kind).toBeNull();
    });

    test("PUT with a main_kind key never clears a holder", async () => {
        const holder = await seed("a");
        await setMainWarehouse("FINISH_GOODS", holder.id);
        const res = await app.request(`${BASE}/${holder.slug}`, {
            method: "PUT", headers: headers(superToken), body: JSON.stringify({ name: `${PREFIX}a3`, main_kind: null }),
        });
        expect(res.status).toBe(200);
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: holder.id } })).main_kind).toBe("FINISH_GOODS");
    });

    test("POST / drops a main_kind key: the new row has no mark", async () => {
        const res = await app.request(BASE, {
            method: "POST", headers: headers(superToken),
            body: JSON.stringify({ name: `${PREFIX}new`, type: ["RAW_MATERIAL"], main_kind: "RAW_MATERIAL" }),
        });
        expect(res.status).toBe(201);
        const body = await res.json();
        expect(body.data.main_kind).toBeNull();
        expect(await prisma.warehouse.count({ where: { main_kind: "RAW_MATERIAL" } })).toBe(0);
    });
});
