import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { cleanupIntegrationClients, createIntegrationClientWithKey } from "../../integration/integration.fixture.js";
import { postOutletStock } from "./outlet/outlet.fixture.js";
import { rawStockDocument, stockLine } from "../../integration/stock-document/stock-document.fixture.js";
import { cleanupReceiptFixtures, seedOrderedPo } from "../../purchase/receipt/receipt.fixtures.js";
import * as receiptService from "../../../modules/application/purchase/po/receipt/receipt.service.js";
import { cleanupQcIncoming } from "../../qc/incoming/incoming.fixture.js";
import { cleanupQcCoverageWarehouses } from "../../qc/qc.fixture.js";
import { cleanupQcItemFixture, ledgerAtQ, seedCountedItemLot } from "../../qc/qc-item.fixture.js";
import { cleanupTracking } from "../../purchase/tracking/tracking.fixture.js";
import { cleanupShipping } from "../../purchase/tracking/tracking.shipping.fixture.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { fakeS3Storage } from "../../qc/incoming/incoming.fixture.js";
import { flushRedis } from "../../setup.js";
import type { RequestUser } from "../../../types/index.js";
import {
    ACTOR, cleanupItemStock, get, newItem, newWarehouse, post, query, tokenWith,
} from "./stock.fixture.js";

// Isolation of the item stock (BR21, BR30, BR32, BR39; AC19, AC22, AC37, AC39).
// S12b removed the old stock routes and froze the old tables, so the cases that wrote the old stock are gone. What stays:
// the item stock moves only through its own writers (QC posting, item routes, integration), and each case reads it from its own tables.

const P = "iso-";
const SBY = `${P}gfg-sby`;
const RM_WH = `${P}grm-prd`;
const OUTLET_CODE = "ISO-OUT-1";
const ITEM = "/api/app/warehouse/stock";
const ITEM_FG_WRITE = "warehouse:item-stock:fg:write";
const ITEM_RM_WRITE = "warehouse:item-stock:rm:write";
const WAREHOUSE_EXACT = ["warehouse:read", "warehouse:update", "outlet:update"];
// The receipt service checks the actor only for the supplier permission; a system actor passes it (as receipt.service.test.ts).
const SYSTEM_ACTOR: RequestUser = { id: "test", role: "system", perms: [], email: ACTOR, is_system: true };

type ApiBody = { data?: unknown; code?: string; message?: string };
type OutletStockBody = { data: { items: Array<{ fg_code: string; qty: number }> } };

let sbyId = "";
let rmWhId = "";

// The live GOOD row of the item stock at a Warehouse. The item ledger keeps one row per key, with no month (item-stock-live BR1).
async function itemQty(itemId: string, warehouseId: string): Promise<number> {
    const row = await prisma.itemStockBalance.findFirst({
        where: { item_id: itemId, warehouse_id: warehouseId, stock_condition: "GOOD" },
        select: { qty: true },
    });
    return row ? Number(row.qty) : 0;
}

fakeS3Storage();

// Totals of the item ledger. A write that moves it changes these numbers.
async function itemTotals(): Promise<{ qty: number; movements: number }> {
    const [sum, movements] = await Promise.all([
        prisma.itemStockBalance.aggregate({ _sum: { qty: true } }),
        prisma.itemStockMovement.count(),
    ]);
    return { qty: Number(sum._sum.qty ?? 0), movements };
}

const itemBody = (itemId: string, warehouseSlug: string, mode: "IN" | "OUT", qty: number) => ({
    item_id: itemId,
    location_slug: warehouseSlug,
    mode,
    qty,
    reason: "ISO uji",
    idempotency_key: randomUUID(),
});

async function cleanup(): Promise<void> {
    await cleanupQcIncoming();
    await cleanupTracking();
    await cleanupShipping();
    await cleanupQcItemFixture();
    await ensureQcWarehouse();
    await cleanupReceiptFixtures();
    await cleanupIntegrationClients();
    await prisma.outletWarehouse.deleteMany({ where: { outlet: { slug: { startsWith: P } } } });
    await cleanupItemStock(P);
    await prisma.warehouse.deleteMany({ where: { name: { startsWith: "ISO " } } });
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: P } } });
}

beforeAll(async () => {
    await cleanup();
    sbyId = await newWarehouse({ slug: SBY, name: "ISO Gudang FG", types: ["FINISH_GOODS"] });
    rmWhId = await newWarehouse({ slug: RM_WH, name: "ISO Gudang RM", types: ["RAW_MATERIAL"] });
});

afterAll(cleanup);

