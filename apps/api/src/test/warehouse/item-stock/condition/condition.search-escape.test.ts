import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { QueryItemStockConditionSchema } from "@erp/shared/warehouse/item-stock/condition/condition.schema";
import { create, list } from "../../../../modules/application/warehouse/item-stock/condition/condition.service.js";
import { REJECT_ACTOR, cleanupRejects, newRejectFixture, rejectBody, type RejectFixture } from "./condition.fixture.js";

// Search of Riwayat Reject (api.md → Request rules; README A28). The search text goes to Prisma `contains` with
// `mode: insensitive`. The wildcard characters `%` and `_` and the escape character `\` must match only themselves.
// Fixtures use the SKU `irj-fg-a` and document numbers without `%`, `_`, or `\`, so every search below must find none.

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
let fixture: RejectFixture;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    fixture = await newRejectFixture();
    await create(rejectBody(fixture, { qty: 1 }), REJECT_ACTOR);
    await create(rejectBody(fixture, { qty: 2 }), REJECT_ACTOR);
});

afterEach(() => {
    setSystemTime();
});

afterAll(async () => {
    await cleanupRejects();
});

const searchOf = (text: string) => list(QueryItemStockConditionSchema.parse({ search: text }));

describe("Riwayat Reject search: wildcards match only themselves (A28)", () => {
    test("control: the SKU text finds the two documents of the fixture", async () => {
        expect((await searchOf("irj-fg-a")).total).toBe(2);
    });

    test("a lone % finds no document, so it does not match every row", async () => {
        expect((await searchOf("%")).total).toBe(0);
    });

    test("a lone _ finds no document", async () => {
        expect((await searchOf("_")).total).toBe(0);
    });

    test("a lone backslash answers an empty page, not an error", async () => {
        expect((await searchOf("\\")).total).toBe(0);
    });
});
