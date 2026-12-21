/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { PERMISSIONS } from "@/shared/permissions";
import { currentUserAtom } from "@/features/auth/auth.store";
import { transferHeldClasses } from "@/features/warehouse/transfer/transfer.labels";

const tableStateMock = vi.fn();
const listMock = vi.fn();
const warehousesMock = vi.fn();
const warehouseQueries: unknown[] = [];
const searchMock = vi.fn();
const navigateMock = vi.fn();

vi.mock("@/features/warehouse/transfer/use.transfer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/warehouse/transfer/use.transfer")>()),
  useTransferTableState: () => tableStateMock(),
  useTransferList: (...args: unknown[]) => listMock(...args),
  useTransferWarehouses: (query: unknown) => { warehouseQueries.push(query); return warehousesMock(); },
}));
vi.mock("@tanstack/react-router", async () => {
  const actual = await vi.importActual<typeof import("@tanstack/react-router")>("@tanstack/react-router");
  return {
    ...actual,
    Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
    useSearch: () => searchMock(),
    useNavigate: () => navigateMock,
  };
});
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: (title: string) => { document.title = title; } }));

import { TransferList } from "@/features/warehouse/transfer/components/transfer-list";

function renderList(permissions: string[]) {
  const store = createStore();
  store.set(currentUserAtom, {
    id: "u1", email: "staff@example.test", status: "ACTIVE", role: "staff", permissions,
    profile: { first_name: "Staff", last_name: null, photo: null },
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}><JotaiProvider store={store}>{children}</JotaiProvider></QueryClientProvider>
  );
  return render(<TransferList />, { wrapper });
}

const emptyData = { items: [], total: 0, page: 1, take: 20, query: {}, group_counts: { draft: 0, preparing: 0, pending_approval: 0, ready_to_send: 0, in_transit: 0, completed: 0, cancelled: 0 } };
const state = {
  search: "", setSearch: vi.fn(), queryParams: { page: 1, take: 20 }, statusGroup: "all",
  setStatusGroup: vi.fn(), setEntityType: vi.fn(), setSourceWarehouse: vi.fn(), setDestinationWarehouse: vi.fn(),
  setPage: vi.fn(), setPageSize: vi.fn(), reset: vi.fn(),
};

