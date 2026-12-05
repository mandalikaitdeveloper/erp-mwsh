import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as ledger from "../../../lib/item-stock-ledger.js";
import * as warehouseService from "../../../modules/application/warehouse/warehouse.service.js";
import { transfers as transferService } from "../../fixtures/transfer-api.js";
import { RequestStockTransferSchema, ResponseStockTransferItemOptionSchema, ResponseStockTransferSchema, type RequestStockTransferDTO } from "../../../modules/application/warehouse/transfer/transfer.schema.js";
import { MAKER, OTHER, actorOf, cleanupTransferFixtures, itemBalance, newTransferItem, seedItemStock, seedRmStock, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";

// S7c1 item transfer drafts (docs/modules/warehouse/transfer/flow.md → S7c1: item transfer delta; item-stock README
// BR12, BR50, BR56). A draft holds item lines and reserves its GOOD quantity at the source (Dipesan, BR50).

let fx: TransferFixture;
beforeEach(async () => { await cleanupTransferFixtures(); fx = await seedTransferFixture(); });
afterEach(cleanupTransferFixtures);

const key = () => crypto.randomUUID();
const itemDraft = (over: Partial<RequestStockTransferDTO> = {}): RequestStockTransferDTO => ({
    entity_type: "RM", source_warehouse_slug: fx.source.slug, destination_warehouse_slug: fx.destination.slug,
    items: [{ item_id: fx.itemRm.id, qty: 6 }], idempotency_key: key(), ...over,
});
// PUT takes the full create request with expected_version (contract hand-off (a)).
const itemEdit = (version: number, over: Partial<RequestStockTransferDTO> = {}): RequestStockTransferDTO => ({ ...itemDraft(over), expected_version: version });
const count = () => prisma.stockTransfer.count({ where: { source_warehouse: { slug: { startsWith: "trf-t-" } } } });
const events = (slug: string) => prisma.stockTransferEvent.findMany({ where: { transfer: { slug } }, orderBy: { created_at: "asc" } });
const rmBalance = (warehouseId = fx.source.id) => itemBalance(fx.itemRm.id, warehouseId);

describe("AC101: a draft reserves its GOOD quantity at the source (BR50)", () => {
    test("6 → edit 8 → edit 11 refused → a second draft of 3 refused, of 2 accepted", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);

        const t1 = await transferService.create(itemDraft({ items: [{ item_id: fx.itemRm.id, qty: 6 }] }), MAKER);
        expect(ResponseStockTransferSchema.safeParse(t1).success).toBe(true);
        expect(t1).toMatchObject({ stock_domain: "ITEM", status: "DRAFT", version: 1 });
        expect(t1.items?.[0]).toMatchObject({ requested_qty: 6, reserved_qty: 6, stock_condition: "GOOD", item: { id: fx.itemRm.id, sku: fx.itemRm.sku, type: "RM" } });
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 6 });

        const t1b = await transferService.edit(t1.slug, itemEdit(1, { items: [{ item_id: fx.itemRm.id, qty: 8 }] }), MAKER);
        expect(t1b).toMatchObject({ version: 2 });
        expect(t1b.items?.[0]).toMatchObject({ requested_qty: 8, reserved_qty: 8 });
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 8 });

        await expect(transferService.edit(t1.slug, itemEdit(2, { items: [{ item_id: fx.itemRm.id, qty: 11 }] }), MAKER))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT", details: [{ path: ["items", 0, "qty"], on_hand_qty: 10, reserved_qty: 8, available_qty: 2 }] });
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 8 });
        const stored = await transferService.detail(t1.slug, MAKER);
        expect(stored).toMatchObject({ version: 2 });
        expect(stored.items?.[0]).toMatchObject({ requested_qty: 8, reserved_qty: 8 });

        await expect(transferService.create(itemDraft({ items: [{ item_id: fx.itemRm.id, qty: 3 }] }), MAKER))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await count()).toBe(1);
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 8 });

        const t2 = await transferService.create(itemDraft({ items: [{ item_id: fx.itemRm.id, qty: 2 }] }), MAKER);
        expect(t2.items?.[0]).toMatchObject({ reserved_qty: 2 });
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 10 });
    });

    test("an edit lowers the reservation by the difference, and a refused line of a later row keeps the first line unchanged", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        await seedItemStock(fx.itemRm2, "RM", fx.source.id, 5);
        const draft = await transferService.create(itemDraft({ items: [{ item_id: fx.itemRm.id, qty: 6 }, { item_id: fx.itemRm2.id, qty: 4 }] }), MAKER);

        await expect(transferService.edit(draft.slug, itemEdit(1, { items: [{ item_id: fx.itemRm.id, qty: 9 }, { item_id: fx.itemRm2.id, qty: 6 }] }), MAKER))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT", details: [{ path: ["items", 1, "qty"], available_qty: 1 }] });
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 6 });
        expect(await itemBalance(fx.itemRm2.id, fx.source.id)).toEqual({ qty: 5, reserved: 4 });

        const edited = await transferService.edit(draft.slug, itemEdit(1, { items: [{ item_id: fx.itemRm.id, qty: 2 }] }), MAKER);
        expect(edited.items).toHaveLength(1);
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 2 });
        expect(await itemBalance(fx.itemRm2.id, fx.source.id)).toEqual({ qty: 5, reserved: 0 });
    });

    test("an edit that moves the document to another source releases the old source and books the new one", async () => {
        const other = await prisma.warehouse.create({ data: { slug: "trf-t-src-b", name: "TRF-T src b", type: ["RAW_MATERIAL"] } });
        await prisma.warehouseSupply.create({ data: { warehouse_id: fx.destination.id, supplier_warehouse_id: other.id } });
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        await seedItemStock(fx.itemRm, "RM", other.id, 3);
        const draft = await transferService.create(itemDraft({ items: [{ item_id: fx.itemRm.id, qty: 7 }] }), MAKER);

        await expect(transferService.edit(draft.slug, itemEdit(1, { source_warehouse_slug: other.slug, items: [{ item_id: fx.itemRm.id, qty: 7 }] }), MAKER))
            .rejects.toMatchObject({ code: "STOCK_INSUFFICIENT" });
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 7 });

        const moved = await transferService.edit(draft.slug, itemEdit(1, { source_warehouse_slug: other.slug, items: [{ item_id: fx.itemRm.id, qty: 3 }] }), MAKER);
        expect(moved.source_warehouse.slug).toBe(other.slug);
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 0 });
        expect(await rmBalance(other.id)).toEqual({ qty: 3, reserved: 3 });
    });

    test("a create with no stock row at the source answers STOCK_INSUFFICIENT and writes nothing", async () => {
        await expect(transferService.create(itemDraft(), MAKER)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT", details: [{ available_qty: 0 }] });
        expect(await count()).toBe(0);
        expect(await prisma.itemStockBalance.count({ where: { item_id: fx.itemRm.id } })).toBe(0);
    });
});

