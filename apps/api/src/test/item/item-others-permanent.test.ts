import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseBulkOthersItemSchema, ResponseItemSchema } from "@erp/shared/item/item.schema";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { createItem } from "../../modules/application/item/shared/item.shared.js";
import { bulkChangeItemOthers } from "../../modules/application/item/shared/item-others.shared.js";
import { TEST_STAFF_ID } from "../setup.js";

// T27: bulk Others (BR22, AC24), permanent delete (BR26, AC28), create and edit rules
// (AC2a, AC22, AC23, BR20, BR21).

const PREFIX = "IOP-";
const UNIT = `${PREFIX}UNIT`;
const SIZE = 9942;
const ACTOR = "item-others-actor@test.local";
const MISSING_ID = "00000000-0000-4000-8000-000000000000";

type Type = "FG" | "RM";
const LOWER = { FG: "fg", RM: "rm" } as const;
const OTHER: Record<Type, Type> = { FG: "RM", RM: "FG" };

const tokens: Record<string, string> = {};
const mint = (perms: string[], email: string) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });
const headers = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
const others = (type: Type, token: string, body: unknown) =>
    app.request(`/api/app/item/${LOWER[type]}/others`, {
        method: "PATCH",
        headers: headers(token),
        body: typeof body === "string" ? body : JSON.stringify(body),
    });
const permanent = (type: Type, token: string, id: string) =>
    app.request(`/api/app/item/${LOWER[type]}/${id}/permanent`, { method: "DELETE", headers: headers(token) });

const seed = (type: Type, sku: string) =>
    type === "FG"
        ? createItem(
              { type: "FG", data: { sku, name: `${PREFIX}Parfum`, category: `${PREFIX}Parfum`, unit: UNIT, size: SIZE, gender: "WOMEN" } },
              "seed@test.local",
          )
        : createItem({ type: "RM", data: { sku, name: `${PREFIX}Botol`, category: `${PREFIX}Botol`, unit: UNIT } }, "seed@test.local");

const row = (id: string) => prisma.item.findUniqueOrThrow({ where: { id } });
const logs = () => prisma.loggingActivity.findMany({ where: { email: ACTOR } });

async function cleanup(): Promise<void> {
    await prisma.itemIssuance.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: `${PREFIX}CH-` } } });
    // S8 BR6: the forecast parameter row of an FG item holds a Restrict key, so it goes before its item.
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: { in: [UNIT, `${PREFIX}ROLL`] } } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
}

beforeAll(async () => {
    for (const type of ["FG", "RM"] as const) {
        const key = LOWER[type];
        tokens[`${key}Write`] = await mint([`item:${key}:read`, `item:${key}:write`], ACTOR);
        tokens[`${key}Read`] = await mint([`item:${key}:read`], "item-others-reader@test.local");
        tokens[`${key}Delete`] = await mint([`item:${key}:read`, `item:${key}:delete`], ACTOR);
    }
});

beforeEach(cleanup);
afterAll(cleanup);

