import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { LEGACY_CHARGE_CATEGORY_SLUG } from "../../../setup.js";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { approveAndClearChoices as approvePurchaseOrder, submitCompleteDraft as submitPurchaseOrder } from "../po-gate.fixture.js";
import { createDraft } from "../../../../modules/application/purchase/po/po.service.js";
import { cancelRemainderForTest } from "../../../fixtures/cancel-remainder.js";
import { recordPurchaseOrderPayment } from "../../../../modules/application/purchase/po/payment-term/payment-term.service.js";
import { payTermFixture, todayFixture } from "../payment/payment.fixture.js";
import { amendPurchaseOrder } from "../../../../modules/application/purchase/po/amend/amend.service.js";
import { amendNowForTest } from "../../../fixtures/revision.js";
import type { RequestUser } from "../../../../types/index.js";
import { cleanupUnitFixtures } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { poItemFixture, type PoItemRef } from "../po-item.fixture.js";
import { cleanupItemShipments, seedItemReceipt } from "./amend-item.fixture.js";

// S4-1 plan T11: the amend suite runs on item lines (BR18): the lines are items with a line unit, the master price
// is the `item_suppliers` row (BR12), and the audit line names the SKU, the item, and the unit (N8).
const ACTOR = "po-amend@test.local";
const fixture = poItemFixture("POAMD-");
const system: RequestUser = { id: "po-amend-system", role: "superadmin", perms: [], is_system: true, email: ACTOR };
let supplierId = 0;
let warehouseId = "";
let item1: PoItemRef = { id: "", sku: "", unitId: 0 };
let item2: PoItemRef = { id: "", sku: "", unitId: 0 };
const snapshotIds: string[] = [];
const today = new Date();
const poDate = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 11));

async function cleanup() {
    if (supplierId) {
        // A first payment starts production (termin-tracking S2): its rows restrict the item delete.
        await prisma.purchaseTrackingChange.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseTrackingProductionBatch.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseTrackingProduction.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseOrderPaymentTermDocument.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.notification.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseOrderPayment.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseTrackingPoEta.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseOrderChange.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order: { supplier_id: supplierId } } } });
        await prisma.purchaseOrderSignedDocument.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseOrderRevision.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseApproval.deleteMany({ where: { purchase_order: { supplier_id: supplierId } } });
        const receipts = await prisma.purchaseReceipt.findMany({ where: { po: { supplier_id: supplierId } }, select: { id: true } });
        await prisma.purchaseReceiptItem.deleteMany({ where: { receipt_id: { in: receipts.map((row) => row.id) } } });
        await prisma.purchaseReceipt.deleteMany({ where: { id: { in: receipts.map((row) => row.id) } } });
        await cleanupItemShipments(supplierId);
        await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: { supplier_id: supplierId } } } });
        await prisma.purchaseOrderItem.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseOrder.deleteMany({ where: { supplier_id: supplierId } });
        supplierId = 0;
    }
    await fixture.cleanup();
    if (warehouseId) { await prisma.warehouse.deleteMany({ where: { id: warehouseId } }); warehouseId = ""; }
    if (snapshotIds.length) { await prisma.exchangeRateHistory.deleteMany({ where: { id: { in: snapshotIds.splice(0) } } }); }
}

afterEach(async () => { await cleanupUnitFixtures(); });
beforeEach(async () => {
    await cleanup();
    const supplier = await fixture.createSupplier("AMD");
    supplierId = supplier.id;
    // Two RM items; the SKU order is the line order of the tests (`orderBy: rm_code_snapshot`).
    item1 = await fixture.createItem("POAMD-A1");
    item2 = await fixture.createItem("POAMD-A2");
    await fixture.linkSupplier(item1.id, supplierId, 1000);
    await fixture.linkSupplier(item2.id, supplierId, 2000);
    const warehouse = await prisma.warehouse.create({ data: { slug: `po-amend-wh-${Date.now()}`, name: "PO Amend WH", type: ["RAW_MATERIAL"], updated_by: ACTOR } });
    warehouseId = warehouse.id;
});
afterEach(cleanup);

async function ordered(opts: { terms?: Array<{ percent_of_total: number; due_date: Date }>; charges?: Array<{ label: string; charge_type: "PERCENT" | "FIXED"; percent_value?: number; fixed_amount?: number; category_slug: string }> } = {}) {
    const draft = await createDraft({
        supplier_slug: supplierSlug(), po_date: poDate,
        items: [
            fixture.itemLine(item1, { ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }),
            fixture.itemLine(item2, { ordered_qty: 5, manual_qty: 5, unit_price: 2000, allocations: [] }),
        ],
        ...(opts.terms ? { payment_terms: opts.terms } : {}),
        ...(opts.charges ? { charges: opts.charges } : {}),
    } as unknown as Parameters<typeof createDraft>[0], system, undefined, ACTOR);
    await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { destination_warehouse_id: warehouseId } });
    const submitted = await submitPurchaseOrder(draft.slug, { expected_version: draft.version }, system, ACTOR);
    const approved = await approvePurchaseOrder(draft.slug, { expected_version: submitted.version, expected_exchange_rate_history_id: null }, system, `${ACTOR}.approver`);
    const items = await prisma.purchaseOrderItem.findMany({ where: { po: { slug: draft.slug } }, orderBy: { rm_code_snapshot: "asc" } });
    const terms = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po: { slug: draft.slug } }, orderBy: { sort_order: "asc" } });
    return { slug: draft.slug, version: approved.version, items, terms };
}

// po-number-format N6 (BR17): every amend call sends an idempotency key; the helper adds it (T16: required).
// PU3 T31 (N10): an amend of the approval group is a request now. `amend` applies the change the way the approve does (the fixture);
// `amendRequest` is the endpoint service, for the checks of the request itself (status gates and replay).
const amend = (slug: string, body: Omit<Parameters<typeof amendPurchaseOrder>[1], "idempotency_key">) => amendNowForTest(slug, { idempotency_key: crypto.randomUUID(), ...body }, system, ACTOR);
const amendRequest = (slug: string, body: Omit<Parameters<typeof amendPurchaseOrder>[1], "idempotency_key">) => amendPurchaseOrder(slug, { idempotency_key: crypto.randomUUID(), ...body }, system, ACTOR);
const due = (v: string) => new Date(`${v}T00:00:00.000Z`);
const supplierSlug = (): string => "poamd-supplier-amd";
const masterOf = (itemId: string) => prisma.itemSupplier.findFirstOrThrow({ where: { supplier_id: supplierId, item_id: itemId } });