describe("AC102: GOOD lines only on RM items; a HOLD line is refused (BR50, BR71)", () => {
    test("GOOD 4 of GOOD 10 and REJECT 3 books GOOD only; a HOLD line is refused and REJECT stays", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 3, "REJECT");

        const draft = await transferService.create(itemDraft({ items: [{ item_id: fx.itemRm.id, qty: 4, stock_condition: "GOOD" }] }), MAKER);
        expect(draft.items?.[0]).toMatchObject({ reserved_qty: 4, stock_condition: "GOOD" });
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 4 });

        const body = itemDraft({ items: [{ item_id: fx.itemRm.id, qty: 1, stock_condition: "HOLD" as "GOOD" }] });
        // The wire schema answers 422 (validator); a service call that skips it is refused with the same status.
        expect(RequestStockTransferSchema.safeParse(body).success).toBe(false);
        await expect(transferService.create(body, MAKER)).rejects.toMatchObject({ statusCode: 422 });
        await expect(transferService.edit(draft.slug, { ...body, expected_version: 1 }, MAKER)).rejects.toMatchObject({ statusCode: 422 });

        expect(await count()).toBe(1);
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 4 });
        expect(await itemBalance(fx.itemRm.id, fx.source.id, "REJECT")).toEqual({ qty: 3, reserved: 0 });
    });

    test("a REJECT line on an RM item is refused with 400 STOCK_CONDITION_INVALID (BR71: FG only); REJECT stays", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 3, "REJECT");
        const body = itemDraft({ items: [{ item_id: fx.itemRm.id, qty: 1, stock_condition: "REJECT" }] });

        await expect(transferService.create(body, MAKER)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_CONDITION_INVALID" });
        expect(await count()).toBe(0);
        expect(await itemBalance(fx.itemRm.id, fx.source.id, "REJECT")).toEqual({ qty: 3, reserved: 0 });
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 0 });
    });
});

