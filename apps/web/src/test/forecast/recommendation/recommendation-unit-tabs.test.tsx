// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: api.apiFetch }));

const permission = vi.hoisted(() => ({ keys: new Set<string>() }));
vi.mock("@/features/auth/use.permissions", () => {
    const has = (key: string) => permission.keys.has(key);
    return { usePermissions: () => ({ has, hasAny: (keys: string[]) => keys.some(has), hasAll: (keys: string[]) => keys.every(has) }) };
});

vi.mock("@tanstack/react-router", () => ({
    Link: ({ to, params, children, ...rest }: { to: string; params?: Record<string, string>; children: ReactNode }) => {
        const path = Object.entries(params ?? {}).reduce((acc, [key, value]) => acc.replace(`$${key}`, value), to);
        return <a href={path} {...rest}>{children}</a>;
    },
}));

import { RecommendationUnitTabs } from "@/features/forecast/recommendation/components/recommendation-unit-tabs";
import { RESULT_CAUSE_TEXT } from "@/features/forecast/recommendation/components/recommendation-result-text";
import { draftPoPage, draftPoRow, historyPage, ITEM_A, ITEM_B, RM_UNIT } from "./unit-panel.fixtures";

let draftPos: ReturnType<typeof draftPoPage>;
let history: ReturnType<typeof historyPage>;

function renderTabs() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(<QueryClientProvider client={client}><RecommendationUnitTabs unit={RM_UNIT} /></QueryClientProvider>);
}

const openTab = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0, ctrlKey: false });
const callsTo = (suffix: string) => api.apiFetch.mock.calls.filter(([path]) => path === `/forecast/recommendation/unit/${suffix}`);

beforeEach(() => {
    api.apiFetch.mockReset();
    permission.keys = new Set(["forecast:rm:read"]);
    draftPos = draftPoPage([]);
    history = historyPage([]);
    api.apiFetch.mockImplementation(async (path: string) => (path.endsWith("/draft-pos") ? draftPos : path.endsWith("/history") ? history : {}));
});

