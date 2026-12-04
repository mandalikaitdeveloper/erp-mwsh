import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { transfers, rawTransfers } from "../../fixtures/transfer-api.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { actorOf, cleanupTransferFixtures, newLegacyTransfer, seedItemStock, seedRmStock, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";
import { serverPeriod, type TransferActor } from "../../../modules/application/warehouse/transfer/internal/transfer.shared.js";
import type { ResponseStockTransferDTO } from "../../../modules/application/warehouse/transfer/transfer.schema.js";

// Warehouse scope per side of each transfer action (docs/modules/warehouse/transfer, BR28-BR31, BR32):
// AC41-AC48, AB11-AB13, AB16. A is the source, B the destination of T1; T2 goes from A to C; D has no route.
// T1 and T2 are LEGACY documents (the API creates ITEM documents only, BR49), so the scope matrix runs on the old ledger (A30).
// The create, item options, and edit cases use ITEM documents.
const P = PERMISSIONS.warehouse;
const TRANSFER_KEYS = [P.transferRead, P.transferWrite, P.transferPrepare, P.transferApproveSend, P.transferSend, P.transferReceive, P.transferApproveReceive, P.transferApproveLoss];
const FORBIDDEN = { statusCode: 403, code: "STOCK_TRANSFER_SCOPE_FORBIDDEN" };
const NOT_FOUND = { statusCode: 404, code: "NOT_FOUND" };

let fx: TransferFixture;
let c: { id: string; slug: string };
let d: { id: string; slug: string };
let transit: { id: string };

// Actors by id. Ids differ where an actor rule (BR6, BR13, BR17) needs another account.
const holder = (n: number, perms: string[]): TransferActor => actorOf(`cccccccc-0000-0000-0000-0000000000${String(n).padStart(2, "0")}`, `scope-${n}@test.local`, perms);
let ra: TransferActor; // read:A
let rb: TransferActor; // read:B
let rb2: TransferActor; // read:B, another account
let rd: TransferActor; // read:D
let rn: TransferActor; // transfer keys, no Warehouse key
const all = (n: number): TransferActor => holder(n, [...TRANSFER_KEYS, P.read]);
const scoped = (n: number, slug: string): TransferActor => holder(n, [...TRANSFER_KEYS, `warehouse:read:${slug}`]);

beforeEach(async () => {
    await cleanupTransferFixtures();
    await resetTransferPolicy();
    transit = await ensureSystemWarehouse();
    fx = await seedTransferFixture();
    c = await prisma.warehouse.create({ data: { slug: `trf-t-c-${fx.source.slug.slice(-8)}`, name: "TRF-T C", type: ["RAW_MATERIAL"] }, select: { id: true, slug: true } });
    d = await prisma.warehouse.create({ data: { slug: `trf-t-d-${fx.source.slug.slice(-8)}`, name: "TRF-T D", type: ["RAW_MATERIAL"] }, select: { id: true, slug: true } });
    await prisma.warehouseSupply.create({ data: { warehouse_id: c.id, supplier_warehouse_id: fx.source.id } });
    ra = scoped(1, fx.source.slug);
    rb = scoped(2, fx.destination.slug);
    rb2 = scoped(3, fx.destination.slug);
    rd = scoped(4, d.slug);
    rn = holder(5, TRANSFER_KEYS);
});
afterEach(async () => { await cleanupTransferFixtures(); await resetTransferPolicy(); });

const key = () => crypto.randomUUID();
const act = (over: { expected_version?: number; reason?: string } = {}) => ({ idempotency_key: key(), ...over });
const period = () => serverPeriod().period;
async function rmStock(locationId: string): Promise<number> {
    const row = await prisma.rMStock.findFirst({ where: { rm_id: fx.rm.id, location_id: locationId, stock_condition: "GOOD", period_month: period() } });
    return row ? Number(row.qty) : 0;
}
const rowOf = (slug: string) => prisma.stockTransfer.findUniqueOrThrow({ where: { slug }, select: { status: true, version: true, _count: { select: { events: true } } } });
// A create request of an ITEM document (BR49).
const draftBody = (destination: string, over: { qty?: number } = {}) => ({
    entity_type: "RM" as const, source_warehouse_slug: fx.source.slug, destination_warehouse_slug: destination,
    items: [{ item_id: fx.itemRm.id, qty: over.qty ?? 40 }], idempotency_key: key(),
});

