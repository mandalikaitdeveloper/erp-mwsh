/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider as JotaiProvider } from "jotai";
import { ChargeCategoryList } from "@/features/master/charge-category/components";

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
    Link: ({ children }: { children: ReactNode }) => createElement("a", { href: "/" }, children),
}));

vi.mock("@/features/master/charge-category/use.charge-category", () => ({
    useChargeCategoryQuery: () => ({ ...state, refetch: refetchMock }),
    useChargeCategoryTableState: () => ({
        search: "alpha",
        setSearch: vi.fn(),
        activeOnly: false,
        setActiveOnly: vi.fn(),
        sortBy: undefined,
        sortOrder: undefined,
        onSort: vi.fn(),
        queryParams: { page: 1, take: 25, search: "alpha" },
        setPage: vi.fn(),
        setPageSize: vi.fn(),
    }),
    useActionChargeCategory: () => ({ remove: { mutate: vi.fn() } }),
    useFormChargeCategory: () => ({
        create: { mutateAsync: vi.fn(), isPending: false },
        update: { mutateAsync: vi.fn(), isPending: false },
    }),
    useChargeCategory: () => ({ chargeCategory: null }),
}));

function Wrapper({ children }: { children: ReactNode }) {
    const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }));
    const [store] = useState(() => createStore());
    return createElement(QueryClientProvider, { client: qc }, createElement(JotaiProvider, { store }, children));
}

const ERROR_TEXT = "Gagal memuat data jenis biaya PO. Silakan coba lagi.";

describe("ChargeCategoryList load error (BR3, D3 row 18)", () => {
    beforeEach(() => {
        Object.assign(state, { data: [], meta: undefined, isLoading: false, isFetching: false, isError: true });
    });

    afterEach(() => {
        cleanup();
        vi.clearAllMocks();
    });

    it("shows the error text and Coba Lagi; the header and the search field stay", () => {
        render(createElement(ChargeCategoryList), { wrapper: Wrapper });

        expect(screen.getByText(ERROR_TEXT)).toBeTruthy();
        expect(screen.getByRole("heading", { name: "Jenis Biaya PO" })).toBeTruthy();
        expect((screen.getByLabelText("Cari jenis biaya") as HTMLInputElement).value).toBe("alpha");
        expect(screen.queryByText(/HTTP|500|Request gagal/)).toBeNull();
    });

    it("calls refetch once when the user clicks Coba Lagi", () => {
        render(createElement(ChargeCategoryList), { wrapper: Wrapper });

        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));

        expect(refetchMock).toHaveBeenCalledTimes(1);
    });

    it("shows TableSkeleton while the list loads and no error text (BR2)", () => {
        Object.assign(state, { isLoading: true, isFetching: true, isError: false });

        const { container } = render(createElement(ChargeCategoryList), { wrapper: Wrapper });

        expect(container.querySelectorAll("table tbody [data-slot='skeleton']").length).toBeGreaterThan(0);
        expect(screen.queryByText(ERROR_TEXT)).toBeNull();
    });
});
