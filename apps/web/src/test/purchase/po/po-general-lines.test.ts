import { describe, expect, test } from "vitest";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import {
    canReceiveGeneral,
    canReverseGeneralReceipt,
    isGeneralLine,
    isGeneralReceipt,
    openGeneralLines,
    roleLines,
} from "@/features/purchase/po/po-general-lines";

type Item = NonNullable<ResponsePurchaseOrderDTO["items"]>[number];
type Receipt = NonNullable<ResponsePurchaseOrderDTO["receipts"]>[number];

const line = (slug: string, kind: "ROLE" | "GENERAL", open: number): Item => ({
    slug,
    rm: { slug: `item-${slug}`, code: slug.toUpperCase(), name: `Item ${slug}`, uom: "pcs", item_kind: kind, fg_role: false },
    ordered_qty: 10, net_received_qty: 10 - open, missing_qty: 0, cancelled_qty: 0, open_qty: open, manual_qty: 0, manual_reason: null,
    unit_price: 1, unit_price_idr: 1, line_total: 10, line_total_idr: 10,
    expected_delivery_date: null, estimated_arrival_date: null, notes: null, override_reason: null, allocations: [],
} as unknown as Item); // reason: fixture keeps only the fields the helpers read

const receipt = (type: "RECEIPT" | "REVERSAL", poItemSlugs: string[], reversible = true): Receipt => ({
    slug: "rcv-1", receipt_number: "RCV-1", type, warehouse: null,
    receipt_date: new Date("2026-11-16"), original_receipt_slug: null, created_by: "a@test.local", created_at: new Date("2026-11-16"),
    items: poItemSlugs.map((poItemSlug, index) => ({
        slug: `rcv-item-${index}`, po_item_slug: poItemSlug,
        rm: { slug: "x", code: null, name: "X", uom: null }, type, qty: 1, missing_qty: 0, over_receipt_reason: null,
        reversal_reason: null, reversal_of_item_slug: null, reversed_by_item_slug: null, is_reversible: reversible,
        created_by: "a@test.local", created_at: new Date("2026-11-16"),
    })),
});

const items = [line("g1", "GENERAL", 4), line("g2", "GENERAL", 0), line("r1", "ROLE", 5)];

describe("PO general line helpers (IM25)", () => {
    test("isGeneralLine reads the item kind of the line", () => {
        expect(items.map(isGeneralLine)).toEqual([true, true, false]);
    });

    test("openGeneralLines keeps general lines with open quantity", () => {
        expect(openGeneralLines(items).map((item) => item.slug)).toEqual(["g1"]);
    });

    test("roleLines drops general lines", () => {
        expect(roleLines(items).map((item) => item.slug)).toEqual(["r1"]);
    });

    test("canReceiveGeneral needs an ORDERED or PARTIALLY_RECEIVED PO with an open general line", () => {
        expect(canReceiveGeneral("ORDERED", items)).toBe(true);
        expect(canReceiveGeneral("PARTIALLY_RECEIVED", items)).toBe(true);
        expect(canReceiveGeneral("RECEIVED", items)).toBe(false);
        expect(canReceiveGeneral("DRAFT", items)).toBe(false);
        expect(canReceiveGeneral("ORDERED", [line("g2", "GENERAL", 0), line("r1", "ROLE", 5)])).toBe(false);
    });

    test("isGeneralReceipt is true only when every receipt item belongs to a general line", () => {
        expect(isGeneralReceipt(receipt("RECEIPT", ["g1", "g2"]), items)).toBe(true);
        expect(isGeneralReceipt(receipt("RECEIPT", ["g1", "r1"]), items)).toBe(false);
        expect(isGeneralReceipt(receipt("RECEIPT", ["unknown"]), items)).toBe(false);
        expect(isGeneralReceipt(receipt("RECEIPT", []), items)).toBe(false);
    });

    test("canReverseGeneralReceipt needs an unreversed general RECEIPT", () => {
        expect(canReverseGeneralReceipt(receipt("RECEIPT", ["g1"]), items)).toBe(true);
        expect(canReverseGeneralReceipt(receipt("RECEIPT", ["g1"], false), items)).toBe(false);
        expect(canReverseGeneralReceipt(receipt("REVERSAL", ["g1"]), items)).toBe(false);
        expect(canReverseGeneralReceipt(receipt("RECEIPT", ["r1"]), items)).toBe(false);
    });
});
