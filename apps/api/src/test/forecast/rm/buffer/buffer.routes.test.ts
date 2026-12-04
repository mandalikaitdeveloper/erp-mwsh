import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { z } from "zod";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../setup.js";
import {
    ResponseActiveRmForecastBufferSchema,
    ResponseRmForecastBufferListSchema,
    ResponseRmForecastBufferSchema,
} from "@erp/shared/forecast/rm/buffer.schema";

const BASE = "/api/app/forecast/rm/buffers";
const ACTOR_EMAIL = "buffer-routes@test.local";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const json = (token: string) => ({ ...auth(token), "content-type": "application/json" });

const ItemEnvelopeSchema = z.object({ status: z.literal("success"), data: ResponseRmForecastBufferSchema });
const ActiveEnvelopeSchema = z.object({ status: z.literal("success"), data: ResponseActiveRmForecastBufferSchema });
const ListEnvelopeSchema = z.object({ status: z.literal("success"), data: ResponseRmForecastBufferListSchema });

let superToken: string;
let noPermToken: string;
let forecastReadToken: string;
let rmReadToken: string;
let bufferToken: string;

async function cleanup(): Promise<void> {
    await prisma.rmForecastBuffer.deleteMany({});
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR_EMAIL } });
}

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: ACTOR_EMAIL });
    noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: ACTOR_EMAIL });
    forecastReadToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:read"], is_system: false, email: ACTOR_EMAIL });
    rmReadToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:read"], is_system: false, email: ACTOR_EMAIL });
    bufferToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:buffer"], is_system: false, email: ACTOR_EMAIL });
});

beforeEach(cleanup);
afterEach(cleanup);

const post = (body: unknown, token = bufferToken) => app.request(BASE, { method: "POST", headers: json(token), body: JSON.stringify(body) });
const patch = (id: number | string, body: unknown, token = bufferToken) =>
    app.request(`${BASE}/${id}`, { method: "PATCH", headers: json(token), body: JSON.stringify(body) });
const create = async (body: { name: string; percentage: number; is_active?: boolean }) => {
    const res = await post(body);
    expect(res.status).toBe(201);
    return ItemEnvelopeSchema.parse(await res.json()).data;
};

describe("buffers: authentication and authorization", () => {
    test("every route answers 401 without a token", async () => {
        for (const [method, path] of [["GET", BASE], ["GET", `${BASE}/active`], ["POST", BASE], ["PATCH", `${BASE}/1`], ["DELETE", `${BASE}/1`]] as const) {
            expect((await app.request(path, { method })).status).toBe(401);
        }
    });

    test("GET routes answer 403 without a read key (is_system: false)", async () => {
        expect((await app.request(BASE, { headers: auth(noPermToken) })).status).toBe(403);
        expect((await app.request(`${BASE}/active`, { headers: auth(noPermToken) })).status).toBe(403);
    });

    test("AC6: forecast:read alone or forecast:rm:read alone reads (200) and cannot write (403)", async () => {
        const body = { name: "AC6", percentage: 10 };
        const buffer = await create({ name: "AC6 seed", percentage: 5 });
        for (const token of [forecastReadToken, rmReadToken]) {
            expect((await app.request(BASE, { headers: auth(token) })).status).toBe(200);
            expect((await app.request(`${BASE}/active`, { headers: auth(token) })).status).toBe(200);
            expect((await post(body, token)).status).toBe(403);
            expect((await patch(buffer.id, { percentage: 6 }, token)).status).toBe(403);
            expect((await app.request(`${BASE}/${buffer.id}`, { method: "DELETE", headers: auth(token) })).status).toBe(403);
        }
        expect(await prisma.rmForecastBuffer.count()).toBe(1);
        expect((await prisma.rmForecastBuffer.findUniqueOrThrow({ where: { id: buffer.id } })).percentage.toNumber()).toBe(5);
    });

    test("forecast:rm:buffer alone can write but not read", async () => {
        expect((await post({ name: "Writer", percentage: 10 })).status).toBe(201);
        expect((await app.request(BASE, { headers: auth(bufferToken) })).status).toBe(403);
    });
});

