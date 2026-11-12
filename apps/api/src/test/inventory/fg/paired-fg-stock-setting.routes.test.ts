import { describe, test, expect, beforeAll, beforeEach, afterAll } from "bun:test";
import { ResponseFGSchema } from "@erp/shared/inventory/fg/fg.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { resetDatabase, TEST_STAFF_ID } from "../../setup.js";

// FG README F1, F3, AB23, AC17 (plan T2).
const FG_ENDPOINT = "/api/app/inventory/fg";
const BUILDER_ENDPOINT = "/api/app/inventory/fg/builder";
const BASE = { name: "PFS Route FG", size: 77702, unit: "PCS" };
const SETTING_LOG = "count_fg_stock_in_rm_planning";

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

const storedSetting = async (code: string): Promise<boolean | undefined> =>
    (await prisma.finishGood.findUnique({ where: { code }, select: { count_fg_stock_in_rm_planning: true } }))
        ?.count_fg_stock_in_rm_planning;

const settingLogs = () =>
    prisma.loggingActivity.findMany({ where: { description: { contains: SETTING_LOG } }, orderBy: { id: "asc" } });

const createFG = async (code: string, setting?: boolean): Promise<string> => {
    const res = await request("POST", FG_ENDPOINT, { ...BASE, code, ...(setting === undefined ? {} : { count_fg_stock_in_rm_planning: setting }) }, fgWriter);
    expect(res.status).toBe(201);
    return ((await res.json()) as { data: { slug: string } }).data.slug;
};

beforeAll(async () => {
    // inventory:fg:write without inventory:fg:forecast:write (AB23).
    fgWriter = await mint(["inventory:fg:write", "inventory:fg:read"]);
    fgReader = await mint(["inventory:fg:read"]);
});

beforeEach(async () => {
    await resetDatabase();
});

afterAll(async () => {
    await resetDatabase();
});

describe("POST /inventory/fg — paired FG stock setting", () => {
    test("401 without a token, nothing written", async () => {
        const res = await request("POST", FG_ENDPOINT, { ...BASE, code: "PFS-RT-401", count_fg_stock_in_rm_planning: true });

        expect(res.status).toBe(401);
        expect(await storedSetting("PFS-RT-401")).toBeUndefined();
    });

    test("403 without inventory:fg:write, nothing written", async () => {
        const res = await request("POST", FG_ENDPOINT, { ...BASE, code: "PFS-RT-403", count_fg_stock_in_rm_planning: true }, fgReader);

        expect(res.status).toBe(403);
        expect(await storedSetting("PFS-RT-403")).toBeUndefined();
    });

    test("422 for a non-boolean value, nothing written", async () => {
        const res = await request("POST", FG_ENDPOINT, { ...BASE, code: "PFS-RT-422", count_fg_stock_in_rm_planning: "true" }, fgWriter);

        expect(res.status).toBe(422);
        expect(await storedSetting("PFS-RT-422")).toBeUndefined();
    });

    test("a caller without inventory:fg:forecast:write sets it, and the log names the value", async () => {
        const res = await request("POST", FG_ENDPOINT, { ...BASE, code: "PFS-RT-ON", count_fg_stock_in_rm_planning: true }, fgWriter);

        expect(res.status).toBe(201);
        expect(await storedSetting("PFS-RT-ON")).toBe(true);
        const logs = await settingLogs();
        expect(logs.map((log) => log.description)).toEqual([expect.stringContaining(`PFS-RT-ON`)]);
        expect(logs[0]!.description).toContain(`${SETTING_LOG}=true`);
    });

    test("writes off without the field (F1)", async () => {
        await createFG("PFS-RT-OFF");

        expect(await storedSetting("PFS-RT-OFF")).toBe(false);
        expect((await settingLogs())[0]!.description).toContain(`${SETTING_LOG}=false`);
    });
});