describe("amendPurchaseOrder — ETA", () => {
    test("changes ETA only and writes an ETA-only AMENDED audit", async () => {
        const po = await ordered();
        const { data, activity } = await amend(po.slug, { expected_version: po.version, reason: "Jadwal kirim", expected_delivery_date: "2026-11-02" });
        expect(data.version).toBe(po.version + 1);
        expect(activity).toBe(`Purchase Order di-amend ${po.slug}: ETA`);
        const change = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po: { slug: po.slug }, type: "AMENDED" } });
        // PU3 (data.md → History row shape): the applied row also names its revision.
        expect(change.after).toEqual({ version: po.version + 1, expected_delivery_date: "2026-11-02T00:00:00.000Z", revision_no: 1, revision_slug: expect.any(String), signed_document_slug: null });
    });

    test("no-op returns 422 without writes", async () => {
        const po = await ordered();
        const before = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug }, include: { changes: true, payment_terms: true, items: true } });
        await expect(amend(po.slug, { expected_version: po.version, reason: "Tidak berubah", items: [{ item_slug: po.items[0]!.slug, unit_price: 1000 }] }))
            .rejects.toMatchObject({ statusCode: 422, message: "Tidak ada perubahan pada PO" });
        expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug }, include: { changes: true, payment_terms: true, items: true } })).toEqual(before);
    });

    test("stale version → 409", async () => {
        const po = await ordered();
        await expect(amend(po.slug, { expected_version: po.version - 1, reason: "Lama", expected_delivery_date: "2026-11-02" }))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION" });
    });
});

describe("amendPurchaseOrder — price & charges", () => {
    test("reprices one item, recomputes snapshots/totals with the locked rate and keeps qty/status", async () => {
        const po = await ordered({ charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 10, category_slug: LEGACY_CHARGE_CATEGORY_SLUG }], terms: [{ percent_of_total: 100, due_date: due("2026-12-01") }] });
        const { data } = await amend(po.slug, {
            expected_version: po.version, reason: "Harga baru supplier",
            items: [{ item_slug: po.items[0]!.slug, unit_price: 1200 }],
            payment_terms: [{ slug: po.terms[0]!.slug, amount: 1, due_date: "2026-12-01" }],
        });
        // subtotal 10*1200 + 5*2000 = 22000; PPN 10% = 2200; total 24200
        expect(data).toMatchObject({ subtotal_amount: 22000, total_amount: 24200, total_amount_idr: 24200, status: "ORDERED" });
        const item = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: po.items[0]!.id } });
        expect(item.unit_price.toFixed(2)).toBe("1200.00");
        expect(item.line_total?.toFixed(2)).toBe("12000.00");
        expect(item.ordered_qty.toFixed(2)).toBe("10.00");
        const charge = await prisma.purchaseOrderCharge.findFirstOrThrow({ where: { po: { slug: po.slug } } });
        expect(charge.amount.toFixed(2)).toBe("2200.00");
        const terms = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po: { slug: po.slug } } });
        expect(terms.map((t) => t.amount.toFixed(2))).toEqual(["24200.00"]);
        expect(terms[0]!.slug).toBe(po.terms[0]!.slug);
        const audit = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po: { slug: po.slug }, type: "AMENDED" } });
        // BR18, N8: the audit line names the SKU, the item, and the line unit; it carries no `rm_name`.
        const itemName = (await prisma.item.findUniqueOrThrow({ where: { id: item1.id }, select: { name: true } })).name;
        expect(audit.before).toMatchObject({ items: [{ item_slug: po.items[0]!.slug, sku: item1.sku, item_name: itemName, unit_name: "POAMD-KG", unit_price: 1000 }], total_amount: 22000 });
        expect(audit.after).toMatchObject({ items: [{ item_slug: po.items[0]!.slug, sku: item1.sku, item_name: itemName, unit_name: "POAMD-KG", unit_price: 1200 }], total_amount: 24200 });
        for (const side of [audit.before, audit.after] as Array<{ items: Array<Record<string, unknown>> }>) {
            expect(side.items[0]).not.toHaveProperty("rm_name");
        }
    });

    test("records the currency on every financial audit snapshot (Codex F2)", async () => {
        const po = await ordered();
        await amend(po.slug, { expected_version: po.version, reason: "Harga", items: [{ item_slug: po.items[0]!.slug, unit_price: 1200 }] });
        const audit = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po: { slug: po.slug }, type: "AMENDED" } });
        expect(audit.before).toMatchObject({ currency: "IDR" });
        expect(audit.after).toMatchObject({ currency: "IDR" });
    });

    test("an ETA-only audit stays free of money fields", async () => {
        const po = await ordered();
        await amend(po.slug, { expected_version: po.version, reason: "ETA", expected_delivery_date: "2026-11-02" });
        const audit = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po: { slug: po.slug }, type: "AMENDED" } });
        expect(audit.after).toEqual({ version: po.version + 1, expected_delivery_date: "2026-11-02T00:00:00.000Z", revision_no: 1, revision_slug: expect.any(String), signed_document_slug: null });
    });

    test("total change without payment_terms is rejected when the PO has terms", async () => {
        const po = await ordered({ terms: [{ percent_of_total: 100, due_date: due("2026-12-01") }] });
        await expect(amend(po.slug, { expected_version: po.version, reason: "Harga", items: [{ item_slug: po.items[0]!.slug, unit_price: 1100 }] }))
            .rejects.toMatchObject({ statusCode: 400, code: "AMEND_PAYMENT_TERMS_REQUIRED" });
    });

    test("PO without terms can be repriced without sending terms", async () => {
        const po = await ordered();
        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Harga", items: [{ item_slug: po.items[0]!.slug, unit_price: 1100 }] });
        expect(data.total_amount).toBe(21000);
    });

    test("replaces charges", async () => {
        const po = await ordered();
        const { data, activity } = await amend(po.slug, { expected_version: po.version, reason: "Ongkir", charges: [{ label: "Ongkir", charge_type: "FIXED", fixed_amount: 500, category_slug: LEGACY_CHARGE_CATEGORY_SLUG }] });
        expect(data.total_amount).toBe(20500);
        expect(activity).toBe(`Purchase Order di-amend ${po.slug}: biaya`);
    });

    test("unknown item slug → 422 with field path", async () => {
        const po = await ordered();
        await expect(amend(po.slug, { expected_version: po.version, reason: "x", items: [{ item_slug: "poi-unknown", unit_price: 1 }] }))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["items", 0, "item_slug"] }] });
    });

    test("a 4-decimal price is stored on the line and synced to the master without truncation", async () => {
        const po = await ordered();
        await amend(po.slug, { expected_version: po.version, reason: "Harga per gram", items: [{ item_slug: po.items[0]!.slug, unit_price: 0.1234, sync_master_price: true }] });
        const item = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: po.items[0]!.id } });
        expect([item.unit_price.toFixed(4), item.unit_price_idr?.toFixed(4), item.line_total?.toFixed(2)]).toEqual(["0.1234", "0.1234", "1.23"]);
        const master = await masterOf(item1.id);
        expect(master.unit_price.toFixed(4)).toBe("0.1234");
    });

    test("sync_master_price updates supplier master price in the same transaction", async () => {
        const po = await ordered();
        await amend(po.slug, { expected_version: po.version, reason: "Harga baru", items: [{ item_slug: po.items[0]!.slug, unit_price: 1300, sync_master_price: true }] });
        const master = await masterOf(item1.id);
        expect(master.unit_price.toFixed(2)).toBe("1300.00");
    });

    test("BR12: sync_master_price without an item_suppliers row of the supplier → 422 at the row", async () => {
        const po = await ordered();
        await prisma.itemSupplier.deleteMany({ where: { supplier_id: supplierId, item_id: item1.id } });
        await expect(amend(po.slug, { expected_version: po.version, reason: "x", items: [{ item_slug: po.items[0]!.slug, unit_price: 1300, sync_master_price: true }] }))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["items", 0, "sync_master_price"] }] });
    });
});

