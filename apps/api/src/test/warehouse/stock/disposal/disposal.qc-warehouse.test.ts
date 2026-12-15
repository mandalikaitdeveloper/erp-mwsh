import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../../config/prisma.js";
import { changeItemStockReservations, lockItemStockItems, lockItemStockWarehouse } from "../../../../lib/item-stock-ledger.js";
import { approve, cancel, create } from "../../../../modules/application/warehouse/stock/disposal/disposal.service.js";
import { disposalCreateScope } from "../../../../modules/application/warehouse/stock/disposal/disposal-write.shared.js";
import { preview } from "../../../../modules/application/warehouse/stock/import/import.service.js";
import { adjust } from "../../../../modules/application/warehouse/stock/stock.service.js";
import { TEST_SUPERADMIN_ID } from "../../../setup.js";
import { ensureQcWarehouse } from "../../../fixtures/qc-warehouse.js";
import { holdLock, waitForLockWaiters } from "../../../fixtures/race.js";
import { ensureSystemWarehouse, IN_TRANSIT_SLUG } from "../../../fixtures/system-warehouse.js";
import { MAKER, cleanupTransferFixtures, seedItemStock, seedTransferFixture } from "../../../fixtures/transfer.js";
import { transfers as transferService } from "../../../fixtures/transfer-api.js";
import { start as startOpname } from "../../../../modules/application/warehouse/stock-opname/count/count.service.js";
import { cleanupOpnames, createItemOpnameRow, systemActor } from "../../stock-opname/fixtures.js";
import { cleanupItemStock, get, newItem, newWarehouse, post, postStock, tokenWith } from "../stock.fixture.js";
import { csvFile } from "../import/import.fixture.js";
import {
    APPROVE_KEY,
    APPROVER,
    CREATOR,
    DISPOSE_KEY,
    READ_KEY,
    addAttachment,
    disposalBody,
    disposalOf,
    disposalsOf,
    type DisposalBody,
} from "./disposal.fixture.js";

// FG disposal at the QC Warehouse Q (S4-2c T10: README BR47 FG part, BR50, AC64; api.md → RM disposal contract, Disposal Warehouse
// picker; plan notes N3, N4, N7). Real Postgres. Q is the one QC_INCOMING Warehouse (BR35). Each assertion reads the rows back (T07).

const P = "ipq-";
const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
const BASE = "/api/app/warehouse/stock/fg/disposal";
const FG_SKU = `${P}ktp-gor`;
const RM_SKU = `${P}rm-shr`;

let qcId = "";
let qcSlug = "";
let fgId = "";
let rmId = "";

const reasonText = "Barang reject QC";
const qcBody = (over: Partial<DisposalBody> = {}): DisposalBody => ({
    location_slug: qcSlug,
    occurred_on: "2026-12-01",
    reason: reasonText,
    lines: [{ item_id: fgId, qty: 4 }],
    idempotency_key: randomUUID(),
    ...over,
});

async function cleanup(): Promise<void> {
    // The documents of Q (any role it holds) and of this file's own Warehouses.
    const atQc = { warehouse: { OR: [{ stock_role: "QC_INCOMING" as const }, { slug: { startsWith: P } }] } };
    await prisma.itemStockDocumentAttachment.deleteMany({ where: { disposal: atQc } });
    await prisma.itemStockMovement.deleteMany({ where: { disposal_id: { not: null }, ...atQc } });
    await prisma.itemStockDisposalLine.deleteMany({ where: { disposal: atQc } });
    await prisma.itemStockDisposal.deleteMany({ where: atQc });
    await prisma.stockDocumentSequence.deleteMany({ where: { document_type: "IPM" } });
    await cleanupOpnames(P);
    await cleanupItemStock(P);
}

// Q holds GOOD 10 and REJECT 8 of the FG item, and GOOD 3 and REJECT 6.5 of the RM item.
async function seed(): Promise<void> {
    await cleanup();
    await ensureQcWarehouse();
    fgId = await newItem("FG", FG_SKU, "IPQ KTP-GOR");
    rmId = await newItem("RM", RM_SKU, "IPQ RM SHR");
    await postStock(qcId, [
        { itemId: fgId, itemType: "FG", delta: 10 },
        { itemId: rmId, itemType: "RM", delta: 3 },
    ]);
    await postStock(qcId, [
        { itemId: fgId, itemType: "FG", condition: "REJECT", delta: 8 },
        { itemId: rmId, itemType: "RM", condition: "REJECT", delta: 6.5 },
    ]);
}

async function balanceAtQc(itemId: string, condition: "GOOD" | "REJECT"): Promise<{ qty: number; reserved: number }> {
    const row = await prisma.itemStockBalance.findFirst({ where: { item_id: itemId, stock_condition: condition, warehouse_id: qcId } });
    return row ? { qty: Number(row.qty), reserved: Number(row.reserved_qty) } : { qty: 0, reserved: 0 };
}

