// @vitest-environment jsdom
// T49 (BR10, BR11, BR13, BR19, BR20; AC16, AC17, AC18, AC21, AC29): the Pisah Draft page, with the feature hooks mocked (FQ03).
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { RequestSplitPreviewDTO, ResponseSplitDTO, ResponseSplitPreviewDTO } from "@erp/shared/purchase/po/split/split.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { buildItemLine, buildPurchaseOrder, ITEM_KA06, ITEM_SHR10, UNIT_PCS } from "../fixtures";

globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

const navigateMock = vi.fn();
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to }: { children: ReactNode; to?: string }) => <a data-to={to}>{children}</a>,
    useNavigate: () => navigateMock,
}));
let held = new Set<string>();
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: (key: string) => held.has(key) }) }));
let currentPo: ResponsePurchaseOrderDTO;
vi.mock("@/features/purchase/po/use.po", () => ({
    usePurchaseOrderDetail: () => ({ data: currentPo, isLoading: false, isError: false, error: null }),
}));

type Rejection = { key: string; error: ApiClientError; attempt: { payload: { slug: string; body: unknown } } };
const previewInputs: Array<RequestSplitPreviewDTO | null> = [];
let previewAnswer: ResponseSplitPreviewDTO = { drafts: [], blockers: [] };
let refreshHook: ((fresh: boolean) => void) | undefined;
const submitMock = vi.fn();
const resendMock = vi.fn();
const acknowledgeMock = vi.fn();
const discardMock = vi.fn(() => true);
let outcome: { status: string; error: unknown; canResend: boolean; resending: boolean; isSaving: boolean; reloadError: unknown; firstSendFailure: Rejection | null; postReplayRejection: Rejection | null };
const idleOutcome = () => ({ status: "idle", error: null, canResend: false, resending: false, isSaving: false, reloadError: null, firstSendFailure: null, postReplayRejection: null });
vi.mock("@/features/purchase/po/split/use.split", () => ({
    useSplitPreview: (_slug: string, input: RequestSplitPreviewDTO | null) => {
        previewInputs.push(input);
        return { data: input === null ? undefined : previewAnswer, error: null, isLoading: false, refetch: vi.fn() };
    },
    useActionSplitDraft: (_slug: string, options?: { onRefreshResult?: (fresh: boolean) => void }) => ({ ...outcome, hookOptions: (refreshHook = options?.onRefreshResult), submit: submitMock, resend: resendMock, acknowledge: acknowledgeMock, checkData: vi.fn(), discard: discardMock }),
}));

import { SplitPage } from "@/features/purchase/po/split/components/split-page";

const UUID_LABEL = "00000000-0000-4000-8000-0000000000c3";
type LineSeed = Parameters<typeof buildItemLine>[0];
const rmLine = (slug: string, itemId: string, name: string, qty: number): LineSeed =>
    ({ slug, itemId, sku: slug.toUpperCase(), name, type: "RM", unitId: UNIT_PCS, unitName: "pcs", itemUnitId: UNIT_PCS, itemUnitName: "pcs", ratio: { n: "1", d: "1" }, qty, price: 100 });
const draft = (lines: LineSeed[], extra: Partial<ResponsePurchaseOrderDTO> = {}): ResponsePurchaseOrderDTO =>
    ({ ...buildPurchaseOrder({ status: "DRAFT", itemLines: lines }), slug: "dpo-010", version: 3, category: "LOCAL", po_number: null, ...extra });
const threeRm = () => draft([rmLine("botol", ITEM_SHR10, "Botol 30 ml", 10000), rmLine("tutup", ITEM_KA06, "Tutup Botol", 10000), rmLine("label", UUID_LABEL, "Label", 10000)]);

let store: ReturnType<typeof createStore>;
let client: QueryClient;
const renderPage = (kind: "lines" | "priority" = "lines") => {
    // A new element each time: React skips a rerender of the same element object.
    const element = () => (
        <Provider store={store}><QueryClientProvider client={client}><SplitPage slug="dpo-010" kind={kind} /></QueryClientProvider></Provider>
    );
    const result = render(element());
    return { ...result, again: () => result.rerender(element()) };
};
const type = (label: string, value: number) => fireEvent.change(screen.getByLabelText(label), { target: { value: String(value) } });
const cell = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const split = () => screen.getByRole("button", { name: "Pisahkan" });
const lastInput = () => previewInputs[previewInputs.length - 1];
const rejection = (error: ApiClientError, body: unknown = {}): Rejection => ({ key: "k1", error, attempt: { payload: { slug: "dpo-010", body } } });
const SUCCESS: ResponseSplitDTO = { origin: { slug: "dpo-010", version: 4, line_count: 3 }, created: [{ slug: "dpo-011", version: 1, line_count: 3 }], replayed: false };

