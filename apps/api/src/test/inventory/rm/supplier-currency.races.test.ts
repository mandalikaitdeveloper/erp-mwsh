import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import * as rmService from "../../../modules/application/inventory/rm/rm.service.js";
import { bulkUpsertSupplierMaterials } from "../../../modules/application/inventory/rm/import/bulk/bulk.upsert.js";
import type { RMImportPreviewRow } from "../../../modules/application/inventory/rm/import/import.schema.js";
import { updateItem } from "../../../modules/application/item/item.service.js";
import { createDraft } from "../../../modules/application/purchase/po/po.service.js";
import { amendPurchaseOrder } from "../../../modules/application/purchase/po/amend/amend.service.js";
import { approveAndClearChoices, completeDraftForGate, submitCompleteDraft, submitPurchaseOrderData } from "../../purchase/po/po-gate.fixture.js";
import { poItemFixture, type PoItemRef } from "../../purchase/po/po-item.fixture.js";
import type { RequestUser } from "../../../types/index.js";

// flow.md → Lock order: one held-lock test per row of the race table, in both lock orders (AB5, D14).
const ACTOR = "rm-currency-race@test.local";
const SUPPLIER = { code: "RM-RACE-SUP", slug: "rm-race-supplier" };
const RM = { id: "rm-race-cur-001", slug: "rm-race-cur-001", barcode: "RM-RACE-CUR-1" };
const fixture = poItemFixture("RMRACE-");
const FFO_SUPPLIER_SLUG = "rm-race-ffo-supplier";
const system: RequestUser = { id: "rm-race-system", role: "superadmin", perms: [], is_system: true, email: ACTOR };
const today = new Date();
const poDate = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 11));
let supplierId = 0;
let warehouseId = "";
let item: PoItemRef;

async function cleanup() {
    const po = { supplier: { slug: SUPPLIER.slug } };
    await prisma.purchaseOrderChange.deleteMany({ where: { po } });
    await prisma.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order: po } } });
    await prisma.purchaseApproval.deleteMany({ where: { purchase_order: po } });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po } });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po } });
    await prisma.purchaseOrder.deleteMany({ where: po });
    await fixture.cleanup();
    await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: RM.id } });
    await prisma.rawMaterial.deleteMany({ where: { id: RM.id } });
    await prisma.supplier.deleteMany({ where: { slug: { in: [SUPPLIER.slug, FFO_SUPPLIER_SLUG] } } });
    if (warehouseId) { await prisma.warehouse.deleteMany({ where: { id: warehouseId } }); warehouseId = ""; }
}

beforeEach(async () => {
    await cleanup();
    supplierId = (await prisma.supplier.create({ data: { ...SUPPLIER, name: "RM Race Supplier", source: "LOCAL", currency: "IDR", updated_by: ACTOR } })).id;
    await prisma.rawMaterial.create({ data: { ...RM, name: "RM Race Currency", is_others: false, updated_by: ACTOR } });
    item = await fixture.createItem("RMRACE-ITEM");
    warehouseId = (await prisma.warehouse.create({ data: { slug: `rm-race-wh-${Date.now()}`, name: "RM Race WH", type: ["RAW_MATERIAL"], updated_by: ACTOR } })).id;
});
afterEach(cleanup);

async function lockWaiters(): Promise<number> {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    return row?.waiting ?? 0;
}

async function waitForWaiters(count: number): Promise<void> {
    for (let attempt = 0; attempt < 250; attempt += 1) {
        if (await lockWaiters() >= count) return;
        await Bun.sleep(20);
    }
    throw new Error("race setup timed out");
}

async function holdLock(query: Prisma.Sql): Promise<{ release: () => Promise<void> }> {
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const holder = prisma.$transaction(async (tx) => {
        await tx.$queryRaw(query);
        taken();
        await released;
    }, { timeout: 20_000 });
    await lockTaken;
    return { release: async () => { release(); await holder; } };
}

