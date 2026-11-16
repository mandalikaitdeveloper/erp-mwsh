import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import prisma from "../../config/prisma.js";
import { QueryIntegrationCatalogSchema } from "../../modules/integration/catalog/fg/fg.schema.js";
import { QueryIntegrationOutletStockSchema } from "../../modules/integration/outlet-stock/outlet-stock.schema.js";
import { QueryIntegrationPurchaseOrderSchema } from "../../modules/integration/purchase-order/purchase-order.schema.js";
import * as fgCatalog from "../../modules/integration/catalog/fg/fg.service.js";
import * as outletStock from "../../modules/integration/outlet-stock/outlet-stock.service.js";
import * as purchaseOrder from "../../modules/integration/purchase-order/purchase-order.service.js";
import { deleteItemLeftovers, deleteItems, seedItem } from "../inventory/fg/fg-item.fixture.js";

// T19, AC8 (IM-INT-C01): after the item master release, each Integration API response equals the T0 baseline
// (`fixtures/item-master-baseline/`, captured on the base commit 56cf3460c), except the approved value map:
// FG status PENDING and FAVOURITE become ACTIVE. The dataset is the T0 seed, written on items. Only IMB- rows
// are compared, so rows of other test files do not matter.
const DIR = new URL("./fixtures/item-master-baseline/", import.meta.url);
const ACTOR = "item-master-baseline@test.local";
const T = (iso: string) => new Date(iso);
const D = (value: number) => new Prisma.Decimal(value);
const PO_SCOPES = ["integration:purchase-order:fragrance:read", "integration:purchase-order:import:read", "integration:purchase-order:local:read"];
const APPROVED_STATUS_MAP: Record<string, string> = { PENDING: "ACTIVE", FAVOURITE: "ACTIVE" };

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
// The same normalization as the T0 capture script: wire JSON, keys sorted at every depth, server_time masked.
const stable = (value: unknown): Json => {
    const walk = (node: Json): Json => {
        if (Array.isArray(node)) return node.map(walk);
        if (node === null || typeof node !== "object") return node;
        return Object.fromEntries(Object.keys(node).sort().map((key) => [key, key === "server_time" ? "<server_time>" : walk(node[key]!)]));
    };
    return walk(JSON.parse(JSON.stringify(value)) as Json);
};
const baseline = async <T>(name: string): Promise<T> => (await Bun.file(new URL(`${name}.json`, DIR)).json()) as T;

type FgRow = { code: string; status: string; slug: string };
const mapValues = (rows: FgRow[]): FgRow[] => rows.map((row) => ({ ...row, status: APPROVED_STATUS_MAP[row.status] ?? row.status }));
const isImb = (code: string) => code.startsWith("IMB-");

const FG_SEEDS = [
    { code: "IMB-FG-01", status: "ACTIVE", gender: "WOMEN", updated: "2026-10-02", description: "Baseline active FG" },
    { code: "IMB-FG-02", status: "ACTIVE", gender: "MEN", updated: "2026-10-20" },
    { code: "IMB-FG-03", status: "ACTIVE", updated: "2026-10-21" },
    { code: "IMB-FG-04", status: "DISCONTINUE", updated: "2026-10-05" },
    { code: "IMB-FG-05", status: "NEW_LAUNCHING", updated: "2026-10-22" },
    { code: "IMB-FG-06", status: "ACTIVE", is_others: true, updated: "2026-10-03" },
    { code: "IMB-FG-P", status: "ACTIVE", updated: "2026-10-18" },
    { code: "IMB-FG-T", status: "ACTIVE", deleted: "2026-10-25", updated: "2026-10-25" },
] as const;
const RM_SEEDS = [
    { code: "IMB-RM-01", unit: "imb-gr", category: "imb-oil" },
    { code: "IMB-RM-02", unit: "imb-pcs", category: "imb-pack" },
    { code: "IMB-RM-P", unit: "imb-pcs", category: "imb-pack" },
] as const;
const PO_SEEDS = [
    { slug: "imb-po-01", number: "PO-202610-IMB1", status: "ORDERED", supplier: "L", lines: [["IMB-RM-01", "IMB GR", 100, 0, 1000], ["IMB-RM-02", "IMB PCS", 50, 10, 250]] },
    { slug: "imb-po-02", number: "PO-202610-IMB2", status: "PARTIALLY_RECEIVED", supplier: "F", lines: [["IMB-RM-P", "IMB PCS", 20, 0, 5000]] },
    { slug: "imb-po-03", number: null, status: "DRAFT", supplier: "L", lines: [["IMB-RM-01", "IMB GR", 5, 0, 1000]] },
    { slug: "imb-po-04", number: "PO-202610-IMB4", status: "RECEIVED", supplier: "L", lines: [["IMB-RM-02", "IMB PCS", 8, 0, 250]] },
] as const;

