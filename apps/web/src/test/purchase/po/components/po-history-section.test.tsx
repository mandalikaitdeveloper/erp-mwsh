// @vitest-environment jsdom
// PU1 T44 (draft-po-management): the detail section "Riwayat" reads the paged history of the PO (BR13, BR20).
// AC16 (price change row), AC31 (empty reason), AC35 (generated from the Recommendation); append mode, empty and error states.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ResponsePurchaseOrderHistoryDTO, ResponsePurchaseOrderHistoryRowDTO } from "@erp/shared/purchase/po/po-draft.schema";

const historyMock = vi.fn();
vi.mock("@/features/purchase/po/po.service", () => ({ history: (...args: unknown[]) => historyMock(...args) }));

import { PoHistorySection } from "@/features/purchase/po/components/po-history-section";

const renderSection = (props: { currency?: "IDR" | "USD"; lineLabels?: Record<string, string> } = {}) =>
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <PoHistorySection slug="po-a" currency={props.currency ?? "IDR"} lineLabels={props.lineLabels} />
        </QueryClientProvider>,
    );

const row = (over: Partial<ResponsePurchaseOrderHistoryRowDTO> = {}): ResponsePurchaseOrderHistoryRowDTO => ({
    id: "h1",
    type: "DRAFT_UPDATED",
    actor: "buyer@example.test",
    actor_name: "Budi Buyer",
    created_at: new Date("2026-12-20T03:00:00.000Z"),
    reason: null,
    changes: [],
    ...over,
});
const page = (items: ResponsePurchaseOrderHistoryRowDTO[], total = items.length, pageNo = 1): ResponsePurchaseOrderHistoryDTO => ({ items, total, page: pageNo, take: 20 });

beforeEach(() => {
    historyMock.mockReset();
});

