/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import { afterEach, expect, it, vi } from "vitest";
import { ApiOutcomeUnknownError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";

vi.mock("@/features/master/unit/unit.service", () => ({ list: vi.fn(), detail: vi.fn(), create: vi.fn(), update: vi.fn(), deleteUnit: vi.fn(), bulkDelete: vi.fn() }));
vi.mock("@/features/master/unit/use.unit", async (importOriginal) => ({
    ...await importOriginal<typeof import("@/features/master/unit/use.unit")>(),
    useInventoryUnitTableState: () => ({ queryParams: { take: 25, page: 1 }, search: "", setSearch: vi.fn(), sortBy: "name", sortOrder: "asc", onSort: vi.fn(), setPage: vi.fn(), setPageSize: vi.fn() }),
}));
vi.mock("@tanstack/react-router", async (original) => ({
    ...(await original<typeof import("@tanstack/react-router")>()),
    useRouter: () => ({ invalidate: vi.fn(() => Promise.resolve()) }),
    Link: ({ children }: { children: React.ReactNode }) => <a href="/">{children}</a>,
    useNavigate: () => vi.fn(),
    useSearch: () => ({ tab: "unit" }),
    useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }),
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/components/auth/can", () => ({ Can: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/features/master/unit-conversion/components/unit-conversion-list", () => ({ UnitConversionList: () => null }));
vi.mock("@/features/master/unit-conversion/components/unit-conversion-sheet", () => ({ UnitConversionSheet: () => null }));
import * as service from "@/features/master/unit/unit.service";
import { UnitList } from "@/features/master/unit/components";

afterEach(() => {
    vi.mocked(service.list).mockReset();
    vi.mocked(service.create).mockReset();
});

const NOTICE = "Unit tersimpan. Data terbaru gagal dimuat.";
const LOAD_ERROR = "Gagal memuat data satuan. Silakan coba lagi.";
const page = { items: [{ id: 5, name: "ROLL", slug: "roll" }], total: 1, page: 1, take: 25, query: { take: 25 } };

it("shows the saved-but-stale Alert on the list when the refresh after a save fails, and Muat Ulang clears it (AC12)", async () => {
    vi.mocked(service.list).mockResolvedValueOnce(page);
    vi.mocked(service.create).mockResolvedValueOnce({ id: 1, name: "Box", slug: "box" });
    const store = createStore();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(<Provider store={store}><QueryClientProvider client={client}><UnitList /></QueryClientProvider></Provider>);
    await waitFor(() => expect(service.list).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
    vi.mocked(service.list).mockRejectedValue(new Error("refresh failed"));

    fireEvent.click(screen.getByRole("button", { name: /Tambah Satuan/ }));
    fireEvent.change(await screen.findByLabelText(/Nama Unit/), { target: { value: "Box" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    expect(await screen.findByText(NOTICE)).toBeDefined();
    // One channel per situation (DS-M01): the screen keeps its last rows and shows no second error.
    await waitFor(() => expect(screen.getByText("ROLL")).toBeDefined());
    expect(screen.queryByText(LOAD_ERROR)).toBeNull();
    expect(store.get(notificationAtom)).toMatchObject({ title: "Tambah Unit" });
    expect(store.get(errorAtom).message).toBe("");
    await waitFor(() => expect(screen.queryByLabelText(/Nama Unit/)).toBeNull());

    vi.mocked(service.list).mockReset();
    vi.mocked(service.list).mockResolvedValue(page);
    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));

    await waitFor(() => expect(screen.queryByText(NOTICE)).toBeNull());
});

it("shows the same Alert when Kirim Ulang answers 201 and the refresh after it fails (AC12)", async () => {
    vi.mocked(service.list).mockResolvedValueOnce(page);
    vi.mocked(service.create)
        .mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch")))
        .mockResolvedValueOnce({ id: 1, name: "Box", slug: "box" });
    const store = createStore();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(<Provider store={store}><QueryClientProvider client={client}><UnitList /></QueryClientProvider></Provider>);
    await waitFor(() => expect(service.list).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: /Tambah Satuan/ }));
    fireEvent.change(await screen.findByLabelText(/Nama Unit/), { target: { value: "Box" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await screen.findByText("Status penyimpanan belum pasti");
    vi.mocked(service.list).mockRejectedValue(new Error("refresh failed"));
    fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));

    expect(await screen.findByText(NOTICE)).toBeDefined();
    // One channel per situation (DS-M01): the screen keeps its last rows and shows no second error.
    await waitFor(() => expect(screen.getByText("ROLL")).toBeDefined());
    expect(screen.queryByText(LOAD_ERROR)).toBeNull();
    expect(store.get(notificationAtom)).toMatchObject({ title: "Tambah Unit" });
    expect(store.get(errorAtom).message).toBe("");
    await waitFor(() => expect(screen.queryByLabelText(/Nama Unit/)).toBeNull());

    vi.mocked(service.list).mockReset();
    vi.mocked(service.list).mockResolvedValue(page);
    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));

    await waitFor(() => expect(screen.queryByText(NOTICE)).toBeNull());
});

async function saveBoxWithFailingRefresh() {
    vi.mocked(service.create).mockResolvedValueOnce({ id: 1, name: "Box", slug: "box" });
    const store = createStore();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(<Provider store={store}><QueryClientProvider client={client}><UnitList /></QueryClientProvider></Provider>);
    await waitFor(() => expect(service.list).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
    return store;
}

async function saveBox() {
    fireEvent.click(screen.getByRole("button", { name: /Tambah Satuan/ }));
    fireEvent.change(await screen.findByLabelText(/Nama Unit/), { target: { value: "Box" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
}

it("keeps the load error when the refresh fails and no earlier load gave rows (DS-M01, F1)", async () => {
    vi.mocked(service.list).mockRejectedValue(new Error("never loaded"));
    await saveBoxWithFailingRefresh();
    expect(await screen.findByText(LOAD_ERROR)).toBeDefined();

    await saveBox();

    expect(await screen.findByText(NOTICE)).toBeDefined();
    expect(screen.getByText(LOAD_ERROR)).toBeDefined();
});

it("keeps the notice and the rows when Muat Ulang fails again (F2)", async () => {
    vi.mocked(service.list).mockResolvedValueOnce(page);
    await saveBoxWithFailingRefresh();
    vi.mocked(service.list).mockRejectedValue(new Error("refresh failed"));
    await saveBox();
    expect(await screen.findByText(NOTICE)).toBeDefined();
    await waitFor(() => expect(screen.getByText("ROLL")).toBeDefined());
    const callsBefore = vi.mocked(service.list).mock.calls.length;

    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));

    await waitFor(() => expect(vi.mocked(service.list).mock.calls.length).toBeGreaterThan(callsBefore));
    await waitFor(() => expect((screen.getByRole("button", { name: "Muat Ulang" }) as HTMLButtonElement).disabled).toBe(false));
    expect(screen.getByText(NOTICE)).toBeDefined();
    expect(screen.getByText("ROLL")).toBeDefined();
    expect(screen.queryByText(LOAD_ERROR)).toBeNull();
});
