import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { create } from "../../../../modules/application/warehouse/item-stock/condition/condition.service.js";
import {
    GFG_SLUG,
    OTHER_REJECT_ACTOR,
    REJECT_ACTOR,
    balanceQty,
    cleanupRejects,
    documentsOf,
    movementsOf,
    newRejectFixture,
    rejectBody,
    sequenceNext,
    type RejectFixture,
} from "./condition.fixture.js";

// Replay of the reject create (api.md → Behavior rules, S11; flow.md → Reject and reverse (S7b), reject check 2).
// The key is per actor. A replay answers the first document with `replayed: true`, also after its date left the window
// or its Warehouse went to Trash. Each assertion reads the rows back (T08).

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
let fixture: RejectFixture;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    fixture = await newRejectFixture();
});

afterEach(() => {
    setSystemTime();
});

afterAll(async () => {
    await cleanupRejects();
});

describe("reject create: idempotency (S11, BR9)", () => {
    test("the same key and payload return the first document with replayed true and post nothing new", async () => {
        const body = rejectBody(fixture);
        const first = await create(body, REJECT_ACTOR);
        const numberBefore = await sequenceNext("IRJ", "202612");

        const second = await create(body, REJECT_ACTOR);

        expect(first.replayed).toBe(false);
        expect(second.replayed).toBe(true);
        expect(second.document.slug).toBe(first.document.slug);
        expect(second.document.document_number).toBe(first.document.document_number);
        const documents = await documentsOf(fixture.fgId);
        expect(documents).toHaveLength(1);
        expect(await movementsOf(documents[0]!.id)).toHaveLength(2);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(6);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(4);
        expect(await sequenceNext("IRJ", "202612")).toBe(numberBefore);
    });

    test("a replay after the document date left the window still returns the first document", async () => {
        const body = rejectBody(fixture, { occurred_on: "2026-06-01" });
        const first = await create(body, REJECT_ACTOR);

        // 2027-01-15: the window starts 2026-07-01, so 2026-06-01 is now outside it.
        setSystemTime(new Date("2027-01-15T03:00:00Z"));
        const second = await create(body, REJECT_ACTOR);

        expect(second.replayed).toBe(true);
        expect(second.document.slug).toBe(first.document.slug);
        expect(await documentsOf(fixture.fgId)).toHaveLength(1);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(4);
    });

    test("a replay after the Warehouse went to Trash still returns the first document", async () => {
        const body = rejectBody(fixture);
        const first = await create(body, REJECT_ACTOR);
        await prisma.warehouse.update({ where: { slug: GFG_SLUG }, data: { deleted_at: new Date() } });

        const second = await create(body, REJECT_ACTOR);

        expect(second.replayed).toBe(true);
        expect(second.document.slug).toBe(first.document.slug);
        expect(await documentsOf(fixture.fgId)).toHaveLength(1);
    });

    test("the same key with another payload gives 409 IDEMPOTENCY_CONFLICT and posts nothing", async () => {
        const body = rejectBody(fixture);
        await create(body, REJECT_ACTOR);

        await expect(create({ ...body, qty: 3 }, REJECT_ACTOR)).rejects.toMatchObject({
            statusCode: 409,
            code: "IDEMPOTENCY_CONFLICT",
        });

        expect(await documentsOf(fixture.fgId)).toHaveLength(1);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(6);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(4);
    });

    test("the same key from another actor is a new request with its own document", async () => {
        const body = rejectBody(fixture);
        await create(body, REJECT_ACTOR);

        const other = await create(body, OTHER_REJECT_ACTOR);

        expect(other.replayed).toBe(false);
        const documents = await documentsOf(fixture.fgId);
        expect(documents).toHaveLength(2);
        expect(documents.map((row) => row.idempotency_scope).sort()).toEqual(
            [`ITEM_STOCK_REJECT:${OTHER_REJECT_ACTOR.id}`, `ITEM_STOCK_REJECT:${REJECT_ACTOR.id}`].sort(),
        );
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(2);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(8);
    });
});