describe("PoHistorySection", () => {
    test("AC16: one row 'Draft diubah' shows the price change and the actor", async () => {
        historyMock.mockResolvedValue(page([row({ changes: [{ field: "unit_price", line_slug: "poi-1", before: "1500.0000", after: "1450.0000" }] })]));
        renderSection();
        const item = (await screen.findByText("Draft diubah")).closest("li")!;
        expect(item.textContent).toContain("Harga: Rp1.500 → Rp1.450");
        expect(item.textContent).toContain("Budi Buyer");
        expect(screen.getAllByRole("listitem")).toHaveLength(1);
    });

    test("AC16: a line change names the line when the detail knows it", async () => {
        historyMock.mockResolvedValue(page([row({ changes: [{ field: "ordered_qty", line_slug: "poi-1", before: "10.0000", after: "12.0000" }] })]));
        renderSection({ lineLabels: { "poi-1": "RM-001 · Alkohol" } });
        const item = (await screen.findByText("Draft diubah")).closest("li")!;
        expect(item.textContent).toContain("RM-001 · Alkohol · Jumlah: 10 → 12");
    });

    test("AC31: an empty reason shows no reason line; a date shows as a day", async () => {
        historyMock.mockResolvedValue(page([row({ reason: null, changes: [{ field: "expected_delivery_date", line_slug: null, before: "2027-01-10", after: "2027-01-15" }] })]));
        renderSection();
        const item = (await screen.findByText("Draft diubah")).closest("li")!;
        expect(item.textContent).toContain("Estimasi Tiba: 10 Jan 2027 → 15 Jan 2027");
        expect(within(item).queryByText(/Alasan/)).toBeNull();
    });

    test("a filled reason shows on its own line", async () => {
        historyMock.mockResolvedValue(page([row({ reason: "Harga baru dari supplier" })]));
        renderSection();
        expect(await screen.findByText("Alasan: Harga baru dari supplier")).toBeDefined();
    });

    test("AC35: a generated draft shows the Manager SC and the unit label", async () => {
        historyMock.mockResolvedValue(page([row({ type: "DRAFT_GENERATED", actor: "system", actor_name: null, unit_label: "FP_LOCAL Desember 2026", approver_name: "Manager SC" })]));
        renderSection();
        const item = (await screen.findByText("Dibuat otomatis dari Rekomendasi")).closest("li")!;
        expect(item.textContent).toContain("Manager SC");
        expect(item.textContent).toContain("FP_LOCAL Desember 2026");
    });

    test("a change with no value on either side shows no row (null, empty text, empty array, JSON empty array)", async () => {
        historyMock.mockResolvedValue(page([row({
            type: "DRAFT_CREATED",
            changes: [
                { field: "manual_reason", line_slug: "poi-1", before: null, after: null },
                { field: "notes", line_slug: "poi-1", before: null, after: "" },
                { field: "charges", line_slug: null, before: null, after: "[]" },
                { field: "payment_terms", line_slug: null, before: null, after: "[]" },
                { field: "currency", line_slug: null, before: null, after: "IDR" },
            ],
        })]));
        renderSection();
        const item = (await screen.findByText("Draft dibuat")).closest("li")!;
        expect(item.querySelectorAll("p")).toHaveLength(2);
        expect(item.textContent).toContain("Mata Uang: — → IDR");
        expect(item.textContent).not.toContain("Alasan Priority");
        expect(item.textContent).not.toContain("Biaya Tambahan");
        expect(item.textContent).not.toContain("[]");
    });

    test("an item shows as 'SKU · name', never JSON", async () => {
        const stored = JSON.stringify({ id: "28b4", sku: "QA-1", name: "KERTAS A" });
        historyMock.mockResolvedValue(page([row({ type: "DRAFT_UPDATED", changes: [{ field: "item", line_slug: "poi-1", before: null, after: stored }] })]));
        renderSection();
        const item = (await screen.findByText("Draft diubah")).closest("li")!;
        expect(item.textContent).toContain("Item: — → QA-1 · KERTAS A");
        expect(item.textContent).not.toContain("{");
    });

    test("charges and payment terms show as readable text", async () => {
        const charges = JSON.stringify([{ label: "Ongkir", charge_type: "FIXED", percent_value: null, amount: "250000.00" }, { label: "Diskon", charge_type: "PERCENT", percent_value: "5.00", amount: "50000.00" }]);
        const terms = JSON.stringify([{ percent_of_total: "50.00", due_date: "2027-01-10" }, { percent_of_total: "50.00", due_date: "2027-02-10" }]);
        historyMock.mockResolvedValue(page([row({ type: "DRAFT_CREATED", changes: [
            { field: "charges", line_slug: null, before: null, after: charges },
            { field: "payment_terms", line_slug: null, before: null, after: terms },
        ] })]));
        renderSection();
        const item = (await screen.findByText("Draft dibuat")).closest("li")!;
        expect(item.textContent).toContain("Biaya Tambahan: — → Ongkir Rp250.000, Diskon 5%");
        expect(item.textContent).toContain("Termin Pembayaran: — → 50% jatuh tempo 10 Jan 2027, 50% jatuh tempo 10 Feb 2027");
        expect(item.textContent).not.toContain("[");
    });

    test("a supplier slug stays as stored", async () => {
        historyMock.mockResolvedValue(page([row({ type: "DRAFT_CREATED", changes: [{ field: "supplier", line_slug: null, before: null, after: "pt-jjx-tech-indonesia" }] })]));
        renderSection();
        expect((await screen.findByText("Draft dibuat")).closest("li")!.textContent).toContain("Supplier: — → pt-jjx-tech-indonesia");
    });

    test("'Muat lebih banyak' loads page 2 and hides itself on the last page", async () => {
        historyMock
            .mockResolvedValueOnce(page([row({ id: "h1", type: "DRAFT_CREATED" })], 25, 1))
            .mockResolvedValueOnce(page([row({ id: "h2", type: "SUBMITTED" })], 25, 2));
        renderSection();
        await screen.findByText("Draft dibuat");
        fireEvent.click(screen.getByRole("button", { name: "Muat lebih banyak" }));
        await screen.findByText("Diajukan");
        expect(historyMock.mock.calls).toEqual([["po-a", { page: 1, take: 20 }], ["po-a", { page: 2, take: 20 }]]);
        await waitFor(() => expect(screen.queryByRole("button", { name: "Muat lebih banyak" })).toBeNull());
        expect(screen.getAllByRole("listitem")).toHaveLength(2);
    });

    test("no rows: the empty text", async () => {
        historyMock.mockResolvedValue(page([]));
        renderSection();
        expect(await screen.findByText("Belum ada riwayat")).toBeDefined();
    });

    test("a failed read shows the Alert with 'Coba Lagi', and the retry reads again", async () => {
        historyMock.mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce(page([row()]));
        renderSection();
        const alert = await screen.findByRole("alert");
        expect(alert.textContent).toContain("Riwayat tidak dapat dimuat");
        fireEvent.click(within(alert).getByRole("button", { name: "Coba Lagi" }));
        expect(await screen.findByText("Draft diubah")).toBeDefined();
        expect(historyMock).toHaveBeenCalledTimes(2);
    });

    test("loading: a busy skeleton shows first", () => {
        historyMock.mockReturnValue(new Promise(() => undefined));
        renderSection();
        expect(screen.getByLabelText("Memuat riwayat").getAttribute("aria-busy")).toBe("true");
    });
});