/** A LEGACY draft of the RM, written by the fixture, read through the detail. */
async function legacyDraft(destination: { id: string }, qty: number): Promise<ResponseStockTransferDTO> {
    const created = await newLegacyTransfer({ entity_type: "RM", source: fx.source, destination, actor: all(10), lines: [{ item_id: fx.rm.id, qty }] });
    return transfers.detail(created.slug, all(10));
}

/** T1: A to B, 40 requested. A holds 100. Created by an all-Warehouse maker. */
async function draftT1(): Promise<ResponseStockTransferDTO> {
    await seedRmStock(fx.rm.id, fx.source.id, 100);
    return legacyDraft(fx.destination, 40);
}
async function packingT1(): Promise<ResponseStockTransferDTO> {
    const t = await draftT1();
    return transfers.submit(t.slug, act({ expected_version: t.version }), all(10));
}
const lineIds = (t: ResponseStockTransferDTO) => (t.items ?? []).map((item) => item.id);

/** T1 with 35 prepared and waiting for the send approval. */
async function pendingT1(): Promise<ResponseStockTransferDTO> {
    const t = await packingT1();
    const prepared = await transfers.prepare(t.slug, { items: lineIds(t).map((id) => ({ line_id: id, prepared_qty: 35 })), expected_version: t.version, idempotency_key: key() }, all(11));
    return transfers.requestSend(prepared.slug, act({ expected_version: prepared.version }), all(11));
}
async function readyT1(): Promise<ResponseStockTransferDTO> {
    const pending = await pendingT1();
    return transfers.approveSend(pending.slug, act({ expected_version: pending.version }), all(12));
}
/** T1 sent: A 65, in transit 35. The receive switch is off, so a saved receipt posts at once. */
async function sentT1(): Promise<ResponseStockTransferDTO> {
    await prisma.stockTransferApprovalPolicy.update({ where: { id: 1 }, data: { receive_approval_enabled: false } });
    const ready = await readyT1();
    return transfers.send(ready.slug, act({ expected_version: ready.version }), all(13));
}

describe("create and item options: the source in scope (BR29, A17)", () => {
    test("AC41: RB cannot create from A, RA can; the item options of A answer 400 for RB", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 100);

        await expect(transfers.create(draftBody(fx.destination.slug), rb)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID", message: "Gudang tidak ditemukan" });
        expect(await prisma.stockTransfer.count({ where: { source_warehouse: { slug: { startsWith: "trf-t-" } } } })).toBe(0);
        await expect(transfers.itemOptions({ source_warehouse_slug: fx.source.slug, entity_type: "RM", take: 25 }, rb)).rejects.toMatchObject({ statusCode: 400, message: "Gudang asal tidak ditemukan" });

        const created = await transfers.create(draftBody(fx.destination.slug), ra);
        expect(created.status).toBe("DRAFT");
        expect((await transfers.itemOptions({ source_warehouse_slug: fx.source.slug, entity_type: "RM", take: 25 }, ra)).map((item) => item.sku)).toEqual([fx.itemRm.sku]);
    });

    test("AC48: an actor with transfer keys and no Warehouse key reads nothing and creates nothing", async () => {
        const t1 = await draftT1();

        const list = await transfers.list({ page: 1, take: 20, sortBy: "created_at", sortOrder: "desc" }, rn);
        expect(list.items).toEqual([]);
        expect(list.total).toBe(0);
        await expect(transfers.detail(t1.slug, rn)).rejects.toMatchObject(NOT_FOUND);
        await expect(transfers.create(draftBody(fx.destination.slug), rn)).rejects.toMatchObject({ statusCode: 400, message: "Gudang tidak ditemukan" });
    });
});

