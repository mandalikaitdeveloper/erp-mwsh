// @vitest-environment jsdom
// PU1 T44 (draft-po-management): the detail section "Riwayat" reads the paged history of the PO (BR13, BR20).
// AC16 (price change row), AC31 (empty reason), AC35 (generated from the Recommendation); page controls, empty and error states.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ResponsePurchaseOrderHistoryDTO, ResponsePurchaseOrderHistoryRowDTO } from "@erp/shared/purchase/po/po-draft.schema";

import { expectField, openActivity } from "./po-history-assertions";
async function expand(title: string) {
    const item = (await screen.findByText(title)).closest("li")!;
    return within(item).queryByRole("button") ? openActivity(title) : item;
}

const historyMock = vi.fn();
vi.mock("@/features/purchase/po/po.service", () => ({ history: (...args: unknown[]) => historyMock(...args) }));

import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { ApiClientError } from "@/lib/api";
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
    test("AC16: one row 'Harga satuan diubah' shows the price change and the actor", async () => {
        historyMock.mockResolvedValue(page([row({ changes: [{ field: "unit_price", line_slug: "poi-1", before: "1500.0000", after: "1450.0000" }] })]));
        renderSection();
        const item = await expand("Harga satuan diubah");
        expectField("Harga", "Rp1.500", "Rp1.450");
        expect(item.textContent).toContain("Budi Buyer");
        expect(screen.getAllByRole("listitem")).toHaveLength(1);
    });

    test("AC16: a line change names the line when the detail knows it", async () => {
        historyMock.mockResolvedValue(page([row({ changes: [{ field: "ordered_qty", line_slug: "poi-1", before: "10.0000", after: "12.0000" }] })]));
        renderSection({ lineLabels: { "poi-1": "RM-001 · Alkohol" } });
        await expand("Jumlah pesanan diubah");
        expectField("RM-001 · Alkohol · Jumlah", "10", "12");
    });

    test("AC31: an empty reason shows no reason line; a date shows as a day", async () => {
        historyMock.mockResolvedValue(page([row({ reason: null, changes: [{ field: "expected_delivery_date", line_slug: null, before: "2027-01-10", after: "2027-01-15" }] })]));
        renderSection();
        const item = await expand("Draf diubah");
        expectField("Estimasi Tiba", "10 Jan 2027", "15 Jan 2027");
        expect(within(item).queryByText(/Alasan/)).toBeNull();
    });

    test("a filled reason shows on its own line", async () => {
        historyMock.mockResolvedValue(page([row({ reason: "Harga baru dari supplier" })]));
        renderSection();
        await expand("Draf diubah");
        expect(screen.getByText("Alasan perubahan")).toBeDefined();
        expect(screen.getByText("Harga baru dari supplier")).toBeDefined();
    });

    test("AC35: a generated draft shows the Manager SC and the unit label", async () => {
        historyMock.mockResolvedValue(page([row({ type: "DRAFT_GENERATED", actor: "system", actor_name: null, unit_label: "FP_LOCAL Desember 2026", approver_name: "Manager SC" })]));
        renderSection();
        const item = await expand("Dibuat otomatis dari Rekomendasi");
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
        const item = await expand("Draf dibuat");
        expect(within(item).getAllByRole("rowheader")).toHaveLength(1);
        expectField("Mata Uang", "—", "IDR");
        expect(item.textContent).not.toContain("Alasan Priority");
        expect(item.textContent).not.toContain("Biaya Tambahan");
        expect(item.textContent).not.toContain("[]");
    });

    test("an item shows as 'SKU · name', never JSON", async () => {
        const stored = JSON.stringify({ id: "28b4", sku: "QA-1", name: "KERTAS A" });
        historyMock.mockResolvedValue(page([row({ type: "DRAFT_UPDATED", changes: [{ field: "item", line_slug: "poi-1", before: null, after: stored }] })]));
        renderSection();
        const item = await expand("Draf diubah");
        expectField("Item", "—", "QA-1 · KERTAS A");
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
        const item = await expand("Draf dibuat");
        expectField("Biaya Tambahan", "—", "Ongkir Rp250.000\nDiskon 5%");
        expectField("Termin Pembayaran", "—", "50% · 10 Jan 2027\n50% · 10 Feb 2027");
        expect(item.textContent).not.toContain("[");
    });

    test("a supplier slug stays as stored", async () => {
        historyMock.mockResolvedValue(page([row({ type: "DRAFT_CREATED", changes: [{ field: "supplier", line_slug: null, before: null, after: "pt-jjx-tech-indonesia" }] })]));
        renderSection();
        await expand("Draf dibuat");
        expectField("Supplier", "—", "pt-jjx-tech-indonesia");
    });

    test("only the three newest activities appear, and opening a second change closes the first", async () => {
        historyMock.mockResolvedValue(page([1, 2, 3, 4].map((n) => row({
            id: String(n), actor_name: "Buyer " + n, changes: [{ field: "notes", line_slug: null, before: null, after: "Note " + n }],
        }))));
        renderSection();
        await screen.findByText("Buyer 1");
        expect(screen.getAllByRole("listitem")).toHaveLength(3);
        expect(screen.queryByText("Buyer 4")).toBeNull();
        const [one, two] = screen.getAllByRole("button", { name: /Buyer/ });
        expect(one!.getAttribute("aria-expanded")).toBe("false");
        fireEvent.click(one!);
        expect(screen.getByRole("columnheader", { name: "Sebelum" })).toBeDefined();
        expect(screen.getByRole("cell", { name: "Note 1" })).toBeDefined();
        fireEvent.click(two!);
        expect(one!.getAttribute("aria-expanded")).toBe("false");
        expect(screen.queryByRole("cell", { name: "Note 1" })).toBeNull();
        expect(screen.getByRole("cell", { name: "Note 2" })).toBeDefined();
        fireEvent.click(two!);
        expect(screen.queryByRole("table")).toBeNull();
        expect(historyMock).toHaveBeenCalledTimes(1);
    });

    test("the full history pages independently and reuses cached pages", async () => {
        const entries = Array.from({ length: 23 }, (_, i) => row({ id: String(i), actor_name: "Buyer " + (i + 1) }));
        historyMock.mockResolvedValueOnce(page(entries.slice(0, 20), 23)).mockResolvedValueOnce(page(entries.slice(20), 23, 2));
        renderSection();
        const open = await screen.findByRole("button", { name: "Lihat semua riwayat" });
        fireEvent.click(open);
        const sheet = within(await screen.findByRole("dialog", { name: "Riwayat PO" }));
        expect(sheet.getAllByRole("listitem")).toHaveLength(20);
        expect(historyMock).toHaveBeenCalledTimes(1);
        fireEvent.click(sheet.getByRole("button", { name: "Halaman berikutnya" }));
        await sheet.findByText("Buyer 23");
        expect(sheet.getByText("21–23 dari 23 aktivitas")).toBeDefined();
        expect(sheet.getAllByRole("listitem")).toHaveLength(3);
        expect(sheet.getByRole("button", { name: "Halaman berikutnya" }).hasAttribute("disabled")).toBe(true);
        fireEvent.click(sheet.getByRole("button", { name: "Halaman sebelumnya" }));
        expect(sheet.getByText("Buyer 1")).toBeDefined();
        fireEvent.click(sheet.getByRole("button", { name: "Halaman berikutnya" }));
        await sheet.findByText("Buyer 23");
        expect(historyMock.mock.calls).toEqual([["po-a", { page: 1, take: 20 }], ["po-a", { page: 2, take: 20 }]]);
        fireEvent.keyDown(document, { key: "Escape" });
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(screen.getAllByRole("listitem")).toHaveLength(3);
    });

    test("Back closes history without leaving the PO route", async () => {
        historyMock.mockResolvedValue(page([1, 2, 3, 4].map((n) => row({ id: String(n) }))));
        const history = createMemoryHistory({ initialEntries: ["/"] });
        const routeTree = createRootRoute({ component: () => <PoHistorySection slug="po-a" currency="IDR" /> });
        const router = createRouter({ routeTree, history });
        render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router} /></QueryClientProvider>);
        fireEvent.click(await screen.findByRole("button", { name: "Lihat semua riwayat" }));
        await screen.findByRole("dialog");
        expect(history.length).toBe(2);
        history.back();
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(history.location.href).toBe("/");
        expect(screen.getAllByRole("listitem")).toHaveLength(3);
    });

    test("a failed next page retains the current page and can retry", async () => {
        const entries = Array.from({ length: 20 }, (_, i) => row({ id: String(i), actor_name: "Buyer " + (i + 1) }));
        historyMock.mockResolvedValueOnce(page(entries, 21)).mockRejectedValueOnce(new Error("offline"))
            .mockResolvedValueOnce(page([row({ id: "21", actor_name: "Buyer 21" })], 21, 2));
        renderSection();
        fireEvent.click(await screen.findByRole("button", { name: "Lihat semua riwayat" }));
        const sheet = within(await screen.findByRole("dialog"));
        fireEvent.click(sheet.getByRole("button", { name: "Halaman berikutnya" }));
        await sheet.findByRole("alert");
        expect(sheet.getByText("Buyer 1")).toBeDefined();
        fireEvent.click(sheet.getByRole("button", { name: "Coba lagi" }));
        await sheet.findByText("Buyer 21");
        expect(historyMock).toHaveBeenCalledTimes(3);
    });

    test("a refused next page hides cached records and the archive", async () => {
        const entries = Array.from({ length: 20 }, (_, i) => row({ id: String(i) }));
        historyMock.mockResolvedValueOnce(page(entries, 21)).mockRejectedValueOnce(new ApiClientError(403, "forbidden"));
        renderSection();
        fireEvent.click(await screen.findByRole("button", { name: "Lihat semua riwayat" }));
        fireEvent.click(await screen.findByRole("button", { name: "Halaman berikutnya" }));
        await screen.findByText("Riwayat tidak dapat dimuat");
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(screen.queryByText("Budi Buyer")).toBeNull();
        expect(screen.queryByText("forbidden")).toBeNull();
    });

    test("a fee addition summarizes the difference and preserves both values", async () => {
        const fee = { label: "Bea Masuk", charge_type: "PERCENT", percent_value: 20 };
        const discount = { label: "Diskon", charge_type: "PERCENT", percent_value: 50 };
        historyMock.mockResolvedValue(page([row({ changes: [{
            field: "charges", line_slug: null, before: JSON.stringify([fee]), after: JSON.stringify([fee, discount]),
        }] })]));
        renderSection();
        await screen.findByText("Diskon 50% ditambahkan");
        expect(screen.queryByRole("button", { name: "Lihat semua riwayat" })).toBeNull();
        openActivity("Biaya tambahan diubah");
        expectField("Biaya Tambahan", "Bea Masuk 20%", "Bea Masuk 20%\nDiskon 50%");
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
        expect(await screen.findByText("Draf diubah")).toBeDefined();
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
        const item = await expand("Draft dipisah");
        expect(item.textContent).toContain("Draft baru: DPO-011, dpo-012");
        expectField("RM-001 · Alkohol · Jumlah", "10.000", "6.000");
        expect(item.textContent).not.toContain("split_to");
        expect(item.textContent).not.toContain("{");
    });

    test("AC24: the first row of a new draft shows 'Dipisah dari DPO-010'", async () => {
        historyMock.mockResolvedValue(page([row({
            type: "DRAFT_SPLIT",
            changes: [{ field: "split_from", line_slug: null, before: null, after: JSON.stringify({ slug: "dpo-010", po_label: "DPO-010" }) }],
        })]));
        renderSection();
        const item = await expand("Draft dipisah");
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
        const item = await expand("Draft digabung");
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
        const item = await expand("Supplier diganti");
        expect(item.textContent).toContain("HELICONIA → SINAR");
        expect(within(item).getByText("Catatan")).toBeDefined();
        expect(within(item).getByText("Harga lebih murah")).toBeDefined();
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
        const item = await expand("Supplier diganti");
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
        return expand(title);
    };

    test("REVISION_REQUESTED shows 'Revisi diajukan' with its type and reason", async () => {
        const item = await show("Revisi diajukan", { type: "REVISION_REQUESTED", reason: "Harga naik", changes: [at("type", "AMEND"), at("revision_slug", "rev-1")] });
        expect(item.textContent).toContain("Jenis: Revisi");
        expect(within(item).getByText("Alasan perubahan")).toBeDefined();
        expect(within(item).getByText("Harga naik")).toBeDefined();
        expect(item.textContent).not.toContain("rev-1");
    });

    test.each([
        ["REVISION_RETURNED", "Revisi dikembalikan"],
        ["REVISION_WITHDRAWN", "Revisi ditarik"],
    ] as const)("%s shows '%s' with its reason", async (type, title) => {
        const item = await show(title, { type, reason: "Qty salah" });
        expect(within(item).getByText("Alasan perubahan")).toBeDefined();
        expect(within(item).getByText("Qty salah")).toBeDefined();
    });

    test("SPLIT_APPLIED names the number of PO B, SPLIT_CREATED the number of PO A", async () => {
        const applied = await show("PO dipisah ke PO/RM/2027/01/001-B", {
            type: "SPLIT_APPLIED", reason: "Pisah kiriman",
            changes: [at("split_to", JSON.stringify({ po_id: "1", slug: "po-b", po_number: "PO/RM/2027/01/001-B" })), at("revision_no", 1)],
        });
        expect(within(applied).getByText("Alasan perubahan")).toBeDefined();
        expect(within(applied).getByText("Pisah kiriman")).toBeDefined();
        expect(applied.textContent).not.toContain("po-b");
    });

    test("SPLIT_CREATED shows 'Dibuat dari split <nomor PO A>'", async () => {
        const created = await show("Dibuat dari split PO/RM/2027/01/001-A", {
            type: "SPLIT_CREATED", changes: [at("split_from", JSON.stringify({ po_id: "2", slug: "po-a", po_number: "PO/RM/2027/01/001-A" }))],
        });
        expect(within(created).queryByRole("button")).toBeNull();
    });

    test("WORK_ORDERS_RETURNED shows the WO ids, quantities, and the reason", async () => {
        const item = await show("WO dikembalikan ke PPIC", {
            type: "WORK_ORDERS_RETURNED", reason: "Qty berubah",
            changes: [at("work_orders", JSON.stringify([{ work_order_id: 1, quantity: "100.0000" }, { work_order_id: 3, quantity: "30.0000" }]))],
        });
        expect(item.textContent).toContain("WO 1: 100, WO 3: 30");
        expect(within(item).getByText("Alasan perubahan")).toBeDefined();
        expect(within(item).getByText("Qty berubah")).toBeDefined();
    });

    test("AC26: DRAFT_ADJUSTED shows '<item>: <before> → <after>', the source, and the unit reason", async () => {
        const item = await show("Disesuaikan oleh revisi Rekomendasi", {
            type: "DRAFT_ADJUSTED", reason: "Revisi Recommendation RM Lokal Jan 2027",
            changes: [at("ordered_qty", "20.0000", { before: "50.0000", line_slug: "poi-5" }), at("source", "RECOMMENDATION_REVISION")],
        }, { "poi-5": "RM-005 · Botol" });
        expectField("RM-005 · Botol", "50", "20");
        expect(item.textContent).not.toContain("Jumlah");
        expect(item.textContent).toContain("Sumber: Revisi Recommendation");
        expect(within(item).getByText("Alasan perubahan")).toBeDefined();
        expect(within(item).getByText("Revisi Recommendation RM Lokal Jan 2027")).toBeDefined();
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
