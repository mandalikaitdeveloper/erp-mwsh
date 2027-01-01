/** @vitest-environment jsdom */
// draft-move-panel T16 (ui.md → Panel "Gabung Draft"; BR14, AC16, AC17) with the PU2 rules of the old page (PU2 ui.md U6, U13; BR7 to BR9, BR13, BR20, BR22 to BR24).
// The test mocks the services below the hooks (FQ03): the detail and list reads, the preview, and the router blocker.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { createStore, Provider } from "jotai";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { PoActionBlockerDTO } from "@erp/shared/purchase/po/po-action.schema";
import type { ResponseMergePreviewDTO } from "@erp/shared/purchase/po/merge/merge.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import type { ResponseMergeDTO } from "@erp/shared/purchase/po/merge/merge.schema";
import { WO_SINGLE_APPROVAL_FIELDS, buildItemLine } from "../fixtures";

const detailMock = vi.fn();
const listMock = vi.fn();
const previewMock = vi.fn();
const mergeMock = vi.fn();
const mergedMock = vi.fn();
const refreshMock = vi.fn();

vi.mock("@/features/purchase/po/po.service", () => ({
    detail: (...args: unknown[]) => detailMock(...args),
    list: (...args: unknown[]) => listMock(...args),
}));
vi.mock("@/features/purchase/po/merge/merge.service", () => ({
    previewMerge: (...args: unknown[]) => previewMock(...args),
    mergeDrafts: (...args: unknown[]) => mergeMock(...args),
}));
vi.mock("@tanstack/react-router", () => ({ useBlocker: () => ({ status: "idle" }) }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: () => true, hasAny: () => true, hasAll: () => true, isSuperAdmin: false, perms: [] }),
}));

import { MergePanel } from "@/features/purchase/po/merge/components/merge-panel";

// jsdom has neither: cmdk (the picker list) reads both.
class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal("ResizeObserver", ResizeObserverMock);
Element.prototype.scrollIntoView = () => undefined;

const DATE = new Date("2026-12-01T00:00:00.000Z");
const draft = (slug: string, overrides: Partial<ResponsePurchaseOrderDTO> = {}): ResponsePurchaseOrderDTO => ({
    ...WO_SINGLE_APPROVAL_FIELDS,
    slug, po_number: null,
    supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    category: "LOCAL", source: "FORECAST_WORK_ORDER", status: "DRAFT", currency: "IDR",
    exchange_rate: 1, exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: false,
    version: 3, po_date: DATE, expected_delivery_date: null, notes: null,
    total_amount: 1000, total_amount_idr: 1000, supplier_payable_amount: 1000, supplier_payable_amount_idr: 1000,
    subtotal_amount: 1000, subtotal_amount_idr: 1000, payment_status: "UNPAID",
    ordered_by: null, ordered_at: null, cancelled_by: null, cancelled_at: null,
    created_by: "a@test.local", updated_by: "a@test.local", created_at: DATE, updated_at: DATE,
    item_count: 1, ordered_qty: 0, net_received_qty: 0, missing_qty: 0, cancelled_qty: 0, open_qty: 0,
    items: [], receipts: [], timeline: [],
    ...overrides,
});

const POS = new Map<string, ResponsePurchaseOrderDTO>();
const seed = (...pos: ResponsePurchaseOrderDTO[]) => { for (const po of pos) POS.set(po.slug, po); };

const row = (slug: string, label: string, summary: "PRIORITY" | "NON_PRIORITY" | "MIXED", total: number, wo: number, period = { year: 2026, month: 12 }) => ({
    slug, label, version: 3, priority_summary: summary, item_count: 1, total_amount: total, periods: [period], work_order_ids: [wo],
});
const line = (item: string, qty: number, origin: string, wo: number, priority: "PRIORITY" | "NON_PRIORITY") => ({
    item_name: item, unit: "pcs", ordered_qty: qty, allocated_qty: qty, manual_qty: 0, origin_slugs: [origin], work_order_ids: [wo], priority,
});
const AC15: ResponseMergePreviewDTO = {
    drafts: [
        row("po-1", "DPO-001", "PRIORITY", 1_500_000, 501),
        row("po-2", "DPO-002", "NON_PRIORITY", 1_000_000, 502),
        row("po-3", "DPO-003", "NON_PRIORITY", 600_000, 503),
    ],
    differences: [],
    result: {
        lines: [line("Botol", 1000, "po-1", 501, "PRIORITY"), line("Tutup Botol", 2000, "po-2", 502, "NON_PRIORITY"), line("Label", 3000, "po-3", 503, "NON_PRIORITY")],
        total_amount: 3_100_000, supplier_payable_amount: 3_100_000, payment_terms: [], priority_summary: "MIXED", periods: [{ year: 2026, month: 12 }],
    },
    blockers: [],
};
const blocker = (cause: PoActionBlockerDTO["cause"], action: PoActionBlockerDTO["action"], owners: PoActionBlockerDTO["owners"] = ["PURCHASE_STAFF"], details: PoActionBlockerDTO["details"] = null): PoActionBlockerDTO => ({
    cause, owners, action, item_slugs: [], details,
});

