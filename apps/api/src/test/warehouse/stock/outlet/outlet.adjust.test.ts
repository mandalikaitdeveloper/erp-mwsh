import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { ResponseItemStockOutletAdjustSchema } from "@erp/shared/warehouse/stock/outlet/outlet.schema";
import prisma from "../../../../config/prisma.js";
import { adjust } from "../../../../modules/application/warehouse/stock/outlet/outlet.service.js";
import { holdLock, waitForLockWaiters } from "../../../fixtures/race.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../setup.js";
import { newItem } from "../stock.fixture.js";
import { assignIntegrationClient, cleanupOutletStock, newOutlet, postOutletStock, type OutletFixture } from "./outlet.fixture.js";

// Adjust at an outlet (api.md → S7f delta: POST /outlet/adjust; README BR76, BR81, BR82; AC145, AC156, AC157, AC159).
// It posts FG GOOD, IN or OUT by the sign of qty, at the posting time. Real Postgres and the item ledger.

const P = "ioa-";
const ACTOR = { id: TEST_STAFF_ID, email: "outlet-adjust@test.local" };
const OTHER_ACTOR = { id: TEST_SUPERADMIN_ID, email: "outlet-adjust-2@test.local" };

let tp: OutletFixture;
let gor30: string;
let rmAlc: string;

const body = (over: Record<string, unknown> = {}) => ({
    item_id: gor30,
    outlet_slug: tp.slug,
    qty: 5,
    reason: "Penjualan 4 Des",
    idempotency_key: randomUUID(),
    ...over,
});

const balance = async (itemId: string, outletId: string, condition: "GOOD" | "RETURN" = "GOOD") =>
    Number((await prisma.itemStockBalance.findFirst({ where: { item_id: itemId, outlet_id: outletId, stock_condition: condition } }))?.qty ?? 0);
const movements = (outletId: string) => prisma.itemStockMovement.count({ where: { outlet_id: outletId } });

beforeAll(async () => {
    await cleanupOutletStock(P);
    gor30 = await newItem("FG", `${P}gor-30`, "IOA GOR 30");
    rmAlc = await newItem("RM", `${P}rm-alc`, "IOA RM Alc");
});

afterAll(async () => {
    await cleanupOutletStock(P);
});

// A fresh outlet per test, so a test reads no balance of another test.
async function freshOutlet(tag: string, good = 0): Promise<OutletFixture> {
    const outlet = await newOutlet(P, `${tag}-${randomUUID().slice(0, 6)}`);
    if (good > 0) await postOutletStock(outlet.id, [{ itemId: gor30, delta: good }]);
    tp = outlet;
    return outlet;
}

