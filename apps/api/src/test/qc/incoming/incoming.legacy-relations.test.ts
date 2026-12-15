import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { QueryQCIncomingSchema } from "../../../modules/application/qc/incoming/incoming.schema.js";
import { seedCountedLot } from "../qc-flow.fixture.js";
import { cleanupQcIncoming, SYSTEM_ACTOR } from "./incoming.fixture.js";

// bun test --serial src/test/qc/incoming/incoming.legacy-relations.test.ts
// N3 and N13 of plan S4-2b (T41): an old row (RM key) is read through `po_item_rm` and `lots_rm`. The item-key
// relations `po_item` and `lots` read null and empty for it, so the detail would throw and the list would show no lots.
beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

describe("an old-row Incoming reads through the RM relations (N3)", () => {
    test("the detail shows the RM, the PO item slug, and the counted lot of the item", async () => {
        const lot = await seedCountedLot({ qty: 40 });

        const detail = await incomingService.detail(lot.incoming.slug, SYSTEM_ACTOR);

        const item = detail.items![0]!;
        expect(item.po_item_slug).toBe(lot.ctx.po.po_item_slugs[0]!);
        expect(item.rm?.slug).toBeString();
        expect(item.lots.map((row) => row.slug)).toEqual([lot.lotSlug]);
    });

    test("the list summary counts the lot of an old row", async () => {
        const lot = await seedCountedLot({ qty: 40 });

        const page = await incomingService.list(QueryQCIncomingSchema.parse({ po_slug: lot.ctx.po.po_slug }), SYSTEM_ACTOR);

        const row = page.items.find((incoming) => incoming.slug === lot.incoming.slug);
        expect(row?.summary).toMatchObject({ lot_count: 1, counted_lot_count: 1 });
    });
});
