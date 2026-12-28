import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as countService from "../../../modules/application/warehouse/stock-opname/count/count.service.js";
import type { WarehouseScope } from "../../../modules/application/warehouse/warehouse.shared.js";
import { ResponseStockOpnameCountsPreviewSchema } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { cleanupItemStock, newItem, newWarehouse } from "../stock/stock.fixture.js";
import { PERM, actorOf, cleanupOpnames, cleanupRbacFixtures, createItemOpnameRow, createPerson, trackResultRows, type Person } from "./fixtures.js";

// Count CSV preview review (BR28, BR31; AC41, AC46; AB10). The valid rows carry `line` and `name`; the system quantity, the
// difference, and the extreme mark only when the result is visible. Real Postgres.

const P = "iosp-";
const all: WarehouseScope = { all: true };
const base = "/api/app/warehouse/stock-opname";
let pj: Person;
let warehouseId = "";

const csv = (...rows: string[]) => Buffer.from(`${["sku,counted_qty", ...rows].join("\r\n")}\r\n`, "utf8");

async function cleanup() {
    await cleanupOpnames(P);
    await cleanupItemStock(P);
}

beforeAll(async () => {
    await cleanupRbacFixtures("iosp");
    await cleanup();
    pj = await createPerson("iosp", "pj", ["warehouse:read", PERM.read, PERM.write]);
});
afterEach(cleanup);
afterAll(async () => {
    await cleanup();
    await cleanupRbacFixtures("iosp");
});

async function seed(over: { countRound?: number; finishedAt?: Date | null } = {}) {
    warehouseId = await newWarehouse({ slug: `${P}gfg-sby`, name: "IOSP Gudang", types: ["FINISH_GOODS"] });
    const irr = await newItem("FG", `${P}htmex-irr`, "Hitam Ex Irr");
    const gor = await newItem("FG", `${P}pb2e-gor`, "Pb2e Gor");
    return createItemOpnameRow({
        warehouseId, pjId: pj.id, status: "COUNTING", countRound: over.countRound, finishedAt: over.finishedAt ?? null,
        lines: [
            { itemId: irr, itemType: "FG", systemQty: 0 },
            { itemId: gor, itemType: "FG", systemQty: 12995 },
        ],
    });
}

describe("count preview in round 1 (BR28, AC41, AB10)", () => {
    test("lists line, SKU, name, and counted quantity, and no system field in the JSON", async () => {
        const opname = await seed();

        const preview = await countService.previewCounts(opname.slug, csv(`${P}htmex-irr,2100`, `${P}pb2e-gor,12995`), actorOf(pj), all);

        expect(ResponseStockOpnameCountsPreviewSchema.safeParse(preview).success).toBe(true);
        expect(preview.valid).toMatchObject([
            { line: 2, sku: `${P}htmex-irr`, name: "Hitam Ex Irr", counted_qty: 2100 },
            { line: 3, sku: `${P}pb2e-gor`, name: "Pb2e Gor", counted_qty: 12995 },
        ]);
        const text = JSON.stringify(preview);
        for (const field of ["system_qty", "difference", "is_extreme"]) expect(text).not.toContain(field);
    });

    test("the route leaks no system quantity, difference, or extreme mark (AB10)", async () => {
        const opname = await seed();
        const token = await encryptAccess({ sub: pj.id, role: "test", perms: pj.perms, is_system: false, email: pj.email });
        const form = new FormData();
        form.set("file", new File([csv(`${P}htmex-irr,2100`)], "c.csv", { type: "text/csv" }));

        const res = await app.request(`${base}/${opname.slug}/counts/preview`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form });
        const text = await res.text();

        expect(res.status).toBe(200);
        expect(text).toContain("Hitam Ex Irr");
        for (const field of ["system_qty", "difference", "is_extreme"]) expect(text).not.toContain(field);
    });
});

describe("count preview in round 2 (BR31, AC46)", () => {
    test("adds the system quantity, the difference, and the extreme mark per valid row", async () => {
        const opname = await seed({ countRound: 2, finishedAt: new Date() });

        const preview = await countService.previewCounts(opname.slug, csv(`${P}htmex-irr,12995`, `${P}pb2e-gor,12990`), actorOf(pj), all);

        expect(ResponseStockOpnameCountsPreviewSchema.safeParse(preview).success).toBe(true);
        expect(preview.valid).toMatchObject([
            { line: 2, sku: `${P}htmex-irr`, name: "Hitam Ex Irr", counted_qty: 12995, system_qty: 0, difference: 12995, is_extreme: true },
            { line: 3, sku: `${P}pb2e-gor`, counted_qty: 12990, system_qty: 12995, difference: -5, is_extreme: false },
        ]);
    });

    test("reads the lines and the items in one query each, with no query per row (D09)", async () => {
        const opname = await seed({ countRound: 2, finishedAt: new Date() });
        const tracker = trackResultRows();

        try {
            await countService.previewCounts(opname.slug, csv(`${P}htmex-irr,1`, `${P}pb2e-gor,2`), actorOf(pj), all);
        } finally {
            tracker.stop();
        }

        // Header read, then one line read: the statement count does not grow with the rows.
        expect(tracker.sizes.length).toBeLessThanOrEqual(3);
    });
});