describe("adjust", () => {
    test("AC156: OUT 4 from GOOD 9 leaves GOOD 5 and the movement holds the reason, the actor, and the outlet", async () => {
        const outlet = await freshOutlet("out", 9);

        const { data, item_sku } = await adjust(body({ qty: -4 }), ACTOR);

        expect(ResponseItemStockOutletAdjustSchema.safeParse(data).success).toBe(true);
        expect(item_sku).toBe(`${P}gor-30`);
        expect(data).toMatchObject({
            replayed: false,
            movement: { item_id: gor30, outlet_slug: outlet.slug, movement_type: "OUT", qty: 4, qty_before: 9, qty_after: 5 },
        });
        expect(await balance(gor30, outlet.id)).toBe(5);
        const row = await prisma.itemStockMovement.findUniqueOrThrow({ where: { id: data.movement.id } });
        expect(row).toMatchObject({ outlet_id: outlet.id, warehouse_id: null, stock_condition: "GOOD", reason: "Penjualan 4 Des", actor: ACTOR.email, condition_document_id: null });
        expect(row.created_at).toBeInstanceOf(Date);
    });

    test("a positive qty is an IN and creates the balance row of a new outlet", async () => {
        const outlet = await freshOutlet("in");

        const { data } = await adjust(body({ qty: 7, reason: "Koreksi masuk" }), ACTOR);

        expect(data.movement).toMatchObject({ movement_type: "IN", qty: 7, qty_before: 0, qty_after: 7 });
        expect(await balance(gor30, outlet.id)).toBe(7);
    });

    test("AC157: OUT 6 from GOOD 5 is refused whole and GOOD stays 5", async () => {
        const outlet = await freshOutlet("short", 5);
        const before = await movements(outlet.id);

        await expect(adjust(body({ qty: -6 }), ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });

        expect(await balance(gor30, outlet.id)).toBe(5);
        expect(await movements(outlet.id)).toBe(before);
    });

    test("an adjust touches GOOD only: RETURN of the outlet stays", async () => {
        const outlet = await freshOutlet("keep", 5);
        await postOutletStock(outlet.id, [{ itemId: gor30, condition: "RETURN", delta: 3 }]);

        await adjust(body({ qty: -2 }), ACTOR);

        expect(await balance(gor30, outlet.id)).toBe(3);
        expect(await balance(gor30, outlet.id, "RETURN")).toBe(3);
    });

    test("AC145: an RM item at an outlet is refused 400 STOCK_CONDITION_INVALID and no balance changes", async () => {
        const outlet = await freshOutlet("rm");

        await expect(adjust(body({ item_id: rmAlc }), ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_CONDITION_INVALID" });

        expect(await prisma.itemStockBalance.count({ where: { outlet_id: outlet.id } })).toBe(0);
        expect(await movements(outlet.id)).toBe(0);
    });

    test("AC145: an outlet in Trash takes no adjust", async () => {
        const outlet = await freshOutlet("trash", 4);
        await prisma.outlet.update({ where: { id: outlet.id }, data: { deleted_at: new Date() } });

        await expect(adjust(body({ qty: 1 }), ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });
        await prisma.outlet.update({ where: { id: outlet.id }, data: { deleted_at: null } });

        expect(await balance(gor30, outlet.id)).toBe(4);
    });

    test("an unknown outlet answers 404 STOCK_LOCATION_NOT_FOUND", async () => {
        await freshOutlet("none");

        await expect(adjust(body({ outlet_slug: `${P}nobody` }), ACTOR)).rejects.toMatchObject({ statusCode: 404, code: "STOCK_LOCATION_NOT_FOUND" });
    });

    test("a missing item and a trashed item answer 404 STOCK_ITEM_NOT_FOUND", async () => {
        await freshOutlet("noitem");
        const trashed = await newItem("FG", `${P}gor-trash`, "IOA trash");
        await prisma.item.update({ where: { id: trashed }, data: { deleted_at: new Date() } });

        for (const id of [randomUUID(), trashed]) {
            await expect(adjust(body({ item_id: id }), ACTOR)).rejects.toMatchObject({ statusCode: 404, code: "STOCK_ITEM_NOT_FOUND" });
        }
    });

    // S11 (BR16, AC22) replaces AC159 (BR84): an outlet that an integration client manages refuses the ERP adjust.
    test("AC22: an outlet that an integration client manages refuses the adjust with 409 and keeps its balance", async () => {
        const outlet = await freshOutlet("managed", 3);
        await assignIntegrationClient(P, outlet.id);

        await expect(adjust(body({ qty: -1 }), ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_LOCATION_INTEGRATION_MANAGED" });

        expect(await balance(gor30, outlet.id)).toBe(3);
    });
});

describe("adjust idempotency (S11)", () => {
    test("an identical retry returns the first movement with replayed true and posts nothing more", async () => {
        const outlet = await freshOutlet("replay", 9);
        const request = body({ qty: -4 });

        const first = await adjust(request, ACTOR);
        const second = await adjust(request, ACTOR);

        expect(first.data.replayed).toBe(false);
        expect(second.data.replayed).toBe(true);
        expect(second.data.movement).toEqual(first.data.movement);
        expect(await balance(gor30, outlet.id)).toBe(5);
    });

    test("the same key with another payload answers 409 IDEMPOTENCY_CONFLICT", async () => {
        const outlet = await freshOutlet("conflict", 9);
        const key = randomUUID();
        await adjust(body({ qty: -1, idempotency_key: key }), ACTOR);

        await expect(adjust(body({ qty: -2, idempotency_key: key }), ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });

        expect(await balance(gor30, outlet.id)).toBe(8);
    });

    test("the same key from another actor is a new request", async () => {
        const outlet = await freshOutlet("actor", 9);
        const key = randomUUID();

        await adjust(body({ qty: -1, idempotency_key: key }), ACTOR);
        const second = await adjust(body({ qty: -1, idempotency_key: key }), OTHER_ACTOR);

        // The movement key is unique per (scope, key) with the scope per actor, so the other actor posts once more.
        expect(second.data.replayed).toBe(false);
        expect(await balance(gor30, outlet.id)).toBe(7);
    });

    test("a retry still answers the first result after the outlet went to Trash", async () => {
        const outlet = await freshOutlet("later", 9);
        const request = body({ qty: -3 });
        const first = await adjust(request, ACTOR);
        await prisma.outlet.update({ where: { id: outlet.id }, data: { deleted_at: new Date() } });

        const retry = await adjust(request, ACTOR);
        await prisma.outlet.update({ where: { id: outlet.id }, data: { deleted_at: null } });

        expect(retry.data.replayed).toBe(true);
        expect(retry.data.movement.id).toBe(first.data.movement.id);
    });

    test("two parallel identical requests post once", async () => {
        const outlet = await freshOutlet("parallel", 9);
        const request = body({ qty: -4 });

        const results = await Promise.all([adjust(request, ACTOR), adjust(request, ACTOR)]);

        expect(results.map((result) => result.data.replayed).sort()).toEqual([false, true]);
        expect(await balance(gor30, outlet.id)).toBe(5);
        expect(await movements(outlet.id)).toBe(2);
    });
});

// Requests with different keys share no idempotency lock: only the item lock and the balance row lock keep the balance whole (BR82, D13, D14, T07).
describe("adjust races: different keys against one balance (T07)", () => {
    const refusedCodes = (results: PromiseSettledResult<unknown>[]) =>
        results.flatMap((result) => (result.status === "rejected" ? [(result.reason as { code?: string }).code] : []));

    test("two OUT 3 against GOOD 5 with different keys, balance row held: one posts, one answers 400 STOCK_INSUFFICIENT, GOOD stays 2", async () => {
        const outlet = await freshOutlet("race-held", 5);
        const holder = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM item_stock_balances WHERE outlet_id = ${outlet.id} AND item_id = ${gor30} AND stock_condition = 'GOOD' FOR UPDATE`;
        });

        const calls = Promise.allSettled([adjust(body({ qty: -3 }), ACTOR), adjust(body({ qty: -3 }), ACTOR)]);
        await waitForLockWaiters(2);
        await holder.release();
        const results = await calls;

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const refused = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
        expect(refused?.reason).toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await balance(gor30, outlet.id)).toBe(2);
        // The seed movement and the one OUT: the refused call wrote no movement.
        expect(await movements(outlet.id)).toBe(2);
    });

    test("ten OUT 1 against GOOD 4 with different keys: four post, six answer STOCK_INSUFFICIENT, GOOD is 0 and never below", async () => {
        const outlet = await freshOutlet("race-ten", 4);

        const results = await Promise.allSettled(Array.from({ length: 10 }, () => adjust(body({ qty: -1 }), ACTOR)));

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(4);
        expect(refusedCodes(results)).toEqual(Array(6).fill("STOCK_INSUFFICIENT"));
        expect(await balance(gor30, outlet.id)).toBe(0);
        expect(await movements(outlet.id)).toBe(5);
        const lowest = await prisma.itemStockMovement.findMany({ where: { outlet_id: outlet.id }, select: { qty_after: true } });
        for (const row of lowest) expect(Number(row.qty_after)).toBeGreaterThanOrEqual(0);
    });
});
