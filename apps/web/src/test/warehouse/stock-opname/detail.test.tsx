/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { ReactNode } from "react";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import type {
    ResponseStockOpnameDTO,
    ResponseStockOpnameItemDTO,
} from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import type { WarehouseNextStepDTO } from "@erp/shared/warehouse/next-step.schema";

const blockerMock = vi.hoisted(() => ({
    lastConfig: null as { disabled?: boolean } | null,
    status: "idle" as "idle" | "blocked",
    proceed: vi.fn(),
    reset: vi.fn(),
}));

vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        useNavigate: () => vi.fn(),
        useBlocker: (config: { disabled?: boolean }) => {
            blockerMock.lastConfig = config;
            return {
                status: blockerMock.status,
                proceed: blockerMock.proceed,
                reset: blockerMock.reset,
            };
        },
        Link: ({ to, children, ...props }: { to: string; children: ReactNode }) => (
            <a href={to} {...props}>
                {children}
            </a>
        ),
    };
});

const perms = vi.hoisted(() => ({
    held: new Set<string>(["warehouse:opname:read", "warehouse:opname:write"]),
    isSuperAdmin: false,
}));

vi.mock("@/features/auth/use.permissions", () => {
    const has = (key: string) => perms.isSuperAdmin || perms.held.has(key);
    return {
        usePermissions: () => ({
            has,
            hasAny: (keys: string[]) => keys.some(has),
            hasAll: (keys: string[]) => keys.every(has),
            isSuperAdmin: perms.isSuperAdmin,
        }),
    };
});

vi.mock("@/components/providers/page-title", () => ({
    usePageTitle: vi.fn(),
}));

const hookMocks = vi.hoisted(() => ({
    idlePlanOutcome: () => ({ status: "idle", isSaving: false, resending: false, canResend: false, attempt: null, firstSendFailure: null, postReplayRejection: null, acknowledge: vi.fn(), checkData: vi.fn(), resend: vi.fn(), submit: vi.fn() }),
    correctionsTotal: 0,
    opname: null as ResponseStockOpnameDTO | null,
    items: [] as ResponseStockOpnameItemDTO[],
    start: vi.fn(),
    saveCounts: vi.fn(),
    returnedSubmit: vi.fn(),
    downloadTemplate: vi.fn(),
    previewCounts: vi.fn(),
    finish: vi.fn(),
    post: vi.fn(),
    approve: vi.fn(),
    returnOpname: vi.fn(),
    cancel: vi.fn(),
    refetchDetail: vi.fn(),
    refetchItems: vi.fn(),
    picOptionsSpy: vi.fn(),
    warehouseSpy: vi.fn(),
    itemState: {
        search: "",
        setSearch: vi.fn(),
        outsideOnly: false,
        setOutsideOnly: vi.fn(),
        uncountedOnly: false,
        setUncountedOnly: vi.fn(),
        sortBy: "code" as const,
        sortOrder: "asc" as const,
        onSort: vi.fn(),
        resetFilters: vi.fn(),
        hasActiveFilters: false,
        queryParams: {
            search: undefined,
            outside_only: false,
            uncounted_only: false,
            sortBy: "code" as const,
            sortOrder: "asc" as const,
        },
    },
}));

vi.mock("@/features/warehouse/stock-opname/use.stock-opname", () => ({
    useStockOpnameCorrections: () => ({ data: { total: hookMocks.correctionsTotal, items: [] } }),
    useStockOpname: () => ({
        opname: hookMocks.opname,
        opnames: undefined,
        isLoading: false,
        isFetching: false,
        isError: false,
        error: null,
        refetch: hookMocks.refetchDetail,
    }),
    useStockOpnameItems: () => ({
        items: hookMocks.items,
        total: hookMocks.items.length,
        loadedPages: 1,
        hasNextPage: false,
        isFetchingNextPage: false,
        fetchNextPage: vi.fn(),
        isLoading: false,
        isFetching: false,
        isError: false,
        error: null,
        refetch: hookMocks.refetchItems,
    }),
    useStockOpnameItemTableState: () => hookMocks.itemState,
    useStockOpnameCommandSlots: () => ({ add: undefined, correction: undefined, returnedSave: undefined }),
    useActionCorrectStockOpnameCounts: () => ({ status: "idle", isSaving: false, resending: false, canResend: false, firstSendFailure: null, postReplayRejection: null, attempt: null, acknowledge: vi.fn(), checkData: vi.fn(), resend: vi.fn(), submit: vi.fn() }),
    useActionSaveReturnedStockOpnameCounts: () => ({ status: "idle", isSaving: false, resending: false, canResend: false, firstSendFailure: null, postReplayRejection: null, acknowledge: vi.fn(), checkData: vi.fn(), resend: vi.fn(), submit: hookMocks.returnedSubmit }),
    useActionStockOpname: () => ({
        start: { mutateAsync: hookMocks.start, isPending: false },
        saveCounts: { mutateAsync: hookMocks.saveCounts, isPending: false },
        downloadTemplate: { mutateAsync: hookMocks.downloadTemplate, isPending: false },
        previewCounts: { mutateAsync: hookMocks.previewCounts, isPending: false },
        finish: { mutateAsync: hookMocks.finish, isPending: false },
        post: { mutateAsync: hookMocks.post, isPending: false },
        approve: { mutateAsync: hookMocks.approve, isPending: false },
        returnOpname: { mutateAsync: hookMocks.returnOpname, isPending: false },
        cancel: { mutateAsync: hookMocks.cancel, isPending: false },
        postIdempotencyKey: "11111111-1111-4111-8111-111111111111",
        resetPostIdempotencyKey: vi.fn(),
        approveIdempotencyKey: "22222222-2222-4222-8222-222222222222",
        resetApproveIdempotencyKey: vi.fn(),
    }),
    useActionCreateStockOpnamePlan: () => hookMocks.idlePlanOutcome(),
    useActionUpdateStockOpnamePlan: () => hookMocks.idlePlanOutcome(),
    useStockOpnamePicOptions: (warehouseSlug: string, search?: string) => {
        hookMocks.picOptionsSpy(warehouseSlug, search);
        return { data: [], isLoading: false };
    },
}));

