import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseQCHandoverPrintDataSchema } from "@erp/shared/qc/handover/handover.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as handoverService from "../../../modules/application/qc/handover/handover.service.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { cleanupQcIncoming, jakartaDate, LOCAL_PURCHASE_KEYS, staffActor } from "../incoming/incoming.fixture.js";
import { seedCountedLot, type CountedLot } from "../qc-flow.fixture.js";

beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

const KEYS = [
    PERMISSIONS.qc.handoverRead, PERMISSIONS.qc.handoverWrite, PERMISSIONS.qc.handoverSubmit, PERMISSIONS.qc.handoverApproveQc,
    PERMISSIONS.qc.handoverApproveRm, PERMISSIONS.qc.handoverReceive, PERMISSIONS.qc.handoverReverse, PERMISSIONS.qc.handoverPrint,
    PERMISSIONS.qc.handoverCancel, ...LOCAL_PURCHASE_KEYS,
];
const maker = staffActor(KEYS, "44444444-0000-0000-0000-000000000001", "maker@test.local");
const qcHead = staffActor(KEYS, "44444444-0000-0000-0000-000000000002", "qc-head@test.local");
const rmHead = staffActor(KEYS, "44444444-0000-0000-0000-000000000003", "rm-head@test.local");
const rmClerk = staffActor(KEYS, "44444444-0000-0000-0000-000000000004", "rm-clerk@test.local");

const draftFor = async (lot: CountedLot, qty: number) => (await handoverService.create({
    source_warehouse_slug: lot.ctx.qcWarehouse.slug, destination_warehouse_slug: lot.ctx.destination.slug, occurred_on: jakartaDate(),
    idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.lotSlug, expected_lot_version: 3, qty }],
}, maker)).handover;
const decide = { expected_revision: 1 };

describe("Handover print-data (QC-19)", () => {
    test("before approval: five signature positions in order, the creator only, BELUM DISETUJUI watermark, and all references", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const draft = await draftFor(lot, 10);
        const print = await handoverService.printData(draft.slug, maker);
        expect(ResponseQCHandoverPrintDataSchema.safeParse(print).success).toBe(true);
        expect(print.watermark).toBe("NOT_APPROVED");
        expect(print.signatures.map((row) => row.position)).toEqual(["CREATED_BY", "QC_APPROVER", "RM_APPROVER", "SURRENDERED_BY", "RECEIVED_BY"]);
        expect(print.signatures[0]).toMatchObject({ email: "maker@test.local", name: "maker@test.local" });
        expect(print.signatures.slice(1).every((row) => row.name === null && row.signed_at === null)).toBe(true);
        expect(print.references).toEqual([expect.objectContaining({ po_slug: lot.ctx.po.po_slug, incoming_slug: lot.incoming.slug, sj_number: lot.incoming.sj_number })]);
        expect(print.suppliers).toHaveLength(1);
        expect(print.handover.revision).toBe(1);
        expect(print.handover.items).toHaveLength(1);
    });

    test("after both approvals and receive: no watermark and every position comes from server data; REVERSED prints the REVERSED mark", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const draft = await draftFor(lot, 10);
        const pending = (await handoverService.submit(draft.slug, { expected_version: 1, idempotency_key: crypto.randomUUID() }, maker)).handover;
        const qc = (await handoverService.approveQc(draft.slug, { ...decide, expected_version: pending.version, idempotency_key: crypto.randomUUID() }, qcHead)).handover;
        const approved = (await handoverService.approveRm(draft.slug, { ...decide, expected_version: qc.version, idempotency_key: crypto.randomUUID() }, rmHead)).handover;
        expect((await handoverService.printData(draft.slug, maker)).watermark).toBeNull();
        const received = (await handoverService.receive(draft.slug, {
            expected_version: approved.version, expected_revision: 1, idempotency_key: crypto.randomUUID(), surrendered_by_user_slug: TEST_STAFF_ID,
        }, rmClerk)).handover;
        const print = await handoverService.printData(draft.slug, maker);
        expect(print.watermark).toBeNull();
        expect(print.signatures.map((row) => [row.position, row.email])).toEqual([
            ["CREATED_BY", "maker@test.local"], ["QC_APPROVER", "qc-head@test.local"], ["RM_APPROVER", "rm-head@test.local"],
            ["SURRENDERED_BY", null], ["RECEIVED_BY", "rm-clerk@test.local"],
        ]);
        expect(print.signatures[3]).toMatchObject({ name: "staff@test.local" });
        expect(print.signatures.every((row) => row.signed_at !== null)).toBe(true);

        await handoverService.reverse(draft.slug, { expected_version: received.version, idempotency_key: crypto.randomUUID(), reason: "Retur", physical_return_confirmed: true }, rmHead);
        expect((await handoverService.printData(draft.slug, maker)).watermark).toBe("REVERSED");
    });

    test("REJECTED and CANCELLED documents print their own watermark", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const first = await draftFor(lot, 4);
        const pending = (await handoverService.submit(first.slug, { expected_version: 1, idempotency_key: crypto.randomUUID() }, maker)).handover;
        await handoverService.reject(first.slug, { ...decide, expected_version: pending.version, idempotency_key: crypto.randomUUID(), reason: "Tidak lengkap" }, qcHead);
        expect((await handoverService.printData(first.slug, maker)).watermark).toBe("REJECTED");
        const second = (await handoverService.create({
            source_warehouse_slug: lot.ctx.qcWarehouse.slug, destination_warehouse_slug: lot.ctx.destination.slug, occurred_on: jakartaDate(),
            idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.lotSlug, expected_lot_version: 5, qty: 4 }],
        }, maker)).handover;
        await handoverService.cancel(second.slug, { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Batal" }, maker);
        expect((await handoverService.printData(second.slug, maker)).watermark).toBe("CANCELLED");
    });
});

describe("GET /qc/handover/:slug/print-data", () => {
    let readOnly = "";
    let readAndPrint = "";
    beforeAll(async () => {
        readOnly = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [PERMISSIONS.qc.handoverRead, ...LOCAL_PURCHASE_KEYS], is_system: false, email: "staff@test.local" });
        readAndPrint = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [PERMISSIONS.qc.handoverRead, PERMISSIONS.qc.handoverPrint, ...LOCAL_PURCHASE_KEYS], is_system: false, email: "staff@test.local" });
    });

    test("needs both read and print; the response parses the shared schema", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const draft = await draftFor(lot, 10);
        const path = `/api/app/qc/handover/${draft.slug}/print-data`;
        expect((await app.request(path)).status).toBe(401);
        expect((await app.request(path, { headers: { Authorization: `Bearer ${readOnly}` } })).status).toBe(403);
        const response = await app.request(path, { headers: { Authorization: `Bearer ${readAndPrint}` } });
        expect(response.status).toBe(200);
        const body = await response.json() as { data: unknown };
        expect(ResponseQCHandoverPrintDataSchema.safeParse(body.data).success).toBe(true);
        expect((await app.request("/api/app/qc/handover/qch-unknown/print-data", { headers: { Authorization: `Bearer ${readAndPrint}` } })).status).toBe(404);
    });
});