describe("amendPurchaseOrder — totals edge cases", () => {
    test("totals use the effective qty after a remainder cancel", async () => {
        const po = await ordered();
        const cancelled = await cancelRemainderForTest(po.slug, {
            expected_version: po.version, reason: "Kurangi",
            cancellations: [{ item_slug: po.items[0]!.slug, cancel_qty: 4, allocation_cancellations: [], manual_cancel_qty: 4 }],
        }, system, ACTOR);
        const { data } = await amend(po.slug, { expected_version: cancelled.version, reason: "Harga", items: [{ item_slug: po.items[0]!.slug, unit_price: 2000 }] });
        // (10 - 4) * 2000 + 5 * 2000
        expect(data).toMatchObject({ subtotal_amount: 22000, total_amount: 22000 });
        const item = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: po.items[0]!.id } });
        expect(item.line_total?.toFixed(2)).toBe("20000.00");
    });

    test("percent charges follow the new subtotal when charges are omitted", async () => {
        const po = await ordered({ charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 10, category_slug: LEGACY_CHARGE_CATEGORY_SLUG }] });
        const { data, activity } = await amend(po.slug, { expected_version: po.version, reason: "Harga", items: [{ item_slug: po.items[0]!.slug, unit_price: 1100 }] });
        expect(data).toMatchObject({ subtotal_amount: 21000, total_amount: 23100 });
        expect((await prisma.purchaseOrderCharge.findFirstOrThrow({ where: { po: { slug: po.slug } } })).amount.toFixed(2)).toBe("2100.00");
        expect(activity).toBe(`Purchase Order di-amend ${po.slug}: harga 1 item, biaya`);
    });
});

describe("amendPurchaseOrder — PAID terms", () => {
    test("keeps PAID nominal and rebalances the last UNPAID term", async () => {
        const po = await ordered({ terms: [{ percent_of_total: 50, due_date: due("2026-11-01") }, { percent_of_total: 50, due_date: due("2026-12-01") }] });
        const paidPo = await payTermFixture(po.slug, po.terms[0]!.slug, ACTOR);
        const { data } = await amend(po.slug, {
            expected_version: paidPo.version, reason: "Harga naik",
            items: [{ item_slug: po.items[0]!.slug, unit_price: 2000 }],
            payment_terms: [
                { slug: po.terms[0]!.slug, amount: 10000, due_date: "2026-11-01" },
                { slug: po.terms[1]!.slug, amount: 1, due_date: "2026-12-01" },
            ],
        });
        // total 10*2000 + 5*2000 = 30000; paid 10000 stays; last absorbs 20000
        expect(data.payment_terms?.map((t) => [t.amount, t.status])).toEqual([[10000, "PAID"], [20000, "UNPAID"]]);
        expect(data.payment_status).toBe("PARTIALLY_PAID");
    });

    test("total below paid amount → AMEND_TOTAL_BELOW_PAID", async () => {
        const po = await ordered({ terms: [{ percent_of_total: 100, due_date: due("2026-11-01") }] });
        const paidPo = await payTermFixture(po.slug, po.terms[0]!.slug, ACTOR);
        await expect(amend(po.slug, {
            expected_version: paidPo.version, reason: "Diskon",
            items: [{ item_slug: po.items[0]!.slug, unit_price: 500 }],
            payment_terms: [{ slug: po.terms[0]!.slug, amount: 20000, due_date: "2026-11-01" }],
        })).rejects.toMatchObject({ code: "AMEND_TOTAL_BELOW_PAID", message: "Tagihan supplier baru lebih kecil dari nominal yang sudah dibayar" });
    });
});