describe("POST /inventory/fg/builder — paired FG stock setting", () => {
    const builderBody = (code: string, setting: unknown) => ({ fg: { ...BASE, code, count_fg_stock_in_rm_planning: setting }, create_paired_rm: false });

    test("401 without a token", async () => {
        expect((await request("POST", BUILDER_ENDPOINT, builderBody("PFS-RB-401", true))).status).toBe(401);
        expect(await storedSetting("PFS-RB-401")).toBeUndefined();
    });

    test("403 without inventory:fg:write", async () => {
        expect((await request("POST", BUILDER_ENDPOINT, builderBody("PFS-RB-403", true), fgReader)).status).toBe(403);
        expect(await storedSetting("PFS-RB-403")).toBeUndefined();
    });

    test("422 for a non-boolean value", async () => {
        expect((await request("POST", BUILDER_ENDPOINT, builderBody("PFS-RB-422", 1), fgWriter)).status).toBe(422);
        expect(await storedSetting("PFS-RB-422")).toBeUndefined();
    });

    test("a caller without inventory:fg:forecast:write sets it, and the log names the value", async () => {
        const res = await request("POST", BUILDER_ENDPOINT, builderBody("PFS-RB-ON", true), fgWriter);

        expect(res.status).toBe(201);
        expect(await storedSetting("PFS-RB-ON")).toBe(true);
        expect((await settingLogs()).map((log) => log.description)).toEqual([
            expect.stringContaining(`${SETTING_LOG}=true`),
        ]);
    });
});

describe("PATCH /inventory/fg/:slug — paired FG stock setting", () => {
    test("401 without a token and 403 without inventory:fg:write keep the value", async () => {
        const slug = await createFG("PFS-RE-AUTH");

        const unauthenticated = await request("PATCH", `${FG_ENDPOINT}/${slug}`, { count_fg_stock_in_rm_planning: true });
        const forbidden = await request("PATCH", `${FG_ENDPOINT}/${slug}`, { count_fg_stock_in_rm_planning: true }, fgReader);

        expect(unauthenticated.status).toBe(401);
        expect(forbidden.status).toBe(403);
        expect(await storedSetting("PFS-RE-AUTH")).toBe(false);
    });

    test("422 for a non-boolean value keeps the value", async () => {
        const slug = await createFG("PFS-RE-422");

        const res = await request("PATCH", `${FG_ENDPOINT}/${slug}`, { count_fg_stock_in_rm_planning: null }, fgWriter);

        expect(res.status).toBe(422);
        expect(await storedSetting("PFS-RE-422")).toBe(false);
    });

    test("logs old → new on a change and nothing for the same value (F3)", async () => {
        const slug = await createFG("PFS-RE-LOG");
        await prisma.loggingActivity.deleteMany({});

        const changed = await request("PATCH", `${FG_ENDPOINT}/${slug}`, { count_fg_stock_in_rm_planning: true }, fgWriter);
        const same = await request("PATCH", `${FG_ENDPOINT}/${slug}`, { count_fg_stock_in_rm_planning: true }, fgWriter);
        const omitted = await request("PATCH", `${FG_ENDPOINT}/${slug}`, { name: "PFS renamed" }, fgWriter);

        expect([changed.status, same.status, omitted.status]).toEqual([200, 200, 200]);
        expect(await storedSetting("PFS-RE-LOG")).toBe(true);
        const logs = await settingLogs();
        expect(logs).toHaveLength(1);
        expect(logs[0]!.description).toContain(`${SETTING_LOG} false -> true`);
    });

    test("detail and list return the saved value and parse with ResponseFGSchema (AC17)", async () => {
        const slug = await createFG("PFS-RE-READ");
        await request("PATCH", `${FG_ENDPOINT}/${slug}`, { count_fg_stock_in_rm_planning: true }, fgWriter);

        const detailRes = await request("GET", `${FG_ENDPOINT}/${slug}`, undefined, fgReader);
        const listRes = await request("GET", `${FG_ENDPOINT}?search=PFS-RE-READ`, undefined, fgReader);

        expect(detailRes.status).toBe(200);
        expect(listRes.status).toBe(200);
        const detail = ResponseFGSchema.parse(((await detailRes.json()) as { data: unknown }).data);
        const items = ResponseFGSchema.array().parse(((await listRes.json()) as { data: { items: unknown[] } }).data.items);
        expect(detail.count_fg_stock_in_rm_planning).toBe(true);
        expect(items.map((item) => item.count_fg_stock_in_rm_planning)).toEqual([true]);
    });
});
