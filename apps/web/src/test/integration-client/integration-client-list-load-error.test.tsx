/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider as JotaiProvider } from "jotai";
import { IntegrationClientList } from "@/features/integration-client/components";

const { useIntegrationClientsMock, refetchMock } = vi.hoisted(() => ({
    useIntegrationClientsMock: vi.fn(),
    refetchMock: vi.fn(),
}));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@tanstack/react-router")>()),
    useRouter: () => ({ invalidate: vi.fn(() => Promise.resolve()) }),
    Link: ({ children }: { children: ReactNode }) => createElement("a", { href: "/" }, children),
}));

vi.mock("@/features/integration-client/use.integration-client", () => ({
    useIntegrationClients: useIntegrationClientsMock,
    useIntegrationClientTableState: () => ({
        search: "alpha",
        setSearch: vi.fn(),
        queryParams: { page: 1, take: 25, search: "alpha" },
        setPage: vi.fn(),
        setPageSize: vi.fn(),
    }),
    useFormIntegrationClient: () => ({ create: { mutateAsync: vi.fn(), isPending: false }, update: { mutateAsync: vi.fn(), isPending: false } }),
}));

function Wrapper({ children }: { children: ReactNode }) {
    const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }));
    const [store] = useState(() => createStore());
    return createElement(QueryClientProvider, { client: qc }, createElement(JotaiProvider, { store }, children));
}

const ERROR_TEXT = "Gagal memuat data client integrasi. Silakan coba lagi.";

describe("IntegrationClientList load error (BR3, D3 row 8)", () => {
    afterEach(() => {
        cleanup();
        vi.clearAllMocks();
    });

    it("shows the error text and Coba Lagi; the header and the search field stay", () => {
        useIntegrationClientsMock.mockReturnValue({ clients: undefined, isLoading: false, isFetching: false, isError: true, refetch: refetchMock });

        render(createElement(IntegrationClientList), { wrapper: Wrapper });

        expect(screen.getByText(ERROR_TEXT)).toBeTruthy();
        expect(screen.getByRole("heading", { name: "Integrasi API" })).toBeTruthy();
        expect((screen.getByLabelText("Cari client integrasi") as HTMLInputElement).value).toBe("alpha");
        expect(screen.queryByText(/HTTP|500|Request gagal/)).toBeNull();
    });

    it("calls refetch once when the user clicks Coba Lagi", () => {
        useIntegrationClientsMock.mockReturnValue({ clients: undefined, isLoading: false, isFetching: false, isError: true, refetch: refetchMock });
        render(createElement(IntegrationClientList), { wrapper: Wrapper });

        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));

        expect(refetchMock).toHaveBeenCalledTimes(1);
    });

    it("shows TableSkeleton while the list loads and no error text", () => {
        useIntegrationClientsMock.mockReturnValue({ clients: undefined, isLoading: true, isFetching: true, isError: false, refetch: refetchMock });

        const { container } = render(createElement(IntegrationClientList), { wrapper: Wrapper });

        expect(container.querySelectorAll("table tbody [data-slot='skeleton']").length).toBeGreaterThan(0);
        expect(screen.queryByText(ERROR_TEXT)).toBeNull();
    });
});