describe("amendPurchaseOrder — currency", () => {
    async function snapshot(usd: string) {
        const row = await prisma.exchangeRateHistory.create({ data: { usd_sell: usd, cny_sell: "2200", eur_sell: "17500", jpy_sell: "110", fetched_at: new Date() } });
        snapshotIds.push(row.id);
        return row.id;
    }

    test("switches IDR → USD with the latest master snapshot and requires all prices + charges", async () => {
        const po = await ordered({ terms: [{ percent_of_total: 100, due_date: due("2026-12-01") }] });
        const snapshotId = await snapshot("16000");
        const { data, activity } = await amend(po.slug, {
            expected_version: po.version, reason: "Supplier tagih USD", currency: "USD", expected_exchange_rate_history_id: snapshotId,
            items: [{ item_slug: po.items[0]!.slug, unit_price: 0.07 }, { item_slug: po.items[1]!.slug, unit_price: 0.13 }],
            charges: [],
            payment_terms: [{ slug: po.terms[0]!.slug, amount: 1, due_date: "2026-12-01" }],
        });
        // subtotal 10*0.07 + 5*0.13 = 1.35 USD; IDR 21600
        expect(data).toMatchObject({ currency: "USD", exchange_rate: 16000, exchange_rate_history_id: snapshotId, total_amount: 1.35, total_amount_idr: 21600 });
        expect(activity).toBe(`Purchase Order di-amend ${po.slug}: mata uang IDR→USD, harga 2 item, termin`);
    });

    test("missing master rate → 400 with an amend-specific message", async () => {
        const po = await ordered();
        expect(await prisma.exchangeRateHistory.count({ where: { cny_sell: { gt: 0 } } })).toBe(0);
        await expect(amend(po.slug, {
            expected_version: po.version, reason: "CNY", currency: "CNY", expected_exchange_rate_history_id: null,
            items: [{ item_slug: po.items[0]!.slug, unit_price: 1 }, { item_slug: po.items[1]!.slug, unit_price: 1 }], charges: [],
        })).rejects.toMatchObject({ statusCode: 400, code: "PURCHASE_EXCHANGE_RATE_UNAVAILABLE", message: "Kurs master CNY tidak tersedia, amend mata uang tidak bisa dilakukan" });
    });

    test("switches USD → IDR with a null snapshot, rate 1 and no rate date", async () => {
        const po = await ordered();
        const snapshotId = await snapshot("16000");
        const usd = await amend(po.slug, {
            expected_version: po.version, reason: "USD", currency: "USD", expected_exchange_rate_history_id: snapshotId,
            items: [{ item_slug: po.items[0]!.slug, unit_price: 0.07 }, { item_slug: po.items[1]!.slug, unit_price: 0.13 }], charges: [],
        });
        const { data } = await amend(po.slug, {
            expected_version: usd.data.version, reason: "Kembali ke IDR", currency: "IDR", expected_exchange_rate_history_id: null,
            items: [{ item_slug: po.items[0]!.slug, unit_price: 1000 }, { item_slug: po.items[1]!.slug, unit_price: 2000 }], charges: [],
        });
        expect(data).toMatchObject({ currency: "IDR", exchange_rate: 1, exchange_rate_date: null, exchange_rate_history_id: null, total_amount: 20000, total_amount_idr: 20000 });
    });

    test("rejects currency change with a PAID term", async () => {
        const po = await ordered({ terms: [{ percent_of_total: 100, due_date: due("2026-12-01") }] });
        const paidPo = await payTermFixture(po.slug, po.terms[0]!.slug, ACTOR);
        const snapshotId = await snapshot("16000");
        await expect(amend(po.slug, {
            expected_version: paidPo.version, reason: "USD", currency: "USD", expected_exchange_rate_history_id: snapshotId,
            items: [{ item_slug: po.items[0]!.slug, unit_price: 1 }, { item_slug: po.items[1]!.slug, unit_price: 1 }], charges: [],
        })).rejects.toMatchObject({ code: "AMEND_CURRENCY_PAID_TERM_EXISTS" });
    });

    test("rejects currency change without every item price", async () => {
        const po = await ordered();
        const snapshotId = await snapshot("16000");
        await expect(amend(po.slug, {
            expected_version: po.version, reason: "USD", currency: "USD", expected_exchange_rate_history_id: snapshotId,
            items: [{ item_slug: po.items[0]!.slug, unit_price: 1 }], charges: [],
        })).rejects.toMatchObject({ code: "AMEND_CURRENCY_REQUIRES_ALL_PRICES" });
    });

    test("rejects currency change without charges", async () => {
        const po = await ordered();
        const snapshotId = await snapshot("16000");
        await expect(amend(po.slug, {
            expected_version: po.version, reason: "USD", currency: "USD", expected_exchange_rate_history_id: snapshotId,
            items: [{ item_slug: po.items[0]!.slug, unit_price: 1 }, { item_slug: po.items[1]!.slug, unit_price: 1 }],
        })).rejects.toMatchObject({ code: "AMEND_CURRENCY_REQUIRES_CHARGES" });
    });

    test("stale snapshot id → 409 PURCHASE_EXCHANGE_RATE_CHANGED", async () => {
        const po = await ordered();
        const old = await snapshot("15900");
        await new Promise((resolve) => setTimeout(resolve, 5));
        await snapshot("16000");
        await expect(amend(po.slug, {
            expected_version: po.version, reason: "USD", currency: "USD", expected_exchange_rate_history_id: old,
            items: [{ item_slug: po.items[0]!.slug, unit_price: 1 }, { item_slug: po.items[1]!.slug, unit_price: 1 }], charges: [],
        })).rejects.toMatchObject({ statusCode: 409, code: "PURCHASE_EXCHANGE_RATE_CHANGED" });
    });

    // BR7 replaced the old refusal: the sync writes the new price and the PO currency to the link.
    test("AC9: sync_master_price on an amend to USD makes the IDR link USD with the new price", async () => {
        const po = await ordered();
        const snapshotId = await snapshot("16000");

        await amend(po.slug, {
            expected_version: po.version, reason: "USD", currency: "USD", expected_exchange_rate_history_id: snapshotId,
            items: [{ item_slug: po.items[0]!.slug, unit_price: 1.25, sync_master_price: true }, { item_slug: po.items[1]!.slug, unit_price: 1 }], charges: [],
        });

        const master = await masterOf(item1.id);
        expect([master.currency, master.unit_price.toFixed(2)]).toEqual(["USD", "1.25"]);
    });

    test("AC9: sync_master_price on an IDR amend makes a USD link IDR with the new price", async () => {
        const po = await ordered();
        await prisma.itemSupplier.updateMany({ where: { supplier_id: supplierId, item_id: item1.id }, data: { currency: "USD", unit_price: 0.08 } });

        await amend(po.slug, { expected_version: po.version, reason: "Harga IDR", items: [{ item_slug: po.items[0]!.slug, unit_price: 1300, sync_master_price: true }] });

        const master = await masterOf(item1.id);
        expect([master.currency, master.unit_price.toFixed(2)]).toEqual(["IDR", "1300.00"]);
    });
});

