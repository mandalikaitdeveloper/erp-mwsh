import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { postQcLotStock } from "../../../modules/application/qc/internal/qc-item-stock.shared.js";
import { SYSTEM_ACTOR } from "./incoming.fixture.js";
import { receiveRequest, type Scenario } from "./incoming.direct.fixture.js";

// T6e: lots of the DIRECT place (`stock_place` DESTINATION) on ITEM rows, as a receive before lot-release left them (BR5): the goods are
// GOOD at the destination Warehouse and Gudang QC holds nothing. A new receive always posts HOLD at Gudang QC (back-merge BR5, AC6), so this
// fixture moves the received HOLD of each lot to the destination through the item ledger adapter, in the line unit of the lot.
// It replaces `placeAtDestination` of main, which edited the RM and FG stock tables and paired the FG of a Kertas Tester (BR13: no pair).
const TX = { maxWait: 20_000, timeout: 30_000 };
const SETUP = { actor: "direct-destination-fixture@test.local", reason: "DIRECT lot fixture" };

/** Moves the received quantity of every lot of the Incoming from HOLD at its Gudang QC to GOOD at its destination, and marks it DESTINATION. */
export const placeAtDestination = async (incomingSlug: string): Promise<void> => {
    const lots = await prisma.qCLot.findMany({
        where: { incoming: { slug: incomingSlug }, stock_place: "QC_WAREHOUSE" },
        orderBy: { id: "asc" },
        select: { id: true, qc_warehouse_id: true, destination_warehouse_id: true, received_qty: true },
    });
    for (const lot of lots) {
        // The receive sets the destination of every row (BR14); a missing value is a broken fixture.
        if (!lot.destination_warehouse_id) throw new Error(`lot ${lot.id} has no destination warehouse`);
        await prisma.$transaction((tx) => postQcLotStock(tx, [
            { lot_id: lot.id, warehouse_id: lot.qc_warehouse_id, stock_condition: "HOLD", delta: lot.received_qty.negated() },
            { lot_id: lot.id, warehouse_id: lot.destination_warehouse_id!, stock_condition: "GOOD", delta: lot.received_qty },
        ], SETUP), TX);
        await prisma.qCLot.update({ where: { id: lot.id }, data: { stock_place: "DESTINATION" } });
    }
};

/** A receive in the direct flow: Terima Fisik through the service, then the lots move to their destination (index 0 the RM item, 1 the FG item). */
export const receiveInDirectFlow = async (s: Scenario, rows: Parameters<typeof receiveRequest>[1]): Promise<void> => {
    await incomingService.receive(s.incoming.slug, receiveRequest(s, rows), SYSTEM_ACTOR);
    await placeAtDestination(s.incoming.slug);
};
