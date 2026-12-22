import { Prisma, type StockCondition } from "@prisma/client";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import type { RequestUser } from "../../../types/index.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { recordCounts } from "../../../modules/application/qc/incoming/incoming.count.service.js";
import { receive } from "../../../modules/application/qc/incoming/incoming.receive.service.js";
import type { CreateIssueInput } from "../../../modules/application/qc/issue/issue.service.js";
import { postQcLotStock } from "../../../modules/application/qc/internal/qc-item-stock.shared.js";
import { refreshIncomingStatuses } from "../../../modules/application/qc/internal/qc.shared.js";
import { itemBalance } from "../../fixtures/transfer.js";
import { countBody, countItem, MATCHES_SJ, NO_WEIGHT } from "../incoming/incoming.count-body.fixture.js";
import { cleanupAwaitingReceives, today as todayIso, receiveBody, RECEIVE_ACTOR, seedAwaitingReceive, type AwaitingReceive } from "../incoming/incoming.receive-item.fixture.js";
import { poItemFixture } from "../../purchase/po/po-item.fixture.js";
import { currentTestPeriod } from "../../purchase/receipt/receipt.fixtures.js";

// T7: a counted lot of an ITEM Incoming for the Goods Issue suites, on the item ledger (BR2). The lot comes from the real receive
// service (T6b: HOLD at Gudang QC in the item unit) and the real count service (T6c). The incoming service, the routes, and PO Tracking
// do not load until T7b to T8b (plan N1), so this fixture imports none of them. A decision is written at lot and ledger level with the
// adapter (the decision service is T6c; its own tests prove it): `decideLot` moves HOLD to GOOD or REJECT in the line unit, as the
// decision does. Test code only. Clean up with `cleanupIssueLots`.

// The actors are local: `incoming.fixture.ts` imports the incoming service, which loads only after T7b.
export const SYSTEM_ACTOR: RequestUser = { id: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], email: "qc-system@test.local", is_system: true };
/** Non-system staff with the given permission keys (403 fixtures must never be is_system). */
export const staffActor = (perms: string[], id = TEST_STAFF_ID, email = "qc-staff@test.local"): RequestUser => ({ id, role: "staff", perms, email, is_system: false });
export const LOCAL_PURCHASE_KEYS = [PERMISSIONS.qc.categoryLocalRead, PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localReceive, PERMISSIONS.purchase.localReverse];
export const jakartaToday = todayIso;

export type IssueLot = {
    flow: AwaitingReceive;
    incoming_slug: string;
    incoming_id: string;
    lot_slug: string;
    lot_id: string;
    item_id: string;
    qc_warehouse_id: string;
    destination_warehouse_id: string;
    qty: number;
};

export type SeedLotInput = {
    qty?: number;
    /** GOOD and REJECT quantities of the decision; the rest stays HOLD. */
    good?: number;
    reject?: number;
    /** Item-unit quantity of 1 line unit (frozen factor). Default 1. */
    ratio?: number;
    category?: "LOCAL" | "IMPORT" | "FRAGRANCE";
    coverage_rule?: "DIRECT" | "COUNT";
};

/** A received, counted lot of `qty` (line unit) with the optional decision. The default lot is undecided: HOLD = qty. */
export const seedCountedLot = async (input: SeedLotInput = {}): Promise<IssueLot> => {
    const qty = input.qty ?? 100;
    const flow = await seedAwaitingReceive({ qty, ...(input.ratio !== undefined && { ratio: input.ratio }), coverage_rule: input.coverage_rule ?? "COUNT" });
    if (input.category && input.category !== "LOCAL") {
        const { supplier_id } = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: flow.po.po_id }, select: { supplier_id: true } });
        await prisma.supplier.update({ where: { id: supplier_id }, data: input.category === "FRAGRANCE" ? { is_fragrance: true } : { source: "IMPORT" } });
    }
    await receive(flow.incoming_slug, receiveBody(flow, [{ qty, batch: "B-1" }]), RECEIVE_ACTOR);
    const lot = await prisma.qCLot.findFirstOrThrow({ where: { incoming_id: flow.incoming_id } });
    const incoming = await prisma.qCIncoming.findUniqueOrThrow({ where: { id: flow.incoming_id }, select: { version: true } });
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: flow.po.po_id }, select: { version: true } });
    await recordCounts(flow.incoming_slug, {
        ...countBody({ version: incoming.version, po: { version: po.version } }, [countItem({ slug: lot.slug, version: lot.version, received_qty: lot.received_qty }, { ...MATCHES_SJ, ...NO_WEIGHT })]),
    }, RECEIVE_ACTOR);
    const counted: IssueLot = {
        flow, incoming_slug: flow.incoming_slug, incoming_id: flow.incoming_id, lot_slug: lot.slug, lot_id: lot.id, item_id: flow.po.item_ids[0]!,
        qc_warehouse_id: flow.po.qc_warehouse_id, destination_warehouse_id: flow.po.warehouse_id, qty,
    };
    if ((input.good ?? 0) + (input.reject ?? 0) > 0) await decideLot(counted, { good: input.good ?? 0, reject: input.reject ?? 0 });
    return counted;
};

