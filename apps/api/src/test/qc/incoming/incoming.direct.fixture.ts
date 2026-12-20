import prisma from "../../../config/prisma.js";
import { loadSupplierCoverage } from "../../../modules/application/purchase/internal/purchase.coverage.shared.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { givePairUnit } from "../../fixtures/pair-unit.js";
import { day, seedShipment, seedTrackingPo, type TrackingPoFixture } from "../../purchase/tracking/tracking.fixture.js";
import { jakartaDate, jakartaPeriod, KT_FG_PREFIX, QC_WAREHOUSE_PREFIX, saveShipmentDocuments, seedQcWarehouse, SYSTEM_ACTOR } from "./incoming.fixture.js";

// Part B fixtures (BR14–BR20): PO-B has RM-1 (ordered 100 kg) and KT-1 (ordered 50 pcs, a Kertas Tester with the FG pair FG-1).
// The shipment save sends RM-1 to Gudang RM A and KT-1 to Gudang FG A. Shared by the DIRECT receive and QC suites.

export const DIRECT_WRITER = "direct-receive@test.local";
export const tag = () => crypto.randomUUID().slice(0, 8);

export const seedWarehouse = (name: string, type: Array<"RAW_MATERIAL" | "FINISH_GOODS">) =>
    prisma.warehouse.create({
        data: { slug: `${QC_WAREHOUSE_PREFIX}${tag()}`, name: `${name} ${tag()}`, type, stock_role: "STANDARD", updated_by: DIRECT_WRITER },
        select: { id: true, slug: true, name: true },
    });

// A Kertas Tester: the RM gets an active FG pair (handover-to-fg BR2, 1:1). The code keeps the prefix the fixture cleanup removes.
export const seedKertasTester = async (rmId: string): Promise<string> => {
    const t = tag();
    const fg = await prisma.finishGood.create({
        data: { code: `${KT_FG_PREFIX}${t}`, slug: `${KT_FG_PREFIX}${t}`.toLowerCase(), name: `FG Kertas Tester ${t}`, status: "ACTIVE", updated_by: DIRECT_WRITER },
        select: { id: true },
    });
    await prisma.rawMaterial.update({ where: { id: rmId }, data: { unit_id: await givePairUnit(fg.id), paired_fg_id: fg.id } });
    return fg.id;
};

export const fgBalance = async (fgId: string, locationId: string, condition: "GOOD" | "REJECT" = "GOOD"): Promise<number> => {
    const row = await prisma.fGStock.findUnique({
        where: { fg_stock_period_unique: { fg_id: fgId, location_id: locationId, stock_condition: condition, period_month: jakartaPeriod() } },
        select: { qty: true },
    });
    return row?.qty ?? 0;
};

export const seedDirectScenario = async () => {
    const po: TrackingPoFixture = await seedTrackingPo({ quantities: [100, 50] });
    const ktFgId = await seedKertasTester(po.rm_ids[1]!);
    const gudangRmA = await seedWarehouse("Gudang RM A", ["RAW_MATERIAL"]);
    const gudangRmB = await seedWarehouse("Gudang RM B", ["RAW_MATERIAL"]);
    const gudangFgA = await seedWarehouse("Gudang FG A", ["FINISH_GOODS"]);
    const qcWarehouse = await seedQcWarehouse();
    const shipment = await seedShipment(po, {
        reference: `SJ-SUP-${tag()}`,
        shipped_on: day("2026-11-10"),
        items: [{ index: 0, qty: 60 }, { index: 1, qty: 50 }],
    });
    const { arrival } = await saveShipmentDocuments(po.po_slug, shipment.slug, {
        destination_warehouse_slug: gudangRmA.slug,
        sj_number: `SJ-${tag()}`,
        sj_date: jakartaDate(),
        destinations: [{ po_item_slug: po.po_item_slugs[1]!, destination_warehouse_slug: gudangFgA.slug }],
    });
    const incoming = await incomingService.detail(arrival.qc_incoming.slug, SYSTEM_ACTOR);
    return { po, ktFgId, gudangRmA, gudangRmB, gudangFgA, qcWarehouse, incoming };
};
export type Scenario = Awaited<ReturnType<typeof seedDirectScenario>>;

/** Receive rows by PO item index; `destination` is the QC change of BR14 (a warehouse slug). */
export const receiveRequest = (s: Scenario, rows: Array<{ index: number; qty: number; destination?: string }>, key = crypto.randomUUID()) => ({
    expected_version: s.incoming.version,
    expected_po_version: s.incoming.po.version,
    idempotency_key: key,
    received_on: jakartaDate(),
    items: rows.map((row) => ({
        po_item_slug: s.po.po_item_slugs[row.index]!,
        received_qty: row.qty,
        ...(row.destination !== undefined && { destination_warehouse_slug: row.destination }),
    })),
});

