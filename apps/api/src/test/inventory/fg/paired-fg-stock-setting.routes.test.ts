import { describe, test, expect, beforeAll, beforeEach, afterAll } from "bun:test";
import { ResponseFGSchema } from "@erp/shared/inventory/fg/fg.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { resetDatabase, TEST_STAFF_ID } from "../../setup.js";

// Replaces the paired FG stock setting tests (FG README F1–F3, forecast PS1–PS8, old plan T2): the item
// master removes the setting (README "Rules that this design replaces": one balance per item, IM8, IM13).
// These tests prove the setting is gone from the FG endpoints: no stored column on the item, no response
// field, no log line, and the strict edit body refuses it. The FG builder body is T6 (its builder tests).
const FG_ENDPOINT = "/api/app/inventory/fg";
const BASE = { name: "PFS Route FG", size: 77702, unit: "PCS" };
const SETTING = "count_fg_stock_in_rm_planning";

let fgWriter: string;
let fgReader: string;

const mint = (perms: string[]) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });

const request = (method: string, path: string, body?: unknown, token?: string) =>
    app.request(path, {
        method,
        headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

const settingLogs = () =>
    prisma.loggingActivity.findMany({ where: { description: { contains: SETTING } }, orderBy: { id: "asc" } });

const createFG = async (sku: string): Promise<string> => {
    const res = await request("POST", FG_ENDPOINT, { ...BASE, sku }, fgWriter);
    expect(res.status).toBe(201);
    return ((await res.json()) as { data: { slug: string } }).data.slug;
};

beforeAll(async () => {
    fgWriter = await mint(["inventory:fg:write", "inventory:fg:read"]);
    fgReader = await mint(["inventory:fg:read"]);
});

beforeEach(async () => {
    await resetDatabase();
});

afterAll(async () => {
    await resetDatabase();
});

describe("POST /inventory/fg — the removed paired FG stock setting", () => {
    test("401 without a token, nothing written", async () => {
        const res = await request("POST", FG_ENDPOINT, { ...BASE, sku: "PFS-RT-401" });

        expect(res.status).toBe(401);
        expect(await prisma.item.count({ where: { sku: "PFS-RT-401" } })).toBe(0);
    });

    test("403 without inventory:fg:write, nothing written", async () => {
        const res = await request("POST", FG_ENDPOINT, { ...BASE, sku: "PFS-RT-403", [SETTING]: true }, fgReader);

        expect(res.status).toBe(403);
        expect(await prisma.item.count({ where: { sku: "PFS-RT-403" } })).toBe(0);
    });

    test("the old field is dropped: 201, the response has no setting, and no log names it", async () => {
        const res = await request("POST", FG_ENDPOINT, { ...BASE, sku: "PFS-RT-ON", [SETTING]: true }, fgWriter);

        expect(res.status).toBe(201);
        const data = ((await res.json()) as { data: Record<string, unknown> }).data;
        expect(ResponseFGSchema.strict().safeParse(data).success).toBe(true);
        expect(data).not.toHaveProperty(SETTING);
        expect(await settingLogs()).toEqual([]);
    });
});

describe("PATCH /inventory/fg/:slug — the removed paired FG stock setting", () => {
    test("401 without a token and 403 without inventory:fg:write", async () => {
        const slug = await createFG("PFS-RE-AUTH");

        const unauthenticated = await request("PATCH", `${FG_ENDPOINT}/${slug}`, { name: "x" });
        const forbidden = await request("PATCH", `${FG_ENDPOINT}/${slug}`, { name: "x" }, fgReader);

        expect(unauthenticated.status).toBe(401);
        expect(forbidden.status).toBe(403);
    });

    test("422 for the old field on the strict edit body; the item is unchanged", async () => {
        const slug = await createFG("PFS-RE-422");
        const before = await prisma.item.findUniqueOrThrow({ where: { slug } });

        const res = await request("PATCH", `${FG_ENDPOINT}/${slug}`, { [SETTING]: true }, fgWriter);

        expect(res.status).toBe(422);
        expect(await prisma.item.findUniqueOrThrow({ where: { slug } })).toEqual(before);
        expect(await settingLogs()).toEqual([]);
    });

    test("detail and list parse with the strict ResponseFGSchema and carry no setting (AC21 replaced)", async () => {
        const slug = await createFG("PFS-RE-READ");

        const detailRes = await request("GET", `${FG_ENDPOINT}/${slug}`, undefined, fgReader);
        const listRes = await request("GET", `${FG_ENDPOINT}?search=PFS-RE-READ`, undefined, fgReader);

        expect(detailRes.status).toBe(200);
        expect(listRes.status).toBe(200);
        const detail = ResponseFGSchema.strict().parse(((await detailRes.json()) as { data: unknown }).data);
        const items = (((await listRes.json()) as { data: { items: unknown[] } }).data.items).map((item) => ResponseFGSchema.strict().parse(item));
        expect(detail).not.toHaveProperty(SETTING);
        expect(items.map((item) => item.slug)).toEqual([slug]);
    });
});
