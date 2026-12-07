import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions, PERMISSIONS } from "../../../lib/permissions.js";
import {
    ResponseConvertUnitSchema,
    ResponseUnitConversionSchema,
    type RequestCreateUnitConversionDTO,
    type ResponseUnitConversionDTO,
} from "../../../modules/application/master/unit-conversion/unit-conversion.schema.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";

const PREFIX = "UOM-CONV-RT-";
const SLUG_PREFIX = PREFIX.toLowerCase();
const EMAIL_SUFFIX = "@uom-conv-route.test.local";
const BASE = "/api/app/master/unit-conversion";
const NAME = `${PREFIX}Absorb 0.6MM`;
const FG_SIZE = 9923;
const NOT_IN_CONVERSION_MESSAGE = "Satuan tidak ada di konversi ini";
const ALL_PERMS = getAllPermissions().map((permission) => permission.key);
const P = PERMISSIONS;

type Ids = Record<"kg" | "pack" | "lembar" | "ktp" | "ktl" | "pel" | "ml", number>;
let ids: Ids;
const tokens = {} as Record<"super" | "none" | "unitRead" | "itemRmWrite" | "itemFgWrite" | "otherWrites" | "createOnly" | "updateOnly" | "deleteOnly", string>;

const tokenFor = (name: string, perms: string[], is_system = false) =>
    encryptAccess({ sub: is_system ? TEST_SUPERADMIN_ID : TEST_STAFF_ID, role: is_system ? "superadmin" : "staff", perms, is_system, email: `${name}${EMAIL_SUFFIX}` });

const auth = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });

const call = (method: string, path: string, token: string | null, body?: unknown) =>
    app.request(`${BASE}${path}`, {
        method,
        headers: token ? auth(token) : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
    });

async function cleanup(): Promise<void> {
    await prisma.productionRecipeLine.deleteMany({ where: { OR: [{ recipe: { item: { sku: { startsWith: PREFIX } } } }, { component: { sku: { startsWith: PREFIX } } }] } });
    await prisma.productionRecipe.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.unitConversion.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
    await prisma.finishGoodSize.deleteMany({ where: { size: FG_SIZE } });
    await prisma.unit.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
    await prisma.loggingActivity.deleteMany({ where: { email: { endsWith: EMAIL_SUFFIX } } });
}

const seedUnit = async (label: string): Promise<number> =>
    (await prisma.unit.create({ data: { name: `${PREFIX}${label}`, slug: `${SLUG_PREFIX}${label.toLowerCase().replaceAll(" ", "-")}` } })).id;

beforeAll(async () => {
    tokens.super = await tokenFor("super", ALL_PERMS, true);
    tokens.none = await tokenFor("none", []);
    tokens.unitRead = await tokenFor("unit-read", [P.master.unitRead]);
    tokens.itemRmWrite = await tokenFor("item-rm-write", [P.item.rmWrite]);
    tokens.itemFgWrite = await tokenFor("item-fg-write", [P.item.fgWrite]);
    // Every key a conversion route could take, except the one under test (AB1).
    const unitKeys = [P.master.unitRead, P.master.unitCreate, P.master.unitUpdate, P.master.unitDelete];
    tokens.otherWrites = await tokenFor("other-writes", [P.item.rmRead, P.item.fgRead, P.item.rmDelete]);
    tokens.createOnly = await tokenFor("create-only", unitKeys.filter((key) => key !== P.master.unitCreate));
    tokens.updateOnly = await tokenFor("update-only", unitKeys.filter((key) => key !== P.master.unitUpdate));
    tokens.deleteOnly = await tokenFor("delete-only", unitKeys.filter((key) => key !== P.master.unitDelete));
});

beforeEach(async () => {
    await cleanup();
    ids = {
        kg: await seedUnit("KG"),
        pack: await seedUnit("PACK"),
        lembar: await seedUnit("LEMBAR"),
        ktp: await seedUnit("PCS KTP"),
        ktl: await seedUnit("PCS KTL"),
        pel: await seedUnit("PCS KTP-PEL"),
        ml: await seedUnit("ML"),
    };
});
afterEach(cleanup);
afterAll(cleanup);