// An RM disposal document written directly (the RM routes are T11). The header and the lines carry item type RM (composite FK).
async function insertRmDisposal(scope: string, key: string): Promise<string> {
    const id = randomUUID();
    await prisma.itemStockDisposal.create({
        data: {
            id,
            slug: `ipd-${randomUUID()}`,
            document_number: `IPM-RM-${randomUUID().slice(0, 8)}`,
            item_type: "RM",
            warehouse_id: qcId,
            occurred_on: new Date("2026-12-01T00:00:00.000Z"),
            reason: reasonText,
            idempotency_scope: scope,
            idempotency_key: key,
            request_hash: "0".repeat(64),
            created_by: CREATOR.email,
        },
    });
    await prisma.itemStockDisposalLine.create({ data: { disposal_id: id, item_id: rmId, item_type: "RM", qty: 1.5, reserved_qty: 0 } });
    return id;
}

beforeAll(async () => {
    qcId = (await ensureQcWarehouse()).id;
    qcSlug = (await prisma.warehouse.findUniqueOrThrow({ where: { id: qcId }, select: { slug: true } })).slug;
});

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    await seed();
});

afterEach(async () => {
    setSystemTime();
    await prisma.warehouse.update({ where: { id: qcId }, data: { deleted_at: null, stock_role: "QC_INCOMING" } });
});

afterAll(async () => {
    await cleanup();
    await cleanupTransferFixtures();
});

describe("FG disposal at Q: reservation and approval (BR47 FG part, AC64 last clause, N7)", () => {
    test("a draft of 4 reserves REJECT at Q: on hand 8, Dipesan 4, and no GOOD row changes", async () => {
        const { document } = await create(qcBody(), CREATOR);

        expect(document).toMatchObject({ status: "WAITING_APPROVAL", version: 1, location: { slug: qcSlug } });
        expect(document.lines[0]).toMatchObject({ qty: 4, reserved_qty: 4, reject_qty: 8, reject_reserved_qty: 4 });
        expect(await balanceAtQc(fgId, "REJECT")).toEqual({ qty: 8, reserved: 4 });
        expect(await balanceAtQc(fgId, "GOOD")).toEqual({ qty: 10, reserved: 0 });
        expect(await prisma.itemStockMovement.count({ where: { disposal_id: { not: null } } })).toBe(0);
    });

    test("the approval with one proof posts OUT of REJECT at Q and releases the reservation", async () => {
        const { document } = await create(qcBody(), CREATOR);
        await addAttachment(document.slug);

        const result = await approve(document.slug, { expected_version: 1 }, APPROVER);

        expect(result.document).toMatchObject({ status: "APPROVED", approved_by: APPROVER.email });
        expect(await balanceAtQc(fgId, "REJECT")).toEqual({ qty: 4, reserved: 0 });
        expect(await balanceAtQc(fgId, "GOOD")).toEqual({ qty: 10, reserved: 0 });
        const row = await disposalOf(document.slug);
        const movements = await prisma.itemStockMovement.findMany({ where: { disposal_id: row.id } });
        expect(movements).toHaveLength(1);
        expect(movements[0]).toMatchObject({ warehouse_id: qcId, stock_condition: "REJECT", posting_group_id: row.approval_posting_group_id });
    });

    test("the approval without a proof answers 400 STOCK_DISPOSAL_ATTACHMENT_REQUIRED and keeps the reservation", async () => {
        const { document } = await create(qcBody(), CREATOR);

        await expect(approve(document.slug, { expected_version: 1 }, APPROVER))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_DISPOSAL_ATTACHMENT_REQUIRED" });

        expect(await balanceAtQc(fgId, "REJECT")).toEqual({ qty: 8, reserved: 4 });
    });

    test("a cancel releases the REJECT reservation at Q (AC64 last clause)", async () => {
        const { document } = await create(qcBody(), CREATOR);

        const result = await cancel(document.slug, { expected_version: 1, reason: "Salah input" }, CREATOR);

        expect(result.document.status).toBe("CANCELLED");
        expect(await balanceAtQc(fgId, "REJECT")).toEqual({ qty: 8, reserved: 0 });
    });

    test("a line above the free REJECT at Q answers 400 STOCK_INSUFFICIENT and reserves nothing", async () => {
        await expect(create(qcBody({ lines: [{ item_id: fgId, qty: 9 }] }), CREATOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });

        expect(await balanceAtQc(fgId, "REJECT")).toEqual({ qty: 8, reserved: 0 });
        expect(await disposalsOf(qcSlug)).toHaveLength(0);
    });

    test("through the route: whole numbers pass, 2.5 answers 422 at the route (L558)", async () => {
        const token = await tokenWith([DISPOSE_KEY]);

        const whole = await post(BASE, qcBody({ lines: [{ item_id: fgId, qty: 2 }] }), token);
        const fraction = await post(BASE, qcBody({ lines: [{ item_id: fgId, qty: 2.5 }] }), token);

        expect(whole.status).toBe(201);
        expect(fraction.status).toBe(422);
        expect((await fraction.json()).code).toBe("VALIDATION_ERROR");
        expect(await balanceAtQc(fgId, "REJECT")).toEqual({ qty: 8, reserved: 2 });
    });
});

