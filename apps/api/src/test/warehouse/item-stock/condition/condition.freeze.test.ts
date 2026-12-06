import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { create, reverse } from "../../../../modules/application/warehouse/item-stock/condition/condition.service.js";
import { TEST_SUPERADMIN_ID } from "../../../setup.js";
import { cleanupOpnames, createItemOpnameRow } from "../../stock-opname/fixtures.js";
import {
    GFG_SLUG,
    REJECT_ACTOR,
    REJECT_PREFIX,
    balanceQty,
    cleanupRejects,
    documentsOf,
    newRejectFixture,
    postNovemberReject,
    rejectBody,
    reverseBody,
    type RejectFixture,
} from "./condition.fixture.js";

// Service tests of the freeze on the FG reject and its reversal (README BR8, AB5; api.md → S7c2 Changed responses).
// The reject and the reversal change qty, so the item ledger refuses them at a Warehouse with an active opname. A stored
// replay still answers, because the ledger checks the replay first. Each assertion reads the rows back (T07). The document
// number is allocated outside the posting transaction (reject.service.ts, SOP 36), so a refused reject can leave a gap: the
// tests do not assert the sequence.

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
let fixture: RejectFixture;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    await cleanupOpnames(REJECT_PREFIX);
    fixture = await newRejectFixture();
});

afterEach(async () => {
    setSystemTime();
    await cleanupOpnames(REJECT_PREFIX);
});

afterAll(async () => {
    await cleanupOpnames(REJECT_PREFIX);
    await cleanupRejects();
});

const openOpname = (status: "COUNTING" | "COUNTED" | "WAITING_APPROVAL" | "POSTED" | "CANCELLED") =>
    createItemOpnameRow({ warehouseId: fixture.gfgId, pjId: TEST_SUPERADMIN_ID, status });

describe("reject create: freeze (BR8, AB5)", () => {
    test("an ITEM opname in COUNTING, COUNTED, or WAITING_APPROVAL refuses the reject with 409 and writes no document or balance", async () => {
        const opname = await openOpname("COUNTING");

        for (const status of ["COUNTING", "COUNTED", "WAITING_APPROVAL"] as const) {
            await prisma.stockOpname.update({ where: { id: opname.id }, data: { status } });
            await expect(create(rejectBody(fixture), REJECT_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });
        }

        expect(await documentsOf(fixture.fgId)).toHaveLength(0);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(0);
    });

    test("after POSTED or CANCELLED the reject posts again", async () => {
        const opname = await openOpname("COUNTING");
        await expect(create(rejectBody(fixture), REJECT_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });

        await prisma.stockOpname.update({ where: { id: opname.id }, data: { status: "POSTED" } });
        const result = await create(rejectBody(fixture, { qty: 4 }), REJECT_ACTOR);

        expect(result.replayed).toBe(false);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(6);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(4);
    });

    test("a stored replay of the reject still answers under a freeze", async () => {
        const body = rejectBody(fixture, { qty: 4 });
        const first = await create(body, REJECT_ACTOR);
        await openOpname("COUNTING");

        const replay = await create(body, REJECT_ACTOR);

        expect(replay.replayed).toBe(true);
        expect(replay.document.slug).toBe(first.document.slug);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(6);
    });
});

describe("reject reverse: freeze (BR8, AB5)", () => {
    test("an active opname refuses the reversal with 409 and keeps the reject and the balances", async () => {
        const original = await postNovemberReject(fixture, 4);
        const opname = await openOpname("COUNTING");

        for (const status of ["COUNTING", "COUNTED", "WAITING_APPROVAL"] as const) {
            await prisma.stockOpname.update({ where: { id: opname.id }, data: { status } });
            await expect(reverse(original.slug, reverseBody(), REJECT_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });
        }

        expect(await documentsOf(fixture.fgId)).toHaveLength(1);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(6);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(4);
    });

    test("after the opname is CANCELLED the reversal posts", async () => {
        const original = await postNovemberReject(fixture, 4);
        const opname = await openOpname("COUNTING");
        await expect(reverse(original.slug, reverseBody(), REJECT_ACTOR)).rejects.toMatchObject({ code: "STOCK_WAREHOUSE_FROZEN" });

        await prisma.stockOpname.update({ where: { id: opname.id }, data: { status: "CANCELLED" } });
        const result = await reverse(original.slug, reverseBody(), REJECT_ACTOR);

        expect(result.replayed).toBe(false);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(0);
    });

    test("a stored replay of the reversal still answers under a freeze", async () => {
        const original = await postNovemberReject(fixture, 4);
        const body = reverseBody();
        const first = await reverse(original.slug, body, REJECT_ACTOR);
        await openOpname("COUNTING");

        const replay = await reverse(original.slug, body, REJECT_ACTOR);

        expect(replay.replayed).toBe(true);
        expect(replay.document.slug).toBe(first.document.slug);
    });
});