describe("AC22: the item stock moves only through its own writers (BR21, BR30, BR39)", () => {
    // S4-2b T19 (BR14): a QC posting of an item lot writes the item ledger at the QC Warehouse.
    test("a QC posting of an item lot posts item stock at Q (AC22, BR14)", async () => {
        const itemsBefore = await itemTotals();

        const lot = await seedCountedItemLot({ qty: 10, good: 6, reject: 2 });

        const itemsAfter = await itemTotals();
        expect(itemsAfter.movements).toBeGreaterThan(itemsBefore.movements);
        expect(await ledgerAtQ(lot, "GOOD")).toBeGreaterThan(0);
        expect(await ledgerAtQ(lot, "REJECT")).toBe(2);
    });

    // The reversal half (a receipt posted before the cutover is refused with 409) belongs to the purchase receipt tests (Q24).
    test("a PO receipt refused after the QC cutover leaves item stock unchanged (AC22)", async () => {
        const po = await seedOrderedPo({ version: 1, ordered_quantities: [50] });
        const itemsBefore = await itemTotals();

        await expect(receiptService.createReceiptWithReplayInfo(po.po_slug, {
            expected_version: po.version,
            idempotency_key: randomUUID(),
            receipt_date: new Date(),
            items: [{ po_item_slug: po.po_item_slugs[0]!, qty: 5 }],
        }, ACTOR, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "QC_RECEIPT_REQUIRED" });
        expect(await itemTotals()).toEqual(itemsBefore);
    });
});

describe("AC37: the item adjust takes the same Warehouse for an RM item at an FG Warehouse", () => {
    test("the item RM adjust at an FG Warehouse succeeds", async () => {
        const rmItem = await newItem("RM", `${P}GB-2`, "ISO Gb 2");

        const res = await post(`${ITEM}/rm/adjust`, itemBody(rmItem, SBY, "IN", 2.5), await tokenWith([ITEM_RM_WRITE]));

        expect(res.status).toBe(201);
        expect(await itemQty(rmItem, sbyId)).toBe(2.5);
    });
});

describe("AC39: the Warehouse type keeps its other jobs (BR32)", () => {
    test("an RM-type Warehouse still refuses outlet supply", async () => {
        const outlet = await prisma.outlet.create({ data: { slug: `${P}outlet`, code: "ISO-OUT-2", name: "ISO Outlet Supply" } });

        const res = await app.request(`/api/app/warehouse/${RM_WH}/outlet-supplies`, {
            method: "PUT",
            headers: { Authorization: `Bearer ${await tokenWith(WAREHOUSE_EXACT)}`, "Content-Type": "application/json" },
            body: JSON.stringify({ outlet_slugs: [outlet.slug] }),
        });
        const body = (await res.json()) as ApiBody;

        expect(res.status).toBe(400);
        expect(body.code).toBe("WAREHOUSE_OUTLET_SUPPLY_INVALID");
    });

    test("QC_INCOMING needs the RAW_MATERIAL type; with it the Warehouse is created", async () => {
        // Only one QC_INCOMING row can exist (BR35). The earlier tests of this file made the one QC Warehouse
        // through `ensureQcWarehouse`; remove it, so the route creates the only one. The refusal of a second
        // one (409 WAREHOUSE_QC_INCOMING_EXISTS) is a service rule of the warehouse tests.
        // S4-2b T19: the item lot of the AC22 case left its receipt at Q, so the item flow rows go first.
        await cleanupQcIncoming();
        await cleanupTracking();
        await cleanupShipping();
        await cleanupQcItemFixture();
        await cleanupReceiptFixtures();
        await cleanupQcCoverageWarehouses();
        const token = await tokenWith(["warehouse:read", "warehouse:create"]);
        const create = (type: "FINISH_GOODS" | "RAW_MATERIAL", name: string) => app.request("/api/app/warehouse", {
            method: "POST",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify({ name, type: [type], stock_role: "QC_INCOMING" }),
        });

        const refused = await create("FINISH_GOODS", "ISO Gudang QC FG");
        const refusedBody = (await refused.json()) as ApiBody;
        const accepted = await create("RAW_MATERIAL", "ISO Gudang QC RM");

        expect(refused.status).toBe(400);
        expect(refusedBody.code).toBe("WAREHOUSE_STOCK_ROLE_INVALID");
        expect(accepted.status).toBe(201);
    });

    test("the Warehouse list filter by type returns only RAW_MATERIAL Warehouses", async () => {
        const token = await tokenWith(["warehouse:read"]);

        const res = await get(`/api/app/warehouse?${query({ search: "ISO", type: "RAW_MATERIAL" })}`, token);
        const body = (await res.json()) as { data: { items: Array<{ slug: string; type: string[] }> } };
        const slugs = body.data.items.map((row) => row.slug);

        expect(res.status).toBe(200);
        expect(body.data.items.every((row) => row.type.includes("RAW_MATERIAL"))).toBe(true);
        expect(slugs).toContain(RM_WH);
        expect(slugs).not.toContain(SBY);
    });
});

