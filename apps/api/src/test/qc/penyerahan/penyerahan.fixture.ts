import type { ResponseQCPenyerahanDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import * as penyerahanService from "../../../modules/application/qc/penyerahan/penyerahan.service.js";
import { cleanupIssueLots, issueInput, ledgerOf, lotVersion, seedCountedLot, staffActor, SYSTEM_ACTOR, type IssueLot } from "../issue/issue.item.fixture.js";

// T7b: lots of the item flow in Gudang QC, and Penyerahan documents, for the suites of lot-release. A lot comes from the real receive
// service and the real count service (`seedCountedLot`, T7), with the decision written at lot and ledger level. The stock is on the item
// ledger (BR2): the lot and its destination show the same item, and there is no FG pair (BR13). The incoming service, the routes, and PO
// Tracking are not imported here. Test code only. Clean up with `cleanupPenyerahan`.

export { staffActor, SYSTEM_ACTOR };

const ACTOR = { created_by: "penyerahan-fixture@test.local", created_by_id: "penyerahan-fixture" };
const tag = (): string => crypto.randomUUID().slice(0, 8);

export type WaitingLot = IssueLot & { code: string; destination: { id: string; slug: string; name: string } };
type LotInput = { qty?: number; good?: number; reject?: number; category?: "LOCAL" | "IMPORT" | "FRAGRANCE"; beside?: WaitingLot; ratio?: number };

/**
 * A counted lot of a new PO whose stock is in Gudang QC, with GOOD and REJECT of one decision (line unit = item unit, factor 1).
 * `beside` gives it both warehouses of another lot, so one document can hold the two.
 */
export const seedWaitingLot = async (input: LotInput = {}): Promise<WaitingLot> => {
    const lot = await seedCountedLot({
        qty: input.qty ?? 100, good: input.good ?? 0, reject: input.reject ?? 0, ...(input.category && { category: input.category }),
        ...(input.ratio !== undefined && { ratio: input.ratio }),
    });
    const destinationId = input.beside?.destination.id ?? lot.destination_warehouse_id;
    const destination = await prisma.warehouse.findUniqueOrThrow({ where: { id: destinationId }, select: { id: true, slug: true, name: true } });
    if (input.beside) {
        await prisma.qCIncoming.update({ where: { id: lot.incoming_id }, data: { destination_warehouse_id: destination.id, destination_kind: "RM" } });
        await prisma.qCIncomingItem.updateMany({ where: { incoming_id: lot.incoming_id }, data: { destination_warehouse_id: destination.id, destination_kind: "RM" } });
    }
    const { lot_code: code } = await prisma.qCLot.update({
        where: { id: lot.lot_id }, data: { stock_place: "QC_WAREHOUSE", destination_warehouse_id: destination.id },
    });
    return { ...lot, destination_warehouse_id: destination.id, code, destination };
};

/** A lot that waits for its final decision: the quality check is on HOLD. */
export const seedHeldLot = async (input: Pick<LotInput, "qty" | "category" | "beside"> = {}) => {
    const lot = await seedWaitingLot(input);
    await prisma.qCLot.update({ where: { id: lot.lot_id }, data: { quality_status: "HOLD" } });
    return lot;
};

type DocumentInput = { qty?: number; status?: "SENT" | "RECEIVED" | "REVERSED" | "DRAFT"; created_at?: Date };
/** One document with one line per lot; seed the second lot `beside` the first. It moves no stock. */
export const seedDocument = async (lots: readonly WaitingLot[], input: DocumentInput = {}): Promise<{ id: string; slug: string; number: string }> => {
    const [first] = lots;
    const status = input.status ?? "RECEIVED";
    const now = input.created_at ?? new Date();
    const number = `QCH-FIX-${tag().toUpperCase()}`;
    const source = first!.qc_warehouse_id;
    const document = await prisma.qCHandover.create({
        data: {
            slug: `qch-${crypto.randomUUID()}`, handover_number: number, status, source_warehouse_id: source, destination_warehouse_id: first!.destination.id,
            destination_kind: "RM", occurred_on: new Date(now.toISOString().slice(0, 10)), created_at: now, ...ACTOR,
            ...(status !== "DRAFT" && { surrendered_by_id: ACTOR.created_by_id, surrendered_by_name: "Sari QC" }),
            ...((status === "RECEIVED" || status === "REVERSED") && { received_at: now, receive_posting_group_id: crypto.randomUUID() }),
            ...(status === "REVERSED" && {
                reversed_by: "kepala-qc@test.local", reversed_by_id: "kepala-qc", reversed_at: now, reverse_reason: "Salah lot", reverse_posting_group_id: crypto.randomUUID(),
            }),
        },
        select: { id: true, slug: true },
    });
    await prisma.qCHandoverItem.createMany({
        data: lots.map((lot, index) => ({
            slug: `qchi-${crypto.randomUUID()}`, handover_id: document.id, lot_id: lot.lot_id, source_warehouse_id: source, destination_warehouse_id: first!.destination.id,
            qty: input.qty ?? 10, created_at: new Date(now.getTime() + index),
        })),
    });
    return { ...document, number };
};

/** The request of lines on the present version of each lot. */
export const handOverBody = async (lines: ReadonlyArray<{ lot: WaitingLot; qty: number }>) => ({
    idempotency_key: crypto.randomUUID(),
    items: await Promise.all(lines.map(async ({ lot, qty }) => ({ lot_slug: lot.lot_slug, expected_lot_version: await lotVersion(lot), qty }))),
});
/** Sends the lines. The document waits for its warehouse. */
export const sendOver = async (lines: ReadonlyArray<{ lot: WaitingLot; qty: number }>) =>
    (await penyerahanService.create(await handOverBody(lines), SYSTEM_ACTOR)).penyerahan;

/** A warehouse person who sent and released nothing. */
export const RECEIVER = staffActor([PERMISSIONS.qc.penyerahanRead, PERMISSIONS.qc.penyerahanReceive, PERMISSIONS.warehouse.read], "qc-receiver", "gudang@test.local");
/** The request of a receipt. Each line arrives in full, or with the quantity of `received` at its place. */
export const receiveBody = (document: ResponseQCPenyerahanDTO, received: readonly number[] = [], reason?: string) => ({
    expected_version: document.version, idempotency_key: crypto.randomUUID(), ...(reason !== undefined && { reason }),
    items: document.items!.map((item, index) => ({ item_slug: item.slug, received_qty: received[index] ?? item.qty })),
});
/** Receives the whole document as the warehouse. */
export const receiveAll = async (slug: string) =>
    (await penyerahanService.receive(slug, receiveBody(await penyerahanService.detail(slug, SYSTEM_ACTOR)), RECEIVER)).penyerahan;
/** A document that its warehouse received in full. */
export const handOver = async (lines: ReadonlyArray<{ lot: WaitingLot; qty: number }>) => receiveAll((await sendOver(lines)).slug);

/** GOOD of the item of the lot in Gudang QC and at its destination, in the item unit on the item ledger. No balance row counts as 0. */
export const stockOf = async (lot: WaitingLot) => ({
    qc: await ledgerOf(lot, lot.qc_warehouse_id, "GOOD"),
    destination: await ledgerOf(lot, lot.destination.id, "GOOD"),
});

/** The movements of the item ledger that carry a posting group. */
export const movementsOf = (postingGroupId: string) => prisma.itemStockMovement.findMany({ where: { posting_group_id: postingGroupId }, orderBy: { id: "asc" } });

type SampleInput = { loan?: boolean };
/** A Goods Issue of GOOD from the lot. */
export const issueFrom = async (lot: WaitingLot, qty: number, input: SampleInput = {}) =>
    (await issueService.create(await issueInput(lot, { type: input.loan ? "LOAN" : "CONSUMPTION", qty, condition: "GOOD" }), SYSTEM_ACTOR)).issue;

/** Removes the Penyerahan rows of this fixture, then its lots, incomings, and item stock. */
export const cleanupPenyerahan = async (): Promise<void> => {
    const incoming = { po: { supplier: { code: { startsWith: "PIQC-S-" } } } };
    await prisma.$transaction(async (tx) => {
        const ids = (await tx.qCHandover.findMany({ where: { items: { some: { lot: { incoming } } } }, select: { id: true } })).map(({ id }) => id);
        // The events first: they point at the corrections and the handovers. Then the files and corrections of the decisions.
        await tx.qCAuditEvent.deleteMany({ where: { OR: [{ handover_id: { in: ids } }, { incoming }] } });
        await tx.qCApproval.deleteMany({ where: { handover_id: { in: ids } } });
        await tx.qCHandoverItem.deleteMany({ where: { handover_id: { in: ids } } });
        await tx.qCHandover.deleteMany({ where: { id: { in: ids } } });
        await tx.qCAttachment.deleteMany({ where: { OR: [{ decision: { lot: { incoming } } }, { count: { lot: { incoming } } }] } });
        await tx.qCIncomingCorrection.deleteMany({ where: { incoming } });
    });
    await cleanupIssueLots();
};