const SETUP = { actor: "issue-lot-fixture@test.local", reason: "Issue lot fixture decision" };

/**
 * A quality decision at lot and ledger level: GOOD and REJECT leave HOLD at Gudang QC (line unit, through the adapter). The lot gets
 * a new version, and the status RELEASE when HOLD stays only as REJECT (written as the decision would, final-decision BR50).
 */
export const decideLot = async (lot: Pick<IssueLot, "lot_id" | "qc_warehouse_id" | "incoming_id">, quantities: { good: number; reject: number }): Promise<void> => {
    const entries = [
        { lot_id: lot.lot_id, warehouse_id: lot.qc_warehouse_id, stock_condition: "HOLD" as const, delta: new Prisma.Decimal(quantities.good + quantities.reject).negated() },
        ...(quantities.good > 0 ? [{ lot_id: lot.lot_id, warehouse_id: lot.qc_warehouse_id, stock_condition: "GOOD" as const, delta: new Prisma.Decimal(quantities.good) }] : []),
        ...(quantities.reject > 0 ? [{ lot_id: lot.lot_id, warehouse_id: lot.qc_warehouse_id, stock_condition: "REJECT" as const, delta: new Prisma.Decimal(quantities.reject) }] : []),
    ];
    await prisma.$transaction(async (tx) => {
        await postQcLotStock(tx, entries, SETUP);
        const before = await tx.qCLot.findUniqueOrThrow({ where: { id: lot.lot_id }, select: { accepted_qty: true, hold_qty: true, reject_qty: true } });
        const hold = before.hold_qty.minus(quantities.good + quantities.reject);
        const reject = before.reject_qty.plus(quantities.reject);
        // The status the CHECK `qc_lots_quality_status_check` allows: REJECT when all is rejected, RELEASE when a good part is decided, else HOLD.
        const status = reject.equals(before.accepted_qty) ? "REJECT" : before.accepted_qty.gt(hold.plus(reject)) ? "RELEASE" : hold.gt(0) ? "HOLD" : null;
        await tx.qCLot.update({
            where: { id: lot.lot_id },
            data: {
                good_qty: { increment: quantities.good }, reject_qty: { increment: quantities.reject }, hold_qty: { decrement: quantities.good + quantities.reject },
                quality_status: status, version: { increment: 1 },
            },
        });
        // The decision row: a RELEASE status is kept only while an active decision with GOOD exists (`applyLotChanges`).
        await tx.qCDecision.create({
            data: {
                slug: `qcd-${crypto.randomUUID()}`, incoming_id: lot.incoming_id, lot_id: lot.lot_id, result: "DECIDED", good_qty: quantities.good,
                reject_qty: quantities.reject, ...(quantities.reject > 0 && { reason: "Reject fixture" }), posting_group_id: crypto.randomUUID(),
                occurred_on: new Date(`${jakartaToday()}T00:00:00.000Z`), created_by: SETUP.actor, created_by_id: "issue-lot-fixture",
            },
        });
        await refreshIncomingStatuses(tx, [lot.incoming_id]);
    });
};

/** The lot columns the issue suites compare. */
export const lotState = async (slug: string) => {
    const lot = await prisma.qCLot.findUniqueOrThrow({ where: { slug } });
    return {
        version: lot.version, accepted: Number(lot.accepted_qty), good: Number(lot.good_qty), hold: Number(lot.hold_qty),
        reject: Number(lot.reject_qty), allocated: Number(lot.allocated_good_qty), issued: Number(lot.issued_permanent_qty),
        loan: Number(lot.loan_outstanding_qty),
    };
};

/** The current version of the lot: tests never hard-code it, because a receive, a count, and a decision each raise it. */
export const lotVersion = async (lot: Pick<IssueLot, "lot_slug">): Promise<number> => (await lotState(lot.lot_slug)).version;

/** The item ledger balance (item unit) of the item of the lot at one Warehouse. A missing row reads as zero. */
export const ledgerOf = async (lot: Pick<IssueLot, "item_id">, warehouseId: string, condition: StockCondition): Promise<number> =>
    (await itemBalance(lot.item_id, warehouseId, condition)).qty;

export const holdAtQ = (lot: IssueLot): Promise<number> => ledgerOf(lot, lot.qc_warehouse_id, "HOLD");

/** The item ledger movements of the item of a lot (all conditions and Warehouses). */
export const movementCount = (lot: Pick<IssueLot, "item_id">): Promise<number> => prisma.itemStockMovement.count({ where: { item_id: lot.item_id } });

/** A Goods Issue request for one lot on the current lot version. */
export const issueInput = async (
    lot: IssueLot,
    input: { type: "CONSUMPTION" | "LOAN"; qty: number; condition?: "GOOD" | "HOLD" | "REJECT"; version?: number; key?: string },
): Promise<CreateIssueInput> => ({
    type: input.type,
    purpose: "SAMPLING",
    occurred_on: jakartaToday(),
    recipient_name: "Lab QC",
    ...(input.type === "CONSUMPTION" ? { reason: "Sampel uji" } : { custodian_location: "Lab R&D", due_date: addDays(7) }),
    idempotency_key: input.key ?? crypto.randomUUID(),
    items: [{ lot_slug: lot.lot_slug, expected_lot_version: input.version ?? await lotVersion(lot), source_condition: input.condition ?? "HOLD", qty: input.qty }],
});

