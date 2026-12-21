import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { effectiveLotUnit, lotPlanInput, readLotUnits } from "../../../modules/application/qc/internal/lot-unit.shared.js";
import type { QcItemLine } from "../../../modules/application/qc/internal/qc.shared.js";
import { Prisma } from "@prisma/client";
import { cleanupRealQcLots, seedRealQcLot } from "./qc-lot.fixture.js";

// T6a (design → Revision R2): the lot unit of #995 (`effectiveLotUnit`, `readLotUnits`) read from the PO line unit and the item unit
// (BR16), through `qcItemFields`, never from the unit snapshot text of the Incoming item or the frozen RM.
const line = (unit: string, itemUnit: string, ratio = 1): QcItemLine => ({
    unit: { id: 1, name: unit },
    item_unit_ratio_n: new Prisma.Decimal(ratio),
    item_unit_ratio_d: new Prisma.Decimal(1),
    item: { id: "i", sku: "S", name: "N", type: "RM", unit: { id: 2, name: itemUnit } },
});

describe("effectiveLotUnit (R2)", () => {
    test("is the line unit when the line unit is PCS", () => {
        expect(effectiveLotUnit(line("pcs", "KG"))).toBe("pcs");
    });

    test("is the item unit when only the item unit is PCS", () => {
        expect(effectiveLotUnit(line("ROLL", "PCS", 500))).toBe("PCS");
    });

    test("keeps the line unit when neither unit is PCS", () => {
        expect(effectiveLotUnit(line("BOX", "KG", 12))).toBe("BOX");
    });

    test("answers the unit that lotPlanInput gives for the same line", () => {
        for (const row of [line("PCS", "KG"), line("ROLL", "PCS", 500), line("BOX", "KG")]) expect(effectiveLotUnit(row)).toBe(lotPlanInput(row, 3).unit);
    });
});

describe("readLotUnits (R2)", () => {
    beforeEach(cleanupRealQcLots);
    afterEach(cleanupRealQcLots);
    afterAll(cleanupRealQcLots);

    test("reads the unit of each lot in one call, by lot id", async () => {
        const [a, b] = [await seedRealQcLot({ qty: 5 }), await seedRealQcLot({ qty: 7 })];
        const units = await readLotUnits(prisma, [a.lot_id, b.lot_id]);
        const expected = (await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: a.po.po_item_ids[0]! }, select: { unit: { select: { name: true } } } })).unit!.name;
        expect([...units.keys()].sort()).toEqual([a.lot_id, b.lot_id].sort());
        expect(units.get(a.lot_id)).toBe(expected);
    });

    test("answers an empty map for no lot", async () => {
        expect((await readLotUnits(prisma, [])).size).toBe(0);
    });
});
