import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { runDryRun } from "../../../../scripts/item-migration/index.js";
import { runApply } from "../../../../scripts/item-migration/apply.js";
import { collectBlockers, emptyMapping, resolveMapping, type LegacySnapshot, type SupplierRow } from "../../../../scripts/item-migration/blockers.js";
import type { LegacyFg, LegacyRm } from "../../../../scripts/item-migration/identity-map.js";
import { parseMappingFile, type MappingRow } from "../../../../scripts/item-migration/mapping-file.js";
import { createChannel, createFgRecipe, createFgStock, createRmIssuance, createRmStock, createSupplier, createSupplierMaterialFull, createWarehouse, cutoverMonthDate } from "./legacy-fixture.js";
import { csvOf, itemBySku, resetApplyWorld, seedFg, seedPair, seedRm } from "./apply-fixture.js";

// T10 rehearsal findings: the lead time CHECK of item_suppliers (mapping kind LEAD_TIME), and the dry-run blockers for the
// refusals that T9 left to the ledger and to the item CHECK constraints (whole FG quantities, outlet conditions, recipe quantity range).

const fg = (id: string, code: string): LegacyFg => ({ id, code, name: `FG ${code}`, status: "ACTIVE", deleted_at: null });
const rm = (id: string, barcode: string): LegacyRm => ({ id, barcode, name: `RM ${barcode}`, paired_fg_id: null, deleted_at: null });
const supplier = (rm_id: string, supplier_code: string, is_preferred: boolean, lead_time: number | null): SupplierRow => ({ rm_id, supplier_code, is_preferred, lead_time });
const snapshot = (extra: Partial<LegacySnapshot> = {}): LegacySnapshot => ({
    fgs: [], rms: [], supplier_rows: [], issuance_collisions: [], unknown_locations: [], key_collisions: [], incomplete_items: [],
    issuance_fractional: [], recipe_quantity_invalid: [], stock_fractional: [], stock_refused: [], category_names_too_long: [],
    history_line_collisions: [], history_qty_fractional: [], history_location_unknown: [], history_transfer_condition: [], history_condition_document_check: [], ...extra,
});
const row = (line: number, kind: MappingRow["kind"], source_type: "FG" | "RM", source_code: string, value: string): MappingRow => ({ line, kind, source_type, source_code, value });
const file = (...lines: string[]): Buffer => Buffer.from(["KIND,SOURCE_TYPE,SOURCE_CODE,VALUE", ...lines].join("\n"), "utf8");

describe("mapping kind LEAD_TIME: file shape", () => {
    test("reads `<supplier>:<days>` and `<supplier>:-`", () => {
        const result = parseMappingFile(file("LEAD_TIME,RM,ALK-96,SUP-1:14", "LEAD_TIME,RM,BTL-30,SUP-2:-"));

        expect(result.refusals).toEqual([]);
        expect(result.rows.map((entry) => entry.value)).toEqual(["SUP-1:14", "SUP-2:-"]);
    });

    test("one source repeats LEAD_TIME for different suppliers; the same source and supplier twice is refused", () => {
        const result = parseMappingFile(file("LEAD_TIME,RM,ALK-96,SUP-1:14", "LEAD_TIME,RM,ALK-96,SUP-2:-", "LEAD_TIME,RM,ALK-96,SUP-1:7"));

        expect(result.rows.map((entry) => entry.line)).toEqual([2, 3]);
        expect(result.refusals).toEqual([{ line: 4, reason: expect.stringContaining("ganda") }]);
    });

    test("a value without a supplier, with 0 days, or with a decimal is refused with its line", () => {
        const result = parseMappingFile(file("LEAD_TIME,RM,A,14", "LEAD_TIME,RM,B,SUP-1:0", "LEAD_TIME,RM,C,SUP-1:1.5", "LEAD_TIME,RM,D,SUP-1:36501"));

        expect(result.rows).toEqual([]);
        expect(result.refusals.map((refusal) => refusal.line)).toEqual([2, 3, 4, 5]);
    });
});

describe("collectBlockers: lead time (SUPPLIER_LEAD_TIME_INVALID)", () => {
    const base = snapshot({ rms: [rm("r1", "ALK-96")], supplier_rows: [supplier("r1", "SUP-1", true, 0), supplier("r1", "SUP-2", false, 7)] });

    test("a lead time of 0 is a blocker that names the item and the supplier; NULL and 7 are not", () => {
        const open = collectBlockers(base, emptyMapping());

        expect(open.map((blocker) => blocker.kind)).toEqual(["SUPPLIER_LEAD_TIME_INVALID"]);
        expect(open[0]!.message).toContain("ALK-96");
        expect(open[0]!.message).toContain("SUP-1");
    });

    test("a LEAD_TIME mapping row resolves it, with days or with `-`", () => {
        for (const value of ["SUP-1:14", "SUP-1:-"]) {
            const { applied, refusals } = resolveMapping([row(2, "LEAD_TIME", "RM", "ALK-96", value)], base);

            expect(refusals).toEqual([]);
            expect(collectBlockers(base, applied)).toEqual([]);
        }
    });

    test("AB3: a LEAD_TIME row for a supplier row without the blocker is refused", () => {
        const { refusals } = resolveMapping([row(5, "LEAD_TIME", "RM", "ALK-96", "SUP-2:3")], base);

        expect(refusals).toEqual([{ line: 5, reason: expect.stringContaining("blocker") }]);
    });

    test("a dropped supplier row is no blocker", () => {
        const snap = snapshot({ rms: [rm("r1", "ALK-96")], supplier_rows: [supplier("r1", "SUP-1", false, 0), supplier("r1", "SUP-2", true, 7)] });
        const applied = emptyMapping();
        applied.drop.set("RM:r1", new Set(["SUP-1"]));

        expect(collectBlockers(snap, applied)).toEqual([]);
    });
});

