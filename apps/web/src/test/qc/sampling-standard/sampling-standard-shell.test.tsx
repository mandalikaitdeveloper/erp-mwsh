/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { QueryQCSamplingStandardSchema } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { createStore, Provider } from "jotai";
import { afterEach, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { SamplingStandardListPage } from "@/features/qc/sampling-standard/components/sampling-standard-list-page";
import { SamplingStandardPage } from "@/features/qc/sampling-standard/components/sampling-standard-page";
import { isoVersion } from "./sampling-standard-iso.fixture";

const reads = vi.hoisted(() => ({ list: vi.fn(), detail: vi.fn() }));
vi.mock("@/features/qc/sampling-standard/sampling-standard.service", () => reads);

afterEach(() => {
    cleanup();
    vi.resetAllMocks();
    vi.restoreAllMocks();
});

async function mount(page: "list" | "detail") {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const root = createRootRoute();
    const listPath = "/qc/sampling-standard";
    const application = createRoute({ getParentRoute: () => root, id: "(application)" });
    const list = createRoute({ getParentRoute: () => application, path: "/qc/sampling-standard/",
        validateSearch: raw => QueryQCSamplingStandardSchema.parse(raw),
        component: SamplingStandardListPage,
    });
    const detail = createRoute({ getParentRoute: () => root, path: "/qc/sampling-standard/$slug",
        component: () => <SamplingStandardPage slug="std-1" />,
    });
    const history = createMemoryHistory({ initialEntries: [page === "list" ? listPath : listPath + "/std-1"] });
    const router = createRouter({ routeTree: root.addChildren([application.addChildren([list]), detail]), history });
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    await router.load();
    render(<Provider store={createStore()}><QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider></Provider>);
}
const pending = () => new Promise<never>(() => {});

it("T38.3 shows the list title", async () => {
    reads.list.mockImplementation(pending);
    await mount("list");
    expect(screen.getByRole("heading", { name: "Standar Sampling" })).toBeTruthy();
});
it("T38.3 shows the table skeleton during the first read", async () => {
    reads.list.mockImplementation(pending);
    await mount("list");
    expect(screen.getByRole("table").querySelector('[data-slot="skeleton"]')).toBeTruthy();
});
it("T38.4 shows two section skeletons during the first read", async () => {
    reads.detail.mockImplementation(pending);
    await mount("detail");
    expect(screen.getByLabelText("Memuat data").querySelectorAll('[data-slot="skeleton"]')).toHaveLength(2);
});
for (const [id, page] of [["T38.3", "list"], ["T38.4", "detail"]] as const) {
    it(`${id} shows the load error and retry action`, async () => {
        reads[page].mockRejectedValue(new Error("unavailable"));
        await mount(page);
        expect((await screen.findByRole("alert")).textContent).toContain("Standar sampling tidak dapat dimuat");
        expect(screen.getByRole("button", { name: "Coba lagi" })).toBeTruthy();
    });
    it(`${id} retries the failed read exactly once`, async () => {
        reads[page].mockRejectedValue(new Error("unavailable"));
        await mount(page);
        fireEvent.click(await screen.findByRole("button", { name: "Coba lagi" }));
        await waitFor(() => expect(reads[page]).toHaveBeenCalledTimes(2));
    });
}
it("T38.4 shows the not-found state for an unknown slug", async () => {
    reads.detail.mockRejectedValue(new ApiClientError(404, "Not found"));
    await mount("detail");
    expect(await screen.findByText("Standar sampling tidak ditemukan")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Coba lagi" })).toBeNull();
});
it("T38.4 links back to the list", async () => {
    reads.detail.mockImplementation(pending);
    await mount("detail");
    expect(screen.getByRole("link", { name: "Standar Sampling" }).getAttribute("href")).toBe("/qc/sampling-standard?page=1&take=25");
});
it.each([
    ["DRAFT", null, "Umum AQL 4,0"],
    ["PUBLISHED", 2, "Kritis AQL 1,0"],
    ["ARCHIVED", 3, "Versi 3"],
])("T38.4 titles the loaded %s version with its name (ui.md → Version page)", async (status, version_number, name) => {
    reads.detail.mockResolvedValue({ ...isoVersion(4, { name }), status, version_number });
    await mount("detail");
    expect((await screen.findByRole("heading", { level: 1, name })).textContent).toBe(name);
});
it("T38.3 shows the list empty state with its headline", async () => {
    reads.list.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: { page: 1, take: 25 } });
    await mount("list");
    expect(await screen.findByText("Belum ada standar sampling.")).toBeTruthy();
});