describe("side matrix of the writes (BR29, BR30; AC42-AC46, AB12)", () => {
    test("AC42: RB cannot send T1, RA can", async () => {
        const ready = await readyT1();

        await expect(transfers.send(ready.slug, act({ expected_version: ready.version }), rb)).rejects.toMatchObject(FORBIDDEN);
        expect(await rmStock(fx.source.id)).toBe(100);

        await transfers.send(ready.slug, act({ expected_version: ready.version }), ra);
        expect(await rmStock(fx.source.id)).toBe(65);
        expect(await rmStock(transit.id)).toBe(35);
    });

    test("AC43: RB cannot approve, reject, or cancel T1 while it waits for the send approval", async () => {
        const pending = await pendingT1();
        const before = await rowOf(pending.slug);

        await expect(transfers.approveSend(pending.slug, act({ expected_version: pending.version }), rb)).rejects.toMatchObject(FORBIDDEN);
        await expect(transfers.rejectSend(pending.slug, act({ expected_version: pending.version, reason: "salah" }), rb)).rejects.toMatchObject(FORBIDDEN);
        await expect(transfers.cancel(pending.slug, act({ expected_version: pending.version, reason: "salah" }), rb)).rejects.toMatchObject(FORBIDDEN);

        expect(await rowOf(pending.slug)).toEqual(before);
    });

    test("AC44: RA cannot save a receipt check of T1, RB can", async () => {
        const sent = await sentT1();
        const receipt = { items: [{ line_id: lineIds(sent)[0]!, qty: 30 }], expected_version: sent.version, idempotency_key: key() };

        await expect(transfers.saveReceipt(sent.slug, receipt, ra)).rejects.toMatchObject(FORBIDDEN);
        expect(await rmStock(fx.destination.id)).toBe(0);

        await transfers.saveReceipt(sent.slug, receipt, rb);
        expect(await rmStock(fx.destination.id)).toBe(30);
        expect(await rmStock(transit.id)).toBe(5);
    });

    test("AC45: RA cannot approve a loss recorded by RB, another RB actor can", async () => {
        const sent = await sentT1();
        const received = await transfers.saveReceipt(sent.slug, { items: [{ line_id: lineIds(sent)[0]!, qty: 30 }], expected_version: sent.version, idempotency_key: key() }, rb);
        const recorded = await transfers.recordResolution(received.slug, { line_id: lineIds(sent)[0]!, kind: "LOSS", qty: 1, reason: "rusak", expected_version: received.version, idempotency_key: key() }, rb);
        const loss = recorded.resolutions?.[0]?.id ?? "";

        await expect(transfers.approveLoss(recorded.slug, loss, act({ expected_version: recorded.version }), ra)).rejects.toMatchObject(FORBIDDEN);
        expect(await rmStock(transit.id)).toBe(5);

        await transfers.approveLoss(recorded.slug, loss, act({ expected_version: recorded.version }), rb2);
        expect(await rmStock(transit.id)).toBe(4);
    });

    test("AC46: RA cannot record a return and RB cannot confirm it; RB records and RA confirms", async () => {
        const sent = await sentT1();
        const received = await transfers.saveReceipt(sent.slug, { items: [{ line_id: lineIds(sent)[0]!, qty: 30 }], expected_version: sent.version, idempotency_key: key() }, rb);
        const record = (actor: TransferActor) => transfers.recordResolution(received.slug, { line_id: lineIds(sent)[0]!, kind: "RETURN", qty: 2, reason: "salah kirim", expected_version: received.version, idempotency_key: key() }, actor);

        await expect(record(ra)).rejects.toMatchObject(FORBIDDEN);
        const recorded = await record(rb);
        const ret = recorded.resolutions?.[0]?.id ?? "";

        await expect(transfers.confirmReturn(recorded.slug, ret, act({ expected_version: recorded.version }), rb)).rejects.toMatchObject(FORBIDDEN);
        await transfers.confirmReturn(recorded.slug, ret, act({ expected_version: recorded.version }), ra);
        expect(await rmStock(fx.source.id)).toBe(67);
        expect(await rmStock(transit.id)).toBe(3);
    });

    test("AB12: every write answers 403 on the other side and 404 when neither side is readable, with no change", async () => {
        const t1 = await draftT1();
        const before = await rowOf(t1.slug);
        const id = crypto.randomUUID();
        const line = lineIds(t1)[0]!;
        // A stale version never mutates, so the own-side calls prove the scope pass without a change.
        const v = (over: { reason?: string } = {}) => ({ idempotency_key: key(), expected_version: t1.version + 99, ...over });
        const sourceSide: Array<[string, (actor: TransferActor) => Promise<unknown>]> = [
            ["edit", (a) => rawTransfers.edit(t1.slug, { entity_type: "RM", source_warehouse_slug: fx.source.slug, destination_warehouse_slug: fx.destination.slug, items: [{ item_id: fx.itemRm.id, qty: 1 }], notes: "x", ...v() }, a)],
            ["submit", (a) => rawTransfers.submit(t1.slug, v(), a)],
            ["cancel", (a) => rawTransfers.cancel(t1.slug, v({ reason: "salah" }), a)],
            ["prepare", (a) => rawTransfers.prepare(t1.slug, { items: [{ line_id: line, prepared_qty: 1 }], ...v() }, a)],
            ["requestSend", (a) => rawTransfers.requestSend(t1.slug, v(), a)],
            ["approveSend", (a) => rawTransfers.approveSend(t1.slug, v(), a)],
            ["rejectSend", (a) => rawTransfers.rejectSend(t1.slug, v({ reason: "salah" }), a)],
            ["send", (a) => rawTransfers.send(t1.slug, v(), a)],
            ["confirmReturn", (a) => rawTransfers.confirmReturn(t1.slug, id, v(), a)],
        ];
        const destinationSide: Array<[string, (actor: TransferActor) => Promise<unknown>]> = [
            ["saveReceipt", (a) => rawTransfers.saveReceipt(t1.slug, { items: [{ line_id: line, qty: 1 }], ...v() }, a)],
            ["approveReceipt", (a) => rawTransfers.approveReceipt(t1.slug, id, v(), a)],
            ["rejectReceipt", (a) => rawTransfers.rejectReceipt(t1.slug, id, v({ reason: "salah" }), a)],
            ["recordResolution", (a) => rawTransfers.recordResolution(t1.slug, { line_id: line, kind: "LOSS", qty: 1, reason: "rusak", ...v() }, a)],
            ["approveLoss", (a) => rawTransfers.approveLoss(t1.slug, id, v(), a)],
            ["rejectLoss", (a) => rawTransfers.rejectLoss(t1.slug, id, v({ reason: "salah" }), a)],
            ["cancelResolution", (a) => rawTransfers.cancelResolution(t1.slug, id, v(), a)],
        ];
        // The scope check comes before the version check, so 403 or 404 proves the order.
        const stale = (call: (actor: TransferActor) => Promise<unknown>) => (actor: TransferActor) =>
            call(actor).then(() => null, (error: { statusCode?: number; code?: string }) => error);

        for (const [name, call] of sourceSide) {
            expect([name, await stale(call)(rb)]).toEqual([name, expect.objectContaining(FORBIDDEN)]);
            expect([name, await stale(call)(rd)]).toEqual([name, expect.objectContaining(NOT_FOUND)]);
            expect([name, (await stale(call)(ra))?.code]).not.toEqual([name, "STOCK_TRANSFER_SCOPE_FORBIDDEN"]);
        }
        for (const [name, call] of destinationSide) {
            expect([name, await stale(call)(ra)]).toEqual([name, expect.objectContaining(FORBIDDEN)]);
            expect([name, await stale(call)(rd)]).toEqual([name, expect.objectContaining(NOT_FOUND)]);
            expect([name, (await stale(call)(rb))?.code]).not.toEqual([name, "STOCK_TRANSFER_SCOPE_FORBIDDEN"]);
        }
        // A holder of a transfer key and no Warehouse key reaches nothing.
        expect(await stale(sourceSide[1]![1])(rn)).toMatchObject(NOT_FOUND);
        expect(await rowOf(t1.slug)).toEqual(before);
    });

    test("an edit that names a source outside the scope answers 400, a system position and read-all pass", async () => {
        // PUT takes the full create request and only ITEM documents (contract hand-off (a), (f)).
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 100);
        const t1 = await transfers.create(draftBody(fx.destination.slug), all(10));
        const other = await prisma.warehouse.create({ data: { slug: `trf-t-e-${fx.source.slug.slice(-8)}`, name: "TRF-T E", type: ["RAW_MATERIAL"] }, select: { id: true, slug: true } });
        await prisma.warehouseSupply.create({ data: { warehouse_id: fx.destination.id, supplier_warehouse_id: other.id } });
        await seedItemStock(fx.itemRm, "RM", other.id, 100);
        const toOther = { ...draftBody(fx.destination.slug), source_warehouse_slug: other.slug, expected_version: t1.version };

        await expect(transfers.edit(t1.slug, { ...toOther, idempotency_key: key() }, ra))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID", message: "Gudang tidak ditemukan" });
        const system: TransferActor = { ...actorOf("cccccccc-0000-0000-0000-000000000090", "sys@test.local", []), is_system: true };
        const edited = await transfers.edit(t1.slug, { ...toOther, idempotency_key: key() }, system);
        expect(edited.source_warehouse.slug).toBe(other.slug);
    });
});

