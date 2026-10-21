/** @vitest-environment jsdom */
import type { ComponentProps, ReactNode } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, test, vi, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponseRmAnchorGroupDTO } from "@erp/shared/forecast/rm/anchor-group.schema";
import { ForecastSettingsSearchSchema } from "@/features/forecast/settings/use.settings";

type DataTableCapturedProps = {
    pageLength?: number[];
    pageSize?: number;
    onPageSizeChange?: (size: number) => void;
};
const capturedDataTableProps: DataTableCapturedProps[] = [];

vi.mock("@/components/ui/table/data", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/components/ui/table/data")>();
    return {
        ...actual,
        DataTable: <TData, TValue>(props: ComponentProps<typeof actual.DataTable<TData, TValue>>) => {
            capturedDataTableProps.push({
                pageLength: props.pageLength,
                pageSize: props.pageSize,
                onPageSizeChange: props.onPageSizeChange,
            });
            return <actual.DataTable {...props} />;
        },
    };
});

const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (perm: string) => permissionState.permissions.has(perm),
        hasAny: (perms: string[]) => perms.some((p) => permissionState.permissions.has(p)),
        hasAll: (perms: string[]) => perms.every((p) => permissionState.permissions.has(p)),
    }),
}));

const mockData: ResponseRmAnchorGroupDTO[] = [
    {
        id: 1,
        name: "Kertas Absorb 0.6MM",
        anchor_unit_label: "lembar",
        units_per_pack: 100,
        stock_per_anchor_unit: 5000,
        reference_packs: 1,
        reference_stock_quantity: 500000,
        minimum_order_packs: null,
        safety_percentage: 25,
        is_valid: true,
        invalid_reasons: [],
        items: [
            {
                rm_slug: "rm-absorb-06",
                rm_barcode: "RM001",
                rm_name: "Kertas Absorb",
                role: "ANCHOR",
                yield_per_anchor_unit: null,
            },
            {
                rm_slug: "rm-tester-1",
                rm_barcode: "RM002",
                rm_name: "Kertas Tester 1",
                role: "MEMBER",
                yield_per_anchor_unit: 2.5,
            },
        ],
        updated_by: "tester@erp.com",
        updated_at: new Date("2026-10-21T00:00:00Z"),
    },
    {
        id: 2,
        name: "Kertas Rusak",
        anchor_unit_label: "lembar",
        units_per_pack: 50,
        stock_per_anchor_unit: 1000,
        reference_packs: 1,
        reference_stock_quantity: 50000,
        minimum_order_packs: null,
        safety_percentage: 25,
        is_valid: false,
        invalid_reasons: ["RM anchor tidak memiliki stok", "Yield tidak valid"],
        items: [],
        updated_by: null,
        updated_at: new Date("2026-10-21T00:00:00Z"),
    },
];

interface HookState {
    data: {
        items: ResponseRmAnchorGroupDTO[];
        total: number;
        page: number;
        take: number;
        query: Record<string, unknown>;
    };
    isLoading: boolean;
    isError: boolean;
    removeMutate: ReturnType<typeof vi.fn>;
}

const tableStateMock = vi.hoisted(() => ({
    search: "",
    setSearch: vi.fn(),
    queryParams: { page: 1, take: 20, search: undefined as string | undefined },
    setPage: vi.fn(),
    setPageSize: vi.fn(),
    debouncedSearch: "",
}));

const useAnchorGroupsMock = vi.hoisted(() => vi.fn());

