// @vitest-environment jsdom
import { expectField, openActivity } from "./po-history-assertions";
import { describe, expect, test } from "vitest";
import { screen, render, fireEvent, within } from "@testing-library/react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PO_HISTORY_TYPE_LABELS, PurchaseOrderTimeline } from "@/features/purchase/po/components/po-timeline";

describe("PurchaseOrderTimeline", () => {
    test("an issued order shows three recent activities before opening its local history", async () => {
        const timeline: ResponsePurchaseOrderDTO["timeline"] = [1, 2, 3, 4].map((day) => ({
            type: "APPROVED", reason: null, actor: "Buyer " + day, created_at: new Date(2026, 8, day),
            before: { status: "PENDING_APPROVAL", version: 2 }, after: { status: "ORDERED", version: 3, po_number: "PO-1" },
        }));
        render(<PurchaseOrderTimeline timeline={timeline} legacySkipped />);
        expect(screen.getAllByRole("listitem")).toHaveLength(3);
        expect(screen.getAllByRole("listitem")[0]!.textContent).toContain("Buyer 4");
        expect(screen.queryByText("Buyer 1")).toBeNull();
        expect(screen.getByText("Sebagian riwayat lama tidak ditampilkan.")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Lihat semua riwayat" }));
        expect(within(await screen.findByRole("dialog")).getByText("Buyer 1")).toBeDefined();
    });

    test("renders ETA before and after for an amend event", () => {
        const timeline: ResponsePurchaseOrderDTO["timeline"] = [{
            type: "AMENDED",
            reason: "Perubahan jadwal",
            actor: "buyer@test.local",
            created_at: new Date("2026-09-28T00:00:00.000Z"),
            before: { version: 3, expected_delivery_date: new Date("2026-10-12T00:00:00.000Z") },
            after: { version: 4, expected_delivery_date: null },
        }];

        render(<PurchaseOrderTimeline timeline={timeline} />);
        openActivity("PO Diubah");

        expect(screen.getByText("PO Diubah")).toBeDefined();
        expectField("Estimasi Tiba", new Date("2026-10-12").toLocaleDateString("id-ID", { dateStyle: "medium" }), "Belum ditentukan");
        expect(screen.getByText(/v3 → v4/i)).toBeDefined();
        expect(screen.getByText(/Perubahan jadwal/i)).toBeDefined();
    });
});

describe("PurchaseOrderTimeline AMENDED details", () => {
    test("renders price, currency and total changes of an AMENDED entry", () => {
        render(<PurchaseOrderTimeline timeline={[{
            type: "AMENDED", reason: "Revisi", actor: "a@x.id", created_at: new Date("2026-10-13"),
            before: { version: 2, expected_delivery_date: null, currency: "IDR", exchange_rate: 1, items: [{ item_slug: "poi-1", sku: "ETH-01", item_name: "Ethanol", unit_name: "KG", unit_price: 1000 }], total_amount: 22000 },
            after: { version: 3, expected_delivery_date: null, currency: "USD", exchange_rate: 16000, items: [{ item_slug: "poi-1", sku: "ETH-01", item_name: "Ethanol", unit_name: "KG", unit_price: 0.07 }], total_amount: 1.35 },
        }]} />);
        openActivity("PO Diubah");
        expectField("Mata uang", "IDR", "USD");
        // AC19 (change history): the audit line shows the SKU, the item name, and the line unit, never `rm_name`.
        expectField("ETH-01 · Ethanol (KG)", "Rp1.000", "$0,07");
        expectField("Total", "Rp22.000", "$1,35");
        expect(screen.queryByRole("rowheader", { name: "Estimasi Tiba" })).toBeNull();
    });

    test("a rate-only amend shows the rate change in the same currency", () => {
        render(<PurchaseOrderTimeline timeline={[{
            type: "AMENDED", reason: "Kurs", actor: "a@x.id", created_at: new Date("2026-10-23"),
            before: { version: 2, expected_delivery_date: null, currency: "USD", exchange_rate: 15800, total_amount: 1.5 },
            after: { version: 3, expected_delivery_date: null, currency: "USD", exchange_rate: 16000, total_amount: 1.5 },
        }]} />);
        openActivity("PO Diubah");
        expectField("Kurs", "15.800", "16.000");
        expect(screen.queryByRole("rowheader", { name: "Mata uang" })).toBeNull();
    });

    test("renders charge amounts old → new in the PO currency", () => {
        render(<PurchaseOrderTimeline currency="IDR" timeline={[{
            type: "AMENDED", reason: "Ongkir", actor: "a@x.id", created_at: new Date("2026-10-13"),
            before: { version: 2, expected_delivery_date: null, charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 10, amount: 2000 }] },
            after: { version: 3, expected_delivery_date: null, charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 10, amount: 2200 }, { label: "Ongkir", charge_type: "FIXED", percent_value: null, amount: 500 }] },
        }]} />);
        openActivity("PO Diubah");
        expectField("Biaya", "PPN Rp2.000", "PPN Rp2.200\nOngkir Rp500");
    });

    test("each AMENDED entry keeps its own currency across a later currency switch (Codex F2)", () => {
        render(<PurchaseOrderTimeline currency="IDR" timeline={[
            { type: "AMENDED", reason: "Harga USD", actor: "a@x.id", created_at: new Date("2026-10-13"),
              before: { version: 2, expected_delivery_date: null, currency: "USD", items: [{ item_slug: "poi-1", sku: "ETH-01", item_name: "Ethanol", unit_name: "KG", unit_price: 10 }] },
              after: { version: 3, expected_delivery_date: null, currency: "USD", items: [{ item_slug: "poi-1", sku: "ETH-01", item_name: "Ethanol", unit_name: "KG", unit_price: 12 }] } },
            { type: "AMENDED", reason: "Ke IDR", actor: "a@x.id", created_at: new Date("2026-10-14"),
              before: { version: 3, expected_delivery_date: null, currency: "USD", exchange_rate: 16000, items: [{ item_slug: "poi-1", sku: "ETH-01", item_name: "Ethanol", unit_name: "KG", unit_price: 12 }] },
              after: { version: 4, expected_delivery_date: null, currency: "IDR", exchange_rate: 1, items: [{ item_slug: "poi-1", sku: "ETH-01", item_name: "Ethanol", unit_name: "KG", unit_price: 192000 }] } },
        ]} />);
        openActivity("PO Diubah", 1);
        expectField("ETH-01 · Ethanol (KG)", "$10,00", "$12,00");
        openActivity("PO Diubah", 0);
        expectField("ETH-01 · Ethanol (KG)", "$12,00", "Rp192.000");
    });

    test("a price-only amend does not show a currency line when the currency is unchanged (Codex F5)", () => {
        render(<PurchaseOrderTimeline currency="USD" timeline={[{
            type: "AMENDED", reason: "Harga", actor: "a@x.id", created_at: new Date("2026-10-13"),
            before: { version: 2, expected_delivery_date: null, currency: "USD", items: [{ item_slug: "poi-1", sku: "ETH-01", item_name: "Ethanol", unit_name: "KG", unit_price: 10 }] },
            after: { version: 3, expected_delivery_date: null, currency: "USD", items: [{ item_slug: "poi-1", sku: "ETH-01", item_name: "Ethanol", unit_name: "KG", unit_price: 12 }] },
        }]} />);
        openActivity("PO Diubah");
        expect(screen.queryByRole("rowheader", { name: "Mata uang" })).toBeNull();
        expectField("ETH-01 · Ethanol (KG)", "$10,00", "$12,00");
    });