describe("reads: list, counts, detail, print (BR31; AC47, AB11, AB13)", () => {
    async function twoTransfers(): Promise<{ t1: ResponseStockTransferDTO; t2: ResponseStockTransferDTO }> {
        const t1 = await draftT1();
        const t2 = await legacyDraft(c, 5);
        return { t1, t2 };
    }
    const query = (over: Record<string, unknown> = {}) => ({ page: 1, take: 20, sortBy: "created_at" as const, sortOrder: "desc" as const, ...over });

    test("AC47: RB lists T1 only with its own total and counts, RA lists both, RB with destination c lists nothing", async () => {
        const { t1, t2 } = await twoTransfers();

        const forB = await transfers.list(query(), rb);
        expect(forB.items.map((item) => item.slug)).toEqual([t1.slug]);
        expect(forB.total).toBe(1);
        expect(forB.group_counts.draft).toBe(1);
        const forA = await transfers.list(query(), ra);
        expect(forA.items.map((item) => item.slug).sort()).toEqual([t1.slug, t2.slug].sort());
        expect(forA.group_counts.draft).toBe(2);
        const filtered = await transfers.list(query({ destination_warehouse: c.slug }), rb);
        expect(filtered.items).toEqual([]);
        expect(filtered.total).toBe(0);
        expect(filtered.group_counts.draft).toBe(0);
    });

    test("AB13: no filter widens the scope of RB", async () => {
        const { t1, t2 } = await twoTransfers();
        const slugs = async (over: Record<string, unknown>) => (await transfers.list(query(over), rb)).items.map((item) => item.slug);

        expect(await slugs({ source_warehouse: fx.source.slug })).toEqual([t1.slug]);
        expect(await slugs({ destination_warehouse: c.slug })).toEqual([]);
        expect(await slugs({ search: t2.document_number })).toEqual([]);
        expect(await slugs({ search: t1.document_number })).toEqual([t1.slug]);
        expect(await slugs({ status_group: "draft" })).toEqual([t1.slug]);
        expect(await slugs({ entity_type: "RM", status_group: "draft", sortBy: "document_number", sortOrder: "asc" })).toEqual([t1.slug]);
        const counts = (await transfers.list(query({ search: t2.document_number }), rb)).group_counts;
        expect(Object.values(counts).reduce((sum, n) => sum + n, 0)).toBe(0);
    });

    test("AB11: the detail and every printout of T2 answer 404 for RB, as a missing slug", async () => {
        const { t1, t2 } = await twoTransfers();

        await expect(transfers.detail(t2.slug, rb)).rejects.toMatchObject(NOT_FOUND);
        for (const kind of ["PACKING_LIST", "DELIVERY_NOTE", "RECEIPT_PROOF", "DIFFERENCE_REPORT"] as const) {
            await expect(transfers.printData(t2.slug, { kind, receipt: crypto.randomUUID() }, rb)).rejects.toMatchObject(NOT_FOUND);
        }
        await expect(transfers.detail("tidak-ada", rb)).rejects.toMatchObject(NOT_FOUND);
        expect((await transfers.detail(t1.slug, rb)).slug).toBe(t1.slug);
        expect((await transfers.detail(t2.slug, ra)).slug).toBe(t2.slug);
        // A readable transfer reaches its printout check (409 for a draft), not the scope answer.
        await expect(transfers.printData(t1.slug, { kind: "PACKING_LIST" }, rb)).rejects.toMatchObject({ statusCode: 409 });
    });

    test("a system position and a holder of warehouse:read see every transfer", async () => {
        const { t1, t2 } = await twoTransfers();
        const system: TransferActor = { ...actorOf("cccccccc-0000-0000-0000-000000000091", "sys@test.local", []), is_system: true };

        for (const actor of [system, all(20)]) {
            const list = await transfers.list(query(), actor);
            expect(list.items.map((item) => item.slug).sort()).toEqual([t1.slug, t2.slug].sort());
        }
        expect((await transfers.detail(t2.slug, system)).slug).toBe(t2.slug);
    });
});

describe("replay after scope loss (AB16)", () => {
    test("the scope check runs before the replay check", async () => {
        const ready = await readyT1();
        const input = act({ expected_version: ready.version });
        await transfers.send(ready.slug, input, ra);

        const lostSource: TransferActor = { ...ra, perms: [...TRANSFER_KEYS, `warehouse:read:${fx.destination.slug}`] };
        const lostAll: TransferActor = { ...ra, perms: TRANSFER_KEYS };

        await expect(rawTransfers.send(ready.slug, input, lostSource)).rejects.toMatchObject(FORBIDDEN);
        await expect(rawTransfers.send(ready.slug, input, lostAll)).rejects.toMatchObject(NOT_FOUND);
        const replayed = await rawTransfers.send(ready.slug, input, ra);
        expect(replayed.replayed).toBe(true);
    });
});
