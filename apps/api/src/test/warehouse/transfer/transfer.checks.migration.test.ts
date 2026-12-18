import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { cleanupTransferFixtures, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";

// Whole-branch CODE review r1, CA-F1 and CA-F5 (D13): the decider and status invariants that the service keeps are also
// named CHECKs (migration 20261122150400_stock_transfer_decider_checks). Each test sends a raw statement that no service path
// can produce, so only the database refuses it. The valid shape of every row is accepted too, so a CHECK that is too tight fails here.

let fx: TransferFixture;
let counter = 0;
beforeEach(async () => { await cleanupTransferFixtures(); fx = await seedTransferFixture(); });
afterEach(cleanupTransferFixtures);

async function newTransfer(): Promise<{ id: string; lineId: string }> {
    counter += 1;
    const transfer = await prisma.stockTransfer.create({
        data: {
            slug: `trf-t-chk-${Date.now()}-${counter}`, document_number: `TRF-209901-${String(Date.now()).slice(-6)}${counter}-CK`.slice(0, 30), entity_type: "RM", stock_domain: "ITEM", status: "DRAFT",
            source_warehouse_id: fx.source.id, destination_warehouse_id: fx.destination.id, created_by_id: "u1", created_by: "u1@test.local",
            items: { create: { item_id: fx.itemRm.id, item_type: "RM", stock_condition: "GOOD", requested_qty: 10 } },
        },
        include: { items: true },
    });
    return { id: transfer.id, lineId: transfer.items[0]!.id };
}

type ReceiptRow = {
    transferId: string; sequence?: number; status: "PENDING_APPROVAL" | "ACCEPTED" | "REJECTED"; approvalRequired: boolean;
    decidedBy?: string | null; rejectReason?: string | null; postingGroup?: string | null;
};

// A raw insert: the Prisma client would not stop a row that no business path writes, and neither does the type checker.
const insertReceipt = (row: ReceiptRow) => prisma.$executeRaw`
    INSERT INTO stock_transfer_receipts
        (id, transfer_id, sequence, status, approval_required, checked_by_id, checked_by, decided_by_id, decided_by, decided_at, reject_reason, posting_group_id, updated_at)
    VALUES (gen_random_uuid(), ${row.transferId}::uuid, ${row.sequence ?? 1}, ${row.status}::"StockTransferReceiptStatus", ${row.approvalRequired},
            'u-checker', 'checker@test.local', ${row.decidedBy ?? null}::text, ${row.decidedBy ? "decider@test.local" : null}::text,
            ${row.decidedBy ? new Date() : null}::timestamp, ${row.rejectReason ?? null}::text, ${row.postingGroup ?? null}::uuid, NOW() AT TIME ZONE 'UTC')`;

type ResolutionRow = {
    transferId: string; lineId: string; kind: "RETURN" | "LOSS"; status: "PENDING" | "DONE" | "REJECTED" | "CANCELLED";
    decidedBy?: string | null; rejectReason?: string | null; postingGroup?: string | null;
};

const insertResolution = (row: ResolutionRow) => prisma.$executeRaw`
    INSERT INTO stock_transfer_resolutions
        (id, transfer_id, transfer_item_id, kind, status, qty, reason, recorded_by_id, recorded_by, decided_by_id, decided_by, decided_at, reject_reason, posting_group_id, updated_at)
    VALUES (gen_random_uuid(), ${row.transferId}::uuid, ${row.lineId}::uuid, ${row.kind}::"StockTransferResolutionKind", ${row.status}::"StockTransferResolutionStatus", 1, 'Rusak',
            'u-recorder', 'recorder@test.local', ${row.decidedBy ?? null}::text, ${row.decidedBy ? "decider@test.local" : null}::text,
            ${row.decidedBy ? new Date() : null}::timestamp, ${row.rejectReason ?? null}::text, ${row.postingGroup ?? null}::uuid, NOW() AT TIME ZONE 'UTC')`;

// `(async () => …)()` starts the Prisma query now: a stored PrismaPromise runs only when awaited (L042).
const refused = async (statement: () => PromiseLike<unknown>, constraint: string) => {
    await expect((async () => statement())()).rejects.toThrow(new RegExp(constraint));
};

describe("receipt CHECKs (D13)", () => {
    test("stock_transfer_receipts_approval_status_check: a receipt without an approval cannot wait for one", async () => {
        const { id } = await newTransfer();
        await refused(() => insertReceipt({ transferId: id, status: "PENDING_APPROVAL", approvalRequired: false }), "stock_transfer_receipts_approval_status_check");

        // Valid: a waiting receipt that needs an approval, and an accepted receipt that needs none.
        await insertReceipt({ transferId: id, sequence: 1, status: "PENDING_APPROVAL", approvalRequired: true });
        await insertReceipt({ transferId: id, sequence: 2, status: "ACCEPTED", approvalRequired: false, postingGroup: crypto.randomUUID() });
        expect(await prisma.stockTransferReceipt.count({ where: { transfer_id: id } })).toBe(2);
    });

    test("stock_transfer_receipts_decided_check: an approved or rejected receipt names its decider", async () => {
        const { id } = await newTransfer();
        await refused(() => insertReceipt({ transferId: id, status: "ACCEPTED", approvalRequired: true, postingGroup: crypto.randomUUID() }), "stock_transfer_receipts_decided_check");
        await refused(() => insertReceipt({ transferId: id, status: "REJECTED", approvalRequired: true, rejectReason: "Salah hitung" }), "stock_transfer_receipts_decided_check");
        expect(await prisma.stockTransferReceipt.count({ where: { transfer_id: id } })).toBe(0);

        // Valid: the same rows with a decider.
        await insertReceipt({ transferId: id, sequence: 1, status: "ACCEPTED", approvalRequired: true, decidedBy: "u-decider", postingGroup: crypto.randomUUID() });
        await insertReceipt({ transferId: id, sequence: 2, status: "REJECTED", approvalRequired: true, decidedBy: "u-decider", rejectReason: "Salah hitung" });
        expect(await prisma.stockTransferReceipt.count({ where: { transfer_id: id } })).toBe(2);
    });

    test("stock_transfer_receipts_sequence_positive_check: the sequence starts at 1", async () => {
        const { id } = await newTransfer();
        await refused(() => insertReceipt({ transferId: id, sequence: 0, status: "PENDING_APPROVAL", approvalRequired: true }), "stock_transfer_receipts_sequence_positive_check");
        await refused(() => insertReceipt({ transferId: id, sequence: -1, status: "PENDING_APPROVAL", approvalRequired: true }), "stock_transfer_receipts_sequence_positive_check");

        await insertReceipt({ transferId: id, sequence: 1, status: "PENDING_APPROVAL", approvalRequired: true });
        expect(await prisma.stockTransferReceipt.count({ where: { transfer_id: id } })).toBe(1);
    });
});

describe("outcome CHECKs (D13)", () => {
    test("stock_transfer_resolutions_rejected_decider_check: only a LOSS is rejected, and it names its decider", async () => {
        const { id, lineId } = await newTransfer();
        await refused(() => insertResolution({ transferId: id, lineId, kind: "RETURN", status: "REJECTED", decidedBy: "u-decider", rejectReason: "Tidak sesuai" }), "stock_transfer_resolutions_rejected_decider_check");
        await refused(() => insertResolution({ transferId: id, lineId, kind: "LOSS", status: "REJECTED", rejectReason: "Bukti kurang" }), "stock_transfer_resolutions_rejected_decider_check");
        expect(await prisma.stockTransferResolution.count({ where: { transfer_id: id } })).toBe(0);

        // Valid: a rejected LOSS with a decider; a rejected RETURN never exists, but a pending and a cancelled RETURN do.
        await insertResolution({ transferId: id, lineId, kind: "LOSS", status: "REJECTED", decidedBy: "u-decider", rejectReason: "Bukti kurang" });
        await insertResolution({ transferId: id, lineId, kind: "RETURN", status: "PENDING" });
        await insertResolution({ transferId: id, lineId, kind: "RETURN", status: "CANCELLED" });
        expect(await prisma.stockTransferResolution.count({ where: { transfer_id: id } })).toBe(3);
    });
});

describe("cancel CHECK (D13)", () => {
    const cancel = (id: string, reason: string | null) => prisma.$executeRaw`
        UPDATE stock_transfers
        SET status = 'CANCELLED'::"StockTransferStatus", cancel_reason = ${reason}::text, cancelled_by_id = 'u-canceller', cancelled_by = 'canceller@test.local',
            cancelled_at = NOW() AT TIME ZONE 'UTC'
        WHERE id = ${id}::uuid`;

    test("stock_transfers_cancel_check: a cancelled transfer has a reason that is not blank", async () => {
        const blank = await newTransfer();
        for (const reason of ["   ", "", null]) {
            await refused(() => cancel(blank.id, reason), "stock_transfers_cancel_check");
        }
        expect((await prisma.stockTransfer.findUniqueOrThrow({ where: { id: blank.id } })).status).toBe("DRAFT");

        // Valid: a real reason.
        await cancel(blank.id, "Salah gudang");
        expect(await prisma.stockTransfer.findUniqueOrThrow({ where: { id: blank.id } })).toMatchObject({ status: "CANCELLED", cancel_reason: "Salah gudang" });
    });
});
