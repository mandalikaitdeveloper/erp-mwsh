import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { z } from "zod";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { ResponseRmRecommendationSettingSchema } from "@erp/shared/forecast/rm/recommendation-settings.schema";

const BASE = "/api/app/forecast/rm/settings";
const ACTOR_EMAIL = "rm-recommendation-settings@test.local";
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ ...auth(t), "content-type": "application/json" });

const ListEnvelopeSchema = z.object({ status: z.literal("success"), data: ResponseRmRecommendationSettingSchema.array().length(4) });
const ItemEnvelopeSchema = z.object({ status: z.literal("success"), data: ResponseRmRecommendationSettingSchema });

let superToken: string;
let noPermToken: string;
let readToken: string;
let adjustToken: string;
let horizonToken: string;

async function resetSettings() {
    await prisma.rmRecommendationSetting.deleteMany();
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR_EMAIL } });
}

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
    noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: ACTOR_EMAIL });
    readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:read"], is_system: false, email: ACTOR_EMAIL });
    adjustToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:read", "forecast:rm:adjust"], is_system: false, email: ACTOR_EMAIL });
    horizonToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:read", "forecast:rm:horizon-settings"], is_system: false, email: ACTOR_EMAIL });
});

beforeEach(resetSettings);
afterEach(resetSettings);

describe("RM recommendation settings authentication and authorization", () => {
    test("GET: 401 without a token", async () => {
        expect((await app.request(BASE)).status).toBe(401);
    });
    test("GET: 403 without forecast:rm:read (is_system: false)", async () => {
        expect((await app.request(BASE, { headers: auth(noPermToken) })).status).toBe(403);
    });
    test("PUT: 401 without a token", async () => {
        const res = await app.request(`${BASE}/FFO`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ need_horizon: 6, open_po_months: 2 }) });
        expect(res.status).toBe(401);
    });
    test("PUT: 403 for forecast:rm:adjust alone — horizon settings need their own key", async () => {
        const res = await app.request(`${BASE}/FFO`, { method: "PUT", headers: json(adjustToken), body: JSON.stringify({ need_horizon: 6, open_po_months: 2 }) });
        expect(res.status).toBe(403);
    });
    test("system position bypasses the key check", async () => {
        const res = await app.request(`${BASE}/FFO`, { method: "PUT", headers: json(superToken), body: JSON.stringify({ need_horizon: 6, open_po_months: 2 }) });
        expect(res.status).toBe(200);
    });
});

describe("GET /api/app/forecast/rm/settings", () => {
    test("200 returns one default row (4 / 3) per planning group, creating missing rows", async () => {
        const res = await app.request(BASE, { headers: auth(readToken) });
        expect(res.status).toBe(200);
        const parsed = ListEnvelopeSchema.parse(await res.json());
        expect(parsed.data.map((row) => [row.group, row.need_horizon, row.open_po_months, row.updated_by])).toEqual([
            ["FFO", 4, 3, null], ["FP_IMPORT", 4, 3, null], ["FP_LOCAL", 4, 3, null], ["TESTER", 4, 3, null],
        ]);
    });

    test("200 returns the TESTER row with its saved horizons", async () => {
        await app.request(`${BASE}/TESTER`, { method: "PUT", headers: json(horizonToken), body: JSON.stringify({ need_horizon: 5, open_po_months: 2 }) });
        const parsed = ListEnvelopeSchema.parse(await (await app.request(BASE, { headers: auth(readToken) })).json());
        expect(parsed.data.find((row) => row.group === "TESTER")).toMatchObject({ need_horizon: 5, open_po_months: 2, updated_by: ACTOR_EMAIL });
    });

    test("reading is side-effect free: a second GET keeps updated_at of an edited row", async () => {
        await app.request(`${BASE}/FFO`, { method: "PUT", headers: json(horizonToken), body: JSON.stringify({ need_horizon: 6, open_po_months: 2 }) });
        const first = ListEnvelopeSchema.parse(await (await app.request(BASE, { headers: auth(readToken) })).json());
        await new Promise((resolve) => setTimeout(resolve, 20));
        const second = ListEnvelopeSchema.parse(await (await app.request(BASE, { headers: auth(readToken) })).json());
        expect(second.data.map((row) => row.updated_at.toISOString())).toEqual(first.data.map((row) => row.updated_at.toISOString()));
        expect(second.data[0]).toMatchObject({ group: "FFO", need_horizon: 6, updated_by: ACTOR_EMAIL });
    });
});

