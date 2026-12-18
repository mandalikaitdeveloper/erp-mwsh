import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { transfers } from "../../fixtures/transfer-api.js";
import { resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { actorOf, cleanupTransferFixtures, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";
import { cleanupLegacyTransferCatalog, newLegacyTransfer, seedLegacyCatalog, type LegacyCatalog } from "../../fixtures/legacy-rows.js";

// S12b, Q23: a LEGACY transfer stays readable as history and shows the names of its old FG and RM lines.
const MAKER = actorOf("bbbbbbbb-0000-0000-0000-000000000011", "legacy-history@test.local");

const TAG = "lh1";
let fx: TransferFixture;
let legacy: LegacyCatalog;
const cleanup = async () => { await cleanupLegacyTransferCatalog(); await cleanupTransferFixtures(); await resetTransferPolicy(); };
beforeEach(async () => { await cleanup(); fx = await seedTransferFixture(); legacy = await seedLegacyCatalog(TAG); });
afterEach(cleanup);

describe("a LEGACY transfer is history (S12b, Q23)", () => {
    test("the detail shows the code and the name of the old RM and FG line", async () => {
        // The helper names its rows from the tag, so the expected code and name are literal here.
        const rm = { barcode: `TRFT-LRM-${TAG}`, name: `TRF-T RM lama ${TAG}` };
        const fg = { code: `TRFT-LFG-${TAG}`, name: `TRF-T FG lama ${TAG}` };
        const rmDoc = await newLegacyTransfer({
            entity_type: "RM", source: fx.source, destination: fx.destination, actor: MAKER, lines: [{ item_id: legacy.rm.id, qty: 4 }],
        });
        const fgDoc = await newLegacyTransfer({
            entity_type: "FG", source: fx.fgWarehouses.source, destination: fx.fgWarehouses.destination, actor: MAKER, lines: [{ item_id: legacy.fg.id, qty: 3 }],
        });

        const rmDetail = await transfers.detail(rmDoc.slug, MAKER);
        const fgDetail = await transfers.detail(fgDoc.slug, MAKER);

        expect(rm.name).not.toBe("");
        expect(fg.name).not.toBe("");
        expect(rmDetail.items?.[0]?.item).toMatchObject({ code: rm.barcode, name: rm.name });
        expect(fgDetail.items?.[0]?.item).toMatchObject({ code: fg.code, name: fg.name });
    });
});