/** A date in the Jakarta calendar `days` from today (the issue date rules read the Jakarta day). */
export const addDays = (days: number): string => {
    const date = new Date(`${jakartaToday()}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
};

/**
 * Removes the rows of this fixture only: the issue rows of its lots, then its counts, lots, incomings, receipts, item stock, and POs.
 * `cleanupQcRows` is not used: this cleanup is scoped to the PIQC- rows.
 * The box tables refuse a row delete (count and lot guards), so they are truncated, as `cleanupQcRows` does.
 */
export const cleanupIssueLots = async (): Promise<void> => {
    const mine = { po: { supplier: { code: { startsWith: "PIQC-S-" } } } };
    await prisma.$transaction(async (tx) => {
        const issueIds = (await tx.qCIssue.findMany({ where: { items: { some: { lot: { incoming: mine } } } }, select: { id: true } })).map(({ id }) => id);
        const ofIssues = { issue_id: { in: issueIds } };
        await tx.qCAuditEvent.deleteMany({ where: { OR: [ofIssues, { incoming: mine }] } });
        // The delivery note files of an incoming go with the incoming in one transaction (a deferred trigger checks them at commit).
        await tx.qCAttachment.deleteMany({ where: ofIssues });
        await tx.qCIssueCorrection.deleteMany({ where: ofIssues });
        await tx.qCReturn.deleteMany({ where: ofIssues });
        await tx.qCLoanSettlement.deleteMany({ where: ofIssues });
        await tx.qCIssueRelease.deleteMany({ where: ofIssues });
        await tx.qCIssueItem.deleteMany({ where: ofIssues });
        await tx.qCIssue.deleteMany({ where: { id: { in: issueIds } } });
        await tx.$executeRaw`TRUNCATE TABLE "qc_count_box_findings", "qc_count_box_lines", "qc_lot_box_lines"`;
        // T8: a correction of an incoming restricts its decision, so the corrections of these incomings go first.
        // A COUNT correction also writes a receipt quantity correction that points at the incoming correction (RESTRICT): reversal rows go first.
        const ofCorrection = { incoming_correction: { incoming: mine } };
        await tx.purchaseReceiptQuantityCorrection.deleteMany({ where: { ...ofCorrection, reversal_of_id: { not: null } } });
        await tx.purchaseReceiptQuantityCorrection.deleteMany({ where: ofCorrection });
        await tx.qCIncomingCorrection.deleteMany({ where: { incoming: mine } });
        // The decision rows of `decideLot` and of `seedHold` (no sample or defect rows).
        await tx.qCDecision.deleteMany({ where: { lot: { incoming: mine } } });
        const countIds = (await tx.qCCount.findMany({ where: { lot: { incoming: mine } }, select: { id: true } })).map(({ id }) => id);
        await tx.notification.deleteMany({ where: { count_id: { in: countIds } } });
        // A count that changed the receipt quantity keeps a correction row (a reversal row points at its source).
        await tx.purchaseReceiptQuantityCorrection.deleteMany({ where: { count_id: { in: countIds }, reversal_of_id: { not: null } } });
        await tx.purchaseReceiptQuantityCorrection.deleteMany({ where: { count_id: { in: countIds } } });
        await tx.qCCount.deleteMany({ where: { id: { in: countIds } } });
    }, { timeout: 60_000 });
    await cleanupAwaitingReceives();
    // `cleanupItemQcPos` starts with `cleanupQcRows`, so its PO part is repeated here.
    await poItemFixture("PIQC-").cleanup();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "piqc-" } } });
    await prisma.purchaseDocumentSequence.deleteMany({ where: { period_key: { startsWith: currentTestPeriod().getUTCFullYear().toString() } } });
};

/**
 * A DIRECT lot whose stock is at its destination Warehouse (`stock_place` DESTINATION, a lot as a receive before lot-release left it, BR5):
 * the undecided HOLD at Gudang QC moves to GOOD at the destination through the adapter, and the lot columns follow (good = accepted).
 */
export const moveToDestination = async (lot: Pick<IssueLot, "lot_id" | "qc_warehouse_id" | "destination_warehouse_id">): Promise<void> => {
    const row = await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_id }, select: { hold_qty: true, good_qty: true } });
    await prisma.$transaction(async (tx) => {
        await postQcLotStock(tx, [
            { lot_id: lot.lot_id, warehouse_id: lot.qc_warehouse_id, stock_condition: "HOLD", delta: row.hold_qty.negated() },
            { lot_id: lot.lot_id, warehouse_id: lot.destination_warehouse_id, stock_condition: "GOOD", delta: row.hold_qty },
        ], SETUP);
        await tx.qCLot.update({
            where: { id: lot.lot_id },
            data: { stock_place: "DESTINATION", good_qty: row.good_qty.plus(row.hold_qty), hold_qty: 0, quality_status: null, version: { increment: 1 } },
        });
    });
};
