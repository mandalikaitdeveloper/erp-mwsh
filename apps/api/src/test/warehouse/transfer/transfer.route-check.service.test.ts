import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { transfers } from "../../fixtures/transfer-api.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { actorOf, cleanupTransferFixtures, itemBalance, seedItemStock, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { setMainWarehouse } from "../../fixtures/main-warehouse.js";
import { type TransferActor } from "../../../modules/application/warehouse/transfer/internal/transfer.shared.js";
import { ResponseStockTransferWarehouseOptionSchema, type RequestStockTransferDTO } from "../../../modules/application/warehouse/transfer/transfer.schema.js";

// Supply route check (transfer README BR34, BR35): AC52-AC55, AB14, supply AB3. A is the source, B and C are supplied from A,
// D has no relation. The documents are ITEM documents (BR49); an edit is a PUT of the full create request.
const P = PERMISSIONS.warehouse;
const TRANSFER_KEYS = [P.transferRead, P.transferWrite, P.transferPrepare, P.transferApproveSend, P.transferSend, P.transferReceive, P.transferApproveReceive, P.transferApproveLoss];
const ROUTE_INVALID = { statusCode: 400, code: "STOCK_TRANSFER_ROUTE_INVALID", message: "Gudang tujuan tidak dipasok dari gudang asal" };

let fx: TransferFixture;
let c: { id: string; slug: string };
let d: { id: string; slug: string };
let transit: { id: string };
const holder = (n: number, perms: string[]): TransferActor => actorOf(`eeeeeeee-0000-0000-0000-0000000000${String(n).padStart(2, "0")}`, `route-${n}@test.local`, perms);
const all = (n: number) => holder(n, [...TRANSFER_KEYS, P.read]);

beforeEach(async () => {
    await cleanupTransferFixtures();
    await resetTransferPolicy();
    transit = await ensureSystemWarehouse();
    fx = await seedTransferFixture();
    const tag = fx.source.slug.slice(-8);
    c = await prisma.warehouse.create({ data: { slug: `trf-t-c-${tag}`, name: `TRF-T C ${tag}`, type: ["RAW_MATERIAL"] }, select: { id: true, slug: true } });
    d = await prisma.warehouse.create({ data: { slug: `trf-t-d-${tag}`, name: `TRF-T D ${tag}`, type: ["RAW_MATERIAL"] }, select: { id: true, slug: true } });
    await prisma.warehouseSupply.create({ data: { warehouse_id: c.id, supplier_warehouse_id: fx.source.id } });
    await seedItemStock(fx.itemRm, "RM", fx.source.id, 100);
});
afterEach(async () => { await cleanupTransferFixtures(); await resetTransferPolicy(); });

const key = () => crypto.randomUUID();
const draft = (destination: string, over: Partial<RequestStockTransferDTO> = {}): RequestStockTransferDTO => ({
    entity_type: "RM", source_warehouse_slug: fx.source.slug, destination_warehouse_slug: destination,
    items: [{ item_id: fx.itemRm.id, qty: 40 }], idempotency_key: key(), ...over,
});
const count = () => prisma.stockTransfer.count({ where: { source_warehouse: { slug: { startsWith: "trf-t-" } } } });
const removeRoute = (destinationId: string) => prisma.warehouseSupply.deleteMany({ where: { warehouse_id: destinationId, supplier_warehouse_id: fx.source.id } });
const act = (over: { expected_version?: number } = {}) => ({ idempotency_key: key(), ...over });
// PUT takes the full create request with expected_version (contract hand-off (a)).
const editBody = (destination: string, version: number, over: Partial<RequestStockTransferDTO> = {}): RequestStockTransferDTO => ({ ...draft(destination, over), expected_version: version });

describe("route check on create and edit (BR34, AC52, AB14)", () => {
    test("AC52: a create from A to D answers 400 STOCK_TRANSFER_ROUTE_INVALID and stores nothing, A to B is created", async () => {
        const maker = all(1);

        await expect(transfers.create(draft(d.slug), maker)).rejects.toMatchObject(ROUTE_INVALID);
        expect(await count()).toBe(0);
        expect((await transfers.create(draft(fx.destination.slug), maker)).status).toBe("DRAFT");
        expect((await transfers.create(draft(c.slug), maker)).status).toBe("DRAFT");
    });

    test("AC52: an edit of A to B into A to D answers the same 400 and keeps B", async () => {
        const created = await transfers.create(draft(fx.destination.slug), all(1));

        await expect(transfers.edit(created.slug, editBody(d.slug, created.version), all(1)))
            .rejects.toMatchObject(ROUTE_INVALID);

        const kept = await transfers.detail(created.slug, all(1));
        expect(kept.destination_warehouse.slug).toBe(fx.destination.slug);
        expect(kept.version).toBe(created.version);
        const moved = await transfers.edit(created.slug, editBody(c.slug, created.version), all(1));
        expect(moved.destination_warehouse.slug).toBe(c.slug);
    });

    test("AB14: the relation is read in the direction destination supplied from source, never the reverse", async () => {
        // B is supplied from A; a transfer from B to A is not on a route.
        await expect(transfers.create({ ...draft(fx.source.slug), source_warehouse_slug: fx.destination.slug }, all(1))).rejects.toMatchObject(ROUTE_INVALID);
        expect(await count()).toBe(0);
    });

    test("an edit that changes only the notes of a draft whose relation is gone answers 400", async () => {
        const created = await transfers.create(draft(fx.destination.slug), all(1));
        await removeRoute(fx.destination.id);

        await expect(transfers.edit(created.slug, editBody(fx.destination.slug, created.version, { notes: "x" }), all(1))).rejects.toMatchObject(ROUTE_INVALID);
    });
});