const level = (parent: number, parentQuantity: number, child: number, childQuantity: number) => ({
    parent_unit_id: parent,
    parent_quantity: parentQuantity,
    child_unit_id: child,
    child_quantity: childQuantity,
});

const absorbBody = (packQuantity = 150, name = NAME): RequestCreateUnitConversionDTO => ({
    name,
    base_unit_id: ids.kg,
    levels: [
        level(ids.kg, 5000, ids.pack, packQuantity),
        level(ids.pack, 1, ids.lembar, 100),
        level(ids.lembar, 1, ids.ktp, 232),
        level(ids.lembar, 1, ids.ktl, 256),
        level(ids.lembar, 1, ids.pel, 580),
    ],
});

const createAbsorb = async (): Promise<ResponseUnitConversionDTO> => {
    const response = await call("POST", "", tokens.super, absorbBody());
    expect(response.status).toBe(201);
    return ResponseUnitConversionSchema.parse(((await response.json()) as { data: unknown }).data);
};

const seedItem = async (conversionId: number, sku = `${PREFIX}RM-1`) => {
    const category = await prisma.itemCategory.upsert({
        where: { slug: `${SLUG_PREFIX}cat` },
        update: {},
        create: { slug: `${SLUG_PREFIX}cat`, name: `${PREFIX}Category` },
    });
    return prisma.item.create({
        data: { sku, type: "RM", name: `${PREFIX}Item`, category_id: category.id, unit_id: ids.kg, unit_conversion_id: conversionId },
    });
};

// F1 (BR46): an FG item whose recipe holds one line of the component in the given unit.
const seedLine = async (componentId: string, unitId: number | null, fgSku = `${PREFIX}KTP-GOR`, trashed = false) => {
    const category = await prisma.itemCategory.upsert({
        where: { slug: `${SLUG_PREFIX}cat` },
        update: {},
        create: { slug: `${SLUG_PREFIX}cat`, name: `${PREFIX}Category` },
    });
    const size = await prisma.finishGoodSize.upsert({ where: { size: FG_SIZE }, update: {}, create: { size: FG_SIZE } });
    const fg = await prisma.item.create({
        data: {
            sku: fgSku,
            type: "FG",
            name: `${PREFIX}Parfum`,
            category_id: category.id,
            unit_id: ids.ml,
            size_id: size.id,
            gender: "WOMEN",
            deleted_at: trashed ? new Date() : null,
        },
    });
    await prisma.productionRecipe.create({
        data: { item_id: fg.id, item_type: "FG", created_by: "seed@test.local", lines: { create: [{ component_item_id: componentId, quantity: 1, unit_id: unitId }] } },
    });
    return fg;
};

const errorOf = async (response: Response) =>
    (await response.json()) as { code: string; message: string; details?: Array<{ path: Array<string | number>; message: string }> };

const activityOf = (name: string, activity: "CREATE" | "UPDATE" | "DELETE") =>
    prisma.loggingActivity.findMany({ where: { email: `${name}${EMAIL_SUFFIX}`, activity }, orderBy: { id: "asc" } });