beforeEach(() => {
    store = createStore();
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    held = new Set(["purchase:po:local:write"]);
    currentPo = threeRm();
    previewInputs.length = 0;
    previewAnswer = { drafts: [], blockers: [] };
    outcome = idleOutcome();
    for (const mock of [navigateMock, submitMock, resendMock, acknowledgeMock]) mock.mockReset();
    discardMock.mockClear();
    submitMock.mockResolvedValue({ sent: true, response: SUCCESS });
});
afterEach(() => cleanup());

describe("Pisah Draft by quantity (AC16, AC17)", () => {
    test("AC16: the table, the filled rest, the result list, and the success path", async () => {
        previewAnswer = {
            drafts: [
                { slug: "dpo-010", label: "DPO-010", item_count: 3, total_amount: 1_800_000, priority_summary: "PRIORITY", source: "MANUAL" },
                { slug: null, label: "Draft baru 1", item_count: 3, total_amount: 1_200_000, priority_summary: "PRIORITY", source: "MANUAL" },
            ],
            blockers: [],
        };
        renderPage();
        for (const header of ["Awal", "Draft asal", "Bagian 1"]) expect(screen.getByRole("columnheader", { name: new RegExp(header) })).toBeTruthy();
        expect(screen.queryByRole("columnheader", { name: /Sisa/ })).toBeNull();
        expect(screen.getAllByText("10.000 pcs")).toHaveLength(3);
        expect(split().hasAttribute("disabled")).toBe(true);
        for (const slug of ["BOTOL", "TUTUP", "LABEL"]) {
            const name = slug === "BOTOL" ? "BOTOL · Botol 30 ml" : slug === "TUTUP" ? "TUTUP · Tutup Botol" : "LABEL · Label";
            type(`Draft asal ${name}`, 6000);
            expect(cell(`Bagian 1 ${name}`).value).toBe("4000");
        }
        expect(await screen.findByText("Draft baru 1")).toBeTruthy();
        expect(lastInput()).toEqual({
            expected_version: 3, kind: "LINES",
            parts: [{ lines: [{ line_slug: "botol", quantity: 4000 }, { line_slug: "tutup", quantity: 4000 }, { line_slug: "label", quantity: 4000 }] }],
            keep: [{ line_slug: "botol", quantity: 6000 }, { line_slug: "tutup", quantity: 6000 }, { line_slug: "label", quantity: 6000 }],
        });
        expect(split().hasAttribute("disabled")).toBe(false);
        fireEvent.click(split());
        await waitFor(() => expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/$slug", params: { slug: "dpo-010" } }));
        expect(submitMock).toHaveBeenCalledWith(expect.objectContaining({ expected_version: 3, kind: "LINES", reason: null }));
        expect(store.get(notificationAtom).message).toBe("Draft dipisah menjadi 2 draft");
    });

    test("AC17: one edited column fills the other, and a value above Awal becomes Awal", async () => {
        renderPage();
        type("Bagian 1 BOTOL · Botol 30 ml", 3000);
        expect(cell("Draft asal BOTOL · Botol 30 ml").value).toBe("7000");
        type("Bagian 1 BOTOL · Botol 30 ml", 30000);
        expect([cell("Draft asal BOTOL · Botol 30 ml").value, cell("Bagian 1 BOTOL · Botol 30 ml").value]).toEqual(["0", "10000"]);
        expect(cell("Draft asal TUTUP · Tutup Botol").value).toBe("10000");
        await waitFor(() => expect(split().hasAttribute("disabled")).toBe(false));
        expect(lastInput()).toMatchObject({ parts: [{ lines: [{ line_slug: "botol", quantity: 10000 }] }], keep: [{ line_slug: "botol", quantity: 0 }] });
    });

    test("AC17: with two parts, Draft asal takes the rest, and Keluarkan Bagian gives the quantity back", () => {
        renderPage();
        type("Draft asal BOTOL · Botol 30 ml", 6000);
        fireEvent.click(screen.getByRole("button", { name: "Tambah Bagian" }));
        type("Bagian 2 BOTOL · Botol 30 ml", 1000);
        expect(["Draft asal", "Bagian 1", "Bagian 2"].map((column) => cell(`${column} BOTOL · Botol 30 ml`).value)).toEqual(["5000", "4000", "1000"]);
        fireEvent.click(screen.getByRole("button", { name: "Keluarkan Bagian 1" }));
        expect(["Draft asal", "Bagian 1"].map((column) => cell(`${column} BOTOL · Botol 30 ml`).value)).toEqual(["9000", "1000"]);
    });

    test("a form with nothing moved keeps Pisahkan disabled", () => {
        renderPage();
        expect(split().hasAttribute("disabled")).toBe(true);
        expect(screen.getByText("Isi jumlah di minimal satu bagian")).toBeTruthy();
    });

    test("an RM line accepts 2 decimals and refuses 3", async () => {
        renderPage();
        type("Draft asal BOTOL · Botol 30 ml", 9999.99);
        type("Bagian 1 BOTOL · Botol 30 ml", 0.01);
        expect(screen.queryByText("Maksimal 2 angka desimal")).toBeNull();
        type("Bagian 1 BOTOL · Botol 30 ml", 0.001);
        expect(await screen.findByText("Maksimal 2 angka desimal")).toBeTruthy();
        expect(split().hasAttribute("disabled")).toBe(true);
    });

    test("an FG line accepts whole units only", async () => {
        currentPo = draft([{ slug: "fg1", itemId: ITEM_SHR10, sku: "FG-1", name: "Parfum", type: "FG", unitId: UNIT_PCS, unitName: "pcs", itemUnitId: UNIT_PCS, itemUnitName: "pcs", ratio: { n: "1", d: "1" }, qty: 500, price: 100 }]);
        renderPage();
        type("Draft asal FG-1 · Parfum", 400);
        type("Bagian 1 FG-1 · Parfum", 99.5);
        expect(await screen.findByText("Hanya bilangan bulat")).toBeTruthy();
    });

    test("Tambah Bagian stops at 10 parts, and Keluarkan Bagian removes a column", () => {
        renderPage();
        for (let part = 2; part <= 10; part++) fireEvent.click(screen.getByRole("button", { name: "Tambah Bagian" }));
        expect(screen.getByRole("columnheader", { name: /Bagian 10/ })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Tambah Bagian" }).hasAttribute("disabled")).toBe(true);
        expect(screen.queryByRole("columnheader", { name: /Bagian 11/ })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Keluarkan Bagian 10" }));
        expect(screen.queryByRole("columnheader", { name: /Bagian 10/ })).toBeNull();
        expect(screen.getByRole("button", { name: "Tambah Bagian" }).hasAttribute("disabled")).toBe(false);
    });
});

describe("refusals (AC18, AC29, BR20)", () => {
    // The change validation of the resolver is async: let it finish, or its result would clear the server error of the cell.
    const fill = async () => {
        type("Draft asal BOTOL · Botol 30 ml", 6000);
        type("Bagian 1 BOTOL · Botol 30 ml", 4000);
        await act(async () => { await new Promise((done) => setTimeout(done, 0)); });
    };

    test("AC18: a 400 on parts.0.lines.0.quantity shows at that cell and the form keeps its input", async () => {
        const { again } = renderPage();
        await fill();
        const failure = rejection(new ApiClientError(400, "Validasi gagal", { success: false, code: "VALIDATION_ERROR", details: [{ path: ["parts", 0, "lines", 0, "quantity"], message: "Maksimal 2 angka desimal dari server" }] }));
        outcome = { ...idleOutcome(), status: "failure", firstSendFailure: failure };
        again();
        expect(await screen.findByText("Maksimal 2 angka desimal dari server")).toBeTruthy();
        await waitFor(() => expect(screen.getByLabelText("Bagian 1 BOTOL · Botol 30 ml").getAttribute("aria-invalid")).toBe("true"));
        expect((screen.getByLabelText("Bagian 1 BOTOL · Botol 30 ml") as HTMLInputElement).value).toBe("4000");
        expect(acknowledgeMock).toHaveBeenCalledWith("k1");
    });

    test("AC18: a 400 on keep.0.quantity shows at the Draft asal cell of the right row, not of the first form row", async () => {
        const { again } = renderPage();
        // Only the "Tutup" row (form row 1) is named, so the request keep[0] is that row.
        type("Draft asal TUTUP · Tutup Botol", 6000);
        type("Bagian 1 TUTUP · Tutup Botol", 4000);
        await act(async () => { await new Promise((done) => setTimeout(done, 0)); });
        const failure = rejection(new ApiClientError(400, "Validasi gagal", { success: false, code: "VALIDATION_ERROR", details: [{ path: ["keep", 0, "quantity"], message: "Jumlah asal ditolak server" }] }));
        outcome = { ...idleOutcome(), status: "failure", firstSendFailure: failure };
        again();
        expect(await screen.findByText("Jumlah asal ditolak server")).toBeTruthy();
        await waitFor(() => expect(screen.getByLabelText("Draft asal TUTUP · Tutup Botol").getAttribute("aria-invalid")).toBe("true"));
        expect(screen.getByLabelText("Draft asal BOTOL · Botol 30 ml").getAttribute("aria-invalid")).not.toBe("true");
        expect((screen.getByLabelText("Draft asal TUTUP · Tutup Botol") as HTMLInputElement).value).toBe("6000");
    });

    test("AC29: a 422 shows the S4-1 BR11 cause with its owner and action, and keeps the input", async () => {
        const { again } = renderPage();
        await fill();
        const blocked = new ApiClientError(422, "Ditolak", { success: false, code: "PO_ACTION_BLOCKED", details: { blockers: [{ cause: "ONE_ACTIVE_PO_PER_MONTH", owners: ["PURCHASE_STAFF"], action: "MOVE_MANUAL_LINES", item_slugs: ["label"], details: null }] } });
        outcome = { ...idleOutcome(), status: "failure", firstSendFailure: rejection(blocked) };
        again();
        expect(await screen.findByText("Satu item hanya di satu PO aktif per bulan")).toBeTruthy();
        expect((screen.getByLabelText("Bagian 1 BOTOL · Botol 30 ml") as HTMLInputElement).value).toBe("4000");
    });

    test("a blocker of the preview shows the strip and disables Pisahkan", async () => {
        previewAnswer = { drafts: [], blockers: [{ cause: "QUANTITY_MISMATCH", owners: ["PURCHASE_STAFF"], action: "MATCH_ORIGINAL_QUANTITY", item_slugs: ["botol"], details: null }] };
        renderPage();
        await fill();
        expect(await screen.findByText("Quantity Mismatch")).toBeTruthy();
        expect(split().hasAttribute("disabled")).toBe(true);
    });

    test("a stale version shows the page Alert with Muat Ulang, which reads the draft again", async () => {
        const { again } = renderPage();
        await fill();
        outcome = { ...idleOutcome(), status: "failure", firstSendFailure: rejection(new ApiClientError(409, "Versi berubah", { success: false, code: "STALE_PURCHASE_ORDER_VERSION" })) };
        again();
        expect(await screen.findByText(/Draft sudah diubah orang lain/)).toBeTruthy();
        const spy = vi.spyOn(client, "invalidateQueries");
        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
        expect(spy).toHaveBeenCalledWith({ queryKey: purchasePoKeys.detail("dpo-010") });
    });

    test("a lost answer shows the uncertain strip, and Kirim Ulang resends and goes to the detail (DS-M07)", async () => {
        outcome = { ...idleOutcome(), status: "uncertain", error: new ApiOutcomeUnknownError("network", new Error("offline")), canResend: true };
        resendMock.mockResolvedValue({ sent: true, response: SUCCESS });
        renderPage();
        expect(screen.getByText("Status penyimpanan belum pasti")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Pisahkan" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/$slug", params: { slug: "dpo-010" } }));
        expect(store.get(notificationAtom).message).toBe("Draft dipisah menjadi 2 draft");
    });
});

describe("Pisah Priority (BR13, AC21)", () => {
    const mixed = () => draft([rmLine("botol", ITEM_SHR10, "Botol 30 ml", 10000), rmLine("label", UUID_LABEL, "Label", 5000)], {
        priority_summary: "MIXED",
        line_details: {
            botol: { priority: "PRIORITY", priority_origin: "WORK_ORDER", allocated_qty: 10000, above_allocation: false },
            label: { priority: "NON_PRIORITY", priority_origin: "WORK_ORDER", allocated_qty: 5000, above_allocation: false },
        },
    });

    test("AC21: read-only result, PRIORITY lines in the origin and NON_PRIORITY lines in Draft baru 1", async () => {
        currentPo = mixed();
        previewAnswer = {
            drafts: [
                { slug: "dpo-010", label: "DPO-010", item_count: 1, total_amount: 1_000_000, priority_summary: "PRIORITY", source: "FORECAST_WORK_ORDER" },
                { slug: null, label: "Draft baru 1", item_count: 1, total_amount: 500_000, priority_summary: "NON_PRIORITY", source: "FORECAST_WORK_ORDER" },
            ],
            blockers: [],
        };
        renderPage("priority");
        expect(screen.queryByRole("spinbutton")).toBeNull();
        const origin = screen.getByRole("region", { name: "Draft asal" });
        expect(within(origin).getByText(/Botol 30 ml/)).toBeTruthy();
        expect(within(origin).getByText("Priority")).toBeTruthy();
        const created = screen.getByRole("region", { name: "Draft baru 1" });
        expect(within(created).getByText(/Label/)).toBeTruthy();
        expect(within(created).getByText("Non-Priority")).toBeTruthy();
        expect(lastInput()).toEqual({ expected_version: 3, kind: "PRIORITY" });
        await waitFor(() => expect(split().hasAttribute("disabled")).toBe(false));
        fireEvent.click(split());
        await waitFor(() => expect(submitMock).toHaveBeenCalledWith({ expected_version: 3, kind: "PRIORITY", reason: null }));
    });

    test("a draft that is not Mixed Priority shows the cause of the preview and cannot be split", async () => {
        previewAnswer = { drafts: [], blockers: [{ cause: "NOT_MIXED_PRIORITY", owners: ["PURCHASE_STAFF"], action: "USE_LINE_SPLIT", item_slugs: [], details: null }] };
        renderPage("priority");
        expect(await screen.findByText("Draft bukan Mixed Priority")).toBeTruthy();
        expect(split().hasAttribute("disabled")).toBe(true);
    });
});

describe("states (ui.md → States)", () => {
    test("a draft with 0 lines shows the empty text", () => {
        currentPo = draft([]);
        renderPage();
        expect(screen.getByText("Draft ini belum memiliki baris")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Pisahkan" })).toBeNull();
    });

    test("without the write permission the frame shows the no-access text", () => {
        held = new Set();
        renderPage();
        expect(screen.getByText("Anda tidak memiliki akses untuk mengubah draft ini")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Pisahkan" })).toBeNull();
    });

    test("a saved split whose refresh fails keeps the success and shows the saved-but-stale notice (FQ08)", () => {
        renderPage();
        refreshHook?.(true);
        expect(store.get(notificationAtom).message).toBe("");
        refreshHook?.(false);
        expect(store.get(notificationAtom).message).toBe("Draft dipisah, tetapi data terbaru belum termuat. Muat ulang halaman.");
    });

    test("the reason is optional and goes to the request", async () => {
        renderPage();
        type("Draft asal BOTOL · Botol 30 ml", 6000);
        type("Bagian 1 BOTOL · Botol 30 ml", 4000);
        fireEvent.change(screen.getByLabelText("Alasan (opsional)"), { target: { value: "Dua pengiriman" } });
        fireEvent.click(split());
        await waitFor(() => expect(submitMock).toHaveBeenCalledWith(expect.objectContaining({ reason: "Dua pengiriman" })));
    });
});

describe("Pisah Draft page: Batal (shared footer)", () => {
    test("unchanged: Batal leaves to the detail of the draft", () => {
        renderPage();
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/$slug", params: { slug: "dpo-010" } });
    });

    test("changed: Batal asks Buang perubahan? and Buang leaves", async () => {
        renderPage();
        type("Draft asal BOTOL · Botol 30 ml", 6000);
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByText("Buang perubahan?")).toBeTruthy();
        expect(navigateMock).not.toHaveBeenCalled();
        fireEvent.click(within(dialog).getByRole("button", { name: "Buang" }));
        expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/$slug", params: { slug: "dpo-010" } });
    });

    test("uncertain: Batal asks Tutup tanpa memastikan status?, keeps the key on Batal, drops it on Tutup", async () => {
        outcome = { ...idleOutcome(), status: "uncertain", error: new ApiOutcomeUnknownError("network", new Error("offline")), canResend: true };
        renderPage();
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByText("Tutup tanpa memastikan status?")).toBeTruthy();
        fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }));
        expect(discardMock).not.toHaveBeenCalled();
        expect(navigateMock).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Tutup" }));
        expect(discardMock).toHaveBeenCalledTimes(1);
        expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/$slug", params: { slug: "dpo-010" } });
    });
});