vi.mock("@/features/warehouse/use.warehouse", () => ({
    useWarehouse: (params?: unknown) => {
        hookMocks.warehouseSpy(params);
        return {
            warehouses: { items: [], total: 0, page: 1, take: 100 },
            isLoading: false,
        };
    },
}));

import { StockOpnameDetail } from "@/features/warehouse/stock-opname/components/detail";
import { StockOpnameDetailHeader } from "@/features/warehouse/stock-opname/components/detail/header";

const BASE_OPNAME: ResponseStockOpnameDTO = {
    slug: "so-202611-00001",
    document_number: "SO-202611-00001",
    status: "COUNTING",
    warehouse: { slug: "gfg-sby", name: "Gudang FG SBY", type: ["FINISH_GOODS"] },
    scheduled_on: "2026-11-22",
    stock_period: "2026-11",
    count_month: "2026-11",
    count_round: 1,
    tolerance_pct: 2,
    pic: { id: "acc-pic", name: "Budi PJ" },
    created_by: "planner@erp.local",
    started_at: new Date("2026-11-22T08:00:00Z"),
    finished_at: null,
    posted_at: null,
    cancelled_at: null,
    cancel_reason: null,
    updated_at: new Date("2026-11-22T09:00:00Z"),
    summary: { item_count: 1, counted_count: 1, outside_count: null, accuracy_pct: null },
    decisions: [],
};

const BLIND_ITEM: ResponseStockOpnameItemDTO = {
    id: "11111111-1111-4111-8111-111111111111",
    entity_type: "FG",
    code: "FG-001",
    name: "Parfum A",
    counted_qty: 10,
    counted_at: new Date("2026-11-22T08:30:00Z"),
    system_qty: null,
    difference: null,
    difference_pct: null,
    within_tolerance: null,
};

// One open step as the server sends it in `next_steps`. The UI shows or hides it by `can_act` only.
function nextStep(
    code: WarehouseNextStepDTO["code"],
    options: {
        canAct?: boolean;
        reason?: WarehouseNextStepDTO["reason"];
        role?: WarehouseNextStepDTO["role"];
        warehouse?: string;
    } = {},
): WarehouseNextStepDTO {
    const canAct = options.canAct ?? true;
    const role = options.role ?? (code === "DECIDE" ? "head" : "pic");
    return {
        code,
        label: code,
        role,
        ...(role === "pic" ? { pic_name: "Budi PJ" } : {}),
        warehouse: { slug: "gfg-sby", name: options.warehouse ?? "Gudang FG SBY" },
        can_act: canAct,
        reason: canAct ? null : (options.reason ?? "ACTOR_RULE"),
    };
}

function cardLine(text: string): HTMLElement {
    const line = screen.getByText(text).closest("li");
    if (line === null) throw new Error(`Card line not found: ${text}`);
    return line;
}

function stepStates(stepper: HTMLElement): Array<string | undefined> {
    return Array.from(stepper.querySelectorAll("li")).map((item) => item.dataset.state);
}

function renderDetail(userId: string) {
    const store = createStore();
    const authUser: AuthUser = {
        id: userId,
        email: `${userId}@erp.local`,
        status: "ACTIVE",
        role: "STAFF",
        is_system: false,
        permissions: [...perms.held],
        profile: { first_name: userId, last_name: null, photo: null },
    };
    store.set(currentUserAtom, authUser);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // A function: a rerender needs fresh elements, or React skips the component and never reads the changed hook mock.
    const tree = () => (
        <JotaiProvider store={store}>
            <QueryClientProvider client={qc}>
                <StockOpnameDetail slug="so-202611-00001" />
            </QueryClientProvider>
        </JotaiProvider>
    );
    const result = render(tree());
    return { ...result, store, tree };
}

beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-11-22T10:00:00+07:00"));
    perms.held = new Set(["warehouse:opname:read", "warehouse:opname:write"]);
    perms.isSuperAdmin = false;
    blockerMock.lastConfig = null;
    blockerMock.status = "idle";
    hookMocks.correctionsTotal = 0;
    hookMocks.opname = BASE_OPNAME;
    hookMocks.items = [BLIND_ITEM];
    hookMocks.start.mockReset();
    hookMocks.post.mockReset();
    hookMocks.finish.mockReset();
    hookMocks.saveCounts.mockReset();
    hookMocks.returnedSubmit.mockReset();
    hookMocks.approve.mockReset();
    hookMocks.returnOpname.mockReset();
    hookMocks.cancel.mockReset();
    hookMocks.refetchDetail.mockReset();
    hookMocks.picOptionsSpy.mockReset();
    hookMocks.warehouseSpy.mockReset();
});

afterEach(() => {
    vi.useRealTimers();
    cleanup();
});