describe("buffers: CRUD and activity log", () => {
    test("AC1: create active, list shows it, GET /active returns it; each mutation is logged once", async () => {
        const createRes = await post({ name: "Normal", percentage: 10, is_active: true });
        expect(createRes.status).toBe(201);
        const created = ItemEnvelopeSchema.parse(await createRes.json()).data;
        expect(created).toMatchObject({ name: "Normal", percentage: 10, is_active: true, created_by: ACTOR_EMAIL });
        expect("name_key" in created).toBe(false);

        const listRes = await app.request(BASE, { headers: auth(rmReadToken) });
        expect(listRes.status).toBe(200);
        const list = ListEnvelopeSchema.parse(await listRes.json()).data;
        expect(list.items.map((item) => item.name)).toEqual(["Normal"]);
        expect(list.items[0]?.is_active).toBe(true);

        const activeRes = await app.request(`${BASE}/active`, { headers: auth(forecastReadToken) });
        expect(activeRes.status).toBe(200);
        expect(ActiveEnvelopeSchema.parse(await activeRes.json()).data?.id).toBe(created.id);

        const patchRes = await patch(created.id, { name: "Normal 2", percentage: 11.5 });
        expect(patchRes.status).toBe(200);
        expect(ItemEnvelopeSchema.parse(await patchRes.json()).data).toMatchObject({ name: "Normal 2", percentage: 11.5, is_active: true });

        const deleteRes = await app.request(`${BASE}/${created.id}`, { method: "DELETE", headers: auth(bufferToken) });
        expect(deleteRes.status).toBe(200);

        const logs = await prisma.loggingActivity.findMany({ where: { email: ACTOR_EMAIL }, orderBy: { id: "asc" } });
        expect(logs.map((log) => log.activity)).toEqual(["CREATE", "UPDATE", "DELETE"]);
    });

    test("a system token passes every permission check", async () => {
        const res = await post({ name: "System", percentage: 7 }, superToken);
        expect(res.status).toBe(201);
        expect((await app.request(BASE, { headers: auth(superToken) })).status).toBe(200);
    });

    test("AC3: GET /active returns null after the active buffer is deactivated", async () => {
        const created = await create({ name: "Normal", percentage: 10, is_active: true });

        const patchRes = await patch(created.id, { is_active: false });
        expect(patchRes.status).toBe(200);

        const res = await app.request(`${BASE}/active`, { headers: auth(rmReadToken) });
        expect(res.status).toBe(200);
        expect(ActiveEnvelopeSchema.parse(await res.json()).data).toBeNull();
    });

    test("activation through PATCH switches the active buffer", async () => {
        const normal = await create({ name: "Normal", percentage: 10, is_active: true });
        const lebaran = await create({ name: "Lebaran", percentage: 25 });

        expect((await patch(lebaran.id, { is_active: true })).status).toBe(200);

        const active = ActiveEnvelopeSchema.parse(await (await app.request(`${BASE}/active`, { headers: auth(rmReadToken) })).json()).data;
        expect(active?.id).toBe(lebaran.id);
        expect((await prisma.rmForecastBuffer.findUniqueOrThrow({ where: { id: normal.id } })).is_active).toBe(false);
    });

    test("GET /buffers/active is not taken by /:rm_slug or /:id", async () => {
        const res = await app.request(`${BASE}/active`, { headers: auth(forecastReadToken) });

        expect(res.status).toBe(200);
        expect(ActiveEnvelopeSchema.safeParse(await res.json()).success).toBe(true);
    });

    test("the list echoes the page shape, filters, and orders active first", async () => {
        await create({ name: "Bravo", percentage: 5 });
        await create({ name: "Alpha", percentage: 5 });
        await create({ name: "Zulu", percentage: 5, is_active: true });

        const res = await app.request(`${BASE}?page=1&take=2`, { headers: auth(rmReadToken) });

        expect(res.status).toBe(200);
        const data = ListEnvelopeSchema.parse(await res.json()).data;
        expect(data).toMatchObject({ total: 3, page: 1, take: 2, query: { page: 1, take: 2 } });
        expect(data.items.map((item) => item.name)).toEqual(["Zulu", "Alpha"]);
        const filtered = ListEnvelopeSchema.parse(await (await app.request(`${BASE}?is_active=false&search=al`, { headers: auth(rmReadToken) })).json()).data;
        expect(filtered.items.map((item) => item.name)).toEqual(["Alpha"]);
    });
});

