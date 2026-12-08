import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseBulkStatusItemSchema } from "@erp/shared/item/item.schema";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { createItem } from "../../modules/application/item/shared/item.shared.js";
import { bulkChangeItemStatus } from "../../modules/application/item/shared/item-status.shared.js";
import { TEST_STAFF_ID } from "../setup.js";

// T9: bulk status of FG and RM items (BR7, BR14, BR17, AC8, D14, N3).

const PREFIX = "ITS-";
const UNIT = `${PREFIX}UNIT`;
const SIZE = 9922;
const ACTOR = "item-status-actor@test.local";
const MISSING_ID = "00000000-0000-4000-8000-000000000000";

type Type = "FG" | "RM";
const LOWER = { FG: "fg", RM: "rm" } as const;
const OTHER: Record<Type, Type> = { FG: "RM", RM: "FG" };

const tokens: Record<string, string> = {};
const mint = (perms: string[], email: string) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });
const headers = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
const bulk = (type: Type, token: string, body: unknown) =>
    app.request(`/api/app/item/${LOWER[type]}/status`, {
        method: "PATCH",
        headers: headers(token),
        body: typeof body === "string" ? body : JSON.stringify(body),
    });

const seed = (type: Type, sku: string) =>
    type === "FG"
        ? createItem(
              { type: "FG", data: { sku, name: `${PREFIX}Parfum`, category: `${PREFIX}Parfum`, unit: UNIT, size: SIZE, gender: "WOMEN" } },
              "seed@test.local",
          )
        : createItem({ type: "RM", data: { sku, name: `${PREFIX}Botol`, category: `${PREFIX}Botol`, unit: UNIT } }, "seed@test.local");

const row = (id: string) => prisma.item.findUniqueOrThrow({ where: { id } });

async function cleanup(): Promise<void> {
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
        tokens[`${key}Write`] = await mint([`item:${key}:read`, `item:${key}:write`], ACTOR);
        tokens[`${key}Read`] = await mint([`item:${key}:read`], "item-status-reader@test.local");
    }
});

beforeEach(cleanup);
afterAll(cleanup);

