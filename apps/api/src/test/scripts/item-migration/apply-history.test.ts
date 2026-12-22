import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { runApply, STAGES } from "../../../../scripts/item-migration/apply.js";
import { runDryRun } from "../../../../scripts/item-migration/index.js";
import type { Stage } from "../../../../scripts/item-migration/stage.js";
import {
    createFgStock, createLegacyAttachment, createLegacyConditionDocument, createLegacyMovement, createLegacyOpname, createLegacyTransfer, createLegacyTransferLine,
    createOutlet, createRmStock, createWarehouse, cutoverMonthDate,
} from "./legacy-fixture.js";
import { itemBySku, resetApplyWorld, seedFg, seedPair, seedRm } from "./apply-fixture.js";
import { seedPoChain } from "./key-table-fixture.js";

// S12f stages 6a–6g of `item:migrate` (data.md §9, flow.md §6): pre-cutover history copied to item keys, legacy documents
// converted in place, receipt links moved, and the control totals of BR35. No stage posts a movement or moves a balance.

beforeEach(resetApplyWorld);
afterEach(resetApplyWorld);

const lines = (result: { lines: string[] }): string => result.lines.join("\n");
/** "ok" for exit code 0, else the printed lines: a failed assertion then shows why the run was refused. */
const outcome = (result: { exitCode: number; lines: string[] }): string => (result.exitCode === 0 ? "ok" : lines(result));
const NOV = new Date("2026-11-01T00:00:00.000Z");
const historyStage = (): Stage => STAGES.find((stage) => stage.name === "history")!;

/** Replaces the history stage by a stage that runs it, then does `after` inside the same transaction. */
function withTamper(after: (tx: Parameters<Stage["run"]>[0]["tx"]) => Promise<void>): Stage[] {
    const real = historyStage();
    const tampered: Stage = {
        name: "history",
        async run(context) {
            await real.run(context);
            await after(context.tx);
        },
        totals: (context) => real.totals(context),
    };
    return STAGES.map((stage) => (stage === real ? tampered : stage));
}