describe("tab Draft PO per WO (AC29, AC57, AC15c, PK5, P4-R8-F3)", () => {
    test("the two tabs are named by ui.md; Draft PO per WO is open and Riwayat reads nothing until opened", async () => {
        renderTabs();
        expect(screen.getByRole("tab", { name: "Draft PO per WO" }).getAttribute("aria-selected")).toBe("true");
        expect(screen.getByRole("tab", { name: "Riwayat" }).getAttribute("aria-selected")).toBe("false");
        await screen.findByText("Belum ada Draft PO");
        expect(callsTo("history")).toHaveLength(0);
    });

    // T61 r1 (R1-R1-F14, FU04, BR22): 21 allocations, page 2 holds one row, and its Draft PO is deleted.
    test("page 2 answers no rows while 20 remain: the tab goes back to the last valid page, never the empty state", async () => {
        const twenty = Array.from({ length: 20 }, (_, index) => draftPoRow({ work_order_id: 100 + index, po_slug: `dpo-${index}` }));
        api.apiFetch.mockImplementation(async (path: string, options?: { searchParams?: { page?: number } }) => {
            if (!path.endsWith("/draft-pos")) return history;
            return options?.searchParams?.page === 2 ? { items: [], total: 20, page: 2, take: 20 } : { items: twenty, total: options?.searchParams?.page === 1 && callsTo("draft-pos").length === 1 ? 21 : 20, page: 1, take: 20 };
        });
        renderTabs();
        await screen.findByText("Halaman 1 dari 2");

        fireEvent.click(screen.getByRole("button", { name: "Berikutnya" }));

        await waitFor(() => expect(callsTo("draft-pos").at(-1)?.[1]).toEqual({ searchParams: { ...RM_UNIT, page: 1, take: 20 } }));
        expect(await screen.findAllByText("PT Wangi")).toHaveLength(20);
        expect(screen.queryByText("Belum ada Draft PO")).toBeNull();
    });

    test("the request names the unit and the page window", async () => {
        renderTabs();
        await screen.findByText("Belum ada Draft PO");
        expect(callsTo("draft-pos")[0]?.[1]).toEqual({ searchParams: { ...RM_UNIT, page: 1, take: 20 } });
    });

    test("each row shows the WO id, item, quantity, Priority snapshot, allocated qty, PO number, supplier, and status (AC29, AC57)", async () => {
        draftPos = draftPoPage([draftPoRow()]);
        renderTabs();
        const row = (await screen.findByText("PT Wangi")).closest("tr") as HTMLElement;
        const text = row.textContent ?? "";
        expect(text).toContain("101");
        expect(text).toContain("RM-001");
        expect(text).toContain("Bibit Melati");
        expect(text).toContain("40");
        expect(text).toContain("Priority");
        expect(text).toContain("PO-0012");
        expect(text).toContain("Dipesan");
    });

    test("a draft without a number shows the label Draft (belum bernomor)", async () => {
        draftPos = draftPoPage([draftPoRow({ po_number: null, po_status: "DRAFT" })]);
        renderTabs();
        expect(await screen.findByText("Draft (belum bernomor)")).toBeTruthy();
    });

    test("AC15c: the row keeps the Priority snapshot of the allocation", async () => {
        draftPos = draftPoPage([draftPoRow({ work_order_priority: "PRIORITY" }), draftPoRow({ work_order_id: 102, item_id: ITEM_B, sku: "RM-002", name: "Tutup", work_order_priority: "NON_PRIORITY", po_slug: "dpo-002", po_number: "PO-0013" })]);
        renderTabs();
        const first = (await screen.findByText("Bibit Melati")).closest("tr") as HTMLElement;
        const second = screen.getByText("Tutup").closest("tr") as HTMLElement;
        expect(within(first).getByText("Priority")).toBeTruthy();
        expect(within(second).getByText("Non-Priority")).toBeTruthy();
    });

    describe("the PO number is a link only with the read key of the category of the row (PK5, P4-R8-F3)", () => {
        const rows = () => draftPoPage([
            draftPoRow({ work_order_id: 1, po_slug: "po-local", po_number: "PO-LOCAL", po_category: "LOCAL", supplier_name: "CV Lokal" }),
            draftPoRow({ work_order_id: 2, item_id: ITEM_B, sku: "RM-002", po_slug: "po-import", po_number: "PO-IMPORT", po_category: "IMPORT", supplier_name: "Co Impor" }),
        ]);

        test("a token with only the local read key links the LOCAL row", async () => {
            permission.keys = new Set(["forecast:rm:read", "purchase:po:local:read"]);
            draftPos = rows();
            renderTabs();
            await screen.findByText("CV Lokal");
            expect(screen.getByRole("link", { name: "PO-LOCAL" }).getAttribute("href")).toBe("/purchase/po/po-local");
            expect(screen.queryByRole("link", { name: "PO-IMPORT" })).toBeNull();
            expect(screen.getByText("PO-IMPORT")).toBeTruthy();
        });

        test("a token with only the import read key links the IMPORT row", async () => {
            permission.keys = new Set(["forecast:rm:read", "purchase:po:import:read"]);
            draftPos = rows();
            renderTabs();
            await screen.findByText("CV Lokal");
            expect(screen.getByRole("link", { name: "PO-IMPORT" }).getAttribute("href")).toBe("/purchase/po/po-import");
            expect(screen.queryByRole("link", { name: "PO-LOCAL" })).toBeNull();
        });

        test("a token with no PO read key links nothing", async () => {
            draftPos = rows();
            renderTabs();
            await screen.findByText("CV Lokal");
            expect(screen.queryAllByRole("link")).toHaveLength(0);
        });
    });

    test("empty: the text and the hint of ui.md → States", async () => {
        renderTabs();
        expect(await screen.findByText("Belum ada Draft PO")).toBeTruthy();
        expect(screen.getByText("Draft PO dibuat saat Manager SC menyetujui")).toBeTruthy();
    });

    test("loading: skeleton rows", () => {
        api.apiFetch.mockImplementation(() => new Promise(() => {}));
        renderTabs();
        expect(screen.getByLabelText("Memuat Draft PO").getAttribute("aria-busy")).toBe("true");
    });

    test("error: a row-level Alert with Coba Lagi that reads again", async () => {
        api.apiFetch.mockRejectedValueOnce(new Error("gagal"));
        renderTabs();
        expect(await screen.findByText("Draft PO tidak dapat dimuat")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        expect(await screen.findByText("Belum ada Draft PO")).toBeTruthy();
        expect(callsTo("draft-pos").length).toBeGreaterThanOrEqual(2);
    });

    test("a second page reads page 2 with the same take (the page lives in component state)", async () => {
        draftPos = { ...draftPoPage([draftPoRow()], 25), take: 20 };
        renderTabs();
        await screen.findByText("PT Wangi");
        fireEvent.click(screen.getByRole("button", { name: "Berikutnya" }));
        await screen.findByText("PT Wangi");
        expect(callsTo("draft-pos").at(-1)?.[1]).toEqual({ searchParams: { ...RM_UNIT, page: 2, take: 20 } });
    });
});

describe("tab Riwayat (AC17, AC32, AC41, AC47, AC48, AC48b)", () => {
    const openHistory = async () => {
        renderTabs();
        await screen.findByText("Belum ada Draft PO");
        openTab("Riwayat");
    };

    test("each row shows the event, the actor, and the time; the request names the unit", async () => {
        history = historyPage([{ event: "SUBMITTED", actor_name: "Rina PPIC", occurred_at: "2026-12-23T03:15:00.000Z" }]);
        await openHistory();
        const row = (await screen.findByText("Rina PPIC")).closest("tr") as HTMLElement;
        expect(row.textContent).toContain("Diajukan");
        expect(row.textContent).toContain("23");
        expect(row.textContent).toContain("2026");
        expect(callsTo("history")[0]?.[1]).toEqual({ searchParams: { ...RM_UNIT, page: 1, take: 20 } });
    });

    test.each([
        ["MAKER_REVOKED", "Tanda tangan dibatalkan (Dibuat oleh)"],
        ["APPROVER_REVOKED", "Tanda tangan dibatalkan (Diketahui oleh)"],
    ])("%s shows the role, end time and recorded revoker email even with a display name", async (event, label) => {
        history = historyPage([{ event, actor_email: "revoker@example.com", actor_name: "Nama Akun", occurred_at: "2026-12-23T03:15:00.000Z" }]);
        await openHistory();
        const row = (await screen.findByText(label)).closest("tr");
        expect(row?.textContent).toContain("revoker@example.com");
        expect(row?.textContent).toContain("10.15 WIB");
        expect(row?.textContent).not.toContain("Nama Akun");
    });

    test("AC17 and BR17: a LEGACY_MOVED row shows Dipindahkan dari alur lama with the time and the actor name", async () => {
        history = historyPage([{ event: "LEGACY_MOVED", actor_name: "Rina PPIC", actor_email: "rina@example.com", occurred_at: "2026-12-23T03:15:00.000Z" }]);
        await openHistory();
        const row = (await screen.findByText("Dipindahkan dari alur lama")).closest("tr") as HTMLElement;
        expect(row.textContent).toContain("Rina PPIC");
        expect(row.textContent).toContain("10.15 WIB");
        expect(row.textContent).toContain("2026");
    });

    test("an actor with no name shows the email", async () => {
        history = historyPage([{ actor_name: null, actor_email: "ppic@example.com" }]);
        await openHistory();
        expect(await screen.findByText("ppic@example.com")).toBeTruthy();
    });

    test("AC41 and AC47: the created draft keeps its time, the deleted draft shows its reason", async () => {
        history = historyPage([
            { event: "DRAFT_PO_DELETED", occurred_at: "2026-12-24T09:00:00.000Z", po_slug: "dpo-001", po_number: null, note: "Salah supplier" },
            { event: "DRAFT_PO_CREATED", occurred_at: "2026-12-23T03:15:00.000Z", po_slug: "dpo-001", po_number: null, supplier_name: "PT Wangi" },
        ]);
        await openHistory();
        const deleted = (await screen.findByText("Draft PO dihapus")).closest("tr") as HTMLElement;
        expect(deleted.textContent).toContain("Salah supplier");
        expect(deleted.textContent).toContain("24");
        const created = screen.getByText("Draft PO dibuat").closest("tr") as HTMLElement;
        expect(created.textContent).toContain("23");
        expect(created.textContent).toContain("PT Wangi");
    });

    test("AC48: a WO that moved shows WO pindah keluar and WO pindah masuk", async () => {
        history = historyPage([{ event: "WO_MOVED_OUT", work_order_id: 7 }, { event: "WO_MOVED_IN", work_order_id: 7 }]);
        await openHistory();
        expect(await screen.findByText("WO pindah keluar")).toBeTruthy();
        expect(screen.getByText("WO pindah masuk")).toBeTruthy();
    });

    // draft-flexibility BR16, AC25 (text): the three events of a draft action read with the draft they name (ui.md → Recommendation unit panel).
    test("AC25: a split shows 'Draft PO <po> dipisah' with its note, and the earlier created row stays unchanged", async () => {
        history = historyPage([
            { event: "DRAFT_PO_SPLIT", occurred_at: "2026-12-29T02:00:00.000Z", po_slug: "dpo-020", po_number: null, note: "Dipisah ke 2 draft" },
            { event: "DRAFT_PO_CREATED", occurred_at: "2026-12-23T03:15:00.000Z", po_slug: "dpo-020", po_number: null, supplier_name: "PT Wangi" },
        ]);
        await openHistory();
        const split = (await screen.findByText("Draft PO dpo-020 dipisah")).closest("tr") as HTMLElement;
        expect(split.textContent).toContain("Dipisah ke 2 draft");
        expect((screen.getByText("Draft PO dibuat").closest("tr") as HTMLElement).textContent).toContain("PT Wangi");
    });

    test("BR16: a supplier change shows the draft, the new supplier, and the note", async () => {
        history = historyPage([{ event: "DRAFT_PO_SUPPLIER_CHANGED", po_slug: "dpo-001", po_number: "PO/FP/2026/12/001", supplier_name: "PT Sinar", note: "Dari PT Heliconia" }]);
        await openHistory();
        const row = (await screen.findByText("Supplier Draft PO PO/FP/2026/12/001 diganti ke PT Sinar")).closest("tr") as HTMLElement;
        expect(row.textContent).toContain("Dari PT Heliconia");
    });

    test("AC17, BR11: a WO return shows the draft and the reason of the note", async () => {
        history = historyPage([{ event: "DRAFT_PO_WO_RETURNED", po_slug: "dpo-001", po_number: "DPO-260110", note: "Qty berubah" }]);
        await openHistory();
        const row = (await screen.findByText("WO dikembalikan Purchase dari DPO-260110")).closest("tr") as HTMLElement;
        expect(row.textContent).toContain("Qty berubah");
        expect(within(row).getByText("WO dikembalikan Purchase")).toBeTruthy();
    });

    test("AC26, BR18: a draft adjustment shows the draft and the note", async () => {
        history = historyPage([{ event: "DRAFT_PO_ADJUSTED", po_slug: "dpo-001", po_number: null, note: "Disesuaikan: 2 baris" }]);
        await openHistory();
        const row = (await screen.findByText("Draft (belum bernomor) disesuaikan setelah revisi disetujui")).closest("tr") as HTMLElement;
        expect(row.textContent).toContain("Disesuaikan: 2 baris");
    });

    test("BR16: a merge shows the removed draft and the main draft", async () => {
        history = historyPage([{ event: "DRAFT_PO_MERGED", po_slug: "dpo-005", po_number: null, note: "Digabung ke dpo-001" }]);
        await openHistory();
        expect(await screen.findByText("Draft PO dpo-005 digabung ke dpo-001")).toBeTruthy();
    });

    test("BR16: a merge row names the main draft once and does not repeat its note", async () => {
        history = historyPage([{ event: "DRAFT_PO_MERGED", po_slug: "dpo-005", po_number: null, note: "Digabung ke dpo-001" }]);
        await openHistory();
        const row = (await screen.findByText("Draft PO dpo-005 digabung ke dpo-001")).closest("tr") as HTMLElement;
        expect(row.textContent).not.toContain("Digabung ke");
    });

    test("BR16: a merge row without the main draft in its note still names the removed draft", async () => {
        history = historyPage([{ event: "DRAFT_PO_MERGED", po_slug: "dpo-005", po_number: null, note: null }]);
        await openHistory();
        expect(await screen.findByText("Draft PO dpo-005 digabung")).toBeTruthy();
    });

    test("AC48b (A29): a WO change from before the deploy shows the note under the unit that holds the WO now", async () => {
        history = historyPage([
            { event: "WO_QUANTITY_UPDATED", work_order_id: 7, unit_known: false, item: { item_id: ITEM_A, sku: "RM-001", name: "Bibit Melati" }, before: { quantity: 10 }, after: { quantity: 12 } },
            { event: "WO_QUANTITY_UPDATED", work_order_id: 8, unit_known: true },
        ]);
        await openHistory();
        await screen.findAllByText("Qty WO diubah");
        expect(screen.getAllByText("Dicatat sebelum pembaruan, ditampilkan di unit saat ini")).toHaveLength(1);
        expect(screen.getByText(/Qty: 10 → 12/)).toBeTruthy();
    });

    test("a WO Priority change shows both values", async () => {
        history = historyPage([{ event: "WO_PRIORITY_UPDATED", work_order_id: 7, before: { priority: "NON_PRIORITY" }, after: { priority: "PRIORITY" } }]);
        await openHistory();
        expect(await screen.findByText(/Priority: Non-Priority → Priority/)).toBeTruthy();
    });

    test("the reject reason shows as the note", async () => {
        history = historyPage([{ event: "REJECTED", note: "Qty terlalu besar" }]);
        await openHistory();
        expect(await screen.findByText("Ditolak")).toBeTruthy();
        expect(screen.getByText("Qty terlalu besar")).toBeTruthy();
    });

    test("empty state", async () => {
        await openHistory();
        expect(await screen.findByText("Belum ada riwayat")).toBeTruthy();
    });

    // T61 r1 (R1-R1-F18, FQ02): a held answer shows the skeleton of the tab, and the answer replaces it.
    test("loading state: a held answer shows the skeleton until the rows arrive", async () => {
        let release: (value: ReturnType<typeof historyPage>) => void = () => {};
        const held = new Promise<ReturnType<typeof historyPage>>((resolve) => { release = resolve; });
        api.apiFetch.mockImplementation(async (path: string) => (path.endsWith("/history") ? held : path.endsWith("/draft-pos") ? draftPos : {}));
        renderTabs();
        await screen.findByText("Belum ada Draft PO");

        openTab("Riwayat");

        expect(await screen.findByLabelText("Memuat riwayat")).toBeTruthy();
        release(historyPage([{ event: "REJECTED", note: "Qty terlalu besar" }]));
        expect(await screen.findByText("Qty terlalu besar")).toBeTruthy();
        expect(screen.queryByLabelText("Memuat riwayat")).toBeNull();
    });

    test("error: an Alert with Coba Lagi", async () => {
        renderTabs();
        await screen.findByText("Belum ada Draft PO");
        api.apiFetch.mockRejectedValueOnce(new Error("gagal"));
        openTab("Riwayat");
        expect(await screen.findByText("Riwayat tidak dapat dimuat")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        expect(await screen.findByText("Belum ada riwayat")).toBeTruthy();
    });
});

describe("Setujui result cause DRAFT_ADJUSTMENT_NOT_EXACT (transaction-control BR16, AC22–AC25)", () => {
    test("the cause has the text of ui.md with the owner PPIC", () => {
        const cause = RESULT_CAUSE_TEXT.DRAFT_ADJUSTMENT_NOT_EXACT;
        expect(cause.text).toBe("Penyesuaian Draft PO tidak bulat pada satuan baris. Ubah qty WO.");
        expect(cause.owners).toEqual(["PPIC"]);
        expect(cause.action).toBe("Ubah qty WO");
    });
});

test("RM disclosures start closed and read only an authorized open section", async () => {
    const client = new QueryClient({defaultOptions:{queries:{retry:false}}});
    render(<QueryClientProvider client={client}><RecommendationUnitTabs unit={RM_UNIT} responsive/></QueryClientProvider>);
    expect(api.apiFetch).not.toHaveBeenCalled();
    expect(screen.queryByText("Pembelian per WO")).toBeNull();
    const draft = screen.getByRole("button",{name:"Rincian PO"});
    fireEvent.click(draft);
    await screen.findByText("Belum ada PO");
    expect(callsTo("draft-pos")).toHaveLength(1);
    expect(callsTo("history")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button",{name:"Riwayat Perubahan"}));
    expect(draft.getAttribute("aria-expanded")).toBe("false");
    await waitFor(() => expect(callsTo("history")).toHaveLength(1));
});

test("RM shows the summary before PO details and preserves history details across pages", async () => {
    permission.keys.add("forecast:rm:submit");
    history = { ...historyPage([
        { event: "WO_QUANTITY_UPDATED", work_order_id: 7, unit_known: false, item: { item_id: ITEM_A, sku: "RM-001", name: "Bibit Melati" }, before: { quantity: 10 }, after: { quantity: 12 } },
        { event: "REJECTED", note: "Periksa jumlah yang diminta" },
        { event: "MAKER_REVOKED", actor_email: "maker@example.com" },
        { event: "WO_PRIORITY_UPDATED", before: { priority: "NON_PRIORITY" }, after: { priority: "PRIORITY" } },
        { event: "DRAFT_PO_CREATED", po_slug: "dpo-002", supplier_name: "PT Wangi" },
    ], 6), take: 5 };
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><RecommendationUnitTabs unit={RM_UNIT} responsive /></QueryClientProvider>);
    expect(screen.getAllByRole("button").map(button => button.textContent)).toEqual(["Pembelian per WO", "Rincian PO", "Riwayat Perubahan"]);
    fireEvent.click(screen.getByRole("button", { name: "Riwayat Perubahan" }));
    expect(await screen.findByText("Jumlah WO diubah")).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    expect(screen.getByText(/WO 7.*RM-001.*Bibit Melati/)).toBeTruthy();
    expect(screen.getByText(/10 → 12/)).toBeTruthy();
    expect(screen.getByText(/Dicatat sebelum pembaruan/)).toBeTruthy();
    expect(screen.getByText("maker@example.com")).toBeTruthy();
    expect(screen.getByText(/Nonprioritas → Prioritas/)).toBeTruthy();
    expect(screen.getByText(/dpo-002.*PT Wangi/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Lihat Alasan" }));
    expect(screen.getByText("Periksa jumlah yang diminta")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tutup Alasan" }));
    expect(screen.queryByText("Periksa jumlah yang diminta")).toBeNull();
    history = { ...historyPage([{ event: "WO_APPROVED", before: { quantity: 45 }, after: { quantity: 45 } }], 6), take: 5, page: 2 };
    fireEvent.click(screen.getByRole("button", { name: "Berikutnya" }));
    expect(await screen.findByText("Jumlah 45")).toBeTruthy();
    expect(callsTo("history").at(-1)?.[1]).toEqual({ searchParams: { ...RM_UNIT, page: 2, take: 5 } });
    expect(callsTo("purchase-totals")).toHaveLength(0);
    expect(callsTo("draft-pos")).toHaveLength(0);
});

test("responsive RM history names the merged draft once and keeps split and supplier notes visible", async () => {
    history = { ...historyPage([
        { event: "DRAFT_PO_MERGED", po_slug: "dpo-005", note: "Digabung ke dpo-001" },
        { event: "DRAFT_PO_SPLIT", po_slug: "dpo-020", note: "Dipisah ke 2 draft" },
        { event: "DRAFT_PO_SUPPLIER_CHANGED", po_slug: "dpo-002", supplier_name: "PT Sinar", note: "Dari PT Wangi" },
    ]), take: 5 };
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><RecommendationUnitTabs unit={RM_UNIT} responsive /></QueryClientProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Riwayat Perubahan" }));
    expect(await screen.findByText("Draft PO dpo-005 digabung ke dpo-001")).toBeTruthy();
    expect(screen.queryByText("Digabung ke dpo-001")).toBeNull();
    expect(screen.queryByRole("button", { name: "Lihat Alasan" })).toBeNull();
    expect(screen.getByText("Draft PO dpo-020 dipisah")).toBeTruthy();
    expect(screen.getByText("Dipisah ke 2 draft")).toBeTruthy();
    expect(screen.getByText("Supplier Draft PO dpo-002 diganti ke PT Sinar")).toBeTruthy();
    expect(screen.getByText("Dari PT Wangi")).toBeTruthy();
});

// BB65 (AC17, BR11): the reason of a WO return shows in the unit history without a click, and a draft without a number gets the draft label.
test("responsive RM history shows the reason of a WO return and a draft label for a draft without a number", async () => {
    history = { ...historyPage([
        { event: "DRAFT_PO_WO_RETURNED", po_slug: "po-ca2b98ef-0bb", po_number: null, supplier_name: "OASE PROJECT", note: "Qty berubah" },
        { event: "DRAFT_PO_WO_RETURNED", po_slug: "po-aa", po_number: "POL20260510001", note: "Harga berubah" },
        { event: "DRAFT_PO_ADJUSTED", po_slug: "po-bb", po_number: null, note: "Disesuaikan: 2 baris" },
    ]), take: 5 };
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><RecommendationUnitTabs unit={RM_UNIT} responsive /></QueryClientProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Riwayat Perubahan" }));
    expect(await screen.findByText(/WO dikembalikan Purchase dari Draft \(belum bernomor\)/)).toBeTruthy();
    expect(screen.queryByText(/po-ca2b98ef-0bb/)).toBeNull();
    expect(screen.getByText("Qty berubah")).toBeTruthy();
    expect(screen.getByText(/WO dikembalikan Purchase dari POL20260510001/)).toBeTruthy();
    expect(screen.getByText("Harga berubah")).toBeTruthy();
    expect(screen.getByText("Disesuaikan: 2 baris")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Lihat Alasan" })).toBeNull();
});