const hookState = vi.hoisted((): HookState => ({
    data: {
        items: [
            {
                id: 1,
                name: "Kertas Absorb 0.6MM",
                anchor_unit_label: "lembar",
                units_per_pack: 100,
                stock_per_anchor_unit: 5000,
                reference_packs: 1,
                reference_stock_quantity: 500000,
                minimum_order_packs: null,
                safety_percentage: 25,
                is_valid: true,
                invalid_reasons: [],
                items: [
                    {
                        rm_slug: "rm-absorb-06",
                        rm_barcode: "RM001",
                        rm_name: "Kertas Absorb",
                        role: "ANCHOR",
                        yield_per_anchor_unit: null,
                    },
                    {
                        rm_slug: "rm-tester-1",
                        rm_barcode: "RM002",
                        rm_name: "Kertas Tester 1",
                        role: "MEMBER",
                        yield_per_anchor_unit: 2.5,
                    },
                ],
                updated_by: "tester@erp.com",
                updated_at: new Date("2026-10-21T00:00:00Z"),
            },
            {
                id: 2,
                name: "Kertas Rusak",
                anchor_unit_label: "lembar",
                units_per_pack: 50,
                stock_per_anchor_unit: 1000,
                reference_packs: 1,
                reference_stock_quantity: 50000,
                minimum_order_packs: null,
                safety_percentage: 25,
                is_valid: false,
                invalid_reasons: ["RM anchor tidak memiliki stok", "Yield tidak valid"],
                items: [],
                updated_by: null,
                updated_at: new Date("2026-10-21T00:00:00Z"),
            },
        ],
        total: 2,
        page: 1,
        take: 20,
        query: {},
    },
    isLoading: false,
    isError: false,
    removeMutate: vi.fn(),
}));

vi.mock("@/features/forecast/settings/use.anchor-group", () => ({
    useAnchorGroups: (params: unknown) => {
        useAnchorGroupsMock(params);
        return {
            data: hookState.data,
            isLoading: hookState.isLoading,
            isError: hookState.isError,
            refetch: vi.fn(),
        };
    },
    useAnchorGroupTableState: () => tableStateMock,
    useActionAnchorGroup: () => ({
        remove: {
            mutateAsync: hookState.removeMutate,
            isPending: false,
        },
    }),
    useFormAnchorGroup: () => ({
        create: { mutateAsync: vi.fn(), isPending: false },
        update: { mutateAsync: vi.fn(), isPending: false },
    }),
    useAnchorGroupPreview: () => ({
        data: null,
        isLoading: false,
        isError: false,
    }),
}));

import { AnchorGroupSection } from "@/features/forecast/settings/components/anchor-group-section";

function renderWithProviders(ui: ReactNode) {
    const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const store = createStore();
    return render(
        <JotaiProvider store={store}>
            <QueryClientProvider client={queryClient}>
                {ui}
            </QueryClientProvider>
        </JotaiProvider>,
    );
}

