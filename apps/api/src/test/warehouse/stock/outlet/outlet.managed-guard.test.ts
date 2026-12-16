import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../../config/prisma.js";
import { jakartaToday } from "../../../../lib/outlet-safety-stock.js";
import { adjust, createCondition, reverseCondition } from "../../../../modules/application/warehouse/stock/outlet/outlet.service.js";
import { holdLock, waitForLockWaiters } from "../../../fixtures/race.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { newItem } from "../stock.fixture.js";
import { assignIntegrationClient, cleanupOutletStock, newOutlet, postOutletStock } from "./outlet.fixture.js";

// BR16 (S11): at an outlet set on an integration client, the ERP outlet adjust, the condition move, and its reversal answer 409
// STOCK_LOCATION_INTEGRATION_MANAGED (AC22). The check runs after the outlet share lock, so an assignment that a client save commits
// first is seen (flow.md → Managed-outlet guard on ERP writers; L381). Real Postgres and the item ledger.

const P = "iom-";
const ACTOR = { id: TEST_STAFF_ID, email: "outlet-managed@test.local" };
const MANAGED = { statusCode: 409, code: "STOCK_LOCATION_INTEGRATION_MANAGED" } as const;

let gor30: string;

const today = () => jakartaToday(new Date());
const adjustBody = (outletSlug: string, over: Record<string, unknown> = {}) => ({
    item_id: gor30, outlet_slug: outletSlug, qty: -1, reason: "Koreksi", idempotency_key: randomUUID(), ...over,
});
const moveBody = (outletSlug: string, over: Record<string, unknown> = {}) => ({
    item_id: gor30, outlet_slug: outletSlug, occurred_on: today(), qty: 2, reason: "Kemasan penyok", idempotency_key: randomUUID(), ...over,
});
const reverseBody = (version: number) => ({ expected_version: version, reason: "Salah pindah", idempotency_key: randomUUID() });

const balance = async (outletId: string, condition: "GOOD" | "RETURN" = "GOOD") =>
    Number((await prisma.itemStockBalance.findFirst({ where: { item_id: gor30, outlet_id: outletId, stock_condition: condition } }))?.qty ?? 0);
const movements = (outletId: string) => prisma.itemStockMovement.count({ where: { outlet_id: outletId } });
const documents = (outletId: string) => prisma.itemStockConditionDocument.count({ where: { outlet_id: outletId } });

async function outletWith(tag: string, good = 5) {
    const outlet = await newOutlet(P, `${tag}-${randomUUID().slice(0, 6)}`);
    await postOutletStock(outlet.id, [{ itemId: gor30, delta: good }]);
    return outlet;
}

beforeAll(async () => {
    await cleanupOutletStock(P);
    gor30 = await newItem("FG", `${P}gor-30`, "IOM GOR 30");
});
afterAll(async () => {
    await cleanupOutletStock(P);
});

describe("AC22: the adjust at a managed outlet", () => {
    test("answers 409 and writes nothing; the same adjust at a free outlet posts", async () => {
        const managed = await outletWith("adj-m");
        const free = await outletWith("adj-f");
        await assignIntegrationClient(P, managed.id);
        const movementsBefore = await movements(managed.id);

        await expect(adjust(adjustBody(managed.slug), ACTOR)).rejects.toMatchObject(MANAGED);
        const { data } = await adjust(adjustBody(free.slug), ACTOR);

        expect(await balance(managed.id)).toBe(5);
        expect(await movements(managed.id)).toBe(movementsBefore);
        expect(data.movement.qty_after).toBe(4);
    });

    test("an ended assignment frees the outlet again", async () => {
        const outlet = await outletWith("adj-end");
        await assignIntegrationClient(P, outlet.id);
        await prisma.integrationStockLocation.updateMany({ where: { outlet_id: outlet.id }, data: { removed_at: new Date(), removed_by: ACTOR.email } });

        const { data } = await adjust(adjustBody(outlet.slug), ACTOR);

        expect(data.movement.qty_after).toBe(4);
    });

    test("L381: an assignment saved while the adjust holds the outlet share lock waits; the adjust posts, then the next adjust is refused", async () => {
        const outlet = await outletWith("adj-race");
        // The test holds the item lock, so the adjust takes the outlet share lock and then waits for the item.
        const itemLock = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM items WHERE id = ${gor30} FOR UPDATE`; });
        const writer = adjust(adjustBody(outlet.slug), ACTOR).then((value) => ({ value }), (error: unknown) => ({ error }));
        await waitForLockWaiters(1);
        // The client save: outlet FOR UPDATE (waits for the share lock), then the assignment row.
        let saved = false;
        const save = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM outlets WHERE id = ${outlet.id} FOR UPDATE`;
            const client = await tx.integrationClient.create({ data: { code: `${P}client-${randomUUID().slice(0, 8)}`.toUpperCase(), name: `${P}Client`, created_by: ACTOR.email } });
            await tx.integrationStockLocation.create({ data: { client_id: client.id, outlet_id: outlet.id, created_by: ACTOR.email } });
        }).then(() => { saved = true; });
        await waitForLockWaiters(2);
        expect(saved).toBe(false);

        await itemLock.release();
        const first = await writer;
        await save;

        expect("value" in first).toBe(true);
        expect(await balance(outlet.id)).toBe(4);
        await expect(adjust(adjustBody(outlet.slug), ACTOR)).rejects.toMatchObject(MANAGED);
        expect(await balance(outlet.id)).toBe(4);
    });
});