// PU2 T52 (draft-flexibility): the new types read the fields of api.md → History rows; JSON text values show as readable text (BR15).
describe("PoHistorySection draft-flexibility rows", () => {
    test("AC24: the origin row 'Draft dipisah' lists the new draft labels", async () => {
        historyMock.mockResolvedValue(page([row({
            type: "DRAFT_SPLIT",
            changes: [
                { field: "ordered_qty", line_slug: "poi-1", before: "10000.0000", after: "6000.0000" },
                { field: "split_to", line_slug: null, before: null, after: JSON.stringify([{ slug: "dpo-011", po_label: "DPO-011" }, { slug: "dpo-012" }]) },
            ],
        })]));
        renderSection({ lineLabels: { "poi-1": "RM-001 · Alkohol" } });
        const item = (await screen.findByText("Draft dipisah")).closest("li")!;
        expect(item.textContent).toContain("Draft baru: DPO-011, dpo-012");
        expect(item.textContent).toContain("RM-001 · Alkohol · Jumlah: 10.000 → 6.000");
        expect(item.textContent).not.toContain("split_to");
        expect(item.textContent).not.toContain("{");
    });

    test("AC24: the first row of a new draft shows 'Dipisah dari DPO-010'", async () => {
        historyMock.mockResolvedValue(page([row({
            type: "DRAFT_SPLIT",
            changes: [{ field: "split_from", line_slug: null, before: null, after: JSON.stringify({ slug: "dpo-010", po_label: "DPO-010" }) }],
        })]));
        renderSection();
        const item = (await screen.findByText("Draft dipisah")).closest("li")!;
        expect(item.textContent).toContain("Dipisah dari DPO-010");
        expect(item.textContent).not.toContain("{");
    });

    test("AC33: 'Draft digabung' lists each moved line with its origin draft", async () => {
        historyMock.mockResolvedValue(page([row({
            type: "DRAFT_MERGED",
            changes: [
                { field: "merged_from", line_slug: null, before: null, after: JSON.stringify([{ po_id: 2, slug: "dpo-002", po_label: "DPO-002" }, { po_id: 3, slug: "dpo-003", po_label: "DPO-003" }]) },
                { field: "origin_slug", line_slug: "poi-2", before: null, after: "dpo-002" },
                { field: "origin_slug", line_slug: "poi-3", before: null, after: "dpo-003" },
            ],
        })]));
        renderSection({ lineLabels: { "poi-2": "Tutup Botol", "poi-3": "Label" } });
        const item = (await screen.findByText("Draft digabung")).closest("li")!;
        expect(item.textContent).toContain("Tutup Botol dari DPO-002");
        expect(item.textContent).toContain("Label dari DPO-003");
        expect(item.textContent).not.toContain("origin_slug");
    });

    test("BR21: 'Supplier diganti' shows '<from> → <to>' and the note", async () => {
        historyMock.mockResolvedValue(page([row({
            type: "SUPPLIER_CHANGED",
            reason: "Harga lebih murah",
            changes: [{
                field: "supplier",
                line_slug: null,
                before: JSON.stringify({ id: 1, slug: "heliconia", name: "HELICONIA", category: "LOCAL" }),
                after: JSON.stringify({ id: 2, slug: "sinar", name: "SINAR", category: "LOCAL" }),
            }],
        })]));
        renderSection();
        const item = (await screen.findByText("Supplier diganti")).closest("li")!;
        expect(item.textContent).toContain("HELICONIA → SINAR");
        expect(item.textContent).toContain("Catatan: Harga lebih murah");
        expect(item.textContent).not.toContain("{");
    });

    test("BR2: a moved-lines row names the moved lines and the other draft", async () => {
        historyMock.mockResolvedValue(page([row({
            type: "SUPPLIER_CHANGED",
            reason: "Pisah supplier",
            changes: [
                { field: "moved_lines", line_slug: null, before: null, after: JSON.stringify([{ line_slug: "poi-1", item_name: "Botol 30 ml", ordered_qty: "10.0000" }]) },
                { field: "moved_to", line_slug: null, before: null, after: "dpo-011" },
            ],
        })]));
        renderSection();
        const item = (await screen.findByText("Supplier diganti")).closest("li")!;
        expect(item.textContent).toContain("Baris dipindah: Botol 30 ml");
        expect(item.textContent).toContain("Dipindah ke dpo-011");
    });
});

