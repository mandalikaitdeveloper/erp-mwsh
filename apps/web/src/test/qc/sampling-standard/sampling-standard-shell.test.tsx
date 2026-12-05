/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { SamplingStandardListPage } from "@/features/qc/sampling-standard/components/sampling-standard-list-page";
import { SamplingStandardPage } from "@/features/qc/sampling-standard/components/sampling-standard-page";

const reads = vi.hoisted(() => ({ list: vi.fn(), detail: vi.fn() }));
vi.mock("@tanstack/react-query", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-query")>();
    return {
        ...actual,
        useQuery: (options: { queryKey: readonly unknown[] }) => actual.useQuery({
            ...options,
            queryFn: options.queryKey[1] === "list" ? reads.list : reads.detail,
        }),
    };
});
vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...await importOriginal<typeof import("@tanstack/react-router")>(),
    Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));

afterEach(() => {
    cleanup();
    vi.resetAllMocks();
});

function mount(page: "list" | "detail") {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(<QueryClientProvider client={client}>
        {page === "list" ? <SamplingStandardListPage search={{ page: 1, take: 25 }} /> : <SamplingStandardPage slug="std-1" />}
    </QueryClientProvider>);
}
const pending = () => new Promise<never>(() => {});

it("T38.3 shows the list title", () => {
    reads.list.mockImplementation(pending);
    mount("list");
    expect(screen.getByRole("heading", { name: "Standar Sampling" })).toBeTruthy();
});
it("T38.3 shows the table skeleton during the first read", () => {
    reads.list.mockImplementation(pending);
    mount("list");
    expect(screen.getByRole("table").querySelector('[data-slot="skeleton"]')).toBeTruthy();
});
it("T38.4 shows two section skeletons during the first read", () => {
    reads.detail.mockImplementation(pending);
    mount("detail");
    expect(screen.getByLabelText("Memuat data").querySelectorAll('[data-slot="skeleton"]')).toHaveLength(2);
});
for (const [id, page] of [["T38.3", "list"], ["T38.4", "detail"]] as const) {
    it(`${id} shows the load error and retry action`, async () => {
        reads[page].mockRejectedValue(new Error("unavailable"));
        mount(page);
        expect((await screen.findByRole("alert")).textContent).toContain("Standar sampling tidak dapat dimuat");
        expect(screen.getByRole("button", { name: "Coba lagi" })).toBeTruthy();
    });
    it(`${id} retries the failed read exactly once`, async () => {
        reads[page].mockRejectedValue(new Error("unavailable"));
        mount(page);
        fireEvent.click(await screen.findByRole("button", { name: "Coba lagi" }));
        await waitFor(() => expect(reads[page]).toHaveBeenCalledTimes(2));
    });
}
it("T38.4 shows the not-found state for an unknown slug", async () => {
    reads.detail.mockRejectedValue(new ApiClientError(404, "Not found"));
    mount("detail");
    expect(await screen.findByText("Standar sampling tidak ditemukan")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Coba lagi" })).toBeNull();
});
it("T38.4 links back to the list", () => {
    reads.detail.mockImplementation(pending);
    mount("detail");
    expect(screen.getByRole("link", { name: "Standar Sampling" }).getAttribute("href")).toBe("/qc/sampling-standard");
});
it.each([
    ["DRAFT", null, "Standar Sampling: Draft"],
    ["PUBLISHED", 2, "Standar Sampling: Versi 2"],
])("T38.4 names the loaded %s version", async (status, version_number, title) => {
    reads.detail.mockResolvedValue({ status, version_number });
    mount("detail");
    expect(await screen.findByRole("heading", { name: String(title) })).toBeTruthy();
});
