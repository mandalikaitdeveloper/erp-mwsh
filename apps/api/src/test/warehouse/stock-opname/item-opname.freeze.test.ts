import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as fgStock from "../../../modules/application/inventory/fg/stock/stock.service.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupOpnames, createItemOpnameRow } from "./fixtures.js";

// AC9 and BR30 (legacy part): an active ITEM opname freezes the legacy FG writer at its Warehouse too. This is a
// characterization test: the legacy guard `assertWarehouseNotFrozen` has no domain filter (lib/stock-ledger.ts:187-207),
// so these cases pass without a code change. The item ledger part of AC9 is in item-stock/stock.adjust.test.ts and
// lib/item-stock-ledger.test.ts. `iof-gfg-sby` plays gfg-sby and `iof-gfg-cbb` plays gfg-cbb.

const P = "iof-";
const ACTOR = "item-opname-freeze@test.local";
const actor = { id: TEST_SUPERADMIN_ID, email: ACTOR };
const SBY = `${P}gfg-sby`;
const CBB = `${P}gfg-cbb`;
const FG_CODE = `${P.toUpperCase()}FG`;
const ids = { sby: "", cbb: "", fg: "" };

async function cleanup() {
    await cleanupOpnames(P);
    await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
    await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: P.toUpperCase() } } } });
}

beforeAll(async () => {
    await cleanup();
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: P.toUpperCase() } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: P } } });
    ids.sby = (await prisma.warehouse.create({ data: { slug: SBY, name: "IOF Gudang SBY", type: ["FINISH_GOODS"] } })).id;
    ids.cbb = (await prisma.warehouse.create({ data: { slug: CBB, name: "IOF Gudang CBB", type: ["FINISH_GOODS"] } })).id;
    ids.fg = (await prisma.finishGood.create({ data: { code: FG_CODE, slug: `${P}fg`, name: "IOF FG" } })).id;
});

afterEach(cleanup);

afterAll(async () => {
    await cleanup();
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: P.toUpperCase() } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: P } } });
});

const adjustAt = (slug: string, qty = 3) =>
    fgStock.adjust({ fg_slug: `${P}fg`, location_slug: slug, mode: "IN", qty, reason: "Uji freeze", idempotency_key: crypto.randomUUID() }, actor);
const movements = (warehouseId: string) => prisma.stockMovement.count({ where: { entity_id: ids.fg, location_id: warehouseId } });

describe("legacy FG adjust and an ITEM opname (AC9, BR30)", () => {
    test("a legacy FG adjust at the Warehouse of an ITEM opname in COUNTING, COUNTED, or WAITING_APPROVAL answers 409", async () => {
        const opname = await createItemOpnameRow({ warehouseId: ids.sby, pjId: TEST_SUPERADMIN_ID, status: "COUNTING" });

        for (const status of ["COUNTING", "COUNTED", "WAITING_APPROVAL"] as const) {
            await prisma.stockOpname.update({ where: { id: opname.id }, data: { status } });
            await expect(adjustAt(SBY)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });
        }

        expect(await movements(ids.sby)).toBe(0);
    });

    test("the same legacy adjust at another Warehouse succeeds", async () => {
        await createItemOpnameRow({ warehouseId: ids.sby, pjId: TEST_SUPERADMIN_ID, status: "COUNTING" });

        await adjustAt(CBB);

        expect(await movements(ids.cbb)).toBe(1);
        expect(await movements(ids.sby)).toBe(0);
    });

    test("after POSTED or CANCELLED the legacy adjust at the first Warehouse succeeds", async () => {
        const opname = await createItemOpnameRow({ warehouseId: ids.sby, pjId: TEST_SUPERADMIN_ID, status: "COUNTING" });

        for (const status of ["POSTED", "CANCELLED"] as const) {
            await prisma.stockOpname.update({ where: { id: opname.id }, data: { status } });
            await adjustAt(SBY, 1);
        }

        expect(await movements(ids.sby)).toBe(2);
    });
});