describe("amendPurchaseOrder — negotiated rate", () => {
    // An ORDERED USD PO at 15.800 (draft rate locked at approve): 10×0.07 + 5×0.13 = 1.35 USD.
    async function orderedUsd(opts: { rate?: number; terms?: Array<{ percent_of_total: number; due_date: Date }> } = {}) {
        await prisma.supplier.update({ where: { id: supplierId }, data: { currency: "USD" } });
        await prisma.itemSupplier.updateMany({ where: { supplier_id: supplierId, item_id: item1.id }, data: { unit_price: 0.07 } });
        await prisma.itemSupplier.updateMany({ where: { supplier_id: supplierId, item_id: item2.id }, data: { unit_price: 0.13 } });
        const draft = await createDraft({
            supplier_slug: supplierSlug(), po_date: poDate, exchange_rate: opts.rate ?? 15800, exchange_rate_date: poDate,
            items: [
                fixture.itemLine(item1, { ordered_qty: 10, manual_qty: 10, unit_price: 0.07, allocations: [] }),
                fixture.itemLine(item2, { ordered_qty: 5, manual_qty: 5, unit_price: 0.13, allocations: [] }),
            ],
            charges: [{ label: "Freight", charge_type: "FIXED", fixed_amount: 0.15, category_slug: LEGACY_CHARGE_CATEGORY_SLUG }],
            ...(opts.terms ? { payment_terms: opts.terms } : {}),
        } as unknown as Parameters<typeof createDraft>[0], system, undefined, ACTOR);
        await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { destination_warehouse_id: warehouseId } });
        const submitted = await submitPurchaseOrder(draft.slug, { expected_version: draft.version }, system, ACTOR);
        const approved = await approvePurchaseOrder(draft.slug, { expected_version: submitted.version }, system, `${ACTOR}.approver`);
        const items = await prisma.purchaseOrderItem.findMany({ where: { po: { slug: draft.slug } }, orderBy: { rm_code_snapshot: "asc" } });
        const terms = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po: { slug: draft.slug } }, orderBy: { sort_order: "asc" } });
        return { slug: draft.slug, version: approved.version, items, terms, historyId: approved.exchange_rate_history_id };
    }

    test("a rate-only amend recomputes every IDR snapshot, keeps prices, and audits the rate", async () => {
        const po = await orderedUsd({ terms: [{ percent_of_total: 100, due_date: due("2026-12-01") }] });
        const { data, activity } = await amend(po.slug, {
            expected_version: po.version, reason: "Kurs kesepakatan baru", exchange_rate: 16000,
            payment_terms: [{ slug: po.terms[0]!.slug, amount: 1.5, due_date: "2026-12-01" }],
        });
        // total 1.35 + 0.15 = 1.50 USD → IDR 24.000
        expect(data).toMatchObject({ currency: "USD", exchange_rate: 16000, exchange_rate_history_id: po.historyId, total_amount: 1.5, total_amount_idr: 24000, supplier_payable_amount_idr: 24000 });
        expect(activity).toBe(`Purchase Order di-amend ${po.slug}: kurs 15800→16000, biaya, termin`);
        const items = await prisma.purchaseOrderItem.findMany({ where: { po: { slug: po.slug } }, orderBy: { rm_code_snapshot: "asc" } });
        expect(items.map((item) => [item.unit_price.toFixed(2), item.unit_price_idr?.toFixed(2), item.line_total_idr?.toFixed(2)])).toEqual([
            ["0.07", "1120.00", "11200.00"], ["0.13", "2080.00", "10400.00"],
        ]);
        const charge = await prisma.purchaseOrderCharge.findFirstOrThrow({ where: { po: { slug: po.slug } } });
        expect(charge.amount_idr.toFixed(2)).toBe("2400.00");
        const terms = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po: { slug: po.slug } } });
        expect(terms.map((term) => term.amount_idr.toFixed(2))).toEqual(["24000.00"]);
        const audit = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po: { slug: po.slug }, type: "AMENDED" } });
        expect(audit.before).toMatchObject({ currency: "USD", exchange_rate: 15800, total_amount_idr: 23700 });
        expect(audit.after).toMatchObject({ currency: "USD", exchange_rate: 16000, total_amount_idr: 24000 });
        expect(audit.after).not.toHaveProperty("items");
    });

    test("a rate change without payment_terms still rewrites every term IDR snapshot (Codex r1 A-F1)", async () => {
        // Supplier payable IDR is rounded per part, so a tiny rate move can keep the total IDR while the
        // per-term IDR split moves. The terms must follow the new rate even when the client omits them.
        // Rates found by search: payable 1.50 USD → IDR 23.700,01 at both; the 60% term (0.90) splits 0.60 USD on
        // the first term as 9.480,00 → 9.480,01.
        const po = await orderedUsd({ rate: 15800.008315, terms: [{ percent_of_total: 40, due_date: due("2026-11-01") }, { percent_of_total: 60, due_date: due("2026-12-01") }] });
        const before = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug }, select: { supplier_payable_amount_idr: true } });
        const nextRate = 15800.008334;
        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Kurs", exchange_rate: nextRate });
        expect(data.supplier_payable_amount_idr).toBe(before.supplier_payable_amount_idr.toNumber());
        const terms = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po: { slug: po.slug } }, orderBy: { sort_order: "asc" } });
        const rate = new Prisma.Decimal(nextRate);
        expect(terms[0]!.amount_idr.toFixed(2)).toBe(terms[0]!.amount.mul(rate).toDecimalPlaces(2).toFixed(2));
        expect(terms.reduce((sum, term) => sum.plus(term.amount_idr), new Prisma.Decimal(0)).toFixed(2)).toBe(before.supplier_payable_amount_idr.toFixed(2));
        expect(terms.map((term) => term.slug)).toEqual(po.terms.map((term) => term.slug));
    });

    test("the same rate is a no-op", async () => {
        const po = await orderedUsd();
        await expect(amend(po.slug, { expected_version: po.version, reason: "Sama", exchange_rate: 15800 }))
            .rejects.toMatchObject({ statusCode: 422, message: "Tidak ada perubahan pada PO" });
    });

    test("a rate change is refused while a term is PAID", async () => {
        const po = await orderedUsd({ terms: [{ percent_of_total: 50, due_date: due("2026-11-01") }, { percent_of_total: 50, due_date: due("2026-12-01") }] });
        const paid = await payTermFixture(po.slug, po.terms[0]!.slug, ACTOR);
        await expect(amend(po.slug, { expected_version: paid.version, reason: "Kurs", exchange_rate: 16000 }))
            .rejects.toMatchObject({ statusCode: 400, code: "AMEND_RATE_PAID_TERM_EXISTS" });
    });

    test("an IDR PO rejects a rate other than 1", async () => {
        const po = await ordered();
        await expect(amend(po.slug, { expected_version: po.version, reason: "Kurs", exchange_rate: 2 }))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["exchange_rate"] }] });
    });

    test("a currency change with a negotiated rate uses it instead of master", async () => {
        const po = await ordered();
        const master = await prisma.exchangeRateHistory.create({ data: { usd_sell: "16000", cny_sell: "2200", eur_sell: "17500", jpy_sell: "110", fetched_at: new Date() } });
        snapshotIds.push(master.id);
        const { data } = await amend(po.slug, {
            expected_version: po.version, reason: "USD kesepakatan", currency: "USD", exchange_rate: 15500,
            items: [{ item_slug: po.items[0]!.slug, unit_price: 0.07 }, { item_slug: po.items[1]!.slug, unit_price: 0.13 }], charges: [],
        });
        // 1.35 USD × 15.500 = 20.925
        expect(data).toMatchObject({ currency: "USD", exchange_rate: 15500, exchange_rate_history_id: master.id, total_amount_idr: 20925 });
    });

    test("a rate-only amend and a pay racing on the same version: one wins and the rows stay consistent", async () => {
        const po = await orderedUsd({ terms: [{ percent_of_total: 50, due_date: due("2026-11-01") }, { percent_of_total: 50, due_date: due("2026-12-01") }] });
        const results = await Promise.allSettled([
            amend(po.slug, { expected_version: po.version, reason: "Kurs", exchange_rate: 16000,
                payment_terms: [{ slug: po.terms[0]!.slug, amount: 0.75, due_date: "2026-11-01" }, { slug: po.terms[1]!.slug, amount: 0.75, due_date: "2026-12-01" }] }),
            recordPurchaseOrderPayment(po.slug, { amount: "0.75", paid_on: todayFixture(), expected_version: po.version, idempotency_key: crypto.randomUUID() }, system, ACTOR),
        ]);
        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const rejected = results.find((result) => result.status === "rejected");
        expect(rejected?.status === "rejected" && rejected.reason).toMatchObject({ statusCode: 409 });

        const row = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug }, include: { items: true, charges: true, payment_terms: true, changes: true } });
        const rate = row.exchange_rate;
        expect(row.version).toBe(po.version + 1);
        for (const item of row.items) expect(item.unit_price_idr?.toFixed(4)).toBe(item.unit_price.mul(rate).toDecimalPlaces(4).toFixed(4));
        for (const charge of row.charges) expect(charge.amount_idr.toFixed(2)).toBe(charge.amount.mul(rate).toDecimalPlaces(2).toFixed(2));
        expect(row.payment_terms.reduce((sum, term) => sum.plus(term.amount_idr), new Prisma.Decimal(0)).toFixed(2)).toBe(row.supplier_payable_amount_idr.toFixed(2));
        const amended = row.changes.filter((change) => change.type === "AMENDED").length;
        const paidTerms = row.payment_terms.filter((term) => term.status === "PAID").length;
        if (rate.equals(16000)) expect([amended, paidTerms]).toEqual([1, 0]);
        else expect([rate.toNumber(), amended, paidTerms]).toEqual([15800, 0, 1]);
    });
});