// Starts each writer only after the one before it waits on a lock, so the lock queue is the start order.
async function raceInOrder(query: Prisma.Sql, writers: ReadonlyArray<() => Promise<unknown>>): Promise<PromiseSettledResult<unknown>[]> {
    const holder = await holdLock(query);
    const calls: Promise<unknown>[] = [];
    for (const [index, writer] of writers.entries()) {
        calls.push(writer().then((value) => value));
        await waitForWaiters(index + 1);
    }
    await holder.release();
    return Promise.allSettled(calls);
}

const lockRm = Prisma.sql`SELECT id FROM raw_materials WHERE id = ${RM.id} FOR UPDATE`;
const lockSupplier = () => Prisma.sql`SELECT id FROM suppliers WHERE id = ${supplierId} FOR UPDATE`;
const lockLink = () => Prisma.sql`SELECT id FROM item_suppliers WHERE supplier_id = ${supplierId} AND item_id = ${item.id} FOR UPDATE`;

const formWrite = (unitPrice: number, currency: "IDR" | "USD") => () =>
    rmService.update(RM.slug, { suppliers: [{ supplier_slug: SUPPLIER.slug, unit_price: unitPrice, currency, is_preferred: true }] }, ACTOR);
const formDelete = () => rmService.update(RM.slug, { suppliers: [] }, ACTOR);
// The item form (BR12 counterpart of the RM form): it replaces the `item_suppliers` rows of the item.
const itemFormWrite = (unitPrice: number, currency: "IDR" | "USD", suppliers = true) => async () => {
    const row = await prisma.item.findUniqueOrThrow({ where: { id: item.id }, include: { category: true, unit: true } });
    return updateItem({
        type: "RM", id: item.id,
        data: {
            name: row.name, category: row.category.name, // The unit slug normalizes to itself, so the save finds the fixture unit instead of creating one.
            unit: row.unit.slug, version: row.version,
            suppliers: suppliers ? [{ supplier_slug: SUPPLIER.slug, unit_price: unitPrice, currency, is_preferred: true }] : [],
        },
    } as Parameters<typeof updateItem>[0], ACTOR);
};
const itemFormDelete = itemFormWrite(0, "IDR", false);
const importWrite = (price: number) => () => prisma.$transaction((tx) => bulkUpsertSupplierMaterials(
    tx,
    [{ id: RM.id, barcode: RM.barcode, op: "update" }],
    [{ slug: RM.slug, barcode: RM.barcode, supplier: SUPPLIER.code, price, min_buy: null, lead_time: null } as unknown as RMImportPreviewRow], // reason: preview row fixture with only the fields the bulk write reads
    { [SUPPLIER.code]: supplierId },
));
// An item draft on the item unit (T9): the PO price sync writes `item_suppliers` (BR12).
const itemDraft = (line: Record<string, unknown>) => ({
    supplier_slug: SUPPLIER.slug, po_date: poDate,
    items: [fixture.itemLine(item, line)],
}) as Parameters<typeof createDraft>[0];

const draftSync = (unitPrice: number) => () => createDraft(
    itemDraft({ ordered_qty: 1, manual_qty: 1, unit_price: unitPrice, sync_master_price: true, allocations: [] }),
    system, undefined, ACTOR);

const createLink = (unitPrice: number, currency: "IDR" | "USD") =>
    prisma.supplierMaterial.create({ data: { supplier_id: supplierId, raw_material_id: RM.id, unit_price: unitPrice, currency, is_preferred: true } });
const createItemLink = (unitPrice: number, currency: "IDR" | "USD") => fixture.linkSupplier(item.id, supplierId, unitPrice, currency);
const itemLinks = async () => (await prisma.itemSupplier.findMany({ where: { item_id: item.id } }))
    .map((link) => [link.currency, Number(link.unit_price)]);
const links = async () => (await prisma.supplierMaterial.findMany({ where: { raw_material_id: RM.id } }))
    .map((link) => [link.currency, Number(link.unit_price)]);
const statuses = (results: PromiseSettledResult<unknown>[]) => results.map((result) => result.status);