let client: QueryClient;
let store: ReturnType<typeof createStore>;
/** A screen with the button that opens the panel, as the list and the detail do. */
function Screen({ slugs }: { slugs: string[] }) {
    const [opener, setOpener] = useState<HTMLElement | null>(null);
    return (
        <>
            <button type="button" onClick={(event) => setOpener(event.currentTarget)}>Buka panel</button>
            {opener && <MergePanel slugs={slugs} opener={opener} onClose={() => setOpener(null)} onMerged={mergedMock} onRefreshResult={refreshMock} />}
        </>
    );
}
function renderPanel(slugs: string[]) {
    store = createStore();
    const view = render(<Provider store={store}><QueryClientProvider client={client}><Screen slugs={slugs} /></QueryClientProvider></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Buka panel" }));
    return view;
}
const panel = () => screen.queryByRole("dialog", { name: "Gabung Draft" });
const confirmDialog = () => screen.findByRole("dialog", { name: /^Gabungkan \d+ draft ke/ });
const lastPreview = (): unknown => previewMock.mock.calls.at(-1)?.[0];
/** The preview settles the input for 300 ms, so the table of the new selection comes after it. */
const previewed = async (slugs: string[], main: string) => await waitFor(() => expect(lastPreview()).toEqual({ drafts: slugs.map((slug) => ({ slug, expected_version: 3 })), main_slug: main }));
const respond = (preview: ResponseMergePreviewDTO) => previewMock.mockResolvedValue(preview);

beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    for (const mock of [detailMock, listMock, previewMock, mergeMock, mergedMock, refreshMock]) mock.mockReset();
    POS.clear();
    detailMock.mockImplementation(async (slug: string) => {
        const po = POS.get(slug);
        if (po === undefined) throw new ApiClientError(404, "NOT_FOUND", { success: false, code: "NOT_FOUND" });
        return po;
    });
    listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25 });
    seed(draft("po-1"), draft("po-2"), draft("po-3"));
    respond(AC15);
});
afterEach(() => cleanup());

describe("AC15 the draft table and the summary (BR9)", () => {
    test("shows the three drafts with Priority badge, RM count, total, period, and WO, and the summary", async () => {
        renderPanel(["po-1", "po-2", "po-3"]);
        const table = await screen.findByRole("table", { name: "Draft yang digabung" });
        const rows = within(table).getAllByRole("row").slice(1);
        expect(rows).toHaveLength(3);
        expect(within(rows[0]!).getByText("DPO-001")).toBeTruthy();
        expect(within(rows[0]!).getByText("Priority")).toBeTruthy();
        expect(within(rows[0]!).getByText("Rp1.500.000")).toBeTruthy();
        expect(within(rows[0]!).getByText("Desember 2026")).toBeTruthy();
        expect(within(rows[0]!).getByText("501")).toBeTruthy();
        expect(within(rows[1]!).getByText("Non-Priority")).toBeTruthy();
        expect(within(rows[1]!).getByText("502")).toBeTruthy();
        expect(within(rows[2]!).getByText("503")).toBeTruthy();
        expect(within(rows[2]!).getByText("Rp600.000")).toBeTruthy();
        expect(screen.getByLabelText("Ringkasan").textContent).toBe("3 draft · 3 RM · Rp3.100.000 · Mixed Priority");
    });

    test("BR9: the preview gets every draft with its version and the main draft, and nothing is written", async () => {
        renderPanel(["po-1", "po-2", "po-3"]);
        await screen.findByRole("table", { name: "Draft yang digabung" });
        expect(previewMock.mock.calls).toEqual([[{
            drafts: [{ slug: "po-1", expected_version: 3 }, { slug: "po-2", expected_version: 3 }, { slug: "po-3", expected_version: 3 }],
            main_slug: "po-1",
        }]]);
        expect(mergeMock).not.toHaveBeenCalled();
    });

    test("the result table shows RM, unit, quantity, origin draft, WO, and Priority", async () => {
        renderPanel(["po-1", "po-2", "po-3"]);
        const result = await screen.findByRole("table", { name: "Hasil penggabungan" });
        const second = within(result).getAllByRole("row")[2]!;
        expect(within(second).getByText("Tutup Botol")).toBeTruthy();
        expect(within(second).getByText("pcs")).toBeTruthy();
        expect(within(second).getByText("2.000")).toBeTruthy();
        expect(within(second).getByText("DPO-002")).toBeTruthy();
        expect(within(second).getByText("502")).toBeTruthy();
        expect(within(second).getByText("Non-Priority")).toBeTruthy();
    });

    test("AC16, AC17: the first draft is the main draft, and another choice previews again and keeps the reason", async () => {
        renderPanel(["po-1", "po-2", "po-3"]);
        const table = await screen.findByRole("table", { name: "Draft yang digabung" });
        expect(screen.getByText("Supplier A · IDR")).toBeTruthy();
        expect(within(table).getByRole("radio", { name: "Draft utama DPO-001" }).getAttribute("aria-checked")).toBe("true");
        fireEvent.change(screen.getByLabelText("Alasan (opsional)"), { target: { value: "Satu supplier" } });
        fireEvent.click(within(table).getByRole("radio", { name: "Draft utama DPO-003" }));
        await previewed(["po-1", "po-2", "po-3"], "po-3");
        expect((await screen.findByRole("radio", { name: "Draft utama DPO-003" })).getAttribute("aria-checked")).toBe("true");
        expect((screen.getByLabelText("Alasan (opsional)") as HTMLTextAreaElement).value).toBe("Satu supplier");
    });
});

