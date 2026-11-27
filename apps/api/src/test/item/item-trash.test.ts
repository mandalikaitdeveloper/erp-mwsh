import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseCleanTrashItemSchema, ResponseItemSchema } from "@erp/shared/item/item.schema";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { createItem } from "../../modules/application/item/shared/item.shared.js";
import { TEST_STAFF_ID } from "../setup.js";

// T9: Trash, restore, and Clean Trash of FG and RM items (BR2, BR9, BR14, BR17, AC5, AC10).

const PREFIX = "ITR-";
const UNIT = `${PREFIX}UNIT`;
const SIZE = 9921;
const ACTOR = "item-trash-actor@test.local";
const MISSING_ID = "00000000-0000-4000-8000-000000000000";

type Type = "FG" | "RM";
const LOWER = { FG: "fg", RM: "rm" } as const;
const OTHER: Record<Type, Type> = { FG: "RM", RM: "FG" };

const tokens: Record<string, string> = {};
const mint = (perms: string[], email: string) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });
const headers = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
const url = (type: Type, path = "") => `/api/app/item/${LOWER[type]}${path}`;

const call = (type: Type, method: string, path: string, token: string) =>
    app.request(url(type, path), { method, headers: headers(token) });

const seed = (type: Type, sku: string) =>
    type === "FG"
        ? createItem(
              { type: "FG", data: { sku, name: `${PREFIX}Parfum`, category: `${PREFIX}Parfum`, unit: UNIT, size: SIZE, gender: "WOMEN" } },
              "seed@test.local",
          )
        : createItem({ type: "RM", data: { sku, name: `${PREFIX}Botol`, category: `${PREFIX}Botol`, unit: UNIT } }, "seed@test.local");

const trashRow = async (id: string) => {
    const row = await prisma.item.findUniqueOrThrow({ where: { id } });
    return row;
};

async function cleanup(): Promise<void> {
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
}

beforeAll(async () => {
    for (const type of ["FG", "RM"] as const) {
        const key = LOWER[type];
        tokens[`${key}Delete`] = await mint([`item:${key}:read`, `item:${key}:delete`], ACTOR);
        tokens[`${key}Write`] = await mint([`item:${key}:read`, `item:${key}:write`], "item-trash-writer@test.local");
    }
});

// Clean Trash deletes every trashed item of its type, so each test starts with an empty Trash.
beforeEach(cleanup);
afterAll(cleanup);

