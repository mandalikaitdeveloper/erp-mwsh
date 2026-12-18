import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { transfers } from "../../fixtures/transfer-api.js";
import { resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { actorOf, cleanupTransferFixtures, newLegacyTransfer, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";

// S12b, Q23: a LEGACY transfer stays readable as history and shows the names of its old FG and RM lines.
const MAKER = actorOf("bbbbbbbb-0000-0000-0000-000000000011", "legacy-history@test.local");

let fx: TransferFixture;
beforeEach(async () => { await cleanupTransferFixtures(); await resetTransferPolicy(); fx = await seedTransferFixture(); });
afterEach(async () => { await cleanupTransferFixtures(); await resetTransferPolicy(); });

describe("a LEGACY transfer is history (S12b, Q23)", () => {
    test("the detail shows the code and the name of the old RM and FG line", async () => {
        const rm = await prisma.rawMaterial.findUniqueOrThrow({ where: { id: fx.rm.id } });
        const fg = await prisma.finishGood.findUniqueOrThrow({ where: { id: fx.fg.id } });
        const rmDoc = await newLegacyTransfer({
            entity_type: "RM", source: fx.source, destination: fx.destination, actor: MAKER, lines: [{ item_id: fx.rm.id, qty: 4 }],
        });
        const fgDoc = await newLegacyTransfer({
            entity_type: "FG", source: fx.fgWarehouses.source, destination: fx.fgWarehouses.destination, actor: MAKER, lines: [{ item_id: fx.fg.id, qty: 3 }],
        });

        const rmDetail = await transfers.detail(rmDoc.slug, MAKER);
        const fgDetail = await transfers.detail(fgDoc.slug, MAKER);

        expect(rm.name).not.toBe("");
        expect(fg.name).not.toBe("");
        expect(rmDetail.items?.[0]?.item).toMatchObject({ code: rm.barcode, name: rm.name });
        expect(fgDetail.items?.[0]?.item).toMatchObject({ code: fg.code, name: fg.name });
    });
});
