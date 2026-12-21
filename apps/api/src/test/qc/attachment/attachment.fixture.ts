import prisma from "../../../config/prisma.js";
import { seedCountedLot, type IssueLot, type SeedLotInput } from "../issue/issue.item.fixture.js";
import { seedAwaitingReceive } from "../incoming/incoming.receive-item.fixture.js";

// T7b: owners for the attachment suites on the item flow. A counted lot (an Incoming that is received, with its lot) comes from the real
// receive and count services (`seedCountedLot`, T7). An arrival that waits for the receive comes from `seedAwaitingReceive` (T6b): it has one
// Surat Jalan file (DELIVERY_NOTE, BR15) and one Packing List file, as the shipment save stores them. Test code only.

/** A received and counted lot of an item Incoming. The default lot is undecided: HOLD = qty. */
export const seedLot = (input: SeedLotInput = {}): Promise<IssueLot> => seedCountedLot({ qty: 10, ...input });

/** An arrival that waits for the receive (AWAITING_RECEIPT), not linked to a shipment, with its Surat Jalan and Packing List files. */
export const seedAwaiting = async () => {
    const flow = await seedAwaitingReceive({ qty: 100, coverage_rule: "COUNT" });
    const files = await prisma.qCAttachment.findMany({ where: { incoming_id: flow.incoming_id }, select: { slug: true, document_type: true } });
    const slugOf = (type: "DELIVERY_NOTE" | "PACKING_LIST") => files.find((file) => file.document_type === type)!.slug;
    return { flow, slug: flow.incoming_slug, version: flow.version, deliveryNote: slugOf("DELIVERY_NOTE"), packingList: slugOf("PACKING_LIST") };
};

export const incomingVersion = async (slug: string): Promise<number> => (await prisma.qCIncoming.findUniqueOrThrow({ where: { slug }, select: { version: true } })).version;