describe("StockOpnameDetail", () => {
    it("shows correction history before decision history", () => {
        hookMocks.correctionsTotal = 1;
        hookMocks.opname = { ...BASE_OPNAME, stock_domain: "ITEM", status: "COUNTED", finished_at: new Date(), summary: { item_count: 1, counted_count: 1, outside_count: 0, accuracy_pct: 100 } };
        renderDetail("acc-pic");
        expect(screen.getByText("Riwayat koreksi").compareDocumentPosition(screen.getByText(/Riwayat keputusan/)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("renders item opname details and actions for the PJ approver", () => {
        perms.held.add("warehouse:opname:approve");
        hookMocks.correctionsTotal = 1;
        hookMocks.opname = { ...BASE_OPNAME, stock_domain: "ITEM", stock_period: null, count_month: null, status: "WAITING_APPROVAL", finished_at: new Date(), summary: { item_count: 1, counted_count: 1, outside_count: 1, accuracy_pct: 0 }, next_steps: [nextStep("DECIDE")] };
        hookMocks.items = [{ ...BLIND_ITEM, entity_type: undefined, code: undefined, sku: "SKU-001", item_type: "FG", initial_counted_qty: 8, system_qty: 9, difference: 1, difference_pct: 11, within_tolerance: false }];
        renderDetail("acc-pic");
        expect(screen.queryByText("Periode stok")).toBeNull();
        expect(screen.queryByText("Bulan hitung")).toBeNull();
        expect(screen.getByRole("button", { name: "Approve" })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Kembalikan" })).toBeNull();
        expect(screen.getByRole("button", { name: "Koreksi hitungan" })).toBeDefined();
        expect(screen.getAllByRole("columnheader", { name: "SKU" })[0]).toBeDefined();
        expect(screen.getByText("SKU-001")).toBeDefined();
        expect(screen.queryByRole("columnheader", { name: "Jenis" })).toBeNull();
        expect(screen.getByRole("columnheader", { name: "Hitungan awal" })).toBeDefined();
    });


    it("shows type for a mixed warehouse and hides initial count without correction history", () => {
        hookMocks.opname = { ...BASE_OPNAME, stock_domain: "ITEM", warehouse: { ...BASE_OPNAME.warehouse, type: ["FINISH_GOODS", "RAW_MATERIAL"] }, status: "COUNTED", finished_at: new Date(), summary: { item_count: 2, counted_count: 2, outside_count: 0, accuracy_pct: 100 } };
        hookMocks.items = [{ ...BLIND_ITEM, entity_type: undefined, code: undefined, sku: "FG-1", item_type: "FG", initial_counted_qty: 8 }];
        renderDetail("acc-pic");
        expect(screen.getByRole("columnheader", { name: "Jenis" })).toBeDefined();
        expect(screen.queryByRole("columnheader", { name: "Hitungan awal" })).toBeNull();
    });

    it("uses correction history even when the visible row is unchanged", () => {
        hookMocks.correctionsTotal = 1;
        hookMocks.opname = { ...BASE_OPNAME, stock_domain: "ITEM", status: "COUNTED", finished_at: new Date(), summary: { item_count: 1, counted_count: 1, outside_count: 0, accuracy_pct: 100 } };
        hookMocks.items = [{ ...BLIND_ITEM, entity_type: undefined, code: undefined, sku: "FG-1", item_type: "FG", initial_counted_qty: 10 }];
        renderDetail("acc-pic");
        expect(screen.getByRole("columnheader", { name: "Hitungan awal" })).toBeDefined();
        expect(screen.getAllByRole("row")[1].querySelector('[data-column-id="initial_counted_qty"]')?.textContent).toBe("—");
    });

    it("shows the item posting confirmation without a month", () => {
        hookMocks.opname = { ...BASE_OPNAME, stock_domain: "ITEM", status: "COUNTED", finished_at: new Date(), summary: { item_count: 1, counted_count: 1, outside_count: 1, accuracy_pct: 0 }, next_steps: [nextStep("POST")] };
        renderDetail("acc-pic");
        fireEvent.click(screen.getByRole("button", { name: "Posting" }));
        expect(screen.getByText("Selisih 1 item masuk ke stok GOOD sekarang.")).toBeDefined();
    });

    it("calls the correction callback for the PJ", () => {
        const onStartCorrection = vi.fn();
        render(<StockOpnameDetailHeader opname={{ ...BASE_OPNAME, stock_domain: "ITEM", status: "COUNTED" }} isPicActor isPicAccount pendingAction={null} onEditPlan={vi.fn()} onCancelClick={vi.fn()} onStartCorrection={onStartCorrection} />);
        fireEvent.click(screen.getByRole("button", { name: "Koreksi hitungan" }));
        expect(onStartCorrection).toHaveBeenCalledOnce();
    });

    it("shows the item start and approval confirmation texts", () => {
        hookMocks.opname = { ...BASE_OPNAME, stock_domain: "ITEM", status: "PLANNED", next_steps: [nextStep("START")] };
        const { unmount } = renderDetail("acc-pic");
        fireEvent.click(screen.getByRole("button", { name: "Mulai hitung" }));
        expect(screen.getByText("Stok Gudang Gudang FG SBY, untuk item dan stok lama, dibekukan sampai SO diposting atau dibatalkan. Stok Dipesan ikut disimpan.")).toBeDefined();
        unmount();
        perms.held.add("warehouse:opname:approve");
        hookMocks.opname = { ...BASE_OPNAME, stock_domain: "ITEM", status: "WAITING_APPROVAL", summary: { item_count: 1, counted_count: 1, outside_count: 1, accuracy_pct: 0 }, next_steps: [nextStep("DECIDE")] };
        renderDetail("acc-pic");
        fireEvent.click(screen.getByRole("button", { name: "Approve" }));
        expect(screen.getByText("Selisih 1 item masuk ke stok GOOD sekarang. 1 item di luar toleransi.")).toBeDefined();
    });

    it("does not require a correction reason for a previously uncounted row in a returned round", () => {
        hookMocks.opname = { ...BASE_OPNAME, stock_domain: "ITEM", count_round: 2 };
        hookMocks.items = [{ ...BLIND_ITEM, entity_type: undefined, code: undefined, sku: "FG-001", item_type: "FG", counted_qty: null }];
        renderDetail("acc-pic");
        fireEvent.change(screen.getByLabelText("Hitungan FG-001"), { target: { value: "5" } });
        expect(screen.queryByLabelText(/Alasan koreksi/)).toBeNull();
        expect(screen.getByRole("button", { name: /Simpan hitungan/ })).toBeDefined();
    });

    it("hides system_qty, difference, accuracy, and tolerance filter in round 1 blind count (BR10)", () => {
        renderDetail("acc-pic");
        expect(screen.queryByText("Saldo sistem")).toBeNull();
        expect(screen.queryByText("Selisih")).toBeNull();
        expect(screen.queryByText("Akurasi")).toBeNull();
        expect(screen.queryByLabelText("Hanya di luar toleransi")).toBeNull();
    });

    it("activates unsaved guard and blocks Selesai hitung while rows are unsaved", async () => {
        hookMocks.opname = { ...BASE_OPNAME, next_steps: [nextStep("COUNT")] };
        renderDetail("acc-pic");
        expect(blockerMock.lastConfig?.disabled).toBe(true);

        const countInput = screen.getByLabelText("Hitungan FG-001");
        fireEvent.change(countInput, { target: { value: "15" } });

        await waitFor(() => {
            expect(screen.getByText("Belum disimpan")).toBeDefined();
            expect(blockerMock.lastConfig?.disabled).toBe(false);
        });

        expect(screen.getByText("Simpan hitungan dulu.")).toBeDefined();
        const finishBtn = screen.getByRole("button", { name: "Selesai hitung" });
        expect((finishBtn as HTMLButtonElement).disabled).toBe(true);
    });

    it("hides Approve and Kembalikan when the actor is the PJ (BR18, AC26) and shows them to another approver", () => {
        perms.held = new Set(["warehouse:opname:read", "warehouse:opname:write", "warehouse:opname:approve"]);
        hookMocks.opname = {
            ...BASE_OPNAME,
            status: "WAITING_APPROVAL",
            summary: { item_count: 1, counted_count: 1, outside_count: 1, accuracy_pct: 0 },
            next_steps: [nextStep("DECIDE", { canAct: false })],
        };
        hookMocks.items = [
            { ...BLIND_ITEM, system_qty: 20, difference: -10, difference_pct: -50, within_tolerance: false },
        ];

        const { unmount } = renderDetail("acc-pic");
        expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Kembalikan" })).toBeNull();
        expect(screen.getByRole("button", { name: "Batalkan" })).toBeDefined();
        unmount();

        hookMocks.opname = {
            ...BASE_OPNAME,
            status: "WAITING_APPROVAL",
            summary: { item_count: 1, counted_count: 1, outside_count: 1, accuracy_pct: 0 },
            next_steps: [nextStep("DECIDE")],
        };
        renderDetail("acc-approver");
        expect(screen.getByRole("button", { name: "Approve" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Kembalikan" })).toBeDefined();
        expect(screen.getByText("Saldo sistem")).toBeDefined();
        expect(screen.getAllByText("Di luar toleransi").length).toBeGreaterThanOrEqual(2);
    });

    it("shows Dijadwalkan with the date and PJ name for a PLANNED opname before scheduled_on (BR7, AC9, BR21)", () => {
        hookMocks.opname = {
            ...BASE_OPNAME,
            status: "PLANNED",
            scheduled_on: "2026-11-30",
            started_at: null,
            count_month: null,
            next_steps: [nextStep("START", { canAct: false, reason: "NOT_YET" })],
        };
        renderDetail("acc-pic");
        expect(screen.getByText("Dijadwalkan 30 Nov 2026, PJ Budi PJ.")).toBeDefined();
    });

    it("shows no Mulai hitung button before scheduled_on when can_act is false (BR7, N8)", () => {
        hookMocks.opname = {
            ...BASE_OPNAME,
            status: "PLANNED",
            scheduled_on: "2026-11-30",
            started_at: null,
            count_month: null,
            next_steps: [nextStep("START", { canAct: false, reason: "NOT_YET" })],
        };
        renderDetail("acc-pic");
        expect(screen.queryByRole("button", { name: "Mulai hitung" })).toBeNull();
    });

    it("keeps system_qty, difference, accuracy, and tolerance filter hidden for CANCELLED before first finish (BR10 extended, AC40)", () => {
        hookMocks.opname = {
            ...BASE_OPNAME,
            status: "CANCELLED",
            finished_at: null,
            cancelled_at: new Date("2026-11-22T09:30:00Z"),
            cancel_reason: "Salah jadwal",
            summary: { item_count: 1, counted_count: 1, outside_count: null, accuracy_pct: null },
        };
        hookMocks.items = [BLIND_ITEM];
        renderDetail("acc-pic");
        expect(screen.queryByText("Saldo sistem")).toBeNull();
        expect(screen.queryByText("Selisih")).toBeNull();
        expect(screen.queryByText("Akurasi")).toBeNull();
        expect(screen.queryByText("Di luar toleransi")).toBeNull();
        expect(screen.queryByLabelText("Hanya di luar toleransi")).toBeNull();
    });

    it("does not request pic-options or warehouses when a read-only user views the detail page (FS01, FD10)", () => {
        perms.held = new Set(["warehouse:opname:read"]);
        hookMocks.opname = {
            ...BASE_OPNAME,
            status: "PLANNED",
            started_at: null,
            count_month: null,
        };
        renderDetail("acc-reader");
        expect(hookMocks.picOptionsSpy).not.toHaveBeenCalled();
        expect(hookMocks.warehouseSpy).not.toHaveBeenCalled();
    });

    it("maps 422 return note validation error to the field without emitting a duplicate toast (FF06, DS-M01)", async () => {
        perms.held = new Set(["warehouse:opname:read", "warehouse:opname:approve"]);
        hookMocks.opname = {
            ...BASE_OPNAME,
            status: "WAITING_APPROVAL",
            summary: { item_count: 1, counted_count: 1, outside_count: 1, accuracy_pct: 0 },
            next_steps: [nextStep("DECIDE")],
        };
        hookMocks.returnOpname.mockRejectedValueOnce(
            new ApiClientError(422, "Validasi gagal", {
                details: [{ path: "note", message: "Catatan pengembalian tidak valid" }],
            }),
        );

        const { store } = renderDetail("acc-approver");
        fireEvent.click(screen.getByRole("button", { name: "Kembalikan" }));
        fireEvent.change(screen.getByPlaceholderText("Tuliskan catatan pengembalian"), {
            target: { value: "Cek ulang rak A" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Kirim" }));

        await waitFor(() => {
            expect(screen.getByText("Catatan pengembalian tidak valid")).toBeDefined();
        });
        expect(store.get(errorAtom).message).toBe("");
    });

    it("emits toast and reloads detail on 409 STOCK_OPNAME_STATUS_CONFLICT in cancel dialog", async () => {
        hookMocks.cancel.mockRejectedValueOnce(
            new ApiClientError(409, "Status stock opname sudah berubah", {
                code: "STOCK_OPNAME_STATUS_CONFLICT",
            }),
        );

        const { store } = renderDetail("acc-pic");
        fireEvent.click(screen.getByRole("button", { name: "Batalkan" }));
        fireEvent.change(screen.getByPlaceholderText("Tuliskan alasan pembatalan"), {
            target: { value: "Salah periode" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Batalkan SO" }));

        await waitFor(() => {
            expect(store.get(errorAtom)?.message).toBe("Status stock opname sudah berubah");
            expect(hookMocks.refetchDetail).toHaveBeenCalledTimes(1);
        });
    });

    it("gates detail header write controls via <Can> while enforcing PJ and approver actor rules (FS01)", () => {
        const headerHandlers = {
            pendingAction: null,
            onEditPlan: vi.fn(),
            onCancelClick: vi.fn(),
        };

        const plannedOpname: ResponseStockOpnameDTO = {
            ...BASE_OPNAME,
            status: "PLANNED",
            started_at: null,
            count_month: null,
        };

        // Without write/approve keys, even a PJ/non-PJ actor sees no header write controls
        perms.held = new Set(["warehouse:opname:read"]);
        const { unmount: unmountNoPerm } = render(
            <StockOpnameDetailHeader
                opname={plannedOpname}
                isPicActor
                {...headerHandlers}
            />,
        );
        expect(screen.queryByRole("button", { name: "Edit plan" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Batalkan" })).toBeNull();
        unmountNoPerm();

        // With write key and PJ actor on PLANNED, header renders Mulai hitung, Edit plan, Batalkan
        perms.held = new Set(["warehouse:opname:read", "warehouse:opname:write"]);
        const { unmount: unmountWritePic } = render(
            <StockOpnameDetailHeader
                opname={plannedOpname}
                isPicActor
                {...headerHandlers}
            />,
        );
        expect(screen.getByRole("button", { name: "Edit plan" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Batalkan" })).toBeDefined();
        unmountWritePic();

        // Read-only user sees no write controls across COUNTING, COUNTED, and WAITING_APPROVAL
        perms.held = new Set(["warehouse:opname:read"]);
        for (const status of ["PLANNED", "COUNTING", "COUNTED", "WAITING_APPROVAL"] as const) {
            hookMocks.opname = { ...BASE_OPNAME, status };
            const { unmount } = renderDetail(status === "WAITING_APPROVAL" ? "acc-approver" : "acc-pic");
            expect(screen.queryByRole("button", { name: "Mulai hitung" })).toBeNull();
            expect(screen.queryByRole("button", { name: "Edit plan" })).toBeNull();
            expect(screen.queryByRole("button", { name: "Selesai hitung" })).toBeNull();
            expect(screen.queryByRole("button", { name: "Posting" })).toBeNull();
            expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
            expect(screen.queryByRole("button", { name: "Kembalikan" })).toBeNull();
            expect(screen.queryByRole("button", { name: "Batalkan" })).toBeNull();
            unmount();
        }
    });

    it("warns in cancel dialog when page has unsaved count rows and omits warning when clean (DS-M03)", async () => {
        const { unmount } = renderDetail("acc-pic");
        fireEvent.click(screen.getByRole("button", { name: "Batalkan" }));
        expect(screen.getByText(/Batalkan SO-202611-00001\?/)).toBeDefined();
        expect(screen.queryByText("Hitungan yang belum disimpan akan hilang.")).toBeNull();
        unmount();

        renderDetail("acc-pic");
        const countInput = screen.getByLabelText("Hitungan FG-001");
        fireEvent.change(countInput, { target: { value: "18" } });

        await waitFor(() => {
            expect(screen.getByText("Belum disimpan")).toBeDefined();
        });

        fireEvent.click(screen.getByRole("button", { name: "Batalkan" }));
        expect(screen.getByText("Hitungan yang belum disimpan akan hilang.")).toBeDefined();
    });

    it("keeps focus across multiple keystrokes in a count cell and preserves drafts across rows (QA1)", () => {
        const typeIntoFocused = (text: string) => {
            for (const ch of text) {
                const active = document.activeElement;
                if (!(active instanceof HTMLInputElement)) {
                    break;
                }
                fireEvent.change(active, { target: { value: `${active.value}${ch}` } });
            }
        };

        hookMocks.items = [
            { ...BLIND_ITEM, id: "11111111-1111-4111-8111-111111111111", code: "FG-001", counted_qty: null },
            { ...BLIND_ITEM, id: "22222222-2222-4222-8222-222222222222", code: "FG-002", name: "Parfum B", counted_qty: null },
        ];
        renderDetail("acc-pic");

        const firstInput = screen.getByLabelText("Hitungan FG-001") as HTMLInputElement;
        firstInput.focus();
        expect(document.activeElement).toBe(firstInput);

        typeIntoFocused("12");
        typeIntoFocused("45");

        const currentFirst = screen.getByLabelText("Hitungan FG-001") as HTMLInputElement;
        expect(currentFirst.value).toBe("1245");
        expect(document.activeElement).toBe(firstInput);

        const secondInput = screen.getByLabelText("Hitungan FG-002") as HTMLInputElement;
        secondInput.focus();
        typeIntoFocused("78");

        expect(secondInput.value).toBe("78");
        expect(document.activeElement).toBe(secondInput);
        expect((screen.getByLabelText("Hitungan FG-001") as HTMLInputElement).value).toBe("1245");
    });

    it("uses placeholder '—' for uncounted FG and RM cells and keeps uncounted semantics (QA2)", () => {
        hookMocks.opname = {
            ...BASE_OPNAME,
            warehouse: { slug: "gmix-sby", name: "Gudang Mix SBY", type: ["FINISH_GOODS", "RAW_MATERIAL"] },
        };
        hookMocks.items = [
            { ...BLIND_ITEM, id: "11111111-1111-4111-8111-111111111111", entity_type: "FG", code: "FG-001", counted_qty: null },
            { ...BLIND_ITEM, id: "22222222-2222-4222-8222-222222222222", entity_type: "RM", code: "RM-001", name: "Bibit A", counted_qty: null },
        ];
        renderDetail("acc-pic");

        const fgInput = screen.getByLabelText("Hitungan FG-001") as HTMLInputElement;
        const rmInput = screen.getByLabelText("Hitungan RM-001") as HTMLInputElement;

        expect(fgInput.value).toBe("");
        expect(rmInput.value).toBe("");
        expect(fgInput.placeholder).toBe("—");
        expect(rmInput.placeholder).toBe("—");
        expect(screen.queryByText("Belum disimpan")).toBeNull();
        expect(screen.getByLabelText("Belum dihitung")).toBeDefined();
    });

    it("keeps the question only in the title and avoids repeating it in the body of all confirm dialogs (QA3)", () => {
        const cases: Array<{
            status: ResponseStockOpnameDTO["status"];
            actor: string;
            permsHeld: string[];
            stepCode: WarehouseNextStepDTO["code"];
            triggerLabel: string;
            expectedTitle: string;
            expectedBody: string;
        }> = [
            {
                status: "PLANNED",
                actor: "acc-pic",
                permsHeld: ["warehouse:opname:read", "warehouse:opname:write"],
                stepCode: "START",
                triggerLabel: "Mulai hitung",
                expectedTitle: "Mulai hitung SO-202611-00001?",
                expectedBody: "Stok Gudang Gudang FG SBY dibekukan sampai SO diposting atau dibatalkan.",
            },
            {
                status: "COUNTING",
                actor: "acc-pic",
                permsHeld: ["warehouse:opname:read", "warehouse:opname:write"],
                stepCode: "COUNT",
                triggerLabel: "Selesai hitung",
                expectedTitle: "Selesai hitung SO-202611-00001?",
                expectedBody: "Saldo sistem dan selisih akan tampil.",
            },
            {
                status: "COUNTED",
                actor: "acc-pic",
                permsHeld: ["warehouse:opname:read", "warehouse:opname:write"],
                stepCode: "POST",
                triggerLabel: "Posting",
                expectedTitle: "Posting SO-202611-00001?",
                expectedBody: "Selisih 1 item masuk ke stok November 2026.",
            },
            {
                status: "WAITING_APPROVAL",
                actor: "acc-approver",
                permsHeld: ["warehouse:opname:read", "warehouse:opname:approve"],
                stepCode: "DECIDE",
                triggerLabel: "Approve",
                expectedTitle: "Approve dan posting SO-202611-00001?",
                expectedBody: "2 item di luar toleransi.",
            },
        ];

        for (const testCase of cases) {
            perms.held = new Set(testCase.permsHeld);
            hookMocks.opname = {
                ...BASE_OPNAME,
                status: testCase.status,
                next_steps: [nextStep(testCase.stepCode)],
                started_at: testCase.status === "PLANNED" ? null : BASE_OPNAME.started_at,
                count_month: testCase.status === "PLANNED" ? null : "2026-11",
                summary:
                    testCase.status === "COUNTED"
                        ? { item_count: 10, counted_count: 10, outside_count: 0, accuracy_pct: 90 }
                        : testCase.status === "WAITING_APPROVAL"
                          ? { item_count: 10, counted_count: 10, outside_count: 2, accuracy_pct: 80 }
                          : BASE_OPNAME.summary,
            };

            const { unmount } = renderDetail(testCase.actor);
            fireEvent.click(screen.getByRole("button", { name: testCase.triggerLabel }));

            const dialog = screen.getByRole("dialog");
            expect(within(dialog).getByRole("heading", { name: testCase.expectedTitle })).toBeDefined();
            expect(within(dialog).getByText(testCase.expectedBody)).toBeDefined();
            expect(within(dialog).getAllByText(new RegExp(testCase.expectedTitle.replace(/[?]/g, "\\?")))).toHaveLength(1);
            unmount();
        }
    });

    it("formats Selisih % with two decimals in id-ID format (BR14, QA4)", () => {
        hookMocks.opname = {
            ...BASE_OPNAME,
            status: "COUNTED",
            summary: { item_count: 4, counted_count: 4, outside_count: 1, accuracy_pct: 75 },
        };
        hookMocks.items = [
            {
                ...BLIND_ITEM,
                id: "11111111-1111-4111-8111-111111111111",
                code: "FG-001",
                counted_qty: 8,
                system_qty: 10,
                difference: -2,
                difference_pct: -20,
                within_tolerance: false,
            },
            {
                ...BLIND_ITEM,
                id: "22222222-2222-4222-8222-222222222222",
                code: "FG-002",
                name: "Parfum B",
                counted_qty: 41,
                system_qty: 40,
                difference: 1,
                difference_pct: 2.5,
                within_tolerance: false,
            },
            {
                ...BLIND_ITEM,
                id: "33333333-3333-4333-8333-333333333333",
                code: "FG-003",
                name: "Parfum C",
                counted_qty: 10,
                system_qty: 10,
                difference: 0,
                difference_pct: 0,
                within_tolerance: true,
            },
            {
                ...BLIND_ITEM,
                id: "44444444-4444-4444-8444-444444444444",
                code: "FG-004",
                name: "Parfum D",
                counted_qty: 5,
                system_qty: 0,
                difference: 5,
                difference_pct: null,
                within_tolerance: false,
            },
        ];

        renderDetail("acc-pic");

        expect(screen.getByText("−20,00 %")).toBeDefined();
        expect(screen.getByText("2,50 %")).toBeDefined();
        expect(screen.getByText("0,00 %")).toBeDefined();
        expect(screen.getByText("—")).toBeDefined();
    });
});

describe("StockOpnameDetail card steps and stepper (N8, BR21, AC28)", () => {
    it("AC28 reads that the approval waits for Kepala Gudang of Pusat SBY in the card Menunggu (BR21)", () => {
        perms.held = new Set(["warehouse:opname:read"]);
        hookMocks.opname = {
            ...BASE_OPNAME,
            status: "WAITING_APPROVAL",
            summary: { item_count: 1, counted_count: 1, outside_count: 1, accuracy_pct: 0 },
            next_steps: [nextStep("DECIDE", { canAct: false, reason: "NO_PERMISSION", warehouse: "Pusat SBY" })],
        };
        renderDetail("acc-ani");
        expect(screen.getByText("Menunggu: Approval oleh Kepala Gudang · Pusat SBY")).toBeDefined();
    });

    it("AC28 shows no approval action button for Ani, who holds no approve key (BR21)", () => {
        perms.held = new Set(["warehouse:opname:read"]);
        hookMocks.opname = {
            ...BASE_OPNAME,
            status: "WAITING_APPROVAL",
            summary: { item_count: 1, counted_count: 1, outside_count: 1, accuracy_pct: 0 },
            next_steps: [nextStep("DECIDE", { canAct: false, reason: "NO_PERMISSION", warehouse: "Pusat SBY" })],
        };
        renderDetail("acc-ani");
        expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Kembalikan" })).toBeNull();
    });

    it("N8 moves Mulai hitung into the card and starts the count through the start action (BR7)", async () => {
        hookMocks.opname = {
            ...BASE_OPNAME,
            status: "PLANNED",
            started_at: null,
            count_month: null,
            next_steps: [nextStep("START")],
        };
        renderDetail("acc-pic");
        fireEvent.click(
            within(cardLine("Menunggu: Mulai hitung oleh PJ: Budi PJ · Gudang FG SBY")).getByRole("button", {
                name: "Mulai hitung",
            }),
        );
        fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Mulai hitung" }));
        await waitFor(() => {
            expect(hookMocks.start).toHaveBeenCalledWith("so-202611-00001");
        });
    });

    it("N8 keeps Approve and Kembalikan in the card for the approver (BR18, AC28)", () => {
        perms.held = new Set(["warehouse:opname:read", "warehouse:opname:approve"]);
        hookMocks.opname = {
            ...BASE_OPNAME,
            status: "WAITING_APPROVAL",
            summary: { item_count: 1, counted_count: 1, outside_count: 1, accuracy_pct: 0 },
            next_steps: [nextStep("DECIDE")],
        };
        renderDetail("acc-approver");
        const line = cardLine("Menunggu: Approval oleh Kepala Gudang · Gudang FG SBY");
        expect(within(line).getByRole("button", { name: "Approve" })).toBeDefined();
        expect(within(line).getByRole("button", { name: "Kembalikan" })).toBeDefined();
    });

    it("N8 sends the card Approve through the approve action with the document slug (BR18)", async () => {
        perms.held = new Set(["warehouse:opname:read", "warehouse:opname:approve"]);
        hookMocks.approve.mockResolvedValueOnce(undefined);
        hookMocks.opname = {
            ...BASE_OPNAME,
            status: "WAITING_APPROVAL",
            summary: { item_count: 1, counted_count: 1, outside_count: 1, accuracy_pct: 0 },
            next_steps: [nextStep("DECIDE")],
        };
        renderDetail("acc-approver");
        fireEvent.click(
            within(cardLine("Menunggu: Approval oleh Kepala Gudang · Gudang FG SBY")).getByRole("button", {
                name: "Approve",
            }),
        );
        fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Approve" }));
        await waitFor(() => {
            // ui.md → Approve dialog: with extreme_count 0 the request still carries extreme_confirmed_count 0 (BR32).
            expect(hookMocks.approve).toHaveBeenCalledWith({ slug: "so-202611-00001", extreme_confirmed_count: 0 });
        });
    });

    it("BR21 marks Persetujuan as dilewati on the COUNTED path and Diposting as the next step", () => {
        hookMocks.opname = { ...BASE_OPNAME, status: "COUNTED", next_steps: [nextStep("POST")] };
        renderDetail("acc-pic");
        const stepper = screen.getByRole("list", { name: "Langkah stock opname" });
        expect(stepStates(stepper)).toEqual(["done", "done", "skipped", "current"]);
        expect(within(stepper).getByText("dilewati")).toBeDefined();
    });

    it("BR21 stops the stepper at Penghitungan with the label Dibatalkan for a cancelled opname", () => {
        hookMocks.opname = {
            ...BASE_OPNAME,
            status: "CANCELLED",
            finished_at: null,
            cancelled_at: new Date("2026-11-22T09:30:00Z"),
            cancel_reason: "Salah jadwal",
        };
        renderDetail("acc-pic");
        const stepper = screen.getByRole("list", { name: "Langkah stock opname" });
        expect(stepStates(stepper)).toEqual(["done", "current", "next", "next"]);
        expect(within(stepper).getByText("Dibatalkan")).toBeDefined();
    });

    it("BR21 shows the final text Stock opname diposting for a POSTED opname without an approval decision", () => {
        hookMocks.opname = {
            ...BASE_OPNAME,
            status: "POSTED",
            finished_at: new Date("2026-11-22T09:30:00Z"),
            posted_at: new Date("2026-11-22T09:45:00Z"),
            decisions: [],
        };
        renderDetail("acc-pic");
        expect(screen.getByText("Stock opname diposting.")).toBeDefined();
        const stepper = screen.getByRole("list", { name: "Langkah stock opname" });
        expect(stepStates(stepper)).toEqual(["done", "done", "skipped", "current"]);
    });

    it("N8 keeps Edit plan and Batalkan in the header of a PLANNED opname", () => {
        hookMocks.opname = {
            ...BASE_OPNAME,
            status: "PLANNED",
            started_at: null,
            count_month: null,
            next_steps: [nextStep("START")],
        };
        renderDetail("acc-pic");
        expect(screen.getByRole("button", { name: "Edit plan" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Batalkan" })).toBeDefined();
    });
});

const ITEM_LINE: ResponseStockOpnameItemDTO = { ...BLIND_ITEM, entity_type: undefined, code: undefined, sku: "SKU-001", item_type: "FG" };
const WAITING_SUMMARY = { item_count: 1, counted_count: 1, outside_count: 1, accuracy_pct: 0 };

function itemOpname(overrides: Partial<ResponseStockOpnameDTO> = {}): ResponseStockOpnameDTO {
    return { ...BASE_OPNAME, stock_domain: "ITEM", stock_period: null, count_month: null, ...overrides };
}

describe("StockOpnameDetail item opname (BR60, BR18, DS-O, review fe r1)", () => {
    beforeEach(() => {
        hookMocks.items = [{ ...ITEM_LINE, system_qty: 9, difference: 1, difference_pct: 11, within_tolerance: false }];
    });

    it("does not rewrite the server decision: DECIDE with can_act false shows no Approve to the PJ (S2-F3)", () => {
        perms.held.add("warehouse:opname:approve");
        hookMocks.opname = itemOpname({ status: "WAITING_APPROVAL", finished_at: new Date(), summary: WAITING_SUMMARY, next_steps: [nextStep("DECIDE", { canAct: false })] });
        renderDetail("acc-pic");
        expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    });

    it("shows Approve and Kembalikan to another approver of an ITEM opname", () => {
        perms.held.add("warehouse:opname:approve");
        hookMocks.opname = itemOpname({ status: "WAITING_APPROVAL", finished_at: new Date(), summary: WAITING_SUMMARY, next_steps: [nextStep("DECIDE")] });
        renderDetail("acc-approver");
        expect(screen.getByRole("button", { name: "Approve" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Kembalikan" })).toBeDefined();
    });

    it("shows no Approve to the PJ without the approve key, even when can_act is true", () => {
        hookMocks.opname = itemOpname({ status: "WAITING_APPROVAL", finished_at: new Date(), summary: WAITING_SUMMARY, next_steps: [nextStep("DECIDE")] });
        renderDetail("acc-pic");
        expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Kembalikan" })).toBeNull();
    });

    it.each([
        ["a user who is not the PJ", "acc-other", ["warehouse:opname:read", "warehouse:opname:write"], "COUNTED"],
        ["a PJ without the write key", "acc-pic", ["warehouse:opname:read"], "COUNTED"],
        ["a PJ while the opname is COUNTING", "acc-pic", ["warehouse:opname:read", "warehouse:opname:write"], "COUNTING"],
    ] as const)("hides Koreksi hitungan for %s", (_label, userId, held, status) => {
        perms.held = new Set(held);
        hookMocks.opname = itemOpname({ status, count_round: 2, finished_at: status === "COUNTING" ? null : new Date(), summary: WAITING_SUMMARY });
        renderDetail(userId);
        expect(screen.queryByRole("button", { name: "Koreksi hitungan" })).toBeNull();
    });

    it("hides Saldo sistem, Selisih, Toleransi, and the tolerance filter in round 1 COUNTING (BR10)", () => {
        hookMocks.opname = itemOpname({ status: "COUNTING", count_round: 1 });
        renderDetail("acc-pic");
        expect(screen.getByText("SKU-001")).toBeDefined();
        for (const name of ["Saldo sistem", "Selisih", "Selisih %", "Toleransi"]) expect(screen.queryByRole("columnheader", { name })).toBeNull();
        expect(screen.queryByLabelText("Hanya di luar toleransi")).toBeNull();
        expect(screen.queryByText("Akurasi")).toBeNull();
    });

    it("hides Koreksi hitungan while the correction mode is open and keeps the drafts (S2-F1)", () => {
        hookMocks.opname = itemOpname({ status: "COUNTED", finished_at: new Date(), summary: WAITING_SUMMARY });
        renderDetail("acc-pic");
        fireEvent.click(screen.getByRole("button", { name: "Koreksi hitungan" }));
        fireEvent.change(screen.getByLabelText("Hitungan SKU-001"), { target: { value: "15" } });
        expect(screen.queryByRole("button", { name: "Koreksi hitungan" })).toBeNull();
        expect((screen.getByLabelText("Hitungan SKU-001") as HTMLInputElement).value).toBe("15");
    });

    it("leaves the correction mode when the status leaves COUNTED and WAITING_APPROVAL (S2-F7)", () => {
        hookMocks.opname = itemOpname({ status: "COUNTED", finished_at: new Date(), summary: WAITING_SUMMARY });
        const view = renderDetail("acc-pic");
        fireEvent.click(screen.getByRole("button", { name: "Koreksi hitungan" }));
        expect(screen.getByLabelText("Hitungan SKU-001")).toBeDefined();
        hookMocks.opname = itemOpname({ status: "POSTED", finished_at: new Date(), posted_at: new Date(), summary: WAITING_SUMMARY });
        view.rerender(view.tree());
        expect(screen.queryByLabelText("Hitungan SKU-001")).toBeNull();
        expect(screen.queryByLabelText(/Alasan koreksi/)).toBeNull();
    });

    it("uses the SKU wording for an ITEM opname and the code wording for a LEGACY one (S2-F6)", () => {
        hookMocks.opname = itemOpname({ status: "COUNTING", count_round: 1 });
        const view = renderDetail("acc-pic");
        expect(screen.getByLabelText("Cari SKU atau nama")).toBeDefined();
        view.unmount();
        hookMocks.opname = { ...BASE_OPNAME, warehouse: { ...BASE_OPNAME.warehouse, type: ["FINISH_GOODS", "RAW_MATERIAL"] } };
        hookMocks.items = [BLIND_ITEM];
        renderDetail("acc-pic");
        expect(screen.getByLabelText("Cari kode atau nama")).toBeDefined();
        expect(screen.getByRole("columnheader", { name: "Tipe" })).toBeDefined();
    });

    describe("returned round (BR59, AC34)", () => {
        const RETURNED = () => itemOpname({ status: "COUNTING", count_round: 2 });
        const COUNTED_LINE = { ...ITEM_LINE, counted_qty: 4, initial_counted_qty: 4 };

        it("asks the reason for a line that was counted before, hides the toolbar save, and sends the reason", async () => {
            hookMocks.opname = RETURNED();
            hookMocks.items = [COUNTED_LINE];
            hookMocks.returnedSubmit.mockResolvedValue({ sent: true, response: {} });
            renderDetail("acc-pic");
            fireEvent.change(screen.getByLabelText("Hitungan SKU-001"), { target: { value: "6" } });
            expect(screen.getByLabelText(/Alasan koreksi/)).toBeDefined();
            expect(screen.getAllByRole("button", { name: /Simpan hitungan/ })).toHaveLength(1);
            expect(screen.queryByRole("button", { name: /Simpan hitungan \(1\)/ })).toBeNull();
            fireEvent.change(screen.getByLabelText(/Alasan koreksi/), { target: { value: "Salah hitung" } });
            fireEvent.click(screen.getByRole("button", { name: "Simpan hitungan" }));
            await waitFor(() => expect(hookMocks.returnedSubmit).toHaveBeenCalledWith({ items: [{ line_id: BLIND_ITEM.id, counted_qty: 6 }], reason: "Salah hitung" }));
        });

        it("asks no reason for a line that was first counted in the returned round (S2-F4)", () => {
            hookMocks.opname = RETURNED();
            hookMocks.items = [{ ...ITEM_LINE, counted_qty: 4, initial_counted_qty: null }];
            renderDetail("acc-pic");
            fireEvent.change(screen.getByLabelText("Hitungan SKU-001"), { target: { value: "6" } });
            expect(screen.queryByLabelText(/Alasan koreksi/)).toBeNull();
            expect(screen.getByRole("button", { name: /Simpan hitungan/ })).toBeDefined();
        });
    });
});