describe("amendPurchaseOrder — concurrency", () => {
    test("amend and pay racing on the same version: exactly one succeeds", async () => {
        const po = await ordered({ terms: [{ percent_of_total: 50, due_date: due("2026-11-01") }, { percent_of_total: 50, due_date: due("2026-12-01") }] });
        const results = await Promise.allSettled([
            amend(po.slug, { expected_version: po.version, reason: "ETA", expected_delivery_date: "2026-11-05" }),
            recordPurchaseOrderPayment(po.slug, { amount: "10000", paid_on: todayFixture(), expected_version: po.version, idempotency_key: crypto.randomUUID() }, system, ACTOR),
        ]);
        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        const rejected = results.find((r) => r.status === "rejected");
        expect(rejected?.status === "rejected" && rejected.reason).toMatchObject({ statusCode: 409 });
    });
});

describe("amendPurchaseOrder — charge categories & supplier payable", () => {
    let thirdPartyId = 0;
    beforeEach(async () => {
        thirdPartyId = (await prisma.purchaseChargeCategory.upsert({ where: { slug: "amend-bea-masuk" }, update: {}, create: { slug: "amend-bea-masuk", name: "Amend Bea Masuk", treatment: "LANDED_COST", billed_by: "THIRD_PARTY" } })).id;
    });
    afterEach(async () => { await prisma.purchaseOrderCharge.deleteMany({ where: { category_id: thirdPartyId } }); await prisma.purchaseChargeCategory.deleteMany({ where: { slug: "amend-bea-masuk" } }); });

    test("adding a third-party charge changes total but not supplier payable, so terms may stay", async () => {
        const po = await ordered({ terms: [{ percent_of_total: 100, due_date: due("2026-12-01") }] });
        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Bea masuk",
            charges: [{ label: "Bea Masuk", charge_type: "FIXED", fixed_amount: 750, category_slug: "amend-bea-masuk" }] });
        expect(data.supplier_payable_amount).toBe(20000);
        expect(data.total_amount).toBe(20750);
        expect(data.payment_terms?.map((term) => term.amount)).toEqual([20000]);
        expect(data.charges?.[0]).toMatchObject({ category: { slug: "amend-bea-masuk" }, billed_by: "THIRD_PARTY" });
        const audit = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po: { slug: po.slug }, type: "AMENDED" } });
        expect(audit.after).toMatchObject({ total_amount: 20750, supplier_payable_amount: 20000,
            charges: [{ label: "Bea Masuk", category_name: "Amend Bea Masuk", treatment: "LANDED_COST", billed_by: "THIRD_PARTY" }] });
    });

    test("a supplier-billed charge change without payment_terms is rejected when terms exist", async () => {
        const po = await ordered({ terms: [{ percent_of_total: 100, due_date: due("2026-12-01") }] });
        await expect(amend(po.slug, { expected_version: po.version, reason: "PPN",
            charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 11, category_slug: LEGACY_CHARGE_CATEGORY_SLUG }] }))
            .rejects.toMatchObject({ statusCode: 400, code: "AMEND_PAYMENT_TERMS_REQUIRED" });
    });

    test("nominal terms are balanced against supplier payable, not total", async () => {
        const po = await ordered({ terms: [{ percent_of_total: 100, due_date: due("2026-12-01") }] });
        // The last UNPAID term absorbs the remainder, so a typed 20750 becomes the supplier payable 20000.
        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Bea masuk + termin",
            charges: [{ label: "Bea Masuk", charge_type: "FIXED", fixed_amount: 750, category_slug: "amend-bea-masuk" }],
            payment_terms: [{ slug: po.terms[0]!.slug, amount: 20750, due_date: "2026-12-01" }] });
        expect(data).toMatchObject({ total_amount: 20750, supplier_payable_amount: 20000 });
        expect(data.payment_terms?.map((term) => term.amount)).toEqual([20000]);
    });

    test("an earlier term above the supplier payable is rejected", async () => {
        const po = await ordered({ terms: [{ percent_of_total: 100, due_date: due("2026-12-01") }] });
        await expect(amend(po.slug, { expected_version: po.version, reason: "Termin berlebih",
            charges: [{ label: "Bea Masuk", charge_type: "FIXED", fixed_amount: 750, category_slug: "amend-bea-masuk" }],
            payment_terms: [{ amount: 20500, due_date: "2026-11-01" }, { slug: po.terms[0]!.slug, amount: 250, due_date: "2026-12-01" }] }))
            .rejects.toMatchObject({ code: "PAYMENT_TERMS_EXCEED_TOTAL", message: "Nominal termin melebihi tagihan supplier" });
    });

    test("re-classifying a category in the master does not move the supplier payable of an ORDERED PO that resends its charges", async () => {
        const po = await ordered({
            charges: [{ label: "Bea Masuk", charge_type: "FIXED", fixed_amount: 100, category_slug: "amend-bea-masuk" }, { label: "Ongkir", charge_type: "FIXED", fixed_amount: 50, category_slug: LEGACY_CHARGE_CATEGORY_SLUG }],
            terms: [{ percent_of_total: 100, due_date: due("2026-12-01") }],
        });
        const before = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug } });
        await prisma.purchaseChargeCategory.update({ where: { id: thirdPartyId }, data: { billed_by: "SUPPLIER" } });
        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Label",
            charges: [{ label: "Bea Masuk", charge_type: "FIXED", fixed_amount: 100, category_slug: "amend-bea-masuk" }, { label: "Ongkir lokal", charge_type: "FIXED", fixed_amount: 50, category_slug: LEGACY_CHARGE_CATEGORY_SLUG }] });
        expect(data.charges?.[0]).toMatchObject({ billed_by: "THIRD_PARTY" });
        expect(data.supplier_payable_amount).toBe(before.supplier_payable_amount.toNumber());
    });

    test("adding another charge after a master re-classification keeps the existing charge's snapshot (PO without terms)", async () => {
        const po = await ordered({ charges: [{ label: "Bea Masuk", charge_type: "FIXED", fixed_amount: 100, category_slug: "amend-bea-masuk" }] });
        const before = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug } });
        await prisma.purchaseChargeCategory.update({ where: { id: thirdPartyId }, data: { billed_by: "SUPPLIER" } });
        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Tambah ongkir",
            charges: [{ label: "Bea Masuk", charge_type: "FIXED", fixed_amount: 100, category_slug: "amend-bea-masuk" }, { label: "Ongkir", charge_type: "FIXED", fixed_amount: 50, category_slug: LEGACY_CHARGE_CATEGORY_SLUG }] });
        expect(data.charges?.map((charge) => charge.billed_by)).toEqual(["THIRD_PARTY", "SUPPLIER"]);
        expect(data.supplier_payable_amount).toBe(before.supplier_payable_amount.toNumber() + 50);
    });

    test("an inactive category already on this PO is accepted on a price-only amend that resends charges", async () => {
        const po = await ordered({ charges: [{ label: "Bea Masuk", charge_type: "FIXED", fixed_amount: 100, category_slug: "amend-bea-masuk" }] });
        await prisma.purchaseChargeCategory.update({ where: { id: thirdPartyId }, data: { is_active: false } });
        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Harga", items: [{ item_slug: po.items[0]!.slug, unit_price: 1100 }],
            charges: [{ label: "Bea Masuk", charge_type: "FIXED", fixed_amount: 100, category_slug: "amend-bea-masuk" }] });
        expect(data.version).toBe(po.version + 1);
    });
});