describe("AC14 and AC33: the item type of the document (BR12)", () => {
    test("AC14: an RM item goes from an RM Warehouse to an FG-type Warehouse along a supply route; an unsupplied route is 400", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        // The route RM-type → FG-type comes from the real supply save (decision l), not from a direct insert.
        // The save replaces the "Gudang yang Dipasok" side, so it keeps the fixture route to the RM destination.
        await warehouseService.update(fx.source.slug, { supplies_to_warehouse_slugs: [fx.destination.slug, fx.fgWarehouses.destination.slug] }, MAKER.email, { all: true });
        expect(await prisma.warehouseSupply.count({ where: { warehouse_id: fx.fgWarehouses.destination.id, supplier_warehouse_id: fx.source.id } })).toBe(1);

        const ok = await transferService.create(itemDraft({ destination_warehouse_slug: fx.fgWarehouses.destination.slug, items: [{ item_id: fx.itemRm.id, qty: 4 }] }), MAKER);
        expect(ok).toMatchObject({ entity_type: "RM", stock_domain: "ITEM", destination_warehouse: { slug: fx.fgWarehouses.destination.slug } });
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 4 });

        await expect(transferService.create(itemDraft({ destination_warehouse_slug: fx.fgWarehouses.source.slug, items: [{ item_id: fx.itemRm.id, qty: 1 }] }), MAKER))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_ROUTE_INVALID" });
        expect(await count()).toBe(1);
    });

    test("an FG item moves between RM-type Warehouses too, and an FG line needs whole numbers", async () => {
        await seedItemStock(fx.itemFg, "FG", fx.source.id, 10);
        const fgBody = (qty: number) => itemDraft({ entity_type: "FG", items: [{ item_id: fx.itemFg.id, qty }] });
        await expect(transferService.create(fgBody(1.5), MAKER)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_QUANTITY_INVALID" });
        const ok = await transferService.create(fgBody(3), MAKER);
        expect(ok).toMatchObject({ entity_type: "FG" });
        expect(ok.items?.[0]).toMatchObject({ reserved_qty: 3, item: { type: "FG" } });
    });

    test("AC33: an FG item on an RM document is refused with a message that names the item type, and nothing is stored", async () => {
        await seedItemStock(fx.itemFg, "FG", fx.source.id, 10);
        const error = await transferService.create(itemDraft({ items: [{ item_id: fx.itemFg.id, qty: 1 }] }), MAKER).catch((reason: unknown) => reason);
        expect(error).toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
        expect((error as Error).message).toContain("RM");
        expect((error as Error).message).not.toContain(fx.itemFg.id);
        expect(await count()).toBe(0);
        expect(await itemBalance(fx.itemFg.id, fx.source.id)).toEqual({ qty: 10, reserved: 0 });
    });

    test("an unknown, trashed, or duplicate item is refused", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        await expect(transferService.create(itemDraft({ items: [{ item_id: crypto.randomUUID(), qty: 1 }] }), MAKER))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
        await expect(transferService.create(itemDraft({ items: [{ item_id: fx.itemRm.id, qty: 1 }, { item_id: fx.itemRm.id, qty: 2 }] }), MAKER))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID", message: "Baris tidak boleh duplikat" });
        const draft = await transferService.create(itemDraft({ items: [{ item_id: fx.itemRm.id, qty: 1 }] }), MAKER);
        await prisma.item.update({ where: { id: fx.itemRm.id }, data: { deleted_at: new Date() } });
        await expect(transferService.create(itemDraft(), MAKER)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
        await expect(transferService.edit(draft.slug, itemEdit(1), MAKER)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
        await prisma.item.update({ where: { id: fx.itemRm.id }, data: { deleted_at: null } });
        expect(await count()).toBe(1);
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 1 });
    });
});

