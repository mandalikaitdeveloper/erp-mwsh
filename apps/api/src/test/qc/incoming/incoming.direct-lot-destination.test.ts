import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Hono } from "hono";
import prisma from "../../../config/prisma.js";
import { AppError } from "../../../lib/errors.js";
import { errorHandler } from "../../../middleware/error.handler.js";
import { directTargets } from "../../../modules/application/qc/internal/direct-stock.shared.js";
import { seedOrderedPo } from "../../purchase/receipt/receipt.fixtures.js";
import { seedOldRowIncoming } from "../qc-old-row.fixture.js";
import { cleanupQcIncoming } from "./incoming.fixture.js";

// BE-B-01 (E04): a DIRECT lot without a destination is a broken row. It must answer the generic 500 of errorHandler,
// with no internal text in the response. The internal text stays in the server log only.
// S4-2b T11: `directTargets` serves old rows only (the RM key); an item row posts at Q through `postItemQcEntries` (BR14). The
// case keeps its assertion on an old-row incoming item (`qc-old-row.fixture.ts`, BR3) until T20 removes the old-row branch.

beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

const seedDirectScenario = async () => {
    const po = await seedOrderedPo({ version: 1, ordered_quantities: [10] });
    return { incoming: { slug: (await seedOldRowIncoming(po)).incoming_slug } };
};

// An old-row incoming item always carries its RM (N4); a null here fails the test at the seed.
const oldRowRmId = (rmId: string | null): string => {
    if (rmId === null) throw new Error("Seeded incoming item has no rm_id");
    return rmId;
};

const INTERNAL_TEXT = "Lot belum memiliki gudang tujuan";

describe("BE-B-01: a DIRECT lot without a destination answers a generic 500 (E04)", () => {
    test("BE-B-01: directTargets throws a plain Error, not an AppError, for a lot with no destination", async () => {
        const s = await seedDirectScenario();
        const item = await prisma.qCIncomingItem.findFirstOrThrow({ where: { incoming: { slug: s.incoming.slug } }, select: { id: true, rm_id: true } });

        const error = await directTargets(prisma, [{
            id: crypto.randomUUID(), rm_id: oldRowRmId(item.rm_id), incoming_item_id: item.id, destination_warehouse_id: null,
        }]).catch((caught: unknown) => caught);

        expect(error).toBeInstanceOf(Error);
        expect(error).not.toBeInstanceOf(AppError);
    });

    test("BE-B-01: the route answers 500 INTERNAL_SERVER_ERROR with the generic message and no internal text", async () => {
        const s = await seedDirectScenario();
        const item = await prisma.qCIncomingItem.findFirstOrThrow({ where: { incoming: { slug: s.incoming.slug } }, select: { id: true, rm_id: true } });
        const app = new Hono();
        app.onError(errorHandler);
        app.get("/lot-destination", async () => {
            await directTargets(prisma, [{
                id: crypto.randomUUID(), rm_id: oldRowRmId(item.rm_id), incoming_item_id: item.id, destination_warehouse_id: null,
            }]);
            return new Response("unreachable");
        });

        const response = await app.request("/lot-destination");
        const text = await response.text();

        expect(response.status).toBe(500);
        expect(JSON.parse(text)).toMatchObject({ code: "INTERNAL_SERVER_ERROR", message: "Internal Server Error" });
        expect(text).not.toContain(INTERNAL_TEXT);
    });
});
