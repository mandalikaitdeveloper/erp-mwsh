import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseCleanTrashItemSchema, ResponseItemSchema } from "@erp/shared/item/item.schema";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { createItem } from "../../modules/application/item/shared/item.shared.js";
import { cleanItemTrash, cleanItemTrashIn, restoreItem } from "../../modules/application/item/shared/item-trash.shared.js";
import { holdLock, waitForLockWaiters } from "../fixtures/race.js";
import { lineOf, seedRecipe } from "../production/recipe/recipe.fixture.js";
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

const CHANNEL = `${PREFIX}CH`;

// BR13: one issuance row makes the item undeletable (Restrict FK).
async function seedIssuance(itemId: string, type: Type): Promise<void> {
    const channel = await prisma.issuanceChannel.upsert({
        where: { code: CHANNEL },
        update: {},
        create: { code: CHANNEL, name: `${PREFIX}Channel`, created_by: ACTOR },
    });
    await prisma.itemIssuance.create({
        data: { item_id: itemId, item_type: type, channel_id: channel.id, year: 2026, month: 10, qty: 5, created_by: ACTOR },
    });
}

async function lockWaiters(): Promise<number> {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    return row?.waiting ?? 0;
}

async function waitForLockWaiter(): Promise<void> {
    for (let attempt = 0; attempt < 250; attempt += 1) {
        if ((await lockWaiters()) > 0) return;
        await Bun.sleep(20);
    }
    throw new Error("race setup timed out");
}

type Hold = { release: () => void; done: Promise<unknown> };

// Holds a transaction open after `work` ran, so its row locks stay until `release`.
async function holdTransaction(work: (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => Promise<unknown>): Promise<Hold> {
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const done = prisma.$transaction(async (tx) => {
        await work(tx);
        taken();
        await released;
    }, { timeout: 20_000 });
    await lockTaken;
    return { release, done };
}

async function cleanup(): Promise<void> {
    // Lines go before the recipes and the recipes before the items (Restrict FKs, L144).
    await prisma.productionRecipeLine.deleteMany({
        where: { OR: [{ recipe: { item: { sku: { startsWith: PREFIX } } } }, { component: { sku: { startsWith: PREFIX } } }] },
    });
    await prisma.productionRecipe.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.itemIssuance.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: CHANNEL } });
    // S8 BR6: the forecast parameter row of an FG item holds a Restrict key, so it goes before its item.
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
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
        expect(ResponseCleanTrashItemSchema.parse(((await response.json()) as { data: unknown }).data)).toEqual({ count: 2, skipped: 0 });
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
        expect(((await response.json()) as { data: unknown }).data).toEqual({ count: 0, skipped: 0 });
    });

    test("AC20 Clean Trash deletes the item without issuance, keeps the one with issuance, and reports 1 skipped", async () => {
        const withIssuance = await seed(type, `${PREFIX}${type}-GOR-30`);
        const plain = await seed(type, `${PREFIX}${type}-OLD-01`);
        await seedIssuance(withIssuance.id, type);
        for (const item of [withIssuance, plain]) await call(type, "DELETE", `/${item.id}`, del());
        await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });

        const response = await call(type, "DELETE", "/trash", del());

        expect(response.status).toBe(200);
        expect(ResponseCleanTrashItemSchema.parse(((await response.json()) as { data: unknown }).data)).toEqual({ count: 1, skipped: 1 });
        expect(await prisma.item.count({ where: { id: plain.id } })).toBe(0);
        expect((await trashRow(withIssuance.id)).deleted_at).not.toBeNull();
        expect(await prisma.itemIssuance.count({ where: { item_id: withIssuance.id } })).toBe(1);
        const logs = await prisma.loggingActivity.findMany({ where: { email: ACTOR } });
        expect(logs).toHaveLength(1);
        expect(logs[0]!.description).toContain("skipped 1");
    });

    test("Clean Trash of only items with issuance deletes nothing and reports them all skipped", async () => {
        const item = await seed(type, `${PREFIX}${type}-ONLY`);
        await seedIssuance(item.id, type);
        await call(type, "DELETE", `/${item.id}`, del());

        const response = await call(type, "DELETE", "/trash", del());

        expect(((await response.json()) as { data: unknown }).data).toEqual({ count: 0, skipped: 1 });
        expect(await prisma.item.count({ where: { id: item.id } })).toBe(1);
    });
});

