import { describe, expect, test } from "bun:test";
import prisma from "../config/prisma.js";
import { createItem } from "../modules/application/item/item.service.js";
import { seedDecisionFixture } from "./qc/sampling-standard/sampling-standard.fixture.js";
import { cleanupQcRows, seedCountBoxes, seedCountNotification } from "./qc/qc.fixture.js";
import { seedBaFiles, seedDefect, seedHold, seedLaterDecision } from "./qc/incoming/incoming.decision-place.fixture.js";
import { resetDatabase, TEST_STAFF_ID } from "./setup.js";
import { legacyRm, legacyRmAnchorGroupItem } from "./fixtures/legacy-rows.js";
import { cleanupItemQcPos, seedItemOrderedPo, seedItemReceipt } from "./purchase/po/po-item-qc.fixture.js";

type ItemPo = Awaited<ReturnType<typeof seedItemOrderedPo>>;
type ItemReceipt = Awaited<ReturnType<typeof seedItemReceipt>>;
type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

// A completed QC incoming at the QC Warehouse with one item lot of 10 (accepted = good + handed over).
async function seedItemLot(tx: Tx, po: ItemPo, receipt: ItemReceipt, tag: string, handedOverQty: number) {
    const line = await tx.purchaseOrderItem.findUniqueOrThrow({ where: { id: po.po_item_ids[0]! }, select: { item_id: true, item_type: true } });
    const incoming = await tx.qCIncoming.create({ data: {
        slug: `reset-pyr-in-${tag}`, incoming_number: `QCI-RESET-${tag}`, po_id: po.po_id, qc_warehouse_id: po.qc_warehouse_id,
        coverage_rule: "COUNT", delivery_note_number: `SJ-${tag}`, delivery_note_date: new Date(), status: "INSPECTION_COMPLETED",
        received_on: new Date(), receipt_id: receipt.receipt_id, created_by: "reset@test.local", created_by_id: "reset",
    } });
    const incomingItem = await tx.qCIncomingItem.create({ data: {
        slug: `reset-pyr-ii-${tag}`, incoming_id: incoming.id, po_id: po.po_id, po_item_id: po.po_item_ids[0]!,
        item_id: line.item_id, item_type: line.item_type, delivery_note_qty: 10, received_qty: 10, destination_kind: "RM",
        destination_warehouse_id: po.warehouse_id,
    } });
    const lot = await tx.qCLot.create({ data: {
        slug: `reset-pyr-lot-${tag}`, lot_code: `LOT-RESET-${tag}`, incoming_id: incoming.id, incoming_item_id: incomingItem.id,
        po_item_id: po.po_item_ids[0]!, item_id: line.item_id, item_type: line.item_type, qc_warehouse_id: po.qc_warehouse_id,
        receipt_item_id: receipt.receipt_item_id, received_qty: 10, accepted_qty: 10, good_qty: 10 - handedOverQty,
        handed_over_qty: handedOverQty, stock_place: "QC_WAREHOUSE",
    } });
    return { incoming, lot };
}

