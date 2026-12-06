import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { post, tokenWith } from "../stock.fixture.js";
import { cleanupRejects, newRejectFixture, rejectBody, type RejectFixture } from "./condition.fixture.js";

// Activity log text of the FG reject create (S26, L139). The SKU and the Warehouse slug are user values from the master data,
// so the log line keeps none of their control characters, as it does for the reason.

const BASE = "/api/app/warehouse/item-stock/fg/condition";
const REJECT = "warehouse:item-stock:fg:reject";
const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
const CONTROL = /[\u0000-\u001f\u007f]/;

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

describe("FG reject create: activity log text (S26, L139)", () => {
    test("a line break in the SKU does not reach the activity log line of the reject", async () => {
        await prisma.item.update({ where: { id: fixture.fgId }, data: { sku: "irj-fg-a\ninjeksi" } });

        const res = await post(BASE, rejectBody(fixture), await tokenWith([REJECT]));
        expect(res.status).toBe(201);

        const row = await prisma.loggingActivity.findFirst({
            where: { description: { startsWith: "Reject FG ", contains: "irj-fg-a" } },
            orderBy: { created_at: "desc" },
            select: { description: true },
        });
        expect(row).not.toBeNull();
        expect(row!.description).toContain("irj-fg-a");
        expect(row!.description).not.toMatch(CONTROL);
    });
});