describe.each(["FG", "RM"] as const)("%s item Trash, restore, Clean Trash", (type) => {
    const key = LOWER[type];
    const del = () => tokens[`${key}Delete`]!;

    test("401 without a token on every state route", async () => {
        const calls = [
            app.request(url(type, `/${MISSING_ID}`), { method: "DELETE" }),
            app.request(url(type, `/${MISSING_ID}/restore`), { method: "PATCH" }),
            app.request(url(type, "/trash"), { method: "DELETE" }),
        ];

        expect((await Promise.all(calls)).map((response) => response.status)).toEqual([401, 401, 401]);
    });

    test("403 for a write-only token on Trash, restore, and Clean Trash, and the row stays", async () => {
        const item = await seed(type, `${PREFIX}${type}-403`);
        const write = tokens[`${key}Write`]!;

        const statuses = [
            (await call(type, "DELETE", `/${item.id}`, write)).status,
            (await call(type, "PATCH", `/${item.id}/restore`, write)).status,
            (await call(type, "DELETE", "/trash", write)).status,
        ];

        expect(statuses).toEqual([403, 403, 403]);
        expect((await trashRow(item.id)).deleted_at).toBeNull();
    });

    test("403 when the token holds the delete key of the other type", async () => {
        const item = await seed(type, `${PREFIX}${type}-X403`);
        const otherToken = tokens[`${LOWER[OTHER[type]]}Delete`]!;

        const response = await call(type, "DELETE", `/${item.id}`, otherToken);

        expect(response.status).toBe(403);
        expect((await trashRow(item.id)).deleted_at).toBeNull();
    });

    test("AC10 moves an item to Trash, then restores it with the same SKU and one DELETE and one UPDATE log row", async () => {
        const sku = `${PREFIX}GOR-30`;
        const item = await seed(type, sku);

        const trashed = await call(type, "DELETE", `/${item.id}`, del());

        expect(trashed.status).toBe(200);
        const trashedBody = ResponseItemSchema.parse(((await trashed.json()) as { data: unknown }).data);
        expect(trashedBody).toMatchObject({ id: item.id, sku, type });
        expect(trashedBody.deleted_at).not.toBeNull();
        expect(trashedBody.version).toBe(item.version + 1);
        expect((await call(type, "GET", `/${item.id}`, del())).status).toBe(404);

        const restored = await call(type, "PATCH", `/${item.id}/restore`, del());

        expect(restored.status).toBe(200);
        const restoredBody = ResponseItemSchema.parse(((await restored.json()) as { data: unknown }).data);
        expect(restoredBody).toMatchObject({ id: item.id, sku, type, deleted_at: null });
        expect(restoredBody.version).toBe(item.version + 2);
        expect((await call(type, "GET", `/${item.id}`, del())).status).toBe(200);
        const logs = await prisma.loggingActivity.findMany({ where: { email: ACTOR }, orderBy: { created_at: "asc" } });
        expect(logs.map((log) => log.activity)).toEqual(["DELETE", "UPDATE"]);
        expect(logs[0]!.description).toContain(sku);
        expect(logs[1]!.description).toContain(sku);
    });

    test("409 CONFLICT when the item is already in Trash, and no log row", async () => {
        const item = await seed(type, `${PREFIX}${type}-TWICE`);
        await call(type, "DELETE", `/${item.id}`, del());
        const before = await trashRow(item.id);

        const response = await call(type, "DELETE", `/${item.id}`, del());

        expect(response.status).toBe(409);
        expect(((await response.json()) as { code: string }).code).toBe("CONFLICT");
        expect(await trashRow(item.id)).toEqual(before);
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(1);
    });

    test("409 CONFLICT when a live item is restored, and the row stays", async () => {
        const item = await seed(type, `${PREFIX}${type}-LIVE`);
        const before = await trashRow(item.id);

        const response = await call(type, "PATCH", `/${item.id}/restore`, del());

        expect(response.status).toBe(409);
        expect(((await response.json()) as { code: string }).code).toBe("CONFLICT");
        expect(await trashRow(item.id)).toEqual(before);
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(0);
    });

    test("404 for an unknown id on Trash and restore", async () => {
        const statuses = [
            (await call(type, "DELETE", `/${MISSING_ID}`, del())).status,
            (await call(type, "PATCH", `/${MISSING_ID}/restore`, del())).status,
        ];

        expect(statuses).toEqual([404, 404]);
    });

    test("404 when the id belongs to the other type, on Trash and restore, and that row stays", async () => {
        const foreign = await seed(OTHER[type], `${PREFIX}${type}-FOREIGN`);
        const before = await trashRow(foreign.id);

        const statuses = [
            (await call(type, "DELETE", `/${foreign.id}`, del())).status,
            (await call(type, "PATCH", `/${foreign.id}/restore`, del())).status,
        ];

        expect(statuses).toEqual([404, 404]);
        expect(await trashRow(foreign.id)).toEqual(before);
    });

    test("422 for an id that is not a uuid", async () => {
        expect((await call(type, "DELETE", "/not-a-uuid", del())).status).toBe(422);
    });

    test("a trashed item keeps its SKU: create of the same SKU answers 409 SKU_TAKEN (BR2)", async () => {
        const sku = `${PREFIX}${type}-HELD`;
        const item = await seed(type, sku);
        await call(type, "DELETE", `/${item.id}`, del());

        await expect(seed(OTHER[type], sku)).rejects.toMatchObject({ statusCode: 409, code: "SKU_TAKEN" });
    });

    test("Clean Trash deletes only the Trash of its own type and answers the count", async () => {
        const trashed = [await seed(type, `${PREFIX}${type}-T1`), await seed(type, `${PREFIX}${type}-T2`)];
        const live = await seed(type, `${PREFIX}${type}-LIVE2`);
        const foreignTrash = await seed(OTHER[type], `${PREFIX}${type}-FT`);
        for (const item of trashed) await call(type, "DELETE", `/${item.id}`, del());
        await call(OTHER[type], "DELETE", `/${foreignTrash.id}`, tokens[`${LOWER[OTHER[type]]}Delete`]!);
        await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });

        const response = await call(type, "DELETE", "/trash", del());

        expect(response.status).toBe(200);
        expect(ResponseCleanTrashItemSchema.parse(((await response.json()) as { data: unknown }).data)).toEqual({ count: 2 });
        expect(await prisma.item.count({ where: { id: { in: trashed.map((item) => item.id) } } })).toBe(0);
        expect(await prisma.item.findUnique({ where: { id: live.id } })).not.toBeNull();
        expect(await prisma.item.findUnique({ where: { id: foreignTrash.id } })).not.toBeNull();
        const logs = await prisma.loggingActivity.findMany({ where: { email: ACTOR } });
        expect(logs).toHaveLength(1);
        expect(logs[0]!.activity).toBe("CLEAN");
        expect(logs[0]!.description).toContain("2");
        expect(logs[0]!.description).toContain(`${PREFIX}${type}-T1`);
    });

    test("Clean Trash with an empty Trash answers count 0", async () => {
        const response = await call(type, "DELETE", "/trash", del());

        expect(response.status).toBe(200);
        expect(((await response.json()) as { data: unknown }).data).toEqual({ count: 0 });
    });
});

describe("Clean Trash frees the SKU (AC5, BR2)", () => {
    test("AC5 an RM item removed by Clean Trash lets an FG item take its SKU", async () => {
        const sku = `${PREFIX}X-01`;
        const rm = await seed("RM", sku);
        await call("RM", "DELETE", `/${rm.id}`, tokens.rmDelete!);
        await expect(seed("FG", sku)).rejects.toMatchObject({ statusCode: 409, code: "SKU_TAKEN" });

        const cleaned = await call("RM", "DELETE", "/trash", tokens.rmDelete!);
        const fg = await seed("FG", sku);

        expect(cleaned.status).toBe(200);
        expect(fg).toMatchObject({ sku, type: "FG" });
        expect(await prisma.item.count({ where: { sku } })).toBe(1);
    });
});
