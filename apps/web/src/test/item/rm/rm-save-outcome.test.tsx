// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDefaultStore } from "jotai";
import { RmItemFormSheet } from "@/features/item/rm/components/rm-item-form-sheet";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { PERMISSIONS } from "@/shared/permissions";
import { itemRow } from "../fixtures";

const state = vi.hoisted(() => ({
  createAsync: vi.fn(),
  updateAsync: vi.fn(),
  reloadAsync: vi.fn(),
  refreshAfterSave: vi.fn(async () => true),
  savedRefreshFailed: vi.fn(),
  navigate: vi.fn(),
  permissions: [] as string[],
  blockOptions: undefined as undefined | { shouldBlockFn: () => boolean },
}));

vi.mock("@/features/item/components/item-unit-conversion-field", async () => (await import("../fixtures")).itemUnitConversionFieldStub);
vi.mock("@tanstack/react-router", () => ({
  useBlocker: (options: { shouldBlockFn: () => boolean }) => {
    state.blockOptions = options;
    return { status: "idle", proceed: vi.fn(), reset: vi.fn() };
  },
  useNavigate: () => state.navigate,
}));
vi.mock("@/features/auth/use.permissions", () => ({
  usePermissions: () => ({
    has: (key: string) => state.permissions.includes(key),
    hasAny: (keys: string[]) => keys.some((key) => state.permissions.includes(key)),
    hasAll: (keys: string[]) => keys.every((key) => state.permissions.includes(key)),
  }),
}));
vi.mock("@/features/item/rm/use.rm", () => ({
  useFormRmItem: () => ({
    create: { mutateAsync: (body: unknown) => state.createAsync(body), isPending: false },
    update: { mutateAsync: (input: unknown) => state.updateAsync(input), isPending: false },
    reload: (id: string) => state.reloadAsync(id),
    refreshAfterSave: () => state.refreshAfterSave(),
  }),
}));
vi.mock("@/features/item/category/use-item-categories", () => ({
  useItemCategories: () => ({
    data: [{ id: 1, slug: "parfum", name: "Parfum" }],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));
// The supplier section reads the readable supplier list; these tests add no supplier rows.
vi.mock("@/features/suppliers/use.supplier-options", () => ({
  useReadableSupplierOptions: () => ({ suppliers: [], isLoading: false, isError: false, refetch: vi.fn() }),
}));
vi.mock("@/features/master/unit/use.unit-picker", () => ({
  useUnitSelector: () => ({
    data: { items: [{ name: "Botol", slug: "botol" }] },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));

const RM_ID = "9c4e2b1a-7d3f-4a5b-8e6c-2f1a0b9d8c7e";
const FO_SKU = "FO-NEW";
const UNCERTAIN_TITLE = "Status penyimpanan belum pasti";
const UNCERTAIN_TEXT = "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali.";
const SKU_TAKEN_UNCERTAIN_TEXT = "SKU sudah dipakai. Item ini mungkin sudah tersimpan. Pilih Periksa Data untuk memastikan.";
const STALE_MESSAGE = "Data sudah diubah pengguna lain. Muat ulang lalu coba lagi.";
const STALE_RESEND_TEXT = "Data sudah berubah. Muat Ulang untuk memeriksa data.";
const FAILED_SAVE_TEXT = "Item belum tersimpan. Periksa isian lalu coba lagi.";

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
});

beforeEach(() => {
  vi.clearAllMocks();
  state.permissions = [PERMISSIONS.item.rmRead, PERMISSIONS.item.rmWrite];
  state.createAsync.mockResolvedValue(itemRow({ type: "RM" }));
  state.updateAsync.mockResolvedValue(itemRow({ type: "RM" }));
  state.reloadAsync.mockResolvedValue(itemRow({ type: "RM" }));
  state.refreshAfterSave.mockResolvedValue(true);
});

afterEach(() => {
  cleanup();
});

function lostAnswer() {
  return new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch"));
}

function editRow(version: number) {
  return itemRow({
    id: RM_ID,
    sku: "A10M-GOR",
    type: "RM",
    name: "Alkohol 96",
    category: { id: 1, slug: "parfum", name: "Parfum" },
    unit: "Botol",
    size: null,
    gender: null,
    min_stock: 12.5,
    is_others: true,
    version,
    description: null,
  });
}

function renderCreate(onClose = vi.fn()) {
  render(<RmItemFormSheet item={null} onClose={onClose} onSavedRefreshFailed={state.savedRefreshFailed} />);
  return onClose;
}

function renderEdit(onClose = vi.fn()) {
  render(<RmItemFormSheet item={editRow(3)} onClose={onClose} onSavedRefreshFailed={state.savedRefreshFailed} />);
  return onClose;
}

function typeInto(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label, { exact: false }), { target: { value } });
}

function fillCreateForm(sku: string) {
  typeInto("SKU", sku);
  typeInto("Nama", "Alkohol 96");
  fireEvent.click(screen.getByRole("combobox", { name: "Kategori" }));
  fireEvent.change(screen.getByPlaceholderText("Cari atau buat baru..."), { target: { value: "Botol" } });
  fireEvent.click(screen.getByRole("option", { name: "Buat baru: Botol" }));
  fireEvent.click(screen.getByRole("combobox", { name: "Satuan" }));
  fireEvent.click(screen.getByRole("option", { name: "Botol" }));
}

function submitCreate() {
  fireEvent.click(screen.getByRole("button", { name: "Tambah" }));
}

function submitEdit() {
  fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
}

function skuInput() {
  return screen.getByRole("textbox", { name: "SKU*" }) as HTMLInputElement;
}

describe("DS-M07 lost answer on create (RM side panel)", () => {
  it("shows the uncertain outcome, a read-only form, and Kirim Ulang", async () => {
    state.createAsync.mockRejectedValueOnce(lostAnswer());
    renderCreate();
    fillCreateForm(FO_SKU);

    submitCreate();

    expect(await screen.findByText(UNCERTAIN_TITLE)).toBeTruthy();
    expect(screen.getByText(UNCERTAIN_TEXT)).toBeTruthy();
    // The fields sit in a disabled fieldset: read-only without a per-field disabled attribute.
    expect((skuInput().closest("fieldset") as HTMLFieldSetElement).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tambah" })).toBeNull();
  });

  it("resends the same payload and closes once the resend saves", async () => {
    state.createAsync.mockRejectedValueOnce(lostAnswer()).mockResolvedValueOnce(itemRow({ type: "RM" }));
    const onClose = renderCreate();
    fillCreateForm(FO_SKU);
    submitCreate();
    await screen.findByText(UNCERTAIN_TITLE);

    fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(state.createAsync.mock.calls).toHaveLength(2);
    expect(state.createAsync.mock.calls[1]).toEqual(state.createAsync.mock.calls[0]);
  });

  it("keeps the uncertain outcome when the resend answers SKU_TAKEN and offers Periksa Data", async () => {
    state.createAsync
      .mockRejectedValueOnce(lostAnswer())
      .mockRejectedValueOnce(new ApiClientError(409, "SKU sudah dipakai item lain", { code: "SKU_TAKEN" }));
    renderCreate();
    fillCreateForm(FO_SKU);
    submitCreate();
    await screen.findByText(UNCERTAIN_TITLE);

    fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));

    expect(await screen.findByText(SKU_TAKEN_UNCERTAIN_TEXT)).toBeTruthy();
    expect(screen.getByText(UNCERTAIN_TITLE)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Periksa Data" })).toBeTruthy();
  });

  it("opens the list filtered by the SKU from Periksa Data", async () => {
    state.permissions = [PERMISSIONS.item.rmRead];
    state.createAsync
      .mockRejectedValueOnce(lostAnswer())
      .mockRejectedValueOnce(new ApiClientError(409, "SKU sudah dipakai item lain", { code: "SKU_TAKEN" }));
    renderCreate();
    fillCreateForm(FO_SKU);
    submitCreate();
    await screen.findByText(UNCERTAIN_TITLE);
    fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
    await screen.findByText(SKU_TAKEN_UNCERTAIN_TEXT);

    fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));

    expect(state.navigate).toHaveBeenCalledWith(expect.objectContaining({
      to: "/item/rm",
      search: expect.objectContaining({ search: FO_SKU }),
    }));
  });

  it("shows the SKU_TAKEN text without the Periksa Data link when the user cannot read items", async () => {
    state.permissions = [];
    state.createAsync
      .mockRejectedValueOnce(lostAnswer())
      .mockRejectedValueOnce(new ApiClientError(409, "SKU sudah dipakai item lain", { code: "SKU_TAKEN" }));
    renderCreate();
    fillCreateForm(FO_SKU);
    submitCreate();
    await screen.findByText(UNCERTAIN_TITLE);
    fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));

    expect(await screen.findByText(SKU_TAKEN_UNCERTAIN_TEXT)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Periksa Data" })).toBeNull();
  });

  it("asks Tutup tanpa memastikan status? before an uncertain panel closes", async () => {
    state.createAsync.mockRejectedValueOnce(lostAnswer());
    const onClose = renderCreate();
    fillCreateForm(FO_SKU);
    submitCreate();
    await screen.findByText(UNCERTAIN_TITLE);

    fireEvent.click(screen.getByRole("button", { name: "Batal" }));

    expect(await screen.findByText("Tutup tanpa memastikan status?")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("DS-M07 edit resend answering STALE_VERSION (RM side panel)", () => {
  it("shows the stale message and Muat Ulang, and leaves the uncertain state", async () => {
    state.updateAsync
      .mockRejectedValueOnce(lostAnswer())
      .mockRejectedValueOnce(new ApiClientError(409, "Item sudah berubah.", { code: "STALE_VERSION" }));
    renderEdit();
    typeInto("Nama", "Alkohol 96 B");
    submitEdit();
    await screen.findByText(UNCERTAIN_TITLE);

    fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));

    expect(await screen.findByText(STALE_RESEND_TEXT)).toBeTruthy();
    expect(screen.queryByText(STALE_MESSAGE)).toBeNull();
    expect(screen.queryByText(UNCERTAIN_TITLE)).toBeNull();
    expect(screen.getByRole("button", { name: "Simpan" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect(state.reloadAsync).toHaveBeenCalledWith(RM_ID));
  });
});

describe("F-2 stale text by send (RM side panel)", () => {
  it("keeps the stale message for a first-send 409", async () => {
    state.updateAsync.mockRejectedValueOnce(new ApiClientError(409, "Item sudah berubah.", { code: "STALE_VERSION" }));
    renderEdit();
    typeInto("Nama", "Alkohol 96 B");
    submitEdit();

    expect(await screen.findByText(STALE_MESSAGE)).toBeTruthy();
    expect(screen.queryByText(STALE_RESEND_TEXT)).toBeNull();
  });
});

describe("F-1 Muat Ulang resets the form (RM side panel)", () => {
  it("shows the reloaded values and sends them with the reloaded version on the next save", async () => {
    state.updateAsync.mockRejectedValueOnce(new ApiClientError(409, "Item sudah berubah.", { code: "STALE_VERSION" }));
    state.reloadAsync.mockResolvedValueOnce(itemRow({ id: RM_ID, type: "RM", version: 4, name: "Nama Server" }));
    renderEdit();
    typeInto("Nama", "Nama Lokal");
    submitEdit();
    await screen.findByText(STALE_MESSAGE);

    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect((screen.getByLabelText("Nama", { exact: false }) as HTMLInputElement).value).toBe("Nama Server"));
    submitEdit();

    await waitFor(() => expect(state.updateAsync).toHaveBeenCalledTimes(2));
    expect(state.updateAsync).toHaveBeenLastCalledWith({ id: RM_ID, body: expect.objectContaining({ name: "Nama Server", version: 4 }) });
  });
});

describe("F-3 guard while the save outcome is uncertain (RM side panel)", () => {
  it("does not block a clean edit", () => {
    renderEdit();

    expect(state.blockOptions?.shouldBlockFn()).toBe(false);
  });

  it("blocks Back while the outcome is uncertain, even with no changed field", async () => {
    state.updateAsync.mockRejectedValueOnce(lostAnswer());
    renderEdit();
    submitEdit();
    await screen.findByText(UNCERTAIN_TITLE);

    expect(state.blockOptions?.shouldBlockFn()).toBe(true);
  });
});

describe("W03 error texts (RM side panel)", () => {
  it("says what to do for SKU_TAKEN on the first send, without the server message", async () => {
    state.createAsync.mockRejectedValueOnce(new ApiClientError(409, "Pesan server mentah", { code: "SKU_TAKEN" }));
    renderCreate();
    fillCreateForm(FO_SKU);

    submitCreate();

    expect(await screen.findByText("SKU sudah dipakai item lain. Pakai SKU lain.")).toBeTruthy();
    expect(screen.queryByText("Pesan server mentah")).toBeNull();
  });

  it("shows the fallback text, not the server message, for a failure without field details", async () => {
    state.createAsync.mockRejectedValueOnce(new ApiClientError(403, "Akses ditolak server internal", { code: "FORBIDDEN" }));
    renderCreate();
    fillCreateForm(FO_SKU);

    submitCreate();

    expect(await screen.findByText(FAILED_SAVE_TEXT)).toBeTruthy();
    expect(screen.queryByText("Akses ditolak server internal")).toBeNull();
  });
});

describe("DS-M07 refresh failure after a confirmed create (RM side panel)", () => {
  it("closes the panel and sets the save notice, with no error toast, when the list refetch fails", async () => {
    state.refreshAfterSave.mockResolvedValueOnce(false);
    const onClose = renderCreate();
    fillCreateForm(FO_SKU);
    const toastBefore = getDefaultStore().get(errorAtom);

    submitCreate();

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(state.savedRefreshFailed).toHaveBeenCalledWith("Bahan baku FO-NEW tersimpan. Data terbaru gagal dimuat.");
    expect(getDefaultStore().get(errorAtom)).toBe(toastBefore);
  });

  it("sets no save notice when the list refetch succeeds", async () => {
    const onClose = renderCreate();
    fillCreateForm(FO_SKU);

    submitCreate();

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(state.savedRefreshFailed).not.toHaveBeenCalled();
  });
});
