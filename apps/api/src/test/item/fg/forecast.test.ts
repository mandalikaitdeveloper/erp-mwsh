import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";

// S8 T13: the forecast fields of the FG item (BR6, BR7, BR12; AC16, AC17, AC19b).
const PREFIX = "IFC-";
const URL = "/api/app/item/fg";
const UNIT = `${PREFIX}UNIT`;
const SIZE = 9921;
const EMAIL = "item-fg-forecast@test.local";

const tokens: Record<"editor" | "writer" | "noSettings" | "trasher", string> = { editor: "", writer: "", noSettings: "", trasher: "" };
const mint = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: EMAIL });
const json = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });

const body = (sku: string, overrides: Record<string, unknown> = {}) => ({
    sku,
    name: `${PREFIX}PARFUM`,
    category: `${PREFIX}Parfum`,
    unit: UNIT,
    size: SIZE,
    gender: "WOMEN",
    ...overrides,
});

async function cleanup(): Promise<void> {
    const groups = await prisma.forecastGroup.findMany({ where: { name: { startsWith: PREFIX } }, select: { id: true } });
    await prisma.forecastConfigHistory.deleteMany({ where: { group_id: { in: groups.map((group) => group.id) } } });
    await prisma.forecast.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.forecastGroup.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
    await prisma.loggingActivity.deleteMany({ where: { email: EMAIL } });
}

const seedGroup = (name: string) => prisma.forecastGroup.create({ data: { name: `${PREFIX}${name}`, name_key: `${PREFIX}${name}`.toLowerCase() } });
const post = (token: string, data: unknown) => app.request(URL, { method: "POST", headers: json(token), body: JSON.stringify(data) });
const put = (token: string, id: string, data: unknown) => app.request(`${URL}/${id}`, { method: "PUT", headers: json(token), body: JSON.stringify(data) });
const create = async (sku: string, overrides: Record<string, unknown> = {}) => {
    const response = await post(tokens.editor, body(sku, overrides));
    expect(response.status).toBe(201);
    return (await response.json() as { data: { id: string; version: number; forecast: { group: { id: string } | null } } }).data;
};
const paramOf = (itemId: string) => prisma.finishGoodForecastParam.findUnique({ where: { item_id: itemId } });
const updateBody = (version: number, overrides: Record<string, unknown> = {}) => {
    const { sku: _sku, ...rest } = body("unused", { version, ...overrides });
    return rest;
};

beforeAll(async () => {
    const base = ["item:fg:read", "item:fg:write"];
    tokens.editor = await mint([...base, "forecast:read", "forecast:settings"]);
    tokens.writer = await mint(base);
    tokens.noSettings = await mint([...base, "forecast:read"]);
    tokens.trasher = await mint([...base, "item:fg:delete"]);
});
beforeEach(cleanup);
afterAll(cleanup);

describe("FG item forecast: create", () => {
    test("AC16 a save with a group makes the item a member and bumps the group version", async () => {
        const group = await seedGroup("G1");
        const response = await post(tokens.editor, body(`${PREFIX}A1`, {
            forecast: { group: { id: group.id, version: group.version, role: "MAIN_BOTTLE" }, z_value: 1.96, lead_time: 21, safety_percentage: 5 },
        }));
        expect(response.status).toBe(201);
        const created = (await response.json() as { data: { id: string; forecast: { group: { id: string; role: string }; z_value: number; lead_time: number; safety_percentage: number } } }).data;
        expect(created.forecast).toMatchObject({ group: { id: group.id, role: "MAIN_BOTTLE" }, z_value: 1.96, lead_time: 21, safety_percentage: 5 });
        const param = await paramOf(created.id);
        expect(param?.forecast_group_id).toBe(group.id);
        expect(param?.item_type).toBe("FG");
        expect((await prisma.forecastGroup.findUniqueOrThrow({ where: { id: group.id } })).version).toBe(group.version + 1);
        expect(await prisma.forecastConfigHistory.count({ where: { group_id: group.id } })).toBe(1);
    });

    test("AC19b a save without forecast writes the defaults and no group", async () => {
        const created = await create(`${PREFIX}A2`);
        const param = await paramOf(created.id);
        expect(Number(param?.z_value)).toBe(1.65);
        expect(param?.lead_time).toBe(30);
        expect(Number(param?.safety_percentage)).toBe(0);
        expect(param?.forecast_group_id).toBeNull();
        expect(created.forecast).toMatchObject({ group: null, z_value: 1.65, lead_time: 30, safety_percentage: 0 });
    });

    test("AC17 only item:fg:write: a forecast field is 403 and saves nothing; a save without it is 201", async () => {
        const group = await seedGroup("G2");
        const refused = await post(tokens.writer, body(`${PREFIX}A3`, { forecast: { group: { id: group.id, version: group.version, role: null } } }));
        expect(refused.status).toBe(403);
        expect(await prisma.item.count({ where: { sku: `${PREFIX}A3` } })).toBe(0);
        expect((await post(tokens.noSettings, body(`${PREFIX}A4`, { forecast: { group: null, z_value: 2 } }))).status).toBe(403);
        expect((await post(tokens.writer, body(`${PREFIX}A5`))).status).toBe(201);
    });

    test("a stale group version is 409 and the item is not created", async () => {
        const group = await seedGroup("G3");
        const response = await post(tokens.editor, body(`${PREFIX}A6`, { forecast: { group: { id: group.id, version: group.version + 5, role: null } } }));
        expect(response.status).toBe(409);
        expect(await prisma.item.count({ where: { sku: `${PREFIX}A6` } })).toBe(0);
    });

    test("an unknown group is a field error", async () => {
        const response = await post(tokens.editor, body(`${PREFIX}A7`, { forecast: { group: { id: "00000000-0000-4000-8000-000000000000", version: 1, role: null } } }));
        expect(response.status).toBeGreaterThanOrEqual(400);
        expect(response.status).toBeLessThan(500);
        expect(response.status).not.toBe(409);
        expect(await prisma.item.count({ where: { sku: `${PREFIX}A7` } })).toBe(0);
    });
});

