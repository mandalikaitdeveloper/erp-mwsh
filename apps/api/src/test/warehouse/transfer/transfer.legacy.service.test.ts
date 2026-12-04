import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { warehouseRoleKeys } from "@erp/shared/rbac/warehouse-roles";
import { transfers } from "../../fixtures/transfer-api.js";
import * as warehouseService from "../../../modules/application/warehouse/warehouse.service.js";
import { detail, list } from "../../../modules/application/warehouse/transfer/transfer.service.js";
import {
    QueryStockTransferSchema, RequestStockTransferSchema, ResponseStockTransferSchema, type RequestStockTransferDTO, type ResponseStockTransferDTO,
} from "../../../modules/application/warehouse/transfer/transfer.schema.js";
import type { TransferActor } from "../../../modules/application/warehouse/transfer/internal/transfer.shared.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { cleanupTransferFixtures, itemBalance, newLegacyTransfer, seedItemStock, seedRmStock, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";

// S7c1 legacy branch (item-stock README BR12, BR49, AC99, AC100; transfer flow.md → S7c1; ARC decisions (f) and (h)).
// A document made before S7c1 (LEGACY) stays readable and keeps the old ledger path until it ends (A30). The API
// creates no new LEGACY document, so these tests build one with the fixture (test code only).

// `warehouse:read` gives the scope of all Warehouses (transfer BR28).
const staff = (id: string, email: string): TransferActor =>
    ({ id, email, perms: [...warehouseRoleKeys("staff"), "warehouse:read"], is_system: false });
const head = (id: string, email: string): TransferActor =>
    ({ id, email, perms: [...warehouseRoleKeys("head"), "warehouse:read"], is_system: false });
const U = {
    maker: staff("cccccccc-0000-0000-0000-000000000001", "lg1-maker@test.local"),
    preparer: staff("cccccccc-0000-0000-0000-000000000002", "lg2-prep@test.local"),
    approver: head("cccccccc-0000-0000-0000-000000000003", "lg3-approver@test.local"),
    sender: staff("cccccccc-0000-0000-0000-000000000004", "lg4-sender@test.local"),
};

let fx: TransferFixture;
let transit: { id: string };
beforeEach(async () => { await cleanupTransferFixtures(); await resetTransferPolicy(); transit = await ensureSystemWarehouse(); fx = await seedTransferFixture(); });
afterEach(async () => { await cleanupTransferFixtures(); await resetTransferPolicy(); });

const key = () => crypto.randomUUID();
const act = (over: { expected_version?: number; reason?: string } = {}) => ({ idempotency_key: key(), ...over });
const statusOf = async (slug: string) => (await prisma.stockTransfer.findUniqueOrThrow({ where: { slug } })).status;
const versionOf = async (slug: string) => (await prisma.stockTransfer.findUniqueOrThrow({ where: { slug } })).version;

async function legacyDraft(qty = 40): Promise<ResponseStockTransferDTO> {
    const created = await newLegacyTransfer({
        entity_type: "RM", source: fx.source, destination: fx.destination, actor: U.maker, lines: [{ item_id: fx.rm.id, qty }],
    });
    return detail(created.slug, U.maker);
}

async function itemDraft(qty: number): Promise<ResponseStockTransferDTO> {
    return transfers.create({
        entity_type: "RM", source_warehouse_slug: fx.source.slug, destination_warehouse_slug: fx.destination.slug,
        items: [{ item_id: fx.itemRm.id, qty }], idempotency_key: key(),
    }, U.maker);
}

// The reduction endpoint lowers a reservation to 0. Here the draft is set to Dipesan 0 by hand: lines and balance together.
async function lowerToZero(slug: string): Promise<void> {
    await prisma.stockTransferItem.updateMany({ where: { transfer: { slug } }, data: { reserved_qty: 0 } });
    await prisma.$executeRaw`UPDATE item_stock_balances SET reserved_qty = 0 WHERE item_id = ${fx.itemRm.id} AND warehouse_id = ${fx.source.id}`;
}

const stepCodes = async (slug: string, actor = U.maker) => ((await detail(slug, actor)).next_steps ?? []).map((step) => step.code);
const myTasks = async (actor = U.maker) =>
    (await list(QueryStockTransferSchema.parse({ status_group: "my_tasks", take: 500 }), actor)).items.map((item) => item.slug);