describe("route check on submit (BR34, AC53)", () => {
    test("AC53: after the relation is removed, the submit of a draft answers 400, and a transfer already submitted goes on", async () => {
        const t4 = await transfers.create(draft(fx.destination.slug, { items: [{ item_id: fx.itemRm.id, qty: 5 }] }), all(1));
        const t1 = await transfers.create(draft(fx.destination.slug), all(1));
        const packing = await transfers.submit(t1.slug, act({ expected_version: t1.version }), all(1));

        await removeRoute(fx.destination.id);

        await expect(transfers.submit(t4.slug, act({ expected_version: t4.version }), all(1))).rejects.toMatchObject(ROUTE_INVALID);
        expect((await transfers.detail(t4.slug, all(1))).status).toBe("DRAFT");

        const lineIds = (packing.items ?? []).map((item) => item.id);
        const prepared = await transfers.prepare(packing.slug, { items: lineIds.map((id) => ({ line_id: id, prepared_qty: 35 })), expected_version: packing.version, idempotency_key: key() }, all(2));
        const pending = await transfers.requestSend(prepared.slug, act({ expected_version: prepared.version }), all(2));
        const ready = await transfers.approveSend(pending.slug, act({ expected_version: pending.version }), all(3));
        const sent = await transfers.send(ready.slug, act({ expected_version: ready.version }), all(4));

        expect(sent.status).toBe("IN_TRANSIT");
        expect((await itemBalance(fx.itemRm.id, fx.source.id)).qty).toBe(65);
        expect((await itemBalance(fx.itemRm.id, transit.id)).qty).toBe(35);
    });

    test("the submit now locks the Warehouses and checks BR3: a trashed destination answers 400", async () => {
        const created = await transfers.create(draft(fx.destination.slug), all(1));
        await prisma.warehouse.update({ where: { id: fx.destination.id }, data: { deleted_at: new Date() } });

        await expect(transfers.submit(created.slug, act({ expected_version: created.version }), all(1)))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
        expect((await transfers.detail(created.slug, all(1))).status).toBe("DRAFT");
    });
});

describe("held-lock races of a relation removal (supply AB3, D14)", () => {
    // The removal holds FOR UPDATE on both Warehouses and deletes the row; it commits when the lock is released.
    const holdRemoval = () => holdLock(async (tx) => {
        await tx.$queryRaw`SELECT id FROM warehouses WHERE id IN (${fx.source.id}, ${fx.destination.id}) ORDER BY id FOR UPDATE`;
        await tx.warehouseSupply.deleteMany({ where: { warehouse_id: fx.destination.id, supplier_warehouse_id: fx.source.id } });
    });
    const settle = <T>(promise: Promise<T>) => promise.then((value) => ({ ok: true as const, value }), (reason: unknown) => ({ ok: false as const, reason }));

    test("a create that waits for the removal sees it and answers 400, with no document", async () => {
        const removal = await holdRemoval();

        const create = settle(transfers.create(draft(fx.destination.slug), all(1)));
        await waitForLockWaiters(1);
        await removal.release();
        const outcome = await create;

        expect(!outcome.ok && outcome.reason).toMatchObject(ROUTE_INVALID);
        expect(await count()).toBe(0);
    });

    test("a submit that waits for the removal sees it and answers 400, the draft stays", async () => {
        const created = await transfers.create(draft(fx.destination.slug), all(1));
        const removal = await holdRemoval();

        const submit = settle(transfers.submit(created.slug, act({ expected_version: created.version }), all(1)));
        await waitForLockWaiters(1);
        await removal.release();
        const outcome = await submit;

        expect(!outcome.ok && outcome.reason).toMatchObject(ROUTE_INVALID);
        expect((await transfers.detail(created.slug, all(1))).status).toBe("DRAFT");
    });
});