describe("PurchaseOrderTimeline charge categories", () => {
    test("prefixes charges with their category and shows a changed supplier payable", () => {
        render(<PurchaseOrderTimeline currency="IDR" timeline={[{
            type: "AMENDED", reason: "Bea masuk", actor: "a@x.id", created_at: new Date("2026-10-14"),
            before: { version: 2, expected_delivery_date: null, charges: [], total_amount: 20000, supplier_payable_amount: 20000 },
            after: { version: 3, expected_delivery_date: null, charges: [{ label: "Bea Masuk", charge_type: "FIXED", percent_value: null, amount: 750, category_name: "Bea Masuk", treatment: "LANDED_COST", billed_by: "THIRD_PARTY" }], total_amount: 20750, supplier_payable_amount: 20000 },
        }]} />);
        openActivity("PO Diubah");
        expectField("Biaya", "—", "Bea Masuk: Bea Masuk Rp750");
        expect(screen.queryByRole("rowheader", { name: "Tagihan supplier" })).toBeNull();
    });
    test("shows the supplier payable line only when it changed", () => {
        render(<PurchaseOrderTimeline currency="IDR" timeline={[{
            type: "AMENDED", reason: "PPN", actor: "a@x.id", created_at: new Date("2026-10-14"),
            before: { version: 2, expected_delivery_date: null, total_amount: 20000, supplier_payable_amount: 20000 },
            after: { version: 3, expected_delivery_date: null, total_amount: 22200, supplier_payable_amount: 22200 },
        }]} />);
        openActivity("PO Diubah");
        expectField("Tagihan supplier", "Rp20.000", "Rp22.200");
    });
});
});