describe("edit guards (BR5, hand-off (a) and (f))", () => {
    test("PUT takes the full request: a missing field answers 422, a stale version 409, a submitted document 409", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const draft = await transferService.create(itemDraft(), MAKER);
        for (const missing of ["source_warehouse_slug", "destination_warehouse_slug", "items"] as const) {
            const input = itemEdit(1);
            delete input[missing];
            await expect(transferService.edit(draft.slug, input, MAKER)).rejects.toMatchObject({ statusCode: 422 });
        }
        await expect(transferService.edit(draft.slug, { ...itemEdit(1), expected_version: undefined }, MAKER)).rejects.toMatchObject({ statusCode: 422 });
        await expect(transferService.edit(draft.slug, itemEdit(9), MAKER)).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

        const submitted = await transferService.submit(draft.slug, { expected_version: 1, idempotency_key: key() }, MAKER);
        await expect(transferService.edit(draft.slug, itemEdit(submitted.version), MAKER)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 6 });
    });

    test("an edit can change the item type with new lines, and a LEGACY document is refused (no item line on a legacy header)", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        await seedItemStock(fx.itemFg, "FG", fx.source.id, 10);
        const draft = await transferService.create(itemDraft(), MAKER);
        const changed = await transferService.edit(draft.slug, itemEdit(1, { entity_type: "FG", items: [{ item_id: fx.itemFg.id, qty: 5 }] }), MAKER);
        expect(changed).toMatchObject({ entity_type: "FG" });
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 0 });
        expect(await itemBalance(fx.itemFg.id, fx.source.id)).toEqual({ qty: 10, reserved: 5 });

        const legacy = await prisma.stockTransfer.create({
            data: {
                slug: "trf-t-legacy-1", document_number: "TRF-200001-90001", entity_type: "RM", status: "DRAFT", created_by_id: MAKER.id, created_by: MAKER.email,
                source_warehouse_id: fx.source.id, destination_warehouse_id: fx.destination.id,
                items: { create: [{ rm_id: fx.rm.id, stock_condition: "GOOD", requested_qty: 5 }] },
            },
        });
        await expect(transferService.edit(legacy.slug, itemEdit(1), MAKER)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_DOMAIN_INVALID" });
        expect(await itemBalance(fx.itemRm.id, fx.source.id)).toEqual({ qty: 10, reserved: 0 });
    });
});

