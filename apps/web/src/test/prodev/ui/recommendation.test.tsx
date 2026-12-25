/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ResponseProdevProjectionDTO } from "@erp/shared/prodev/projection.schema";
import type { ResponseProdevRecommendationDTO } from "@erp/shared/prodev/recommendation.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { ApiClientError } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { errorAtom } from "@/shared/store";
import { WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";
import { newFlowUnit, PRODEV_UNIT, withMaker } from "@/test/forecast/recommendation/unit-panel.fixtures";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { formatSignOffPeriod } from "@/lib/utils/print-signature";

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const ID = "0b9e4a52-1f0c-4a6e-8b7e-2f5d3c1a9e10";
const KEY = "2f3c8f6e-7b1e-4b8e-9a52-0f6e2d1a4c33";
const ITEM_A = "33333333-3333-4333-8333-333333333333";
const ITEM_B = "44444444-4444-4444-8444-444444444444";

const hooks = vi.hoisted(() => ({
    recommendation: {
        data: undefined as unknown,
        isLoading: false,
        isError: false,
        isFetching: false,
        refetch: vi.fn(),
    },
    recommendationParams: vi.fn(),
    // The URL state hook has its own logic test; the tab test fakes it.
    urlState: {
        search: "",
        setSearch: vi.fn(),
        queryParams: { page: 1, take: 20, search: undefined as string | undefined },
        period: { month: 1, year: 2000 },
        setPeriod: vi.fn(),
        setPage: vi.fn(),
        setPageSize: vi.fn(),
    },
    projectionRefetch: vi.fn(),
    print: vi.fn(),
    signOff: { data: undefined as unknown, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() },
    sign: { mutateAsync: vi.fn(), isPending: false, error: null as unknown, reset: vi.fn() },
    revoke: { mutateAsync: vi.fn(), isPending: false },
    approverSign: { mutateAsync: vi.fn(), isPending: false, error: null as unknown, reset: vi.fn() },
    approverRevoke: { mutateAsync: vi.fn(), isPending: false },
    saveCorrections: vi.fn(),
    discard: vi.fn(),
    upsert: vi.fn(),
    finish: vi.fn(),
    /** The unit of the new flow in the stage Menunggu Approval with a maker (T59: the dialogs and the Sheet button of the tab). */
    waitingApproval: false,
}));

vi.mock("@/features/prodev/use.projection", () => ({
    useProdevRecommendation: (id: string, params: unknown) => {
        hooks.recommendationParams(id, params);
        return hooks.recommendation;
    },
    useProdevRecommendationState: () => hooks.urlState,
    useProdevProjection: () => ({ refetch: hooks.projectionRefetch }),
    useActionProdevProjection: () => ({
        saveCorrections: { mutateAsync: hooks.saveCorrections, isPending: false },
        discardWorkOrders: { mutateAsync: hooks.discard, isPending: false },
        finish: { mutateAsync: hooks.finish, isPending: false },
    }),
    useFormProdevWorkOrder: () => ({ mutateAsync: hooks.upsert, isPending: false, idempotencyKey: KEY }),
}));

// The sign-off hooks have their own tests; this tab test fakes them and checks the wiring.
vi.mock("@/features/prodev/sign-off/use.sign-off", () => ({
    useProdevSignOff: () => hooks.signOff,
    useActionProdevSignOff: () => hooks.sign,
    useActionProdevRevokeSignOff: () => hooks.revoke,
    useActionProdevApproverSignOff: () => hooks.approverSign,
    useActionProdevApproverRevokeSignOff: () => hooks.approverRevoke,
    useActionProdevRecommendationPrint: () => ({ printPdf: hooks.print, isPending: false }),
}));
// The unit panel host and the lock read the unit of the Recommendation module. This tab test checks the legacy panel,
// so the unit is a LEGACY unit whose stage is the stage of the faked sign-off view (BR20).
vi.mock("@/features/forecast/recommendation/use.recommendation", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/forecast/recommendation/use.recommendation")>()),
    useRecommendationUnit: () => ({
        data: hooks.waitingApproval
            ? newFlowUnit({ stage: "WAITING_APPROVAL", unit: PRODEV_UNIT, label: "Prodev Aurora Januari 2027", ...withMaker("Rina PPIC") })
            : { flow: "LEGACY", legacy_finished: false, blockers: [], stage: (hooks.signOff.data as { stage?: string } | undefined)?.stage ?? "DRAFT" },
        isLoading: false, isError: false, isFetching: false, refetch: vi.fn(),
    }),
}));
vi.mock("@/features/me/signature/use.signature", () => ({
    useSignature: () => ({ data: null, isLoading: false, isError: false, refetch: vi.fn() }),
    useSignatureImageRetry: () => ({ imageFailed: false, onImageError: vi.fn(), resetImageRetry: vi.fn() }),
}));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a href="/me">{children}</a> }));