async function orderedPo() {
    const draft = await createDraft(
        itemDraft({ ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }),
        system, undefined, ACTOR);
    await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { destination_warehouse_id: warehouseId } });
    const submitted = await submitCompleteDraft(draft.slug, { expected_version: draft.version }, system, ACTOR);
    // A seeded system approver account (src/test/setup.ts → LEGACY_PO_APPROVER_EMAILS).
    const approved = await approveAndClearChoices(draft.slug, { expected_version: submitted.version, expected_exchange_rate_history_id: null }, system, "approver@test.local");
    const item = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po: { slug: draft.slug } } });
    return () => amendPurchaseOrder(draft.slug, {
        expected_version: approved.version, reason: "Harga baru", items: [{ item_slug: item.slug, unit_price: 1300, sync_master_price: true }],
        // po-number-format N6 (BR17): every amend call sends an idempotency key.
        idempotency_key: crypto.randomUUID(),
    }, system, ACTOR);
}

const MISSING_LINK = { statusCode: 422, message: "Supplier belum terdaftar untuk item ini" };

describe("race 1: two creators on the same link are serialized by the RM row lock", () => {
    test("form first, import second: one link; the import keeps the USD the form wrote", async () => {
        const results = await raceInOrder(lockRm, [formWrite(10, "USD"), importWrite(20)]);

        expect(statuses(results)).toEqual(["fulfilled", "fulfilled"]);
        expect(await links()).toEqual([["USD", 20]]);
    });

    test("import first, form second: one link; the form writes its price and its currency", async () => {
        const results = await raceInOrder(lockRm, [importWrite(20), formWrite(10, "USD")]);

        expect(statuses(results)).toEqual(["fulfilled", "fulfilled"]);
        expect(await links()).toEqual([["USD", 10]]);
    });
});

describe("race 2: a creator and an updater on an existing link are serialized by the link row lock", () => {
    test("form first, PO draft sync second: the stored pair is the draft's IDR price", async () => {
        await createItemLink(1000, "IDR");

        const results = await raceInOrder(lockLink(), [itemFormWrite(12, "USD"), draftSync(1100)]);

        expect(statuses(results)).toEqual(["fulfilled", "fulfilled"]);
        expect(await itemLinks()).toEqual([["IDR", 1100]]);
    });

    test("PO draft sync first, form second: the stored pair is the form's USD price", async () => {
        await createItemLink(1000, "IDR");

        const results = await raceInOrder(lockLink(), [draftSync(1100), itemFormWrite(12, "USD")]);

        expect(statuses(results)).toEqual(["fulfilled", "fulfilled"]);
        expect(await itemLinks()).toEqual([["USD", 12]]);
    });
});

describe("race 3: an amend sync while a creator inserts the missing link", () => {
    test("amend first: the amend does not see the uncommitted link and fails; the creator's link stays", async () => {
        await createItemLink(1000, "IDR");
        const amend = await orderedPo();
        await prisma.itemSupplier.deleteMany({ where: { item_id: item.id } });

        const [amended, created] = await raceInOrder(lockSupplier(), [amend, itemFormWrite(12, "USD")]);

        expect(amended).toMatchObject({ status: "rejected", reason: MISSING_LINK });
        expect(created?.status).toBe("fulfilled");
        expect(await itemLinks()).toEqual([["USD", 12]]);
    });

    test("creator first: the amend reads the committed link and writes the PO currency with its price", async () => {
        await createItemLink(1000, "IDR");
        const amend = await orderedPo();
        await prisma.itemSupplier.deleteMany({ where: { item_id: item.id } });

        const results = await raceInOrder(lockSupplier(), [itemFormWrite(12, "USD"), amend]);

        expect(statuses(results)).toEqual(["fulfilled", "fulfilled"]);
        expect(await itemLinks()).toEqual([["IDR", 1300]]);
    });
});

