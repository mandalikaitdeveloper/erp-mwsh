import { Prisma, type QCDestinationKind, type QCIncomingCoverageRule, type QCIncomingStatus } from "@prisma/client";
import { loadPurchaseOrderCoverageStatus } from "../../../../../lib/purchase-coverage/coverage.js";
import {
    assertPurchaseCategory,
    findQcReplay,
    isConcurrentUniqueViolation,
    lockItemLots,
    postingConflict,
    qcNotFound,
    serverBusinessDate,
    staleVersion,
    stateInvalid,
    storeQcResult,
    type LockedItemLot,
    type PurchaseCategoryAction,
    type QCActor,
    type QCClient,
    type QCIdempotency,
    type QCReplay,
} from "../../internal/qc.shared.js";
import { lockPurchaseOrder, type LockedPo } from "./incoming-arrival.shared.js";
import type { KnownActiveStandard } from "./incoming-decision-view.shared.js";
import { loadIncoming } from "./incoming-read.shared.js";
import { parseStoredIncoming } from "./incoming-stored-result.shared.js";
import type { ResponseQCIncomingDTO } from "../incoming.schema.js";

// The row locks, the idempotency replay, and the PO status step that every Incoming write shares. Lock order on every
// path: PO, shipment (when linked), Incoming, lots. Helpers take the client of the caller; only services import config/prisma.

export type IncomingResult = { incoming: ResponseQCIncomingDTO; replayed: boolean };

export const TX_OPTIONS = { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 30_000 } as const;

export type LockedIncoming = { id: string; incoming_number: string; po_id: string; tracking_shipment_id: string | null; status: QCIncomingStatus; version: number; qc_warehouse_id: string; destination_warehouse_id: string | null; destination_kind: QCDestinationKind | null; coverage_rule: QCIncomingCoverageRule; delivery_note_number: string | null; delivery_note_date: Date | null };

export async function lockIncoming(tx: QCClient, id: string): Promise<LockedIncoming> {
    const [row] = await tx.$queryRaw<LockedIncoming[]>`
        SELECT id, incoming_number, po_id, tracking_shipment_id, status, version, qc_warehouse_id, destination_warehouse_id, destination_kind, coverage_rule, delivery_note_number, delivery_note_date
        FROM qc_incomings WHERE id = ${id}::uuid FOR UPDATE
    `;
    if (!row) throw qcNotFound("Incoming QC tidak ditemukan");
    return row;
}

export async function findIncomingIdentity(client: QCClient, slug: string): Promise<{ id: string; po_id: string; tracking_shipment_id: string | null }> {
    const identity = await client.qCIncoming.findUnique({ where: { slug }, select: { id: true, po_id: true, tracking_shipment_id: true } });
    if (!identity) throw qcNotFound("Incoming QC tidak ditemukan");
    return identity;
}

/** Locks the requested lots of one Incoming and checks their expected versions. */
export async function lockIncomingLots(tx: QCClient, incomingId: string, requested: ReadonlyArray<{ lot_slug: string; expected_lot_version: number }>): Promise<Map<string, LockedItemLot>> {
    const identities = await tx.qCLot.findMany({ where: { incoming_id: incomingId, slug: { in: requested.map((row) => row.lot_slug) } }, select: { id: true } });
    if (identities.length !== new Set(requested.map((row) => row.lot_slug)).size) throw qcNotFound("Lot tidak ditemukan pada Incoming ini");
    const lots = await lockItemLots(tx, identities.map((lot) => lot.id));
    const bySlug = new Map(lots.map((lot) => [lot.slug, lot]));
    for (const row of requested) {
        const lot = bySlug.get(row.lot_slug)!;
        if (lot.receive_corrections.length > 0) throw stateInvalid(`Lot ${lot.lot_code} sudah dikoreksi penerimaannya`);
        if (lot.version !== row.expected_lot_version) throw staleVersion();
    }
    return bySlug;
}

/**
 * The locked rows of a quality check or a final decision: PO, Incoming, then the lot. The quality check does not wait for the count (final-decision BR28). A REJECT makes a follow-up of the PO, so
 * the PO row lock comes first (plan N2, D14). Null when a concurrent identical request committed first.
 */