describe.each(["FG", "RM"] as const)("%s item bulk status", (type) => {
    const write = () => tokens[`${LOWER[type]}Write`]!;

    test("401 without a token", async () => {
        const response = await app.request(`/api/app/item/${LOWER[type]}/status`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: "{}",
        });

        expect(response.status).toBe(401);
    });

    test("403 for a read-only token, and the status stays", async () => {
        const item = await seed(type, `${PREFIX}${type}-RO`);

        const response = await bulk(type, tokens[`${LOWER[type]}Read`]!, { ids: [item.id], status: "DISCONTINUE" });

        expect(response.status).toBe(403);
        expect((await row(item.id)).status).toBe("ACTIVE");
    });

    test("403 when the token holds the write key of the other type only", async () => {
        const item = await seed(type, `${PREFIX}${type}-XW`);

        const response = await bulk(type, tokens[`${LOWER[OTHER[type]]}Write`]!, { ids: [item.id], status: "DISCONTINUE" });

        expect(response.status).toBe(403);
        expect((await row(item.id)).status).toBe("ACTIVE");
    });

    test("AC8 sets one status on many items, answers the count, bumps the version, and writes one UPDATE row", async () => {
        const items = [await seed(type, `${PREFIX}${type}-A`), await seed(type, `${PREFIX}${type}-B`)];
        const untouched = await seed(type, `${PREFIX}${type}-C`);

        const response = await bulk(type, write(), { ids: items.map((item) => item.id), status: "DISCONTINUE" });

        expect(response.status).toBe(200);
        expect(ResponseBulkStatusItemSchema.parse(((await response.json()) as { data: unknown }).data)).toEqual({ count: 2 });
        for (const item of items) {
            expect(await row(item.id)).toMatchObject({ status: "DISCONTINUE", version: item.version + 1, updated_by: ACTOR });
        }
        expect(await row(untouched.id)).toMatchObject({ status: "ACTIVE", version: untouched.version });
        const logs = await prisma.loggingActivity.findMany({ where: { email: ACTOR } });
        expect(logs).toHaveLength(1);
        expect(logs[0]!.activity).toBe("UPDATE");
        expect(logs[0]!.description).toContain("DISCONTINUE");
        expect(logs[0]!.description).toContain(`${PREFIX}${type}-A`);
    });

    test("AC8 refuses a status value PENDING with 422 and changes nothing", async () => {
        const item = await seed(type, `${PREFIX}${type}-P`);

        const response = await bulk(type, write(), { ids: [item.id], status: "PENDING" });

        expect(response.status).toBe(422);
        expect((await row(item.id)).status).toBe("ACTIVE");
    });

    test("422 for an empty list, a duplicate id, and an extra field", async () => {
        const item = await seed(type, `${PREFIX}${type}-V`);

        const statuses = [
            (await bulk(type, write(), { ids: [], status: "ACTIVE" })).status,
            (await bulk(type, write(), { ids: [item.id, item.id], status: "ACTIVE" })).status,
            (await bulk(type, write(), { ids: [item.id], status: "ACTIVE", type: "RM" })).status,
        ];

        expect(statuses).toEqual([422, 422, 422]);
    });

    test("a trashed id refuses the whole batch with 409 listing the SKU, and nothing changes", async () => {
        const live = await seed(type, `${PREFIX}${type}-LIVE`);
        const trashed = await seed(type, `${PREFIX}${type}-TRASHED`);
        await prisma.item.update({ where: { id: trashed.id }, data: { deleted_at: new Date() } });

        const response = await bulk(type, write(), { ids: [live.id, trashed.id], status: "DISCONTINUE" });

        expect(response.status).toBe(409);
        const body = (await response.json()) as { code: string; details: { skus: string[] } };
        expect(body.code).toBe("CONFLICT");
        expect(body.details.skus).toEqual([`${PREFIX}${type}-TRASHED`]);
        expect((await row(live.id)).status).toBe("ACTIVE");
        expect((await row(trashed.id)).status).toBe("ACTIVE");
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(0);
    });

    test("an unknown id refuses the batch with 409 and lists it, and nothing changes", async () => {
        const live = await seed(type, `${PREFIX}${type}-LIVE2`);

        const response = await bulk(type, write(), { ids: [live.id, MISSING_ID], status: "DISCONTINUE" });

        expect(response.status).toBe(409);
        const body = (await response.json()) as { details: { missing_ids: string[] } };
        expect(body.details.missing_ids).toEqual([MISSING_ID]);
        expect((await row(live.id)).status).toBe("ACTIVE");
    });

    test("an id of the other type refuses the batch, hides its SKU, and its row stays", async () => {
        const live = await seed(type, `${PREFIX}${type}-LIVE3`);
        const foreign = await seed(OTHER[type], `${PREFIX}${type}-FOREIGN`);

        const response = await bulk(type, write(), { ids: [live.id, foreign.id], status: "DISCONTINUE" });

        expect(response.status).toBe(409);
        expect(JSON.stringify(await response.json())).not.toContain(`${PREFIX}${type}-FOREIGN`);
        expect((await row(foreign.id)).status).toBe("ACTIVE");
        expect((await row(live.id)).status).toBe("ACTIVE");
    });

    test("413 for a body over 512 KiB before schema validation", async () => {
        const response = await bulk(type, write(), `{"ids":["${"x".repeat(512 * 1024)}"],"status":"ACTIVE"}`);

        expect(response.status).toBe(413);
        expect(await response.json()).toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
    });
});

describe("bulk status holds the row locks (D14, N3)", () => {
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
        // The holder plays a Trash request: it holds the row, then commits the Trash state.
        const holder = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${item.id} FOR UPDATE`;
            ready();
            await released;
            await tx.item.update({ where: { id: item.id }, data: { deleted_at: new Date() } });
        }, { timeout: 15_000 });
        await locked;

        const second = bulkChangeItemStatus("FG", { ids: [other.id, item.id], status: "DISCONTINUE" }, ACTOR);
        const outcome = second.then(
            () => "changed" as const,
            (error: { statusCode?: number }) => error.statusCode ?? 0,
        );
        const waiterSeen = await waitForRowLockWaiter();
        release();
        await holder;

        // The bulk must wait on the held lock first, or the race is not proven.
        expect(waiterSeen).toBe(true);
        expect(await outcome).toBe(409);
        expect((await row(other.id)).status).toBe("ACTIVE");
        expect((await row(item.id)).status).toBe("ACTIVE");
    });

    test("two bulks on the same ids in opposite order both finish: no deadlock, both counts are 2", async () => {
        const first = await seed("RM", `${PREFIX}ORD-1`);
        const second = await seed("RM", `${PREFIX}ORD-2`);

        const results = await Promise.all([
            bulkChangeItemStatus("RM", { ids: [first.id, second.id], status: "DISCONTINUE" }, ACTOR),
            bulkChangeItemStatus("RM", { ids: [second.id, first.id], status: "NEW_LAUNCHING" }, ACTOR),
        ]);

        expect(results.map((result) => result.count)).toEqual([2, 2]);
        const statuses = [(await row(first.id)).status, (await row(second.id)).status];
        expect(statuses[0]).toBe(statuses[1]!);
        expect((await row(first.id)).version).toBe(first.version + 2);
    });
});