describe("race 4: an amend sync while a creator deletes the link", () => {
    test("amend first: the amend writes the link, then the delete removes it", async () => {
        await createItemLink(1000, "IDR");
        const amend = await orderedPo();

        const results = await raceInOrder(lockLink(), [amend, itemFormDelete]);

        expect(statuses(results)).toEqual(["fulfilled", "fulfilled"]);
        expect(await itemLinks()).toEqual([]);
    });

    test("delete first: the amend finds no link and fails with the missing-link error", async () => {
        await createItemLink(1000, "IDR");
        const amend = await orderedPo();

        const [deleted, amended] = await raceInOrder(lockLink(), [itemFormDelete, amend]);

        expect(deleted?.status).toBe("fulfilled");
        expect(amended).toMatchObject({ status: "rejected", reason: MISSING_LINK });
        expect(await itemLinks()).toEqual([]);
    });
});

const draftCreate = () => createDraft(
    itemDraft({ ordered_qty: 1, manual_qty: 1, unit_price: 1000, allocations: [] }),
    system, undefined, ACTOR);

async function draftToSubmit() {
    const draft = await draftCreate();
    await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { destination_warehouse_id: warehouseId } });
    await completeDraftForGate(draft.slug);
    return () => submitPurchaseOrderData(draft.slug, { expected_version: draft.version }, system, ACTOR);
}

// A rejected writer prints its reason in the diff, so a 40P01 shows in the failure.
const BOTH_COMMIT = [{ status: "fulfilled" }, { status: "fulfilled" }];

describe("race 5: a PO writer of (S, R) while the RM form adds the new link (S, R)", () => {
    // The draft create and the form both take SUPPLIER_CATEGORY first (BR18), so they run one after the other.
    test("draft create first, form second: both commit", async () => {
        const results = await raceInOrder(lockSupplier(), [draftCreate, itemFormWrite(12, "USD")]);

        expect(results).toMatchObject(BOTH_COMMIT);
        expect(await itemLinks()).toEqual([["USD", 12]]);
    });

    test("form first, draft create second: both commit", async () => {
        const results = await raceInOrder(lockSupplier(), [itemFormWrite(12, "USD"), draftCreate]);

        expect(results).toMatchObject(BOTH_COMMIT);
        expect(await itemLinks()).toEqual([["USD", 12]]);
    });

    // Submit locks the supplier, then the RM rows, without SUPPLIER_CATEGORY: the form must take the supplier first (D14).
    test("submit first, form second: both commit, no deadlock", async () => {
        const submit = await draftToSubmit();

        const results = await raceInOrder(lockSupplier(), [submit, itemFormWrite(12, "USD")]);

        expect(results).toMatchObject(BOTH_COMMIT);
        expect(await itemLinks()).toEqual([["USD", 12]]);
    });

    test("form first, submit second: both commit, no deadlock", async () => {
        const submit = await draftToSubmit();

        const results = await raceInOrder(lockSupplier(), [itemFormWrite(12, "USD"), submit]);

        expect(results).toMatchObject(BOTH_COMMIT);
        expect(await itemLinks()).toEqual([["USD", 12]]);
    });
});

describe("F1: the fragrance check runs before the supplier locks", () => {
    // A rejected form must not queue on the supplier row: the 403 comes while another writer holds it.
    test("an actor without fragrance read gets 403 on a fragrance RM without waiting for the supplier lock", async () => {
        const ffo = await prisma.supplier.create({ data: { code: "RM-RACE-FFO", slug: FFO_SUPPLIER_SLUG, name: "RM Race FFO", is_fragrance: true, updated_by: ACTOR } });
        await prisma.supplierMaterial.create({ data: { supplier_id: ffo.id, currency: ffo.currency, raw_material_id: RM.id, unit_price: 1, is_preferred: true } });
        const holder = await holdLock(lockSupplier());

        const write = rmService.update(RM.slug, { suppliers: [{ supplier_slug: SUPPLIER.slug, unit_price: 1, currency: "IDR" }] }, ACTOR, { general: true, fragrance: false });
        const outcome = await Promise.race([write.then(() => "committed", (error: unknown) => error), Bun.sleep(1_000).then(() => "blocked")]);
        await holder.release();
        await write.catch(() => undefined);

        expect(outcome).toMatchObject({ statusCode: 403 });
        expect(await prisma.supplierMaterial.count({ where: { raw_material_id: RM.id, supplier_id: supplierId } })).toBe(0);
    });
});
