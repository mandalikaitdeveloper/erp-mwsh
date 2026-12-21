import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { itemBalance } from "../../fixtures/transfer.js";
import { postStock } from "../../warehouse/stock/stock.fixture.js";
import prisma from "../../../config/prisma.js";
import { loadLiveStockOfItems } from "../../../modules/application/forecast/internal/forecast.stock.shared.js";
import { fetchItemOpenPoQuantityMap } from "../../../modules/application/forecast/rm/internal/rm-open-po.shared.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { cleanupDirectScenario, seedDirectScenario, receiveRequest } from "../../qc/incoming/incoming.direct.fixture.js";
import { fakeS3Storage, SYSTEM_ACTOR } from "../../qc/incoming/incoming.fixture.js";

// S4-2b T19. README qc arrival-document BR21 (a DIRECT incoming counted as stock of its destination, not Open PO and not
// "Di QC") retired with the part B rule (L234): the item receive posts GOOD at the QC Warehouse Q, never at the destination
// (po-qc-items BR14); GOOD reaches the destination only by `Penyerahan` (BR38). The cases below keep AC38's numbers on the
// item row: RM-1 ordered 100, 60 received. The stock counts at Q (BR37); Open PO is 40, not 40 − 60 (the BR6 guard stays).
// Other GOOD stock of the item (50) sits in a Warehouse that the live read counts too.
const OTHER_STOCK = 50;
const RECEIVED = 60;

fakeS3Storage();
beforeEach(cleanupDirectScenario);
afterEach(cleanupDirectScenario);

/** Receives the 60 of the first item at Q and adds 50 GOOD of the same item at the second RM Warehouse W2. */
const seedReceived = async () => {
    const s = await seedDirectScenario();
    await incomingService.receive(s.incoming.slug, receiveRequest(s, [{ index: 0, qty: RECEIVED }]), SYSTEM_ACTOR);
    const itemId = s.itemIds[0]!;
    await postStock(s.w2.id, [{ itemId, itemType: "RM", delta: OTHER_STOCK }]);
    return { s, itemId };
};

describe("AC38: an item receive counts as stock at Q, not at the destination and not Open PO (BR14, BR37)", () => {
    test("AC38: item with 60 received gives stock +60 at Q, 0 at the destination W1, Open PO 40, total stock 110", async () => {
        const { s, itemId } = await seedReceived();

        const open = await fetchItemOpenPoQuantityMap(prisma, [itemId]);
        const stock = await loadLiveStockOfItems(prisma, [itemId]);

        expect((await itemBalance(itemId, s.qcWarehouse.id, "HOLD")).qty).toBe(RECEIVED);
        expect((await itemBalance(itemId, s.qcWarehouse.id, "GOOD")).qty).toBe(0);
        expect((await itemBalance(itemId, s.w1.id, "GOOD")).qty).toBe(0);
        expect(open.get(itemId)).toBe(40);
        expect(stock.get(itemId)).toBe(RECEIVED + OTHER_STOCK);
    });

    test("AC38 (BR6 guard): the receive is not subtracted twice, so Open PO is 40 and not 40 − 60", async () => {
        const { itemId } = await seedReceived();

        const open = await fetchItemOpenPoQuantityMap(prisma, [itemId]);

        expect(open.get(itemId)).toBe(40);
        expect(open.get(itemId)).not.toBe(40 - RECEIVED);
    });
});
