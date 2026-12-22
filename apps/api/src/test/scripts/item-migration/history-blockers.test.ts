import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { runDryRun } from "../../../../scripts/item-migration/index.js";
import { collectBlockers, emptyMapping, type LegacySnapshot } from "../../../../scripts/item-migration/blockers.js";
import {
    createLegacyConditionDocument, createLegacyMovement, createLegacyOpname, createLegacyTransfer, createLegacyTransferLine, createWarehouse, createFgStock, createOutlet,
} from "./legacy-fixture.js";
import { resetApplyWorld, seedFg, seedPair, seedRm } from "./apply-fixture.js";

// S12f dry-run blockers (data.md §9, BR32): the four codes, each listed by the dry run next to the older ones.

const snapshot = (extra: Partial<LegacySnapshot> = {}): LegacySnapshot => ({
    fgs: [], rms: [], supplier_rows: [], issuance_collisions: [], unknown_locations: [], key_collisions: [], incomplete_items: [],
    issuance_fractional: [], recipe_quantity_invalid: [], stock_fractional: [], stock_refused: [], category_names_too_long: [],
    history_line_collisions: [], history_qty_fractional: [], history_location_unknown: [], history_transfer_condition: [], history_condition_document_check: [], ...extra,
});
const NOV = new Date("2026-11-01T00:00:00.000Z");

describe("collectBlockers: S12f history blockers", () => {
    test("HISTORY_CONDITION_DOCUMENT_CHECK is one blocker that the user fixes in the old system (Q68)", () => {
        const blockers = collectBlockers(snapshot({
            history_condition_document_check: [{ reason: "RM_UNPAIRED", document_number: "RJF-202611-00001", sku: "FO-GOR" }],
        }), emptyMapping());

        expect(blockers.map((blocker) => blocker.kind)).toEqual(["HISTORY_CONDITION_DOCUMENT_CHECK"]);
        expect(blockers[0]!.resolvers).toEqual([]);
        expect(blockers[0]!.message).toContain("RJF-202611-00001");
    });

    test("each of the four kinds is one blocker that the user fixes in the old system", () => {
        const blockers = collectBlockers(snapshot({
            history_line_collisions: [{ kind: "OPNAME", document_number: "SO-202611-00001", sku: "GOR-30" }],
            history_qty_fractional: [{ kind: "OPNAME", document_number: "SO-202611-00002", sku: "GOR-30", qty: "12.50" }],
            history_location_unknown: [{ source: "MOVEMENT", location_id: "nowhere", rows: 3 }],
            history_transfer_condition: [{ document_number: "TRF-202611-00001", sku: "FO-GOR", stock_condition: "REJECT" }],
        }), emptyMapping());

        expect(blockers.map((blocker) => blocker.kind)).toEqual(["HISTORY_LINE_COLLISION", "HISTORY_QTY_FRACTIONAL", "HISTORY_LOCATION_UNKNOWN", "HISTORY_TRANSFER_CONDITION"]);
        expect(blockers.every((blocker) => blocker.resolvers.length === 0)).toBe(true);
        expect(blockers[0]!.message).toContain("SO-202611-00001");
        expect(blockers[1]!.message).toContain("12.50");
        expect(blockers[2]!.message).toContain("nowhere");
        expect(blockers[3]!.message).toContain("TRF-202611-00001");
    });
});