describe("AnchorGroupSection", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        capturedDataTableProps.length = 0;
        permissionState.permissions.clear();
        permissionState.permissions.add(PERMISSIONS.forecast.read);
        tableStateMock.search = "";
        tableStateMock.queryParams = { page: 1, take: 20, search: undefined };
        hookState.data = { items: mockData, total: 2, page: 1, take: 20, query: {} };
        hookState.isLoading = false;
        hookState.isError = false;
    });

    test("renders group rows with anchor RM, units, members, and status", () => {
        renderWithProviders(<AnchorGroupSection />);
        expect(screen.getByText("Kertas Absorb 0.6MM")).toBeTruthy();
        expect(screen.getByText("Kertas Rusak")).toBeTruthy();
        expect(screen.getByText("Valid")).toBeTruthy();
        expect(screen.getByText("Tidak valid")).toBeTruthy();
    });

    test("shows invalid reasons when status is Tidak valid", () => {
        renderWithProviders(<AnchorGroupSection />);
        const trigger = screen.getByRole("button", { name: /Lihat alasan tidak valid/i });
        fireEvent.click(trigger);
        expect(screen.getByText(/RM anchor tidak memiliki stok/)).toBeTruthy();
    });

    test("shows empty state when no groups exist", () => {
        hookState.data = { items: [], total: 0, page: 1, take: 20, query: {} };
        renderWithProviders(<AnchorGroupSection />);
        expect(screen.getByText("Belum ada grup anchor")).toBeTruthy();
    });

    test("hides Tambah Grup button when user lacks forecast:rm:anchor-groups permission", () => {
        renderWithProviders(<AnchorGroupSection />);
        expect(screen.queryByText("Tambah Grup")).toBeNull();
    });

    test("shows Tambah Grup button when user has forecast:rm:anchor-groups permission", () => {
        permissionState.permissions.add(PERMISSIONS.forecastRm.anchorGroups);
        renderWithProviders(<AnchorGroupSection />);
        expect(screen.getByText("Tambah Grup")).toBeTruthy();
    });

    test("hides Edit and Delete actions when user lacks forecast:rm:anchor-groups permission", () => {
        renderWithProviders(<AnchorGroupSection />);
        expect(screen.queryByLabelText("Edit Kertas Absorb 0.6MM")).toBeNull();
        expect(screen.queryByLabelText("Hapus Kertas Absorb 0.6MM")).toBeNull();
    });

    test("shows Edit and Delete actions when user has forecast:rm:anchor-groups permission", () => {
        permissionState.permissions.add(PERMISSIONS.forecastRm.anchorGroups);
        renderWithProviders(<AnchorGroupSection />);
        expect(screen.getByLabelText("Edit Kertas Absorb 0.6MM")).toBeTruthy();
        expect(screen.getByLabelText("Hapus Kertas Absorb 0.6MM")).toBeTruthy();
    });

    test("uses URL state for page, take, and search with accessible input (C1, C12)", () => {
        tableStateMock.search = "kertas";
        tableStateMock.queryParams = { page: 2, take: 20, search: "kertas" };

        renderWithProviders(<AnchorGroupSection />);

        expect(useAnchorGroupsMock).toHaveBeenCalledWith({
            page: 2,
            take: 20,
            search: "kertas",
        });

        const searchInput = screen.getByRole("textbox", { name: "Cari grup anchor" });
        expect(searchInput).toBeTruthy();
        expect((searchInput as HTMLInputElement).value).toBe("kertas");
    });

    test("navigates to previous page when delete leaves page empty and page > 1 (C2)", () => {
        tableStateMock.queryParams = { page: 2, take: 20, search: undefined };
        hookState.data = { items: [], total: 20, page: 2, take: 20, query: {} };

        renderWithProviders(<AnchorGroupSection />);

        expect(tableStateMock.setPage).toHaveBeenCalledWith(1);
    });

    test("formats stock_per_anchor_unit with up to 9 decimals in section (C4)", () => {
        hookState.data = {
            items: [
                {
                    ...mockData[0],
                    stock_per_anchor_unit: 0.357142857,
                },
            ],
            total: 1,
            page: 1,
            take: 20,
            query: {},
        };

        renderWithProviders(<AnchorGroupSection />);

        expect(screen.getByText(/0,357142857/)).toBeTruthy();
    });

    test("renders invalid reasons in keyboard-focusable popover trigger (C11)", () => {
        renderWithProviders(<AnchorGroupSection />);

        const trigger = screen.getByRole("button", { name: /Lihat alasan tidak valid/i });
        expect(trigger).toBeTruthy();
        expect(trigger.getAttribute("type")).toBe("button");
    });

    test("passes pageLength limited to contract values (<= 100) and ensures each option parses in URL schema (C16)", () => {
        renderWithProviders(<AnchorGroupSection />);

        expect(capturedDataTableProps.length).toBeGreaterThan(0);
        const lastProps = capturedDataTableProps[capturedDataTableProps.length - 1];
        expect(lastProps.pageLength).toEqual([10, 20, 50, 100]);

        // Regression: ensure all offered pageLength values parse validly in URL schema
        for (const size of lastProps.pageLength ?? []) {
            expect(size).toBeLessThanOrEqual(100);
            const parsed = ForecastSettingsSearchSchema.safeParse({ section: "anchor", take: size });
            expect(parsed.success).toBe(true);
            if (parsed.success) {
                expect(parsed.data.take).toBe(size);
            }
        }

        // Regression: values > 100 fail the URL schema
        expect(ForecastSettingsSearchSchema.safeParse({ section: "anchor", take: 250 }).success).toBe(false);
        expect(ForecastSettingsSearchSchema.safeParse({ section: "anchor", take: 500 }).success).toBe(false);
    });

    test("renders % Safety column header and value (A1.4 step 2)", () => {
        hookState.data = {
            items: [
                {
                    ...mockData[0],
                    safety_percentage: 25,
                },
            ],
            total: 1,
            page: 1,
            take: 20,
            query: {},
        };

        renderWithProviders(<AnchorGroupSection />);

        expect(screen.getByText("% Safety")).toBeTruthy();
        expect(screen.getByText("25%")).toBeTruthy();
    });
});