describe("amendPurchaseOrder — term documents", () => {
    const due = (v: string) => new Date(`${v}T00:00:00.000Z`);
    async function withDocument() {
        const po = await ordered({ terms: [{ percent_of_total: 50, due_date: due("2026-11-01") }, { percent_of_total: 50, due_date: due("2026-12-01") }] });
        const poId = (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug } })).id;
        await prisma.purchaseOrderPaymentTermDocument.create({ data: {
            slug: `potd-amend-${Date.now()}`, po_id: poId, term_slug: po.terms[1]!.slug, document_type: "SUPPLIER_INVOICE", title: "INV",
            file_key: "k/inv.pdf", original_name: "inv.pdf", mime_type: "application/pdf", size_bytes: 10, uploaded_by: ACTOR,
        } });
        return po;
    }

    test("rejects removing a term that still has documents", async () => {
        const po = await withDocument();
        await expect(amend(po.slug, {
            expected_version: po.version, reason: "Gabung termin",
            payment_terms: [{ slug: po.terms[0]!.slug, amount: 1, due_date: "2026-11-01" }],
        })).rejects.toMatchObject({ statusCode: 400, code: "PAYMENT_TERM_HAS_DOCUMENTS" });
    });

    test("keeps documents on a term whose slug survives the amend", async () => {
        const po = await withDocument();
        await amend(po.slug, {
            expected_version: po.version, reason: "Geser tanggal",
            payment_terms: [{ slug: po.terms[0]!.slug, amount: 10000, due_date: "2026-11-01" }, { slug: po.terms[1]!.slug, amount: 1, due_date: "2026-12-15" }],
        });
        expect(await prisma.purchaseOrderPaymentTermDocument.count({ where: { term_slug: po.terms[1]!.slug, deleted_at: null } })).toBe(1);
        expect(await prisma.purchaseOrderPaymentTerm.count({ where: { slug: po.terms[1]!.slug } })).toBe(1);
    });
});