describe("a main Warehouse as the destination (supply BR12, AC22)", () => {
    // H is the main FG Warehouse (the FG source of the fixture): it supplies R and has no "Dipasok dari" row, so no GOOD route ends at H.
    // The REVERSE route of a REJECT-only document (H supplies R, so R may send REJECT back to H) stays open (item-stock BR71).
    // REJECT is a condition of FG items only, so the holder is the FG pair.
    test("AC22: a REJECT transfer from R into the holder H passes, a GOOD transfer from R into H answers 400", async () => {
        const holderFg = fx.fgWarehouses.source;
        const receiver = fx.fgWarehouses.destination;
        await setMainWarehouse("FINISH_GOODS", holderFg.id);
        await seedItemStock(fx.itemFg, "FG", receiver.id, 20, "REJECT");
        await seedItemStock(fx.itemFg, "FG", receiver.id, 20, "GOOD");
        const maker = all(1);
        const fromReceiver = (condition: "GOOD" | "REJECT") => draft(holderFg.slug, {
            entity_type: "FG",
            source_warehouse_slug: receiver.slug,
            items: [{ item_id: fx.itemFg.id, qty: 5, stock_condition: condition }],
        });

        await expect(transfers.create(fromReceiver("GOOD"), maker)).rejects.toMatchObject(ROUTE_INVALID);
        const reject = await transfers.create(fromReceiver("REJECT"), maker);
        expect(reject.status).toBe("DRAFT");
        expect(reject.destination_warehouse.slug).toBe(holderFg.slug);
        // No GOOD route ends at the holder from any other Warehouse: a holder has no "Dipasok dari" row.
        expect(await prisma.warehouseSupply.count({ where: { warehouse_id: holderFg.id } })).toBe(0);
    });
});

describe("Warehouse options by purpose (BR35, AC54, AC55, A22)", () => {
    const names = (rows: Array<{ slug: string }>) => rows.map((row) => row.slug);
    const readOnly = (n: number, slug: string) => holder(n, [P.transferWrite, `warehouse:read:${slug}`]);

    test("filter and source: the Warehouses of the scope, STANDARD, not trashed, one shape", async () => {
        const qc = await ensureQcWarehouse();
        await prisma.warehouse.update({ where: { id: d.id }, data: { deleted_at: new Date() } });

        for (const purpose of ["filter", "source"] as const) {
            const rows = await transfers.warehouseOptions({ purpose }, all(1));
            expect(rows.every((row) => ResponseStockTransferWarehouseOptionSchema.safeParse(row).success)).toBe(true);
            expect(names(rows)).toEqual(expect.arrayContaining([fx.source.slug, fx.destination.slug, c.slug]));
            expect(names(rows)).not.toContain(qc.slug);
            expect(names(rows)).not.toContain(d.slug);
            expect(names(rows)).not.toContain("dalam-perjalanan");
        }
        const scopedRows = await transfers.warehouseOptions({ purpose: "source" }, readOnly(2, fx.destination.slug));
        expect(names(scopedRows)).toEqual([fx.destination.slug]);
    });

    test("AC54: the destination options of A are B and C, sorted by name; of D they are empty", async () => {
        const maker = all(1);

        const forA = await transfers.warehouseOptions({ purpose: "destination", source_warehouse: fx.source.slug }, maker);
        // "TRF-T C ..." sorts before "TRF-T dst ...".
        expect(names(forA)).toEqual([c.slug, fx.destination.slug]);
        expect(forA.every((row) => ResponseStockTransferWarehouseOptionSchema.safeParse(row).success)).toBe(true);
        expect(await transfers.warehouseOptions({ purpose: "destination", source_warehouse: d.slug }, maker)).toEqual([]);
    });

    test("AC55: a source outside the scope, a trashed source, and an unknown source give an empty list", async () => {
        const rb = readOnly(2, fx.destination.slug);

        expect(await transfers.warehouseOptions({ purpose: "destination", source_warehouse: fx.source.slug }, rb)).toEqual([]);
        expect(names(await transfers.warehouseOptions({ purpose: "source" }, rb))).toEqual([fx.destination.slug]);
        expect(await transfers.warehouseOptions({ purpose: "destination", source_warehouse: "tidak-ada" }, all(1))).toEqual([]);
        await prisma.warehouse.update({ where: { id: fx.source.id }, data: { deleted_at: new Date() } });
        expect(await transfers.warehouseOptions({ purpose: "destination", source_warehouse: fx.source.slug }, all(1))).toEqual([]);
    });

    test("a destination that is trashed or not STANDARD is left out", async () => {
        await prisma.warehouse.update({ where: { id: c.id }, data: { deleted_at: new Date() } });

        const rows = await transfers.warehouseOptions({ purpose: "destination", source_warehouse: fx.source.slug }, all(1));

        expect(names(rows)).toEqual([fx.destination.slug]);
    });
});