describe("collectBlockers: quantities that the item rules refuse", () => {
    test("each kind is a blocker without a resolver, with the SKU in the text", () => {
        const open = collectBlockers(snapshot({
            issuance_fractional: [{ sku: "A30-GOR", channel_code: "ONLINE", year: 2026, month: 11, qty: "2.50" }],
            recipe_quantity_invalid: [{ sku: "A30-GOR", component: "BTL-30", quantity: "0.0000001" }],
            stock_fractional: [{ sku: "A30-GOR", location_id: "wh-1", stock_condition: "GOOD", qty: "10.50" }],
            stock_refused: [{ sku: "BTL-30", location_id: "outlet-1", stock_condition: "HOLD" }],
        }), emptyMapping());

        expect(open.map((blocker) => blocker.kind)).toEqual(["ISSUANCE_QTY_FRACTIONAL", "STOCK_QTY_FRACTIONAL", "STOCK_CONDITION_REFUSED", "RECIPE_QTY_INVALID"]);
        expect(open.every((blocker) => blocker.resolvers.length === 0)).toBe(true);
        expect(open.map((blocker) => blocker.message).join("\n")).toContain("A30-GOR");
        expect(open.map((blocker) => blocker.message).join("\n")).toContain("outlet-1");
    });
});

describe("runDryRun and runApply on the real tables", () => {
    beforeEach(resetApplyWorld);
    afterEach(resetApplyWorld);

    test("a fractional balance of a paired RM that lands on an FG item is listed by the dry run", async () => {
        const { fg: pairFg, rm: pairRm } = await seedPair("A30-GOR");
        const warehouse = await createWarehouse();
        await createFgStock(pairFg.id, warehouse, 3, await cutoverMonthDate());
        await createRmStock(pairRm.id, warehouse, 2.5, await cutoverMonthDate());

        const result = await runDryRun(prisma, { mapping: null });

        expect(result.exitCode).toBe(1);
        expect(result.blockers.map((blocker) => blocker.kind)).toEqual(["STOCK_QTY_FRACTIONAL"]);
        expect(result.lines.join("\n")).toContain("A30-GOR");
    });

    test("an outlet row of an unpaired RM, and a REJECT row of an FG at an outlet, are listed by the dry run", async () => {
        const outlet = await prisma.outlet.create({ data: { code: `IMIG-${crypto.randomUUID().slice(0, 8)}`, slug: `imig-${crypto.randomUUID()}`, name: "IMIG outlet" } });
        try {
            const month = await cutoverMonthDate();
            const goodFg = await seedFg("GOR-30");
            const botol = await seedRm("BTL-30");
            await createFgStock(goodFg.id, outlet.id, 2, month, "REJECT");
            await createRmStock(botol.id, outlet.id, 4, month, "GOOD");

            const result = await runDryRun(prisma, { mapping: null });

            expect(result.exitCode).toBe(1);
            expect(result.blockers.map((blocker) => blocker.kind)).toEqual(["STOCK_CONDITION_REFUSED", "STOCK_CONDITION_REFUSED"]);
            expect(result.lines.join("\n")).toContain("BTL-30");
            expect(result.lines.join("\n")).toContain("GOR-30");
        } finally {
            await resetApplyWorld();
            await prisma.outlet.delete({ where: { id: outlet.id } });
        }
    });

    test("a fractional issuance of a paired RM and a recipe quantity out of range are listed by the dry run", async () => {
        const { rm: pairRm } = await seedPair("A30-GOR");
        const channel = await createChannel("IMIG-ONLINE");
        await createRmIssuance(pairRm.id, channel, 2026, 11, 2.5);
        const owner = await seedFg("GOR-30");
        const botol = await seedRm("BTL-30");
        await createFgRecipe(owner.id, [{ rm_id: botol.id, quantity: 0.0000001 }]);

        const result = await runDryRun(prisma, { mapping: null });

        expect(result.exitCode).toBe(1);
        expect(result.blockers.map((blocker) => blocker.kind).sort()).toEqual(["ISSUANCE_QTY_FRACTIONAL", "RECIPE_QTY_INVALID"]);
    });

    test("a lead time of 0 blocks the dry run; a LEAD_TIME row lets the apply write it", async () => {
        const botol = await seedRm("BTL-30");
        const sup = await createSupplier("SUP-1");
        await createSupplierMaterialFull(botol.id, sup, { unit_price: 10, lead_time: 0, is_preferred: true });
        const keep = await seedRm("ALK-96");
        await createSupplierMaterialFull(keep.id, sup, { unit_price: 10, lead_time: 0, is_preferred: true });

        const blocked = await runDryRun(prisma, { mapping: null });
        expect(blocked.exitCode).toBe(1);
        expect(blocked.blockers.map((blocker) => blocker.kind)).toEqual(["SUPPLIER_LEAD_TIME_INVALID", "SUPPLIER_LEAD_TIME_INVALID"]);

        const applied = await runApply(prisma, { mapping: csvOf("LEAD_TIME,RM,BTL-30,SUP-1:14", "LEAD_TIME,RM,ALK-96,SUP-1:-") });

        expect(applied.exitCode).toBe(0);
        const lead = async (sku: string) => (await prisma.itemSupplier.findFirst({ where: { item_id: (await itemBySku(sku))!.id } }))!.lead_time;
        expect(await lead("BTL-30")).toBe(14);
        expect(await lead("ALK-96")).toBeNull();
    });
});