test("renders term document added/removed entries", () => {
    const after = { version: 4, term_slug: "pot-1", document_slug: "potd-1", document_type: "PAYMENT_PROOF" as const, title: "Transfer BCA" };
    render(<PurchaseOrderTimeline timeline={[
        { type: "PAYMENT_TERM_DOCUMENT_ADDED", reason: null, actor: "a@x.id", created_at: new Date("2026-10-14"), before: { version: 4 }, after },
        { type: "PAYMENT_TERM_DOCUMENT_REMOVED", reason: "Salah unggah", actor: "a@x.id", created_at: new Date("2026-10-14"), before: { version: 4 }, after },
    ]} />);
    expect(screen.getByText(/Dokumen Termin Ditambahkan/i)).toBeDefined();
    expect(screen.getAllByText(/Bukti Pembayaran — Transfer BCA/)).toHaveLength(2);
    openActivity("Dokumen Termin Dihapus");
    expect(screen.getByText(/Salah unggah/)).toBeDefined();
});

describe("PurchaseOrderTimeline term document events", () => {
    test("shows the document label but no version arrow, since the PO version does not change", () => {
        const timeline = [{
            type: "PAYMENT_TERM_DOCUMENT_ADDED",
            reason: null,
            actor: "buyer@test.local",
            created_at: new Date("2026-10-14T03:00:00.000Z"),
            before: { version: 5 },
            after: { version: 5, term_slug: "pot-1", document_slug: "potd-1", document_type: "SUPPLIER_INVOICE", title: "INV-1" },
        }] as unknown as ResponsePurchaseOrderDTO["timeline"];

        render(<PurchaseOrderTimeline timeline={timeline} />);

        expect(screen.getByText("Dokumen Termin Ditambahkan")).toBeDefined();
        expect(screen.getByText("Invoice Supplier — INV-1")).toBeDefined();
        expect(screen.queryByText(/v5 → v5/)).toBeNull();
    });
});

describe("PurchaseOrderTimeline publish without approval (AC29 UI)", () => {
    const approved = [{
        type: "APPROVED", reason: null, actor: "a@x.id", created_at: new Date("2026-10-28T00:00:00.000Z"),
        before: { version: 2 }, after: { version: 3 },
    }] as unknown as ResponsePurchaseOrderDTO["timeline"];
    test("labels the APPROVED entry \"Terbit tanpa approval\" when the PO was published without approval", () => {
        render(<PurchaseOrderTimeline timeline={approved} publishedWithoutApproval />);
        expect(screen.getByText("Terbit tanpa approval")).toBeDefined();
        expect(screen.queryByText("Disetujui")).toBeNull();
    });
    test("keeps \"Disetujui\" for a normal approval", () => {
        render(<PurchaseOrderTimeline timeline={approved} />);
        expect(screen.getByText("Disetujui")).toBeDefined();
        expect(screen.queryByText("Terbit tanpa approval")).toBeNull();
    });
    test("does not relabel other entry types", () => {
        const submitted = [{ ...approved![0], type: "SUBMITTED" }] as unknown as ResponsePurchaseOrderDTO["timeline"];
        render(<PurchaseOrderTimeline timeline={submitted} publishedWithoutApproval />);
        expect(screen.getByText("Draf Diajukan")).toBeDefined();
    });
});

describe("PurchaseOrderTimeline payment ledger events", () => {
    test("labels a recorded and a cancelled payment", () => {
        const timeline = [
            { type: "PAYMENT_RECORDED", reason: null, actor: "a@x.id", created_at: new Date("2027-03-05T03:00:00.000Z"), before: { version: 3 }, after: { version: 4 } },
            { type: "PAYMENT_CANCELLED", reason: "Salah rekening", actor: "a@x.id", created_at: new Date("2027-03-06T03:00:00.000Z"), before: { version: 4 }, after: { version: 5 } },
        ] as unknown as ResponsePurchaseOrderDTO["timeline"];

        render(<PurchaseOrderTimeline timeline={timeline} />);

        expect(screen.getByText("Pembayaran Dicatat")).toBeDefined();
        expect(screen.getByText("Pembayaran Dibatalkan")).toBeDefined();
    });
});

describe("PO_HISTORY_TYPE_LABELS draft-flexibility types (PU2 T52, BR15)", () => {
    test("names the three new history types", () => {
        expect(PO_HISTORY_TYPE_LABELS.SUPPLIER_CHANGED).toBe("Supplier diganti");
        expect(PO_HISTORY_TYPE_LABELS.DRAFT_MERGED).toBe("Draft digabung");
        expect(PO_HISTORY_TYPE_LABELS.DRAFT_SPLIT).toBe("Draft dipisah");
    });
});