export async function lockDecidableLot(
    tx: QCClient,
    { identity, expected_version, item, actor, idempotency }: {
        identity: { id: string; po_id: string }; expected_version: number; item: { lot_slug: string; expected_lot_version: number }; actor: QCActor; idempotency: QCIdempotency;
    },
): Promise<{ po: LockedPo; incoming: LockedIncoming; lot: LockedItemLot } | null> {
    const po = await lockPurchaseOrder(tx, identity.po_id);
    assertPurchaseCategory(actor, po, "read");
    const incoming = await lockIncoming(tx, identity.id);
    const concurrent = await findQcReplay(tx, idempotency);
    if (concurrent?.incoming_id) return null;
    if (incoming.status === "AWAITING_RECEIPT" || incoming.status === "CANCELLED") throw stateInvalid("Incoming belum diterima atau sudah dibatalkan");
    if (incoming.version !== expected_version) throw staleVersion();
    const lot = (await lockIncomingLots(tx, incoming.id, [item])).get(item.lot_slug)!;
    return { po, incoming, lot };
}

/** Recomputes the PO status after a coverage change and increments the PO version under the PO lock. */
export async function updatePurchaseOrderCoverage(tx: QCClient, poId: string, expectedVersion: number, actorEmail: string): Promise<void> {
    const status = await loadPurchaseOrderCoverageStatus(tx, poId);
    const updated = await tx.purchaseOrder.updateMany({
        where: { id: poId, version: expectedVersion },
        data: { status, version: { increment: 1 }, updated_by: actorEmail },
    });
    if (updated.count !== 1) throw staleVersion();
}

/** The first result of the mutation, or null when a concurrent identical request committed first. */
export type Outcome = ResponseQCIncomingDTO | null;

/**
 * Loads the result in the mutation transaction and stores it with the idempotency key (contract §4). `known` passes the
 * active version that the mutation read, so the answer shows the plans of that read.
 */
export async function storeResult(tx: QCClient, idempotency: QCIdempotency, id: string, known?: KnownActiveStandard): Promise<Outcome> {
    const result = await loadIncoming(tx, id, known);
    await storeQcResult(tx, idempotency, result);
    return result;
}

/** The actor and the Purchase category action that the operation needs; a replay checks them again. */
export type ReplayAccess = { actor: QCActor; action: PurchaseCategoryAction };

/** The stored first result returns only while the actor still holds the category key of the operation. */
async function loadReplay(client: QCClient, replay: QCReplay & { incoming_id: string }, access: ReplayAccess): Promise<IncomingResult> {
    const row = await client.qCIncoming.findUnique({
        where: { id: replay.incoming_id },
        select: { po: { select: { supplier: { select: { is_fragrance: true, source: true } } } } },
    });
    if (!row) throw qcNotFound("Incoming QC tidak ditemukan");
    assertPurchaseCategory(access.actor, row.po.supplier, access.action);
    return { incoming: parseStoredIncoming(replay.result), replayed: true };
}

/**
 * Settles one mutation; a concurrent identical request that committed first becomes a replay of its stored result.
 * `isReplayRace` names the errors that mean such a request; by default every unique violation that is not an application error.
 * It is a defaulted fifth argument, not an options object (G11 exception), so every caller before the supplier batch command
 * stays unchanged (plan N6); only that command passes one, for its audit key.
 */
export async function settleMutation(
    client: QCClient, idempotency: QCIdempotency, access: ReplayAccess, run: () => Promise<Outcome>,
    isReplayRace: (err: unknown) => boolean = isConcurrentUniqueViolation,
): Promise<IncomingResult> {
    let incoming: Outcome;
    try {
        incoming = await run();
    } catch (err) {
        if (!isReplayRace(err)) throw err;
        incoming = null;
    }
    if (incoming) return { incoming, replayed: false };
    const replay = await storedReplay(client, idempotency, access);
    if (!replay) throw postingConflict();
    return replay;
}

export async function storedReplay(client: QCClient, idempotency: QCIdempotency, access: ReplayAccess): Promise<IncomingResult | null> {
    const replay = await findQcReplay(client, idempotency);
    return replay?.incoming_id ? loadReplay(client, { ...replay, incoming_id: replay.incoming_id }, access) : null;
}

/** What a correction of every kind reads from its request. */
export type CorrectionInput = {
    expected_version: number;
    expected_po_version?: number | undefined;
    idempotency_key: string;
    source_event_slug: string;
    reason: string;
};

/** The locked rows and the request of one correction. The caller holds the PO lock and the Incoming lock. */
export type CorrectionContext<Input extends CorrectionInput = CorrectionInput> = {
    tx: QCClient;
    incoming: LockedIncoming;
    po: LockedPo;
    data: Input;
    actor: QCActor;
    occurredOn: ReturnType<typeof serverBusinessDate>;
    idempotency: QCIdempotency;
};
