import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { transfers } from "../../fixtures/transfer-api.js";
import { ResponseStockTransferPrintDataSchema, type ResponseStockTransferDTO } from "../../../modules/application/warehouse/transfer/transfer.schema.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { actorOf, cleanupTransferFixtures, seedRmStock, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";

const maker = actorOf("cccccccc-0000-0000-0000-000000000001", "p1-maker@test.local");
const preparer = actorOf("cccccccc-0000-0000-0000-000000000002", "p2-prep@test.local");
const approver = actorOf("cccccccc-0000-0000-0000-000000000003", "p3-approver@test.local");
const receiver = actorOf("cccccccc-0000-0000-0000-000000000004", "p4-receiver@test.local");

let fx: TransferFixture;
beforeEach(async () => { await cleanupTransferFixtures(); await resetTransferPolicy(); await ensureSystemWarehouse(); fx = await seedTransferFixture(); await seedRmStock(fx.rm.id, fx.source.id, 100); });
afterEach(async () => { await cleanupTransferFixtures(); await resetTransferPolicy(); });

const key = () => crypto.randomUUID();
const act = (expected_version?: number) => ({ idempotency_key: key(), ...(expected_version !== undefined && { expected_version }) });

async function draft(): Promise<ResponseStockTransferDTO> {
    return transfers.create({
        entity_type: "RM", source_warehouse_slug: fx.source.slug, destination_warehouse_slug: fx.destination.slug,
        items: [{ item_slug: fx.rm.slug, stock_condition: "GOOD", qty: 40 }], idempotency_key: key(),
    }, maker);
}

