/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { Provider } from "jotai";
import { createStore } from "jotai/vanilla";
import { notificationAtom } from "@/shared/store";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { TransferForm } from "@/features/warehouse/transfer/components/transfer-form";

const mocks = vi.hoisted(() => ({
  create: vi.fn(), edit: vi.fn(), submit: vi.fn(), submitCreated: vi.fn(),
  invalidate: vi.fn(), fetchDetail: vi.fn(),
  pending: false,
  outcomeStatus: "idle",
  editOutcomeStatus: "idle",
  resend: vi.fn(), checkData: vi.fn(),
  itemsPending: false,
  blockerStatus: "idle" as "idle" | "blocked",
  blockerOptions: undefined as undefined | { shouldBlockFn: () => boolean; enableBeforeUnload: () => boolean },
  proceed: vi.fn(), resetBlocker: vi.fn(),
  sourceError: false,
  destinationPending: false,
  detailError: false,
  destinationOptions: [{ slug: "wh-b", name: "Gudang B", type: ["RAW_MATERIAL"] }],
  warehouseQueries: [] as Array<{ purpose: string; source_warehouse?: string }>,
  warehouses: [
    { slug: "wh-a", name: "Gudang A", type: ["RAW_MATERIAL"] },
    { slug: "wh-b", name: "Gudang B", type: ["RAW_MATERIAL"] },
    { slug: "wh-c", name: "Gudang C", type: ["RAW_MATERIAL"] },
    { slug: "wh-fg", name: "Gudang FG", type: ["FINISH_GOODS"] },
  ],
  itemOptions: [
    { item_id: "00000000-0000-4000-8000-000000000001", sku: "RM-1", name: "Barang A", good_qty: 5, good_reserved_qty: 0, good_available_qty: 5 },
    { item_id: "00000000-0000-4000-8000-000000000002", sku: "RM-2", name: "Barang B", good_qty: 8, good_reserved_qty: 0, good_available_qty: 8 },
    { item_id: "00000000-0000-4000-8000-000000000003", sku: "RM-3", name: "Barang C", good_qty: 9, good_reserved_qty: 0, good_available_qty: 9 },
  ],
  searchedItem: { item_id: "00000000-0000-4000-8000-000000000004", sku: "RM-4", name: "Barang D", good_qty: 12, good_reserved_qty: 0, good_available_qty: 12 },
  itemOptionResults: new Map<string, Array<{ item_id: string; sku: string; name: string; good_qty: number; good_reserved_qty: number; good_available_qty: number }>>(),
}));
const navigate = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-query", async (original) => ({ ...await original<typeof import("@tanstack/react-query")>(), useQueryClient: () => ({ invalidateQueries: mocks.invalidate, query: mocks.fetchDetail }) }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate, useBlocker: (options: typeof mocks.blockerOptions) => { mocks.blockerOptions = options; return { status: mocks.blockerStatus, proceed: mocks.proceed, reset: mocks.resetBlocker }; }, Link: ({ to, params, children }: { to: string; params?: { slug: string }; children: ReactNode }) => <a href={to === "/warehouse/$slug" ? `/warehouse/${params?.slug}` : to}>{children}</a> }));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: (title: string) => { document.title = title; } }));
vi.mock("@/features/warehouse/transfer/use.transfer", () => ({
  useTransferDetail: () => mocks.detailError ? ({ isPending: false, isError: true, refetch: vi.fn() }) : ({ data: undefined, isPending: false, isError: false, refetch: vi.fn() }),
  useFormTransferCreate: () => ({ submit: async (body: unknown) => ({ sent: true, response: await mocks.create(body) }), status: mocks.outcomeStatus, isSaving: mocks.pending, canResend: true, resend: mocks.resend, checkData: mocks.checkData, acknowledge: vi.fn() }),
  useFormTransferEdit: () => ({ submit: async (body: unknown) => ({ sent: true, response: await mocks.edit(body) }), status: mocks.editOutcomeStatus, isSaving: mocks.pending, canResend: true, resend: mocks.resend, checkData: mocks.checkData, acknowledge: vi.fn() }),
  useTransferItemOptions: (query?: { search?: string }) => {
    if (mocks.itemsPending) return { data: [], isPending: true };
    const search = query?.search?.toLowerCase();
    if (!search) return { data: mocks.itemOptions };
    const cached = mocks.itemOptionResults.get(search);
    if (cached) return { data: cached };
    const results = `${mocks.searchedItem.sku} ${mocks.searchedItem.name}`.toLowerCase().includes(search)
      ? [mocks.searchedItem]
      : mocks.itemOptions.filter((item) => `${item.sku} ${item.name}`.toLowerCase().includes(search));
    mocks.itemOptionResults.set(search, results);
    return { data: results };
  },
  useTransferWarehouses: (query?: { purpose: string; source_warehouse?: string }) => {
    if (!query) return { data: [], isError: false, isPending: true, refetch: vi.fn() };
    mocks.warehouseQueries.push(query);
    return { data: query.purpose === "destination" ? mocks.destinationOptions : mocks.warehouses, isError: query.purpose === "source" && mocks.sourceError, isPending: query.purpose === "destination" && mocks.destinationPending, refetch: vi.fn() };
  },
  useActionTransferSubmit: () => ({ mutateAsync: mocks.submit, isPending: mocks.pending }),
  useActionTransferSubmitCreated: () => ({ mutateAsync: mocks.submitCreated, isPending: mocks.pending }),
}));

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); mocks.pending = false; mocks.outcomeStatus = "idle"; mocks.editOutcomeStatus = "idle"; mocks.itemsPending = false; mocks.blockerStatus = "idle"; mocks.blockerOptions = undefined; mocks.sourceError = false; mocks.detailError = false; mocks.destinationPending = false; mocks.destinationOptions = [{ slug: "wh-b", name: "Gudang B", type: ["RAW_MATERIAL"] }]; mocks.warehouseQueries = []; });