import { FinishAction } from "@/features/prodev/components/detail/finish-action";
import { RecommendationTab } from "@/features/prodev/components/recommendation";

const NOW = new Date();
const MONTH = NOW.getMonth() + 1;
const YEAR = NOW.getFullYear();

function row(overrides: Partial<ResponseProdevRecommendationDTO> = {}): ResponseProdevRecommendationDTO {
    return {
        item_id: ITEM_A,
        sku: "RM-A",
        name: "Botol 100",
        item_type: "RM",
        uom: "pcs",
        monthly_need: [],
        need_quantity: 100,
        safety_quantity: 10,
        target_quantity: 110,
        correction: null,
        approved_quantity: 30,
        recommendation_quantity: 80,
        work_orders: [],
        ...overrides,
    };
}

const rowA = row();
const rowB = row({
    item_id: ITEM_B,
    sku: "PRF-1",
    name: "Parfum",
    item_type: "FG",
    uom: "ml",
    need_quantity: 50,
    safety_quantity: 5,
    target_quantity: 150,
    correction: { quantity: 150, reason: "promo", version: 4, updated_by: "Mika", updated_at: new Date("2026-11-02T03:00:00Z") },
    approved_quantity: 150,
    recommendation_quantity: 0,
    work_orders: [
        { id: 7, version: 2, month: MONTH, year: YEAR, status: "DRAFT", quantity: 40 },
        { id: 8, version: 5, month: 12, year: 2030, status: "APPROVED", quantity: 110 },
    ],
});

function setRows(items: ResponseProdevRecommendationDTO[], total = items.length) {
    hooks.recommendation.data = { items, total, page: 1, take: 20, query: { page: 1, take: 20 } };
}

function makeUser(permissions: string[]): AuthUser {
    return {
        id: "u1",
        email: "a@b.com",
        status: "ACTIVE",
        role: "STAFF",
        permissions,
        profile: { first_name: "Mika", last_name: null, photo: null },
    } as AuthUser;
}

const READ = [PERMISSIONS.prodev.read];
const MANAGE = [PERMISSIONS.prodev.read, PERMISSIONS.prodev.manage];
const FINISH = [PERMISSIONS.prodev.read, PERMISSIONS.prodev.finish];

function renderTab(options: { permissions?: string[]; canEdit?: boolean } = {}) {
    const store = createStore();
    store.set(currentUserAtom, makeUser(options.permissions ?? MANAGE));
    // The tab mounts the Sheet "Persetujuan Bulan" (T59), whose hooks need a query client.
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const tree = () => (
        <JotaiProvider store={store}>
            <QueryClientProvider client={client}>
                <RecommendationTab id={ID} canEdit={options.canEdit ?? true} />
            </QueryClientProvider>
        </JotaiProvider>
    );
    const view = render(tree());
    // The URL state is faked: a change of `hooks.urlState.period` plus `rerender` is a Back or Forward of the browser.
    return { store, rerender: () => view.rerender(tree()) };
}

function projection(overrides: Partial<ResponseProdevProjectionDTO> = {}): ResponseProdevProjectionDTO {
    return { id: ID, status: "OPEN", group_name: "Grup Aurora", group_adopted: false, ...overrides } as ResponseProdevProjectionDTO;
}

