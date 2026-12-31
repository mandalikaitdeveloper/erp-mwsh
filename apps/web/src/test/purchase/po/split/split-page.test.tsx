// @vitest-environment jsdom
// T49, draft-move-panel T19 (PU2 BR13, BR19, BR20; AC21, AC29): the Pisah Priority page, with the feature hooks mocked (FQ03).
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
const renderPage = () => {
    // A new element each time: React skips a rerender of the same element object.
    const element = () => (
        <Provider store={store}><QueryClientProvider client={client}><SplitPage slug="dpo-010" /></QueryClientProvider></Provider>
    );
    const result = render(element());
    return { ...result, again: () => result.rerender(element()) };
};
const reason = () => screen.getByLabelText("Alasan (opsional)") as HTMLTextAreaElement;
// The change validation of the resolver is async, and the page renders the change after it.
const fillReason = async () => {
    fireEvent.change(reason(), { target: { value: "Dua pengiriman" } });
    await act(async () => { await new Promise((done) => setTimeout(done, 0)); });
};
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

describe("refusals (AC29, BR20)", () => {
    test("AC29: a 422 shows the S4-1 BR11 cause with its owner and action, and keeps the input", async () => {
        const { again } = renderPage();
        await fillReason();
        const blocked = new ApiClientError(422, "Ditolak", { success: false, code: "PO_ACTION_BLOCKED", details: { blockers: [{ cause: "ONE_ACTIVE_PO_PER_MONTH", owners: ["PURCHASE_STAFF"], action: "MOVE_MANUAL_LINES", item_slugs: ["label"], details: null }] } });
        outcome = { ...idleOutcome(), status: "failure", firstSendFailure: rejection(blocked) };
        again();
        expect(await screen.findByText("Satu item hanya di satu PO aktif per bulan")).toBeTruthy();
        expect(reason().value).toBe("Dua pengiriman");
    });

    test("a stale version shows the page Alert with Muat Ulang, which reads the draft again", async () => {
        const { again } = renderPage();
        await fillReason();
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
        renderPage();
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
        await waitFor(() => expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/$slug", params: { slug: "dpo-010" } }));
        expect(store.get(notificationAtom).message).toBe("Draft dipisah menjadi 2 draft");
    });

    test("a draft that is not Mixed Priority shows the cause of the preview and cannot be split", async () => {
        previewAnswer = { drafts: [], blockers: [{ cause: "NOT_MIXED_PRIORITY", owners: ["PURCHASE_STAFF"], action: "USE_LINE_SPLIT", item_slugs: [], details: null }] };
        renderPage();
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
        await fillReason();
        fireEvent.click(split());
        await waitFor(() => expect(submitMock).toHaveBeenCalledWith(expect.objectContaining({ reason: "Dua pengiriman" })));
    });
});

describe("Pisah Priority page: Batal (shared footer)", () => {
    test("unchanged: Batal leaves to the detail of the draft", () => {
        renderPage();
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/$slug", params: { slug: "dpo-010" } });
    });

    test("changed: Batal asks Buang perubahan? and Buang leaves", async () => {
        renderPage();
        await fillReason();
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