describe("S11 (BR18, BR21): the outlet stock read and the integration posting use the item stock, never the old stock", () => {
    const OUT_FG = `${P}OUT-FG`;
    let outletId = "";
    let readAuth: { Authorization: string } = { Authorization: "" };
    let writeAuth: { Authorization: string } = { Authorization: "" };

    const readOutlet = async (): Promise<OutletStockBody> => {
        const res = await app.request(`/api/integration/v1/outlets/${encodeURIComponent(OUTLET_CODE)}/stock`, { headers: readAuth });
        expect(res.status).toBe(200);
        return (await res.json()) as OutletStockBody;
    };
    const qtyOf = (body: OutletStockBody, fgCode: string): number | undefined =>
        body.data.items.find((row) => row.fg_code === fgCode)?.qty;

    beforeAll(async () => {
        await flushRedis();
        const outlet = await prisma.outlet.create({ data: { slug: `${P}outlet-read`, code: OUTLET_CODE, name: "ISO Outlet Baca" } });
        outletId = outlet.id;
        readAuth = (await createIntegrationClientWithKey({ code: "iso_read", scopes: ["integration:outlet-stock:read"] })).authHeader;
        const writer = await createIntegrationClientWithKey({ code: "iso_write", scopes: ["integration:stock:write"] });
        writeAuth = writer.authHeader;
        await prisma.integrationStockLocation.create({
            data: { client_id: writer.clientId, outlet_id: outletId, created_by: "fixture@test.local" },
        });
    });

    // S11 (BR18, N3): the outlet read and the stock document use the item stock. Each test starts from item GOOD 12.
    let itemId = "";
    beforeEach(async () => {
        await prisma.itemStockMovement.deleteMany({ where: { outlet_id: outletId } });
        await prisma.itemStockBalance.deleteMany({ where: { outlet_id: outletId } });
        itemId = (await prisma.item.findUnique({ where: { sku: OUT_FG }, select: { id: true } }))?.id ?? await newItem("FG", OUT_FG, "ISO Item Outlet");
        await postOutletStock(outletId, [{ itemId, delta: 12 }]);
    });

    test("AC19: the outlet read shows item 12, and an item adjust at a Warehouse leaves it at 12", async () => {
        const baseline = await readOutlet();

        const res = await post(`${ITEM}/fg/adjust`, itemBody(itemId, SBY, "IN", 3), await tokenWith([ITEM_FG_WRITE]));
        const after = await readOutlet();

        expect(qtyOf(baseline, OUT_FG)).toBe(12);
        expect(res.status).toBe(201);
        expect(after.data.items).toEqual(baseline.data.items);
    });

    test("S11: an integration sale of 2 posts to the item stock at the outlet, which reads 10", async () => {
        const body = rawStockDocument({
            location: { type: "outlet", code: OUTLET_CODE },
            occurred_at: new Date().toISOString(),
            lines: [stockLine(OUT_FG, -2)],
        });
        const text = JSON.stringify(body);

        const res = await app.request("/api/integration/v1/stock-documents", {
            method: "POST",
            headers: {
                "content-type": "application/json",
                "content-length": String(Buffer.byteLength(text)),
                ...writeAuth,
                "Idempotency-Key": String(body.document_id),
            },
            body: text,
        });

        expect(res.status).toBe(200);
        expect(qtyOf(await readOutlet(), OUT_FG)).toBe(10);
        const balance = await prisma.itemStockBalance.findFirstOrThrow({ where: { item_id: itemId, outlet_id: outletId, stock_condition: "GOOD" } });
        expect(Number(balance.qty)).toBe(10);
        // The document wrote one item ledger row, with the integration actor.
        const movement = await prisma.itemStockMovement.findFirstOrThrow({ where: { item_id: itemId, outlet_id: outletId, actor: { startsWith: "integration:" } } });
        expect(movement).toMatchObject({ movement_type: "OUT", qty_before: expect.anything(), reason: "sale" });
    });
});

// S12b: AB15 (an old stock id never reaches item stock) is gone. The old stock id has no reader, and the 404 STOCK_ITEM_NOT_FOUND
// of an unknown item id is tested in stock.adjust.routes.test.ts.