describe("print data per kind (BR22, AC29, AC30)", () => {
    test("AC29: the packing list exists from the submit and shows qty 40; the surat jalan is not offered before send", async () => {
        const d = await draft();
        await expect(transfers.printData(d.slug, { kind: "PACKING_LIST" }, maker)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });

        const t = await transfers.submit(d.slug, act(d.version), maker);
        const packing = await transfers.printData(t.slug, { kind: "PACKING_LIST" }, maker);
        expect(ResponseStockTransferPrintDataSchema.safeParse(packing).success).toBe(true);
        expect(packing.transfer.items[0]).toMatchObject({ requested_qty: 40 });
        expect(packing.kind).toBe("PACKING_LIST");
        await expect(transfers.printData(t.slug, { kind: "DELIVERY_NOTE" }, maker)).rejects.toMatchObject({ statusCode: 409 });
        await expect(transfers.printData(t.slug, { kind: "DIFFERENCE_REPORT" }, maker)).rejects.toMatchObject({ statusCode: 409 });
        await expect(transfers.printData(t.slug, { kind: "RECEIPT_PROOF", receipt: crypto.randomUUID() }, maker)).rejects.toMatchObject({ statusCode: 404 });
        await expect(transfers.printData("tidak-ada", { kind: "PACKING_LIST" }, maker)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("AC30: after a receipt of 30 from 35 the bukti penerimaan shows the check and the berita acara selisih is offered", async () => {
        const d = await draft();
        const t = await transfers.submit(d.slug, act(d.version), maker);
        const line = t.items![0]!.id;
        const prep = await transfers.prepare(t.slug, { items: [{ line_id: line, prepared_qty: 35 }], idempotency_key: key() }, preparer);
        const pending = await transfers.requestSend(t.slug, act(prep.version), preparer);
        const ready = await transfers.approveSend(t.slug, act(pending.version), approver);
        const sent = await transfers.send(t.slug, act(ready.version), approver);

        const note = await transfers.printData(t.slug, { kind: "DELIVERY_NOTE" }, maker);
        expect(ResponseStockTransferPrintDataSchema.safeParse(note).success).toBe(true);
        expect(note.transfer.items[0]).toMatchObject({ sent_qty: 35 });
        await expect(transfers.printData(t.slug, { kind: "DIFFERENCE_REPORT" }, maker)).rejects.toMatchObject({ statusCode: 409 });

        const saved = await transfers.saveReceipt(t.slug, { items: [{ line_id: line, qty: 30 }], expected_version: sent.version, idempotency_key: key() }, receiver);
        const receiptId = saved.receipts![0]!.id;
        await expect(transfers.printData(t.slug, { kind: "RECEIPT_PROOF", receipt: receiptId }, maker)).rejects.toMatchObject({ statusCode: 409 });
        await transfers.approveReceipt(t.slug, receiptId, act(saved.version), approver);

        const proof = await transfers.printData(t.slug, { kind: "RECEIPT_PROOF", receipt: receiptId }, maker);
        expect(ResponseStockTransferPrintDataSchema.safeParse(proof).success).toBe(true);
        expect(proof.kind === "RECEIPT_PROOF" && proof.receipt).toMatchObject({ status: "ACCEPTED", items: [{ line_id: line, qty: 30 }] });
        expect(proof.transfer.items[0]).toMatchObject({ sent_qty: 35, received_qty: 30 });

        const report = await transfers.printData(t.slug, { kind: "DIFFERENCE_REPORT" }, maker);
        expect(ResponseStockTransferPrintDataSchema.safeParse(report).success).toBe(true);
        expect(report.kind === "DIFFERENCE_REPORT" && report.resolutions).toEqual([]);
    });

    test("B5-F4: a recorded return or loss opens the berita acara selisih before any receipt, and lists the outcome", async () => {
        const d = await draft();
        const t = await transfers.submit(d.slug, act(d.version), maker);
        const line = t.items![0]!.id;
        const prep = await transfers.prepare(t.slug, { items: [{ line_id: line, prepared_qty: 35 }], idempotency_key: key() }, preparer);
        const pending = await transfers.requestSend(t.slug, act(prep.version), preparer);
        const ready = await transfers.approveSend(t.slug, act(pending.version), approver);
        const sent = await transfers.send(t.slug, act(ready.version), approver);
        await expect(transfers.printData(t.slug, { kind: "DIFFERENCE_REPORT" }, maker)).rejects.toMatchObject({ statusCode: 409 });

        await transfers.recordResolution(t.slug, { line_id: line, kind: "RETURN", qty: 5, reason: "Salah kirim", expected_version: sent.version, idempotency_key: key() }, receiver);

        const report = await transfers.printData(t.slug, { kind: "DIFFERENCE_REPORT" }, maker);
        expect(ResponseStockTransferPrintDataSchema.safeParse(report).success).toBe(true);
        expect(report.kind === "DIFFERENCE_REPORT" && report.resolutions).toHaveLength(1);
        expect(report.kind === "DIFFERENCE_REPORT" && report.resolutions[0]).toMatchObject({ kind: "RETURN", qty: 5, status: "PENDING" });
    });

    test("a fully received transfer with no outcome has no berita acara selisih", async () => {
        const d = await draft();
        const t = await transfers.submit(d.slug, act(d.version), maker);
        const line = t.items![0]!.id;
        const prep = await transfers.prepare(t.slug, { items: [{ line_id: line, prepared_qty: 10 }], idempotency_key: key() }, preparer);
        const pending = await transfers.requestSend(t.slug, act(prep.version), preparer);
        const ready = await transfers.approveSend(t.slug, act(pending.version), approver);
        const sent = await transfers.send(t.slug, act(ready.version), approver);
        const saved = await transfers.saveReceipt(t.slug, { items: [{ line_id: line, qty: 10 }], expected_version: sent.version, idempotency_key: key() }, receiver);
        await transfers.approveReceipt(t.slug, saved.receipts![0]!.id, act(saved.version), approver);
        await expect(transfers.printData(t.slug, { kind: "DIFFERENCE_REPORT" }, maker)).rejects.toMatchObject({ statusCode: 409 });
    });

    test("a cancelled draft never offers a packing list", async () => {
        const d = await draft();
        await transfers.cancel(d.slug, { reason: "Batal", idempotency_key: key() }, maker);
        await expect(transfers.printData(d.slug, { kind: "PACKING_LIST" }, maker)).rejects.toMatchObject({ statusCode: 409 });
    });
});