describe("history movements (BR30)", () => {
    test("AC48: a legacy OUT movement of RM FO-GOR becomes one history row; the live balance stays at the opening 900", async () => {
        const rm = await seedRm("FO-GOR");
        const warehouse = await createWarehouse();
        await createRmStock(rm.id, warehouse, 900, await cutoverMonthDate());
        const createdAt = new Date("2026-11-05T10:00:00.000Z");
        const movement = await createLegacyMovement({
            entity_type: "RM", entity_id: rm.id, location_id: warehouse, type: "OUT", qty: 50, qty_before: 200, qty_after: 150, period_month: NOV, created_at: createdAt,
        });

        const result = await runApply(prisma, { mapping: null });

        expect(outcome(result)).toBe("ok");
        const item = (await itemBySku("FO-GOR"))!;
        const history = await prisma.itemStockHistoryMovement.findMany({ where: { item_id: item.id } });
        expect(history).toHaveLength(1);
        expect(history[0]).toMatchObject({
            id: movement.id, item_type: "RM", source_type: "RM", warehouse_id: warehouse, outlet_id: null, movement_type: "OUT", stock_condition: "GOOD",
            reason: "imig test", actor: "imig-test",
        });
        expect([Number(history[0]!.qty), Number(history[0]!.qty_before), Number(history[0]!.qty_after)]).toEqual([50, 200, 150]);
        expect(history[0]!.period_month.toISOString()).toBe(NOV.toISOString());
        expect(history[0]!.created_at.toISOString()).toBe(createdAt.toISOString());
        const balance = await prisma.itemStockBalance.findFirst({ where: { item_id: item.id, warehouse_id: warehouse } });
        expect(Number(balance!.qty)).toBe(900);
        expect(await prisma.itemStockMovement.count({ where: { item_id: item.id } })).toBe(1);
    });

    test("AC49: a paired RM movement names the FG item and keeps IN 40", async () => {
        const { rm } = await seedPair("A10M-CHA");
        const warehouse = await createWarehouse();
        await createLegacyMovement({ entity_type: "RM", entity_id: rm.id, location_id: warehouse, type: "IN", qty: 40, qty_before: 0, qty_after: 40, period_month: NOV });

        const result = await runApply(prisma, { mapping: null });

        expect(outcome(result)).toBe("ok");
        const item = (await itemBySku("A10M-CHA"))!;
        expect(item.type).toBe("FG");
        const history = await prisma.itemStockHistoryMovement.findMany({ where: { item_id: item.id } });
        expect(history).toHaveLength(1);
        expect(history[0]).toMatchObject({ item_type: "FG", source_type: "RM", movement_type: "IN" });
        expect(Number(history[0]!.qty)).toBe(40);
    });

    test("a correction link, a condition document, and a reference keep their targets", async () => {
        const fg = await seedFg("GOR-30");
        const warehouse = await createWarehouse();
        const document = await createLegacyConditionDocument({ document_number: "RJF-202611-00002", entity_type: "FG", entity_id: fg.id, location_id: warehouse, qty: 2 });
        const original = await createLegacyMovement({ entity_type: "FG", entity_id: fg.id, location_id: warehouse, type: "IN", qty: 9, qty_before: 0, qty_after: 9, period_month: NOV });
        const correction = await createLegacyMovement({
            entity_type: "FG", entity_id: fg.id, location_id: warehouse, type: "CORRECTION", qty: 1, qty_before: 9, qty_after: 8, period_month: NOV,
            correction_of_id: original.id, condition_document_id: document.id, ref_type: "PO", ref_id: 7,
        });

        const result = await runApply(prisma, { mapping: null });

        expect(outcome(result)).toBe("ok");
        const row = (await prisma.itemStockHistoryMovement.findUnique({ where: { id: correction.id } }))!;
        expect(row).toMatchObject({ correction_of_id: original.id, condition_document_id: document.id, ref_type: "PO", ref_id: 7 });
    });
});

describe("history snapshots (BR31)", () => {
    test("AC50: three snapshot rows for an FG and its paired RM, none merged", async () => {
        const { fg, rm } = await seedPair("GOR-30");
        const warehouse = await createWarehouse();
        const sep = new Date("2026-09-01T00:00:00.000Z");
        const oct = new Date("2026-10-01T00:00:00.000Z");
        await createFgStock(fg.id, warehouse, 120, sep);
        await createFgStock(fg.id, warehouse, 80, oct);
        await createRmStock(rm.id, warehouse, 30, oct);

        const result = await runApply(prisma, { mapping: null });

        expect(outcome(result)).toBe("ok");
        const item = (await itemBySku("GOR-30"))!;
        const rows = await prisma.itemStockHistorySnapshot.findMany({ where: { item_id: item.id }, orderBy: [{ period_month: "asc" }, { source_type: "asc" }] });
        expect(rows.map((row) => [row.period_month.toISOString().slice(0, 7), row.source_type, Number(row.qty)])).toEqual([
            ["2026-09", "FG", 120], ["2026-10", "FG", 80], ["2026-10", "RM", 30],
        ]);
        expect(rows.every((row) => row.warehouse_id === warehouse && row.outlet_id === null && row.item_type === "FG")).toBe(true);
    });

    test("a snapshot at an outlet keeps the outlet id", async () => {
        const fg = await seedFg("GOR-30");
        const outlet = await createOutlet();
        await createFgStock(fg.id, outlet, 4, new Date("2026-10-01T00:00:00.000Z"));

        const result = await runApply(prisma, { mapping: null });

        expect(outcome(result)).toBe("ok");
        const rows = await prisma.itemStockHistorySnapshot.findMany();
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ outlet_id: outlet, warehouse_id: null });
    });
});

