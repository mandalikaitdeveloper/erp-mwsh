import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import type { QueryStockTransferDTO, RequestStockTransferDTO } from "../../../modules/application/warehouse/transfer/transfer.schema.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { transfers } from "../../fixtures/transfer-api.js";
import { MAKER, TRF_PREFIX, actorOf, cleanupTransferFixtures, seedItemStock, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";
import { newOutlet, postOutletStock, type OutletFixture } from "../item-stock/outlet/outlet.fixture.js";
import { cleanupOpnames } from "../stock-opname/fixtures.js";

// S7f list filter `has_outlet_end` (ARC fix 2, api.md → Changed endpoints GET /transfer): true keeps the transfers with an outlet source or
// an outlet destination, false keeps the Warehouse to Warehouse transfers, and absent changes nothing. It stands next to `outlet` and
// `direction` and never widens the visibility of an outlet-only actor (BR85). Real Postgres.

const OUTLET_PREFIX = "olst-";
const O_TRANSFER = PERMISSIONS.outlet.itemStockTransfer;
const O_READ = PERMISSIONS.outlet.itemStockRead;

const OUTLET_ACTOR = actorOf("bbbbbbbb-0000-0000-0000-0000000014a1", "t14-outlet@test.local", [O_READ, O_TRANSFER]);
const OUTLET_READER = actorOf("bbbbbbbb-0000-0000-0000-0000000014a2", "t14-reader@test.local", [O_READ]);

let fx: TransferFixture;
let tp: OutletFixture;
let warehouseOnly: string;
let shipment: string;
let retur: string;

async function clean() {
    // Outlet ends first (Restrict): the transfers of the outlet, their rows, the outlet balances, the supply rows, then the Warehouse fixtures.
    const ofOutlet = { OR: [{ source_outlet: { slug: { startsWith: OUTLET_PREFIX } } }, { destination_outlet: { slug: { startsWith: OUTLET_PREFIX } } }] };
    const owned = { outlet: { slug: { startsWith: OUTLET_PREFIX } } };
    await prisma.itemStockMovement.deleteMany({ where: { OR: [owned, { stock_transfer: ofOutlet }] } });
    await prisma.stockTransferEvent.deleteMany({ where: { transfer: ofOutlet } });
    await prisma.stockTransferItem.deleteMany({ where: { transfer: ofOutlet } });
    await prisma.stockTransfer.deleteMany({ where: ofOutlet });
    await prisma.itemStockBalance.deleteMany({ where: owned });
    await prisma.outletWarehouse.deleteMany({ where: owned });
    await cleanupOpnames(TRF_PREFIX);
    await cleanupTransferFixtures();
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: OUTLET_PREFIX } } });
    await resetTransferPolicy();
}

const key = () => crypto.randomUUID();
const body = (over: Partial<RequestStockTransferDTO>): RequestStockTransferDTO =>
    ({ entity_type: "FG", items: [{ item_id: fx.itemFg.id, qty: 2 }], idempotency_key: key(), ...over }) as RequestStockTransferDTO;

beforeEach(async () => {
    await clean();
    await ensureSystemWarehouse();
    fx = await seedTransferFixture();
    tp = await newOutlet(OUTLET_PREFIX, "tp");
    // fx.source supplies the outlet for the Kiriman, and fx.destination supplies it for the Retur.
    await prisma.outletWarehouse.createMany({ data: [
        { outlet_id: tp.id, warehouse_id: fx.source.id, priority: 1 },
        { outlet_id: tp.id, warehouse_id: fx.destination.id, priority: 2 },
    ] });
    await seedItemStock(fx.itemFg, "FG", fx.source.id, 20);
    await postOutletStock(tp.id, [{ itemId: fx.itemFg.id, condition: "RETURN", delta: 4 }]);
    warehouseOnly = (await transfers.create(body({ source_warehouse_slug: fx.source.slug, destination_warehouse_slug: fx.destination.slug }), MAKER)).slug;
    shipment = (await transfers.create(body({ source_warehouse_slug: fx.source.slug, destination_outlet_slug: tp.slug }), MAKER)).slug;
    retur = (await transfers.create(body({
        source_outlet_slug: tp.slug, destination_warehouse_slug: fx.destination.slug, items: [{ item_id: fx.itemFg.id, qty: 2, stock_condition: "RETURN" }],
    }), OUTLET_ACTOR)).slug;
});
afterEach(clean);

const list = async (extra: Partial<QueryStockTransferDTO>, actor = MAKER) => {
    const page = await transfers.list({ page: 1, take: 20, sortBy: "created_at", sortOrder: "desc", ...extra }, actor);
    return { slugs: page.items.map((row) => row.slug).sort(), total: page.total };
};
const sorted = (...slugs: string[]) => [...slugs].sort();

describe("has_outlet_end alone", () => {
    test("true keeps the Kiriman and the Retur, false keeps the Warehouse transfer, absent keeps all three", async () => {
        expect((await list({ has_outlet_end: true })).slugs).toEqual(sorted(shipment, retur));
        expect((await list({ has_outlet_end: false })).slugs).toEqual(sorted(warehouseOnly));
        expect((await list({})).slugs).toEqual(sorted(warehouseOnly, shipment, retur));
    });

    test("the total follows the filter", async () => {
        expect((await list({ has_outlet_end: true })).total).toBe(2);
        expect((await list({ has_outlet_end: false })).total).toBe(1);
    });
});

describe("has_outlet_end with outlet and direction", () => {
    test("with the outlet slug it keeps the transfers of that outlet, and an outlet that has none answers empty", async () => {
        expect((await list({ has_outlet_end: true, outlet: tp.slug })).slugs).toEqual(sorted(shipment, retur));
        expect((await list({ has_outlet_end: true, outlet: `${OUTLET_PREFIX}none` })).slugs).toEqual([]);
        expect((await list({ has_outlet_end: false, outlet: tp.slug })).slugs).toEqual([]);
    });

    test("with the direction it keeps the Kiriman (SHIPMENT) or the Retur (RETURN) of the outlet", async () => {
        expect((await list({ has_outlet_end: true, outlet: tp.slug, direction: "SHIPMENT" })).slugs).toEqual([shipment]);
        expect((await list({ has_outlet_end: true, outlet: tp.slug, direction: "RETURN" })).slugs).toEqual([retur]);
        expect((await list({ has_outlet_end: true, direction: "RETURN" })).slugs).toEqual([retur]);
    });
});

describe("has_outlet_end and the visibility of an outlet-only actor (BR85)", () => {
    test("an actor with only the outlet read key sees the outlet transfers with true, and nothing with false", async () => {
        expect((await list({ has_outlet_end: true }, OUTLET_READER)).slugs).toEqual(sorted(shipment, retur));
        expect((await list({}, OUTLET_READER)).slugs).toEqual(sorted(shipment, retur));
        expect((await list({ has_outlet_end: false }, OUTLET_READER)).slugs).toEqual([]);
    });
});