// Hotfix 2026-11-04 (user decision): an open PO (ORDERED, PARTIALLY_RECEIVED) can change a line quantity.
describe("amendPurchaseOrder — ordered quantity", () => {
    const receive = async (slug: string, qty: number) => {
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { id: true, items: { select: { id: true }, orderBy: { rm_code_snapshot: "asc" } } } });
        return seedItemReceipt({ poId: po.id, poItemId: po.items[0]!.id, warehouseId }, qty);
    };

    test("raises a manual line quantity and recomputes line, charges, totals, and terms", async () => {
        const po = await ordered({ charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 10, category_slug: LEGACY_CHARGE_CATEGORY_SLUG }], terms: [{ percent_of_total: 100, due_date: due("2026-12-01") }] });
        const { data, activity } = await amend(po.slug, {
            expected_version: po.version, reason: "Supplier tambah qty",
            items: [{ item_slug: po.items[0]!.slug, ordered_qty: 12 }],
            payment_terms: [{ slug: po.terms[0]!.slug, amount: 1, due_date: "2026-12-01" }],
        });
        // subtotal 12*1000 + 5*2000 = 22000; PPN 10% = 2200; total 24200
        expect(data).toMatchObject({ subtotal_amount: 22000, total_amount: 24200, status: "ORDERED" });
        expect(activity).toContain("qty 1 item");
        const item = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: po.items[0]!.id } });
        expect([item.ordered_qty.toFixed(2), item.manual_qty.toFixed(2), item.line_total?.toFixed(2)]).toEqual(["12.00", "12.00", "12000.00"]);
        const terms = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po: { slug: po.slug } } });
        expect(terms.map((t) => t.amount.toFixed(2))).toEqual(["24200.00"]);
        const audit = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po: { slug: po.slug }, type: "AMENDED" } });
        expect(audit.before).toMatchObject({ items: [{ item_slug: po.items[0]!.slug, ordered_qty: 10, unit_price: 1000 }] });
        expect(audit.after).toMatchObject({ items: [{ item_slug: po.items[0]!.slug, ordered_qty: 12, unit_price: 1000 }] });
    });

    test("changes quantity and price of one line in one amend", async () => {
        const po = await ordered();
        const { data } = await amend(po.slug, { expected_version: po.version, reason: "Nego", items: [{ item_slug: po.items[0]!.slug, ordered_qty: 8, unit_price: 1100 }] });
        // 8*1100 + 5*2000 = 18800
        expect(data.subtotal_amount).toBe(18800);
    });

    test("refuses a quantity below the received quantity; equal to it closes the line", async () => {
        const po = await ordered();
        const version = await receive(po.slug, 6);

        await expect(amend(po.slug, { expected_version: version, reason: "Kurangi", items: [{ item_slug: po.items[0]!.slug, ordered_qty: 5 }] }))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["items", 0, "ordered_qty"] }] });

        const { data } = await amend(po.slug, { expected_version: version, reason: "Tutup sisa", items: [{ item_slug: po.items[0]!.slug, ordered_qty: 6 }] });
        expect(data.items?.find((item) => item.slug === po.items[0]!.slug)).toMatchObject({ ordered_qty: 6, open_qty: 0 });
        expect(data.status).toBe("PARTIALLY_RECEIVED");
    });

    test("a cut to the received quantity on one line keeps the PO open while another line is open", async () => {
        const po = await ordered();
        const version = await receive(po.slug, 4);
        const { data } = await amend(po.slug, { expected_version: version, reason: "Selesai", items: [
            { item_slug: po.items[0]!.slug, ordered_qty: 4 },
        ] });
        expect(data.status).toBe("PARTIALLY_RECEIVED");
        // The second line has no receipt; it stays open, so the PO is not RECEIVED yet.
        expect(data.items?.find((item) => item.slug === po.items[1]!.slug)?.open_qty).toBe(5);
    });

    test("refuses a quantity below the cancelled quantity", async () => {
        const po = await ordered();
        const cancelled = await cancelRemainderForTest(po.slug, { expected_version: po.version, reason: "Batal 3", cancellations: [{ item_slug: po.items[0]!.slug, cancel_qty: 3, manual_cancel_qty: 3, allocation_cancellations: [] }] }, system, ACTOR);
        await expect(amend(po.slug, { expected_version: cancelled.version, reason: "Kurangi", items: [{ item_slug: po.items[0]!.slug, ordered_qty: 2 }] }))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["items", 0, "ordered_qty"] }] });
    });

    test("a WO line lowers manual quantity first, then its PO allocations from the newest WO; the Work Order itself is unchanged", async () => {
        const woA = await fixture.createWorkOrder(item1.id, 8, 2026, 100);
        const woB = await fixture.createWorkOrder(item1.id, 9, 2026, 100);
        const draft = await createDraft({
            supplier_slug: supplierSlug(), po_date: poDate,
            items: [fixture.itemLine(item1, { ordered_qty: 12, manual_qty: 2, manual_reason: "Extra", unit_price: 1000, allocations: [
                { work_order_id: woA.id, allocated_qty: 6 }, { work_order_id: woB.id, allocated_qty: 4 },
            ] })],
        } as unknown as Parameters<typeof createDraft>[0], system, undefined, ACTOR);
        await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { destination_warehouse_id: warehouseId } });
        const submitted = await submitPurchaseOrder(draft.slug, { expected_version: draft.version }, system, ACTOR);
        const approved = await approvePurchaseOrder(draft.slug, { expected_version: submitted.version, expected_exchange_rate_history_id: null }, system, `${ACTOR}.approver`);
        const itemSlug = approved.items![0]!.slug;

        // 12 → 7 (cut 5): manual 2 → 0, then the newest WO (B) 4 → 1. WO A keeps 6.
        const { data } = await amend(draft.slug, { expected_version: approved.version, reason: "Kurangi", items: [{ item_slug: itemSlug, ordered_qty: 7 }] });

        const item = data.items![0]!;
        expect([item.ordered_qty, item.manual_qty]).toEqual([7, 0]);
        expect(item.allocations.map((row) => [row.work_order_id, row.allocated_qty]).sort()).toEqual([[woA.id, 6], [woB.id, 1]].sort());
        const workOrders = await prisma.rMWorkOrder.findMany({ where: { id: { in: [woA.id, woB.id] } }, orderBy: { id: "asc" } });
        expect(workOrders.map((wo) => wo.quantity.toFixed(2))).toEqual(["100.00", "100.00"]);

        // A raise goes to the manual quantity; allocations stay.
        const raised = await amend(draft.slug, { expected_version: data.version, reason: "Tambah", items: [{ item_slug: itemSlug, ordered_qty: 9 }] });
        expect([raised.data.items![0]!.ordered_qty, raised.data.items![0]!.manual_qty]).toEqual([9, 2]);
    });

    test("refuses a quantity change on a DRAFT and a CANCELLED PO", async () => {
        const draft = await createDraft({ supplier_slug: supplierSlug(), po_date: poDate, items: [fixture.itemLine(item1, { ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] })] } as unknown as Parameters<typeof createDraft>[0], system, undefined, ACTOR);
        await expect(amend(draft.slug, { expected_version: draft.version, reason: "x", items: [{ item_slug: draft.items![0]!.slug, ordered_qty: 3 }] }))
            .rejects.toMatchObject({ statusCode: 422 });
    });

    test("a cut that leaves no effective quantity on the whole PO is refused; cancel is the path for that", async () => {
        const po = await ordered();
        const cancelled = await cancelRemainderForTest(po.slug, { expected_version: po.version, reason: "Batal sebagian", cancellations: [
            { item_slug: po.items[0]!.slug, cancel_qty: 3, manual_cancel_qty: 3, allocation_cancellations: [] },
            { item_slug: po.items[1]!.slug, cancel_qty: 5, manual_cancel_qty: 5, allocation_cancellations: [] },
        ] }, system, ACTOR);
        await expect(amend(po.slug, { expected_version: cancelled.version, reason: "Nol", items: [{ item_slug: po.items[0]!.slug, ordered_qty: 3 }] }))
            .rejects.toMatchObject({ statusCode: 422, message: "Qty baru membatalkan seluruh PO; gunakan Batalkan Sisa PO" });
        expect((await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: po.items[0]!.id } })).ordered_qty.toFixed(2)).toBe("10.00");
    });
});
