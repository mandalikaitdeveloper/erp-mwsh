import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { encryptAccess } from "../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID, flushRedis } from "../setup.js";
import { cleanupIntegrationClients } from "../integration/integration.fixture.js";
import {
    ResponseIntegrationClientDetailSchema, ResponseIntegrationStockLocationOptionSchema,
} from "@erp/shared/integration/client/client.schema";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const SUPER_EMAIL = "ic-route-super@test.local";
let superToken = "";
let readToken = "";
let noneToken = "";
const auth = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
const BASE = "/api/app/integration-clients";

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS, is_system: true, email: SUPER_EMAIL });
    readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["system:integration:read"], is_system: false, email: "ic-read@test.local" });
    noneToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "ic-none@test.local" });
});
beforeEach(async () => { await cleanupIntegrationClients(); await flushRedis(); });
afterAll(cleanupIntegrationClients);

const post = (path: string, token: string, body?: object) =>
    app.request(`${BASE}${path}`, { method: "POST", headers: auth(token), ...(body ? { body: JSON.stringify(body) } : {}) });

describe("integration-client routes", () => {
    test("read needs system:integration:read; writes need manage", async () => {
        expect((await app.request(BASE, { headers: auth(noneToken) })).status).toBe(403);
        expect((await app.request(BASE, { headers: auth(readToken) })).status).toBe(200);
        expect((await post("", readToken, { code: "it_x", name: "X1", scopes: ["integration:catalog:read"] })).status).toBe(403);
        expect((await app.request(BASE)).status).toBe(401);
    });

    test("list take: 500 is accepted, 501 is 422 VALIDATION_ERROR, and no take answers 25 (ADR 0026)", async () => {
        const take = (search: string) => app.request(`${BASE}${search}`, { headers: auth(readToken) });
        const max = await take("?take=500");
        expect(max.status).toBe(200);
        expect(((await max.json()) as { data: { take: number } }).data.take).toBe(500);
        const over = await take("?take=501");
        expect(over.status).toBe(422);
        expect(((await over.json()) as { code: string }).code).toBe("VALIDATION_ERROR");
        expect(((await (await take("")).json()) as { data: { take: number } }).data.take).toBe(25);
    });

    test("full admin round trip; plaintext key only in the create response", async () => {
        const created = await post("", superToken, { code: "it_pos", name: "POS", domain: "pos.example.test", scopes: ["integration:catalog:read"] });
        expect(created.status).toBe(201);

        const keyRes = await post("/it_pos/keys", superToken, { label: "prod" });
        expect(keyRes.status).toBe(201);
        expect(keyRes.headers.get("Cache-Control")).toBe("no-store"); // review M7: satu-satunya respons berisi plaintext key
        const { data: key } = (await keyRes.json()) as { data: { api_key: string; key_prefix: string } };
        const stored = await prisma.integrationApiKey.findUniqueOrThrow({ where: { key_prefix: key.key_prefix } });

        const catalog = await app.request("/api/integration/v1/catalog/outlets", { headers: { Authorization: `Bearer ${key.api_key}` } });
        expect(catalog.status).toBe(200);

        const detailText = await (await app.request(`${BASE}/it_pos`, { headers: auth(readToken) })).text();
        expect(detailText).not.toContain(key.api_key);
        expect(detailText).not.toContain(stored.key_hash);

        const put = await app.request(`${BASE}/it_pos`, { method: "PUT", headers: auth(superToken), body: JSON.stringify({ name: "POS Baru", code: "hijack" }) });
        expect(put.status).toBe(200);
        expect(((await put.json()) as { data: { code: string; name: string } }).data).toMatchObject({ code: "it_pos", name: "POS Baru" });

        const logs = await prisma.loggingActivity.findMany({ where: { email: SUPER_EMAIL } });
        expect(logs.length).toBeGreaterThanOrEqual(3);
        expect(JSON.stringify(logs)).not.toContain(key.api_key);
        expect(JSON.stringify(logs)).not.toContain(stored.key_hash);
    });

    test("revoke, suspend and scope removal cut off a cached key on the next request", async () => {
        await post("", superToken, { code: "it_cut", name: "Cut", scopes: ["integration:catalog:read"] });
        const { data: key } = (await (await post("/it_cut/keys", superToken, { label: "a" })).json()) as { data: { api_key: string; key_prefix: string } };
        const call = () => app.request("/api/integration/v1/catalog/outlets", { headers: { Authorization: `Bearer ${key.api_key}` } });
        expect((await call()).status).toBe(200);

        // Scope dicabut tidak bisa lewat PUT (scopes ≥1); simulasikan client lama tanpa scope via DB + PUT lain untuk invalidasi.
        await prisma.integrationClient.update({ where: { code: "it_cut" }, data: { scopes: [] } });
        expect((await call()).status).toBe(200); // masih ter-cache
        expect((await app.request(`${BASE}/it_cut`, { method: "PUT", headers: auth(superToken), body: JSON.stringify({ name: "Cut 2" }) })).status).toBe(200);
        expect((await call()).status).toBe(403);
        await prisma.integrationClient.update({ where: { code: "it_cut" }, data: { scopes: ["integration:catalog:read"] } });
        expect((await post("/it_cut/activate", superToken)).status).toBe(200);
        expect((await call()).status).toBe(200);

        expect((await post("/it_cut/suspend", superToken)).status).toBe(200);
        expect((await call()).status).toBe(403);
        expect((await post("/it_cut/activate", superToken)).status).toBe(200);
        expect((await call()).status).toBe(200);

        expect((await post(`/it_cut/keys/${key.key_prefix}/revoke`, superToken)).status).toBe(200);
        expect((await call()).status).toBe(401);
    });

    test("validation errors are 422 and unknown client is 404", async () => {
        expect((await post("", superToken, { code: "BAD CODE", name: "X1", scopes: [] })).status).toBe(422);
        expect((await post("/it_none/keys", superToken, { label: "a" })).status).toBe(404);
        expect((await post("/it_none/keys", superToken, { label: "a", expires_at: "2000-01-01T00:00:00Z" })).status).toBe(422);
        expect((await app.request(`${BASE}/it_none`, { headers: auth(readToken) })).status).toBe(404);
    });
});