function renderForm(allowed: boolean, sourceWarehouse: string | null = "wh-a") {
  const store = createStore();
  store.set(currentUserAtom, { id: "u1", email: "staff@example.test", status: "ACTIVE", role: "staff", permissions: allowed ? [PERMISSIONS.warehouse.transferWrite] : [], profile: { first_name: "Staff", last_name: null, photo: null } });
  const view = render(<Provider store={store}><TransferForm sourceWarehouse={sourceWarehouse ?? undefined} /></Provider>);
  return { ...view, store, refresh: () => view.rerender(<Provider store={store}><TransferForm sourceWarehouse={sourceWarehouse ?? undefined} /></Provider>) };
}

function renderEditForm(transfer: Parameters<typeof TransferForm>[0]["transfer"]) {
  const store = createStore();
  store.set(currentUserAtom, { id: "u1", email: "staff@example.test", status: "ACTIVE", role: "staff", permissions: [PERMISSIONS.warehouse.transferWrite], profile: { first_name: "Staff", last_name: null, photo: null } });
  return render(<Provider store={store}><TransferForm transfer={transfer} /></Provider>);
}

async function chooseType() {
  const selector = screen.getByRole("combobox", { name: "Jenis barang" });
  if (selector.textContent?.includes("Pilih jenis barang")) {
    fireEvent.click(selector);
    fireEvent.click(await screen.findByRole("option", { name: "Raw Material" }));
  }
}

async function goToItems() {
  await chooseType();
  fireEvent.click(screen.getByRole("combobox", { name: "Tujuan" }));
  fireEvent.click(await screen.findByRole("option", { name: "Gudang B" }));
  fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
  await screen.findByRole("button", { name: "Tambah Barang" });
}

async function fillValidTransfer(qty = "1") {
  await goToItems();
  fireEvent.click(screen.getByRole("button", { name: "Tambah Barang" }));
  fireEvent.click(screen.getByRole("combobox", { name: "Barang" }));
  fireEvent.click(await screen.findByRole("option", { name: /Barang A/ }));
  fireEvent.change(screen.getByRole("spinbutton", { name: "Jumlah" }), { target: { value: qty } });
}