const NAME_DETAILS = [{ path: ["name"], message: "Nama buffer sudah dipakai" }];

describe("buffers: errors", () => {
    test("AC4: a duplicate name answers 409, also by case and spaces", async () => {
        await create({ name: "Normal", percentage: 10 });

        const res = await post({ name: " normal ", percentage: 12 });

        expect(res.status).toBe(409);
        const body = (await res.json()) as { message: string; details?: unknown };
        expect(body.message).toBe("Nama buffer sudah dipakai");
        expect(body.details).toEqual(NAME_DETAILS);
        expect(await prisma.rmForecastBuffer.count()).toBe(1);
    });

    test("AC4: percentage 0, 1000, and 10.123 answer 422", async () => {
        for (const percentage of [0, 1000, 10.123]) {
            expect((await post({ name: `P ${percentage}`, percentage })).status).toBe(422);
        }
        expect(await prisma.rmForecastBuffer.count()).toBe(0);
    });

    test("422 for an empty or too long name and an empty PATCH body", async () => {
        expect((await post({ name: "   ", percentage: 10 })).status).toBe(422);
        expect((await post({ name: "x".repeat(101), percentage: 10 })).status).toBe(422);
        const created = await create({ name: "Patch me", percentage: 10 });
        expect((await patch(created.id, {})).status).toBe(422);
    });

    test("AB1: a body with id, name_key, created_by, or an unknown field answers 422 and stores nothing", async () => {
        for (const extra of [{ id: 99 }, { name_key: "x" }, { created_by: "someone" }, { unknown: true }]) {
            expect((await post({ name: "Strict", percentage: 10, ...extra })).status).toBe(422);
        }
        expect(await prisma.rmForecastBuffer.count()).toBe(0);
        const created = await create({ name: "Strict patch", percentage: 10 });
        expect((await patch(created.id, { name_key: "x" })).status).toBe(422);
        expect((await patch(created.id, { id: 5 })).status).toBe(422);
    });

    test("list take: 500 is accepted, 501 is 422 VALIDATION_ERROR, and no take answers 25 (ADR 0026)", async () => {
        const max = await app.request(`${BASE}?take=500`, { headers: auth(rmReadToken) });
        expect(max.status).toBe(200);
        expect(ListEnvelopeSchema.parse(await max.json()).data.take).toBe(500);
        const over = await app.request(`${BASE}?take=501`, { headers: auth(rmReadToken) });
        expect(over.status).toBe(422);
        expect(((await over.json()) as { code: string }).code).toBe("VALIDATION_ERROR");
        expect(ListEnvelopeSchema.parse(await (await app.request(BASE, { headers: auth(rmReadToken) })).json()).data.take).toBe(25);
    });

    test("422 for an invalid list query and a non numeric id", async () => {
        expect((await app.request(`${BASE}?take=501`, { headers: auth(rmReadToken) })).status).toBe(422);
        expect((await app.request(`${BASE}?is_active=maybe`, { headers: auth(rmReadToken) })).status).toBe(422);
        expect((await patch("abc", { percentage: 5 })).status).toBe(422);
    });

    test("404 for an unknown id on PATCH and DELETE", async () => {
        expect((await patch(999_999, { percentage: 5 })).status).toBe(404);
        expect((await app.request(`${BASE}/999999`, { method: "DELETE", headers: auth(bufferToken) })).status).toBe(404);
        const logs = await prisma.loggingActivity.findMany({ where: { email: ACTOR_EMAIL } });
        expect(logs).toHaveLength(0);
    });

    test("F1: PATCH is_active true on an unknown id answers 404 and the old buffer stays active", async () => {
        const normal = await create({ name: "Normal", percentage: 10, is_active: true });

        expect((await patch(999_999, { is_active: true })).status).toBe(404);

        const rows = await prisma.rmForecastBuffer.findMany({ where: { is_active: true } });
        expect(rows.map((row) => row.id)).toEqual([normal.id]);
    });

    test("PATCH with a taken name answers 409", async () => {
        await create({ name: "One", percentage: 1 });
        const two = await create({ name: "Two", percentage: 2 });

        const res = await patch(two.id, { name: "one" });

        expect(res.status).toBe(409);
        expect(((await res.json()) as { details?: unknown }).details).toEqual(NAME_DETAILS);
    });
});
