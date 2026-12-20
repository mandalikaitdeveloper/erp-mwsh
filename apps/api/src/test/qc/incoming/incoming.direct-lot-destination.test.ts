import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Hono } from "hono";
import prisma from "../../../config/prisma.js";
import { AppError } from "../../../lib/errors.js";
import { errorHandler } from "../../../middleware/error.handler.js";
import { directTargets } from "../../../modules/application/qc/internal/direct-stock.shared.js";
import { cleanupQcIncoming } from "./incoming.fixture.js";
import { seedDirectScenario } from "./incoming.direct.fixture.js";

// BE-B-01 (E04): a DIRECT lot without a destination is a broken row. It must answer the generic 500 of errorHandler,
// with no internal text in the response. The internal text stays in the server log only.

beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

const INTERNAL_TEXT = "Lot belum memiliki gudang tujuan";

describe("BE-B-01: a DIRECT lot without a destination answers a generic 500 (E04)", () => {
    test("BE-B-01: directTargets throws a plain Error, not an AppError, for a lot with no destination", async () => {
        const s = await seedDirectScenario();
        const item = await prisma.qCIncomingItem.findFirstOrThrow({ where: { incoming: { slug: s.incoming.slug }, rm_id: s.po.rm_ids[0]! }, select: { id: true, rm_id: true } });

        const error = await directTargets(prisma, [{
            id: crypto.randomUUID(), rm_id: item.rm_id, incoming_item_id: item.id, receipt_item_id: crypto.randomUUID(), destination_warehouse_id: null,
        }]).catch((caught: unknown) => caught);

        expect(error).toBeInstanceOf(Error);
        expect(error).not.toBeInstanceOf(AppError);
    });

    test("BE-B-01: the route answers 500 INTERNAL_SERVER_ERROR with the generic message and no internal text", async () => {
        const s = await seedDirectScenario();
        const item = await prisma.qCIncomingItem.findFirstOrThrow({ where: { incoming: { slug: s.incoming.slug }, rm_id: s.po.rm_ids[0]! }, select: { id: true, rm_id: true } });
        const app = new Hono();
        app.onError(errorHandler);
        app.get("/lot-destination", async () => {
            await directTargets(prisma, [{
                id: crypto.randomUUID(), rm_id: item.rm_id, incoming_item_id: item.id, receipt_item_id: crypto.randomUUID(), destination_warehouse_id: null,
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