describe.each(["FG", "RM"] as const)("%s item bulk Others (BR22)", (type) => {
    const write = () => tokens[`${LOWER[type]}Write`]!;

    test("401 without a token", async () => {
        const response = await app.request(`/api/app/item/${LOWER[type]}/others`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: "{}",
        });

        expect(response.status).toBe(401);
    });

    test("403 for a read-only token and for the write key of the other type; the flag stays", async () => {
        const item = await seed(type, `${PREFIX}${type}-RO`);
        const body = { ids: [item.id], is_others: true };

        const statuses = [
            (await others(type, tokens[`${LOWER[type]}Read`]!, body)).status,
            (await others(type, tokens[`${LOWER[OTHER[type]]}Write`]!, body)).status,
        ];

        expect(statuses).toEqual([403, 403]);
        expect((await row(item.id)).is_others).toBe(false);
    });

    test("AC24 sets Others on 3 items, answers count 3, bumps the version, and writes one activity row with the count and SKUs", async () => {
        const items = [
            await seed(type, `${PREFIX}${type}-A`),
            await seed(type, `${PREFIX}${type}-B`),
            await seed(type, `${PREFIX}${type}-C`),
        ];
        const untouched = await seed(type, `${PREFIX}${type}-D`);

        const response = await others(type, write(), { ids: items.map((item) => item.id), is_others: true });

        expect(response.status).toBe(200);
        expect(ResponseBulkOthersItemSchema.parse(((await response.json()) as { data: unknown }).data)).toEqual({ count: 3 });
        for (const item of items) {
            expect(await row(item.id)).toMatchObject({ is_others: true, version: item.version + 1, updated_by: ACTOR });
        }
        expect(await row(untouched.id)).toMatchObject({ is_others: false, version: untouched.version });
        const written = await logs();
        expect(written).toHaveLength(1);
        expect(written[0]!.activity).toBe("UPDATE");
        expect(written[0]!.description).toContain("3");
        expect(written[0]!.description).toContain(`${PREFIX}${type}-A`);
        expect(written[0]!.description).toContain(`${PREFIX}${type}-C`);
    });

    test("sets Others off again", async () => {
        const item = await seed(type, `${PREFIX}${type}-OFF`);
        await others(type, write(), { ids: [item.id], is_others: true });

        const response = await others(type, write(), { ids: [item.id], is_others: false });

        expect(response.status).toBe(200);
        expect((await row(item.id)).is_others).toBe(false);
    });

    test("422 for an empty list, a duplicate id, a missing flag, and an extra field", async () => {
        const item = await seed(type, `${PREFIX}${type}-V`);

        const statuses = [
            (await others(type, write(), { ids: [], is_others: true })).status,
            (await others(type, write(), { ids: [item.id, item.id], is_others: true })).status,
            (await others(type, write(), { ids: [item.id] })).status,
            (await others(type, write(), { ids: [item.id], is_others: true, status: "ACTIVE" })).status,
        ];

        expect(statuses).toEqual([422, 422, 422, 422]);
    });

    test("a trashed or unknown id refuses the batch with 409 listing the SKU, and nothing changes", async () => {
        const live = await seed(type, `${PREFIX}${type}-LIVE`);
        const trashed = await seed(type, `${PREFIX}${type}-TRASHED`);
        await prisma.item.update({ where: { id: trashed.id }, data: { deleted_at: new Date() } });

        const response = await others(type, write(), { ids: [live.id, trashed.id, MISSING_ID], is_others: true });

        expect(response.status).toBe(409);
        const body = (await response.json()) as { code: string; details: { skus: string[]; missing_ids: string[] } };
        expect(body.code).toBe("CONFLICT");
        expect(body.details.skus).toEqual([`${PREFIX}${type}-TRASHED`]);
        expect(body.details.missing_ids).toEqual([MISSING_ID]);
        expect((await row(live.id)).is_others).toBe(false);
        expect(await logs()).toHaveLength(0);
    });

    test("an id of the other type refuses the batch and hides its SKU", async () => {
        const live = await seed(type, `${PREFIX}${type}-LIVE3`);
        const foreign = await seed(OTHER[type], `${PREFIX}${type}-FOREIGN`);

        const response = await others(type, write(), { ids: [live.id, foreign.id], is_others: true });

        expect(response.status).toBe(409);
        expect(JSON.stringify(await response.json())).not.toContain(`${PREFIX}${type}-FOREIGN`);
        expect((await row(foreign.id)).is_others).toBe(false);
        expect((await row(live.id)).is_others).toBe(false);
    });

    test("S06: 413 for a body over 512 KiB, before schema validation", async () => {
        const response = await others(type, write(), `{"ids":["${"x".repeat(512 * 1024)}"],"is_others":true}`);

        expect(response.status).toBe(413);
        expect(await response.json()).toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
    });
});