describe("FG disposal at Q: BR50, the reservation stays for a disposal only", () => {
    test("a GOOD reservation at Q stays refused by the ledger", async () => {
        const attempt = prisma.$transaction(async (tx) => {
            await lockItemStockWarehouse(tx, qcId);
            await lockItemStockItems(tx, [fgId]);
            await changeItemStockReservations(tx, [{ item_id: fgId, item_type: "FG", warehouse_id: qcId, stock_condition: "GOOD", reserve_delta: 1 }]);
        });

        await expect(attempt).rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });
        expect(await balanceAtQc(fgId, "GOOD")).toEqual({ qty: 10, reserved: 0 });
    });

    test("a Warehouse of another role answers 400 STOCK_LOCATION_INVALID", async () => {
        await ensureSystemWarehouse();

        await expect(create(qcBody({ location_slug: IN_TRANSIT_SLUG }), CREATOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });
    });

    test("a trashed Q answers 400 STOCK_LOCATION_INVALID", async () => {
        await prisma.warehouse.update({ where: { id: qcId }, data: { deleted_at: new Date() } });

        await expect(create(qcBody(), CREATOR)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });

        expect(await balanceAtQc(fgId, "REJECT")).toEqual({ qty: 8, reserved: 0 });
    });

    test("a STANDARD Warehouse still takes an FG disposal", async () => {
        const standardId = await newWarehouse({ slug: `${P}std`, name: "IPQ Standard", types: ["FINISH_GOODS"] });
        await postStock(standardId, [{ itemId: fgId, itemType: "FG", condition: "REJECT", delta: 3 }]);

        const { document } = await create(qcBody({ location_slug: `${P}std`, lines: [{ item_id: fgId, qty: 3 }] }), CREATOR);

        expect(document.location.slug).toBe(`${P}std`);
    });
});

describe("FG routes ignore the RM documents (api.md → RM disposal contract)", () => {
    test("an RM document slug answers 404 STOCK_DOCUMENT_NOT_FOUND on detail, cancel, and approve", async () => {
        const rmDocId = await insertRmDisposal(disposalCreateScope(CREATOR.id, "RM"), randomUUID());
        const { slug } = await prisma.itemStockDisposal.findUniqueOrThrow({ where: { id: rmDocId }, select: { slug: true } });
        const token = await tokenWith([READ_KEY, DISPOSE_KEY, APPROVE_KEY]);

        const detail = await get(`${BASE}/${slug}`, token);
        const cancelled = await post(`${BASE}/${slug}/cancel`, { expected_version: 1, reason: "Salah" }, token);
        const approved = await post(`${BASE}/${slug}/approve`, { expected_version: 1 }, token);

        for (const res of [detail, cancelled, approved]) {
            expect(res.status).toBe(404);
            expect((await res.json()).code).toBe("STOCK_DOCUMENT_NOT_FOUND");
        }
        expect(await prisma.itemStockDisposal.findUniqueOrThrow({ where: { id: rmDocId } })).toMatchObject({ status: "WAITING_APPROVAL", version: 1 });
    });

    test("the FG list never holds an RM document", async () => {
        await insertRmDisposal(disposalCreateScope(CREATOR.id, "RM"), randomUUID());
        await create(qcBody(), CREATOR);

        const res = await get(BASE, await tokenWith([READ_KEY, DISPOSE_KEY]));

        const body = await res.json();
        expect(body.data.items).toHaveLength(1);
        expect(body.data.items[0]).toMatchObject({ total_qty: 4 });
    });

    test("the same key on the FG scope and the RM scope never replays the other document", async () => {
        const key = randomUUID();
        const rmDocId = await insertRmDisposal(disposalCreateScope(CREATOR.id, "RM"), key);

        const result = await create(qcBody({ idempotency_key: key }), CREATOR);

        expect(result.replayed).toBe(false);
        expect(result.document.lines[0]!.item.id).toBe(fgId);
        const docs = await prisma.itemStockDisposal.findMany({ where: { idempotency_key: key } });
        expect(docs).toHaveLength(2);
        expect(docs.find((doc) => doc.id === rmDocId)?.item_type).toBe("RM");
        expect(await balanceAtQc(fgId, "REJECT")).toEqual({ qty: 8, reserved: 4 });
    });

    test("a retry of an FG create on the same key still replays the FG document", async () => {
        const body = qcBody();
        const first = await create(body, CREATOR);

        const second = await create(body, CREATOR);

        expect(second.replayed).toBe(true);
        expect(second.document.slug).toBe(first.document.slug);
        expect(await balanceAtQc(fgId, "REJECT")).toEqual({ qty: 8, reserved: 4 });
    });

    test("the scopes differ by item type and keep the actor", () => {
        expect(disposalCreateScope(CREATOR.id, "FG")).not.toBe(disposalCreateScope(CREATOR.id, "RM"));
        expect(disposalCreateScope(CREATOR.id)).toBe(disposalCreateScope(CREATOR.id, "FG"));
        expect(disposalCreateScope(CREATOR.id, "RM")).not.toBe(disposalCreateScope(APPROVER.id, "RM"));
    });
});