describe("AC111: the picker reads item stock (BR56)", () => {
    test("shows GOOD Tersedia 2 and offers no REJECT, not the old 100", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 3, "REJECT");
        // The old record has the same SKU and 100 in rm_stocks. The picker never reads it.
        await prisma.rawMaterial.update({ where: { id: fx.rm.id }, data: { barcode: fx.itemRm.sku } });
        await seedRmStock(fx.rm.id, fx.source.id, 100);
        await transferService.create(itemDraft({ items: [{ item_id: fx.itemRm.id, qty: 8 }] }), MAKER);

        const options = await transferService.itemOptions({ source_warehouse_slug: fx.source.slug, entity_type: "RM", take: 25 }, MAKER);

        // S7e: the condition fields of the default GOOD carry the same values as the good_* fields (api.md → Changed endpoints).
        expect(options).toEqual([{
            item_id: fx.itemRm.id, sku: fx.itemRm.sku, name: expect.any(String),
            good_qty: 10, good_reserved_qty: 8, good_available_qty: 2, qty: 10, reserved_qty: 8, available_qty: 2,
        }]);
        expect(ResponseStockTransferItemOptionSchema.safeParse(options[0]).success).toBe(true);
    });

    test("hides an item with Tersedia 0, a REJECT-only item, an FG item on an RM picker, and a trashed item; search and take apply", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 5);
        await seedItemStock(fx.itemRm2, "RM", fx.source.id, 4, "REJECT");
        await seedItemStock(fx.itemFg, "FG", fx.source.id, 9);
        const query = { source_warehouse_slug: fx.source.slug, entity_type: "RM" as const, take: 25 };
        expect((await transferService.itemOptions(query, MAKER)).map((row) => row.item_id)).toEqual([fx.itemRm.id]);
        expect((await transferService.itemOptions({ ...query, entity_type: "FG" }, MAKER)).map((row) => row.item_id)).toEqual([fx.itemFg.id]);
        expect(await transferService.itemOptions({ ...query, search: "zzz-none" }, MAKER)).toEqual([]);
        expect((await transferService.itemOptions({ ...query, search: fx.itemRm.sku.slice(0, 12).toUpperCase() }, MAKER)).map((row) => row.item_id)).toEqual([fx.itemRm.id]);

        await transferService.create(itemDraft({ items: [{ item_id: fx.itemRm.id, qty: 5 }] }), MAKER);
        expect(await transferService.itemOptions(query, MAKER)).toEqual([]);

        await prisma.item.update({ where: { id: fx.itemFg.id }, data: { deleted_at: new Date() } });
        expect(await transferService.itemOptions({ ...query, entity_type: "FG" }, MAKER)).toEqual([]);
    });

    test("the source needs to be a live STANDARD Warehouse in the actor scope; its type does not matter (BR12)", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.fgWarehouses.source.id, 5);
        const rows = await transferService.itemOptions({ source_warehouse_slug: fx.fgWarehouses.source.slug, entity_type: "RM", take: 25 }, MAKER);
        expect(rows.map((row) => row.item_id)).toEqual([fx.itemRm.id]);
        await expect(transferService.itemOptions({ source_warehouse_slug: "tidak-ada", entity_type: "RM", take: 25 }, MAKER)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
        const scoped = actorOf("aaaaaaaa-0000-0000-0000-0000000000a9", "scoped@test.local", [`warehouse:read:${fx.destination.slug}`]);
        await expect(transferService.itemOptions({ source_warehouse_slug: fx.source.slug, entity_type: "RM", take: 25 }, scoped)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
    });

    test("F5: the balance read runs once for 1 item and once for 25 items (D09, T09)", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 5);
        const spy = spyOn(ledger, "readItemStockBalances");
        spy.mockClear();
        try {
            const query = { source_warehouse_slug: fx.source.slug, entity_type: "RM" as const, take: 25 };
            expect(await transferService.itemOptions(query, MAKER)).toHaveLength(1);
            expect(spy).toHaveBeenCalledTimes(1);

            spy.mockClear();
            for (let index = 0; index < 24; index += 1) {
                const item = await newTransferItem("RM", `trf-t-many-${index}-${Date.now().toString(36)}`);
                await seedItemStock(item, "RM", fx.source.id, 2);
            }
            spy.mockClear();
            expect(await transferService.itemOptions(query, MAKER)).toHaveLength(25);
            expect(spy).toHaveBeenCalledTimes(1);
        } finally {
            spy.mockRestore();
        }
    });
});