describe("FG item forecast: edit", () => {
    test("AC17 a forecast field in the edit is 403 without the forecast keys; an edit without it keeps the parameters", async () => {
        const created = await create(`${PREFIX}B1`, { forecast: { group: null, z_value: 2.1, lead_time: 10, safety_percentage: 3 } });
        expect((await put(tokens.writer, created.id, updateBody(created.version, { z_value: 1.7 }))).status).toBe(403);
        const ok = await put(tokens.writer, created.id, updateBody(created.version, { name: `${PREFIX}NEW` }));
        expect(ok.status).toBe(200);
        const param = await paramOf(created.id);
        expect([Number(param?.z_value), param?.lead_time, Number(param?.safety_percentage)]).toEqual([2.1, 10, 3]);
    });

    test("the scalars change without a group change", async () => {
        const created = await create(`${PREFIX}B2`);
        const response = await put(tokens.editor, created.id, updateBody(created.version, { z_value: 1.28, lead_time: 14, safety_percentage: 7.5 }));
        expect(response.status).toBe(200);
        const param = await paramOf(created.id);
        expect([Number(param?.z_value), param?.lead_time, Number(param?.safety_percentage)]).toEqual([1.28, 14, 7.5]);
    });

    test("forecast_change moves the item into a group, and out again, with history rows", async () => {
        const group = await seedGroup("G4");
        const created = await create(`${PREFIX}B3`);
        const joined = await put(tokens.editor, created.id, updateBody(created.version, {
            forecast_change: { current: null, next: { id: group.id, version: group.version, role: "VIAL" } },
        }));
        expect(joined.status).toBe(200);
        const joinedItem = (await joined.json() as { data: { version: number; forecast: { group: { id: string; role: string } } } }).data;
        expect(joinedItem.forecast.group).toMatchObject({ id: group.id, role: "VIAL" });
        const afterJoin = await prisma.forecastGroup.findUniqueOrThrow({ where: { id: group.id } });
        expect(afterJoin.version).toBe(group.version + 1);
        const left = await put(tokens.editor, created.id, updateBody(joinedItem.version, {
            forecast_change: { current: { id: group.id, version: afterJoin.version }, next: null },
        }));
        expect(left.status).toBe(200);
        expect((await paramOf(created.id))?.forecast_group_id).toBeNull();
        expect(await prisma.forecastConfigHistory.count({ where: { group_id: group.id } })).toBe(2);
    });

    test("a changed group version is 409 and nothing is saved", async () => {
        const group = await seedGroup("G5");
        const created = await create(`${PREFIX}B4`);
        const response = await put(tokens.editor, created.id, updateBody(created.version, {
            name: `${PREFIX}NOPE`,
            forecast_change: { current: null, next: { id: group.id, version: group.version + 3, role: null } },
        }));
        expect(response.status).toBe(409);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: created.id } })).name).toBe(`${PREFIX}PARFUM`);
        expect((await prisma.forecastGroup.findUniqueOrThrow({ where: { id: group.id } })).version).toBe(group.version);
    });

    test("an item already in another group is 409", async () => {
        const first = await seedGroup("G6");
        const second = await seedGroup("G7");
        const created = await create(`${PREFIX}B5`, { forecast: { group: { id: first.id, version: first.version, role: null } } });
        const response = await put(tokens.editor, created.id, updateBody(created.version, {
            forecast_change: { current: null, next: { id: second.id, version: second.version, role: null } },
        }));
        expect(response.status).toBe(409);
        expect((await paramOf(created.id))?.forecast_group_id).toBe(first.id);
    });

    test("forecast_change needs the forecast keys", async () => {
        const group = await seedGroup("G8");
        const created = await create(`${PREFIX}B6`);
        const response = await put(tokens.noSettings, created.id, updateBody(created.version, {
            forecast_change: { current: null, next: { id: group.id, version: group.version, role: null } },
        }));
        expect(response.status).toBe(403);
    });
});