beforeEach(() => {
  warehouseQueries.length = 0;
  tableStateMock.mockReturnValue(state);
  listMock.mockReturnValue({ data: emptyData, isLoading: false, isFetching: false, isError: false });
  warehousesMock.mockReturnValue({ data: [] });
  searchMock.mockReturnValue({ page: 1, take: 20, status_group: "my_tasks" });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("TransferList", () => {
  it("marks no row with the Stok lama pill, whatever its stock_domain (AC59)", () => {
    const row = transferRow({ stock_domain: "LEGACY" });
    listMock.mockReturnValue({ data: { ...emptyData, total: 1, items: [row] }, isLoading: false, isFetching: false, isError: false });
    renderList([PERMISSIONS.warehouse.transferRead]);
    expect(screen.getByRole("link", { name: row.document_number })).toBeDefined();
    expect(screen.queryByText("Stok lama")).toBeNull();
  });

  it("shows status tabs with API counts", () => {
    listMock.mockReturnValueOnce({ data: { ...emptyData, total: 3, group_counts: { ...emptyData.group_counts, draft: 3, in_transit: 5 } }, isLoading: false, isFetching: false });
    renderList([PERMISSIONS.warehouse.transferRead]);
    expect(screen.getByRole("tab", { name: "Semua (8)" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Status" })).toBeTruthy();
    expect(warehouseQueries).toContainEqual({ purpose: "filter" });
  });

  it("shows access-scoped empty copy when actor has no Warehouse read scope", () => {
    renderList([PERMISSIONS.warehouse.transferRead]);
    expect(screen.getByText("Belum ada transfer stok di gudang yang dapat Anda akses.")).toBeDefined();
  });

  it("sets list title and shows standard retry error without raw fetch text", () => {
    listMock.mockReturnValue({ data: undefined, isLoading: false, isFetching: false, isError: true, refetch: vi.fn() });
    renderList([PERMISSIONS.warehouse.transferRead]);
    expect(document.title).toBe("Transfer Stok");
    expect(screen.getByRole("alert").textContent).toContain("Data transfer stok gagal dimuat. Periksa koneksi, lalu coba lagi.");
    expect(screen.getByRole("alert").getAttribute("data-slot")).toBe("alert");
    expect(screen.getByRole("alert").className).toContain("flex flex-col items-start gap-3");
    expect(screen.getByRole("button", { name: "Coba Lagi" })).toBeDefined();
    expect(screen.queryByText("Failed to fetch")).toBeNull();
  });

  it("marks active status tab with primary underline and text", () => {
    tableStateMock.mockReturnValue({ ...state, statusGroup: "draft" });
    renderList([PERMISSIONS.warehouse.transferRead]);
    const activeTab = screen.getByRole("tab", { name: "Semua (0)" });
    expect(activeTab.getAttribute("aria-selected")).toBe("true");
    expect(activeTab.className).toContain("aria-selected:border-primary");
    expect(activeTab.className).toContain("aria-selected:text-primary");
    expect(screen.getByRole("combobox", { name: "Status" }).textContent).toContain("Draf");
  });

  it.each([
    ["first use", "Buat transfer dari halaman Detail Gudang atau tombol Buat Transfer Stok."],
    ["search", "Tidak ada transfer yang sesuai dengan pencarian."],
    ["filters", "Tidak ada transfer yang sesuai dengan filter."],
    ["status", "Belum ada transfer pada status ini."],
  ])("shows designed empty message for %s", (caseName, message) => {
    tableStateMock.mockReturnValue({
      ...state,
      ...(caseName === "search" ? { search: "TRF-404", queryParams: { ...state.queryParams, search: "TRF-404" } } : {}),
      ...(caseName === "filters" ? { queryParams: { ...state.queryParams, entity_type: "RM" } } : {}),
      ...(caseName === "status" ? { statusGroup: "draft" } : {}),
    });
    renderList(caseName === "first use" ? [PERMISSIONS.warehouse.transferRead, PERMISSIONS.warehouse.read] : [PERMISSIONS.warehouse.transferRead]);
    expect(screen.getByText(message)).toBeTruthy();
  });

  it("shows a headline with each empty description", () => {
    tableStateMock.mockReturnValue({ ...state, search: "TRF-404", queryParams: { ...state.queryParams, search: "TRF-404" } });
    renderList([PERMISSIONS.warehouse.transferRead]);
    expect(screen.getByRole("heading", { name: "Transfer tidak ditemukan" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Atur Ulang" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
    expect(screen.getByRole("button", { name: "Hapus Kata Kunci" })).toBeTruthy();
  });

  it("shows the filter placeholders in title case", () => {
    renderList([PERMISSIONS.warehouse.transferRead]);
    expect(screen.getByRole("combobox", { name: "Jenis" }).textContent).toContain("Semua Jenis");
    expect(screen.getByRole("combobox", { name: "Gudang asal" }).textContent).toContain("Semua Gudang Asal");
    expect(screen.getByRole("combobox", { name: "Gudang tujuan" }).textContent).toContain("Semua Gudang Tujuan");
  });

  it("keeps the table and its toolbar while a refetch runs, and warns on open differences", () => {
    const row = {
      slug: "trf-1", document_number: "TRF-0001", entity_type: "RM", status: "DRAFT", created_at: "2026-11-27T01:00:00.000Z",
      source_warehouse: { slug: "a", name: "Gudang A" }, destination_warehouse: { slug: "b", name: "Gudang B" }, summary: { total_open: 2 },
    };
    listMock.mockReturnValue({ data: { ...emptyData, total: 1, items: [row] }, isLoading: false, isFetching: true, isError: false, refetch: vi.fn() });
    renderList([PERMISSIONS.warehouse.transferRead]);
    expect(screen.getByRole("heading", { name: /Transfer Stok\s*\(1\)/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Muat Ulang Transfer" })).toBeTruthy();
    expect(screen.getByText("TRF-0001")).toBeTruthy();
    expect(screen.getByText("Ada Selisih")).toBeTruthy();
  });

  it("shows the label (Outlet) after the outlet name of an outlet end, in Asal and Tujuan (BR77)", () => {
    const outletRow = (change: object) => ({
      slug: "trf-9", document_number: "TRF-0009", entity_type: "FG", status: "IN_TRANSIT", created_at: "2026-12-05T01:00:00.000Z", summary: { total_open: 0 },
      source_warehouse: { slug: "gfg-sby", name: "Pusat SBY" }, destination_warehouse: { slug: "otl-tp", name: "Outlet TP" },
      source: { kind: "WAREHOUSE", slug: "gfg-sby", name: "Pusat SBY" }, destination: { kind: "OUTLET", slug: "otl-tp", name: "Outlet TP" }, ...change,
    });
    listMock.mockReturnValue({ data: { ...emptyData, total: 2, items: [outletRow({}), outletRow({ slug: "trf-8", document_number: "TRF-0008", source_warehouse: { slug: "otl-tp", name: "Outlet TP" }, destination_warehouse: { slug: "gfg-sby", name: "Pusat SBY" }, source: { kind: "OUTLET", slug: "otl-tp", name: "Outlet TP" }, destination: { kind: "WAREHOUSE", slug: "gfg-sby", name: "Pusat SBY" } })] }, isLoading: false, isFetching: false, isError: false, refetch: vi.fn() });
    renderList([PERMISSIONS.warehouse.transferRead]);
    expect(screen.getAllByText("Outlet TP (Outlet)")).toHaveLength(2);
    expect(screen.getAllByText("Pusat SBY")).toHaveLength(2);
    expect(screen.getByRole("columnheader", { name: "Asal" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Tujuan" })).toBeTruthy();
  });

  it("hides create action without transfer-write permission", () => {
    renderList([PERMISSIONS.warehouse.transferRead]);
    expect(screen.queryByRole("link", { name: "Buat Transfer Stok" })).toBeNull();
  });

  it("shows create action with transfer-write permission", () => {
    renderList([PERMISSIONS.warehouse.transferWrite]);
    expect(screen.getByRole("link", { name: "Buat Transfer Stok" })).toBeTruthy();
  });

  it("AC18 lists Perlu Tindakan Saya as the first tab with its count and the step label of each row", () => {
    tableStateMock.mockReturnValue({ ...state, statusGroup: "my_tasks" });
    listMock.mockReturnValue({
      data: { ...emptyData, total: 1, items: [transferRow({ document_number: "TRF-202611-00004", next_steps: [nextStep("Setujui kirim")] })], group_counts: { ...emptyData.group_counts, my_tasks: 1 } },
      isLoading: false, isFetching: false, isError: false,
    });
    renderList([PERMISSIONS.warehouse.transferRead]);
    expect(screen.getAllByRole("tab")[0]?.textContent).toBe("Perlu Tindakan Saya (1)");
    expect(screen.getByRole("tab", { name: "Perlu Tindakan Saya (1)" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("TRF-202611-00004")).toBeTruthy();
    expect(screen.getByText("Langkah Berikutnya")).toBeTruthy();
    expect(screen.getAllByRole("tab")).toHaveLength(2);
    expect(screen.getByRole("combobox", { name: "Status" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Setujui kirim" }).getAttribute("href")).toContain("/warehouse/transfer/$slug");
    expect(screen.getByText("Setujui kirim")).toBeTruthy();
  });

  it.each([
    ["AC19", "Setujui kirim"],
    ["AC20", "Catat penerimaan"],
    ["AC20", "Setujui penerimaan"],
    ["AC21", "Setujui kehilangan"],
  ])("%s my_tasks page renders the step label %s", (_ac, label) => {
    tableStateMock.mockReturnValue({ ...state, statusGroup: "my_tasks" });
    listMock.mockReturnValue({
      data: { ...emptyData, total: 1, items: [transferRow({ next_steps: [nextStep(label)] })], group_counts: { ...emptyData.group_counts, my_tasks: 1 } },
      isLoading: false, isFetching: false, isError: false,
    });
    renderList([PERMISSIONS.warehouse.transferRead]);
    expect(screen.getByText(label)).toBeTruthy();
  });

  it("AC18 shows the Perlu Tindakan Saya empty text when no transfer waits for the actor", () => {
    tableStateMock.mockReturnValue({ ...state, statusGroup: "my_tasks" });
    renderList([PERMISSIONS.warehouse.transferRead]);
    expect(screen.getByText("Tidak ada transfer yang menunggu tindakan Anda.")).toBeTruthy();
  });

  it("AC18 sums Semua over the seven status groups and leaves Perlu Tindakan Saya out", () => {
    listMock.mockReturnValueOnce({ data: { ...emptyData, total: 8, group_counts: { ...emptyData.group_counts, draft: 3, in_transit: 5, my_tasks: 5 } }, isLoading: false, isFetching: false });
    renderList([PERMISSIONS.warehouse.transferRead]);
    expect(screen.getByRole("tab", { name: "Semua (8)" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Perlu Tindakan Saya (5)" })).toBeTruthy();
  });

  it("shows a dash in Langkah Berikutnya when a row has no step the actor can take", () => {
    listMock.mockReturnValue({ data: { ...emptyData, total: 1, items: [transferRow({ next_steps: [] })] }, isLoading: false, isFetching: false, isError: false });
    renderList([PERMISSIONS.warehouse.transferRead]);
    expect(screen.getByText("–")).toBeTruthy();
  });

  it("AC18 keeps Semua and does not navigate when the URL has no status_group", () => {
    searchMock.mockReturnValue({ page: 1, take: 20 });
    tableStateMock.mockReturnValue({ ...state, statusGroup: "all" });
    listMock.mockReturnValue({
      data: { ...emptyData, total: 2, items: [transferRow({ next_steps: [nextStep("Setujui kirim")] })], group_counts: { ...emptyData.group_counts, my_tasks: 2 } },
      isLoading: false, isFetching: false, isError: false,
    });
    renderList([PERMISSIONS.warehouse.transferRead]);
    expect(screen.getByRole("tab", { name: /^Semua \(/ }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tab", { name: "Perlu Tindakan Saya (2)" }).getAttribute("aria-selected")).toBe("false");
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it("AC18 selects Perlu Tindakan Saya and does not navigate when the URL has status_group my_tasks", () => {
    searchMock.mockReturnValue({ page: 1, take: 20, status_group: "my_tasks" });
    tableStateMock.mockReturnValue({ ...state, statusGroup: "my_tasks" });
    listMock.mockReturnValue({
      data: { ...emptyData, total: 2, items: [transferRow({ next_steps: [nextStep("Setujui kirim")] })], group_counts: { ...emptyData.group_counts, my_tasks: 2 } },
      isLoading: false, isFetching: false, isError: false,
    });
    renderList([PERMISSIONS.warehouse.transferRead]);
    expect(screen.getByRole("tab", { name: "Perlu Tindakan Saya (2)" }).getAttribute("aria-selected")).toBe("true");
    expect(navigateMock).not.toHaveBeenCalled();
  });
});

function transferRow(overrides: Record<string, unknown>) {
  return {
    slug: "trf-1", document_number: "TRF-0001", entity_type: "RM", status: "PENDING_SEND_APPROVAL", created_at: "2026-11-27T01:00:00.000Z",
    source_warehouse: { slug: "gfg-sby", name: "Pusat SBY" }, destination_warehouse: { slug: "gfg-bdg", name: "Bandung" }, summary: { total_open: 0 },
    ...overrides,
  };
}

function nextStep(label: string) {
  return { code: "APPROVE_SEND", label, role: "head", warehouse: { slug: "gfg-sby", name: "Pusat SBY" }, can_act: true, reason: null };
}

 it("shows a hold badge only on held transfers", () => { listMock.mockReturnValue({ data: { ...emptyData, total: 1, items: [transferRow({ held: true })] }, isLoading: false, isFetching: false }); renderList([PERMISSIONS.warehouse.transferRead]); expect(screen.getByText("Ditahan").className).toContain(transferHeldClasses); cleanup(); listMock.mockReturnValue({ data: { ...emptyData, total: 1, items: [transferRow({ held: false })] }, isLoading: false, isFetching: false }); renderList([PERMISSIONS.warehouse.transferRead]); expect(screen.queryByText("Ditahan")).toBeNull(); });