describe("AC122: the line holds the item and no link to the old record", () => {
    test("create and edit store item_id and item_type, leave rm_id and fg_id null, and never touch the old record", async () => {
        await prisma.rawMaterial.update({ where: { id: fx.rm.id }, data: { barcode: fx.itemRm.sku } });
        await seedRmStock(fx.rm.id, fx.source.id, 100);
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const draft = await transferService.create(itemDraft({ items: [{ item_id: fx.itemRm.id, qty: 4 }] }), MAKER);
        await transferService.edit(draft.slug, itemEdit(1, { items: [{ item_id: fx.itemRm.id, qty: 5 }] }), MAKER);

        const lines = await prisma.stockTransferItem.findMany({ where: { transfer: { slug: draft.slug } } });
        expect(lines).toHaveLength(1);
        expect(lines[0]).toMatchObject({ item_id: fx.itemRm.id, item_type: "RM", rm_id: null, fg_id: null, stock_domain: "ITEM", stock_condition: "GOOD" });
        expect(Number(lines[0]?.requested_qty)).toBe(5);
        expect(Number(lines[0]?.reserved_qty)).toBe(5);
        const old = await prisma.rMStock.findFirstOrThrow({ where: { rm_id: fx.rm.id, location_id: fx.source.id } });
        expect(Number(old.qty)).toBe(100);
        expect(await prisma.rMStock.count({ where: { rm_id: fx.rm.id } })).toBe(1);
        expect(await prisma.stockMovement.count({ where: { entity_id: fx.rm.id } })).toBe(0);
        expect(await prisma.stockTransfer.findUniqueOrThrow({ where: { slug: draft.slug } })).toMatchObject({ stock_domain: "ITEM" });
    });
});

describe("F3: a replay returns the stored response and reserves nothing twice (S11)", () => {
    test("create: a replay answers the first document; the same key with another payload is 409; parallel creates make one document", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const input = itemDraft({ items: [{ item_id: fx.itemRm.id, qty: 6 }] });
        const first = await transferService.create(input, MAKER);
        const second = await transferService.create(input, MAKER);
        expect(first.replayed).toBeUndefined();
        expect(second).toMatchObject({ replayed: true, slug: first.slug });
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 6 });
        expect(await count()).toBe(1);

        await expect(transferService.create({ ...input, items: [{ item_id: fx.itemRm.id, qty: 1 }] }, MAKER)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 6 });

        const parallel = itemDraft({ items: [{ item_id: fx.itemRm.id, qty: 2 }] });
        const results = await Promise.all(Array.from({ length: 6 }, () => transferService.create(parallel, MAKER)));
        expect(new Set(results.map((result) => result.slug)).size).toBe(1);
        expect(results.filter((result) => !result.replayed)).toHaveLength(1);
        expect(await count()).toBe(2);
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 8 });

        // The key is scoped per actor: another actor with the same key is no replay and books its own quantity.
        const other = await transferService.create(parallel, OTHER);
        expect(other.replayed).toBeUndefined();
        expect(other.slug).not.toBe(results[0]?.slug);
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 10 });
    });

    test("edit: a replay returns the stored response, the same key with another payload is 409, parallel edits apply once", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const draft = await transferService.create(itemDraft({ items: [{ item_id: fx.itemRm.id, qty: 2 }] }), MAKER);
        const input = itemEdit(1, { items: [{ item_id: fx.itemRm.id, qty: 5 }] });
        const edited = await transferService.edit(draft.slug, input, MAKER);
        await transferService.edit(draft.slug, itemEdit(2, { items: [{ item_id: fx.itemRm.id, qty: 7 }] }), MAKER);

        const replay = await transferService.edit(draft.slug, input, MAKER);
        expect(replay).toMatchObject({ replayed: true, version: edited.version });
        expect(replay.items?.[0]).toMatchObject({ requested_qty: 5, reserved_qty: 5 });
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 7 });
        await expect(transferService.edit(draft.slug, { ...input, items: [{ item_id: fx.itemRm.id, qty: 1 }] }, MAKER)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });

        const parallel = itemEdit(3, { items: [{ item_id: fx.itemRm.id, qty: 9 }] });
        const results = await Promise.all(Array.from({ length: 5 }, () => transferService.edit(draft.slug, parallel, MAKER)));
        expect(results.filter((result) => !result.replayed)).toHaveLength(1);
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 9 });
        expect((await events(draft.slug)).map((event) => event.action)).toEqual(["CREATE", "EDIT", "EDIT", "EDIT"]);
    });
});