describe("FG item forecast: read and list", () => {
    test("the list filters by forecast_group_id and by none; detail shows forecast", async () => {
        const group = await seedGroup("G9");
        const inGroup = await create(`${PREFIX}C1`, { forecast: { group: { id: group.id, version: group.version, role: "SINGLE" } } });
        const alone = await create(`${PREFIX}C2`);
        const skus = async (query: string) => {
            const response = await app.request(`${URL}?${query}&search=${PREFIX}`, { headers: json(tokens.writer) });
            expect(response.status).toBe(200);
            return (await response.json() as { data: { items: Array<{ sku: string }> } }).data.items.map((item) => item.sku).sort();
        };
        expect(await skus(`forecast_group_id=${group.id}`)).toEqual([`${PREFIX}C1`]);
        expect(await skus("forecast_group_id=none")).toEqual([`${PREFIX}C2`]);
        const detail = await app.request(`${URL}/${inGroup.id}`, { headers: json(tokens.writer) });
        expect((await detail.json() as { data: { forecast: { group: { name: string } } } }).data.forecast.group.name).toBe(`${PREFIX}G9`);
        const aloneDetail = await app.request(`${URL}/${alone.id}`, { headers: json(tokens.writer) });
        expect((await aloneDetail.json() as { data: { forecast: { group: null } } }).data.forecast.group).toBeNull();
    });
});

describe("FG item forecast: permanent delete (L290)", () => {
    const trash = async (id: string) => expect((await app.request(`${URL}/${id}`, { method: "DELETE", headers: json(tokens.trasher) })).status).toBe(200);
    const seedForecastRow = (itemId: string) =>
        prisma.forecast.create({
            data: { item_id: itemId, item_type: "FG", month: 1, year: 2031, base_forecast: 1, final_forecast: 1, forecast_for: new Date("2031-01-01"), generated_in: new Date("2030-12-01") },
        });

    test("an item with only its parameter row is deleted, and the row goes with it", async () => {
        const created = await create(`${PREFIX}D0`);
        await trash(created.id);
        const response = await app.request(`${URL}/${created.id}/permanent`, { method: "DELETE", headers: json(tokens.trasher) });
        expect(response.status).toBe(200);
        expect(await prisma.item.count({ where: { id: created.id } })).toBe(0);
        expect(await paramOf(created.id)).toBeNull();
    });

    test("an item with a forecast row stays: 409 ITEM_HAS_FORECAST, and Clean Trash skips it", async () => {
        const kept = await create(`${PREFIX}D1`);
        const plain = await create(`${PREFIX}D2`);
        await seedForecastRow(kept.id);
        await trash(kept.id);
        const response = await app.request(`${URL}/${kept.id}/permanent`, { method: "DELETE", headers: json(tokens.trasher) });
        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({ code: "ITEM_HAS_FORECAST" });
        expect(await prisma.item.count({ where: { id: kept.id } })).toBe(1);
        await trash(plain.id);
        const clean = await app.request(`${URL}/trash`, { method: "DELETE", headers: json(tokens.trasher) });
        expect(clean.status).toBe(200);
        expect(await clean.json()).toMatchObject({ data: { count: 1, skipped: 1 } });
        expect(await prisma.item.count({ where: { id: kept.id } })).toBe(1);
        expect(await prisma.item.count({ where: { id: plain.id } })).toBe(0);
    });
});

describe("item list: forecast group (BR12, D09)", () => {
    const listBody = async (type: "fg" | "rm", token: string) => {
        const response = await app.request(`/api/app/item/${type}?take=100`, { headers: json(token) });
        expect(response.status).toBe(200);
        return (await response.json() as { data: { items: Array<{ sku: string; forecast?: { group: { id: number; name: string } | null } }> } }).data.items;
    };

    test("the FG list returns the group name of a grouped item and a null group for an ungrouped one", async () => {
        const group = await seedGroup("L1");
        await create(`${PREFIX}L1`, { forecast: { group: { id: group.id, version: group.version, role: "MAIN_BOTTLE" } } });
        await create(`${PREFIX}L2`);
        const items = await listBody("fg", tokens.editor);
        expect(items.find((item) => item.sku === `${PREFIX}L1`)?.forecast?.group).toMatchObject({ id: group.id, name: group.name });
        expect(items.find((item) => item.sku === `${PREFIX}L2`)?.forecast?.group).toBeNull();
    });

    test("the RM list has no forecast field", async () => {
        const rmToken = await mint(["item:rm:read", "item:rm:write"]);
        const response = await app.request("/api/app/item/rm", {
            method: "POST",
            headers: json(rmToken),
            body: JSON.stringify({ sku: `${PREFIX}R1`, name: `${PREFIX}RM`, category: `${PREFIX}Parfum`, unit: UNIT }),
        });
        expect(response.status).toBe(201);
        const items = await listBody("rm", rmToken);
        const row = items.find((item) => item.sku === `${PREFIX}R1`);
        expect(row).toBeDefined();
        expect(row).not.toHaveProperty("forecast");
    });
});
