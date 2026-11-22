import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { transfers as transferService, rawTransfers } from "../../fixtures/transfer-api.js";
import { ResponseStockTransferListSchema, ResponseStockTransferSchema, type RequestStockTransferDTO } from "../../../modules/application/warehouse/transfer/transfer.schema.js";
import { holdLock, holdWarehouseLock, waitForLockWaiters } from "../../fixtures/race.js";
import { MAKER, OTHER, cleanupTransferFixtures, seedFgStock, seedRmStock, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";

let fx: TransferFixture;
beforeEach(async () => { await cleanupTransferFixtures(); fx = await seedTransferFixture(); });
afterEach(cleanupTransferFixtures);

const key = () => crypto.randomUUID();
const rmDraft = (over: Partial<RequestStockTransferDTO> = {}): RequestStockTransferDTO => ({
    entity_type: "RM", source_warehouse_slug: fx.source.slug, destination_warehouse_slug: fx.destination.slug,
    items: [{ item_slug: fx.rm.slug, stock_condition: "GOOD", qty: 40 }], idempotency_key: key(), ...over,
});
const count = () => prisma.stockTransfer.count({ where: { source_warehouse: { slug: { startsWith: "trf-t-" } } } });
const events = (slug: string) => prisma.stockTransferEvent.findMany({ where: { transfer: { slug } }, orderBy: { created_at: "asc" } });

describe("create (AC1–AC3, AC5 draft part)", () => {
    test("creates a DRAFT with server-set number, status, and actor", async () => {
        const created = await transferService.create(rmDraft({ notes: "  Catatan  " }), MAKER);

        expect(ResponseStockTransferSchema.safeParse(created).success).toBe(true);
        expect(created).toMatchObject({ status: "DRAFT", version: 1, entity_type: "RM", created_by: MAKER.email, notes: "Catatan" });
        expect(created.document_number).toMatch(/^TRF-\d{6}-\d{5}$/);
        expect(created.slug).toBe(created.document_number.toLowerCase());
        expect(created.items).toHaveLength(1);
        expect(created.items?.[0]).toMatchObject({ requested_qty: 40, prepared_qty: 0, sent_qty: 0, free_qty: 0, stock_condition: "GOOD" });
        expect((await events(created.slug)).map((event) => event.action)).toEqual(["CREATE"]);
    });

    test("AC1: an FG line in an RM draft is refused and nothing is stored", async () => {
        await expect(transferService.create(rmDraft({ items: [{ item_slug: fx.fg.slug, stock_condition: "GOOD", qty: 1 }] }), MAKER))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
        expect(await count()).toBe(0);
    });

    test("F8: the not-found message does not echo the item slug", async () => {
        const slug = "item-yang-tidak-ada-123";
        const error = await transferService.create(rmDraft({ items: [{ item_slug: slug, stock_condition: "GOOD", qty: 1 }] }), MAKER).catch((reason: unknown) => reason);
        expect(error).toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
        expect((error as Error).message).not.toContain(slug);
    });

    test("AC2: the same source and destination is refused", async () => {
        await expect(transferService.create(rmDraft({ destination_warehouse_slug: fx.source.slug }), MAKER))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID", message: "Gudang asal dan tujuan harus berbeda" });
    });

    test("AC3: a Warehouse of the wrong type, a QC_INCOMING one, a trashed one, or the system one is refused", async () => {
        const qc = await prisma.warehouse.create({ data: { slug: "trf-t-qc", name: "TRF-T QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" } });
        const trashed = await prisma.warehouse.create({ data: { slug: "trf-t-trash", name: "TRF-T Trash", type: ["RAW_MATERIAL"], deleted_at: new Date() } });
        for (const slug of [fx.fgWarehouses.destination.slug, qc.slug, trashed.slug, "dalam-perjalanan", "tidak-ada"]) {
            await expect(transferService.create(rmDraft({ destination_warehouse_slug: slug }), MAKER))
                .rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
        }
        expect(await count()).toBe(0);
    });

    test("an FG draft needs whole numbers and FG Warehouses", async () => {
        const base = { entity_type: "FG" as const, source_warehouse_slug: fx.fgWarehouses.source.slug, destination_warehouse_slug: fx.fgWarehouses.destination.slug };
        await expect(transferService.create({ ...base, items: [{ item_slug: fx.fg.slug, stock_condition: "GOOD", qty: 1.5 }], idempotency_key: key() }, MAKER))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_QUANTITY_INVALID" });
        const ok = await transferService.create({ ...base, items: [{ item_slug: fx.fg.slug, stock_condition: "REJECT", qty: 3 }], idempotency_key: key() }, MAKER);
        expect(ok.items?.[0]).toMatchObject({ requested_qty: 3, stock_condition: "REJECT" });
    });

    test("a required field that create needs, but the shared schema keeps optional, answers 422", async () => {
        for (const missing of ["entity_type", "source_warehouse_slug", "destination_warehouse_slug", "items"] as const) {
            const input = rmDraft();
            delete input[missing];
            await expect(transferService.create(input, MAKER)).rejects.toMatchObject({ statusCode: 422 });
        }
        await expect(transferService.create(rmDraft({ expected_version: 1 }), MAKER)).rejects.toMatchObject({ statusCode: 422 });
    });

    test("a duplicate line (same item and condition) is refused; one item with two conditions passes", async () => {
        const dup = [{ item_slug: fx.rm.slug, stock_condition: "GOOD" as const, qty: 1 }, { item_slug: fx.rm.slug, stock_condition: "GOOD" as const, qty: 2 }];
        await expect(transferService.create(rmDraft({ items: dup }), MAKER)).rejects.toMatchObject({ statusCode: 400 });
        const two = [{ item_slug: fx.rm.slug, stock_condition: "GOOD" as const, qty: 1 }, { item_slug: fx.rm.slug, stock_condition: "REJECT" as const, qty: 2 }];
        expect((await transferService.create(rmDraft({ items: two }), MAKER)).items).toHaveLength(2);
    });

    test("parallel creates get distinct numbers", async () => {
        const results = await Promise.all(Array.from({ length: 8 }, () => transferService.create(rmDraft(), MAKER)));
        expect(new Set(results.map((result) => result.document_number)).size).toBe(8);
    });
});

describe("edit (AC6 draft part, BR5)", () => {
    test("replaces the lines and fields, bumps the version, and keeps the status", async () => {
        const draft = await transferService.create(rmDraft(), MAKER);

        const edited = await transferService.edit(draft.slug, {
            expected_version: 1, notes: "Baru", items: [{ item_slug: fx.rm2.slug, stock_condition: "REJECT", qty: 7 }], idempotency_key: key(),
        }, OTHER);

        expect(edited).toMatchObject({ status: "DRAFT", version: 2, notes: "Baru" });
        expect(edited.items).toHaveLength(1);
        expect(edited.items?.[0]).toMatchObject({ requested_qty: 7, stock_condition: "REJECT", item: { slug: fx.rm2.slug } });
        expect((await events(draft.slug)).map((event) => event.action)).toEqual(["CREATE", "EDIT"]);
    });

    test("needs the current version, and refuses a stale one with STALE_VERSION", async () => {
        const draft = await transferService.create(rmDraft(), MAKER);
        await expect(transferService.edit(draft.slug, { idempotency_key: key(), notes: "x" }, MAKER)).rejects.toMatchObject({ statusCode: 422 });
        await expect(transferService.edit(draft.slug, { expected_version: 9, idempotency_key: key(), notes: "x" }, MAKER))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        expect((await prisma.stockTransfer.findUniqueOrThrow({ where: { slug: draft.slug } })).notes).toBeNull();
    });

    test("a changed entity type without new lines is refused", async () => {
        const draft = await transferService.create(rmDraft(), MAKER);
        await expect(transferService.edit(draft.slug, { expected_version: 1, entity_type: "FG", idempotency_key: key() }, MAKER))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
    });

    test("AB8: a submitted or cancelled document cannot be edited", async () => {
        const draft = await transferService.create(rmDraft(), MAKER);
        const submitted = await transferService.submit(draft.slug, { expected_version: 1, idempotency_key: key() }, MAKER);
        await expect(transferService.edit(draft.slug, { expected_version: submitted.version, notes: "x", idempotency_key: key() }, MAKER))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        await expect(transferService.edit("trf-209901-00001", { expected_version: 1, notes: "x", idempotency_key: key() }, MAKER))
            .rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("submit and cancel (AC6, AB8 draft part)", () => {
    test("submit turns the draft into a packing list at once (BR7)", async () => {
        const draft = await transferService.create(rmDraft(), MAKER);
        const submitted = await transferService.submit(draft.slug, { expected_version: 1, idempotency_key: key() }, MAKER);
        expect(submitted).toMatchObject({ status: "PACKING_LIST", version: 2 });
        const timeline = (await events(draft.slug)).at(-1);
        expect(timeline).toMatchObject({ action: "SUBMIT", status_before: "DRAFT", status_after: "PACKING_LIST", actor_email: MAKER.email });
    });

    test("a second submit with another key is a wrong-order 409 and changes nothing", async () => {
        const draft = await transferService.create(rmDraft(), MAKER);
        await transferService.submit(draft.slug, { idempotency_key: key() }, MAKER);
        await expect(transferService.submit(draft.slug, { idempotency_key: key() }, MAKER))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        expect((await events(draft.slug))).toHaveLength(2);
    });

    test("AC6: cancel with a reason before send keeps the source stock", async () => {
        await seedRmStock(fx.rm.id, fx.source.id, 100);
        const draft = await transferService.create(rmDraft(), MAKER);
        const packing = await transferService.submit(draft.slug, { idempotency_key: key() }, MAKER);

        const cancelled = await transferService.cancel(draft.slug, { expected_version: packing.version, reason: " Salah gudang ", idempotency_key: key() }, OTHER);

        expect(cancelled).toMatchObject({ status: "CANCELLED", cancel_reason: "Salah gudang", cancelled_by: { email: OTHER.email } });
        expect(cancelled.cancelled_at).not.toBeNull();
        expect(Number((await prisma.rMStock.findFirstOrThrow({ where: { rm_id: fx.rm.id, location_id: fx.source.id } })).qty)).toBe(100);
    });

    test("cancel needs a reason, and a cancelled document accepts no action", async () => {
        const draft = await transferService.create(rmDraft(), MAKER);
        await expect(transferService.cancel(draft.slug, { idempotency_key: key() }, MAKER)).rejects.toMatchObject({ statusCode: 422 });
        await transferService.cancel(draft.slug, { reason: "Batal", idempotency_key: key() }, MAKER);
        await expect(transferService.cancel(draft.slug, { reason: "Lagi", idempotency_key: key() }, MAKER)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        await expect(transferService.submit(draft.slug, { idempotency_key: key() }, MAKER)).rejects.toMatchObject({ statusCode: 409 });
    });

    test("AC7 draft part: a sent document cannot be cancelled and stays unchanged", async () => {
        const draft = await transferService.create(rmDraft(), MAKER);
        await prisma.stockTransfer.update({
            where: { slug: draft.slug },
            data: { status: "IN_TRANSIT", send_posting_group_id: crypto.randomUUID(), sent_by_id: "u1", sent_by: "u1@test.local", sent_at: new Date() },
        });
        await expect(transferService.cancel(draft.slug, { reason: "Batal", idempotency_key: key() }, MAKER)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        expect((await prisma.stockTransfer.findUniqueOrThrow({ where: { slug: draft.slug } })).status).toBe("IN_TRANSIT");
    });
});

describe("idempotency matrix on the draft writes (BR23, T08)", () => {
    test("create: a replay returns the same document with replayed true and stores one row", async () => {
        const input = rmDraft();
        const first = await transferService.create(input, MAKER);
        const second = await transferService.create(input, MAKER);

        expect(first.replayed).toBeUndefined();
        expect(second.replayed).toBe(true);
        expect(second.slug).toBe(first.slug);
        expect(await count()).toBe(1);
        expect(await events(first.slug)).toHaveLength(1);
    });

    test("create: the same key with another payload is IDEMPOTENCY_CONFLICT", async () => {
        const input = rmDraft();
        await transferService.create(input, MAKER);
        await expect(transferService.create({ ...input, notes: "lain" }, MAKER)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await count()).toBe(1);
    });

    test("create: parallel identical calls make one document; another actor with the same key makes another", async () => {
        const input = rmDraft();
        const results = await Promise.all(Array.from({ length: 6 }, () => transferService.create(input, MAKER)));
        expect(new Set(results.map((result) => result.slug)).size).toBe(1);
        expect(results.filter((result) => !result.replayed)).toHaveLength(1);
        expect(await count()).toBe(1);

        const other = await transferService.create(input, OTHER);
        expect(other.replayed).toBeUndefined();
        expect(other.slug).not.toBe(results[0]?.slug);
        expect(await count()).toBe(2);
    });

    test("edit, submit, and cancel replay, conflict, and run once in parallel", async () => {
        const draft = await transferService.create(rmDraft(), MAKER);
        const edit = { expected_version: 1, notes: "Baru", idempotency_key: key() };
        const edited = await transferService.edit(draft.slug, edit, MAKER);
        const replayedEdit = await transferService.edit(draft.slug, edit, MAKER);
        expect(replayedEdit).toMatchObject({ replayed: true, version: edited.version });
        await expect(transferService.edit(draft.slug, { ...edit, notes: "Lain" }, MAKER)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });

        const submit = { expected_version: edited.version, idempotency_key: key() };
        const submits = await Promise.all(Array.from({ length: 5 }, () => transferService.submit(draft.slug, submit, MAKER)));
        expect(submits.filter((result) => !result.replayed)).toHaveLength(1);
        expect((await transferService.submit(draft.slug, submit, MAKER)).replayed).toBe(true);
        await expect(transferService.submit(draft.slug, { ...submit, expected_version: 99 }, MAKER)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });

        const cancel = { reason: "Batal", idempotency_key: key() };
        const cancels = await Promise.all(Array.from({ length: 5 }, () => transferService.cancel(draft.slug, cancel, MAKER)));
        expect(cancels.filter((result) => !result.replayed)).toHaveLength(1);
        await expect(transferService.cancel(draft.slug, { ...cancel, reason: "Lain" }, MAKER)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
        expect((await events(draft.slug)).map((event) => event.action)).toEqual(["CREATE", "EDIT", "SUBMIT", "CANCEL"]);
    });

    test("the key is scoped per actor: another actor with the same submit key is not a replay", async () => {
        const draft = await transferService.create(rmDraft(), MAKER);
        const shared = key();
        await transferService.submit(draft.slug, { idempotency_key: shared }, MAKER);
        await expect(transferService.submit(draft.slug, { idempotency_key: shared }, OTHER)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
    });
});

describe("races with a Warehouse archive or role change (T07, flow.md → Lock order)", () => {
    const settle = <T,>(call: Promise<T>) => call.then((value) => ({ ok: true as const, value }), (reason: unknown) => ({ ok: false as const, reason }));

    test("create and edit wait for a held Warehouse FOR UPDATE archive and then see it", async () => {
        const draft = await transferService.create(rmDraft(), MAKER);
        const holder = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${fx.destination.id} FOR UPDATE`;
            await tx.warehouse.update({ where: { id: fx.destination.id }, data: { deleted_at: new Date() } });
        });
        const create = settle(transferService.create(rmDraft(), MAKER));
        const edit = settle(transferService.edit(draft.slug, { expected_version: 1, notes: "Baru", idempotency_key: key() }, MAKER));
        await waitForLockWaiters(2);
        await holder.release();

        const [created, edited] = await Promise.all([create, edit]);
        expect(created.ok).toBe(false);
        expect(edited.ok).toBe(false);
        for (const outcome of [created, edited]) expect(!outcome.ok && outcome.reason).toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
        expect(await count()).toBe(1);
        expect((await prisma.stockTransfer.findUniqueOrThrow({ where: { slug: draft.slug } })).version).toBe(1);
    });

    test("create waits for a held FOR UPDATE role change and sees the new role", async () => {
        const holder = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${fx.source.id} FOR UPDATE`;
            await tx.warehouse.update({ where: { id: fx.source.id }, data: { stock_role: "QC_INCOMING" } });
        });
        const create = settle(transferService.create(rmDraft(), MAKER));
        await waitForLockWaiters(1);
        await holder.release();

        const created = await create;
        expect(!created.ok && created.reason).toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
        expect(await count()).toBe(0);
    });

    test("an archive that waits for a held FOR SHARE lock of a create sees the new transfer", async () => {
        const holder = await holdWarehouseLock(fx.source.id, "SHARE");
        const archive = settle(import("../../../modules/application/warehouse/warehouse.service.js").then((m) => m.softDelete(fx.source.slug, "t@test.local", { all: true })));
        await waitForLockWaiters(1);
        const created = await transferService.create(rmDraft(), MAKER);
        await holder.release();
        const outcome = await archive;
        expect(created.status).toBe("DRAFT");
        expect(!outcome.ok && outcome.reason).toMatchObject({ statusCode: 409, code: "WAREHOUSE_HAS_TRANSFER" });
    });
});

describe("list, detail, and option reads (AC35, D10)", () => {
    test("list filters by source Warehouse and gives the counts per group from the other filters", async () => {
        const a = await transferService.create(rmDraft(), MAKER);
        await transferService.submit(a.slug, { idempotency_key: key() }, MAKER);
        await prisma.warehouseSupply.create({ data: { warehouse_id: fx.source.id, supplier_warehouse_id: fx.destination.id } });
        const b = await transferService.create(rmDraft({ source_warehouse_slug: fx.destination.slug, destination_warehouse_slug: fx.source.slug }), MAKER);
        await transferService.create(rmDraft(), MAKER);

        const bySource = await transferService.list({ source_warehouse: fx.source.slug, page: 1, take: 20, sortBy: "created_at", sortOrder: "desc" }, MAKER);
        expect(ResponseStockTransferListSchema.safeParse(bySource).success).toBe(true);
        expect(bySource.items.map((item) => item.slug).sort()).toEqual([a.slug, (await prisma.stockTransfer.findFirstOrThrow({ where: { source_warehouse_id: fx.source.id, status: "DRAFT" } })).slug].sort());
        expect(bySource.items.find((item) => item.slug === b.slug)).toBeUndefined();
        expect(bySource.group_counts).toMatchObject({ draft: 1, preparing: 1, completed: 0 });
        expect(bySource.total).toBe(2);

        const drafts = await transferService.list({ source_warehouse: fx.source.slug, status_group: "draft", page: 1, take: 20, sortBy: "created_at", sortOrder: "desc" }, MAKER);
        expect(drafts.total).toBe(1);
        expect(drafts.group_counts).toMatchObject({ draft: 1, preparing: 1 });
        expect(drafts.items[0]?.summary).toMatchObject({ line_count: 1, total_requested: 40, total_prepared: 0 });
    });

    test("list searches the number, sorts, pages, and takes up to 500", async () => {
        const rows = await Promise.all(Array.from({ length: 3 }, () => transferService.create(rmDraft(), MAKER)));
        const numbers = rows.map((row) => row.document_number).sort();
        const found = await transferService.list({ search: (numbers[1] ?? "").slice(4, 14), page: 1, take: 500, sortBy: "document_number", sortOrder: "asc", source_warehouse: fx.source.slug }, MAKER);
        expect(found.items.map((item) => item.document_number)).toContain(String(numbers[1]));
        const paged = await transferService.list({ page: 2, take: 2, sortBy: "document_number", sortOrder: "asc", source_warehouse: fx.source.slug }, MAKER);
        expect(paged.items.map((item) => item.document_number)).toEqual([String(numbers[2])]);
        expect(paged.total).toBe(3);
    });

    test("detail returns lines, receipts, outcomes, and the timeline; unknown slug is 404", async () => {
        const draft = await transferService.create(rmDraft(), MAKER);
        const detail = await transferService.detail(draft.slug, MAKER);
        expect(ResponseStockTransferSchema.safeParse(detail).success).toBe(true);
        expect(detail.receipts).toEqual([]);
        expect(detail.resolutions).toEqual([]);
        expect(detail.timeline?.[0]).toMatchObject({ action: "CREATE", status_after: "DRAFT", actor: { email: MAKER.email } });
        await expect(transferService.detail("tidak-ada", MAKER)).rejects.toMatchObject({ statusCode: 404, code: "NOT_FOUND" });
    });

    test("warehouse-options lists STANDARD, live Warehouses only", async () => {
        await prisma.warehouse.create({ data: { slug: "trf-t-qc2", name: "TRF-T QC2", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" } });
        const options = await transferService.warehouseOptions({ purpose: "filter" }, MAKER);
        const slugs = options.map((option) => option.slug);
        expect(slugs).toContain(fx.source.slug);
        expect(slugs).not.toContain("trf-t-qc2");
        expect(slugs).not.toContain("dalam-perjalanan");
    });

    test("item-options gives the GOOD and REJECT stock of the source in one read, and hides items without stock", async () => {
        await seedRmStock(fx.rm.id, fx.source.id, 60);
        await seedRmStock(fx.rm.id, fx.source.id, 5, "REJECT");
        await seedRmStock(fx.rm2.id, fx.destination.id, 9);
        const options = await transferService.itemOptions({ source_warehouse: fx.source.slug, entity_type: "RM" }, MAKER);
        expect(options).toEqual([{ slug: fx.rm.slug, code: expect.any(String), name: expect.any(String), good_qty: 60, reject_qty: 5 }]);
        const searched = await transferService.itemOptions({ source_warehouse: fx.source.slug, entity_type: "RM", search: "zzz-none" }, MAKER);
        expect(searched).toEqual([]);

        await seedFgStock(fx.fg.id, fx.fgWarehouses.source.id, 12);
        const fg = await transferService.itemOptions({ source_warehouse: fx.fgWarehouses.source.slug, entity_type: "FG" }, MAKER);
        expect(fg).toEqual([{ slug: fx.fg.slug, code: expect.any(String), name: expect.any(String), good_qty: 12, reject_qty: 0 }]);
        await expect(transferService.itemOptions({ source_warehouse: "tidak-ada", entity_type: "RM" }, MAKER)).rejects.toMatchObject({ statusCode: 400 });
    });
});

describe("abuse AB8 draft part and S10", () => {
    test("a stranger status, version, or counter in the input never reaches the row", async () => {
        const input = { ...rmDraft(), status: "IN_TRANSIT", sent_qty: 40 } as RequestStockTransferDTO;
        const created = await transferService.create(input, MAKER);
        expect(created).toMatchObject({ status: "DRAFT", version: 1 });
        expect(created.items?.[0]).toMatchObject({ sent_qty: 0, prepared_qty: 0 });
    });
});

describe("a replay returns the first result, not the current state (F2, S11)", () => {
    test("create, edit, and submit replay the state of their own step after later steps", async () => {
        const createInput = rmDraft();
        const created = await transferService.create(createInput, MAKER);
        const editInput = { expected_version: created.version, notes: "Baru", idempotency_key: key() };
        const edited = await transferService.edit(created.slug, editInput, MAKER);
        const submitInput = { expected_version: edited.version, idempotency_key: key() };
        const submitted = await transferService.submit(created.slug, submitInput, MAKER);
        await transferService.cancel(created.slug, { reason: "Batal", idempotency_key: key() }, MAKER);

        expect(await transferService.create(createInput, MAKER)).toMatchObject({ replayed: true, status: "DRAFT", version: 1, notes: null });
        expect(await transferService.edit(created.slug, editInput, MAKER)).toMatchObject({ replayed: true, status: "DRAFT", version: edited.version, notes: "Baru" });
        expect(await transferService.submit(created.slug, submitInput, MAKER)).toMatchObject({ replayed: true, status: "PACKING_LIST", version: submitted.version });
        expect((await transferService.detail(created.slug, MAKER)).status).toBe("CANCELLED");
    });
});

describe("be review r1: trashed items, item-option warehouse type, and the event key race (B1-F3, B1-F4, B1-F6)", () => {
    const fgDraft = (over: Partial<RequestStockTransferDTO> = {}): RequestStockTransferDTO => ({
        entity_type: "FG", source_warehouse_slug: fx.fgWarehouses.source.slug, destination_warehouse_slug: fx.fgWarehouses.destination.slug,
        items: [{ item_slug: fx.fg.slug, stock_condition: "GOOD", qty: 3 }], idempotency_key: key(), ...over,
    });

    test("B1-F3: a trashed FG is refused by create and edit and hidden from the item options", async () => {
        await seedFgStock(fx.fg.id, fx.fgWarehouses.source.id, 20);
        const ok = await transferService.create(fgDraft(), MAKER);
        expect((await transferService.itemOptions({ source_warehouse: fx.fgWarehouses.source.slug, entity_type: "FG" }, MAKER)).map((item) => item.slug)).toEqual([fx.fg.slug]);

        await prisma.finishGood.update({ where: { id: fx.fg.id }, data: { deleted_at: new Date() } });

        await expect(transferService.create(fgDraft(), MAKER)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
        await expect(transferService.edit(ok.slug, { expected_version: ok.version, items: [{ item_slug: fx.fg.slug, stock_condition: "GOOD", qty: 1 }], idempotency_key: key() }, MAKER))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
        expect(await transferService.itemOptions({ source_warehouse: fx.fgWarehouses.source.slug, entity_type: "FG" }, MAKER)).toEqual([]);
        await prisma.finishGood.update({ where: { id: fx.fg.id }, data: { deleted_at: null } });
    });

    test("B1-F6: the item options refuse a source Warehouse that does not hold the entity type", async () => {
        await expect(transferService.itemOptions({ source_warehouse: fx.fgWarehouses.source.slug, entity_type: "RM" }, MAKER)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
        await expect(transferService.itemOptions({ source_warehouse: fx.source.slug, entity_type: "FG" }, MAKER)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
        expect(await transferService.itemOptions({ source_warehouse: fx.source.slug, entity_type: "RM" }, MAKER)).toEqual([]);
    });

    test("B1-F4: one key used for two transfers at once answers 409 IDEMPOTENCY_CONFLICT for the loser, never 500", async () => {
        const second = await prisma.warehouse.create({ data: { slug: `trf-t-src2-${Date.now()}`, name: "TRF-T src2", type: ["RAW_MATERIAL"] } });
        const third = await prisma.warehouse.create({ data: { slug: `trf-t-dst2-${Date.now()}`, name: "TRF-T dst2", type: ["RAW_MATERIAL"] } });
        await prisma.warehouseSupply.create({ data: { warehouse_id: third.id, supplier_warehouse_id: second.id } });
        const a = await transferService.create(rmDraft(), MAKER);
        const b = await transferService.create(rmDraft({ source_warehouse_slug: second.slug, destination_warehouse_slug: third.slug }), MAKER);
        const shared = key();
        // The first edit passes its replay check, then waits for the Warehouse lock; the second commits its event row meanwhile.
        const holder = await holdWarehouseLock(fx.destination.id, "UPDATE");
        let results: Array<PromiseSettledResult<unknown>> = [];
        try {
            const first = transferService.edit(a.slug, { expected_version: a.version, notes: "A", idempotency_key: shared }, MAKER).then((value) => ({ value }), (reason: unknown) => { throw reason; });
            await waitForLockWaiters(1);
            const winner = await transferService.edit(b.slug, { expected_version: b.version, notes: "B", idempotency_key: shared }, MAKER);
            expect(winner.slug).toBe(b.slug);
            await holder.release();
            results = await Promise.allSettled([first]);
        } finally {
            await holder.release().catch(() => undefined);
        }

        expect(results[0]).toMatchObject({ status: "rejected", reason: { statusCode: 409, code: "IDEMPOTENCY_CONFLICT" } });
        expect((await prisma.stockTransfer.findUniqueOrThrow({ where: { slug: a.slug } })).notes).toBeNull();
        expect(await prisma.stockTransferEvent.count({ where: { idempotency_key: shared } })).toBe(1);
    });
});

describe("an edit with one key runs once in parallel (B4-F4, T08)", () => {
    test("parallel identical edits make one change", async () => {
        const created = await transferService.create(rmDraft(), MAKER);
        const input = { expected_version: created.version, notes: "Paralel", idempotency_key: key() };
        const results = await Promise.all(Array.from({ length: 5 }, () => transferService.edit(created.slug, input, MAKER)));
        expect(results.filter((result) => !result.replayed)).toHaveLength(1);
        expect(await prisma.stockTransferEvent.count({ where: { transfer: { slug: created.slug }, action: "EDIT" } })).toBe(1);
        expect((await prisma.stockTransfer.findUniqueOrThrow({ where: { slug: created.slug } })).version).toBe(created.version + 1);
    });
});