describe("S10: the server sets the authority fields of the lines and the header", () => {
    test("a stranger status, version, or counter in the lines of a create or an edit never reaches the rows", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const line = { item_id: fx.itemRm.id, qty: 4, reserved_qty: 99, prepared_qty: 3, sent_qty: 2, stock_domain: "LEGACY", item_type: "FG" };
        const created = await transferService.create({ ...itemDraft({ items: [line] }), status: "IN_TRANSIT", version: 7 } as RequestStockTransferDTO, MAKER);
        expect(created).toMatchObject({ status: "DRAFT", version: 1, stock_domain: "ITEM" });
        expect(created.items?.[0]).toMatchObject({ requested_qty: 4, reserved_qty: 4, prepared_qty: 0, sent_qty: 0 });
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 4 });

        const edited = await transferService.edit(created.slug, { ...itemEdit(1, { items: [{ ...line, qty: 5 }] }), status: "CANCELLED" } as RequestStockTransferDTO, MAKER);
        expect(edited).toMatchObject({ status: "DRAFT", version: 2 });
        expect(edited.items?.[0]).toMatchObject({ requested_qty: 5, reserved_qty: 5, prepared_qty: 0, sent_qty: 0 });
        const stored = await prisma.stockTransferItem.findMany({ where: { transfer: { slug: created.slug } } });
        expect(stored).toHaveLength(1);
        expect(stored[0]).toMatchObject({ stock_domain: "ITEM", item_type: "RM", item_id: fx.itemRm.id });
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 5 });
    });
});

describe("T07, T08: races and keys on the reservation of drafts", () => {
    const settled = <T,>(calls: Array<Promise<T>>) => Promise.allSettled(calls);
    const bookedByLines = async (): Promise<number> => {
        const sum = await prisma.stockTransferItem.aggregate({ where: { item_id: fx.itemRm.id, transfer: { source_warehouse_id: fx.source.id } }, _sum: { reserved_qty: true } });
        return Number(sum._sum.reserved_qty ?? 0);
    };

    test("T07: 10 parallel creates of 3 against Tersedia 10 book exactly 3 drafts and Dipesan never passes the stock", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const results = await settled(Array.from({ length: 10 }, () => transferService.create(itemDraft({ items: [{ item_id: fx.itemRm.id, qty: 3 }] }), MAKER)));

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(3);
        for (const result of results) if (result.status === "rejected") expect(result.reason).toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 9 });
        expect(await count()).toBe(3);
        expect(await bookedByLines()).toBe(9);
    });

    test("T07: parallel edits of one version with different keys apply once; the others are STALE_VERSION and the reservation follows the winner", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const draft = await transferService.create(itemDraft({ items: [{ item_id: fx.itemRm.id, qty: 2 }] }), MAKER);
        const quantities = [3, 4, 5, 6, 7];
        const results = await settled(quantities.map((qty) => transferService.edit(draft.slug, itemEdit(1, { items: [{ item_id: fx.itemRm.id, qty }] }), MAKER)));

        const winners = results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
        expect(winners).toHaveLength(1);
        for (const result of results) if (result.status === "rejected") expect(result.reason).toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        const won = winners[0]?.items?.[0]?.requested_qty ?? 0;
        expect(quantities).toContain(won);
        expect(await rmBalance()).toEqual({ qty: 10, reserved: won });
        expect(await bookedByLines()).toBe(won);
    });

    test("T07: an edit that raises a draft and a create race for the last stock; one wins and Dipesan equals the lines", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const draft = await transferService.create(itemDraft({ items: [{ item_id: fx.itemRm.id, qty: 5 }] }), MAKER);
        const results = await settled([
            transferService.edit(draft.slug, itemEdit(1, { items: [{ item_id: fx.itemRm.id, qty: 10 }] }), MAKER),
            transferService.create(itemDraft({ items: [{ item_id: fx.itemRm.id, qty: 5 }] }), MAKER),
        ]);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        for (const result of results) if (result.status === "rejected") expect(result.reason).toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        const balance = await rmBalance();
        expect(balance.reserved).toBe(10);
        expect(await bookedByLines()).toBe(balance.reserved);
    });

    test("T08: the edit key is scoped per actor; another actor with the same key is no replay", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const draft = await transferService.create(itemDraft({ items: [{ item_id: fx.itemRm.id, qty: 2 }] }), MAKER);
        const input = itemEdit(1, { items: [{ item_id: fx.itemRm.id, qty: 5 }] });
        await transferService.edit(draft.slug, input, MAKER);

        await expect(transferService.edit(draft.slug, input, OTHER)).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 5 });
        expect(await events(draft.slug)).toHaveLength(2);
    });
});