describe("S2-F1: a managed outlet answers 409 before any shortage check", () => {
    test("adjust at a managed outlet with GOOD 0 answers 409, not 400", async () => {
        const outlet = await newOutlet(P, `short-adj-${randomUUID().slice(0, 6)}`);
        await assignIntegrationClient(P, outlet.id);

        await expect(adjust(adjustBody(outlet.slug, { qty: -1 }), ACTOR)).rejects.toMatchObject(MANAGED);
    });

    test("a condition move of 1 at a managed outlet with GOOD 0 answers 409, not 400 STOCK_INSUFFICIENT", async () => {
        const outlet = await newOutlet(P, `short-mv-${randomUUID().slice(0, 6)}`);
        await assignIntegrationClient(P, outlet.id);

        await expect(createCondition(moveBody(outlet.slug, { qty: 1 }), ACTOR)).rejects.toMatchObject(MANAGED);
        expect(await documents(outlet.id)).toBe(0);
    });

    test("a reversal at a managed outlet with RETURN 0 answers 409, not 400 STOCK_INSUFFICIENT", async () => {
        const outlet = await outletWith("short-rev");
        const moved = await createCondition(moveBody(outlet.slug), ACTOR);
        await assignIntegrationClient(P, outlet.id);
        await prisma.itemStockBalance.updateMany({ where: { item_id: gor30, outlet_id: outlet.id, stock_condition: "RETURN" }, data: { qty: 0 } });

        await expect(reverseCondition(moved.document.slug, reverseBody(moved.document.version), ACTOR)).rejects.toMatchObject(MANAGED);
        expect(await documents(outlet.id)).toBe(1);
    });
});

describe("AC22: the condition move and its reversal at a managed outlet", () => {
    test("the move answers 409 and writes no document; a free outlet moves", async () => {
        const managed = await outletWith("cnd-m");
        const free = await outletWith("cnd-f");
        await assignIntegrationClient(P, managed.id);

        await expect(createCondition(moveBody(managed.slug), ACTOR)).rejects.toMatchObject(MANAGED);
        const { document } = await createCondition(moveBody(free.slug), ACTOR);

        expect(await documents(managed.id)).toBe(0);
        expect(await balance(managed.id, "RETURN")).toBe(0);
        expect(document.qty).toBe(2);
    });

    test("the reversal of a move made before the assignment answers 409; at a free outlet the reversal succeeds", async () => {
        const managed = await outletWith("rev-m");
        const free = await outletWith("rev-f");
        const movedManaged = await createCondition(moveBody(managed.slug), ACTOR);
        const movedFree = await createCondition(moveBody(free.slug), ACTOR);
        await assignIntegrationClient(P, managed.id);

        await expect(reverseCondition(movedManaged.document.slug, reverseBody(movedManaged.document.version), ACTOR)).rejects.toMatchObject(MANAGED);
        const reversed = await reverseCondition(movedFree.document.slug, reverseBody(movedFree.document.version), ACTOR);

        expect(await balance(managed.id, "RETURN")).toBe(2);
        expect(await documents(managed.id)).toBe(1);
        expect(reversed.replayed).toBe(false);
    });
});