const businessMonth = () => new Date(`${currentPeriodMonth()}-01T00:00:00.000Z`);
const previousMonth = () => new Date(Date.UTC(businessMonth().getUTCFullYear(), businessMonth().getUTCMonth() - 1, 1));

const cleanup = async () => {
    await prisma.purchaseOrderItem.deleteMany({ where: { po: { slug: { startsWith: "imb-po-" } } } });
    await prisma.purchaseOrder.deleteMany({ where: { slug: { startsWith: "imb-po-" } } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: "IMB-" } } });
    await prisma.warehouse.deleteMany({ where: { slug: "imb-wh-rm" } });
    await deleteItems({ sku: { startsWith: "IMB-" } });
    await deleteItemLeftovers("IMB-");
    await prisma.outlet.deleteMany({ where: { code: { startsWith: "IMB-" } } });
};

beforeAll(async () => {
    await cleanup();
    const pcs = await prisma.unit.upsert({ where: { slug: "imb-pcs" }, update: {}, create: { slug: "imb-pcs", name: "IMB PCS" } });
    const gr = await prisma.unit.upsert({ where: { slug: "imb-gr" }, update: {}, create: { slug: "imb-gr", name: "IMB GR" } });
    const size = await prisma.finishGoodSize.upsert({ where: { size: 9100 }, update: {}, create: { size: 9100 } });
    const category = async (slug: string, name: string) => prisma.itemCategory.upsert({ where: { slug }, update: {}, create: { slug, name } });
    const [edp, oil, pack] = [await category("imb-edp", "IMB EDP"), await category("imb-oil", "IMB Oil"), await category("imb-pack", "IMB Packaging")];
    const categories: Record<string, number> = { "imb-oil": oil.id, "imb-pack": pack.id };
    const units: Record<string, number> = { "imb-gr": gr.id, "imb-pcs": pcs.id };

    const fg = new Map<string, string>();
    for (const seed of FG_SEEDS) {
        const item = await seedItem({
            sku: seed.code, slug: seed.code.toLowerCase(), name: `Baseline ${seed.code}`, status: seed.status, roles: ["FG"], forecastParam: false,
            unit_id: pcs.id, is_others: "is_others" in seed, deleted_at: "deleted" in seed ? T(`${seed.deleted}T00:00:00.000Z`) : null,
        });
        await prisma.item.update({ where: { id: item.id }, data: { category_id: edp.id, updated_by: ACTOR } });
        await prisma.finishGoodDetail.update({
            where: { item_id: item.id },
            data: { gender: "gender" in seed ? seed.gender : "UNISEX", description: "description" in seed ? seed.description : null, size_id: size.id },
        });
        fg.set(seed.code, item.id);
    }
    const rm = new Map<string, string>();
    for (const seed of RM_SEEDS) {
        const item = await seedItem({ sku: seed.code, slug: seed.code.toLowerCase(), name: `Baseline ${seed.code}`, roles: ["RM"], unit_id: units[seed.unit]! });
        await prisma.item.update({ where: { id: item.id }, data: { category_id: categories[seed.category]!, updated_by: ACTOR } });
        rm.set(seed.code, item.id);
    }

    const outlet1 = await prisma.outlet.create({ data: { slug: "imb-outlet-1", code: "IMB-OUT-1", name: "IMB Outlet 1", type: "RETAIL" } });
    const outlet2 = await prisma.outlet.create({ data: { slug: "imb-outlet-2", code: "IMB-OUT-2", name: "IMB Outlet 2", type: "ONLINE" } });
    const now = businessMonth();
    const stock = (code: string, location: string, period: Date, condition: "GOOD" | "REJECT", qty: number) =>
        ({ item_id: fg.get(code)!, location_id: location, period_month: period, stock_condition: condition, qty: D(qty) });
    await prisma.itemStock.createMany({ data: [
        stock("IMB-FG-01", outlet1.id, now, "GOOD", 12), stock("IMB-FG-01", outlet1.id, now, "REJECT", 3), stock("IMB-FG-02", outlet1.id, now, "GOOD", 0),
        stock("IMB-FG-04", outlet1.id, now, "GOOD", -2), stock("IMB-FG-T", outlet1.id, now, "GOOD", 5), stock("IMB-FG-03", outlet1.id, previousMonth(), "GOOD", 7),
        stock("IMB-FG-P", outlet2.id, now, "GOOD", 4),
    ] });

    const supplier = async (suffix: "L" | "F") => prisma.supplier.create({
        data: { code: `IMB-SUP-${suffix}`, slug: `imb-sup-${suffix.toLowerCase()}`, name: suffix === "L" ? "IMB Local Supplier" : "IMB Fragrance Supplier",
            source: "LOCAL", currency: "IDR", is_fragrance: suffix === "F", updated_by: ACTOR },
    });
    const suppliers = { L: await supplier("L"), F: await supplier("F") };
    const warehouse = await prisma.warehouse.create({ data: { slug: "imb-wh-rm", name: "IMB RM Warehouse", type: ["RAW_MATERIAL"], updated_by: ACTOR } });
    for (const seed of PO_SEEDS) {
        const total = seed.lines.reduce((sum, line) => sum + line[2] * line[4], 0);
        const ordered = seed.status !== "DRAFT";
        await prisma.purchaseOrder.create({
            data: {
                slug: seed.slug, po_number: seed.number, supplier_id: suppliers[seed.supplier].id, destination_warehouse_id: warehouse.id, source: "MANUAL",
                status: seed.status, currency: "IDR", exchange_rate: D(1), version: 1, po_date: T("2026-10-01T00:00:00.000Z"),
                expected_delivery_date: T("2026-11-10T00:00:00.000Z"), total_amount: total, total_amount_idr: total, supplier_payable_amount: total,
                supplier_payable_amount_idr: total, created_by: ACTOR, updated_by: ACTOR, ordered_by: ordered ? ACTOR : null,
                ordered_at: ordered ? T("2026-10-03T00:00:00.000Z") : null,
                items: {
                    create: seed.lines.map((line, index) => ({
                        slug: `${seed.slug}-item-${index + 1}`, rm_id: rm.get(line[0])!, rm_code_snapshot: line[0], rm_name_snapshot: `Baseline ${line[0]}`,
                        rm_uom_snapshot: line[1], ordered_qty: D(line[2]), cancelled_qty: D(line[3]), manual_qty: D(line[2]), unit_price: D(line[4]),
                        expected_delivery_date: T("2026-11-10T00:00:00.000Z"), created_at: T(`2026-10-03T00:00:0${index}.000Z`),
                    })),
                },
            },
        });
    }

    // Pin every clock value that a response shows, as the T0 seed did.
    await prisma.$executeRaw`UPDATE items SET created_at = '2026-10-01T00:00:00Z' WHERE sku LIKE 'IMB-%'`;
    await prisma.$executeRaw`UPDATE finish_good_details SET created_at = '2026-10-01T00:00:00Z', updated_at = '2026-10-01T00:00:00Z' WHERE item_id IN (SELECT id FROM items WHERE sku LIKE 'IMB-FG-%')`;
    for (const seed of FG_SEEDS) {
        await prisma.$executeRaw`UPDATE items SET updated_at = ${T(`${seed.updated}T00:00:00.000Z`)} WHERE sku = ${seed.code}`;
    }
    await prisma.$executeRaw`UPDATE items SET updated_at = '2026-10-02T00:00:00Z' WHERE sku LIKE 'IMB-RM-%'`;
    await prisma.$executeRaw`UPDATE item_stocks SET updated_at = '2026-10-06T00:00:00Z' WHERE item_id IN (SELECT id FROM items WHERE sku LIKE 'IMB-%')`;
    await prisma.$executeRaw`UPDATE purchase_orders SET created_at = '2026-10-03T00:00:00Z', updated_at = '2026-10-07T00:00:00Z' WHERE slug LIKE 'imb-po-%'`;
    await prisma.$executeRaw`UPDATE purchase_order_items SET updated_at = '2026-10-07T00:00:00Z' WHERE slug LIKE 'imb-po-%'`;
});
afterAll(cleanup);