describe("Keluarkan keeps at least two rows (ui.md Elements)", () => {
    test("removes one draft from the selection, and the main draft stays", async () => {
        renderPanel(["po-1", "po-2", "po-3"]);
        const table = await screen.findByRole("table", { name: "Draft yang digabung" });
        fireEvent.click(within(table).getByRole("button", { name: "Keluarkan DPO-003" }));
        await previewed(["po-1", "po-2"], "po-1");
    });

    test("removing the main draft moves the main draft to the first draft that stays", async () => {
        renderPanel(["po-1", "po-2", "po-3"]);
        const table = await screen.findByRole("table", { name: "Draft yang digabung" });
        fireEvent.click(within(table).getByRole("button", { name: "Keluarkan DPO-001" }));
        await previewed(["po-2", "po-3"], "po-2");
    });

    test("two rows leave no Keluarkan action", async () => {
        respond({ ...AC15, drafts: AC15.drafts.slice(0, 2) });
        renderPanel(["po-1", "po-2"]);
        const table = await screen.findByRole("table", { name: "Draft yang digabung" });
        for (const button of within(table).getAllByRole("button", { name: /^Keluarkan/ })) expect((button as HTMLButtonElement).disabled).toBe(true);
    });
});

describe("the draft picker (U13, BR7)", () => {
    test("reads tab=draft and the supplier of the main draft, and shows another currency disabled", async () => {
        seed(draft("po-4"), draft("po-5", { currency: "USD" }));
        listMock.mockResolvedValue({ items: [draft("po-4"), draft("po-5", { currency: "USD" })], total: 2, page: 1, take: 25 });
        renderPanel(["po-1", "po-2"]);
        await screen.findByRole("table", { name: "Draft yang digabung" });
        fireEvent.click(screen.getByRole("combobox", { name: "Tambah draft" }));
        const usd = await screen.findByRole("option", { name: /Draft po-5/ });
        expect(usd.getAttribute("aria-disabled")).toBe("true");
        expect(within(usd).getByText("Currency berbeda")).toBeTruthy();
        expect(screen.getByRole("option", { name: /Draft po-4/ }).getAttribute("aria-disabled")).not.toBe("true");
        expect(listMock).toHaveBeenCalledWith(expect.objectContaining({ tab: "draft", supplier_slug: "sup-a", take: 25 }));
    });

    test("choosing a draft adds it to the selection and keeps the main draft", async () => {
        listMock.mockResolvedValue({ items: [draft("po-4")], total: 1, page: 1, take: 25 });
        seed(draft("po-4"));
        renderPanel(["po-2", "po-1"]);
        await screen.findByRole("table", { name: "Draft yang digabung" });
        fireEvent.click(screen.getByRole("combobox", { name: "Tambah draft" }));
        fireEvent.click(await screen.findByRole("option", { name: /Draft po-4/ }));
        await previewed(["po-2", "po-1", "po-4"], "po-2");
    });

    test("a draft that is already a row is not an option", async () => {
        listMock.mockResolvedValue({ items: [draft("po-1"), draft("po-4")], total: 2, page: 1, take: 25 });
        renderPanel(["po-1", "po-2"]);
        await screen.findByRole("table", { name: "Draft yang digabung" });
        fireEvent.click(screen.getByRole("combobox", { name: "Tambah draft" }));
        await screen.findByRole("option", { name: /Draft po-4/ });
        expect(screen.queryByRole("option", { name: /Draft po-1/ })).toBeNull();
    });

    test("at 10 rows the picker stops with the reason", async () => {
        const slugs = Array.from({ length: 10 }, (_, index) => `po-${index + 1}`);
        seed(...slugs.map((slug) => draft(slug)));
        respond({ ...AC15, drafts: slugs.map((slug, index) => row(slug, `DPO-${index + 1}`, "NON_PRIORITY", 1000, 500 + index)) });
        renderPanel(slugs);
        await screen.findByRole("table", { name: "Draft yang digabung" });
        expect((screen.getByRole("combobox", { name: "Tambah draft" }) as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByText("Maksimal 10 draft")).toBeTruthy();
    });
});

describe("the differences and the result (BR8, AC32, AC34, AC37)", () => {
    const AC32: ResponseMergePreviewDTO = {
        ...AC15,
        drafts: [row("po-1", "DPO-001", "PRIORITY", 150_000, 501), row("po-2", "DPO-002", "NON_PRIORITY", 1_000_000, 502)],
        differences: [
            { field: "expected_delivery_date", line_slug: null, values: [{ slug: "po-1", value: "2027-01-10" }, { slug: "po-2", value: "2027-01-20" }], result: "2027-01-10" },
            { field: "charges", line_slug: null, values: [{ slug: "po-1", value: null }, { slug: "po-2", value: 50_000 }], result: null },
        ],
        result: {
            lines: [line("Botol", 1000, "po-1", 501, "PRIORITY"), line("Tutup Botol", 2000, "po-2", 502, "NON_PRIORITY")],
            total_amount: 2_500_000, supplier_payable_amount: 2_600_000,
            payment_terms: [
                { percent_of_total: 30, due_date: new Date("2027-01-10T00:00:00.000Z"), amount: 780_000 },
                { percent_of_total: 70, due_date: new Date("2027-02-10T00:00:00.000Z"), amount: 1_820_000 },
            ],
            priority_summary: "MIXED", periods: [{ year: 2026, month: 12 }],
        },
    };

    test("AC32: the ETA of both drafts and the discount that is not carried", async () => {
        respond(AC32);
        renderPanel(["po-1", "po-2"]);
        const region = await screen.findByLabelText("Perbedaan");
        const eta = within(region).getByText(/ETA/).closest("li")!;
        expect(eta.textContent).toContain("10 Jan 2027 (DPO-001)");
        expect(eta.textContent).toContain("20 Jan 2027 (DPO-002)");
        expect(eta.textContent).toContain("→ 10 Jan 2027");
        const discount = within(region).getByText(/Biaya dan diskon/).closest("li")!;
        expect(discount.textContent).toContain("Rp50.000 (DPO-002)");
        expect(discount.textContent).toContain("→ tidak dibawa");
    });

    test("AC32: the result shows the supplier payable and the terms", async () => {
        respond(AC32);
        renderPanel(["po-1", "po-2"]);
        const summary = await screen.findByLabelText("Ringkasan");
        expect(summary.textContent).toContain("Termin 30% Rp780.000, 70% Rp1.820.000");
        expect(screen.getByText("Rp2.600.000")).toBeTruthy();
    });

    test("AC34: the result shows every period of its lines", async () => {
        respond({ ...AC32, differences: [], result: { ...AC32.result!, periods: [{ year: 2026, month: 12 }, { year: 2027, month: 1 }] } });
        renderPanel(["po-1", "po-2"]);
        expect(await screen.findByText("Desember 2026, Januari 2027")).toBeTruthy();
    });

    test("AC37: the price and the Priority difference of the joined line, with the item name of the main draft line", async () => {
        seed(draft("po-1", { items: [buildItemLine({ slug: "line-botol", name: "Botol 30 ml", qty: 1000, price: 1500 })] }));
        respond({
            ...AC32,
            differences: [
                { field: "unit_price", line_slug: "line-botol", values: [{ slug: "po-1", value: 1500 }, { slug: "po-2", value: 1450 }], result: 1450 },
                { field: "manual_priority", line_slug: "line-botol", values: [{ slug: "po-1", value: "PRIORITY" }, { slug: "po-2", value: "NON_PRIORITY" }], result: "NON_PRIORITY" },
            ],
        });
        renderPanel(["po-1", "po-2"]);
        const region = await screen.findByLabelText("Perbedaan");
        const price = within(region).getByText(/Harga satuan/).closest("li")!;
        expect(price.textContent).toContain("Botol 30 ml");
        expect(price.textContent).not.toContain("line-botol");
        expect(price.textContent).toContain("Rp1.500 (DPO-001)");
        expect(price.textContent).toContain("Rp1.450 (DPO-002)");
        expect(price.textContent).toContain("→ Rp1.450");
        const priority = within(region).getByText(/Priority baris/).closest("li")!;
        expect(priority.textContent).toContain("Botol 30 ml");
        expect(priority.textContent).toContain("Priority (DPO-001)");
        expect(priority.textContent).toContain("→ Non-Priority");
    });

    test("T45 follow-up: the header fields of the ARC table, with their texts", async () => {
        respond({
            ...AC32,
            differences: [
                { field: "exchange_rate", line_slug: null, values: [{ slug: "po-1", value: 16000 }, { slug: "po-2", value: 16100 }], result: 16000 },
                { field: "po_date", line_slug: null, values: [{ slug: "po-1", value: "2026-12-01" }, { slug: "po-2", value: "2026-12-05" }], result: "2026-12-01" },
                { field: "payment_terms", line_slug: null, values: [{ slug: "po-1", value: "30% 2027-01-10" }, { slug: "po-2", value: "100% 2027-01-20" }], result: "30% 2027-01-10" },
                { field: "vat", line_slug: null, values: [{ slug: "po-1", value: true }, { slug: "po-2", value: false }], result: true },
                { field: "notes", line_slug: null, values: [{ slug: "po-1", value: "A" }, { slug: "po-2", value: null }], result: "A" },
            ],
        });
        renderPanel(["po-1", "po-2"]);
        const region = await screen.findByLabelText("Perbedaan");
        expect(within(region).getByText(/Kurs/).closest("li")!.textContent).toContain("→ 16.000");
        expect(within(region).getByText(/Tanggal PO/).closest("li")!.textContent).toContain("→ 1 Des 2026");
        expect(within(region).getByText(/Termin pembayaran/).closest("li")!.textContent).toContain("100% 2027-01-20 (DPO-002)");
        expect(within(region).getByText(/PPN/).closest("li")!.textContent).toContain("Ya (DPO-001) / Tidak (DPO-002)");
        expect(within(region).getByText(/Catatan/).closest("li")!.textContent).not.toContain("(DPO-002)");
    });

    test("T45 follow-up: a field that the ARC table does not list shows its raw name", async () => {
        respond({ ...AC32, differences: [{ field: "discount", line_slug: null, values: [{ slug: "po-1", value: 1 }, { slug: "po-2", value: 2 }], result: 1 }] });
        renderPanel(["po-1", "po-2"]);
        const region = await screen.findByLabelText("Perbedaan");
        expect(within(region).getByText("discount")).toBeTruthy();
    });
});

describe("the blocker strip (BR20) and the Gabungkan action", () => {
    const blocked = (blockers: PoActionBlockerDTO[]): ResponseMergePreviewDTO => ({ ...AC15, result: null, blockers });
    const gabungkan = () => screen.getByRole("button", { name: "Gabungkan" }) as HTMLButtonElement;

    test("no cause leaves Gabungkan enabled", async () => {
        renderPanel(["po-1", "po-2", "po-3"]);
        await screen.findByRole("table", { name: "Draft yang digabung" });
        await waitFor(() => expect(gabungkan().disabled).toBe(false));
    });

    test("AC11: the currency cause names each draft and its currency, and disables Gabungkan", async () => {
        seed(draft("po-5", { currency: "USD" }));
        respond({ ...blocked([blocker("CURRENCY_MISMATCH", "PICK_SAME_CURRENCY")]), drafts: [row("po-1", "DPO-001", "PRIORITY", 1, 501), row("po-5", "DPO-005", "NON_PRIORITY", 1, 505)] });
        renderPanel(["po-1", "po-5"]);
        expect(await screen.findByText("Draft PO tidak dapat digabung")).toBeTruthy();
        expect(screen.getByText("DPO-001 menggunakan currency IDR")).toBeTruthy();
        expect(screen.getByText("DPO-005 menggunakan currency USD")).toBeTruthy();
        expect(gabungkan().disabled).toBe(true);
    });

    test("AC12: the supplier cause with its owner", async () => {
        respond(blocked([blocker("INCOMPATIBLE_SUPPLIER", "PICK_SAME_SUPPLIER")]));
        renderPanel(["po-1", "po-2", "po-3"]);
        expect(await screen.findByText("Incompatible Supplier")).toBeTruthy();
        expect(screen.getByText(/Pemilik: Staff Purchase\. Aksi: Pilih draft dari satu supplier\./)).toBeTruthy();
        expect(gabungkan().disabled).toBe(true);
    });

    test("AC14: the line limit with the count of the result", async () => {
        respond(blocked([blocker("RESULT_OVER_LIMIT", "REDUCE_DRAFTS", ["PURCHASE_STAFF"], { line_count: 105 })]));
        renderPanel(["po-1", "po-2", "po-3"]);
        expect(await screen.findByText("Hasil lebih dari 100 baris (105)")).toBeTruthy();
    });

    test("AC35: the month cause with the item, both months, the PPIC text, and both owners", async () => {
        respond(blocked([blocker("SAME_ITEM_OTHER_MONTH_WO", "PPIC_REVISION", ["PURCHASE_STAFF", "PPIC"], { item_name: "Botol 30 ml", periods: [{ year: 2026, month: 12 }, { year: 2027, month: 1 }] })]));
        renderPanel(["po-1", "po-2", "po-3"]);
        expect(await screen.findByText("RM sama dari WO bulan berbeda: Botol 30 ml (Desember 2026, Januari 2027)")).toBeTruthy();
        expect(screen.getByText(/Pemilik: Staff Purchase dan PPIC\. Aksi: Penggabungan kebutuhan ke bulan berikutnya diputuskan PPIC melalui revisi Rekomendasi\./)).toBeTruthy();
    });

    test("AC36: the same RM of another WO of one month", async () => {
        respond(blocked([blocker("SAME_ITEM_OTHER_WO", "SPLIT_PER_WO", ["PURCHASE_STAFF", "PPIC"], { item_name: "Botol 30 ml" })]));
        renderPanel(["po-1", "po-2", "po-3"]);
        expect(await screen.findByText("RM sama dari WO berbeda: Botol 30 ml")).toBeTruthy();
        expect(screen.getByText(/Pemilik: Staff Purchase dan PPIC\. Aksi: Pisahkan draft per WO\./)).toBeTruthy();
    });

    test("T45 follow-up: the ARC keys are the only keys; an old alias shows the base text", async () => {
        respond(blocked([
            blocker("RESULT_OVER_LIMIT", "REDUCE_DRAFTS", ["PURCHASE_STAFF"], { count: 105 }),
            blocker("SAME_ITEM_OTHER_WO", "SPLIT_PER_WO", ["PURCHASE_STAFF", "PPIC"], { item: "Botol 30 ml" }),
            blocker("SAME_ITEM_OTHER_MONTH_WO", "PPIC_REVISION", ["PURCHASE_STAFF", "PPIC"], { item_name: "Label", months: ["Desember 2026"] }),
        ]));
        renderPanel(["po-1", "po-2", "po-3"]);
        expect(await screen.findByText("Hasil lebih dari 100 baris")).toBeTruthy();
        expect(screen.getByText("RM sama dari WO berbeda")).toBeTruthy();
        expect(screen.getByText("RM sama dari WO bulan berbeda: Label")).toBeTruthy();
    });

    test("T45 follow-up: the currency causes of the drafts show as one cause with one line per draft", async () => {
        respond({
            ...blocked([
                blocker("CURRENCY_MISMATCH", "PICK_SAME_CURRENCY", ["PURCHASE_STAFF"], { draft_slug: "po-1", draft_label: "DPO-001", currency: "IDR" }),
                blocker("CURRENCY_MISMATCH", "PICK_SAME_CURRENCY", ["PURCHASE_STAFF"], { draft_slug: "po-5", draft_label: "DPO-005", currency: "USD" }),
            ]),
            drafts: [row("po-1", "DPO-001", "PRIORITY", 1, 501), row("po-5", "DPO-005", "NON_PRIORITY", 1, 505)],
        });
        renderPanel(["po-1", "po-2"]);
        expect(await screen.findByText("DPO-001 menggunakan currency IDR")).toBeTruthy();
        expect(screen.getByText("DPO-005 menggunakan currency USD")).toBeTruthy();
        expect(screen.getAllByText("Draft PO tidak dapat digabung")).toHaveLength(1);
    });

    test("T45 follow-up: the paid term and the legacy line name the draft label of the details", async () => {
        respond(blocked([
            blocker("PAID_TERM", "REMOVE_DRAFT_FROM_SELECTION", ["PURCHASE_STAFF"], { draft_slug: "po-2", draft_label: "DPO-002" }),
            blocker("LEGACY_LINE", "REMOVE_DRAFT_FROM_SELECTION", ["PURCHASE_STAFF"], { draft_slug: "po-3", draft_label: "DPO-003" }),
        ]));
        renderPanel(["po-1", "po-2", "po-3"]);
        expect(await screen.findByText("Draft memiliki termin yang sudah dibayar: DPO-002")).toBeTruthy();
        expect(screen.getByText("Draft memiliki baris RM lama: DPO-003")).toBeTruthy();
    });

    test("every cause shows at once", async () => {
        respond(blocked([blocker("INCOMPATIBLE_SUPPLIER", "PICK_SAME_SUPPLIER"), blocker("RESULT_OVER_LIMIT", "REDUCE_DRAFTS", ["PURCHASE_STAFF"], { line_count: 105 })]));
        renderPanel(["po-1", "po-2", "po-3"]);
        expect(await screen.findByText("Incompatible Supplier")).toBeTruthy();
        expect(screen.getByText("Hasil lebih dari 100 baris (105)")).toBeTruthy();
    });

    test("the reason field keeps its text while the preview reloads", async () => {
        renderPanel(["po-1", "po-2", "po-3"]);
        await screen.findByRole("table", { name: "Draft yang digabung" });
        const reason = screen.getByLabelText("Alasan (opsional)") as HTMLTextAreaElement;
        fireEvent.change(reason, { target: { value: "Satu supplier" } });
        expect(reason.value).toBe("Satu supplier");
        expect(reason.maxLength).toBe(500);
    });
});

describe("the states of the selection", () => {
    test("a slug that the read does not return shows the count, and the rest still previews", async () => {
        renderPanel(["po-1", "po-2", "po-404"]);
        expect(await screen.findByText("1 draft tidak ditemukan atau bukan draft")).toBeTruthy();
        await waitFor(() => expect(previewMock).toHaveBeenCalled());
        expect(previewMock.mock.calls[0]![0]).toEqual({ drafts: [{ slug: "po-1", expected_version: 3 }, { slug: "po-2", expected_version: 3 }], main_slug: "po-1" });
    });

    test("a slug that is no draft counts as not found", async () => {
        seed(draft("po-9", { status: "ORDERED" }));
        renderPanel(["po-1", "po-2", "po-9"]);
        expect(await screen.findByText("1 draft tidak ditemukan atau bukan draft")).toBeTruthy();
    });

    test("AC16: from one draft the panel shows the empty text and the picker, and sends no preview", async () => {
        renderPanel(["po-1"]);
        expect(await screen.findByText("Pilih minimal 2 draft untuk digabung")).toBeTruthy();
        expect(screen.getByRole("combobox", { name: "Tambah draft" })).toBeTruthy();
        expect(previewMock).not.toHaveBeenCalled();
        expect(screen.queryByRole("table", { name: "Draft yang digabung" })).toBeNull();
    });
});

// T46: the confirmation and the write (BR8, BR17, BR18; AC10, AC26, AC28).
describe("Gabungkan: confirm and submit", () => {
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
    const MERGED: ResponseMergeDTO = {
        main: { slug: "po-1", version: 4, line_count: 3 },
        removed: [{ slug: "po-2", po_label: "DPO-002" }, { slug: "po-3", po_label: "DPO-003" }],
        replayed: false,
    };
    const rejection = (status: number, code: string, message: string, details?: unknown) =>
        new ApiClientError(status, message, { success: false, code, ...(details === undefined ? {} : { details }) });
    const lost = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));
    const keyOf = (call: number): unknown => (mergeMock.mock.calls[call]?.[0] as { idempotency_key?: string } | undefined)?.idempotency_key;

    async function openDialog() {
        renderPanel(["po-1", "po-2", "po-3"]);
        await screen.findByRole("table", { name: "Draft yang digabung" });
        await waitFor(() => expect((screen.getByRole("button", { name: "Gabungkan" }) as HTMLButtonElement).disabled).toBe(false));
        fireEvent.change(screen.getByLabelText("Alasan (opsional)"), { target: { value: "Satu supplier" } });
        fireEvent.click(screen.getByRole("button", { name: "Gabungkan" }));
        return await confirmDialog();
    }
    const confirm = (dialog: HTMLElement) => fireEvent.click(within(dialog).getByRole("button", { name: "Gabungkan" }));

    test("AC10: the dialog names the count, the main draft, and the removed drafts, and nothing is sent yet", async () => {
        const dialog = await openDialog();
        expect(within(dialog).getByRole("heading", { name: "Gabungkan 3 draft ke DPO-001?" })).toBeTruthy();
        expect(within(dialog).getByText(/DPO-002 dan DPO-003 dihapus dan tercatat di Draft Logs dengan catatan "Digabung ke DPO-001"/)).toBeTruthy();
        expect(mergeMock).not.toHaveBeenCalled();
    });

    test("the dialog follows the main draft of the panel", async () => {
        renderPanel(["po-3", "po-1", "po-2"]);
        await screen.findByRole("table", { name: "Draft yang digabung" });
        await waitFor(() => expect((screen.getByRole("button", { name: "Gabungkan" }) as HTMLButtonElement).disabled).toBe(false));
        fireEvent.click(screen.getByRole("button", { name: "Gabungkan" }));
        const dialog = await confirmDialog();
        expect(within(dialog).getByRole("heading", { name: "Gabungkan 3 draft ke DPO-003?" })).toBeTruthy();
    });

    test("AC10: Gabungkan sends every draft with its version, the main draft, the reason, and one key; it shows Menggabungkan... while it runs", async () => {
        let finish: (value: ResponseMergeDTO) => void = () => undefined;
        mergeMock.mockReturnValue(new Promise<ResponseMergeDTO>((resolve) => { finish = resolve; }));
        const dialog = await openDialog();
        confirm(dialog);
        const busy = await within(dialog).findByRole("button", { name: "Menggabungkan..." });
        expect((busy as HTMLButtonElement).disabled).toBe(true);
        expect(mergeMock).toHaveBeenCalledTimes(1);
        expect(mergeMock.mock.calls[0]![0]).toEqual({
            drafts: [{ slug: "po-1", expected_version: 3 }, { slug: "po-2", expected_version: 3 }, { slug: "po-3", expected_version: 3 }],
            main_slug: "po-1",
            reason: "Satu supplier",
            idempotency_key: expect.stringMatching(UUID),
        });
        finish(MERGED);
        await waitFor(() => expect(panel()).toBeNull());
    });

    test("an empty reason is sent as null", async () => {
        mergeMock.mockResolvedValue(MERGED);
        renderPanel(["po-1", "po-2", "po-3"]);
        await screen.findByRole("table", { name: "Draft yang digabung" });
        await waitFor(() => expect((screen.getByRole("button", { name: "Gabungkan" }) as HTMLButtonElement).disabled).toBe(false));
        fireEvent.click(screen.getByRole("button", { name: "Gabungkan" }));
        confirm(await confirmDialog());
        await waitFor(() => expect(mergeMock).toHaveBeenCalled());
        expect(mergeMock.mock.calls[0]![0]).toMatchObject({ reason: null });
    });

    test("success closes the panel, tells the opener which drafts are gone, and shows the toast (U12)", async () => {
        mergeMock.mockResolvedValue(MERGED);
        confirm(await openDialog());
        await waitFor(() => expect(mergedMock).toHaveBeenCalledWith(MERGED));
        await waitFor(() => expect(panel()).toBeNull());
        await waitFor(() => expect(refreshMock).toHaveBeenCalledWith(true));
        expect(store.get(notificationAtom).message).toBe("3 draft digabung ke DPO-001");
    });

    test("AC26: a stale answer shows the panel Alert with Muat Ulang, keeps the reason, and Muat Ulang reads the drafts again", async () => {
        mergeMock.mockRejectedValue(rejection(409, "STALE_PURCHASE_ORDER_VERSION", "Versi berubah"));
        confirm(await openDialog());
        const text = await screen.findByText("Draft sudah diubah orang lain. Muat ulang untuk melihat versi terbaru.");
        expect(screen.queryByRole("dialog", { name: /^Gabungkan/ })).toBeNull();
        expect(panel()).not.toBeNull();
        expect((screen.getByLabelText("Alasan (opsional)") as HTMLTextAreaElement).value).toBe("Satu supplier");
        // DS-M01, L553: beside "Gabungkan", also when the panel is scrolled.
        expect(text.closest("[data-slot=dialog-footer]")).not.toBeNull();
        const reads = detailMock.mock.calls.length;
        fireEvent.click(within(text.closest("[role=alert]") as HTMLElement).getByRole("button", { name: "Muat Ulang" }));
        await waitFor(() => expect(detailMock.mock.calls.length).toBeGreaterThan(reads));
        await waitFor(() => expect(screen.queryByText("Draft sudah diubah orang lain. Muat ulang untuk melihat versi terbaru.")).toBeNull());
        expect(mergedMock).not.toHaveBeenCalled();
    });

    test("409 RECOMMENDATION_ALLOCATION_LOCKED shows its message in the panel Alert, and an unchanged retry keeps the key", async () => {
        mergeMock.mockRejectedValueOnce(rejection(409, "RECOMMENDATION_ALLOCATION_LOCKED", "Alokasi Rekomendasi sedang dikunci"));
        confirm(await openDialog());
        expect(await screen.findByText("Alokasi Rekomendasi sedang dikunci")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Muat Ulang" })).toBeNull();
        expect((screen.getByLabelText("Alasan (opsional)") as HTMLTextAreaElement).value).toBe("Satu supplier");
        mergeMock.mockResolvedValueOnce(MERGED);
        fireEvent.click(screen.getByRole("button", { name: "Gabungkan" }));
        confirm(await confirmDialog());
        await waitFor(() => expect(mergeMock).toHaveBeenCalledTimes(2));
        expect(keyOf(1)).toBe(keyOf(0));
    });

    test("422 PO_ACTION_BLOCKED shows the blocker strip of the answer", async () => {
        mergeMock.mockRejectedValue(rejection(422, "PO_ACTION_BLOCKED", "Penggabungan diblokir", { blockers: [blocker("INCOMPATIBLE_SUPPLIER", "PICK_SAME_SUPPLIER")] }));
        confirm(await openDialog());
        expect(await screen.findByText("Incompatible Supplier")).toBeTruthy();
        expect(screen.queryByRole("dialog", { name: /^Gabungkan/ })).toBeNull();
        expect(panel()).not.toBeNull();
    });

    test("AC28: a lost answer shows the strip, and Kirim Ulang sends the same key and body", async () => {
        mergeMock.mockRejectedValueOnce(lost());
        const dialog = await openDialog();
        confirm(dialog);
        expect(await within(dialog).findByText("Status penyimpanan belum pasti")).toBeTruthy();
        expect(within(dialog).queryByRole("button", { name: "Gabungkan" })).toBeNull();
        expect((screen.getByLabelText("Alasan (opsional)", { selector: "textarea" }) as HTMLTextAreaElement).disabled).toBe(true);
        mergeMock.mockResolvedValueOnce({ ...MERGED, replayed: true });
        fireEvent.click(within(dialog).getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(mergedMock).toHaveBeenCalledTimes(1));
        expect(mergeMock).toHaveBeenCalledTimes(2);
        expect(keyOf(1)).toBe(keyOf(0));
        expect(mergeMock.mock.calls[1]![0]).toEqual(mergeMock.mock.calls[0]![0]);
        expect(store.get(notificationAtom).message).toBe("3 draft digabung ke DPO-001");
    });

    test("AC28: a resend answered with a stale version shows the panel Alert", async () => {
        mergeMock.mockRejectedValueOnce(lost());
        const dialog = await openDialog();
        confirm(dialog);
        await within(dialog).findByText("Status penyimpanan belum pasti");
        mergeMock.mockRejectedValueOnce(rejection(409, "STALE_PURCHASE_ORDER_VERSION", "Versi berubah"));
        fireEvent.click(within(dialog).getByRole("button", { name: "Kirim Ulang" }));
        expect(await screen.findByText("Draft sudah diubah orang lain. Muat ulang untuk melihat versi terbaru.")).toBeTruthy();
        expect(screen.queryByRole("dialog", { name: /^Gabungkan/ })).toBeNull();
        expect(panel()).not.toBeNull();
    });
});