describe("dry run lists the S12f blockers", () => {
    beforeEach(resetApplyWorld);
    afterEach(resetApplyWorld);

    const kindsOf = async (): Promise<string[]> => (await runDryRun(prisma, { mapping: null })).blockers.map((blocker) => blocker.kind);

    test("HISTORY_LINE_COLLISION: an opname with an FG line and the line of its paired RM", async () => {
        const { fg, rm } = await seedPair("GOR-30");
        const warehouse = await createWarehouse();
        const opname = await createLegacyOpname("POSTED", "SO-202611-00001", warehouse);
        await prisma.stockOpnameItem.createMany({
            data: [
                { stock_opname_id: opname.id, stock_domain: "LEGACY", entity_type: "FG", entity_id: fg.id, system_qty: 5 },
                { stock_opname_id: opname.id, stock_domain: "LEGACY", entity_type: "RM", entity_id: rm.id, system_qty: 7 },
            ],
        });

        const dry = await runDryRun(prisma, { mapping: null });

        expect(dry.exitCode).toBe(1);
        expect(dry.blockers.map((blocker) => blocker.kind)).toEqual(["HISTORY_LINE_COLLISION"]);
        expect(dry.lines.join("\n")).toContain("SO-202611-00001");
        expect(await prisma.item.count()).toBe(0);
    });

    test("HISTORY_LINE_COLLISION: a transfer with the FG and its paired RM in one condition", async () => {
        const { fg, rm } = await seedPair("GOR-30");
        const source = await createWarehouse();
        const destination = await createWarehouse();
        const transfer = await createLegacyTransfer("COMPLETED", "TRF-202611-00002", [source, destination]);
        await createLegacyTransferLine(transfer.id, { fg_id: fg.id, requested_qty: 5, sent_qty: 5, received_qty: 5 });
        await createLegacyTransferLine(transfer.id, { rm_id: rm.id, requested_qty: 5, sent_qty: 5, received_qty: 5 });

        expect(await kindsOf()).toEqual(["HISTORY_LINE_COLLISION"]);
    });

    test("a transfer with the FG and its paired RM in different conditions is not a collision", async () => {
        const { fg, rm } = await seedPair("GOR-30");
        const source = await createWarehouse();
        const destination = await createWarehouse();
        const transfer = await createLegacyTransfer("COMPLETED", "TRF-202611-00003", [source, destination]);
        await createLegacyTransferLine(transfer.id, { fg_id: fg.id, requested_qty: 5, sent_qty: 5, received_qty: 5 });
        await createLegacyTransferLine(transfer.id, { rm_id: rm.id, stock_condition: "REJECT", requested_qty: 5, sent_qty: 5, received_qty: 5 });

        expect(await kindsOf()).toEqual([]);
    });

    test("HISTORY_QTY_FRACTIONAL: a paired RM opname line of 12.5 would become an FG line", async () => {
        const { rm } = await seedPair("GOR-30");
        const warehouse = await createWarehouse();
        const opname = await createLegacyOpname("POSTED", "SO-202611-00004", warehouse);
        await prisma.stockOpnameItem.create({ data: { stock_opname_id: opname.id, stock_domain: "LEGACY", entity_type: "RM", entity_id: rm.id, system_qty: 12.5 } });

        const dry = await runDryRun(prisma, { mapping: null });

        expect(dry.blockers.map((blocker) => blocker.kind)).toEqual(["HISTORY_QTY_FRACTIONAL"]);
        expect(dry.lines.join("\n")).toContain("12.5");
    });

    test("HISTORY_QTY_FRACTIONAL: a paired RM transfer line of 2.5 would become an FG line", async () => {
        const { rm } = await seedPair("GOR-30");
        const source = await createWarehouse();
        const destination = await createWarehouse();
        const transfer = await createLegacyTransfer("COMPLETED", "TRF-202611-00005", [source, destination]);
        await createLegacyTransferLine(transfer.id, { rm_id: rm.id, requested_qty: 2.5, sent_qty: 2.5, received_qty: 2.5 });

        const dry = await runDryRun(prisma, { mapping: null });

        expect(dry.exitCode).toBe(1);
        expect(dry.blockers.map((blocker) => blocker.kind)).toEqual(["HISTORY_QTY_FRACTIONAL"]);
        const text = dry.lines.join("\n");
        expect(text).toContain("TRF-202611-00005");
        expect(text).toContain("2.5");
    });

    test("HISTORY_QTY_FRACTIONAL: a condition document of a paired RM with qty 2.5 would become an FG document", async () => {
        const { rm } = await seedPair("GOR-30");
        const warehouse = await createWarehouse();
        await createLegacyConditionDocument({ document_number: "RJF-202611-00010", entity_type: "RM", entity_id: rm.id, location_id: warehouse, qty: 2.5 });

        const dry = await runDryRun(prisma, { mapping: null });

        expect(dry.blockers.map((blocker) => blocker.kind)).toEqual(["HISTORY_QTY_FRACTIONAL"]);
        const text = dry.lines.join("\n");
        expect(text).toContain("RJF-202611-00010");
        expect(text).toContain("2.5");
    });

    test("HISTORY_CONDITION_DOCUMENT_CHECK: a condition document of an unpaired RM (the item CHECK allows FG only)", async () => {
        const rm = await seedRm("FO-GOR");
        const warehouse = await createWarehouse();
        await createLegacyConditionDocument({ document_number: "RJF-202611-00011", entity_type: "RM", entity_id: rm.id, location_id: warehouse, qty: 2 });

        const dry = await runDryRun(prisma, { mapping: null });

        expect(dry.exitCode).toBe(1);
        expect(dry.blockers.map((blocker) => blocker.kind)).toEqual(["HISTORY_CONDITION_DOCUMENT_CHECK"]);
        expect(dry.lines.join("\n")).toContain("RJF-202611-00011");
    });

    test("HISTORY_CONDITION_DOCUMENT_CHECK: an outlet document that moves GOOD to REJECT", async () => {
        const fg = await seedFg("GOR-30");
        const outlet = await createOutlet();
        await createLegacyConditionDocument({
            document_number: "RJF-202611-00012", entity_type: "FG", entity_id: fg.id, location_id: outlet, location_type: "OUTLET", qty: 1,
        });

        const dry = await runDryRun(prisma, { mapping: null });

        expect(dry.blockers.map((blocker) => blocker.kind)).toEqual(["HISTORY_CONDITION_DOCUMENT_CHECK"]);
        expect(dry.lines.join("\n")).toContain("RJF-202611-00012");
    });

    // The legacy table refuses RETURN (`stock_condition_documents_no_return_check`), so the allowed outlet directions of
    // `item_stock_cd_outlet_direction_check` cannot exist as a legacy row; every legacy outlet document is a blocker.
    test("a condition document of a paired RM and of an FG in a Warehouse are not blockers", async () => {
        const { rm } = await seedPair("GOR-30");
        const fg = await seedFg("GOR-40");
        const warehouse = await createWarehouse();
        await createLegacyConditionDocument({ document_number: "RJF-202611-00013", entity_type: "RM", entity_id: rm.id, location_id: warehouse, qty: 2 });
        await createLegacyConditionDocument({ document_number: "RJF-202611-00014", entity_type: "FG", entity_id: fg.id, location_id: warehouse, qty: 1 });

        expect(await kindsOf()).toEqual([]);
    });

    test("an unpaired RM opname line of 12.5 is not a blocker (an RM item keeps two decimals)", async () => {
        const rm = await seedRm("FO-GOR");
        const warehouse = await createWarehouse();
        const opname = await createLegacyOpname("POSTED", "SO-202611-00005", warehouse);
        await prisma.stockOpnameItem.create({ data: { stock_opname_id: opname.id, stock_domain: "LEGACY", entity_type: "RM", entity_id: rm.id, system_qty: 12.5 } });

        expect(await kindsOf()).toEqual([]);
    });

    test("HISTORY_LOCATION_UNKNOWN: a movement, a snapshot, and a condition document at a location that is no Warehouse or outlet", async () => {
        const fg = await seedFg("GOR-30");
        await createLegacyMovement({ entity_type: "FG", entity_id: fg.id, location_id: "nowhere-1", type: "IN", qty: 1, qty_before: 0, qty_after: 1, period_month: NOV });
        await createFgStock(fg.id, "nowhere-2", 3, new Date("2026-10-01T00:00:00.000Z"));
        await createLegacyConditionDocument({ document_number: "RJF-202611-00009", entity_type: "FG", entity_id: fg.id, location_id: "nowhere-3", qty: 1 });

        const dry = await runDryRun(prisma, { mapping: null });

        expect(dry.blockers.filter((blocker) => blocker.kind === "HISTORY_LOCATION_UNKNOWN")).toHaveLength(3);
        const text = dry.lines.join("\n");
        for (const id of ["nowhere-1", "nowhere-2", "nowhere-3"]) expect(text).toContain(id);
    });

    test("HISTORY_TRANSFER_CONDITION: a transfer line of an unpaired RM in REJECT", async () => {
        const rm = await seedRm("FO-GOR");
        const source = await createWarehouse();
        const destination = await createWarehouse();
        const transfer = await createLegacyTransfer("COMPLETED", "TRF-202611-00006", [source, destination]);
        await createLegacyTransferLine(transfer.id, { rm_id: rm.id, stock_condition: "REJECT", requested_qty: 5, sent_qty: 5, received_qty: 5 });

        const dry = await runDryRun(prisma, { mapping: null });

        expect(dry.blockers.map((blocker) => blocker.kind)).toEqual(["HISTORY_TRANSFER_CONDITION"]);
        expect(dry.lines.join("\n")).toContain("TRF-202611-00006");
    });

    test("a paired RM transfer line in REJECT is not a blocker (it becomes an FG line)", async () => {
        const { rm } = await seedPair("GOR-30");
        const source = await createWarehouse();
        const destination = await createWarehouse();
        const transfer = await createLegacyTransfer("COMPLETED", "TRF-202611-00007", [source, destination]);
        await createLegacyTransferLine(transfer.id, { rm_id: rm.id, stock_condition: "REJECT", requested_qty: 5, sent_qty: 5, received_qty: 5 });

        expect(await kindsOf()).toEqual([]);
    });
});
