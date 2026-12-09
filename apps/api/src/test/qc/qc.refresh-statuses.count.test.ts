import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { refreshIncomingStatuses } from "../../modules/application/qc/internal/qc.shared.js";
import { countingTx } from "../fixtures/counting-tx.js";

// D09, BR27, AC44: the status refresh runs the same number of statements for 3 and for 30 Incoming documents.
const ACTOR = "qc-refresh-count@test.local";
const CODE = "QCRC-";

async function cleanup(): Promise<void> {
    await prisma.qCIncoming.deleteMany({ where: { created_by: ACTOR } });
    await prisma.purchaseOrder.deleteMany({ where: { created_by: ACTOR } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: CODE } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "qcrc-" } } });
}

async function seedIncomings(count: number, status: "CANCELLED" | "AWAITING_RECEIPT"): Promise<string[]> {
    const supplier = await prisma.supplier.create({ data: { code: `${CODE}${count}`, name: "QC refresh count", slug: `qcrc-sup-${count}-${status}`.toLowerCase() } });
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `qcrc-po-${count}-${status}`.toLowerCase(), supplier_id: supplier.id, source: "MANUAL", currency: "IDR", exchange_rate: 1,
            po_date: new Date("2026-10-01"), total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
            created_by: ACTOR, updated_by: ACTOR,
        },
    });
    const warehouse = await prisma.warehouse.create({
        data: { slug: `qcrc-wh-${count}-${status}`.toLowerCase(), name: "QC refresh", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING", updated_by: ACTOR },
    });
    const ids: string[] = [];
    for (let index = 0; index < count; index += 1) {
        const incoming = await prisma.qCIncoming.create({
            data: {
                slug: `qcrc-in-${count}-${status}-${index}`.toLowerCase(), incoming_number: `QCRC-${count}${status[0]}${index}`, po_id: po.id,
                qc_warehouse_id: warehouse.id, sj_number: `SJ-${index}`, sj_date: new Date("2026-10-01"), status,
                ...(status === "CANCELLED" ? { cancel_reason: "awal", cancelled_by: ACTOR, cancelled_at: new Date() } : {}),
                created_by: ACTOR, created_by_id: "qc-refresh-count",
            },
        });
        ids.push(incoming.id);
    }
    return ids;
}

const statementsFor = async (ids: string[]): Promise<number> => {
    let calls = 0;
    await prisma.$transaction((tx) => refreshIncomingStatuses(countingTx(tx, () => { calls += 1; }), ids, { reason: "uji", actorEmail: ACTOR }));
    return calls;
};

describe("refreshIncomingStatuses statement count (D09, AC44)", () => {
    beforeEach(cleanup);
    afterEach(cleanup);

    test("runs the same number of statements for 3 and for 30 incomings", async () => {
        const few = await seedIncomings(3, "AWAITING_RECEIPT");
        const many = await seedIncomings(30, "AWAITING_RECEIPT");

        const fewCalls = await statementsFor(few);
        const manyCalls = await statementsFor(many);

        expect(manyCalls).toBe(fewCalls);
    });

    test("keeps the status of each incoming and increments its version once", async () => {
        const cancelled = await seedIncomings(4, "CANCELLED");
        const waiting = await seedIncomings(2, "AWAITING_RECEIPT");

        await prisma.$transaction((tx) => refreshIncomingStatuses(tx, [...cancelled, ...waiting], { reason: "uji", actorEmail: ACTOR }));

        const rows = await prisma.qCIncoming.findMany({ where: { id: { in: [...cancelled, ...waiting] } } });
        for (const row of rows.filter((entry) => cancelled.includes(entry.id))) {
            // An Incoming that was already CANCELLED keeps its first cancel data.
            expect(row).toMatchObject({ status: "CANCELLED", version: 2, cancel_reason: "awal", cancelled_by: ACTOR });
        }
        for (const row of rows.filter((entry) => waiting.includes(entry.id))) {
            expect(row).toMatchObject({ status: "AWAITING_RECEIPT", version: 2, cancel_reason: null, cancelled_by: null, cancelled_at: null });
        }
    });
});