describe("AC64 regression: Q takes no adjust, no Saldo Awal, no transfer, and no GOOD reservation", () => {
    test("an adjust IN at Q answers 400 STOCK_LOCATION_INVALID", async () => {
        await expect(adjust("FG", { item_id: fgId, location_slug: qcSlug, mode: "IN", qty: 1, reason: "Coba", idempotency_key: randomUUID() }, { id: TEST_SUPERADMIN_ID, email: "adjust@test.local" }))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });

        expect(await balanceAtQc(fgId, "GOOD")).toEqual({ qty: 10, reserved: 0 });
    });

    test("the Saldo Awal preview for Q answers 400 STOCK_LOCATION_INVALID", async () => {
        await expect(preview("FG", csvFile(["SKU,QTY", `${FG_SKU},5`]), { location_slug: qcSlug }, "import@test.local"))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });
    });

    test("a transfer draft to Q is refused", async () => {
        const fx = await seedTransferFixture();
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);

        await expect(transferService.create({
            entity_type: "RM", source_warehouse_slug: fx.source.slug, destination_warehouse_slug: qcSlug,
            items: [{ item_id: fx.itemRm.id, qty: 2 }], idempotency_key: randomUUID(),
        }, MAKER)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
    });
});

// L381: the disposal draft takes the Warehouse lock FOR SHARE; an opname start takes it FOR NO KEY UPDATE (count.service.ts).
// The start commits first here, so the draft reads the freeze after its lock wait and answers 409. The held transaction takes the
// same lock as the start and moves a PLANNED opname row of Q to COUNTING. The real start at Q (T12) is the next test: a held FOR SHARE
// does not queue the draft behind a waiting start, so a race with the real start would not be deterministic.
describe("L381: a draft at Q and an opname start at Q serialize on the Warehouse lock", () => {
    test("a real start at Q (S4-2c T12, BR49) freezes the draft that follows: 409 STOCK_WAREHOUSE_FROZEN and no reservation", async () => {
        const opname = await createItemOpnameRow({ warehouseId: qcId, pjId: TEST_SUPERADMIN_ID, status: "PLANNED" });

        await startOpname(opname.slug, systemActor, { all: true });
        const outcome = await create(qcBody(), CREATOR).then(() => ({ ok: true as const }), (error: unknown) => ({ ok: false as const, error }));

        expect((await prisma.stockOpname.findUniqueOrThrow({ where: { id: opname.id } })).status).toBe("COUNTING");
        expect(outcome.ok).toBe(false);
        expect(outcome.ok ? null : outcome.error).toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });
        expect(await balanceAtQc(fgId, "REJECT")).toEqual({ qty: 8, reserved: 0 });
        expect(await disposalsOf(qcSlug)).toHaveLength(0);
    });

    test("a start that holds the lock first freezes the draft: 409 STOCK_WAREHOUSE_FROZEN and no reservation", async () => {
        const opname = await createItemOpnameRow({ warehouseId: qcId, pjId: TEST_SUPERADMIN_ID, status: "PLANNED" });
        const holder = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${qcId} FOR NO KEY UPDATE`;
            await tx.stockOpname.update({ where: { id: opname.id }, data: { status: "COUNTING", started_at: new Date(), started_by_id: TEST_SUPERADMIN_ID } });
        });

        const pending = create(qcBody(), CREATOR).then(() => ({ ok: true as const }), (error: unknown) => ({ ok: false as const, error }));
        await waitForLockWaiters(1);
        await holder.release();
        const outcome = await pending;

        expect(outcome.ok).toBe(false);
        expect(outcome.ok ? null : outcome.error).toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });
        expect(await balanceAtQc(fgId, "REJECT")).toEqual({ qty: 8, reserved: 0 });
        expect(await disposalsOf(qcSlug)).toHaveLength(0);
    });

});
