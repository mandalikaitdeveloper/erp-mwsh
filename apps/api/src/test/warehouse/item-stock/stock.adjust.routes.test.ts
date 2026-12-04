import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { ResponseAdjustItemStockSchema } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { lockItemStockItems } from "../../../lib/item-stock-ledger.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { ACTOR, cleanupItemStock, newItem, newWarehouse, post, tokenWith, trashItem } from "./stock.fixture.js";

// The adjust routes of the item stock module (api.md → Endpoints: POST /{T}/adjust; Adjust body; Error cases).
// Real Postgres and route tests through app.request(). The rate limiter skips NODE_ENV=test (L190), so the 429 case
// is a QA black-box case (AC41), not a test here. The body has no month and no date (item-stock-live BR4, AC4, AB3).

const P = "isc-";
const BASE = "/api/app/warehouse/item-stock";
const FG_WRITE = "warehouse:item-stock:fg:write";
const RM_WRITE = "warehouse:item-stock:rm:write";
const FG_WH = `${P}gfg-sby`;
const RM_WH = `${P}grm-prd`;
const TRASH_WH = `${P}trash`;

const ROUTES = [
    { path: `${BASE}/fg/adjust`, type: "FG" as const, own: FG_WRITE, other: RM_WRITE, slug: FG_WH },
    { path: `${BASE}/rm/adjust`, type: "RM" as const, own: RM_WRITE, other: FG_WRITE, slug: RM_WH },
] as const;

const body = (itemId: string, slug: string, over: Record<string, unknown> = {}) => ({
    item_id: itemId,
    location_slug: slug,
    mode: "IN",
    qty: 5,
    reason: "Adjust",
    idempotency_key: randomUUID(),
    ...over,
});

const freshItem = (type: "FG" | "RM") => {
    const token = randomUUID().slice(0, 8);
    return newItem(type, `${P}${type.toLowerCase()}-${token}`, `ISC ${type} ${token}`);
};

const movementCount = () => prisma.itemStockMovement.count({ where: { warehouse: { slug: { startsWith: P } } } });

beforeAll(async () => {
    await cleanupItemStock(P);
    await newWarehouse({ slug: FG_WH, name: "ISC Gudang FG", types: ["FINISH_GOODS"] });
    await newWarehouse({ slug: RM_WH, name: "ISC Gudang RM", types: ["RAW_MATERIAL"] });
    const trashId = await newWarehouse({ slug: TRASH_WH, name: "ISC Gudang Sampah", types: ["FINISH_GOODS"] });
    await prisma.warehouse.update({ where: { id: trashId }, data: { deleted_at: new Date() } });
});

afterAll(async () => {
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: P } } });
    await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: P } } });
    await cleanupItemStock(P);
});