describe("AC100: a LEGACY document stays readable with its data unchanged (BR49, A30)", () => {
    test("the detail and the list show the LEGACY document and its lines as written", async () => {
        const created = await legacyDraft(40);

        const shown = await detail(created.slug, U.maker);
        expect(ResponseStockTransferSchema.safeParse(shown).success).toBe(true);
        expect(shown).toMatchObject({ stock_domain: "LEGACY", entity_type: "RM", status: "DRAFT", version: 1 });
        expect(shown.items).toHaveLength(1);
        expect(shown.items?.[0]).toMatchObject({ requested_qty: 40, reserved_qty: 0, stock_condition: "GOOD" });

        const listed = await list(QueryStockTransferSchema.parse({ take: 500 }), U.maker);
        expect(listed.items.map((row) => row.slug)).toContain(created.slug);
        expect(listed.items.find((row) => row.slug === created.slug)).toMatchObject({ stock_domain: "LEGACY", entity_type: "RM", status: "DRAFT" });
        expect(await prisma.stockTransferItem.count({ where: { transfer: { slug: created.slug }, stock_domain: "LEGACY", rm_id: fx.rm.id } })).toBe(1);
    });

    test("a LEGACY Send posts through the old ledger (RMStock and the system Warehouse), not the item ledger", async () => {
        await seedRmStock(fx.rm.id, fx.source.id, 100);
        const draft = await legacyDraft(40);
        const packing = await transfers.submit(draft.slug, act({ expected_version: draft.version }), U.maker);
        const prepared = await transfers.prepare(packing.slug, { items: [{ line_id: packing.items![0]!.id, prepared_qty: 35 }], idempotency_key: key() }, U.preparer);
        const pending = await transfers.requestSend(packing.slug, act({ expected_version: prepared.version }), U.preparer);
        const ready = await transfers.approveSend(packing.slug, act({ expected_version: pending.version }), U.approver);

        const sent = await transfers.send(packing.slug, act({ expected_version: ready.version }), U.sender);

        expect(sent).toMatchObject({ status: "IN_TRANSIT", stock_domain: "LEGACY" });
        const rmAt = async (locationId: string) =>
            Number((await prisma.rMStock.findFirst({ where: { rm_id: fx.rm.id, location_id: locationId, stock_condition: "GOOD" } }))?.qty ?? 0);
        expect(await rmAt(fx.source.id)).toBe(65);
        expect(await rmAt(transit.id)).toBe(35);
        expect(await prisma.itemStockMovement.count({ where: { stock_transfer: { slug: sent.slug } } })).toBe(0);
        expect(await prisma.stockMovement.count({ where: { entity_id: fx.rm.id, location_id: transit.id } })).toBeGreaterThan(0);
    });
});

describe("BR49, AC99: a request cannot create a LEGACY document", () => {
    test("a create body with item_slug, rm_id, or fg_id is refused by the schema and no document is written", () => {
        const body = { entity_type: "RM", source_warehouse_slug: "a", destination_warehouse_slug: "b", idempotency_key: key() };
        for (const line of [{ item_slug: fx.rm.slug, stock_condition: "GOOD", qty: 5 }, { rm_id: fx.rm.id, qty: 5 }, { fg_id: fx.fg.id, qty: 5 }]) {
            const parsed = RequestStockTransferSchema.safeParse({ ...body, items: [line] });
            expect(parsed.success).toBe(false);
        }
    });
});

