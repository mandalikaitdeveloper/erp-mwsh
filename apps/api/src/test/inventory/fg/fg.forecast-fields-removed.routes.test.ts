import { describe, test, expect, beforeAll, afterEach } from "bun:test";
import { Hono } from "hono";
import { errorHandler } from "../../../middleware/error.handler.js";
import { requestId } from "../../../middleware/request.js";
import { authenticate } from "../../../middleware/auth.js";
import { requireActive } from "../../../middleware/active.js";
import fgRoute from "../../../modules/application/inventory/fg/fg.route.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";

// S8 BR13 / AC19: the old FG master has no Forecast Group or forecast parameter field.
// A client may still send them; the API ignores them and writes no parameter row.
const ALL_PERMS = getAllPermissions().map((p) => p.key);
const ENDPOINT = "/api/app/inventory/fg";

// Same middleware order as app.routes.ts, mounted on the FG route only. The full app also loads
// forecast settings, which this test does not need.
const app = new Hono().onError(errorHandler).use("*", requestId).route("/api/app", new Hono().use(authenticate).use(requireActive).route("/inventory/fg", fgRoute));
const CODE = "RT-AC19-FG";

let token: string;

const headers = () => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
const baseBody = { code: CODE, name: "AC19 Old FG", size: 88801, gender: "UNISEX", status: "ACTIVE" };
const forecastFields = {
    forecast_group: { id: "00000000-0000-0000-0000-000000000000", version: 1, role: "SINGLE" },
    forecast_group_change: { current: null, next: { id: "00000000-0000-0000-0000-000000000000", version: 1, role: "SINGLE" } },
    z_value: 2.33,
    lead_time: 45,
    distribution_percentage: 55,
    safety_percentage: 66,
};

async function cleanup() {
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "RT-AC19" } } });
    await prisma.finishGoodSize.deleteMany({ where: { size: 88801 } });
}

beforeAll(async () => {
    token = await encryptAccess({
        sub: TEST_SUPERADMIN_ID,
        role: "superadmin",
        perms: ALL_PERMS,
        is_system: true,
        email: "superadmin@test.local",
    });
    await cleanup();
});
afterEach(cleanup);

const paramRows = async (code: string) =>
    prisma.finishGoodForecastParam.findMany({ where: { fg: { code }, item_id: null } });

describe("old FG master ignores forecast fields (AC19)", () => {
    test("POST with forecast fields creates no parameter row and returns no forecast field", async () => {
        const res = await app.request(ENDPOINT, { method: "POST", headers: headers(), body: JSON.stringify({ ...baseBody, ...forecastFields }) });
        expect(res.status).toBe(201);
        const body = (await res.json()) as { data: Record<string, unknown> };
        expect(body.data).not.toHaveProperty("forecast_param");
        expect(body.data).not.toHaveProperty("forecast_group");
        expect(await paramRows(CODE)).toHaveLength(0);
    });

    test("PATCH with forecast fields leaves an existing parameter row unchanged", async () => {
        const created = await app.request(ENDPOINT, { method: "POST", headers: headers(), body: JSON.stringify(baseBody) });
        expect(created.status).toBe(201);
        const fg = await prisma.finishGood.findUniqueOrThrow({ where: { code: CODE } });
        await prisma.finishGoodForecastParam.upsert({
            where: { fg_id: fg.id },
            update: { z_value: 1.9, lead_time: 20, distribution_percentage: 10, safety_percentage: 15 },
            create: { fg_id: fg.id, z_value: 1.9, lead_time: 20, distribution_percentage: 10, safety_percentage: 15 },
        });
        const res = await app.request(`${ENDPOINT}/${fg.slug}`, { method: "PATCH", headers: headers(), body: JSON.stringify({ name: "AC19 Renamed", ...forecastFields }) });
        expect(res.status).toBe(200);
        const [row] = await paramRows(CODE);
        expect(row?.z_value?.toNumber()).toBe(1.9);
        expect(row?.lead_time).toBe(20);
        expect(row?.distribution_percentage.toNumber()).toBe(10);
        expect(row?.safety_percentage.toNumber()).toBe(15);
        expect(row?.forecast_group_id).toBeNull();
    });

    test("PATCH with forecast fields creates no parameter row when none exists", async () => {
        const created = await app.request(ENDPOINT, { method: "POST", headers: headers(), body: JSON.stringify(baseBody) });
        const { data } = (await created.json()) as { data: { slug: string } };
        const res = await app.request(`${ENDPOINT}/${data.slug}`, { method: "PATCH", headers: headers(), body: JSON.stringify(forecastFields) });
        expect(res.status).toBe(200);
        expect(await paramRows(CODE)).toHaveLength(0);
    });

    test("builder with forecast fields on fg creates no parameter row", async () => {
        const res = await app.request(`${ENDPOINT}/builder`, { method: "POST", headers: headers(), body: JSON.stringify({ fg: { ...baseBody, ...forecastFields } }) });
        expect(res.status).toBe(201);
        const body = (await res.json()) as { data: { fg: Record<string, unknown> } };
        expect(body.data.fg).not.toHaveProperty("forecast_param");
        expect(await paramRows(CODE)).toHaveLength(0);
    });
});
