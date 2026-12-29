import { describe, expect, test } from "bun:test";
import { Client } from "pg";
import prisma from "../../../../config/prisma.js";
import { approvePurchaseOrder } from "../../../../modules/application/purchase/po/approval/approval.service.js";
import { readSignedDocumentPart } from "../../../../modules/application/purchase/po/signed-document/signed-document.upload.shared.js";
import { signedFile } from "../../../fixtures/signed-document.js";
import { APPROVER, useApproveWorld } from "./approve-with-document.fixture.js";

// T12 races (AB2, T08; L393, L679, L381, L475): two approves of one PO give one effect, and the loser deletes its object.
const world = useApproveWorld("PADQ");
const { putSpy, deleteSpy, pending, system } = world;

const document = (size: number) => readSignedDocumentPart({ document: signedFile("pdf", { name: "po-signed.pdf", size }) });

type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };
const settle = <T>(call: Promise<T>): Promise<Settled<T>> => call.then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));

async function lockWaiters(holder: Client): Promise<number> {
    const rows = await holder.query<{ n: number }>("SELECT COUNT(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'");
    return rows.rows[0]?.n ?? 0;
}
async function waitForWaiters(holder: Client, count: number): Promise<boolean> {
    for (let attempt = 0; attempt < 150; attempt += 1) {
        if (await lockWaiters(holder) >= count) return true;
        await Bun.sleep(20);
    }
    return false;
}

/** One lock poller (L679): the holder locks the PO row; every call starts, and each waits on that lock before the holder commits. */
async function approvesAgainstHeldPo(poId: string, calls: ReadonlyArray<() => Promise<unknown>>): Promise<Settled<unknown>[]> {
    const holder = new Client({ connectionString: process.env.DATABASE_URL });
    await holder.connect();
    const settled: Promise<Settled<unknown>>[] = [];
    let barrierError: unknown = null;
    try {
        await holder.query("BEGIN");
        await holder.query("SELECT id FROM purchase_orders WHERE id = $1 FOR UPDATE", [poId]);
        for (const [index, call] of calls.entries()) {
            settled.push(settle(call()));
            expect(await waitForWaiters(holder, index + 1)).toBe(true);
        }
    } catch (error) {
        barrierError = error;
    }
    try { await holder.query("COMMIT"); } catch { /* the holder may not hold a transaction when the setup failed */ }
    await holder.end();
    const outcomes = await Promise.all(settled);
    if (barrierError !== null) throw barrierError;
    return outcomes;
}

describe("held lock: two approves with two keys", () => {
    test("both wait on the PO row lock; one approves, the other answers 409 PURCHASE_ORDER_INVALID_STATUS and deletes its object", async () => {
        const po = await pending();
        const [first, second] = [await document(512), await document(1024)];
        const outcomes = await approvesAgainstHeldPo(po.id, [
            () => approvePurchaseOrder(po.slug, { expected_version: po.version, idempotency_key: crypto.randomUUID() }, first, system, APPROVER),
            () => approvePurchaseOrder(po.slug, { expected_version: po.version, idempotency_key: crypto.randomUUID() }, second, system, APPROVER),
        ]);
        const winners = outcomes.filter((outcome) => outcome.ok);
        const losers = outcomes.filter((outcome) => !outcome.ok);
        expect(winners).toHaveLength(1);
        expect(losers).toHaveLength(1);
        expect((losers[0] as { error: unknown }).error).toMatchObject({ statusCode: 409, code: "PURCHASE_ORDER_INVALID_STATUS" });
        const rows = await prisma.purchaseOrderSignedDocument.findMany({ where: { po_id: po.id } });
        expect(rows).toHaveLength(1);
        expect(putSpy).toHaveBeenCalledTimes(2);
        expect(deleteSpy).toHaveBeenCalledTimes(1);
        const putKeys = putSpy.mock.calls.map((call) => call[0]);
        expect(putKeys).toContain(rows[0]!.file_key);
        expect(deleteSpy.mock.calls[0]![0]).not.toBe(rows[0]!.file_key);
        expect(putKeys).toContain(deleteSpy.mock.calls[0]![0] as string);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.id, type: "APPROVED" } })).toBe(1);
    });
});

describe("two parallel first requests with one key (AB2, L393)", () => {
    test("one effect: one row, one APPROVED row, and the second finds the replay and deletes its object", async () => {
        const po = await pending();
        const key = crypto.randomUUID();
        const file = await document(512);
        const outcomes = await Promise.all([
            settle(approvePurchaseOrder(po.slug, { expected_version: po.version, idempotency_key: key }, file, system, APPROVER)),
            settle(approvePurchaseOrder(po.slug, { expected_version: po.version, idempotency_key: key }, file, system, APPROVER)),
        ]);
        expect(outcomes.every((outcome) => outcome.ok)).toBe(true);
        const replays = outcomes.filter((outcome) => outcome.ok && (outcome.value as { replayed: boolean }).replayed);
        expect(replays).toHaveLength(1);
        const rows = await prisma.purchaseOrderSignedDocument.findMany({ where: { po_id: po.id } });
        expect(rows).toHaveLength(1);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.id, type: "APPROVED" } })).toBe(1);
        expect(await prisma.purchaseOrderDecisionRequest.count({ where: { po_id: po.id, idempotency_key: key } })).toBe(1);
        // Both requests may put before the lock; every object that no row keeps is deleted.
        const kept = rows[0]!.file_key;
        const unkept = putSpy.mock.calls.map((call) => call[0] as string).filter((putKey) => putKey !== kept);
        expect(deleteSpy.mock.calls.map((call) => call[0]).sort()).toEqual(unkept.sort());
    });
});