const catalogPages = async (query: Record<string, string>): Promise<FgRow[]> => {
    const rows: FgRow[] = [];
    let cursor: string | undefined;
    do {
        const page = await fgCatalog.list(QueryIntegrationCatalogSchema.parse({ ...query, take: "100", ...(cursor ? { cursor } : {}) }));
        rows.push(...page.items);
        cursor = page.next_cursor ?? undefined;
    } while (cursor);
    return rows.filter((row) => isImb(row.code));
};

describe("AC8: catalog responses equal the T0 baseline, up to the approved value map", () => {
    test("finished-goods full sync", async () => {
        const expected = mapValues((await baseline<{ items: FgRow[] }>("catalog-finished-goods-full")).items.filter((row) => isImb(row.code)));

        expect(stable(await catalogPages({}))).toEqual(stable(expected));
    });

    test("finished-goods incremental sync from the T0 watermark, tombstone included", async () => {
        const file = await baseline<{ items: FgRow[]; params: { updated_since: string } }>("catalog-finished-goods-incremental");
        const expected = mapValues(file.items.filter((row) => isImb(row.code)));

        expect(expected.map((row) => row.code)).toContain("IMB-FG-T");
        expect(stable(await catalogPages({ updated_since: file.params.updated_since }))).toEqual(stable(expected));
    });

    test("the only differing values of the whole catalog baseline are the mapped statuses", async () => {
        const raw = (await baseline<{ items: FgRow[] }>("catalog-finished-goods-full")).items.filter((row) => isImb(row.code));

        const differing = raw.filter((row) => APPROVED_STATUS_MAP[row.status] !== undefined).map((row) => row.status).sort();

        expect(differing).toEqual(["FAVOURITE", "PENDING"]);
    });
});