describe("Clean Trash against restore, held-lock race (D14, review r1 F2)", () => {
    test("restore first: Clean Trash waits, then skips the restored row and deletes the other", async () => {
        const restored = await seed("RM", `${PREFIX}RACE-R1`);
        const other = await seed("RM", `${PREFIX}RACE-R2`);
        for (const item of [restored, other]) await prisma.item.update({ where: { id: item.id }, data: { deleted_at: new Date() } });
        // The same write as restoreItem, left uncommitted so the row lock stays.
        const restore = await holdTransaction((tx) => tx.item.updateMany({ where: { id: restored.id, deleted_at: { not: null } }, data: { deleted_at: null } }));

        const clean = cleanItemTrash("RM");
        await waitForLockWaiter();
        restore.release();
        await restore.done;

        expect(await clean).toMatchObject({ count: 1, skipped: 0, skus: [`${PREFIX}RACE-R2`] });
        expect((await trashRow(restored.id)).deleted_at).toBeNull();
        expect(await prisma.item.count({ where: { id: other.id } })).toBe(0);
    });

    test("Clean Trash first: restore waits, then answers 404 for the deleted row", async () => {
        const item = await seed("RM", `${PREFIX}RACE-C1`);
        await prisma.item.update({ where: { id: item.id }, data: { deleted_at: new Date() } });
        const batch = await holdTransaction((tx) => cleanItemTrashIn(tx, "RM"));

        const restore = restoreItem("RM", item.id, ACTOR).then(
            () => ({ ok: true as const }),
            (error: unknown) => ({ ok: false as const, error }),
        );
        await waitForLockWaiter();
        batch.release();
        await batch.done;

        const outcome = await restore;
        expect(outcome.ok).toBe(false);
        expect(outcome.ok ? null : outcome.error).toMatchObject({ statusCode: 404 });
        expect(await prisma.item.count({ where: { id: item.id } })).toBe(0);
    });

    test("Clean Trash first: restore of a skipped row waits, then restores it after the answer", async () => {
        const item = await seed("RM", `${PREFIX}RACE-C2`);
        await seedIssuance(item.id, "RM");
        await prisma.item.update({ where: { id: item.id }, data: { deleted_at: new Date() } });
        const batch = await holdTransaction((tx) => cleanItemTrashIn(tx, "RM"));

        const restore = restoreItem("RM", item.id, ACTOR);
        await waitForLockWaiter();
        batch.release();
        await batch.done;

        expect((await restore).id).toBe(item.id);
        expect((await trashRow(item.id)).deleted_at).toBeNull();
        expect(await prisma.itemIssuance.count({ where: { item_id: item.id } })).toBe(1);
    });
});

// F2 (BR26, D14): a recipe save that commits while Clean Trash waits for the lock is seen. The component is
// skipped and counted; Clean Trash does not fail with a 409 from the FK.
describe("Clean Trash against a recipe save, held-lock race (BR26, AB10)", () => {
    test("the save holds the component and adds a line; Clean Trash waits, skips the component, deletes the other", async () => {
        const component = await seed("RM", `${PREFIX}RACE-K1`);
        const plain = await seed("RM", `${PREFIX}RACE-K2`);
        const gift = await seed("FG", `${PREFIX}RACE-GS`);
        await seedRecipe(gift.id, []);
        for (const item of [component, plain]) await prisma.item.update({ where: { id: item.id }, data: { deleted_at: new Date() } });
        // The recipe save: it holds the component row, adds the line, and commits after Clean Trash waits.
        const save = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${component.id} FOR UPDATE`;
            await tx.productionRecipeLine.create({ data: { recipe_item_id: gift.id, component_item_id: component.id, quantity: 1 } });
        });
        try {
            const clean = cleanItemTrash("RM");
            await waitForLockWaiters(1);
            await save.release();

            expect(await clean).toMatchObject({ count: 1, skipped: 1, skus: [`${PREFIX}RACE-K2`] });
        } finally {
            await save.release();
        }
        expect((await trashRow(component.id)).deleted_at).not.toBeNull();
        expect(await prisma.productionRecipeLine.count({ where: { component_item_id: component.id } })).toBe(1);
    });
});

// BR26, AC42: Clean Trash skips an item with a recipe or a use as component, and counts it in `skipped`.
describe("Clean Trash skips the items of a recipe (BR26, AC42)", () => {
    const trashed = (id: string) => call("RM", "DELETE", `/${id}`, tokens.rmDelete!);

    test("AC42 deletes OLD-02, keeps the RM component FO-AAA, and reports 1 skipped", async () => {
        const component = await seed("RM", `${PREFIX}FO-AAA`);
        const plain = await seed("RM", `${PREFIX}OLD-02`);
        const gift = await seed("FG", `${PREFIX}GS15-C`);
        await seedRecipe(gift.id, [lineOf(component.id, 1)]);
        await trashed(component.id);
        await trashed(plain.id);

        const response = await call("RM", "DELETE", "/trash", tokens.rmDelete!);

        expect(response.status).toBe(200);
        expect(ResponseCleanTrashItemSchema.parse(((await response.json()) as { data: unknown }).data)).toEqual({ count: 1, skipped: 1 });
        expect(await prisma.item.count({ where: { id: plain.id } })).toBe(0);
        expect((await trashRow(component.id)).deleted_at).not.toBeNull();
        expect(await prisma.productionRecipeLine.count({ where: { component_item_id: component.id } })).toBe(1);
    });

    test("AC42 Clean Trash of FG keeps an FG item with a recipe in Trash and deletes the plain FG", async () => {
        const withRecipe = await seed("FG", `${PREFIX}GOR-30`);
        const plain = await seed("FG", `${PREFIX}OLD-01`);
        const component = await seed("RM", `${PREFIX}FO-BBB`);
        await seedRecipe(withRecipe.id, [lineOf(component.id, 1)]);
        await call("FG", "DELETE", `/${withRecipe.id}`, tokens.fgDelete!);
        await call("FG", "DELETE", `/${plain.id}`, tokens.fgDelete!);

        const response = await call("FG", "DELETE", "/trash", tokens.fgDelete!);

        expect(((await response.json()) as { data: unknown }).data).toEqual({ count: 1, skipped: 1 });
        expect(await prisma.item.count({ where: { id: plain.id } })).toBe(0);
        expect((await trashRow(withRecipe.id)).deleted_at).not.toBeNull();
        expect(await prisma.productionRecipe.count({ where: { item_id: withRecipe.id } })).toBe(1);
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
