/**
 * The HOLD move of the QC back-merge (docs/plans/2026-12-21-back-merge-qc-final-decision.md, BR14, AC10).
 * Run once per environment, after `migrate deploy`: `bun run --cwd apps/api qc:hold-backfill`.
 *
 * A staging lot with no quality_status, an accepted quantity, and GOOD left is undecided. The #995 decision takes its quantity
 * from HOLD, so the GOOD moves to HOLD in Gudang QC: the lot counters and the item ledger change in one transaction per lot,
 * under the lot lock. A lot with a quantity outside GOOD (issued, loaned, handed over, allocated, or rejected) is not moved: the
 * report lists it for a manual decision. So does a lot in a Warehouse under stock opname, or one that the ledger refuses.
 * The exit code is 1 when a lot is listed. A second run is safe: a moved lot has no GOOD left, and the ledger keeps one key per lot.
 */
import { Prisma, type PrismaClient } from "@prisma/client";
import prisma from "../src/config/prisma.js";
import { AppError } from "../src/lib/errors.js";
import { stockRequestHash } from "../src/lib/stock-lock.js";
import { postQcLotStock } from "../src/modules/application/qc/internal/qc-item-stock.shared.js";
import { lockItemLotsWithIncomings, type LockedItemLot } from "../src/modules/application/qc/internal/qc.shared.js";

export type HoldBackfillResult = "MOVED" | "LISTED";
export type HoldBackfillRow = {
    lot_id: string;
    lot_code: string;
    incoming_number: string;
    item_name: string;
    warehouse_name: string;
    qty: number;
    result: HoldBackfillResult;
    reason: string | null;
};
export type HoldBackfillRun = { rows: HoldBackfillRow[]; listed: number };

/** Scope of the ledger idempotency key (S11). The GOOD movement keys the lot id; the HOLD movement keys a fixed UUID made from it. */
export const HOLD_BACKFILL_SCOPE = "qc-hold-backfill";
const ACTOR = "qc-hold-backfill";
const REASON = "Pindah stok lot QC belum diputuskan dari GOOD ke HOLD (penggabungan QC final decision)";
const DOWNSTREAM_REASON = "Ada jumlah di luar GOOD (pengeluaran, pinjaman, penyerahan, alokasi, atau reject). Putuskan manual";
const TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 };

/**
 * BR14: no quality status, an accepted quantity, GOOD left, and an item lot. A lot without an item is an old RM row and is not read.
 * The stock must sit in Gudang QC: a DESTINATION (DIRECT) lot keeps its GOOD at the destination and goes through `release:qc-lots`.
 */
const UNDECIDED = {
    stock_place: "QC_WAREHOUSE",
    quality_status: null,
    accepted_qty: { gt: 0 },
    good_qty: { gt: 0 },
    item_id: { not: null },
} satisfies Prisma.QCLotWhereInput;

type Downstream = Pick<LockedItemLot, "issued_permanent_qty" | "loan_outstanding_qty" | "handed_over_qty" | "allocated_good_qty" | "reject_qty">;

/** Any quantity of the lot outside GOOD and HOLD. */
const hasDownstream = (lot: Downstream): boolean =>
    [lot.issued_permanent_qty, lot.loan_outstanding_qty, lot.handed_over_qty, lot.allocated_good_qty, lot.reject_qty].some((value) => new Prisma.Decimal(value).gt(0));

const REPORT_SELECT = {
    id: true,
    lot_code: true,
    good_qty: true,
    incoming: { select: { incoming_number: true, qc_warehouse: { select: { name: true } } } },
    incoming_item: { select: { po_item: { select: { item: { select: { name: true } } } } } },
} satisfies Prisma.QCLotSelect;
type ReportLot = Prisma.QCLotGetPayload<{ select: typeof REPORT_SELECT }>;

const rowOf = (lot: ReportLot, result: HoldBackfillResult, reason: string | null): HoldBackfillRow => ({
    lot_id: lot.id,
    lot_code: lot.lot_code,
    incoming_number: lot.incoming.incoming_number,
    item_name: lot.incoming_item?.po_item?.item?.name ?? "-",
    warehouse_name: lot.incoming.qc_warehouse.name,
    qty: lot.good_qty.toNumber(),
    result,
    reason,
});

/** A UUID derived from the lot id for the HOLD movement: the ledger keeps one movement per (scope, key), and a lot posts two. */
const holdKeyOf = async (lotId: string): Promise<string> => {
    const hex = new Bun.CryptoHasher("sha256").update(`${HOLD_BACKFILL_SCOPE}:HOLD:${lotId}`).digest("hex");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
};