describe("resetDatabase", () => {
    // #890 (Q04): `bun test --serial` shares modules between files, so the PIQC- fixture outlives the preload reset.
    // Its cached unit id then points at a deleted unit, and the next item create fails on items_unit_id_fkey.
    test("lets a shared item fixture create an item after the reset deleted its units", async () => {
        await seedItemOrderedPo([10]);
        await expect(resetDatabase()).resolves.toBeUndefined();
        await expect(seedItemOrderedPo([10])).resolves.toBeDefined();
    });

    // T8 (N5, L144): a handover item restricts its lot, and its header restricts the main Warehouses. The reset deletes the
    // items before the header and both before the lots and incomings.
    test("removes a RECEIVED handover and its item before the lots, incomings, and Warehouses", async () => {
        const po = await seedItemOrderedPo([10]);
        const receipt = await seedItemReceipt(po, { qty: 10 });
        const tag = crypto.randomUUID().slice(0, 8);
        await prisma.$transaction(async (tx) => {
            const { incoming, lot } = await seedItemLot(tx, po, receipt, tag, 3);
            const handover = await tx.qCHandover.create({ data: {
                slug: `reset-pyr-${tag}`, handover_number: `QCH-RESET-${tag}`, status: "RECEIVED",
                source_warehouse_id: po.qc_warehouse_id, destination_warehouse_id: po.warehouse_id, destination_kind: "RM",
                occurred_on: new Date(), surrendered_by_id: "reset", surrendered_by_name: "Reset", received_at: new Date(),
                receive_posting_group_id: crypto.randomUUID(), created_by: "reset@test.local", created_by_id: "reset",
            } });
            await tx.qCHandoverItem.create({ data: {
                slug: `reset-pyr-item-${tag}`, handover_id: handover.id, lot_id: lot.id, source_warehouse_id: po.qc_warehouse_id,
                destination_warehouse_id: po.warehouse_id, qty: 3, received_qty: 3,
            } });
        });
        expect(await prisma.qCHandover.count({ where: { status: "RECEIVED" } })).toBe(1);
        expect(await prisma.qCHandoverItem.count({ where: { received_qty: { not: null } } })).toBe(1);

        await expect(resetDatabase()).resolves.toBeUndefined();

        expect(await prisma.qCHandoverItem.count()).toBe(0);
        expect(await prisma.qCHandover.count()).toBe(0);
        expect(await prisma.qCLot.count()).toBe(0);
        expect(await prisma.qCIncoming.count()).toBe(0);
    });

    // S4-2c T29 (data.md → Migration notes (S4-2), L290): a release row restricts its issue line, so the reset deletes
    // qc_issue_releases before qc_issue_items inside the QC transaction.
    test("removes an issue release row before the issue line it restricts", async () => {
        // The fixture caches unit ids; the reset of the test above removed those units, and its cleanup clears the cache.
        await cleanupItemQcPos();
        const po = await seedItemOrderedPo([10]);
        const receipt = await seedItemReceipt(po, { qty: 10 });
        const tag = crypto.randomUUID().slice(0, 8);
        await prisma.$transaction(async (tx) => {
            // LOAN 1, returned 1, released 1: the lot is back to 10 GOOD.
            const { lot } = await seedItemLot(tx, po, receipt, tag, 0);
            const issue = await tx.qCIssue.create({ data: {
                slug: `reset-iss-${tag}`, issue_number: `QCG-RESET-${tag}`, type: "LOAN", purpose: "SAMPLING", status: "RETURNED",
                qc_warehouse_id: po.qc_warehouse_id, occurred_on: new Date(), recipient_name: "Lab QC",
                created_by: "reset@test.local", created_by_id: "reset",
            } });
            const issueItem = await tx.qCIssueItem.create({ data: {
                slug: `reset-iss-item-${tag}`, issue_id: issue.id, lot_id: lot.id, qc_warehouse_id: po.qc_warehouse_id,
                source_condition: "GOOD", issued_qty: 1, returned_qty: 1, released_qty: 1,
            } });
            await tx.qCIssueRelease.create({ data: {
                slug: `reset-rel-${tag}`, issue_id: issue.id, issue_item_id: issueItem.id, qty: 1, reason: "Layak pakai",
                posting_group_id: crypto.randomUUID(), occurred_on: new Date(), created_by: "reset@test.local", created_by_id: "reset",
            } });
        });
        expect(await prisma.qCIssueRelease.count()).toBe(1);

        await expect(resetDatabase()).resolves.toBeUndefined();

        expect(await prisma.qCIssueRelease.count()).toBe(0);
        expect(await prisma.qCIssueItem.count()).toBe(0);
        expect(await prisma.qCIssue.count()).toBe(0);
        expect(await prisma.qCLot.count()).toBe(0);
    });

    test("removes anchor groups and their items before the raw materials they restrict", async () => {
        const anchor = await legacyRm.create({
            data: { barcode: "RESET-ANCHOR", slug: "reset-anchor", name: "Reset anchor", is_others: false },
        });
        const member = await legacyRm.create({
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

        expect(await legacyRmAnchorGroupItem.count()).toBe(0);
        expect(await prisma.rmAnchorGroup.count()).toBe(0);
        expect(await legacyRm.count({ where: { barcode: { startsWith: "RESET-" } } })).toBe(0);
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

    test("removes item issuance before the item and the channel it restricts", async () => {
        const item = await createItem(
            { type: "RM", data: { sku: "RESET-ISS-RM", name: "Reset issuance RM", category: "RESET-ISS-CAT", unit: "RESET-ISS-UNIT" } },
            "reset@test.local",
        );
        const channel = await prisma.issuanceChannel.create({
            data: { code: "RESET-CH", name: "Reset channel", created_by: "reset@test.local" },
        });
        await prisma.itemIssuance.create({
            data: {
                item_id: item.id, item_type: "RM", channel_id: channel.id, year: 2026, month: 10, qty: 1.25,
                created_by: "reset@test.local",
            },
        });

        await resetDatabase();

        expect(await prisma.itemIssuance.count()).toBe(0);
        expect(await prisma.item.count({ where: { sku: "RESET-ISS-RM" } })).toBe(0);
        expect(await prisma.issuanceChannel.count({ where: { code: "RESET-CH" } })).toBe(0);
    });

    test("removes RM planning rows of an item before the item they restrict (L290, S3b-1)", async () => {
        const item = await createItem(
            { type: "RM", data: { sku: "RESET-PLAN-RM", name: "Reset planning RM", category: "RESET-PLAN-CAT", unit: "RESET-PLAN-UNIT" } },
            "reset@test.local",
        );
        const period = { month: 3, year: 2027 };
        await prisma.rMForecast.create({
            data: {
                item_id: item.id, item_type: "RM", ...period, base_forecast: 10, final_forecast: 10,
                forecast_for: new Date("2027-03-01"), generated_in: new Date("2027-02-01"),
            },
        });
        await prisma.rMSafetyStock.create({
            data: {
                item_id: item.id, item_type: "RM", ...period, mean_absolute_error: 1, safety_stock_quantity: 2,
                safety_stock_ratio: 3, z_value_used: 1.65,
            },
        });
        await prisma.rmForecastModelDecision.create({
            data: {
                item_id: item.id, item_type: "RM", year: 2027, month: 3, chosen_model: "MA3", reason: "NEW", margin_used: 0,
            },
        });
        await prisma.rawMaterialForecastParam.create({ data: { item_id: item.id, item_type: "RM" } });
        await prisma.rMNeedOverride.create({
            data: { item_id: item.id, item_type: "RM", ...period, quantity: 5, created_by: "reset@test.local" },
        });

        await resetDatabase();

        expect(await prisma.rMForecast.count()).toBe(0);
        expect(await prisma.rMSafetyStock.count()).toBe(0);
        expect(await prisma.rmForecastModelDecision.count()).toBe(0);
        expect(await prisma.rawMaterialForecastParam.count({ where: { item_id: { not: null } } })).toBe(0);
        expect(await prisma.rMNeedOverride.count()).toBe(0);
        expect(await prisma.item.count({ where: { sku: "RESET-PLAN-RM" } })).toBe(0);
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
        const rm = await legacyRm.create({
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
        expect(await legacyRm.count({ where: { barcode: "RESET-TRF-RM" } })).toBe(0);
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

    // purchase-payment T18 (N6, L144): a reminder restricts its PO, and a reminder notification restricts its reminder.
    // The reset deletes the notifications, then the reminders, then the PO.
    test("removes a payment reminder and its notification before the PO they restrict (purchase-payment T18)", async () => {
        const po = await seedItemOrderedPo([10]);
        const reminder = await prisma.purchaseOrderPaymentReminder.create({
            data: {
                po_id: po.po_id, term_slug: `reset-term-${crypto.randomUUID()}`, term_number: 1, due_date: new Date("2026-12-31"),
                offset_days: -7, remaining_amount: 100, currency: "IDR", missing_invoice: true, category: "LOCAL",
            },
        });
        await prisma.notification.create({
            data: {
                slug: `ntf-reminder-${crypto.randomUUID()}`, account_id: TEST_STAFF_ID, type: "PO_PAYMENT_TERM_REMINDER",
                po_id: po.po_id, reminder_id: reminder.id, category: "LOCAL",
            },
        });

        await expect(resetDatabase()).resolves.toBeUndefined();

        expect(await prisma.notification.count()).toBe(0);
        expect(await prisma.purchaseOrderPaymentReminder.count()).toBe(0);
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