describe("PurchaseOrderTimeline transaction-control types (ui.md → History type texts, BR19, BR27)", () => {
    const entry = (type: string, reason: string, after: Record<string, unknown>) =>
        ({ type, reason, actor: "a@x.id", created_at: new Date("2027-01-05T03:00:00.000Z"), before: { version: 4 }, after: { version: 5, ...after } });

    test("shows the revision types with their reasons", () => {
        const timeline = [
            entry("REVISION_REQUESTED", "Harga naik", { revision_slug: "rev-1", type: "AMEND", fields: ["unit_price"] }),
            entry("REVISION_RETURNED", "Qty salah", { revision_slug: "rev-1", type: "AMEND" }),
            entry("REVISION_WITHDRAWN", "Batal", { revision_slug: "rev-2", type: "SPLIT" }),
        ] as unknown as ResponsePurchaseOrderDTO["timeline"];
        render(<PurchaseOrderTimeline timeline={timeline} />);
        expect(screen.getByText("Revisi diajukan")).toBeDefined();
        expect(screen.getByText("Revisi dikembalikan")).toBeDefined();
        expect(screen.getByText("Revisi ditarik")).toBeDefined();
        openActivity("Revisi diajukan");
        expect(screen.getByText(/Harga naik/)).toBeDefined();
    });

    test("SPLIT_APPLIED names PO B and SPLIT_CREATED names PO A; a new PO B has no version line when the version is absent", () => {
        const timeline = [
            entry("SPLIT_APPLIED", "Pisah", { split_to: { po_id: "2", slug: "po-b", po_number: "PO/001-B" }, revision_no: 1, signed_document_slug: null }),
            { ...entry("SPLIT_CREATED", "Pisah", { split_from: { po_id: "1", slug: "po-a", po_number: "PO/001-A" }, signed_document_slug: null }), before: {} , after: { split_from: { po_id: "1", slug: "po-a", po_number: "PO/001-A" }, signed_document_slug: null } },
        ] as unknown as ResponsePurchaseOrderDTO["timeline"];
        render(<PurchaseOrderTimeline timeline={timeline} />);
        expect(screen.getByText("PO dipisah ke PO/001-B")).toBeDefined();
        expect(screen.getByText("Dibuat dari split PO/001-A")).toBeDefined();
        expect(screen.getAllByText(/^v\d+ → v\d+$/)).toHaveLength(1);
        expect(screen.queryByText(/undefined/)).toBeNull();
    });

    test("the timeline labels only the types an Ordered PO can hold", () => {
        for (const type of ["REVISION_REQUESTED", "REVISION_RETURNED", "REVISION_WITHDRAWN", "SPLIT_APPLIED", "SPLIT_CREATED"]) {
            expect(PO_HISTORY_TYPE_LABELS[type]).toBeDefined();
        }
        expect(PO_HISTORY_TYPE_LABELS.WORK_ORDERS_RETURNED).toBe("WO dikembalikan ke PPIC");
        expect(PO_HISTORY_TYPE_LABELS.DRAFT_ADJUSTED).toBe("Disesuaikan oleh revisi Rekomendasi");
        render(<PurchaseOrderTimeline timeline={[entry("DRAFT_ADJUSTED", "x", {})] as unknown as ResponsePurchaseOrderDTO["timeline"]} />);
        // A draft type never reaches the timeline (api.md → History rows); if one arrives it shows its code, not a guessed text.
        expect(screen.queryByText("Disesuaikan oleh revisi Rekomendasi")).toBeNull();
    });
});

// BB25 (transaction-control AC37, ui.md:179-184): "Rev <n>" in front of an applied revision, and the document name of the approval.
describe("PurchaseOrderTimeline revision number and document name (BB25)", () => {
    const base = { reason: "Revisi", actor: "a@x.id", created_at: new Date("2026-10-13") };

    test("AMENDED and REMAINDER_CANCELLED show 'Rev <n>' only when revision_no is present", () => {
        render(<PurchaseOrderTimeline timeline={[
            { ...base, type: "AMENDED", before: { version: 2, expected_delivery_date: null }, after: { version: 3, expected_delivery_date: null, revision_no: 2 } },
            { ...base, type: "REMAINDER_CANCELLED", before: { version: 3, status: "ORDERED" }, after: { version: 4, status: "ORDERED", revision_no: 3 } },
            { ...base, type: "AMENDED", before: { version: 4, expected_delivery_date: null }, after: { version: 5, expected_delivery_date: null } },
        ]} />);
        expect(screen.getByText("Rev 2 · PO Diubah")).toBeDefined();
        expect(screen.getByText("Rev 3 · Sisa PO Dibatalkan")).toBeDefined();
        expect(screen.getAllByText("PO Diubah")).toHaveLength(1);
    });

    test("APPROVED shows the signed document name when the row holds it", () => {
        render(<PurchaseOrderTimeline timeline={[
            { ...base, reason: null, type: "APPROVED", before: { status: "PENDING_APPROVAL", version: 2 }, after: { status: "ORDERED", version: 3, po_number: "PO-1", signed_document_name: "po-ttd.pdf" } },
        ]} />);
        expect(screen.getByText("Dokumen TTD: po-ttd.pdf")).toBeDefined();
    });
});