describe("PUT /api/app/forecast/rm/settings/:group", () => {
    test("200 persists horizons for that group only, stamps the actor and logs activity", async () => {
        const res = await app.request(`${BASE}/FP_IMPORT`, { method: "PUT", headers: json(horizonToken), body: JSON.stringify({ need_horizon: 6, open_po_months: 2 }) });
        expect(res.status).toBe(200);
        const parsed = ItemEnvelopeSchema.parse(await res.json());
        expect(parsed.data).toMatchObject({ group: "FP_IMPORT", need_horizon: 6, open_po_months: 2, updated_by: ACTOR_EMAIL });

        const list = ListEnvelopeSchema.parse(await (await app.request(BASE, { headers: auth(readToken) })).json());
        expect(list.data.map((row) => [row.group, row.need_horizon, row.open_po_months])).toEqual([
            ["FFO", 4, 3], ["FP_IMPORT", 6, 2], ["FP_LOCAL", 4, 3], ["TESTER", 4, 3],
        ]);
        const log = await prisma.loggingActivity.findFirst({ where: { email: ACTOR_EMAIL }, orderBy: { created_at: "desc" } });
        expect(log?.description).toContain("FP_IMPORT");
    });

    test("200 persists horizons for TESTER only, stamps the actor and logs activity", async () => {
        const res = await app.request(`${BASE}/TESTER`, { method: "PUT", headers: json(horizonToken), body: JSON.stringify({ need_horizon: 7, open_po_months: 1 }) });
        expect(res.status).toBe(200);
        const parsed = ItemEnvelopeSchema.parse(await res.json());
        expect(parsed.data).toMatchObject({ group: "TESTER", need_horizon: 7, open_po_months: 1, updated_by: ACTOR_EMAIL });

        const list = ListEnvelopeSchema.parse(await (await app.request(BASE, { headers: auth(readToken) })).json());
        expect(list.data.map((row) => [row.group, row.need_horizon, row.open_po_months])).toEqual([
            ["FFO", 4, 3], ["FP_IMPORT", 4, 3], ["FP_LOCAL", 4, 3], ["TESTER", 7, 1],
        ]);
        const log = await prisma.loggingActivity.findFirst({ where: { email: ACTOR_EMAIL }, orderBy: { created_at: "desc" } });
        expect(log?.description).toContain("TESTER");
    });

    test("400 for an unknown group or an out-of-range horizon", async () => {
        const unknownGroup = await app.request(`${BASE}/ALL`, { method: "PUT", headers: json(horizonToken), body: JSON.stringify({ need_horizon: 6, open_po_months: 2 }) });
        expect(unknownGroup.status).toBe(400);
        const outOfRange = await app.request(`${BASE}/FFO`, { method: "PUT", headers: json(horizonToken), body: JSON.stringify({ need_horizon: 13, open_po_months: 2 }) });
        expect(outOfRange.status).toBe(400);
        const missing = await app.request(`${BASE}/FFO`, { method: "PUT", headers: json(horizonToken), body: JSON.stringify({ need_horizon: 6 }) });
        expect(missing.status).toBe(400);
    });
});

describe("saved horizons override the recommendation query", () => {
    test("GET /forecast/rm?group= echoes the stored horizon and po_months instead of the request values", async () => {
        await app.request(`${BASE}/FFO`, { method: "PUT", headers: json(horizonToken), body: JSON.stringify({ need_horizon: 7, open_po_months: 5 }) });
        const res = await app.request("/api/app/forecast/rm?group=FFO&horizon=2&po_months=1&start_month=1&start_year=2026", { headers: auth(readToken) });
        expect(res.status).toBe(200);
        const body = await res.json() as { data: { query: { horizon?: number; po_months?: number } } };
        expect(body.data.query.horizon).toBe(7);
        expect(body.data.query.po_months).toBe(5);
    });

    test("GET /forecast/rm without a group keeps the request horizon", async () => {
        await app.request(`${BASE}/FFO`, { method: "PUT", headers: json(horizonToken), body: JSON.stringify({ need_horizon: 7, open_po_months: 5 }) });
        const res = await app.request("/api/app/forecast/rm?horizon=2&po_months=1&start_month=1&start_year=2026", { headers: auth(readToken) });
        expect(res.status).toBe(200);
        const body = await res.json() as { data: { query: { horizon?: number; po_months?: number } } };
        expect(body.data.query.horizon).toBe(2);
        expect(body.data.query.po_months).toBe(1);
    });

    test("POST /forecast/rm/report/print with a group builds periods from the stored horizons, not the request", async () => {
        await app.request(`${BASE}/FP_LOCAL`, { method: "PUT", headers: json(horizonToken), body: JSON.stringify({ need_horizon: 9, open_po_months: 4 }) });
        const res = await app.request("/api/app/forecast/rm/report/print", {
            method: "POST", headers: json(readToken),
            body: JSON.stringify({ scope: "ALL", query: { group: "FP_LOCAL", horizon: 1, po_months: 1, start_month: 1, start_year: 2026 } }),
        });
        expect(res.status).toBe(200);
        const body = await res.json() as { data: { periods: unknown[]; po_periods: unknown[] } };
        expect(body.data.periods).toHaveLength(9);
        expect(body.data.po_periods).toHaveLength(4);
    });

    test("POST /forecast/rm/report/print with TESTER is titled Rekomendasi Kertas Tester and uses its stored horizons", async () => {
        await app.request(`${BASE}/TESTER`, { method: "PUT", headers: json(horizonToken), body: JSON.stringify({ need_horizon: 5, open_po_months: 2 }) });
        const res = await app.request("/api/app/forecast/rm/report/print", {
            method: "POST", headers: json(readToken),
            body: JSON.stringify({ scope: "ALL", query: { group: "TESTER", horizon: 1, po_months: 1, start_month: 1, start_year: 2026 } }),
        });
        expect(res.status).toBe(200);
        const body = await res.json() as { data: { title: string; periods: unknown[]; po_periods: unknown[] } };
        expect(body.data.title).toBe("Rekomendasi Kertas Tester");
        expect(body.data.periods).toHaveLength(5);
        expect(body.data.po_periods).toHaveLength(2);
    });

    test("POST /forecast/rm/report/print without a group keeps the request horizons", async () => {
        await app.request(`${BASE}/FP_LOCAL`, { method: "PUT", headers: json(horizonToken), body: JSON.stringify({ need_horizon: 9, open_po_months: 4 }) });
        const res = await app.request("/api/app/forecast/rm/report/print", {
            method: "POST", headers: json(readToken),
            body: JSON.stringify({ scope: "ALL", query: { horizon: 2, po_months: 1, start_month: 1, start_year: 2026 } }),
        });
        expect(res.status).toBe(200);
        const body = await res.json() as { data: { periods: unknown[]; po_periods: unknown[] } };
        expect(body.data.periods).toHaveLength(2);
        expect(body.data.po_periods).toHaveLength(1);
    });
});
