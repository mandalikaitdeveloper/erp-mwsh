import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as countService from "../../../modules/application/warehouse/stock-opname/count/count.service.js";
import * as decisionService from "../../../modules/application/warehouse/stock-opname/decision/decision.service.js";
import * as planService from "../../../modules/application/warehouse/stock-opname/plan/plan.service.js";
import type { WarehouseScope } from "../../../modules/application/warehouse/warehouse.shared.js";
import { PERM, actorOf, cleanupOpnames, cleanupRbacFixtures, createPerson, createPlanRow, type Person } from "./fixtures.js";

// S12b, Q23: a LEGACY opname stays readable as history. Its lines keep the item names of the old FG and RM master rows.
// The old FG/RM ledger takes no posting any more, so a LEGACY opname can neither start nor post.

const PREFIX = "sohl";
const WH = "sohl-wh-";
const all: WarehouseScope = { all: true };
const NOV20 = new Date("2026-11-20T03:00:00.000Z");
const ids = { wh: "", fg: "", rm: "" };
let pj: Person;

const itemQuery = { page: 1, take: 100, sortBy: "code", sortOrder: "asc", uncounted_only: false, outside_only: false } as const;

async function clean() {
    await cleanupOpnames(WH);
}

beforeAll(async () => {
    await cleanupRbacFixtures(PREFIX);
    await clean();
    await prisma.finishGood.deleteMany({ where: { code: "SOHL-F1" } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: "SOHL-R1" } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH } } });
    ids.wh = (await prisma.warehouse.create({ data: { slug: `${WH}a`, name: "SOHL A", type: ["FINISH_GOODS", "RAW_MATERIAL"] } })).id;
    ids.fg = (await prisma.finishGood.create({ data: { code: "SOHL-F1", slug: "sohl-f1", name: "Parfum Lama Satu" } })).id;
    ids.rm = (await prisma.rawMaterial.create({ data: { barcode: "SOHL-R1", slug: "sohl-r1", name: "Bahan Lama Satu" } })).id;
    pj = await createPerson(PREFIX, "pj", ["warehouse:read", PERM.read, PERM.write, PERM.approve]);
});

afterEach(clean);

afterAll(async () => {
    await clean();
    await prisma.finishGood.deleteMany({ where: { code: "SOHL-F1" } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: "SOHL-R1" } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH } } });
    await cleanupRbacFixtures(PREFIX);
});

// A LEGACY opname that an old run left COUNTED, with one FG line and one RM line.
async function legacyCounted() {
    const row = await createPlanRow({ warehouseId: ids.wh, pjId: pj.id, status: "COUNTED" });
    await prisma.stockOpnameItem.createMany({
        data: [
            { stock_opname_id: row.id, entity_type: "FG", entity_id: ids.fg, system_qty: 10, counted_qty: 10 },
            { stock_opname_id: row.id, entity_type: "RM", entity_id: ids.rm, system_qty: 5, counted_qty: 5 },
        ],
    });
    return row;
}

describe("a LEGACY opname is history (S12b, Q23)", () => {
    test("the item list of a LEGACY opname still shows the code and the name of each old FG and RM line", async () => {
        const row = await legacyCounted();

        const list = await planService.listItems(row.slug, itemQuery, all);

        const lines = list.items.map((item) => ({ code: item.code, name: item.name }));
        expect(lines).toContainEqual({ code: "SOHL-F1", name: "Parfum Lama Satu" });
        expect(lines).toContainEqual({ code: "SOHL-R1", name: "Bahan Lama Satu" });
    });

    test("a LEGACY plan cannot start: 409 STOCK_OPNAME_STATUS_CONFLICT, no line is written, the plan stays PLANNED", async () => {
        const row = await createPlanRow({ warehouseId: ids.wh, pjId: pj.id });

        await expect(countService.start(row.slug, actorOf(pj), all, NOV20)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_STATUS_CONFLICT" });

        expect((await prisma.stockOpname.findUniqueOrThrow({ where: { id: row.id } })).status).toBe("PLANNED");
        expect(await prisma.stockOpnameItem.count({ where: { stock_opname_id: row.id } })).toBe(0);
    });

    test("a COUNTED LEGACY opname cannot post: 409, the status stays COUNTED, and no old movement is written", async () => {
        const row = await legacyCounted();

        await expect(decisionService.post(row.slug, { idempotency_key: crypto.randomUUID() }, actorOf(pj), all))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_STATUS_CONFLICT" });

        expect((await prisma.stockOpname.findUniqueOrThrow({ where: { id: row.id } })).status).toBe("COUNTED");
        expect(await prisma.stockMovement.count({ where: { location_id: ids.wh } })).toBe(0);
    });
});