describe("ARC decision 1, N6: an edit keeps the reduced reservation of an unchanged line (ADR 0025, L415)", () => {
    const reduceTo = (slug: string, version: number, lineId: string, target: number) =>
        transferService.reduceReservation(slug, { expected_version: version, reason: "Stok kurang", lines: [{ line_id: lineId, reserved_qty: target }], idempotency_key: key() }, MAKER);

    test("a note-only edit of a draft reduced from 6 to 3 keeps requested 6, reserved 3, and Dipesan 3", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const draft = await transferService.create(itemDraft({ items: [{ item_id: fx.itemRm.id, qty: 6 }] }), MAKER);
        const reduced = await reduceTo(draft.slug, 1, draft.items![0]!.id, 3);
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 3 });

        const edited = await transferService.edit(draft.slug, itemEdit(reduced.version, { items: [{ item_id: fx.itemRm.id, qty: 6 }], notes: "Catatan baru" }), MAKER);

        expect(edited.items?.[0]).toMatchObject({ requested_qty: 6, reserved_qty: 3 });
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 3 });
        expect(Number((await prisma.stockTransferItem.findFirstOrThrow({ where: { transfer: { slug: draft.slug } } })).reserved_qty)).toBe(3);
    });

    test("a changed line targets its new request; an unchanged line of the same edit keeps its reduction", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        await seedItemStock(fx.itemRm2, "RM", fx.source.id, 10);
        const draft = await transferService.create(itemDraft({ items: [{ item_id: fx.itemRm.id, qty: 6 }, { item_id: fx.itemRm2.id, qty: 4 }] }), MAKER);
        const first = draft.items!.find((line) => line.item.id === fx.itemRm.id)!;
        const reduced = await reduceTo(draft.slug, 1, first.id, 2);

        const edited = await transferService.edit(draft.slug, itemEdit(reduced.version, { items: [{ item_id: fx.itemRm.id, qty: 6 }, { item_id: fx.itemRm2.id, qty: 5 }] }), MAKER);

        const byItem = new Map(edited.items!.map((line) => [line.item.id, line]));
        expect(byItem.get(fx.itemRm.id)).toMatchObject({ requested_qty: 6, reserved_qty: 2 });
        expect(byItem.get(fx.itemRm2.id)).toMatchObject({ requested_qty: 5, reserved_qty: 5 });
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 2 });
        expect(await itemBalance(fx.itemRm2.id, fx.source.id)).toEqual({ qty: 10, reserved: 5 });
    });

    test("a line edited to a new request books that request, even above or below the reduced reservation", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const draft = await transferService.create(itemDraft({ items: [{ item_id: fx.itemRm.id, qty: 6 }] }), MAKER);
        const reduced = await reduceTo(draft.slug, 1, draft.items![0]!.id, 3);

        const raised = await transferService.edit(draft.slug, itemEdit(reduced.version, { items: [{ item_id: fx.itemRm.id, qty: 8 }] }), MAKER);
        expect(raised.items?.[0]).toMatchObject({ requested_qty: 8, reserved_qty: 8 });
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 8 });

        const lowered = await transferService.edit(draft.slug, itemEdit(raised.version, { items: [{ item_id: fx.itemRm.id, qty: 2 }] }), MAKER);
        expect(lowered.items?.[0]).toMatchObject({ requested_qty: 2, reserved_qty: 2 });
        expect(await rmBalance()).toEqual({ qty: 10, reserved: 2 });
    });
});