describe("Gabung Draft panel: leaving (DS-O05)", () => {
    const lost = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));
    const discard = () => screen.findByRole("dialog", { name: "Buang perubahan?" });
    async function ready() {
        renderPanel(["po-1", "po-2", "po-3"]);
        await screen.findByRole("table", { name: "Draft yang digabung" });
        await waitFor(() => expect((screen.getByRole("button", { name: "Gabungkan" }) as HTMLButtonElement).disabled).toBe(false));
    }

    test("the form opens in a centered dialog, not in a side panel (BR3, user 2027-01-01)", async () => {
        await ready();
        expect(panel()?.getAttribute("data-slot")).toBe("dialog-content");
        expect(document.querySelector("[data-slot=sheet-content]")).toBeNull();
    });

    test("unchanged: Batal closes at once and the focus goes back to the opener", async () => {
        await ready();
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        await waitFor(() => expect(panel()).toBeNull());
        await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Buka panel" })));
    });

    test("changed selection with a blank reason: Batal asks Buang perubahan? (DS-M03)", async () => {
        await ready();
        fireEvent.click(screen.getByRole("button", { name: "Keluarkan DPO-003" }));
        await previewed(["po-1", "po-2"], "po-1");
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(await discard()).toBeTruthy();
    });

    test("another main draft asks too, from the X", async () => {
        await ready();
        fireEvent.click(screen.getByRole("radio", { name: "Draft utama DPO-002" }));
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        expect(await discard()).toBeTruthy();
    });

    test("changed reason: Batal asks Buang perubahan? and Buang closes", async () => {
        await ready();
        fireEvent.change(screen.getByLabelText("Alasan (opsional)"), { target: { value: "Satu supplier" } });
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        fireEvent.click(within(await discard()).getByRole("button", { name: "Buang" }));
        await waitFor(() => expect(panel()).toBeNull());
        expect(mergeMock).not.toHaveBeenCalled();
    });

    test("a failed read of a draft shows Coba Lagi in the panel and reads it again", async () => {
        let fail = true;
        detailMock.mockImplementation(async (slug: string) => {
            if (slug === "po-2" && fail) throw new ApiClientError(500, "INTERNAL", { success: false, code: "INTERNAL" });
            return POS.get(slug);
        });
        renderPanel(["po-1", "po-2"]);
        expect(await screen.findByText("Draft gagal dimuat.")).toBeTruthy();
        expect((screen.getByRole("button", { name: "Gabungkan" }) as HTMLButtonElement).disabled).toBe(true);
        fail = false;
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        expect(await screen.findByRole("table", { name: "Draft yang digabung" })).toBeTruthy();
    });

    test("uncertain: Tutup of the confirmation dialog asks Tutup tanpa memastikan status? and Batal keeps the key", async () => {
        mergeMock.mockRejectedValueOnce(lost());
        await ready();
        fireEvent.click(screen.getByRole("button", { name: "Gabungkan" }));
        const dialog = await confirmDialog();
        fireEvent.click(within(dialog).getByRole("button", { name: "Gabungkan" }));
        await within(dialog).findByText("Status penyimpanan belum pasti");
        expect(within(dialog).queryByRole("button", { name: "Batal" })).toBeNull();
        fireEvent.click(within(dialog).getByRole("button", { name: "Tutup" }));
        const asking = (await screen.findByText("Tutup tanpa memastikan status?")).closest("[role='alertdialog'], [role='dialog']") as HTMLElement;
        fireEvent.click(within(asking).getByRole("button", { name: "Batal" }));
        await waitFor(() => expect(screen.queryByText("Tutup tanpa memastikan status?")).toBeNull());
        // The key is kept: the lost attempt still shows, and Kirim Ulang resends the same request.
        expect(within(dialog).getByText("Status penyimpanan belum pasti")).toBeTruthy();
        mergeMock.mockRejectedValueOnce(lost());
        fireEvent.click(within(dialog).getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(mergeMock).toHaveBeenCalledTimes(2));
        expect(mergeMock.mock.calls[1]![0]).toEqual(mergeMock.mock.calls[0]![0]);
    });
});