describe("integration-client routes — stock outlets (BR5, BR18, AB12)", () => {
    const PREFIX = "icr2-";
    let manageToken = "";
    const put = (path: string, token: string, body: object) =>
        app.request(`${BASE}${path}`, { method: "PUT", headers: auth(token), body: JSON.stringify(body) });
    const logs = (code: string) => prisma.loggingActivity.findMany({
        where: { email: "ic-manage@test.local", description: { contains: code } }, orderBy: { id: "asc" },
    });

    beforeAll(async () => {
        manageToken = await encryptAccess({
            sub: TEST_STAFF_ID, role: "staff", perms: ["system:integration:read", "system:integration:manage"], is_system: false, email: "ic-manage@test.local",
        });
        await prisma.outlet.deleteMany({ where: { slug: { startsWith: PREFIX } } });
        await prisma.outlet.createMany({ data: ["mkg", "bsd"].map((key) => ({ slug: `${PREFIX}${key}`, code: `ICR2-${key.toUpperCase()}`, name: key })) });
    });
    beforeEach(async () => {
        await prisma.loggingActivity.deleteMany({ where: { email: "ic-manage@test.local" } });
    });
    afterAll(async () => {
        await cleanupIntegrationClients();
        await prisma.outlet.deleteMany({ where: { slug: { startsWith: PREFIX } } });
        await prisma.loggingActivity.deleteMany({ where: { email: "ic-manage@test.local" } });
    });

    test("the outlet search needs manage: 401, 403 for read-only, 422 for take 101, 200 before /:code", async () => {
        const path = `${BASE}/stock-location-options`;

        expect((await app.request(path)).status).toBe(401);
        expect((await app.request(path, { headers: auth(readToken) })).status).toBe(403);
        expect((await app.request(`${path}?take=101`, { headers: auth(manageToken) })).status).toBe(422);
        const res = await app.request(`${path}?search=ICR2-&take=5`, { headers: auth(manageToken) });

        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { items: unknown[] } };
        expect(body.data.items.length).toBeGreaterThanOrEqual(2);
        expect(body.data.items.every((item) => ResponseIntegrationStockLocationOptionSchema.safeParse(item).success)).toBe(true);
    });

    test("create and update answer with stock_outlets and write one summary log row with counts and codes", async () => {
        const created = await post("", manageToken, {
            code: "it_rsl", name: "POS", scopes: ["integration:stock:write"], stock_outlet_codes: ["ICR2-MKG"],
        });
        expect(created.status).toBe(201);
        expect(ResponseIntegrationClientDetailSchema.safeParse(((await created.json()) as { data: unknown }).data).success).toBe(true);

        const updated = await put("/it_rsl", manageToken, { stock_outlet_codes: ["ICR2-BSD"] });

        expect(updated.status).toBe(200);
        const data = ResponseIntegrationClientDetailSchema.parse(((await updated.json()) as { data: unknown }).data);
        expect(data.stock_outlets.map((outlet) => outlet.code)).toEqual(["ICR2-BSD"]);
        const rows = await logs("it_rsl");
        expect(rows.map((row) => row.activity)).toEqual(["CREATE", "UPDATE"]);
        expect(rows[1]!.description).toContain("outlet stok +1 -1 (+ICR2-BSD; -ICR2-MKG)");
    });

    test("the summary keeps both counts when long outlet codes reach the 255-character limit", async () => {
        const long = (side: string, index: number) => `ICR2-${side}${index}-`.padEnd(50, "X");
        await prisma.outlet.createMany({ data: ["A", "B"].flatMap((side) => [1, 2, 3, 4, 5].map((index) => ({
            slug: `${PREFIX}${side.toLowerCase()}${index}`, code: long(side, index), name: `${side}${index}`,
        }))) });
        const codes = (side: string) => [1, 2, 3, 4, 5].map((index) => long(side, index));
        expect((await post("", manageToken, { code: "it_rsl_long", name: "POS", scopes: ["integration:stock:write"], stock_outlet_codes: codes("A") })).status).toBe(201);

        expect((await put("/it_rsl_long", manageToken, { stock_outlet_codes: codes("B") })).status).toBe(200);

        const rows = await logs("it_rsl_long");
        expect(rows[1]!.description).toContain("outlet stok +5 -5");
        expect(rows[1]!.description.length).toBeLessThanOrEqual(255);
    });

    test("a save of the outlets needs manage: PUT answers 401 and 403 for read-only, and the outlets stay", async () => {
        expect((await post("", manageToken, { code: "it_rsl_auth", name: "POS", scopes: ["integration:stock:write"], stock_outlet_codes: ["ICR2-MKG"] })).status).toBe(201);
        const body = JSON.stringify({ stock_outlet_codes: ["ICR2-BSD"] });

        expect((await app.request(`${BASE}/it_rsl_auth`, { method: "PUT", headers: { "Content-Type": "application/json" }, body })).status).toBe(401);
        expect((await put("/it_rsl_auth", readToken, { stock_outlet_codes: ["ICR2-BSD"] })).status).toBe(403);

        const active = await prisma.integrationStockLocation.findMany({
            where: { client: { code: "it_rsl_auth" }, removed_at: null }, select: { outlet: { select: { code: true } } },
        });
        expect(active.map((row) => row.outlet.code)).toEqual(["ICR2-MKG"]);
    });

    test("a failed save answers 409 and writes no log row", async () => {
        expect((await post("", manageToken, { code: "it_rsl_a", name: "POS A", scopes: ["integration:stock:write"], stock_outlet_codes: ["ICR2-MKG"] })).status).toBe(201);
        expect((await post("", manageToken, { code: "it_rsl_b", name: "POS B", scopes: ["integration:stock:write"] })).status).toBe(201);
        await prisma.loggingActivity.deleteMany({ where: { email: "ic-manage@test.local" } });

        const res = await put("/it_rsl_b", manageToken, { stock_outlet_codes: ["ICR2-MKG"] });

        expect(res.status).toBe(409);
        expect(((await res.json()) as { code: string }).code).toBe("STOCK_LOCATION_ALREADY_ASSIGNED");
        expect(await logs("it_rsl_b")).toEqual([]);
    });
});
