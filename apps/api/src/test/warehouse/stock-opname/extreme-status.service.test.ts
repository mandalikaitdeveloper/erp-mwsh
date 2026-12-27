import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as countService from "../../../modules/application/warehouse/stock-opname/count/count.service.js";
import type { WarehouseScope } from "../../../modules/application/warehouse/warehouse.shared.js";
import { cleanupItemStock, newItem, newWarehouse } from "../stock/stock.fixture.js";
import { cleanupOpnames, cleanupRbacFixtures, createItemOpnameRow, systemActor } from "./fixtures.js";

// Status rule with extreme differences (BR30, AC44, AC45). "Selesai hitung" and a count change move the opname to
// WAITING_APPROVAL when one item is outside the tolerance OR has an extreme difference. Real Postgres.

const P = "iosr-";
const all: WarehouseScope = { all: true };

async function cleanup() {
    await cleanupOpnames(P);
    await cleanupItemStock(P);
}

beforeAll(async () => {
    await cleanupRbacFixtures("iosr");
    await cleanup();
});
afterEach(cleanup);
afterAll(async () => {
    await cleanup();
    await cleanupRbacFixtures("iosr");
});

type Line = { key: string; system: number; counted: number };

async function seed(status: "COUNTING" | "COUNTED", tolerance: number, lines: Line[]) {
    const warehouseId = await newWarehouse({ slug: `${P}gfg-sby`, name: "IOSR Gudang", types: ["FINISH_GOODS"] });
    const rows = [];
    for (const line of lines) {
        const itemId = await newItem("FG", `${P}${line.key}`, `IOSR ${line.key}`);
        rows.push({ itemId, itemType: "FG" as const, systemQty: line.system, countedQty: line.counted, initialCountedQty: line.counted });
    }
    return createItemOpnameRow({ warehouseId, pjId: systemActor.id, status, tolerance, lines: rows });
}

describe("extreme difference decides the status (BR30)", () => {
    test("AC44: tolerance 100 %, system 50 counted 0 (-100 %, inside the tolerance) → finish answers WAITING_APPROVAL", async () => {
        const opname = await seed("COUNTING", 100, [{ key: "a", system: 50, counted: 0 }]);

        const detail = await countService.finish(opname.slug, systemActor, all);

        expect(detail.status).toBe("WAITING_APPROVAL");
        expect(detail.summary).toMatchObject({ outside_count: 0, extreme_count: 1 });
    });

    test("finish with no outside and no extreme item stays COUNTED", async () => {
        const opname = await seed("COUNTING", 100, [{ key: "a", system: 50, counted: 40 }]);

        const detail = await countService.finish(opname.slug, systemActor, all);

        expect(detail.status).toBe("COUNTED");
    });

    test("AC45: COUNTED with every item inside the tolerance; a correction to an extreme count → WAITING_APPROVAL", async () => {
        const opname = await seed("COUNTED", 100, [{ key: "a", system: 50, counted: 40 }]);
        const line = await prisma.stockOpnameItem.findFirstOrThrow({ where: { stock_opname_id: opname.id } });

        const { result } = await countService.correct(
            opname.slug, { idempotency_key: crypto.randomUUID(), reason: "Hitung ulang rak A", items: [{ line_id: line.id, counted_qty: 0 }] }, systemActor, all,
        );

        expect(result.status).toBe("WAITING_APPROVAL");
        expect((await prisma.stockOpname.findUniqueOrThrow({ where: { id: opname.id } })).status).toBe("WAITING_APPROVAL");
    });

    test("a correction that removes the last extreme item and the last outside item moves WAITING_APPROVAL back to COUNTED", async () => {
        const opname = await seed("COUNTED", 100, [{ key: "a", system: 50, counted: 0 }]);
        await prisma.stockOpname.update({ where: { id: opname.id }, data: { status: "WAITING_APPROVAL" } });
        const line = await prisma.stockOpnameItem.findFirstOrThrow({ where: { stock_opname_id: opname.id } });

        const { result } = await countService.correct(
            opname.slug, { idempotency_key: crypto.randomUUID(), reason: "Hitung ulang rak A", items: [{ line_id: line.id, counted_qty: 45 }] }, systemActor, all,
        );

        expect(result.status).toBe("COUNTED");
    });
});
