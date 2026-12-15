import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import { cleanupQcIncoming, jakartaDate, SYSTEM_ACTOR } from "../incoming/incoming.fixture.js";
import { seedCountedLot } from "../qc-flow.fixture.js";

// bun test --serial src/test/qc/issue/issue.legacy-relations.test.ts
// N3 and N13 of plan S4-2b (T41): the lot reference of an issue reads an old lot through `incoming_item_rm` and
// `po_item_rm`. The item-key relations `incoming_item` and `po_item` read null for an old row, so the read would throw.
beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

describe("an old-row lot reference reads through the RM relations (N3)", () => {
    test("a posted issue shows the RM of its old lot", async () => {
        const lot = await seedCountedLot({ qty: 20 });

        const { issue } = await issueService.create({
            type: "CONSUMPTION", purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC", reason: "Sampel uji",
            idempotency_key: crypto.randomUUID(),
            items: [{ lot_slug: lot.lotSlug, expected_lot_version: 2, source_condition: "HOLD", qty: 2 }],
        }, SYSTEM_ACTOR);

        expect(issue.items?.[0]?.lot).toMatchObject({ slug: lot.lotSlug, rm: { code: expect.any(String) } });
    });
});