function renderFinish(options: { permissions?: string[]; status?: "OPEN" | "FINISHED" } = {}) {
    const store = createStore();
    store.set(currentUserAtom, makeUser(options.permissions ?? FINISH));
    render(
        <JotaiProvider store={store}>
            <FinishAction projection={projection({ status: options.status ?? "OPEN" })} />
        </JotaiProvider>,
    );
    return { store };
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const queryButton = (name: string | RegExp) => screen.queryByRole("button", { name });

async function selectRows(...names: string[]) {
    for (const name of names) fireEvent.click(await screen.findByRole("checkbox", { name: `Pilih ${name}` }));
}

beforeEach(() => {
    vi.clearAllMocks();
    hooks.recommendation.isLoading = false;
    hooks.recommendation.isError = false;
    hooks.recommendation.isFetching = false;
    hooks.waitingApproval = false;
    hooks.urlState.search = "";
    hooks.urlState.queryParams = { page: 1, take: 20, search: undefined };
    hooks.urlState.period = { month: MONTH, year: YEAR };
    setRows([rowA, rowB]);
    hooks.signOff.data = { status: "UNSIGNED", fingerprint: "7".repeat(64), signer_name: null, signer_email: null, signature_url: null, signed_at: null, approvers: [], ...WORKFLOW_FIELDS };
    hooks.sign.mutateAsync.mockResolvedValue(undefined);
    hooks.revoke.mutateAsync.mockResolvedValue(undefined);
    hooks.approverSign.mutateAsync.mockResolvedValue(undefined);
    hooks.approverRevoke.mutateAsync.mockResolvedValue(undefined);
    hooks.saveCorrections.mockResolvedValue({ items: [] });
    hooks.discard.mockResolvedValue({ discarded_count: 1, work_order_ids: [7] });
    hooks.upsert.mockResolvedValue({ results: [] });
    hooks.finish.mockResolvedValue({ status: "FINISHED" });
});

describe("prodev Rekomendasi RM, table", () => {
    it("asks for the first page of 20 and shows the Prodev columns without stock, Di QC, or Open PO (BR6)", () => {
        renderTab();

        expect(hooks.recommendationParams.mock.calls[0]).toEqual([ID, { page: 1, take: 20, search: undefined }]);
        const headers = screen.getAllByRole("columnheader").map((header) => header.textContent);
        expect(headers).toEqual([
            "Pilih",
            "SKU",
            "Nama",
            "Satuan",
            "Kebutuhan Proyeksi",
            "Safety",
            "Target (koreksi)",
            "Sudah dipesan",
            "Rekomendasi",
            "WO Prodev",
            "Priority",
            "Aksi baris",
        ]);
        expect(headers.join(" ")).not.toMatch(/stok|stock|qc|open po/i);
    });

    it("shows the SKU, name with its FG or RM badge, unit, need, safety, target, approved, and recommendation for a row (AC13)", () => {
        renderTab();

        const cells = within(screen.getByRole("row", { name: /Botol 100/ }))
            .getAllByRole("cell")
            .map((cell) => cell.textContent);
        expect(cells.slice(1, 9)).toEqual(["RM-A", "Botol 100RM", "pcs", "100", "10", "110", "30", "80"]);
        const second = within(screen.getByRole("row", { name: /Parfum/ })).getAllByRole("cell")[2];
        expect(second?.textContent).toBe("ParfumFG");
    });

    it("keeps no stock, 'Di QC', or Open PO column for an FG material row either (BR6)", () => {
        setRows([row({ item_type: "FG" })]);
        renderTab();

        expect(screen.getAllByRole("columnheader").map((header) => header.textContent).join(" ")).not.toMatch(/stok|stock|qc|open po/i);
    });

    it("marks a corrected target and lists the Work Orders with their status", () => {
        renderTab();

        const corrected = screen.getByRole("row", { name: /Parfum/ });
        expect(within(corrected).getByText("Koreksi")).toBeDefined();
        expect(within(corrected).getByText(/Draft/)).toBeDefined();
        expect(within(corrected).getByText(/Approved/)).toBeDefined();
    });

    it("shows loading, error with retry, and the empty state", () => {
        hooks.recommendation.isLoading = true;
        hooks.recommendation.data = undefined;
        const withClient = (ui: React.ReactNode) => (
            <JotaiProvider store={createStore()}>
                <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>
            </JotaiProvider>
        );
        const first = render(withClient(<RecommendationTab id={ID} canEdit />));
        expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
        first.unmount();

        hooks.recommendation.isLoading = false;
        hooks.recommendation.isError = true;
        const second = render(withClient(<RecommendationTab id={ID} canEdit />));
        fireEvent.click(button("Coba lagi"));
        expect(hooks.recommendation.refetch).toHaveBeenCalledTimes(1);
        second.unmount();

        hooks.recommendation.isError = false;
        setRows([]);
        renderTab();
        expect(screen.getByText("Belum ada rekomendasi material")).toBeDefined();
    });

    // Elements row: Search by SKU or name.
    it("hands the typed SKU or name to the URL state hook", () => {
        renderTab();

        fireEvent.change(screen.getByLabelText("Cari SKU atau nama"), { target: { value: "botol" } });

        expect(hooks.urlState.setSearch.mock.calls).toEqual([["botol"]]);
    });

    it("says that no material matches the search", () => {
        hooks.urlState.queryParams = { page: 1, take: 20, search: "zzz" };
        setRows([]);

        renderTab();

        expect(screen.getByText("Tidak ada material yang cocok")).toBeDefined();
    });

    it("asks for the page, take, and search that the URL holds", () => {
        hooks.urlState.queryParams = { page: 3, take: 50, search: "botol" };

        renderTab();

        expect(hooks.recommendationParams.mock.calls[0]).toEqual([ID, { page: 3, take: 50, search: "botol" }]);
    });

    it("writes a new Work Order period to the URL state hook", () => {
        renderTab();

        fireEvent.click(screen.getByRole("button", { name: /Periode|Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember/ }));
        fireEvent.click(screen.getByRole("button", { name: "Jan" }));

        expect(hooks.urlState.setPeriod).toHaveBeenCalledTimes(1);
    });

    // T61 r2 (R1-R2-F1, FS01, BR3): a holder of forecast:rm:submit without prodev:manage must reach the period of the WO to change.
    it("shows the period picker to a Priority holder who cannot edit, and keeps the edit buttons off", () => {
        renderTab({ permissions: [PERMISSIONS.prodev.read, PERMISSIONS.forecastRm.submit], canEdit: false });

        expect(screen.getByText("Periode WO")).toBeTruthy();
        expect(queryButton("Bulk koreksi")).toBeNull();
        expect(queryButton("Buat Draft WO")).toBeNull();
    });

    // T61 r2 (R1-R2-F2, FD04, BR2): the selection belongs to its period, also when Back or Forward changes the URL.
    it("drops the selection when the period of the URL changes without the picker", async () => {
        const view = renderTab();
        await selectRows("RM-A");
        expect((screen.getByRole("checkbox", { name: "Pilih RM-A" }) as HTMLElement).getAttribute("aria-checked")).toBe("true");

        hooks.urlState.period = { month: MONTH === 12 ? 1 : MONTH + 1, year: YEAR };
        view.rerender();

        expect((screen.getByRole("checkbox", { name: "Pilih RM-A" }) as HTMLElement).getAttribute("aria-checked")).toBe("false");
        expect((button("Bulk koreksi") as HTMLButtonElement).disabled).toBe(true);
    });

    // T61 r3 (S1-R3-F5, FD04): Back and then Forward must not bring the selection of the first visit back.
    it("keeps the selection gone after Back and Forward to the same period", async () => {
        const view = renderTab();
        await selectRows("RM-A");
        const february = hooks.urlState.period;

        hooks.urlState.period = { month: february.month === 12 ? 1 : february.month + 1, year: february.year };
        view.rerender();
        hooks.urlState.period = february;
        view.rerender();

        expect((screen.getByRole("checkbox", { name: "Pilih RM-A" }) as HTMLElement).getAttribute("aria-checked")).toBe("false");
    });

    it("hides every edit control when the user cannot edit", () => {
        renderTab({ permissions: READ, canEdit: false });

        expect(screen.queryAllByRole("checkbox")).toEqual([]);
        expect(queryButton("Bulk koreksi")).toBeNull();
        expect(queryButton("Buat Draft WO")).toBeNull();
        expect(queryButton(/Buang draft/)).toBeNull();
    });
});

describe("prodev Rekomendasi RM, corrections", () => {
    it("keeps the bulk actions off until a row is selected", () => {
        renderTab();

        expect((button("Bulk koreksi") as HTMLButtonElement).disabled).toBe(true);
        expect((button("Buat Draft WO") as HTMLButtonElement).disabled).toBe(true);
    });

    it("sends the target, the reason, and the version of each row; an empty target clears it", async () => {
        renderTab();
        await selectRows("RM-A", "PRF-1");

        fireEvent.click(button("Bulk koreksi"));
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText("Target RM-A"), { target: { value: "150,5" } });
        fireEvent.change(within(dialog).getByLabelText("Alasan RM-A"), { target: { value: " promo " } });
        fireEvent.change(within(dialog).getByLabelText("Target PRF-1"), { target: { value: "" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));

        await waitFor(() =>
            expect(hooks.saveCorrections.mock.calls).toEqual([
                [
                    {
                        id: ID,
                        body: {
                            rows: [
                                { item_id: ITEM_A, quantity: 150.5, reason: "promo", version: 0 },
                                { item_id: ITEM_B, quantity: null, reason: "promo", version: 4 },
                            ],
                        },
                    },
                ],
            ]),
        );
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    });

    it("blocks Simpan on a target that is not a number", async () => {
        renderTab();
        await selectRows("RM-A");

        fireEvent.click(button("Bulk koreksi"));
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText("Target RM-A"), { target: { value: "abc" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));

        expect(await within(dialog).findByText("Target harus berupa angka")).toBeDefined();
        expect(hooks.saveCorrections).not.toHaveBeenCalled();
    });

    it("shows a toast, closes the dialog, and reloads when the save answers 409", async () => {
        hooks.saveCorrections.mockRejectedValueOnce(new ApiClientError(409, "Versi koreksi sudah berubah"));
        const { store } = renderTab();
        await selectRows("RM-A");

        fireEvent.click(button("Bulk koreksi"));
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText("Target RM-A"), { target: { value: "90" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(store.get(errorAtom).message).toBe("Versi koreksi sudah berubah"));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(hooks.recommendation.refetch).toHaveBeenCalledTimes(1);
    });

    it("shows a 422 detail on the row and keeps the dialog open", async () => {
        hooks.saveCorrections.mockRejectedValueOnce(
            new ApiClientError(422, "Validasi gagal", {
                details: [{ path: "rows.0.quantity", message: "Maksimal 2 angka desimal" }],
            }),
        );
        renderTab();
        await selectRows("RM-A");

        fireEvent.click(button("Bulk koreksi"));
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText("Target RM-A"), { target: { value: "90" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));

        expect(await within(dialog).findByText("Maksimal 2 angka desimal")).toBeDefined();
        expect(screen.getByRole("dialog")).toBeDefined();
    });
});

describe("prodev Rekomendasi RM, draft Work Orders", () => {
    it("starts a new row at the recommendation and an existing draft at its quantity, with its id and version", async () => {
        renderTab();
        await selectRows("RM-A", "PRF-1");

        fireEvent.click(button("Buat Draft WO"));
        const dialog = await screen.findByRole("dialog");

        expect((within(dialog).getByLabelText("Kuantitas RM-A") as HTMLInputElement).value).toBe("80");
        expect((within(dialog).getByLabelText("Kuantitas PRF-1") as HTMLInputElement).value).toBe("40");
    });

    it("upserts the rows for the chosen period; the hook adds the key", async () => {
        renderTab();
        await selectRows("RM-A", "PRF-1");

        fireEvent.click(button("Buat Draft WO"));
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText("Kuantitas RM-A"), { target: { value: "75,5" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));

        await waitFor(() =>
            expect(hooks.upsert.mock.calls).toEqual([
                [
                    {
                        id: ID,
                        body: {
                            rows: [
                                { item_id: ITEM_A, month: MONTH, year: YEAR, quantity: 75.5, expected_work_order_id: null, expected_version: null },
                                { item_id: ITEM_B, month: MONTH, year: YEAR, quantity: 40, expected_work_order_id: 7, expected_version: 2 },
                            ],
                        },
                    },
                ],
            ]),
        );
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    });

    it("blocks Simpan on an empty quantity", async () => {
        renderTab();
        await selectRows("RM-A");

        fireEvent.click(button("Buat Draft WO"));
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText("Kuantitas RM-A"), { target: { value: "" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));

        expect(await within(dialog).findByText("Kuantitas wajib diisi")).toBeDefined();
        expect(hooks.upsert).not.toHaveBeenCalled();
    });

    it("shows a toast, closes the dialog, and reloads when the upsert answers 409", async () => {
        hooks.upsert.mockRejectedValueOnce(new ApiClientError(409, "Work Order sudah disetujui"));
        const { store } = renderTab();
        await selectRows("RM-A");

        fireEvent.click(button("Buat Draft WO"));
        const dialog = await screen.findByRole("dialog");
        fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(store.get(errorAtom).message).toBe("Work Order sudah disetujui"));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(hooks.recommendation.refetch).toHaveBeenCalledTimes(1);
    });
});

describe("prodev Rekomendasi RM, discard draft", () => {
    it("offers the discard only on a row with a draft", () => {
        renderTab();

        expect(within(screen.getByRole("row", { name: /Botol 100/ })).queryByRole("button", { name: /Buang draft/ })).toBeNull();
        expect(within(screen.getByRole("row", { name: /Parfum/ })).getByRole("button", { name: "Buang draft PRF-1" })).toBeDefined();
    });

    it("discards the draft with its version only after the confirmation", async () => {
        renderTab();

        fireEvent.click(button("Buang draft PRF-1"));
        expect(hooks.discard).not.toHaveBeenCalled();
        expect(await screen.findByText("Draft WO yang dipilih akan dihapus.")).toBeDefined();
        fireEvent.click(await screen.findByRole("button", { name: "Buang Draft" }));

        await waitFor(() => expect(hooks.discard.mock.calls).toEqual([[{ id: ID, body: { rows: [{ work_order_id: 7, expected_version: 2 }] } }]]));
    });

    it("shows a toast and reloads when the discard answers 409", async () => {
        hooks.discard.mockRejectedValueOnce(new ApiClientError(409, "Work Order sudah disetujui"));
        const { store } = renderTab();

        fireEvent.click(button("Buang draft PRF-1"));
        fireEvent.click(await screen.findByRole("button", { name: "Buang Draft" }));

        await waitFor(() => expect(store.get(errorAtom).message).toBe("Work Order sudah disetujui"));
        expect(hooks.recommendation.refetch).toHaveBeenCalledTimes(1);
    });
});

// A raw error (a parse failure, a network library message) can name internals. The toast shows only an
// ApiClientError message; any other error gets a fixed Indonesian text (security F4).
describe("prodev error toasts, non-API errors", () => {
    const INTERNAL = "Cannot read properties of undefined (reading 'items')";

    it("shows a generic text when the corrections save throws a plain error", async () => {
        hooks.saveCorrections.mockRejectedValueOnce(new Error(INTERNAL));
        const { store } = renderTab();
        await selectRows("RM-A");

        fireEvent.click(button("Bulk koreksi"));
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText("Target RM-A"), { target: { value: "90" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(store.get(errorAtom).message).toBe("Gagal menyimpan koreksi"));
    });

    it("shows a generic text when the draft Work Order save throws a plain error", async () => {
        hooks.upsert.mockRejectedValueOnce(new Error(INTERNAL));
        const { store } = renderTab();
        await selectRows("RM-A");

        fireEvent.click(button("Buat Draft WO"));
        const dialog = await screen.findByRole("dialog");
        fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(store.get(errorAtom).message).toBe("Gagal menyimpan draft Work Order"));
    });

    it("shows a generic text when the discard throws a plain error", async () => {
        hooks.discard.mockRejectedValueOnce(new Error(INTERNAL));
        const { store } = renderTab();

        fireEvent.click(button("Buang draft PRF-1"));
        fireEvent.click(await screen.findByRole("button", { name: "Buang Draft" }));

        await waitFor(() => expect(store.get(errorAtom).message).toBe("Gagal membuang draft Work Order"));
    });

    it("shows a generic text when the finish throws a plain error", async () => {
        hooks.finish.mockRejectedValueOnce(new Error(INTERNAL));
        const { store } = renderFinish();

        fireEvent.click(button("Selesai Proyeksi"));
        fireEvent.click(await screen.findByRole("button", { name: "Ya, Selesaikan" }));

        await waitFor(() => expect(store.get(errorAtom).message).toBe("Gagal menyelesaikan proyeksi"));
    });

    it("keeps the backend message of a 403 on the finish", async () => {
        hooks.finish.mockRejectedValueOnce(new ApiClientError(403, "Anda tidak punya akses"));
        const { store } = renderFinish();

        fireEvent.click(button("Selesai Proyeksi"));
        fireEvent.click(await screen.findByRole("button", { name: "Ya, Selesaikan" }));

        await waitFor(() => expect(store.get(errorAtom).message).toBe("Anda tidak punya akses"));
    });
});

describe("prodev finish action", () => {
    it("shows the button only for prodev:finish on an OPEN Projection", () => {
        renderFinish({ permissions: READ });
        expect(queryButton("Selesai Proyeksi")).toBeNull();
    });

    it("hides the button on a FINISHED Projection", () => {
        renderFinish({ status: "FINISHED" });
        expect(queryButton("Selesai Proyeksi")).toBeNull();
    });

    it("finishes only after the confirmation that names the effect", async () => {
        renderFinish();

        fireEvent.click(button("Selesai Proyeksi"));
        expect(hooks.finish).not.toHaveBeenCalled();
        expect(await screen.findByText("FG item akan berstatus ACTIVE dan masuk forecast reguler.")).toBeDefined();
        fireEvent.click(await screen.findByRole("button", { name: "Ya, Selesaikan" }));

        await waitFor(() => expect(hooks.finish.mock.calls).toEqual([[ID]]));
    });

    it("shows a toast and reloads the Projection when the finish answers 409 (a draft blocks it)", async () => {
        hooks.finish.mockRejectedValueOnce(new ApiClientError(409, "Masih ada draft Work Order"));
        const { store } = renderFinish();

        fireEvent.click(button("Selesai Proyeksi"));
        fireEvent.click(await screen.findByRole("button", { name: "Ya, Selesaikan" }));

        await waitFor(() => expect(store.get(errorAtom).message).toBe("Masih ada draft Work Order"));
        expect(hooks.projectionRefetch).toHaveBeenCalledTimes(1);
    });
});

describe("prodev Rekomendasi RM, signatures and print (AC4, AC6, AC34)", () => {
    it("prints the shown page and the Periode WO month with Cetak / PDF", () => {
        renderTab();

        fireEvent.click(button("Cetak / PDF"));

        expect(hooks.print.mock.calls).toEqual([[{ page: 1, take: 20, search: undefined }, { month: MONTH, year: YEAR }]]);
    });

    it("keeps Cetak / PDF for a reader who cannot edit, and places it before the Draft WO button", () => {
        renderTab({ permissions: READ, canEdit: false });

        expect(button("Cetak / PDF")).toBeTruthy();
        expect(queryButton("Buat Draft WO")).toBeNull();
        cleanup();
        renderTab();
        const labels = screen.getAllByRole("button").map((item) => item.textContent);
        expect(labels.indexOf("Cetak / PDF")).toBeGreaterThan(-1);
        expect(labels.indexOf("Cetak / PDF")).toBeLessThan(labels.indexOf("Buat Draft WO"));
    });

    it("shows the unsigned box and the sign button to prodev:manage, also when the tab cannot edit (A4)", () => {
        renderTab({ permissions: MANAGE, canEdit: false });

        expect(screen.getByText("Belum ditandatangani")).toBeTruthy();
        expect(button("Tandatangani")).toBeTruthy();
    });

    it("hides the sign button from a reader without prodev:manage", () => {
        renderTab({ permissions: READ });

        expect(screen.getByText("Belum ditandatangani")).toBeTruthy();
        expect(queryButton("Tandatangani")).toBeNull();
    });

    it("signs the Periode WO month with the fingerprint of the view", async () => {
        renderTab();

        fireEvent.click(button("Tandatangani"));
        fireEvent.click((await screen.findAllByRole("button", { name: "Tandatangani" })).at(-1) as HTMLElement);

        await waitFor(() => expect(hooks.sign.mutateAsync).toHaveBeenCalledWith({ month: MONTH, year: YEAR, fingerprint: "7".repeat(64) }));
    });

    it("revokes the Periode WO month", async () => {
        hooks.signOff.data = { status: "VALID", fingerprint: "7".repeat(64), signer_name: "Mika", signer_email: "a@b.com", signature_url: null, signed_at: new Date("2026-11-23T03:15:00.000Z"), approvers: [], ...WORKFLOW_FIELDS, stage: "DIAJUKAN" };
        renderTab();

        fireEvent.click(button("Batalkan tanda tangan"));
        fireEvent.click((await screen.findAllByRole("button", { name: "Batalkan tanda tangan" })).at(-1) as HTMLElement);

        await waitFor(() => expect(hooks.revoke.mutateAsync).toHaveBeenCalledWith({ month: MONTH, year: YEAR }));
    });
});

const APPROVER = [PERMISSIONS.prodev.read, PERMISSIONS.purchase.localCandidateApprove];
const submitted = (patch: Record<string, unknown> = {}) => ({
    status: "VALID", fingerprint: "7".repeat(64), signer_name: "Mika", signer_email: "a@b.com", signature_url: null,
    signed_at: new Date("2026-11-23T03:15:00.000Z"), approvers: [], ...WORKFLOW_FIELDS, stage: "DIAJUKAN", ...patch,
});

describe("prodev Rekomendasi RM, workflow stages (AC40, AC43, AC45)", () => {
    it("shows the stage pill", () => {
        hooks.signOff.data = submitted();
        renderTab();

        expect(screen.getByText("Diajukan")).toBeTruthy();
    });

    it("locks Buat Draft WO and the discard button once the unit is submitted, with the hint", async () => {
        hooks.signOff.data = submitted();
        renderTab();
        await selectRows("RM-A");

        expect((button("Buat Draft WO") as HTMLButtonElement).disabled).toBe(true);
        expect((button("Bulk koreksi") as HTMLButtonElement).disabled).toBe(true);
        expect((button(/Buang draft/) as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByText("Rekomendasi sudah diajukan. Batalkan tanda tangan dulu.")).toBeTruthy();
    });

    it("locks Bulk koreksi when the unit is released (BR22)", async () => {
        hooks.signOff.data = submitted({ stage: "DIRILIS", all_approved: true });
        renderTab();
        await selectRows("RM-A");

        expect((button("Bulk koreksi") as HTMLButtonElement).disabled).toBe(true);
    });

    it("does not lock a DRAFT unit and shows no hint", async () => {
        renderTab();
        await selectRows("RM-A");

        expect((button("Buat Draft WO") as HTMLButtonElement).disabled).toBe(false);
        expect((button("Bulk koreksi") as HTMLButtonElement).disabled).toBe(false);
        expect(screen.queryByText("Rekomendasi sudah diajukan. Batalkan tanda tangan dulu.")).toBeNull();
    });

    it("lets an approver with any candidate-approve key sign Diketahui with the fingerprint of the view", async () => {
        hooks.signOff.data = submitted({ all_approved: true });
        renderTab({ permissions: APPROVER, canEdit: false });

        fireEvent.click(button("Tandatangani (Diketahui)"));
        fireEvent.click((await screen.findAllByRole("button", { name: "Tandatangani" })).at(-1) as HTMLElement);

        await waitFor(() => expect(hooks.approverSign.mutateAsync).toHaveBeenCalledWith({ month: MONTH, year: YEAR, fingerprint: "7".repeat(64) }));
    });

    it("revokes the approver sign-off of a released unit", async () => {
        hooks.signOff.data = submitted({ stage: "DIRILIS", all_approved: true, approver_sign_off: { signer_name: "Nama E", signature_url: null, signed_at: new Date("2026-11-25T03:00:00.000Z") } });
        renderTab({ permissions: APPROVER, canEdit: false });

        fireEvent.click(button("Batalkan tanda tangan"));
        fireEvent.click((await screen.findAllByRole("button", { name: "Batalkan tanda tangan" })).at(-1) as HTMLElement);

        await waitFor(() => expect(hooks.approverRevoke.mutateAsync).toHaveBeenCalledWith({ month: MONTH, year: YEAR }));
    });
});

// T59 sweep, ui.md → Unit panel and Header button "Persetujuan Bulan" (AC7, AC17, permission matrix).
describe("prodev Rekomendasi RM, the new-flow unit: dialogs and Persetujuan Bulan", () => {
    const APPROVE = [PERMISSIONS.prodev.read, PERMISSIONS.forecastRm.approve];
    const renderNewFlow = (permissions: string[]) => renderTab({ permissions, canEdit: false });

    it("a Manager SC opens the Tolak dialog of the unit panel and sees the header button Persetujuan Bulan", async () => {
        hooks.waitingApproval = true;
        renderNewFlow(APPROVE);
        const panel = await screen.findByRole("region", { name: "Rekomendasi unit" });

        fireEvent.click(within(panel).getByRole("button", { name: "Tolak" }));

        expect(await screen.findByRole("dialog", { name: "Tolak Rekomendasi Prodev Aurora Januari 2027?" })).toBeTruthy();
        expect(screen.getByText("Persetujuan Bulan")).toBeTruthy();
    });

    it("a reader without forecast:rm:approve sees no Persetujuan Bulan button (permission matrix: deny)", async () => {
        hooks.waitingApproval = true;
        renderNewFlow(READ);
        await screen.findByRole("region", { name: "Rekomendasi unit" });

        expect(queryButton("Persetujuan Bulan")).toBeNull();
    });

    it("Persetujuan Bulan opens the Sheet for the Periode WO of the tab", async () => {
        renderNewFlow(APPROVE);

        fireEvent.click(await screen.findByRole("button", { name: "Persetujuan Bulan" }));

        const sheet = await screen.findByRole("dialog", { name: "Persetujuan Rekomendasi" });
        expect(within(sheet).getByRole("button", { name: `Bulan: ${formatSignOffPeriod(MONTH, YEAR)}` })).toBeTruthy();
    });
});
