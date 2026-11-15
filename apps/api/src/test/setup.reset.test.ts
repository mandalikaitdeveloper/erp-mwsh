import { describe, expect, test } from "bun:test";
import prisma from "../config/prisma.js";
import { resetDatabase } from "./setup.js";

// Item master: an item with the RM role (data.md "FK graph": child FKs target the role rows).
async function createRmItem(sku: string) {
    return prisma.item.create({
        data: { sku, slug: sku.toLowerCase(), name: sku, rm_detail: { create: {} } },
    });
}

describe("resetDatabase", () => {
    test("removes anchor groups and their items before the RM role rows and items they restrict", async () => {
        const anchor = await createRmItem("RESET-ANCHOR");
        const member = await createRmItem("RESET-MEMBER");
        await prisma.rmAnchorGroup.create({
            data: {
                name: "Reset group",
                anchor_unit_label: "lembar",
                units_per_pack: 100,
                stock_per_anchor_unit: 0.5,
                items: {
                    create: [
                        { rm_id: anchor.id, role: "ANCHOR" },
                        { rm_id: member.id, role: "MEMBER", yield_per_anchor_unit: 232 },
                    ],
                },
            },
        });

        await resetDatabase();

        expect(await prisma.rmAnchorGroupItem.count()).toBe(0);
        expect(await prisma.rmAnchorGroup.count()).toBe(0);
        expect(await prisma.rawMaterialDetail.count({ where: { item_id: { in: [anchor.id, member.id] } } })).toBe(0);
        expect(await prisma.item.count({ where: { sku: { startsWith: "RESET-" } } })).toBe(0);
    });

    test("removes item balances, issuances, posted movements, RM forecasts, and the SKU registry before their items (L144)", async () => {
        const unit = await prisma.unit.create({ data: { slug: "reset-unit", name: "Reset unit" } });
        const category = await prisma.itemCategory.create({ data: { slug: "reset-category", name: "Reset category" } });
        const item = await prisma.item.create({
            data: {
                sku: "RESET-ITEM", slug: "reset-item", name: "Reset item", unit_id: unit.id, category_id: category.id,
                fg_detail: { create: {} }, rm_detail: { create: {} },
            },
        });
        const channel = await prisma.issuanceChannel.create({ data: { code: "RESET-CH", name: "Reset channel", created_by: "reset@test.local" } });
        await prisma.itemStock.create({
            data: { item_id: item.id, location_id: "reset-location", period_month: new Date("2026-11-01"), qty: 1 },
        });
        await prisma.itemIssuance.create({
            data: { item_id: item.id, channel_id: channel.id, year: 2026, month: 11, qty: 1, created_by: "reset@test.local" },
        });
        await prisma.stockMovement.create({
            data: {
                entity_type: "RM", entity_id: item.id, item_id: item.id, location_id: "reset-location",
                period_month: new Date("2026-11-01"), type: "IN", qty: 1, qty_before: 0, qty_after: 1,
                reason: "reset", created_by: "reset@test.local",
            },
        });
        await prisma.rMForecast.create({
            data: {
                rm_id: item.id, month: 11, year: 2026, base_forecast: 1, final_forecast: 1,
                forecast_for: new Date("2026-11-01"), generated_in: new Date("2026-10-01"),
            },
        });
        await prisma.itemSkuRegistry.create({ data: { sku: "RESET-ITEM", item_id: item.id } });

        await resetDatabase();

        expect(await prisma.itemStock.count()).toBe(0);
        expect(await prisma.itemIssuance.count()).toBe(0);
        expect(await prisma.stockMovement.count({ where: { item_id: item.id } })).toBe(0);
        expect(await prisma.rMForecast.count({ where: { rm_id: item.id } })).toBe(0);
        expect(await prisma.finishGoodDetail.count({ where: { item_id: item.id } })).toBe(0);
        expect(await prisma.rawMaterialDetail.count({ where: { item_id: item.id } })).toBe(0);
        expect(await prisma.item.count()).toBe(0);
        expect(await prisma.itemCategory.count()).toBe(0);
        expect(await prisma.itemSkuRegistry.count()).toBe(0);
        expect(await prisma.unit.count({ where: { slug: "reset-unit" } })).toBe(0);
    });

    test("removes payment term documents before the purchase orders they restrict", async () => {
        const supplier = await prisma.supplier.create({
            data: { code: "RESET-SUP", name: "Reset supplier", slug: "reset-supplier" },
        });
        const po = await prisma.purchaseOrder.create({
            data: {
                slug: "reset-po", supplier_id: supplier.id, source: "MANUAL", currency: "IDR", exchange_rate: 1,
                po_date: new Date("2026-10-01"), total_amount: 0, total_amount_idr: 0,
                supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
                created_by: "reset@test.local", updated_by: "reset@test.local",
            },
        });
        await prisma.purchaseOrderPaymentTermDocument.create({
            data: {
                slug: "reset-term-document", po_id: po.id, term_slug: "reset-term", document_type: "OTHER",
                title: "Reset document", file_key: "reset/key.pdf", original_name: "key.pdf",
                mime_type: "application/pdf", size_bytes: 1, uploaded_by: "reset@test.local",
            },
        });

        await resetDatabase();

        expect(await prisma.purchaseOrderPaymentTermDocument.count()).toBe(0);
        expect(await prisma.purchaseOrder.count()).toBe(0);
    });

    test("removes forecast groups of any owner, so the seed can create its own", async () => {
        await prisma.forecastGroup.create({
            data: { name: "Reset group", name_key: "reset group", created_by: "SYSTEM_IMPORT", updated_by: "SYSTEM_IMPORT" },
        });

        await resetDatabase();

        expect(await prisma.forecastGroup.count()).toBe(0);
    });
});
