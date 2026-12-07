/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider as JotaiProvider } from "jotai";
import { ResponseUnitSchema } from "@erp/shared/master/unit/unit.schema";
import { UnitList } from "@/features/master/unit/components";

type QueryState = {
    data: unknown[];
    meta: { total: number } | undefined;
    isLoading: boolean;
    isFetching: boolean;
    isError: boolean;
};

const { state, refetchMock } = vi.hoisted(() => ({
    state: {} as QueryState,
    refetchMock: vi.fn(),
}));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@tanstack/react-router")>()),
    useRouter: () => ({ invalidate: vi.fn(() => Promise.resolve()) }),
    // On staging the unit page also holds the conversion tab and reads its URL state.
    useNavigate: () => vi.fn(),
    useSearch: () => ({ tab: "unit" }),
    Link: ({ children }: { children: ReactNode }) => createElement("a", { href: "/" }, children),
}));
vi.mock("@/features/master/unit-conversion/components/unit-conversion-list", () => ({ UnitConversionList: () => null }));

vi.mock("@/features/master/unit/use.unit", () => ({
    useInventoryUnitQuery: () => ({ ...state, refetch: refetchMock }),
    useInventoryUnitTableState: () => ({
        search: "alpha",
        setSearch: vi.fn(),
        sortBy: undefined,
        sortOrder: undefined,
        onSort: vi.fn(),
        queryParams: { page: 1, take: 25, search: "alpha" },
        setPage: vi.fn(),
        setPageSize: vi.fn(),
    }),
    useActionInventoryUnit: () => ({ deleteUnit: { mutate: vi.fn() } }),
    useFormInventoryUnit: () => ({
        create: { mutateAsync: vi.fn(), isPending: false },
        update: { mutateAsync: vi.fn(), isPending: false },
    }),
    useInventoryUnit: () => ({ unit: null }),
}));

function Wrapper({ children }: { children: ReactNode }) {
    const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }));
    const [store] = useState(() => createStore());
    return createElement(QueryClientProvider, { client: qc }, createElement(JotaiProvider, { store }, children));
}

const ERROR_TEXT = "Gagal memuat data satuan. Silakan coba lagi.";
// A unit row as the server sends it, parsed by the shared schema (L275).
const ROW = ResponseUnitSchema.parse({ id: 1, slug: "kilogram", name: "Kilogram" });

describe("UnitList load error (BR3, AC3, D3 row 18)", () => {
    beforeEach(() => {
        Object.assign(state, { data: [], meta: undefined, isLoading: false, isFetching: false, isError: true });
    });

    afterEach(() => {
        cleanup();
        vi.clearAllMocks();
    });

    it("shows the error text and Coba Lagi; the header and the search field stay", () => {
        render(createElement(UnitList), { wrapper: Wrapper });

        expect(screen.getByText(ERROR_TEXT)).toBeTruthy();
        expect(screen.getByRole("heading", { name: "Satuan UOM" })).toBeTruthy();
        expect((screen.getByPlaceholderText("Cari nama atau slug...") as HTMLInputElement).value).toBe("alpha");
        expect(screen.queryByText(/HTTP|500|Request gagal/)).toBeNull();
    });

    it("shows the rows after Coba Lagi when the API answers (AC3)", () => {
        refetchMock.mockImplementation(() => {
            Object.assign(state, { data: [ROW], meta: { total: 1 }, isError: false });
        });
        const { rerender } = render(createElement(UnitList), { wrapper: Wrapper });

        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        rerender(createElement(UnitList));

        expect(refetchMock).toHaveBeenCalledTimes(1);
        expect(screen.queryByText(ERROR_TEXT)).toBeNull();
        expect(screen.getByText("Kilogram")).toBeTruthy();
        expect(screen.getByRole("heading", { name: "Satuan UOM" })).toBeTruthy();
    });

    it("shows TableSkeleton while the list loads and no error text (BR2)", () => {
        Object.assign(state, { isLoading: true, isFetching: true, isError: false });

        const { container } = render(createElement(UnitList), { wrapper: Wrapper });

        expect(container.querySelectorAll("table tbody [data-slot='skeleton']").length).toBeGreaterThan(0);
        expect(screen.queryByText(ERROR_TEXT)).toBeNull();
    });
});