export const movementsOf = (entityId: string, locationId: string) =>
    prisma.stockMovement.count({ where: { entity_type: { in: ["RM", "FG"] }, entity_id: entityId, location_id: locationId, stock_condition: "GOOD" } });

export const openQtyOf = async (s: Scenario, index: number): Promise<number> => {
    const rows = await loadSupplierCoverage(prisma, [s.po.po_id]);
    const row = rows.find((line) => line.po_item_id === s.po.po_item_ids[index]);
    return Number(row?.open_qty ?? -1);
};

/**
 * One shipment of 60 kg linked to an AWAITING_RECEIPT incoming (shipment-arrival BR8, BR10, BR20). It is made through the
 * shipment save with a document (BR2). `arrived_on` stays empty until Terima Fisik (BR16), as for a shipment that the
 * migration cleared.
 */
export const seedLinkedIncoming = async (over: { shipped_on?: Date | null; eta_date?: Date | null; sj_date?: string } = {}) => {
    const po: TrackingPoFixture = await seedTrackingPo({ quantities: [100] });
    const destination = await seedWarehouse("Gudang RM", ["RAW_MATERIAL"]);
    await seedQcWarehouse();
    const shipment = await seedShipment(po, {
        reference: `SJ-SUP-${tag()}`,
        shipped_on: over.shipped_on === undefined ? day("2026-11-10") : over.shipped_on,
        ...(over.eta_date !== undefined && { eta_date: over.eta_date }),
        items: [{ index: 0, qty: 60 }],
    });
    const { arrival } = await saveShipmentDocuments(po.po_slug, shipment.slug, {
        destination_warehouse_slug: destination.slug,
        sj_number: `SJ-${tag()}`,
        sj_date: over.sj_date ?? jakartaDate(),
    });
    const incoming = await incomingService.detail(arrival.qc_incoming.slug, SYSTEM_ACTOR);
    return { po, shipment, destination, incoming };
};

export const receiveLinked = (linked: Awaited<ReturnType<typeof seedLinkedIncoming>>, receivedOn: string, key = crypto.randomUUID()) => ({
    expected_version: linked.incoming.version,
    expected_po_version: linked.incoming.po.version,
    idempotency_key: key,
    received_on: receivedOn,
    items: [{ po_item_slug: linked.po.po_item_slugs[0]!, received_qty: 60 }],
});

/**
 * Turns the uncounted lots of an Incoming into lots of the direct flow, as a receive before lot-release left them (BR5): the
 * receipt posted GOOD at the destination, for an FG warehouse on the paired FG, and Gudang QC got nothing.
 */
export const placeAtDestination = async (incomingSlug: string): Promise<void> => {
    const lots = await prisma.qCLot.findMany({
        where: { incoming: { slug: incomingSlug } },
        select: {
            id: true, rm_id: true, qc_warehouse_id: true, destination_warehouse_id: true, received_qty: true,
            incoming_item: { select: { destination_kind: true, po_item: { select: { rm: { select: { paired_fg_id: true } } } } } }, receipt_item: { select: { stock_movement: { select: { id: true, period_month: true } } } },
        },
    });
    for (const lot of lots) {
        const { id: movementId, period_month } = lot.receipt_item.stock_movement!;
        const place = { location_id: lot.destination_warehouse_id!, stock_condition: "GOOD" as const, period_month };
        const fgId = lot.incoming_item.destination_kind === "FG" ? lot.incoming_item.po_item.rm!.paired_fg_id! : null;
        await prisma.rMStock.deleteMany({ where: { rm_id: lot.rm_id, location_id: lot.qc_warehouse_id, stock_condition: "HOLD", period_month } });
        if (fgId) {
            const qty = lot.received_qty.toNumber();
            await prisma.fGStock.upsert({ where: { fg_stock_period_unique: { fg_id: fgId, ...place } }, create: { fg_id: fgId, ...place, qty }, update: { qty: { increment: qty } } });
        } else {
            await prisma.rMStock.upsert({
                where: { rm_stock_period_unique: { rm_id: lot.rm_id, ...place } }, create: { rm_id: lot.rm_id, ...place, qty: lot.received_qty }, update: { qty: { increment: lot.received_qty } },
            });
        }
        await prisma.stockMovement.update({
            where: { id: movementId }, data: { entity_type: fgId ? "FG" : "RM", entity_id: fgId ?? lot.rm_id, location_id: place.location_id, stock_condition: "GOOD" },
        });
        await prisma.qCLot.update({ where: { id: lot.id }, data: { stock_place: "DESTINATION" } });
    }
};

/** A receive in the direct flow. `placeAtDestination` deletes the HOLD row of the RM, so use one lot per RM and Gudang QC. */
export const receiveInDirectFlow = async (s: Scenario, rows: Parameters<typeof receiveRequest>[1]): Promise<void> => {
    await incomingService.receive(s.incoming.slug, receiveRequest(s, rows), SYSTEM_ACTOR);
    await placeAtDestination(s.incoming.slug);
};