describe("TransferForm", () => {
  it("locks the form and offers resend while the result is uncertain", () => {
    mocks.outcomeStatus = "uncertain";
    renderForm(true);
    expect(screen.getByText("Status penyimpanan belum pasti")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
    expect(mocks.checkData).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeDefined();
    expect(screen.getByRole("combobox", { name: "Jenis barang" })).toHaveProperty("disabled", true);
  });

  it("shows an unlisted resend rejection while keeping the form locked", async () => {
    mocks.create.mockRejectedValueOnce(new ApiClientError(503, "Tidak pasti"));
    mocks.resend.mockRejectedValueOnce(new ApiClientError(429, "Terlalu banyak permintaan"));
    renderForm(true);
    await fillValidTransfer();
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    mocks.outcomeStatus = "uncertain";
    // A rerender represents the outcome hook publishing uncertainty.
    fireEvent.change(screen.getByRole("spinbutton", { name: "Jumlah" }), { target: { value: "2" } });
    fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));
    expect(await screen.findByText("Terlalu banyak permintaan")).toBeDefined();
    expect(screen.getByRole("spinbutton", { name: "Jumlah" })).toHaveProperty("disabled", true);
  });

  it("resends a save, submits the saved transfer and navigates", async () => {
    mocks.create.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new Error()));
    mocks.resend.mockResolvedValueOnce({ sent: true, response: { slug: "trf-a", version: 4 } });
    mocks.submitCreated.mockResolvedValueOnce({ slug: "trf-a" });
    const view = renderForm(true);
    await fillValidTransfer();
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
    fireEvent.click(await screen.findByRole("button", { name: "Simpan dan Ajukan" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    mocks.outcomeStatus = "uncertain"; view.refresh();
    fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/warehouse/transfer/$slug", params: { slug: "trf-a" }, ignoreBlocker: true }));
    expect(mocks.create.mock.calls).toEqual([[{ entity_type: "RM", source_warehouse_slug: "wh-a", destination_warehouse_slug: "wh-b", notes: "", items: [{ item_id: "00000000-0000-4000-8000-000000000001", stock_condition: "GOOD", qty: 1 }] }]]);
    expect(mocks.resend.mock.calls).toEqual([[]]);
    expect(mocks.submitCreated.mock.calls).toEqual([[{ slug: "trf-a", expected_version: 4 }]]);
  });

  it("maps insufficient stock from a resend to the quantity field", async () => {
    mocks.create.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new Error()));
    mocks.resend.mockRejectedValueOnce(new ApiClientError(400, "Stok kurang", { code: "STOCK_INSUFFICIENT", details: [{ path: ["items", 0, "qty"], available_qty: 3 }] }));
    const view = renderForm(true);
    await fillValidTransfer("6");
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    mocks.outcomeStatus = "uncertain"; view.refresh();
    fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
    expect(await screen.findByText("Melebihi stok tersedia (Tersedia: 3)")).toBeDefined();
    expect(mocks.resend.mock.calls).toEqual([[]]);
  });

  it("locks the edit form while the result is uncertain", () => {
    mocks.editOutcomeStatus = "uncertain";
    // reason: this component mock reads only these transfer fields.
    renderEditForm({ slug: "transfer-a", document_number: "TRF-1", entity_type: "RM", source_warehouse: { slug: "wh-a" }, destination_warehouse: { slug: "wh-b" }, items: [] } as unknown as NonNullable<Parameters<typeof TransferForm>[0]["transfer"]>);
    expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeDefined();
    expect(screen.getByRole("combobox", { name: "Jenis barang" })).toHaveProperty("disabled", true);
  });

  it("renders the editable form for any stock_domain value and no legacy edit guard (AC59)", () => {
    // reason: this component mock reads only these transfer fields.
    renderEditForm({ slug: "transfer-a", document_number: "TRF-1", stock_domain: "LEGACY", entity_type: "RM", source_warehouse: { slug: "wh-a" }, destination_warehouse: { slug: "wh-b" }, items: [] } as unknown as NonNullable<Parameters<typeof TransferForm>[0]["transfer"]>);
    expect(screen.queryByText(/Dokumen stok lama tidak dapat diubah/)).toBeNull();
    expect(screen.getByRole("combobox", { name: "Jenis barang" })).toBeDefined();
  });

  it("shows skeleton rows while items load", async () => {
    mocks.itemsPending = true;
    renderForm(true);
    await goToItems();
    expect(screen.getByLabelText("Memuat barang").querySelectorAll("[data-slot=skeleton]").length).toBeGreaterThan(0);
  });

  it("requires an item type before source and item steps", () => {
    renderForm(true, null);
    expect(screen.getByRole("combobox", { name: "Jenis barang" }).textContent).toContain("Pilih jenis barang");
    expect((screen.getByRole("combobox", { name: "Gudang asal" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Barang" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows the prerequisites and empty stock messages", async () => {
    const original = mocks.itemOptions;
    mocks.itemOptions = [];
    try {
      renderForm(true, null);
      expect(screen.getByText("Pilih jenis barang dan gudang asal dulu")).toBeDefined();
      await chooseType();
      fireEvent.click(screen.getByRole("combobox", { name: "Gudang asal" }));
      fireEvent.click(await screen.findByRole("option", { name: "Gudang A" }));
      fireEvent.click(screen.getByRole("combobox", { name: "Tujuan" }));
      fireEvent.click(await screen.findByRole("option", { name: "Gudang B" }));
      fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
      expect(await screen.findByText("Tidak ada stok Good tersedia di gudang ini")).toBeDefined();
    } finally { mocks.itemOptions = original; }
  });

  it("shows Good and available quantity for a selected item", async () => {
    renderForm(true);
    await fillValidTransfer();
    expect(screen.getByText("Good")).toBeDefined();
    expect(screen.queryByRole("combobox", { name: "Kondisi" })).toBeNull();
    expect(screen.getByText(/Tersedia:/).textContent).toBe("Tersedia: 5");
  });

  it("maps insufficient stock to the quantity field", async () => {
    mocks.create.mockRejectedValueOnce(new ApiClientError(400, "Stok kurang", { code: "STOCK_INSUFFICIENT", details: [{ path: ["items", 0, "qty"], available_qty: 3 }] }));
    renderForm(true);
    await fillValidTransfer("6");
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
    expect(await screen.findByText("Melebihi stok tersedia (Tersedia: 3)")).toBeDefined();
  });

  it("blocks unsaved changes and offers to discard them", () => {
    const view = renderForm(true);
    fireEvent.change(screen.getByRole("textbox", { name: "Catatan" }), { target: { value: "Catatan baru" } });
    expect(mocks.blockerOptions?.shouldBlockFn()).toBe(true);
    expect(mocks.blockerOptions?.enableBeforeUnload()).toBe(true);
    mocks.blockerStatus = "blocked";
    view.refresh();
    expect(screen.getByRole("dialog", { name: "Buang perubahan?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Buang" }));
    expect(mocks.proceed).toHaveBeenCalled();
  });

  it("selects the only eligible source warehouse", async () => {
    const original = mocks.warehouses;
    mocks.warehouses = [original[0]!];
    renderForm(true, null);
    await chooseType();
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Gudang asal" }).textContent).toContain("Gudang A"));
    mocks.warehouses = original;
  });

  it("keeps selected items when a source change is cancelled", async () => {
    renderForm(true);
    await fillValidTransfer();
    fireEvent.click(screen.getByRole("button", { name: /Informasi Transfer/ }));
    fireEvent.click(screen.getByRole("combobox", { name: "Gudang asal" }));
    fireEvent.click(await screen.findByRole("option", { name: "Gudang C" }));
    expect(await screen.findByRole("dialog", { name: "Ubah pilihan dan hapus barang?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("dialog").querySelector("button")!);
    expect(screen.getByRole("combobox", { name: "Gudang asal" }).textContent).toContain("Gudang A");
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Barang" }).textContent).toContain("Barang A"));
  });

  it("guides the user through information, items and review", async () => {
    renderForm(true);
    expect(screen.getByRole("heading", { name: "Informasi Transfer" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tambah Barang" })).toBeNull();
    await chooseType();
    fireEvent.click(screen.getByRole("combobox", { name: "Tujuan" }));
    fireEvent.click(await screen.findByRole("option", { name: "Gudang B" }));
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Tambah Barang" })).toBeTruthy());
  });
  it("does not show destination loading before source selection", () => {
    renderForm(true, null);
    const destination = screen.getByRole("combobox", { name: "Tujuan" });
    expect((destination as HTMLButtonElement).disabled).toBe(true);
    expect(destination.textContent).toContain("Pilih tujuan");
    expect(destination.textContent).not.toContain("Memuat...");
    expect(destination.querySelector("svg.animate-spin")).toBeNull();
  });

  it("keeps a saved destination visible when edit options omit it", async () => {
    mocks.destinationOptions = [];
    const transfer = {
      slug: "transfer-a", document_number: "TRF-EDIT-002", entity_type: "RM", status: "DRAFT", version: 1,
      source_warehouse: { slug: "wh-a", name: "Gudang A" }, destination_warehouse: { slug: "wh-gone", name: "Gudang Tujuan Tersimpan" },
      notes: null, send_approval_required: null, sent_by: null, sent_at: null, send_posting_group_id: null,
      cancel_reason: null, cancelled_by: null, cancelled_at: null, created_by: "staff@example.test",
      created_at: new Date(), updated_at: new Date(), summary: { line_count: 0, total_requested: 0, total_prepared: 0, total_sent: 0, total_open: 0 }, items: [],
    } as NonNullable<Parameters<typeof TransferForm>[0]["transfer"]>;
    renderEditForm(transfer);
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Tujuan" }).textContent).toContain("Gudang Tujuan Tersimpan"));
    expect(screen.queryByText("Belum ada gudang yang dipasok dari gudang ini.")).toBeNull();
  });

  it("sets create title and shows a retryable Indonesian source load error", () => {
    mocks.sourceError = true;
    renderForm(true);
    expect(document.title).toBe("Transfer Stok Baru");
    expect(screen.getByRole("alert").textContent).toContain("Data transfer stok gagal dimuat. Periksa koneksi, lalu coba lagi.");
    expect(screen.getByRole("button", { name: "Coba Lagi" })).toBeDefined();
    expect(screen.queryByText("Failed to fetch")).toBeNull();
  });

  it("shows standard retry error when edit detail fails to load", async () => {
    mocks.detailError = true;
    const { TransferEditPage } = await import("@/features/warehouse/transfer/components/transfer-edit-page");
    render(<TransferEditPage slug="trf-a" />);
    expect(document.title).toBe("Ubah Transfer Stok");
    expect(screen.getByRole("alert").textContent).toContain("Data transfer stok gagal dimuat. Periksa koneksi, lalu coba lagi.");
    expect(screen.getByRole("button", { name: "Coba Lagi" })).toBeDefined();
    expect(screen.queryByText("Failed to fetch")).toBeNull();
  });
  it("offers an FG source for an RM transfer", async () => {
    renderForm(true, null);
    await chooseType();
    fireEvent.click(screen.getByRole("combobox", { name: "Gudang asal" }));
    expect(await screen.findByRole("option", { name: "Gudang FG" })).toBeDefined();
  });

  it("shows the FG source from warehouse detail for an RM transfer", async () => {
    renderForm(true, "wh-fg");
    await chooseType();
    expect(screen.getByRole("combobox", { name: "Gudang asal" }).textContent).toContain("Gudang FG");
  });

  it("offers an FG warehouse on the supply route for an RM transfer", async () => {
    mocks.destinationOptions = [{ slug: "wh-a", name: "Gudang A", type: ["RAW_MATERIAL"] }, { slug: "wh-fg", name: "Pusat SBY", type: ["FINISH_GOODS"] }];
    renderForm(true);
    await chooseType();
    await waitFor(() => expect(mocks.warehouseQueries).toContainEqual({ purpose: "destination", source_warehouse: "wh-a" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Tujuan" }));
    expect(await screen.findByRole("option", { name: "Pusat SBY" })).toBeDefined();
    expect(screen.queryByRole("option", { name: "Gudang A" })).toBeNull();
  });

  it("loads source in actor scope and destination from selected source", async () => {
    renderForm(true);
    await chooseType();
    await waitFor(() => expect(mocks.warehouseQueries).toContainEqual({ purpose: "source" }));
    await waitFor(() => expect(mocks.warehouseQueries).toContainEqual({ purpose: "destination", source_warehouse: "wh-a" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Tujuan" }));
    expect(await screen.findByRole("option", { name: "Gudang B" })).toBeDefined();
  });

  it("shows supply setup helper and source detail link when destination list is empty", async () => {
    mocks.destinationOptions = [];
    renderForm(true);
    await chooseType();
    expect(screen.getByText("Belum ada gudang yang dipasok dari gudang ini. Atur gudang yang dipasok di Detail Gudang.")).toBeDefined();
    expect(screen.getByRole("link", { name: "Buka Detail Gudang" }).getAttribute("href")).toBe("/warehouse/wh-a");
  });

  it("clears destination when source changes and maps route validation onto Gudang tujuan", async () => {
    renderEditForm({ slug: "transfer-a", entity_type: "RM", source_warehouse: { slug: "wh-a" }, destination_warehouse: { slug: "wh-b" }, items: [] } as unknown as NonNullable<Parameters<typeof TransferForm>[0]["transfer"]>);
    fireEvent.click(screen.getByRole("combobox", { name: "Gudang asal" }));
    fireEvent.click(await screen.findByRole("option", { name: "Gudang C" }));
    await waitFor(() => expect(mocks.warehouseQueries).toContainEqual({ purpose: "destination", source_warehouse: "wh-c" }));
    expect(screen.getByRole("combobox", { name: "Tujuan" }).textContent).toContain("Pilih tujuan");

    cleanup();
    renderForm(true);
    mocks.create.mockRejectedValueOnce(new ApiClientError(400, "Gudang tujuan tidak dipasok dari gudang asal", { code: "STOCK_TRANSFER_ROUTE_INVALID", message: "Gudang tujuan tidak dipasok dari gudang asal" }));
    await fillValidTransfer();
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
    const routeError = "Gudang tujuan tidak dipasok dari gudang asal";
    await waitFor(() => {
      const destination = screen.getByRole("combobox", { name: "Tujuan" });
      const destinationField = destination.closest('[class~="space-y-1.5"]');
      expect(destination.className).toContain("border-destructive");
      expect(destinationField?.textContent).toContain(routeError);
      expect(screen.queryByText(routeError, { selector: "form > p[role=alert]" })).toBeNull();
    });
  });
  it("shows the item name and missing SKU or barcode", async () => {
    const original = mocks.itemOptions[0]!.sku;
    mocks.itemOptions[0]!.sku = "";
    try {
      renderForm(true);
      await goToItems();
      fireEvent.click(screen.getByRole("button", { name: "Tambah Barang" }));
      fireEvent.click(screen.getByRole("combobox", { name: "Barang" }));
      fireEvent.click(await screen.findByRole("option", { name: /Barang A/ }));
      expect(screen.getByText("SKU/Barcode belum tersedia")).toBeTruthy();
    } finally {
      mocks.itemOptions[0]!.sku = original;
    }
  });

  it("keeps searched item label and stock after selecting result outside default page", async () => {
    renderForm(true);
    await goToItems();
    fireEvent.click(screen.getByRole("button", { name: "Tambah Barang" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Barang" }));
    fireEvent.change(screen.getByPlaceholderText("Search..."), { target: { value: "RM-4" } });
    fireEvent.click(await screen.findByRole("option", { name: /Barang D/ }));
    expect(document.querySelector<HTMLButtonElement>('[id="items.0.item_id"]')?.textContent).toContain("Barang D");
    expect(screen.getByRole("spinbutton", { name: "Jumlah" })).toBeDefined();
    expect(screen.getByText(/Tersedia:/).textContent).toBe("Tersedia: 12");
    expect(screen.getByText(/SKU\/Barcode: RM-4/)).toBeTruthy();
  });

  it("keeps another row's selected option out of this row's dropdown", async () => {
    renderForm(true);
    await goToItems();
    fireEvent.click(screen.getByRole("button", { name: "Tambah Barang" }));
    fireEvent.click(screen.getByRole("button", { name: "Tambah Barang" }));
    const itemSelectors = screen.getAllByRole("combobox", { name: "Barang" });
    fireEvent.click(itemSelectors[1]!);
    fireEvent.change(screen.getByPlaceholderText("Search..."), { target: { value: "RM-4" } });
    fireEvent.click(await screen.findByRole("option", { name: /Barang D/ }));
    await waitFor(() => expect(itemSelectors[1]?.getAttribute("aria-expanded")).toBe("false"));
    expect(itemSelectors[1]?.textContent).toContain("Barang D");
    expect(itemSelectors[0]?.textContent).toContain("Pilih barang");
    fireEvent.click(itemSelectors[0]!);
    await waitFor(() => expect(itemSelectors[0]?.getAttribute("aria-expanded")).toBe("true"));
    expect(screen.queryByRole("option", { name: /Barang D/ })).toBeNull();
  });

  it("shows empty search state when server returns no items", async () => {
    renderForm(true);
    await goToItems();
    fireEvent.click(screen.getByRole("button", { name: "Tambah Barang" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Barang" }));
    fireEvent.change(screen.getByPlaceholderText("Search..."), { target: { value: "missing" } });
    expect(await screen.findByText("No results found")).toBeDefined();
  });

  it("shows saved item labels and stock in edit mode", async () => {
    renderEditForm({
      slug: "transfer-a", document_number: "TRF-EDIT-001", entity_type: "RM", source_warehouse: { slug: "wh-a" }, destination_warehouse: { slug: "wh-b" },
      items: [{ item: { id: "00000000-0000-4000-8000-000000000099", sku: "RM-S", name: "Barang Tersimpan" }, stock_condition: "GOOD", requested_qty: 1, reserved_qty: 3 }],
    } as NonNullable<Parameters<typeof TransferForm>[0]["transfer"]>);
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
    await screen.findByRole("button", { name: "Tambah Barang" });
    expect(document.title).toBe("Ubah Transfer Stok: TRF-EDIT-001");
    expect(document.querySelector<HTMLButtonElement>('[id="items.0.item_id"]')?.textContent).toContain("Barang Tersimpan");
    expect(screen.getByRole("spinbutton", { name: "Jumlah" })).toBeDefined();
    expect(screen.getByText(/Tersedia:/).textContent).toBe("Tersedia: 3");
  });

  it("adds a saved reservation to the available option", async () => {
    renderEditForm({ slug: "transfer-a", document_number: "TRF-1", entity_type: "RM", source_warehouse: { slug: "wh-a" }, destination_warehouse: { slug: "wh-b" }, items: [{ item: { id: "00000000-0000-4000-8000-000000000001", name: "Barang A" }, requested_qty: 6, reserved_qty: 3 }] } as NonNullable<Parameters<typeof TransferForm>[0]["transfer"]>);
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
    expect((await screen.findByText(/Tersedia:/)).textContent).toBe("Tersedia: 8");
    expect(screen.queryByText("Jumlah melebihi stok tersedia.")).toBeNull();
  });

  it("filters server results and keeps selected item label during search", async () => {
    renderForm(true);
    await goToItems();
    fireEvent.click(screen.getByRole("button", { name: "Tambah Barang" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Barang" }));
    fireEvent.click(await screen.findByRole("option", { name: /Barang A/ }));
    fireEvent.click(screen.getByRole("combobox", { name: "Barang" }));
    fireEvent.change(screen.getByPlaceholderText("Search..."), { target: { value: "RM-2" } });
    expect(await screen.findByRole("option", { name: /Barang B/ })).toBeDefined();
    expect(screen.queryByRole("option", { name: /Barang C/ })).toBeNull();
    expect(document.querySelector<HTMLButtonElement>('[id="items.0.item_id"]')?.textContent).toContain("Barang A");
  });

  it("hides write actions without transfer permission", () => {
    renderForm(false);
    expect(screen.queryByRole("button", { name: "Simpan Draf" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Simpan dan Ajukan" })).toBeNull();
  });

  it("saves draft and allows draft quantity above available stock as information only", async () => {
    mocks.create.mockResolvedValue({ slug: "trf-a", version: 1 });
    renderForm(true);
    await fillValidTransfer("6");
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ source_warehouse_slug: "wh-a", destination_warehouse_slug: "wh-b", items: [{ item_id: "00000000-0000-4000-8000-000000000001", stock_condition: "GOOD", qty: 6 }] })));
  });

  it("shows exactly one toast when saving and submitting", async () => {
    mocks.create.mockResolvedValueOnce({ slug: "trf-a", version: 1 });
    const { store } = renderForm(true);
    const messages: ReactNode[] = [];
    const unsubscribe = store.sub(notificationAtom, () => messages.push(store.get(notificationAtom).message));
    mocks.submitCreated.mockImplementationOnce(async () => { store.set(notificationAtom, { title: "Transfer Stok", message: "Transfer diajukan" }); });
    await fillValidTransfer();
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
    fireEvent.click(await screen.findByRole("button", { name: "Simpan dan Ajukan" }));
    await waitFor(() => expect(mocks.submitCreated).toHaveBeenCalledTimes(1));
    expect(messages).toEqual(["Transfer diajukan"]);
    unsubscribe();
  });

  it("announces a confirmed save", async () => {
    mocks.create.mockResolvedValue({ slug: "trf-a", version: 1 });
    const { store } = renderForm(true);
    await fillValidTransfer();
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
    await waitFor(() => expect(store.get(notificationAtom).message).toBe("Perubahan transfer disimpan"));
  });

  it("creates once and retries create-then-submit against saved draft", async () => {
    mocks.create.mockResolvedValue({ slug: "trf-a", version: 3 });
    mocks.submitCreated.mockRejectedValueOnce(new ApiClientError(500, "Gagal sementara")).mockResolvedValueOnce({ slug: "trf-a" });
    renderForm(true);
    await fillValidTransfer();
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
    await screen.findByRole("heading", { name: "Ringkasan" });
    fireEvent.click(screen.getByRole("button", { name: "Simpan dan Ajukan" }));
    await waitFor(() => expect(screen.getByText("Gagal sementara")).toBeDefined());
    fireEvent.click(screen.getByRole("button", { name: "Simpan dan Ajukan" }));
    await waitFor(() => expect(mocks.submitCreated).toHaveBeenCalledTimes(2));
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.submitCreated).toHaveBeenNthCalledWith(1, { slug: "trf-a", expected_version: 3 });
    expect(mocks.submitCreated).toHaveBeenNthCalledWith(2, { slug: "trf-a", expected_version: 3 });
  });

  it("retries a failed version reload without showing a saving label", async () => {
    mocks.invalidate.mockResolvedValue(undefined);
    mocks.edit.mockRejectedValueOnce(new ApiClientError(409, "Versi lama", { code: "STALE_VERSION" }));
    mocks.fetchDetail.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ version: 4 });
    renderEditForm({ slug: "transfer-a", document_number: "TRF-1", version: 3, entity_type: "RM", source_warehouse: { slug: "wh-a" }, destination_warehouse: { slug: "wh-b" }, items: [{ item: { id: "00000000-0000-4000-8000-000000000001", name: "Barang A" }, stock_condition: "GOOD", requested_qty: 1, reserved_qty: 1 }] } as NonNullable<Parameters<typeof TransferForm>[0]["transfer"]>);
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
    const reload = await screen.findByRole("button", { name: "Muat Ulang" });
    expect(screen.getByRole("button", { name: "Simpan Draf" })).toHaveProperty("disabled", true);
    expect(screen.queryByText("Menyimpan...")).toBeNull();
    fireEvent.click(reload);
    await waitFor(() => expect(screen.getByRole("button", { name: "Simpan Draf" })).toHaveProperty("disabled", false));
  });

  it("reloads the version after a stale edit and sends it on retry", async () => {
    mocks.invalidate.mockResolvedValue(undefined);
    mocks.edit.mockRejectedValueOnce(new ApiClientError(409, "Versi lama", { code: "STALE_VERSION" })).mockResolvedValueOnce({ slug: "transfer-a", version: 5 });
    mocks.fetchDetail.mockResolvedValueOnce({ version: 4 });
    renderEditForm({ slug: "transfer-a", document_number: "TRF-1", version: 3, entity_type: "RM", source_warehouse: { slug: "wh-a" }, destination_warehouse: { slug: "wh-b" }, items: [{ item: { id: "00000000-0000-4000-8000-000000000001", name: "Barang A" }, stock_condition: "GOOD", requested_qty: 1, reserved_qty: 1 }] } as NonNullable<Parameters<typeof TransferForm>[0]["transfer"]>);
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
    await screen.findByText("Versi lama");
    await waitFor(() => expect(mocks.invalidate).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ["warehouse.transfer", "detail", "transfer-a"] })));
    await waitFor(() => expect(mocks.fetchDetail).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ["warehouse.transfer", "detail", "transfer-a"], staleTime: 0 })));
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
    await waitFor(() => expect(mocks.edit).toHaveBeenCalledTimes(2));
    expect(mocks.edit.mock.calls[0]?.[0]).toMatchObject({ expected_version: 3 });
    expect(mocks.edit.mock.calls[1]?.[0]).toMatchObject({ expected_version: 4 });
  });

  it("retries an unchanged edit with the saved version", async () => {
    mocks.edit.mockResolvedValue({ slug: "transfer-a", version: 4 });
    mocks.submit.mockRejectedValueOnce(new ApiClientError(500, "Gagal sementara")).mockResolvedValueOnce({});
    renderEditForm({ slug: "transfer-a", document_number: "TRF-1", version: 3, entity_type: "RM", source_warehouse: { slug: "wh-a" }, destination_warehouse: { slug: "wh-b" }, items: [{ item: { id: "00000000-0000-4000-8000-000000000001", name: "Barang A" }, stock_condition: "GOOD", requested_qty: 1, reserved_qty: 1 }] } as NonNullable<Parameters<typeof TransferForm>[0]["transfer"]>);
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
    await screen.findByRole("spinbutton", { name: "Jumlah" });
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
    fireEvent.click(await screen.findByRole("button", { name: "Simpan dan Ajukan" }));
    await screen.findByText("Gagal sementara");
    fireEvent.click(screen.getByRole("button", { name: "Simpan dan Ajukan" }));
    await waitFor(() => expect(mocks.submit).toHaveBeenCalledTimes(2));
    expect(mocks.edit).toHaveBeenCalledTimes(1);
    expect(mocks.submit.mock.calls).toEqual([[{ expected_version: 4 }], [{ expected_version: 4 }]]);
  });

  it("maps API validation details onto quantity field", async () => {
    mocks.create.mockRejectedValueOnce(new ApiClientError(422, "Invalid", { details: [{ path: ["items", 0, "qty"], message: "Jumlah tidak valid dari server" }] }));
    renderForm(true);
    await fillValidTransfer();
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
    await waitFor(() => expect(screen.getByText("Jumlah tidak valid dari server")).toBeDefined());
  });

  it("shows duplicate line validation beside affected item row", async () => {
    renderForm(true);
    await fillValidTransfer();
    fireEvent.click(screen.getByRole("button", { name: "Tambah Barang" }));
    fireEvent.click(screen.getAllByRole("combobox", { name: "Barang" })[1]!);
    fireEvent.click(await screen.findByRole("option", { name: /Barang A/ }));
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
    await waitFor(() => expect(screen.getByText("Baris tidak boleh duplikat")).toBeDefined());
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("lays out a back link, one h1 and the groups Informasi Transfer and Barang", () => {
    renderForm(true);
    expect(screen.getByRole("heading", { level: 1, name: "Transfer Stok Baru" })).toBeDefined();
    expect(screen.getByRole("heading", { level: 2, name: "Informasi Transfer" })).toBeDefined();
    expect(screen.getByRole("list", { name: "Langkah transfer" })).toBeDefined();
    expect(screen.getByText("Kembali ke Daftar Transfer")).toBeDefined();
  });

  it("removes an unsaved line with a clearly named Hapus button", async () => {
    renderForm(true);
    await goToItems();
    fireEvent.click(screen.getByRole("button", { name: "Tambah Barang" }));
    const remove = screen.getByRole("button", { name: "Hapus barang baris 1" });
    expect(remove.className).not.toContain("bg-destructive");
    fireEvent.click(remove);
    expect(screen.queryByRole("combobox", { name: "Barang" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Hapus barang baris 1" })).toBeNull();
  });

  it("disables draft save while create is pending", async () => {
    mocks.pending = true;
    renderForm(true);
    await fillValidTransfer();
    expect((screen.getByRole("button", { name: "Menyimpan..." }) as HTMLButtonElement).disabled).toBe(true);
  });
});