/** Moves one lot under its lock. Null when the lot is no longer a candidate by the time it is locked (another run moved it). */
async function moveLot(db: PrismaClient, lotId: string): Promise<HoldBackfillRow | null> {
    const holdKey = await holdKeyOf(lotId);
    try {
        return await db.$transaction(async (tx) => {
            // Lock order (N2): the Incoming, then the lot. The ledger then locks the Warehouse and the item.
            const [locked] = await lockItemLotsWithIncomings(tx, [lotId]);
            if (!locked || locked.stock_place !== "QC_WAREHOUSE" || locked.quality_status !== null || !locked.accepted_qty.gt(0) || !locked.good_qty.gt(0)) return null;
            const report = await tx.qCLot.findUniqueOrThrow({ where: { id: lotId }, select: REPORT_SELECT });
            if (hasDownstream(locked)) return rowOf(report, "LISTED", DOWNSTREAM_REASON);

            const qty = locked.good_qty;
            const moved = await tx.qCLot.updateMany({
                where: { id: lotId, version: locked.version, good_qty: qty, quality_status: null },
                data: { good_qty: 0, hold_qty: { increment: qty }, version: { increment: 1 } },
            });
            if (moved.count !== 1) throw new Error(`QC_HOLD_BACKFILL_LOT_CHANGED: lot ${lotId} changed under its lock`);

            const quantity = qty.toFixed(2);
            await postQcLotStock(
                tx,
                [
                    { lot_id: lotId, warehouse_id: locked.qc_warehouse_id, stock_condition: "GOOD", delta: qty.negated(), idempotency_key: lotId },
                    { lot_id: lotId, warehouse_id: locked.qc_warehouse_id, stock_condition: "HOLD", delta: qty, idempotency_key: holdKey },
                ],
                {
                    actor: ACTOR,
                    reason: REASON,
                    idempotency: { scope: HOLD_BACKFILL_SCOPE, request_hash: stockRequestHash({ lot_id: lotId, quantity }) },
                },
            );
            return rowOf(report, "MOVED", null);
        }, TX_OPTIONS);
    } catch (error) {
        // A frozen Warehouse (409), too little GOOD in the ledger (400), or a key that the ledger has with another hash (409):
        // the transaction rolled back, so no counter changed. The lot goes on the report.
        if (!(error instanceof AppError)) throw error;
        const lot = await db.qCLot.findUnique({ where: { id: lotId }, select: REPORT_SELECT });
        return lot ? rowOf(lot, "LISTED", error.message) : null;
    }
}

/** Runs the move over every candidate lot, in the order of their creation. */
export async function runHoldBackfill(db: PrismaClient): Promise<HoldBackfillRun> {
    const candidates = await db.qCLot.findMany({
        where: UNDECIDED,
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        select: { ...REPORT_SELECT, issued_permanent_qty: true, loan_outstanding_qty: true, handed_over_qty: true, allocated_good_qty: true, reject_qty: true },
    });
    const rows: HoldBackfillRow[] = [];
    for (const candidate of candidates) {
        if (hasDownstream(candidate)) {
            rows.push(rowOf(candidate, "LISTED", DOWNSTREAM_REASON));
            continue;
        }
        // One transaction per lot (BR14): the read above only picks the lot, `moveLot` decides under the lock.
        const row = await moveLot(db, candidate.id);
        if (row) rows.push(row);
    }
    return { rows, listed: rows.filter((row) => row.result === "LISTED").length };
}

const line = (row: HoldBackfillRow): string =>
    `  ${row.lot_code}  ${row.incoming_number}  ${row.item_name}  ${row.qty}  ${row.warehouse_name}${row.reason ? `  -> ${row.reason}` : ""}`;

export const reportOf = ({ rows }: HoldBackfillRun): string[] => {
    const moved = rows.filter((row) => row.result === "MOVED");
    const listed = rows.filter((row) => row.result === "LISTED");
    return [`Dipindah ke HOLD: ${moved.length} lot`, ...moved.map(line), `Dilewati, putuskan manual: ${listed.length} lot`, ...listed.map(line)];
};

if (import.meta.main) {
    const run = await runHoldBackfill(prisma);
    for (const text of reportOf(run)) console.log(text);
    await prisma.$disconnect();
    process.exitCode = run.listed > 0 ? 1 : 0;
}