describe("legacy documents (BR32)", () => {
    test("AC51: a POSTED opname with 400 lines becomes an item opname; no movement is posted", async () => {
        const warehouse = await createWarehouse();
        const opname = await createLegacyOpname("POSTED", "SO-202612-00001", warehouse);
        const rms: string[] = [];
        for (let index = 0; index < 400; index += 1) rms.push((await seedRm(`OP-${String(index).padStart(3, "0")}`)).id);
        await prisma.stockOpnameItem.createMany({
            data: rms.map((id) => ({ stock_opname_id: opname.id, stock_domain: "LEGACY" as const, entity_type: "RM" as const, entity_id: id, system_qty: 10, counted_qty: 9 })),
        });

        const result = await runApply(prisma, { mapping: null });

        expect(outcome(result)).toBe("ok");
        const converted = (await prisma.stockOpname.findUnique({ where: { id: opname.id }, include: { items: true } }))!;
        expect(converted).toMatchObject({ document_number: "SO-202612-00001", status: "POSTED", stock_domain: "ITEM", stock_period: null });
        expect(converted.items).toHaveLength(400);
        expect(converted.items.every((line) => line.stock_domain === "ITEM" && line.item_id !== null && line.item_type === "RM" && line.entity_id === null && line.entity_type === null)).toBe(true);
        expect(await prisma.itemStockMovement.count()).toBe(0);
        expect(await prisma.stockOpname.count({ where: { stock_domain: "LEGACY" } })).toBe(0);
    });

    test("AC52: an open LEGACY opname refuses the dry run and the apply run; nothing is written", async () => {
        const warehouse = await createWarehouse();
        const rm = await seedRm("FO-GOR");
        await createLegacyMovement({ entity_type: "RM", entity_id: rm.id, location_id: warehouse, type: "IN", qty: 1, qty_before: 0, qty_after: 1, period_month: NOV });
        await createLegacyOpname("COUNTING","SO-202612-00002", warehouse);

        const dry = await runDryRun(prisma, { mapping: null });
        expect(dry.exitCode).toBe(1);
        expect(dry.preconditionRefusals.map((refusal) => refusal.kind)).toEqual(["OPNAME_OPEN"]);

        const result = await runApply(prisma, { mapping: null });
        expect(result.exitCode).toBe(1);
        expect(await prisma.item.count()).toBe(0);
        expect(await prisma.itemStockHistoryMovement.count()).toBe(0);
        expect(await prisma.stockOpname.count({ where: { stock_domain: "LEGACY" } })).toBe(1);
    });

    test("AC63: a COMPLETED transfer becomes an item transfer with item lines; no movement is posted", async () => {
        const rm = await seedRm("FO-GOR");
        const fg = await seedFg("GOR-30");
        const source = await createWarehouse();
        const destination = await createWarehouse();
        const transfer = await createLegacyTransfer("COMPLETED", "TRF-202610-00001", [source, destination]);
        await createLegacyTransferLine(transfer.id, { rm_id: rm.id, requested_qty: 100, sent_qty: 100, received_qty: 100 });
        await createLegacyTransferLine(transfer.id, { fg_id: fg.id, requested_qty: 20, sent_qty: 20, received_qty: 20 });

        const result = await runApply(prisma, { mapping: null });

        expect(outcome(result)).toBe("ok");
        const converted = (await prisma.stockTransfer.findUnique({ where: { id: transfer.id }, include: { items: true } }))!;
        expect(converted).toMatchObject({ document_number: "TRF-202610-00001", status: "COMPLETED", stock_domain: "ITEM" });
        const foGor = (await itemBySku("FO-GOR"))!;
        const gor30 = (await itemBySku("GOR-30"))!;
        const byItem = new Map(converted.items.map((line) => [line.item_id, line] as const));
        expect(converted.items).toHaveLength(2);
        expect(Number(byItem.get(foGor.id)!.sent_qty)).toBe(100);
        expect(Number(byItem.get(foGor.id)!.received_qty)).toBe(100);
        expect(Number(byItem.get(gor30.id)!.sent_qty)).toBe(20);
        expect(Number(byItem.get(gor30.id)!.received_qty)).toBe(20);
        expect(converted.items.every((line) => Number(line.reserved_qty) === 0 && line.stock_domain === "ITEM" && line.rm_id === null && line.fg_id === null && line.stock_condition === "GOOD")).toBe(true);
        expect(await prisma.itemStockMovement.count()).toBe(0);
        expect(await prisma.stockTransfer.count({ where: { stock_domain: "LEGACY" } })).toBe(0);
    });

    test("AC64: a condition document is copied with its live attachment; the deleted one is listed by the dry run and not copied", async () => {
        const fg = await seedFg("GOR-30");
        const warehouse = await createWarehouse();
        const document = await createLegacyConditionDocument({ document_number: "RJF-202611-00001", entity_type: "FG", entity_id: fg.id, location_id: warehouse, qty: 5 });
        await createLegacyAttachment(document.id, { file_key: "imig/live-1.pdf" });
        const deleted = await createLegacyAttachment(document.id, { file_key: "imig/deleted-1.pdf", deleted_at: new Date("2026-11-12T00:00:00.000Z") });

        const dry = await runDryRun(prisma, { mapping: null });
        expect(dry.exitCode).toBe(0);
        expect(lines(dry)).toContain(deleted.id);
        const result = await runApply(prisma, { mapping: null });

        expect(outcome(result)).toBe("ok");
        const copied = (await prisma.itemStockConditionDocument.findUnique({ where: { id: document.id }, include: { attachments: true } }))!;
        const item = (await itemBySku("GOR-30"))!;
        expect(copied).toMatchObject({
            document_number: "RJF-202611-00001", item_id: item.id, item_type: "FG", warehouse_id: warehouse, outlet_id: null, operation: "RECLASSIFY",
            from_condition: "GOOD", to_condition: "REJECT", status: "POSTED",
        });
        expect(Number(copied.qty)).toBe(5);
        expect(copied.attachments.map((attachment) => attachment.file_key)).toEqual(["imig/live-1.pdf"]);
        expect(await prisma.itemStockDocumentAttachment.count({ where: { file_key: "imig/deleted-1.pdf" } })).toBe(0);
    });
});