describe("decision (f): a LEGACY draft cannot be edited", () => {
    test("PUT on a LEGACY draft answers 409 STOCK_TRANSFER_DOMAIN_INVALID and changes nothing", async () => {
        const draft = await legacyDraft(40);
        const body: RequestStockTransferDTO = {
            entity_type: "RM", source_warehouse_slug: fx.source.slug, destination_warehouse_slug: fx.destination.slug,
            items: [{ item_id: fx.itemRm.id, qty: 3 }], idempotency_key: key(), expected_version: draft.version,
        };

        await expect(transfers.edit(draft.slug, body, U.maker)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_DOMAIN_INVALID" });

        expect(await versionOf(draft.slug)).toBe(1);
        expect(await prisma.stockTransferItem.count({ where: { transfer: { slug: draft.slug }, rm_id: fx.rm.id, requested_qty: 40 } })).toBe(1);
    });

    test("a LEGACY draft keeps its other actions: submit and cancel run on the old path", async () => {
        const draft = await legacyDraft(40);
        const packing = await transfers.submit(draft.slug, act({ expected_version: draft.version }), U.maker);
        expect(packing).toMatchObject({ status: "PACKING_LIST", stock_domain: "LEGACY" });

        const other = await legacyDraft(10);
        const cancelled = await transfers.cancel(other.slug, act({ reason: "Batal", expected_version: other.version }), U.maker);
        expect(cancelled).toMatchObject({ status: "CANCELLED" });
    });
});

describe("decision (h), AC109: the server omits Ajukan for an ITEM draft with Dipesan 0 on every line", () => {
    test("the detail lists SUBMIT while a line has Dipesan above 0, and omits it at Dipesan 0", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const draft = await itemDraft(6);
        expect(await stepCodes(draft.slug)).toContain("SUBMIT");

        await lowerToZero(draft.slug);

        expect(await stepCodes(draft.slug)).not.toContain("SUBMIT");
        expect(await itemBalance(fx.itemRm.id, fx.source.id)).toEqual({ qty: 10, reserved: 0 });
    });

    test("a draft with two lines keeps SUBMIT when one line still has Dipesan above 0", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        await seedItemStock(fx.itemRm2, "RM", fx.source.id, 10);
        const draft = await transfers.create({
            entity_type: "RM", source_warehouse_slug: fx.source.slug, destination_warehouse_slug: fx.destination.slug,
            items: [{ item_id: fx.itemRm.id, qty: 4 }, { item_id: fx.itemRm2.id, qty: 4 }], idempotency_key: key(),
        }, U.maker);
        await prisma.stockTransferItem.updateMany({ where: { transfer: { slug: draft.slug }, item_id: fx.itemRm.id }, data: { reserved_qty: 0 } });

        expect(await stepCodes(draft.slug)).toContain("SUBMIT");
    });

    test("the list row and the Perlu Tindakan Saya filter agree with the detail", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const reserved = await itemDraft(3);
        const empty = await itemDraft(2);
        await prisma.stockTransferItem.updateMany({ where: { transfer: { slug: empty.slug } }, data: { reserved_qty: 0 } });

        const tasks = await myTasks();
        expect(tasks).toContain(reserved.slug);
        expect(tasks).not.toContain(empty.slug);

        const rows = (await list(QueryStockTransferSchema.parse({ take: 500 }), U.maker)).items;
        const codesOf = (slug: string) => (rows.find((row) => row.slug === slug)?.next_steps ?? []).map((step) => step.code);
        expect(codesOf(reserved.slug)).toContain("SUBMIT");
        expect(rows.some((row) => row.slug === empty.slug)).toBe(true);
        expect(codesOf(empty.slug)).not.toContain("SUBMIT");
    });

    test("a LEGACY draft keeps SUBMIT: it has no reservation (A30)", async () => {
        const draft = await legacyDraft(40);

        expect(await stepCodes(draft.slug)).toContain("SUBMIT");
        expect(await myTasks()).toContain(draft.slug);
        expect(await statusOf(draft.slug)).toBe("DRAFT");
    });
});

describe("BR12: a Warehouse type change ignores ITEM transfers (the guard of a LEGACY document stays)", () => {
    // Both Warehouses hold both types, so the supply route stays valid when the source drops one type (BR3).
    beforeEach(async () => {
        await prisma.warehouse.updateMany({ where: { id: { in: [fx.source.id, fx.destination.id] } }, data: { type: ["RAW_MATERIAL", "FINISH_GOODS"] } });
    });

    test("dropping RAW_MATERIAL passes while only an open ITEM transfer of RM names the Warehouse", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const draft = await itemDraft(4);

        const updated = await warehouseService.update(fx.source.slug, { type: ["FINISH_GOODS"] }, "lg-actor@test.local", { all: true });

        expect(updated.type).toEqual(["FINISH_GOODS"]);
        expect(await statusOf(draft.slug)).toBe("DRAFT");
        expect(await itemBalance(fx.itemRm.id, fx.source.id)).toEqual({ qty: 10, reserved: 4 });
    });

    test("dropping RAW_MATERIAL is refused while an open LEGACY RM transfer names the Warehouse", async () => {
        await legacyDraft(40);

        await expect(warehouseService.update(fx.source.slug, { type: ["FINISH_GOODS"] }, "lg-actor@test.local", { all: true }))
            .rejects.toMatchObject({ statusCode: 409, code: "WAREHOUSE_HAS_TRANSFER" });
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: fx.source.id } })).type).toEqual(["RAW_MATERIAL", "FINISH_GOODS"]);
    });
});