describe("master unit-conversion routes", () => {
    test("requires a token on every endpoint", async () => {
        const conversion = await createAbsorb();
        const endpoints = [
            { method: "GET", path: "" },
            { method: "GET", path: `/${conversion.id}` },
            { method: "GET", path: `/${conversion.id}/convert?quantity=1&from_unit_id=${ids.kg}&to_unit_id=${ids.pack}` },
            { method: "POST", path: "", body: absorbBody(150, `${PREFIX}Anonymous`) },
            { method: "PUT", path: `/${conversion.id}`, body: { ...absorbBody(), version: conversion.version } },
            { method: "DELETE", path: `/${conversion.id}` },
        ];

        const statuses = await Promise.all(endpoints.map(async ({ method, path, body }) =>
            `${method} ${path} ${(await call(method, path, null, body)).status}`));

        expect(statuses).toEqual(endpoints.map(({ method, path }) => `${method} ${path} 401`));
        expect(await prisma.unitConversion.count({ where: { name: { startsWith: PREFIX } } })).toBe(1);
    });

    test("S01: lets an active account without a permission read the list", async () => {
        const conversion = await createAbsorb();
        await seedItem(conversion.id);

        const response = await call("GET", `?search=${encodeURIComponent(PREFIX)}`, tokens.none);

        expect(response.status).toBe(200);
        const body = (await response.json()) as { data: { items: Array<{ id: number; name: string; unit_count: number; item_count: number }> } };
        expect(body.data.items).toEqual([expect.objectContaining({ id: conversion.id, name: NAME, unit_count: 6, item_count: 1 })]);
    });

    test("S01: answers 403 on the list and on the detail for an account that is not active", async () => {
        const conversion = await createAbsorb();
        // The list has no requirePerm, so only the requireActive mount of app.routes.ts stops this account.
        // The token account TEST_STAFF_ID is seeded; restore its status in finally.
        await prisma.account.update({ where: { id: TEST_STAFF_ID }, data: { status: "SUSPENDED" } });
        try {
            const list = await call("GET", `?search=${encodeURIComponent(PREFIX)}`, tokens.none);
            const detail = await call("GET", `/${conversion.id}`, tokens.unitRead);

            expect([list.status, detail.status]).toEqual([403, 403]);
            expect((await errorOf(list)).message).toBe("Account is not active");
        } finally {
            await prisma.account.update({ where: { id: TEST_STAFF_ID }, data: { status: "ACTIVE" } });
        }

        const again = await call("GET", `?search=${encodeURIComponent(PREFIX)}`, tokens.none);
        expect(again.status).toBe(200);
    });

    test("rejects an invalid list query with 422", async () => {
        const response = await call("GET", "?take=101", tokens.none);

        expect(response.status).toBe(422);
    });

    describe("GET /:id (A6)", () => {
        test("answers 200 with master:unit:read", async () => {
            const conversion = await createAbsorb();

            const response = await call("GET", `/${conversion.id}`, tokens.unitRead);

            expect(response.status).toBe(200);
            const data = ResponseUnitConversionSchema.parse(((await response.json()) as { data: unknown }).data);
            expect(data.units.map(({ unit }) => unit.name)).toContain(`${PREFIX}LEMBAR`);
        });

        test("answers 200 with only item:rm:write or only item:fg:write", async () => {
            const conversion = await createAbsorb();

            const rm = await call("GET", `/${conversion.id}`, tokens.itemRmWrite);
            const fg = await call("GET", `/${conversion.id}`, tokens.itemFgWrite);

            expect([rm.status, fg.status]).toEqual([200, 200]);
        });

        test("answers 403 without master:unit:read and without an item write key", async () => {
            const conversion = await createAbsorb();

            const none = await call("GET", `/${conversion.id}`, tokens.none);
            const other = await call("GET", `/${conversion.id}`, tokens.otherWrites);

            expect([none.status, other.status]).toEqual([403, 403]);
        });

        test("answers 404 for an unknown id and 422 for a bad id", async () => {
            const missing = await call("GET", "/2147483000", tokens.unitRead);
            const bad = await call("GET", "/abc", tokens.unitRead);

            expect([missing.status, bad.status]).toEqual([404, 422]);
        });
    });

    describe("GET /:id/convert", () => {
        test("AB1: answers 403 without master:unit:read, even with an item write key", async () => {
            const conversion = await createAbsorb();
            const path = `/${conversion.id}/convert?quantity=1&from_unit_id=${ids.kg}&to_unit_id=${ids.pack}`;

            const none = await call("GET", path, tokens.none);
            const itemWrite = await call("GET", path, tokens.itemRmWrite);

            expect([none.status, itemWrite.status]).toEqual([403, 403]);
        });

        test("BR15: converts with master:unit:read and saves nothing", async () => {
            const conversion = await createAbsorb();
            const before = await prisma.unitConversion.findUniqueOrThrow({ where: { id: conversion.id } });

            const response = await call(
                "GET",
                `/${conversion.id}/convert?quantity=1&from_unit_id=${ids.lembar}&to_unit_id=${ids.kg}`,
                tokens.unitRead,
            );

            expect(response.status).toBe(200);
            const data = ResponseConvertUnitSchema.parse(((await response.json()) as { data: unknown }).data);
            expect(data.value).toBe("0.333333");
            expect(await prisma.unitConversion.findUniqueOrThrow({ where: { id: conversion.id } })).toEqual(before);
        });

        test("AC7: answers 422 for a unit outside the conversion", async () => {
            const conversion = await createAbsorb();

            const response = await call(
                "GET",
                `/${conversion.id}/convert?quantity=1&from_unit_id=${ids.ml}&to_unit_id=${ids.kg}`,
                tokens.unitRead,
            );

            expect(response.status).toBe(422);
            const error = await errorOf(response);
            expect(error.message).toBe(NOT_IN_CONVERSION_MESSAGE);
            expect(error.details).toEqual([expect.objectContaining({ path: ["from_unit_id"], message: NOT_IN_CONVERSION_MESSAGE })]);
        });

        test("answers 422 for a quantity of 0", async () => {
            const conversion = await createAbsorb();

            const response = await call(
                "GET",
                `/${conversion.id}/convert?quantity=0&from_unit_id=${ids.kg}&to_unit_id=${ids.pack}`,
                tokens.unitRead,
            );

            expect(response.status).toBe(422);
        });
    });

    describe("POST /", () => {
        test("AB1: answers 403 without master:unit:create and creates nothing", async () => {
            const forbidden = await Promise.all([tokens.none, tokens.createOnly, tokens.itemRmWrite].map(
                async (token) => (await call("POST", "", token, absorbBody())).status,
            ));

            expect(forbidden).toEqual([403, 403, 403]);
            expect(await prisma.unitConversion.count({ where: { name: { startsWith: PREFIX } } })).toBe(0);
        });

        test("creates with 201 and writes a CREATE activity row of the actor", async () => {
            const actor = await tokenFor("creator", [P.master.unitCreate]);

            const response = await call("POST", "", actor, absorbBody());

            expect(response.status).toBe(201);
            const data = ResponseUnitConversionSchema.parse(((await response.json()) as { data: unknown }).data);
            expect(data).toMatchObject({ name: NAME, version: 1, updated_by: `creator${EMAIL_SUFFIX}` });
            const rows = await activityOf("creator", "CREATE");
            expect(rows).toHaveLength(1);
            expect(rows[0]?.description).toContain(NAME);
        });

        test("AB7: answers 422 for a body with a computed field", async () => {
            const withValue = { ...absorbBody(), units: [{ unit: { id: ids.pack, name: "PACK" }, value_in_base: "33.333333" }] };
            const withLevelValue = {
                ...absorbBody(),
                levels: [{ ...level(ids.kg, 5000, ids.pack, 150), value_in_base: "33.333333" }],
            };
            const topLevel = { ...absorbBody(), value_in_base: "1.000000" };

            const statuses = await Promise.all([withValue, withLevelValue, topLevel].map(
                async (body) => (await call("POST", "", tokens.super, body)).status,
            ));

            expect(statuses).toEqual([422, 422, 422]);
            expect(await prisma.unitConversion.count({ where: { name: { startsWith: PREFIX } } })).toBe(0);
        });

        test("AB2: answers one 201 and one 409 for the same create sent twice in parallel", async () => {
            const responses = await Promise.all([
                call("POST", "", tokens.super, absorbBody()),
                call("POST", "", tokens.super, absorbBody()),
            ]);

            expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
            expect(await prisma.unitConversion.count({ where: { name: NAME } })).toBe(1);
        });

        test("answers 422 for a repeated child unit", async () => {
            const body = { ...absorbBody(), levels: [level(ids.kg, 1, ids.pack, 1), level(ids.kg, 1, ids.pack, 2)] };

            const response = await call("POST", "", tokens.super, body);

            expect(response.status).toBe(422);
        });
    });

    describe("PUT /:id", () => {
        test("AB1: answers 403 without master:unit:update and changes nothing", async () => {
            const conversion = await createAbsorb();
            const body = { ...absorbBody(140), version: conversion.version };

            const statuses = await Promise.all([tokens.none, tokens.updateOnly, tokens.itemRmWrite].map(
                async (token) => (await call("PUT", `/${conversion.id}`, token, body)).status,
            ));

            expect(statuses).toEqual([403, 403, 403]);
            expect(await prisma.unitConversion.findUniqueOrThrow({ where: { id: conversion.id } })).toMatchObject({ version: 1 });
        });

        test("AC12: saves a new number, the next read shows it, and the log holds 150 and 140", async () => {
            const conversion = await createAbsorb();
            await seedItem(conversion.id);
            const actor = await tokenFor("editor", [P.master.unitUpdate, P.master.unitRead]);

            const response = await call("PUT", `/${conversion.id}`, actor, { ...absorbBody(140), version: conversion.version });

            expect(response.status).toBe(200);
            const saved = ResponseUnitConversionSchema.parse(((await response.json()) as { data: unknown }).data);
            expect(saved.version).toBe(2);
            const read = await call("GET", `/${conversion.id}`, tokens.itemRmWrite);
            const detail = ResponseUnitConversionSchema.parse(((await read.json()) as { data: unknown }).data);
            expect(detail.units.find(({ unit }) => unit.id === ids.lembar)?.value_in_base).toBe("0.357143");
            const rows = await activityOf("editor", "UPDATE");
            expect(rows).toHaveLength(1);
            expect(rows[0]?.description).toContain("5000 UOM-CONV-RT-KG = 150 UOM-CONV-RT-PACK");
            expect(rows[0]?.description).toContain("5000 UOM-CONV-RT-KG = 140 UOM-CONV-RT-PACK");
        });

        test("answers 409 STALE_VERSION for an old version and writes no activity row", async () => {
            const conversion = await createAbsorb();
            await call("PUT", `/${conversion.id}`, tokens.super, { ...absorbBody(140), version: conversion.version });

            const response = await call("PUT", `/${conversion.id}`, tokens.super, { ...absorbBody(130), version: conversion.version });

            expect(response.status).toBe(409);
            expect((await errorOf(response)).code).toBe("STALE_VERSION");
            expect(await prisma.unitConversion.findUniqueOrThrow({ where: { id: conversion.id } })).toMatchObject({ version: 2 });
            expect(await activityOf("super", "UPDATE")).toHaveLength(1);
        });

        test("AB7: answers 422 for a body with a computed field", async () => {
            const conversion = await createAbsorb();

            const response = await call("PUT", `/${conversion.id}`, tokens.super, {
                ...absorbBody(140),
                version: conversion.version,
                units: [],
            });

            expect(response.status).toBe(422);
            expect(await prisma.unitConversion.findUniqueOrThrow({ where: { id: conversion.id } })).toMatchObject({ version: 1 });
        });

        test("answers 422 for a missing version and 404 for an unknown id", async () => {
            const conversion = await createAbsorb();

            const noVersion = await call("PUT", `/${conversion.id}`, tokens.super, absorbBody(140));
            const missing = await call("PUT", "/2147483000", tokens.super, { ...absorbBody(140), version: 1 });

            expect([noVersion.status, missing.status]).toEqual([422, 404]);
        });

        test("answers 409 when the name belongs to another conversion", async () => {
            const conversion = await createAbsorb();
            await call("POST", "", tokens.super, absorbBody(150, `${PREFIX}Other`));

            const response = await call("PUT", `/${conversion.id}`, tokens.super, {
                ...absorbBody(150, `${PREFIX}other`),
                version: conversion.version,
            });

            expect(response.status).toBe(409);
        });
    });

    describe("PUT /:id: a unit that a recipe line uses (BR46)", () => {
        const withoutLevel = (dropped: number): RequestCreateUnitConversionDTO => {
            const body = absorbBody();
            return { ...body, levels: body.levels.filter((row) => row.child_unit_id !== dropped) };
        };

        test("AC103: answers 409 UNIT_IN_RECIPE_LINE that names the recipe, and the conversion is unchanged", async () => {
            const conversion = await createAbsorb();
            const rm = await seedItem(conversion.id, `${PREFIX}KA-0.6MM`);
            await seedLine(rm.id, ids.ktp);

            const response = await call("PUT", `/${conversion.id}`, tokens.super, { ...withoutLevel(ids.ktp), version: conversion.version });

            expect(response.status).toBe(409);
            const body = (await response.json()) as { code: string; message: string; details: { units: Array<Record<string, unknown>> } };
            expect(body.code).toBe("UNIT_IN_RECIPE_LINE");
            expect(body.message).toBe(`Satuan ${PREFIX}PCS KTP masih dipakai di resep: ${PREFIX}KTP-GOR. Ubah baris resep itu dulu.`);
            expect(body.details.units).toEqual([{ unit_id: ids.ktp, name: `${PREFIX}PCS KTP`, recipes: [`${PREFIX}KTP-GOR`], recipes_total: 1 }]);
            const stored = await prisma.unitConversion.findUniqueOrThrow({ where: { id: conversion.id }, include: { levels: true } });
            expect(stored.version).toBe(conversion.version);
            expect(stored.levels).toHaveLength(5);
            expect(await activityOf("super", "UPDATE")).toHaveLength(0);
        });

        test("AC103: removing only PCS KTL, which no line uses, saves", async () => {
            const conversion = await createAbsorb();
            const rm = await seedItem(conversion.id, `${PREFIX}KA-0.6MM`);
            await seedLine(rm.id, ids.ktp);

            const response = await call("PUT", `/${conversion.id}`, tokens.super, { ...withoutLevel(ids.ktl), version: conversion.version });

            expect(response.status).toBe(200);
            expect(await prisma.unitConversionLevel.count({ where: { conversion_id: conversion.id } })).toBe(4);
        });

        test("AC104: a recipe of an FG item in Trash still blocks the removal", async () => {
            const conversion = await createAbsorb();
            const rm = await seedItem(conversion.id, `${PREFIX}KA-0.6MM`);
            await seedLine(rm.id, ids.ktp, `${PREFIX}KTP-GOR`, true);

            const response = await call("PUT", `/${conversion.id}`, tokens.super, { ...withoutLevel(ids.ktp), version: conversion.version });

            expect(response.status).toBe(409);
            expect((await errorOf(response)).code).toBe("UNIT_IN_RECIPE_LINE");
            expect(await prisma.unitConversionLevel.count({ where: { conversion_id: conversion.id } })).toBe(5);
        });

        test("a line with the item unit (no line unit) blocks nothing", async () => {
            const conversion = await createAbsorb();
            const rm = await seedItem(conversion.id, `${PREFIX}KA-0.6MM`);
            await seedLine(rm.id, null);

            const response = await call("PUT", `/${conversion.id}`, tokens.super, { ...withoutLevel(ids.ktp), version: conversion.version });

            expect(response.status).toBe(200);
        });
    });

    describe("DELETE /:id", () => {
        test("AB1: answers 403 without master:unit:delete and deletes nothing", async () => {
            const conversion = await createAbsorb();

            const statuses = await Promise.all([tokens.none, tokens.deleteOnly, tokens.itemRmWrite].map(
                async (token) => (await call("DELETE", `/${conversion.id}`, token)).status,
            ));

            expect(statuses).toEqual([403, 403, 403]);
            expect(await prisma.unitConversion.count({ where: { id: conversion.id } })).toBe(1);
        });

        test("AC15: answers 409 while an item uses it, then deletes after the item clears it", async () => {
            const conversion = await createAbsorb();
            const item = await seedItem(conversion.id);

            const blocked = await call("DELETE", `/${conversion.id}`, tokens.super);

            expect(blocked.status).toBe(409);
            expect((await errorOf(blocked)).message).toContain("Konversi masih digunakan oleh");
            expect(await prisma.unitConversion.count({ where: { id: conversion.id } })).toBe(1);
            expect(await activityOf("super", "DELETE")).toHaveLength(0);

            await prisma.item.update({ where: { id: item.id }, data: { unit_conversion_id: null } });
            const removed = await call("DELETE", `/${conversion.id}`, tokens.super);

            expect(removed.status).toBe(200);
            expect(((await removed.json()) as { data: unknown }).data).toEqual({ deleted: 1 });
            expect(await prisma.unitConversion.count({ where: { id: conversion.id } })).toBe(0);
        });

        test("writes a DELETE activity row that holds the deleted values", async () => {
            const conversion = await createAbsorb();
            const actor = await tokenFor("remover", [P.master.unitDelete]);

            const response = await call("DELETE", `/${conversion.id}`, actor);

            expect(response.status).toBe(200);
            const rows = await activityOf("remover", "DELETE");
            expect(rows).toHaveLength(1);
            expect(rows[0]?.description).toContain(NAME);
            expect(rows[0]?.description).toContain("5000 UOM-CONV-RT-KG = 150 UOM-CONV-RT-PACK");
        });

        test("answers 404 for an unknown id and for a second delete", async () => {
            const conversion = await createAbsorb();
            await call("DELETE", `/${conversion.id}`, tokens.super);

            const again = await call("DELETE", `/${conversion.id}`, tokens.super);
            const missing = await call("DELETE", "/2147483000", tokens.super);

            expect([again.status, missing.status]).toEqual([404, 404]);
        });
    });

    describe("activity log text (S26, L139)", () => {
        const CONTROL_CHARS = /[\u0000-\u001f\u007f]/u;

        test("writes CREATE, UPDATE, and DELETE rows without the control characters of a name or a unit name", async () => {
            const parent = (await prisma.unit.create({ data: { name: `${PREFIX}CTL\nA`, slug: `${SLUG_PREFIX}ctl-a` } })).id;
            const child = (await prisma.unit.create({ data: { name: `${PREFIX}CTL\r\nB\t`, slug: `${SLUG_PREFIX}ctl-b` } })).id;
            const actor = await tokenFor("forger", [P.master.unitCreate, P.master.unitUpdate, P.master.unitDelete]);
            const created = await call("POST", "", actor, {
                name: `${PREFIX}Forged\r\n[fake] UPDATE #1\tby admin`,
                base_unit_id: parent,
                levels: [level(parent, 1, child, 2)],
            });
            expect(created.status).toBe(201);
            const conversion = ResponseUnitConversionSchema.parse(((await created.json()) as { data: unknown }).data);

            const updated = await call("PUT", `/${conversion.id}`, actor, {
                name: `${PREFIX}Renamed\n[fake] DELETE #1`,
                base_unit_id: parent,
                levels: [level(parent, 1, child, 3)],
                version: conversion.version,
            });
            expect(updated.status).toBe(200);
            const deleted = await call("DELETE", `/${conversion.id}`, actor);
            expect(deleted.status).toBe(200);

            const descriptions = [
                ...(await activityOf("forger", "CREATE")),
                ...(await activityOf("forger", "UPDATE")),
                ...(await activityOf("forger", "DELETE")),
            ].map(({ description }) => description ?? "");
            expect(descriptions).toHaveLength(3);
            for (const description of descriptions) expect(description).not.toMatch(CONTROL_CHARS);
            expect(descriptions[0]).toContain(`${PREFIX}Forged[fake] UPDATE #1by admin`);
            expect(descriptions[1]).toContain(`name "${PREFIX}Forged[fake] UPDATE #1by admin" -> "${PREFIX}Renamed[fake] DELETE #1"`);
            expect(descriptions[2]).toContain(`${PREFIX}Renamed[fake] DELETE #1`);
        });
    });
});