for (const route of ROUTES) {
    describe(`POST ${route.path}`, () => {
        test("401 without a token", async () => {
            const res = await post(route.path, body(randomUUID(), route.slug));

            expect(res.status).toBe(401);
        });

        test("403 without an item stock write key", async () => {
            const res = await post(route.path, body(randomUUID(), route.slug), await tokenWith(["warehouse:read"]));

            expect(res.status).toBe(403);
        });

        test("403 for the write key of the other item type", async () => {
            const res = await post(route.path, body(randomUUID(), route.slug), await tokenWith([route.other]));

            expect(res.status).toBe(403);
        });

        test("201 with its own key and a body that matches the shared schema", async () => {
            const itemId = await freshItem(route.type);

            const res = await post(route.path, body(itemId, route.slug), await tokenWith([route.own]));

            expect(res.status).toBe(201);
            const data = (await res.json()).data;
            expect(ResponseAdjustItemStockSchema.safeParse(data).success).toBe(true);
            expect(data.movement).not.toHaveProperty("period_month");
            expect(typeof data.movement.created_at).toBe("string");
        });

        test("AC4 and AB3: a body with period_month answers 422 and posts nothing", async () => {
            const itemId = await freshItem(route.type);
            const before = await movementCount();

            const res = await post(route.path, body(itemId, route.slug, { period_month: "2026-01" }), await tokenWith([route.own]));

            expect(res.status).toBe(422);
            expect(await movementCount()).toBe(before);
            expect(await prisma.itemStockBalance.count({ where: { item_id: itemId } })).toBe(0);
        });

        test("AB3: a body with a date field (occurred_on, posted_at, created_at) answers 422 and posts nothing", async () => {
            const itemId = await freshItem(route.type);
            const token = await tokenWith([route.own]);
            const before = await movementCount();

            for (const field of ["occurred_on", "posted_at", "created_at", "period"]) {
                const res = await post(route.path, body(itemId, route.slug, { [field]: "2026-01-15" }), token);
                expect(res.status).toBe(422);
            }
            expect(await movementCount()).toBe(before);
        });

        test("AC15: the same key and body again returns the first result and the balance moves once; the same key with another qty answers 409 IDEMPOTENCY_CONFLICT", async () => {
            const itemId = await freshItem(route.type);
            const token = await tokenWith([route.own]);
            const request = body(itemId, route.slug, { qty: 5 });

            const first = await post(route.path, request, token);
            const again = await post(route.path, request, token);
            const changed = await post(route.path, { ...request, qty: 6 }, token);

            expect(first.status).toBe(201);
            expect(again.status).toBe(200);
            expect((await again.json()).data).toEqual({ ...(await first.json()).data, replayed: true });
            expect(changed.status).toBe(409);
            expect((await changed.json()).code).toBe("IDEMPOTENCY_CONFLICT");
            expect(await prisma.itemStockMovement.count({ where: { item_id: itemId } })).toBe(1);
            const balance = await prisma.itemStockBalance.findFirstOrThrow({ where: { item_id: itemId } });
            expect(Number(balance.qty)).toBe(5);
        });

        test("AB2: five parallel identical requests post one movement; one answers 201 and the others 200", async () => {
            const itemId = await freshItem(route.type);
            const token = await tokenWith([route.own]);
            const request = body(itemId, route.slug, { qty: 3 });

            const answers = await Promise.all(Array.from({ length: 5 }, () => post(route.path, request, token)));

            expect(answers.filter((res) => res.status === 201)).toHaveLength(1);
            expect(answers.filter((res) => res.status === 200)).toHaveLength(4);
            expect(await prisma.itemStockMovement.count({ where: { item_id: itemId } })).toBe(1);
            const balance = await prisma.itemStockBalance.findFirstOrThrow({ where: { item_id: itemId } });
            expect(Number(balance.qty)).toBe(3);
        });

        // L036, L381: the item lock stays held until every request waits on it, so the requests overlap for sure.
        test("S11, T08: five identical requests that wait on the item lock post one movement: one 201 and four 200 replays", async () => {
            const itemId = await freshItem(route.type);
            const token = await tokenWith([route.own]);
            const request = body(itemId, route.slug, { qty: 3 });
            const logs = () => prisma.loggingActivity.count({ where: { activity: "CREATE", description: { contains: sku } } });
            const sku = (await prisma.item.findUniqueOrThrow({ where: { id: itemId }, select: { sku: true } })).sku;

            const held = await holdLock(async (tx) => { await lockItemStockItems(tx, [itemId]); });
            const racers = Array.from({ length: 5 }, () => post(route.path, request, token));
            await waitForLockWaiters(5);
            await held.release();
            const answers = await Promise.all(racers);

            expect(answers.map((res) => res.status).sort()).toEqual([200, 200, 200, 200, 201]);
            const created = (await answers.find((res) => res.status === 201)!.json()).data;
            for (const res of answers.filter((answer) => answer.status === 200)) {
                expect((await res.json()).data).toEqual({ ...created, replayed: true });
            }
            expect(await prisma.itemStockMovement.count({ where: { item_id: itemId } })).toBe(1);
            expect(Number((await prisma.itemStockBalance.findFirstOrThrow({ where: { item_id: itemId } })).qty)).toBe(3);
            expect(await logs()).toBe(1);
        });

        test("S11, T08: two requests with one key and another qty that wait on the item lock post one movement: one 201 and one 409 IDEMPOTENCY_CONFLICT", async () => {
            const itemId = await freshItem(route.type);
            const token = await tokenWith([route.own]);
            const key = randomUUID();

            const held = await holdLock(async (tx) => { await lockItemStockItems(tx, [itemId]); });
            const racers = [3, 4].map((qty) => post(route.path, body(itemId, route.slug, { qty, idempotency_key: key }), token));
            await waitForLockWaiters(2);
            await held.release();
            const answers = await Promise.all(racers);

            expect(answers.map((res) => res.status).sort()).toEqual([201, 409]);
            const winner = (await answers.find((res) => res.status === 201)!.json()).data;
            const loser = await answers.find((res) => res.status === 409)!.json();
            expect(loser.code).toBe("IDEMPOTENCY_CONFLICT");
            expect(await prisma.itemStockMovement.count({ where: { item_id: itemId } })).toBe(1);
            expect(Number((await prisma.itemStockBalance.findFirstOrThrow({ where: { item_id: itemId } })).qty)).toBe(winner.movement.qty);
        });

        test("200 on an identical retry, with replayed true and the first movement (AC10)", async () => {
            const itemId = await freshItem(route.type);
            const token = await tokenWith([route.own]);
            const request = body(itemId, route.slug);

            const first = await post(route.path, request, token);
            const second = await post(route.path, request, token);

            expect(first.status).toBe(201);
            expect(second.status).toBe(200);
            const firstData = (await first.json()).data;
            const secondData = (await second.json()).data;
            expect(secondData).toEqual({ ...firstData, replayed: true });
            expect(await prisma.itemStockMovement.count({ where: { item_id: itemId } })).toBe(1);
        });

        test("AC24: two requests with one key write one activity row", async () => {
            const itemId = await freshItem(route.type);
            const sku = (await prisma.item.findUniqueOrThrow({ where: { id: itemId }, select: { sku: true } })).sku;
            const token = await tokenWith([route.own]);
            const request = body(itemId, route.slug);

            await post(route.path, request, token);
            await post(route.path, request, token);

            expect(await prisma.loggingActivity.count({ where: { activity: "CREATE", description: { contains: sku } } })).toBe(1);
        });

        test("L139, S26: a reason with a line break and a bell character is logged without them; the movement keeps the trimmed reason", async () => {
            const itemId = await freshItem(route.type);
            const sku = (await prisma.item.findUniqueOrThrow({ where: { id: itemId }, select: { sku: true } })).sku;
            const token = await tokenWith([route.own]);

            const res = await post(route.path, body(itemId, route.slug, { reason: "  Koreksi\nstok\u0007  " }), token);

            expect(res.status).toBe(201);
            const row = await prisma.loggingActivity.findFirstOrThrow({
                where: { activity: "CREATE", description: { contains: sku } },
            });
            expect(row.description).toContain("(Koreksistok)");
            expect(row.description).not.toMatch(/[\u0000-\u001f\u007f]/u);
            const movement = await prisma.itemStockMovement.findFirstOrThrow({ where: { item_id: itemId } });
            expect(movement.reason).toBe("Koreksi\nstok\u0007");
        });

        test("S06: 413 for an adjust body over 16 KB, before the parser runs, and no movement row", async () => {
            const itemId = await freshItem(route.type);
            const before = await movementCount();
            // Valid JSON with trailing spaces: only the size is over the limit.
            const payload = `${JSON.stringify(body(itemId, route.slug))}${" ".repeat(20 * 1024)}`;

            const res = await app.request(route.path, {
                method: "POST",
                headers: { Authorization: `Bearer ${await tokenWith([route.own])}`, "Content-Type": "application/json" },
                body: payload,
            });

            expect(res.status).toBe(413);
            expect(await movementCount()).toBe(before);
        });

        test("AB8: a body with stock_condition HOLD answers 422 and changes no balance", async () => {
            const itemId = await freshItem(route.type);
            const before = await movementCount();

            const res = await post(route.path, body(itemId, route.slug, { stock_condition: "HOLD" }), await tokenWith([route.own]));

            expect(res.status).toBe(422);
            expect(await movementCount()).toBe(before);
        });

        test("AB8: a mode of HOLD answers 422", async () => {
            const itemId = await freshItem(route.type);

            const res = await post(route.path, body(itemId, route.slug, { mode: "HOLD" }), await tokenWith([route.own]));

            expect(res.status).toBe(422);
        });

        test("AB3 and AC3: qty 0, a negative or huge qty, and decimals the type refuses answer 422", async () => {
            const itemId = await freshItem(route.type);
            const token = await tokenWith([route.own]);
            // FG quantities are whole (BR3); RM quantities have at most 2 decimals.
            const decimalsRefused = route.type === "FG" ? 2.5 : 2.505;

            for (const qty of [0, -1, 1e12, decimalsRefused]) {
                const res = await post(route.path, body(itemId, route.slug, { qty }), token);
                expect(res.status).toBe(422);
            }
        });

        test("AB15: an id of the old stock or of the other item type answers 404 STOCK_ITEM_NOT_FOUND and posts nothing", async () => {
            const token = await tokenWith([route.own]);
            const other = await freshItem(route.type === "FG" ? "RM" : "FG");
            const trashed = await freshItem(route.type);
            await trashItem(trashed);
            const oldFg = await prisma.finishGood.create({
                data: { code: `${P}old-fg-${randomUUID().slice(0, 6)}`, slug: `${P}old-fg-${randomUUID().slice(0, 6)}`, name: "ISC FG lama", updated_by: ACTOR },
            });
            const oldRm = await prisma.rawMaterial.create({
                data: { slug: `${P}old-rm-${randomUUID().slice(0, 6)}`, name: "ISC RM lama", updated_by: ACTOR },
            });
            const before = await movementCount();

            for (const id of [oldFg.id, oldRm.id, other, trashed]) {
                const res = await post(route.path, body(id, route.slug), token);
                expect(res.status).toBe(404);
                expect((await res.json()).code).toBe("STOCK_ITEM_NOT_FOUND");
            }
            expect(await movementCount()).toBe(before);
        });

        test("400 STOCK_LOCATION_INVALID for the Warehouse in Trash", async () => {
            const itemId = await freshItem(route.type);

            const res = await post(route.path, body(itemId, TRASH_WH), await tokenWith([route.own]));

            expect(res.status).toBe(400);
            expect((await res.json()).code).toBe("STOCK_LOCATION_INVALID");
        });
    });
}
