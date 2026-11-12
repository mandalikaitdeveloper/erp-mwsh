import { describe, expect, test } from "bun:test";
import prisma from "../config/prisma.js";
import { resetDatabase } from "./setup.js";

describe("resetDatabase", () => {
    test("removes anchor groups and their items before the raw materials they restrict", async () => {
        const anchor = await prisma.rawMaterial.create({
            data: { barcode: "RESET-ANCHOR", slug: "reset-anchor", name: "Reset anchor", is_others: false },
        });
        const member = await prisma.rawMaterial.create({
            data: { barcode: "RESET-MEMBER", slug: "reset-member", name: "Reset member", is_others: false },
        });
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
        expect(await prisma.rawMaterial.count({ where: { barcode: { startsWith: "RESET-" } } })).toBe(0);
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
