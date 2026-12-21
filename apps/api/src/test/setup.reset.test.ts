import { describe, expect, test } from "bun:test";
import prisma from "../config/prisma.js";
import { seedDecisionFixture } from "./qc/sampling-standard/sampling-standard.fixture.js";
import { cleanupQcRows, seedCountBoxes, seedCountNotification } from "./qc/qc.fixture.js";
import { seedBaFiles, seedDefect, seedHold, seedLaterDecision } from "./qc/incoming/incoming.decision-place.fixture.js";
import { resetDatabase, TEST_STAFF_ID } from "./setup.js";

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

    test("keeps the system Warehouse and removes every other Warehouse", async () => {
        await prisma.warehouse.create({ data: { slug: "reset-wh", name: "Reset WH", type: ["RAW_MATERIAL"] } });

        await resetDatabase();

        expect(await prisma.warehouse.count({ where: { slug: "reset-wh" } })).toBe(0);
        const system = await prisma.warehouse.findMany({ where: { stock_role: "IN_TRANSIT" } });
        expect(system).toHaveLength(1);
        expect(system[0]).toMatchObject({ slug: "dalam-perjalanan", name: "Dalam Perjalanan", type: [] });
        expect(await prisma.warehouse.count()).toBe(1);
    });

    test("removes transfer rows before the Warehouses and items they restrict", async () => {
        const source = await prisma.warehouse.create({ data: { slug: "reset-src", name: "Reset src", type: ["RAW_MATERIAL"] } });
        const destination = await prisma.warehouse.create({ data: { slug: "reset-dst", name: "Reset dst", type: ["RAW_MATERIAL"] } });
        const rm = await prisma.rawMaterial.create({
            data: { barcode: "RESET-TRF-RM", slug: "reset-trf-rm", name: "Reset transfer RM", is_others: false },
        });
        const transfer = await prisma.stockTransfer.create({
            data: {
                slug: "reset-trf", document_number: "TRF-202611-99999", entity_type: "RM", status: "IN_TRANSIT",
                source_warehouse_id: source.id, destination_warehouse_id: destination.id,
                send_posting_group_id: crypto.randomUUID(), sent_by_id: "u1", sent_by: "u1@test.local", sent_at: new Date(),
                created_by_id: "u1", created_by: "u1@test.local",
                items: { create: { rm_id: rm.id, stock_condition: "GOOD", requested_qty: 5, prepared_qty: 5, sent_qty: 5 } },
            },
            include: { items: true },
        });
        const line = transfer.items[0]!;
        const receipt = await prisma.stockTransferReceipt.create({
            data: {
                transfer_id: transfer.id, sequence: 1, status: "PENDING_APPROVAL", approval_required: true,
                checked_by_id: "u2", checked_by: "u2@test.local",
                items: { create: { transfer_item_id: line.id, qty: 1 } },
            },
        });
        await prisma.stockTransferItem.update({ where: { id: line.id }, data: { pending_qty: 1 } });
        await prisma.stockTransferResolution.create({
            data: {
                transfer_id: transfer.id, transfer_item_id: line.id, kind: "LOSS", qty: 1, reason: "Rusak",
                recorded_by_id: "u2", recorded_by: "u2@test.local",
            },
        });
        await prisma.stockTransferItem.update({ where: { id: line.id }, data: { pending_qty: 2 } });
        await prisma.stockTransferEvent.create({
            data: {
                transfer_id: transfer.id, action: "SEND", actor_id: "u1", actor_email: "u1@test.local", actor_name: "U1",
                idempotency_scope: "send:u1", idempotency_key: crypto.randomUUID(), request_hash: "h".repeat(64),
            },
        });
        expect(receipt.id).toBeTruthy();

        await resetDatabase();

        expect(await prisma.stockTransferEvent.count()).toBe(0);
        expect(await prisma.stockTransferResolution.count()).toBe(0);
        expect(await prisma.stockTransferReceiptItem.count()).toBe(0);
        expect(await prisma.stockTransferReceipt.count()).toBe(0);
        expect(await prisma.stockTransferItem.count()).toBe(0);
        expect(await prisma.stockTransfer.count()).toBe(0);
        expect(await prisma.rawMaterial.count({ where: { barcode: "RESET-TRF-RM" } })).toBe(0);
    });

    test("removes a QC count with its baris isi, its baris temuan, and its notification", async () => {
        const fixture = await seedDecisionFixture();
        const count = await prisma.qCCount.findFirstOrThrow({ where: { lot_id: fixture.lot_id }, select: { id: true } });
        await seedCountBoxes(count.id);
        await seedCountNotification({ count_id: count.id, po_id: fixture.po_id, account_id: TEST_STAFF_ID });

        await resetDatabase();

        expect(await prisma.qCCountBoxFinding.count()).toBe(0);
        expect(await prisma.qCCountBoxLine.count()).toBe(0);
        expect(await prisma.notification.count()).toBe(0);
        expect(await prisma.qCCount.count()).toBe(0);
        expect(await prisma.purchaseOrder.count()).toBe(0);
    });

    test("removes a receive notification before the receipt it restricts (receive-quantity-difference, plan N9)", async () => {
        const fixture = await seedDecisionFixture();
        await prisma.notification.create({
            data: {
                slug: `ntf-receive-${crypto.randomUUID()}`, account_id: TEST_STAFF_ID, type: "QC_RECEIVE_DIFFERENCE",
                po_id: fixture.po_id, receipt_id: fixture.receipt_id, category: "LOCAL",
            },
        });

        await resetDatabase();

        expect(await prisma.notification.count()).toBe(0);
        expect(await prisma.purchaseReceipt.count()).toBe(0);
        expect(await prisma.purchaseOrder.count()).toBe(0);
    });

    // Plan N14: the baris cacat and the photos refuse a row delete, and a later decision restricts the first one.
    test.each([["resetDatabase", resetDatabase], ["cleanupQcRows", cleanupQcRows]] as const)(
        "%s removes a HOLD with its baris cacat, its photo, its BA file, and a later decision",
        async (_name, reset) => {
            const fixture = await seedDecisionFixture();
            const hold = await seedHold(fixture.lot_id);
            await seedDefect(hold.id);
            await seedBaFiles(hold);
            await seedLaterDecision(fixture.lot_id, hold, { good: 1, reject: 9 });

            await reset();

            expect(await prisma.qCDecisionDefectPhoto.count()).toBe(0);
            expect(await prisma.qCDecisionDefect.count()).toBe(0);
            expect(await prisma.qCDecision.count()).toBe(0);
            expect(await prisma.qCLot.count()).toBe(0);
            await resetDatabase();
        },
    );

    test("puts the singleton forecast settings back to the schema defaults", async () => {
        // 27 test files write this singleton row and it outlives a per-file reset. A leftover
        // `fg_forecast_active = false` switches the BOM safety source to AVG_SALES and fails
        // `forecast/rm/rm-planning.source.test.ts` in a full parallel run.
        await prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
        await prisma.forecastSetting.update({
            where: { id: 1 },
            data: {
                fg_forecast_active: false,
                sales_history_months: 9,
                fg_horizon_months: 12,
                updated_by: "leftover@test.local",
            },
        });

        await resetDatabase();

        const setting = await prisma.forecastSetting.findUniqueOrThrow({ where: { id: 1 } });
        expect(setting).toMatchObject({
            fg_forecast_active: true,
            sales_history_months: 3,
            fg_horizon_months: 4,
            updated_by: null,
        });
        expect(await prisma.forecastSetting.count()).toBe(1);
    });

    test("puts the approval policy back to both switches on at revision 1 with no history", async () => {
        await prisma.stockTransferApprovalPolicy.update({
            where: { id: 1 },
            data: { send_approval_enabled: false, receive_approval_enabled: false, revision: 3 },
        });
        await prisma.stockTransferApprovalPolicyChange.create({
            data: {
                policy_id: 1, revision: 2, before_send_enabled: true, after_send_enabled: false,
                before_receive_enabled: true, after_receive_enabled: false,
                actor_id: "u1", actor_email: "u1@test.local", reason: "Uji",
                idempotency_scope: "policy:u1", idempotency_key: crypto.randomUUID(), request_hash: "h".repeat(64),
            },
        });

        await resetDatabase();

        const policy = await prisma.stockTransferApprovalPolicy.findUniqueOrThrow({ where: { id: 1 } });
        expect(policy).toMatchObject({ send_approval_enabled: true, receive_approval_enabled: true, revision: 1 });
        expect(await prisma.stockTransferApprovalPolicyChange.count()).toBe(0);
    });
});