describe("AC8: outlet stock and purchase orders equal the T0 baseline", () => {
    test("outlet stock: paged and by fg_codes, for each fixture outlet", async () => {
        type Expected = { outlets: Record<string, { paged: { ok: Array<Record<string, Json>> }; fg_codes: { ok: Record<string, Json> } }> };
        const file = await baseline<Expected>("outlet-stock");
        const fgCodes = (await baseline<{ items: FgRow[] }>("catalog-finished-goods-full")).items.map((row) => row.code).filter(isImb).sort().slice(0, 100);

        for (const [code, expected] of Object.entries(file.outlets)) {
            const pages: unknown[] = [];
            let cursor: string | undefined;
            do {
                const page = await outletStock.getCurrentStock(code, QueryIntegrationOutletStockSchema.parse({ take: "100", ...(cursor ? { cursor } : {}) }));
                pages.push({ ...page, next_cursor: page.next_cursor ? "<cursor>" : null });
                cursor = page.next_cursor ?? undefined;
            } while (cursor);
            const byCodes = await outletStock.getCurrentStock(code, QueryIntegrationOutletStockSchema.parse({ fg_codes: fgCodes.join(",") }));

            expect(stable(pages)).toEqual(expected.paged.ok);
            expect(stable(byCodes)).toEqual(expected.fg_codes.ok);
        }
    });

    test("purchase order list and detail", async () => {
        const list = await baseline<{ items: Array<{ po_number: string }> }>("purchase-order-list");
        const details = await baseline<{ details: Record<string, { ok: Json } | { error: Json }> }>("purchase-order-detail");
        const mine = (po: { po_number: string }) => po.po_number.includes("IMB");
        const pages: Awaited<ReturnType<typeof purchaseOrder.list>>["items"] = [];
        let cursor: string | undefined;
        do {
            const page = await purchaseOrder.list(QueryIntegrationPurchaseOrderSchema.parse({ take: "100", ...(cursor ? { cursor } : {}) }), PO_SCOPES);
            pages.push(...page.items);
            cursor = page.next_cursor ?? undefined;
        } while (cursor);

        expect(stable(pages.filter(mine))).toEqual(stable(list.items.filter(mine)));
        for (const [number, expected] of Object.entries(details.details)) {
            expect(stable({ ok: await purchaseOrder.detail(number, PO_SCOPES) })).toEqual(expected);
        }
    });
});