describe("bulk Others holds the row locks (D14)", () => {
    const waitForRowLockWaiter = async (): Promise<boolean> => {
        const deadline = Date.now() + 10_000;
        while (Date.now() < deadline) {
            const [state] = await prisma.$queryRaw<Array<{ count: number }>>`
                SELECT COUNT(*)::int AS count FROM pg_stat_activity
                WHERE datname = current_database() AND wait_event_type = 'Lock'
                AND query ILIKE '%FROM items%' AND query ILIKE '%FOR UPDATE%'`;
            if ((state?.count ?? 0) >= 1) return true;
            await Bun.sleep(25);
        }
        return false;
    };

    test("a bulk waits for a held lock, then sees the committed Trash state and refuses with 409", async () => {
        const item = await seed("FG", `${PREFIX}RACE-1`);
        const other = await seed("FG", `${PREFIX}RACE-2`);
        let release!: () => void;
        let ready!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        const locked = new Promise<void>((resolve) => { ready = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${item.id} FOR UPDATE`;
            ready();
            await released;
            await tx.item.update({ where: { id: item.id }, data: { deleted_at: new Date() } });
        }, { timeout: 15_000 });
        await locked;

        const second = bulkChangeItemOthers("FG", { ids: [other.id, item.id], is_others: true }, ACTOR);
        const outcome = second.then(
            () => "changed" as const,
            (error: { statusCode?: number }) => error.statusCode ?? 0,
        );
        const waiterSeen = await waitForRowLockWaiter();
        release();
        await holder;

        expect(waiterSeen).toBe(true);
        expect(await outcome).toBe(409);
        expect((await row(other.id)).is_others).toBe(false);
        expect((await row(item.id)).is_others).toBe(false);
    });

    test("two bulks on the same ids in opposite order both finish: no deadlock, both counts are 2", async () => {
        const first = await seed("RM", `${PREFIX}ORD-1`);
        const second = await seed("RM", `${PREFIX}ORD-2`);

        const results = await Promise.all([
            bulkChangeItemOthers("RM", { ids: [first.id, second.id], is_others: true }, ACTOR),
            bulkChangeItemOthers("RM", { ids: [second.id, first.id], is_others: false }, ACTOR),
        ]);

        expect(results.map((result) => result.count)).toEqual([2, 2]);
        expect((await row(first.id)).is_others).toBe((await row(second.id)).is_others);
        expect((await row(first.id)).version).toBe(first.version + 2);
    });
});

describe.each(["FG", "RM"] as const)("%s item permanent delete (BR26)", (type) => {
    const del = () => tokens[`${LOWER[type]}Delete`]!;
    const trash = (id: string) => prisma.item.update({ where: { id }, data: { deleted_at: new Date() } });

    test("401 without a token", async () => {
        const response = await app.request(`/api/app/item/${LOWER[type]}/${MISSING_ID}/permanent`, { method: "DELETE" });

        expect(response.status).toBe(401);
    });

    test("403 for a write-only token and for the delete key of the other type; the row stays", async () => {
        const item = await seed(type, `${PREFIX}${type}-P403`);
        await trash(item.id);

        const statuses = [
            (await permanent(type, tokens[`${LOWER[type]}Write`]!, item.id)).status,
            (await permanent(type, tokens[`${LOWER[OTHER[type]]}Delete`]!, item.id)).status,
        ];

        expect(statuses).toEqual([403, 403]);
        expect(await prisma.item.count({ where: { id: item.id } })).toBe(1);
    });

    test("AC19 answers 409 ITEM_HAS_ISSUANCE for an item in Trash with issuance, keeps it in Trash, writes no log (BR13, AB7)", async () => {
        const item = await seed(type, `${PREFIX}${type}-GOR-30`);
        const channel = await prisma.issuanceChannel.create({ data: { code: `${PREFIX}CH-${type}`, name: `${PREFIX}Channel`, created_by: ACTOR } });
        await prisma.itemIssuance.create({
            data: { item_id: item.id, item_type: type, channel_id: channel.id, year: 2026, month: 10, qty: 5, created_by: ACTOR },
        });
        await trash(item.id);

        const response = await permanent(type, del(), item.id);

        expect(response.status).toBe(409);
        expect(JSON.stringify(await response.json())).toContain("ITEM_HAS_ISSUANCE");
        expect((await row(item.id)).deleted_at).not.toBeNull();
        expect(await prisma.itemIssuance.count({ where: { item_id: item.id } })).toBe(1);
        expect(await logs()).toHaveLength(0);
    });

    test("AC28 deletes an item in Trash, frees its SKU for the other type, and writes one activity row", async () => {
        const item = await seed(type, `${PREFIX}FO-DEL-${type}`);
        await trash(item.id);

        const response = await permanent(type, del(), item.id);

        expect(response.status).toBe(200);
        expect(await prisma.item.count({ where: { id: item.id } })).toBe(0);
        const reuse = await seed(OTHER[type], `${PREFIX}FO-DEL-${type}`);
        expect(reuse.type).toBe(OTHER[type]);
        const written = await logs();
        expect(written).toHaveLength(1);
        expect(written[0]!.activity).toBe("DELETE");
        expect(written[0]!.description).toContain(`${PREFIX}FO-DEL-${type}`);
    });

    test("AC28 answers 409 for a live item, keeps the row, and writes no activity row", async () => {
        const item = await seed(type, `${PREFIX}${type}-LIVE`);

        const response = await permanent(type, del(), item.id);

        expect(response.status).toBe(409);
        expect(await prisma.item.count({ where: { id: item.id } })).toBe(1);
        expect(await logs()).toHaveLength(0);
    });

    test("answers 404 for an unknown id and for an id of the other type, and the other row stays", async () => {
        const foreign = await seed(OTHER[type], `${PREFIX}${type}-FOREIGN`);
        await trash(foreign.id);

        const statuses = [(await permanent(type, del(), MISSING_ID)).status, (await permanent(type, del(), foreign.id)).status];

        expect(statuses).toEqual([404, 404]);
        expect(await prisma.item.count({ where: { id: foreign.id } })).toBe(1);
    });

    test("answers 422 for an id that is not a guid", async () => {
        const response = await permanent(type, del(), "not-a-guid");

        expect(response.status).toBe(422);
    });
});

describe("create and edit rules (AC2a, AC22, AC23, BR20, BR21)", () => {
    const create = (type: Type, body: Record<string, unknown>) =>
        app.request(`/api/app/item/${LOWER[type]}`, { method: "POST", headers: headers(tokens[`${LOWER[type]}Write`]!), body: JSON.stringify(body) });
    const fgBody = (sku: string, extra: Record<string, unknown> = {}) => ({
        sku, name: `${PREFIX}Parfum`, category: `${PREFIX}Parfum`, unit: UNIT, size: SIZE, gender: "WOMEN", ...extra,
    });
    const rmBody = (sku: string, extra: Record<string, unknown> = {}) => ({
        sku, name: `${PREFIX}Botol`, category: `${PREFIX}Botol`, unit: UNIT, ...extra,
    });

    test("AC2a stores Others on for an FG item created with Others on", async () => {
        const response = await create("FG", fgBody(`${PREFIX}FG-OTH`, { is_others: true }));

        expect(response.status).toBe(201);
        const dto = ResponseItemSchema.parse(((await response.json()) as { data: unknown }).data);
        expect(dto.is_others).toBe(true);
        expect((await row(dto.id)).is_others).toBe(true);
    });

    test("AC2a stores Others off for an RM item created without Others", async () => {
        const response = await create("RM", rmBody(`${PREFIX}RM-OTH`));

        expect(response.status).toBe(201);
        const dto = ResponseItemSchema.parse(((await response.json()) as { data: unknown }).data);
        expect(dto.is_others).toBe(false);
        expect((await row(dto.id)).is_others).toBe(false);
    });

    test("AC22 refuses an edit that sends another SKU with 422, and the SKU stays", async () => {
        for (const type of ["FG", "RM"] as const) {
            const item = await seed(type, `${PREFIX}GOR-30-${type}`);
            const body = type === "FG"
                ? { name: item.name, category: `${PREFIX}Parfum`, unit: UNIT, size: SIZE, gender: "WOMEN", version: item.version, sku: `${PREFIX}GOR-31-${type}` }
                : { name: item.name, category: `${PREFIX}Botol`, unit: UNIT, version: item.version, sku: `${PREFIX}GOR-31-${type}` };

            const response = await app.request(`/api/app/item/${LOWER[type]}/${item.id}`, {
                method: "PUT",
                headers: headers(tokens[`${LOWER[type]}Write`]!),
                body: JSON.stringify(body),
            });

            expect(response.status).toBe(422);
            expect((await row(item.id)).sku).toBe(`${PREFIX}GOR-30-${type}`);
        }
    });

    test("BR20 an edit without a SKU keeps the stored SKU and changes the other fields", async () => {
        const item = await seed("RM", `${PREFIX}KEEP`);

        const response = await app.request(`/api/app/item/rm/${item.id}`, {
            method: "PUT",
            headers: headers(tokens.rmWrite!),
            body: JSON.stringify({ name: `${PREFIX}Baru`, category: `${PREFIX}Botol`, unit: UNIT, is_others: true, version: item.version }),
        });

        expect(response.status).toBe(200);
        expect(await row(item.id)).toMatchObject({ sku: `${PREFIX}KEEP`, name: `${PREFIX}Baru`, is_others: true, version: item.version + 1 });
    });

    test("AC23 creates the unit ROLL when it does not exist, with the item", async () => {
        const roll = `${PREFIX}ROLL`;
        expect(await prisma.unit.count({ where: { name: roll } })).toBe(0);

        const response = await create("RM", rmBody(`${PREFIX}RM-ROLL`, { unit: roll }));

        expect(response.status).toBe(201);
        const unit = await prisma.unit.findFirstOrThrow({ where: { name: roll } });
        expect((await prisma.item.findFirstOrThrow({ where: { sku: `${PREFIX}RM-ROLL` } })).unit_id).toBe(unit.id);
    });

    test("AC23 refuses a create without a category, or without a unit, with a field error and stores nothing", async () => {
        const { category: _category, ...noCategory } = rmBody(`${PREFIX}RM-NOCAT`);
        const { unit: _unit, ...noUnit } = rmBody(`${PREFIX}RM-NOUNIT`);

        const responses = [await create("RM", noCategory), await create("RM", noUnit)];

        expect(responses.map((response) => response.status)).toEqual([422, 422]);
        const first = (await responses[0]!.json()) as { details: Array<{ path: string[] }> };
        expect(first.details.map((issue) => issue.path[0])).toContain("category");
        expect(await prisma.item.count({ where: { sku: { startsWith: `${PREFIX}RM-NO` } } })).toBe(0);
    });

    test("BR21 refuses an FG create without a size or a gender: no silent default", async () => {
        const { size: _size, ...noSize } = fgBody(`${PREFIX}FG-NOSIZE`);
        const { gender: _gender, ...noGender } = fgBody(`${PREFIX}FG-NOGEN`);

        const responses = [await create("FG", noSize), await create("FG", noGender)];

        expect(responses.map((response) => response.status)).toEqual([422, 422]);
        expect(await prisma.item.count({ where: { sku: { startsWith: `${PREFIX}FG-NO` } } })).toBe(0);
    });
});