describe("receipt link (BR33)", () => {
    test("AC53: a receipt line that pointed at the legacy movement points at its history row", async () => {
        const rm = await seedRm("FO-GOR");
        const warehouse = await createWarehouse();
        const movement = await createLegacyMovement({ entity_type: "RM", entity_id: rm.id, location_id: warehouse, type: "IN", qty: 10, qty_before: 0, qty_after: 10, period_month: NOV });
        const { poId } = await seedPoChain(rm.id);
        const line = (await prisma.purchaseReceiptItem.findFirst({ where: { po_id: poId } }))!;
        await prisma.purchaseReceiptItem.update({ where: { id: line.id }, data: { stock_movement_id: movement.id } });

        const result = await runApply(prisma, { mapping: null });

        expect(outcome(result)).toBe("ok");
        const moved = (await prisma.purchaseReceiptItem.findUnique({ where: { id: line.id } }))!;
        expect(moved.item_stock_history_movement_id).toBe(movement.id);
        expect(moved.stock_movement_id).toBeNull();
        expect(result.report.control_totals).toContainEqual({ name: "history_receipt_links", source: "1", target: "1" });
    });
});

describe("control totals and refusals (BR35, AB1, AB8)", () => {
    async function seedSomeHistory() {
        const { fg, rm } = await seedPair("GOR-30");
        const warehouse = await createWarehouse();
        await createRmStock(rm.id, warehouse, 30, await cutoverMonthDate());
        await createFgStock(fg.id, warehouse, 80, new Date("2026-10-01T00:00:00.000Z"));
        await createLegacyMovement({ entity_type: "RM", entity_id: rm.id, location_id: warehouse, type: "IN", qty: 40, qty_before: 0, qty_after: 40, period_month: NOV });
        await createLegacyMovement({ entity_type: "FG", entity_id: fg.id, location_id: warehouse, type: "OUT", qty: 5, qty_before: 40, qty_after: 35, period_month: NOV });
        return { fg, rm, warehouse };
    }

    test("a run reports every history total with equal source and target", async () => {
        await seedSomeHistory();

        const result = await runApply(prisma, { mapping: null });

        expect(outcome(result)).toBe("ok");
        const totals = result.report.control_totals ?? [];
        const names = totals.map((total) => total.name);
        for (const name of [
            "history_movement_rows", "history_movement_qty:2026-11:IN", "history_movement_qty:2026-11:OUT", "history_snapshot_rows", "history_snapshot_qty:2026-10:GOOD",
            "history_documents:OPNAME", "history_documents:TRANSFER", "history_documents:CONDITION", "history_receipt_links", "legacy_documents_left",
            "live_balance_hash", "history_movement_hash", "history_snapshot_hash", "history_document_line_hash:OPNAME", "history_document_line_hash:TRANSFER", "history_condition_document_hash",
        ]) expect(names).toContain(name);
        const history = totals.filter((total) => total.name.startsWith("history_") || total.name === "live_balance_hash" || total.name === "legacy_documents_left");
        expect(history.every((total) => total.source === total.target)).toBe(true);
    });

    test("AC57: one missing history row refuses the run, names the stage total, and writes nothing", async () => {
        await seedSomeHistory();
        const stages = withTamper(async (tx) => {
            await tx.$executeRaw`DELETE FROM item_stock_history_movements WHERE id = (SELECT min(id) FROM item_stock_history_movements)`;
        });

        const result = await runApply(prisma, { mapping: null, stages });

        expect(result.exitCode).toBe(1);
        expect(lines(result)).toContain("history_movement_rows");
        expect(await prisma.item.count()).toBe(0);
        expect(await prisma.itemStockHistoryMovement.count()).toBe(0);
        expect(await prisma.itemStockHistorySnapshot.count()).toBe(0);
    });

    test("AB8: the balances after the history stages equal the balances before; a changed balance refuses the run", async () => {
        await seedSomeHistory();

        const ok = await runApply(prisma, { mapping: null });
        expect(ok.exitCode).toBe(0);
        const hash = (ok.report.control_totals ?? []).find((total) => total.name === "live_balance_hash")!;
        expect(hash.source).toBe(hash.target);
        expect(hash.source).toMatch(/^[0-9a-f]{32}$/);

        await resetApplyWorld();
        await seedSomeHistory();
        const tampered = withTamper(async (tx) => {
            await tx.$executeRaw`UPDATE item_stock_balances SET qty = qty + 1`;
        });
        const bad = await runApply(prisma, { mapping: null, stages: tampered });
        expect(bad.exitCode).toBe(1);
        expect(lines(bad)).toContain("live_balance_hash");
        expect(await prisma.item.count()).toBe(0);
    });

    test("AB1: a second run is refused and the history tables do not change", async () => {
        await seedSomeHistory();
        const first = await runApply(prisma, { mapping: null });
        expect(first.exitCode).toBe(0);
        const before = [await prisma.itemStockHistoryMovement.count(), await prisma.itemStockHistorySnapshot.count()];
        expect(before[0]).toBeGreaterThan(0);

        const second = await runApply(prisma, { mapping: null });

        expect(second.exitCode).toBe(1);
        expect(lines(second)).toContain("item_stock_history_movements");
        expect([await prisma.itemStockHistoryMovement.count(), await prisma.itemStockHistorySnapshot.count()]).toEqual(before);
    });
});