describe("PoHistorySection transaction-control types (ui.md → History type texts; BR19, BR27, AC26)", () => {
    const at = (field: string, after: string | number | boolean | null, extra: { before?: string | number | boolean | null; line_slug?: string | null } = {}) =>
        ({ field, line_slug: extra.line_slug ?? null, before: extra.before ?? null, after });
    const show = async (title: string, over: Partial<ResponsePurchaseOrderHistoryRowDTO>, lineLabels?: Record<string, string>) => {
        historyMock.mockResolvedValue(page([row(over)]));
        renderSection({ lineLabels });
        return (await screen.findByText(title)).closest("li")!;
    };

    test("REVISION_REQUESTED shows 'Revisi diajukan' with its type and reason", async () => {
        const item = await show("Revisi diajukan", { type: "REVISION_REQUESTED", reason: "Harga naik", changes: [at("type", "AMEND"), at("revision_slug", "rev-1")] });
        expect(item.textContent).toContain("Jenis: Revisi");
        expect(item.textContent).toContain("Alasan: Harga naik");
        expect(item.textContent).not.toContain("rev-1");
    });

    test.each([
        ["REVISION_RETURNED", "Revisi dikembalikan"],
        ["REVISION_WITHDRAWN", "Revisi ditarik"],
    ] as const)("%s shows '%s' with its reason", async (type, title) => {
        const item = await show(title, { type, reason: "Qty salah" });
        expect(item.textContent).toContain("Alasan: Qty salah");
    });

    test("SPLIT_APPLIED names the number of PO B, SPLIT_CREATED the number of PO A", async () => {
        const applied = await show("PO dipisah ke PO/RM/2027/01/001-B", {
            type: "SPLIT_APPLIED", reason: "Pisah kiriman",
            changes: [at("split_to", JSON.stringify({ po_id: "1", slug: "po-b", po_number: "PO/RM/2027/01/001-B" })), at("revision_no", 1)],
        });
        expect(applied.textContent).toContain("Alasan: Pisah kiriman");
        expect(applied.textContent).not.toContain("po-b");
    });

    test("SPLIT_CREATED shows 'Dibuat dari split <nomor PO A>'", async () => {
        await show("Dibuat dari split PO/RM/2027/01/001-A", {
            type: "SPLIT_CREATED", changes: [at("split_from", JSON.stringify({ po_id: "2", slug: "po-a", po_number: "PO/RM/2027/01/001-A" }))],
        });
    });

    test("WORK_ORDERS_RETURNED shows the WO ids, quantities, and the reason", async () => {
        const item = await show("WO dikembalikan ke PPIC", {
            type: "WORK_ORDERS_RETURNED", reason: "Qty berubah",
            changes: [at("work_orders", JSON.stringify([{ work_order_id: 1, quantity: "100.0000" }, { work_order_id: 3, quantity: "30.0000" }]))],
        });
        expect(item.textContent).toContain("WO 1: 100, WO 3: 30");
        expect(item.textContent).toContain("Alasan: Qty berubah");
    });

    test("AC26: DRAFT_ADJUSTED shows '<item>: <before> → <after>', the source, and the unit reason", async () => {
        const item = await show("Disesuaikan oleh revisi Rekomendasi", {
            type: "DRAFT_ADJUSTED", reason: "Revisi Recommendation RM Lokal Jan 2027",
            changes: [at("ordered_qty", "20.0000", { before: "50.0000", line_slug: "poi-5" }), at("source", "RECOMMENDATION_REVISION")],
        }, { "poi-5": "RM-005 · Botol" });
        expect(item.textContent).toContain("RM-005 · Botol: 50 → 20");
        expect(item.textContent).not.toContain("Jumlah");
        expect(item.textContent).toContain("Sumber: Revisi Recommendation");
        expect(item.textContent).toContain("Alasan: Revisi Recommendation RM Lokal Jan 2027");
    });

    test("BR19: AMENDED and REMAINDER_CANCELLED show 'Rev <n>' in front only with revision_no", async () => {
        historyMock.mockResolvedValue(page([
            row({ id: "h1", type: "AMENDED", changes: [at("revision_no", 2), at("revision_slug", "rev-2"), at("signed_document_slug", null)] }),
            row({ id: "h2", type: "REMAINDER_CANCELLED", changes: [at("revision_no", 3)] }),
            row({ id: "h3", type: "AMENDED", changes: [] }),
        ]));
        renderSection();
        expect(await screen.findByText("Rev 2 · PO Diubah")).toBeDefined();
        expect(screen.getByText("Rev 3 · Sisa PO Dibatalkan")).toBeDefined();
        expect(screen.getByText("PO Diubah")).toBeDefined();
        expect(screen.queryByText(/rev-2/)).toBeNull();
    });

    test("APPROVED shows the document name when the row holds it", async () => {
        const named = await show("Disetujui", { type: "APPROVED", changes: [at("signed_document_slug", "doc-1"), at("signed_document_name", "po-ttd.pdf")] });
        expect(named.textContent).toContain("Dokumen TTD: po-ttd.pdf");
        expect(named.textContent).not.toContain("doc-1");
    });
});
