// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FgBuilderForm } from "@/features/item/fg/builder/components/fg-builder-form";
import { useItemCategories } from "@/features/item/category/use-item-categories";
import { useFormFgItem } from "@/features/item/fg/use.fg";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { getDefaultStore } from "jotai";
import { PERMISSIONS } from "@/shared/permissions";
import { CATEGORIES, GOR_ID, GOR_NAME, itemRow, mutationStub, queryStub } from "../fixtures";

const state = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  reload: vi.fn(),
  refreshAfterSave: vi.fn(async () => true),
  savedRefreshFailed: vi.fn(),
  navigate: vi.fn(),
  permissions: [] as string[],
  blockOptions: undefined as undefined | { shouldBlockFn: () => boolean },
}));

vi.mock("@/features/item/components/item-unit-conversion-field", async () => (await import("../fixtures")).itemUnitConversionFieldStub);
vi.mock("@/features/forecast/settings/use.settings", async () => (await import("../fixtures")).forecastSettingsStub);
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
vi.mock("@/features/item/fg/use.fg", () => ({
  useFormFgItem: vi.fn(),
  useFgBuilderRecipe: () => ({ data: undefined, isError: false, refetch: vi.fn() }),
}));
vi.mock("@/features/item/category/use-item-categories", () => ({
  useItemCategories: vi.fn(),
}));
vi.mock("@/features/master/unit/use.unit-picker", () => ({
  useUnitSelector: vi.fn(),
}));
// The Pembelian step and the review read the readable supplier list; these tests add no supplier rows.
vi.mock("@/features/suppliers/use.supplier-options", () => ({
  useReadableSupplierOptions: () => ({ suppliers: [], isLoading: false, isError: false, refetch: vi.fn() }),
}));
vi.mock("@/features/master/size/use.size-picker", () => ({
  useSizeSelector: vi.fn(),
}));

const UNITS = [{ id: 1, slug: "pcs", name: "PCS" }, { id: 2, slug: "box", name: "BOX" }];
const SIZE_OPTIONS = [{ value: "30", label: "30 ml" }, { value: "50", label: "50 ml" }];
const UNCERTAIN_TITLE = "Status penyimpanan belum pasti";
const UNCERTAIN_TEXT = "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali.";
const SKU_TAKEN_UNCERTAIN_TEXT = "SKU sudah dipakai. Item ini mungkin sudah tersimpan. Pilih Periksa Data untuk memastikan.";
const STALE_MESSAGE = "Data sudah diubah pengguna lain. Muat ulang lalu coba lagi.";
const STALE_RESEND_TEXT = "Data sudah berubah. Muat Ulang untuk memeriksa data.";
const SKU_NEW = "GOR-30";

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
  state.permissions = [PERMISSIONS.item.fgRead, PERMISSIONS.item.fgWrite];
  state.create.mockResolvedValue(itemRow());
  state.update.mockResolvedValue(itemRow({ version: 4 }));
  state.reload.mockResolvedValue(itemRow({ version: 4 }));
  state.refreshAfterSave.mockResolvedValue(true);
  vi.mocked(useFormFgItem).mockReturnValue({
    create: mutationStub(state.create),
    update: mutationStub(state.update),
    reload: state.reload,
    refreshAfterSave: () => state.refreshAfterSave(),
  } as unknown as ReturnType<typeof useFormFgItem>);
  vi.mocked(useItemCategories).mockReturnValue(queryStub(CATEGORIES) as unknown as ReturnType<typeof useItemCategories>);
  vi.mocked(useUnitSelector).mockReturnValue(
    queryStub({ items: UNITS, total: UNITS.length, page: 1, take: 100, query: {} }) as unknown as ReturnType<typeof useUnitSelector>,
  );
  vi.mocked(useSizeSelector).mockReturnValue(
    { ...queryStub(null), options: SIZE_OPTIONS } as unknown as ReturnType<typeof useSizeSelector>,
  );
});

afterEach(() => {
  cleanup();
});

function lostAnswer() {
  return new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch"));
}

function renderCreate() {
  const onClose = vi.fn();
  render(<FgBuilderForm item={null} onClose={onClose} onSavedRefreshFailed={state.savedRefreshFailed} />);
  return onClose;
}

function renderEdit() {
  const onClose = vi.fn();
  render(<FgBuilderForm item={itemRow({ id: GOR_ID, version: 3 })} onClose={onClose} onSavedRefreshFailed={state.savedRefreshFailed} />);
  return onClose;
}

function typeInto(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label, { exact: false }), { target: { value } });
}

function pickOption(comboboxName: string, optionName: string) {
  fireEvent.click(screen.getByRole("combobox", { name: comboboxName }));
  fireEvent.click(screen.getByRole("option", { name: optionName }));
}

async function pickGender(label: string) {
  fireEvent.click(screen.getByRole("combobox", { name: /^Gender/ }));
  fireEvent.click(await screen.findByRole("option", { name: label }));
}

function currentStep() {
  const list = screen.getByRole("list", { name: "Langkah pembuatan produk" });
  return list.querySelector('[aria-current="step"]')?.textContent?.replace(/^\d+/, "");
}

async function goNext(stepName: string) {
  fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
  await waitFor(() => expect(currentStep()).toBe(stepName));
}

// A Detail step goes through Lanjut to Pembelian first (S2), then Tinjau.
async function goTinjau() {
  if (currentStep() === "Detail") await goNext("Pembelian");
  fireEvent.click(screen.getByRole("button", { name: "Tinjau" }));
  await screen.findByRole("region", { name: "Tinjau" });
}

function fillIdentitas(sku: string) {
  typeInto("SKU", sku);
  typeInto("Nama", GOR_NAME);
  pickOption("Kategori", "Parfum");
  pickOption("Satuan", "PCS");
}

async function fillDetail() {
  pickOption("Ukuran", "30 ml");
  await pickGender("Wanita");
}

// Fills the three steps and stops on Tinjau, where the save button is.
async function reachTinjau(sku: string) {
  fillIdentitas(sku);
  await goNext("Detail");
  await fillDetail();
  await goTinjau();
}

describe("DS-M07 lost answer on create (FG Builder)", () => {
  it("shows the uncertain outcome on Tinjau with read-only fields and Kirim Ulang", async () => {
    state.create.mockRejectedValueOnce(lostAnswer());
    renderCreate();
    await reachTinjau(SKU_NEW);

    fireEvent.click(screen.getByRole("button", { name: "Tambah" }));

    expect(await screen.findByText(UNCERTAIN_TITLE)).toBeTruthy();
    expect(screen.getByText(UNCERTAIN_TEXT)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tambah" })).toBeNull();
    // A read-only form: the step controls and the summary cannot change the saved payload.
    expect((screen.getByRole("button", { name: "Kembali" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("keeps the uncertain outcome when the resend answers SKU_TAKEN, and Periksa Data opens the filtered list", async () => {
    state.create
      .mockRejectedValueOnce(lostAnswer())
      .mockRejectedValueOnce(new ApiClientError(409, "SKU sudah dipakai item lain", { code: "SKU_TAKEN" }));
    renderCreate();
    await reachTinjau(SKU_NEW);
    fireEvent.click(screen.getByRole("button", { name: "Tambah" }));
    await screen.findByText(UNCERTAIN_TITLE);

    fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
    expect(await screen.findByText(SKU_TAKEN_UNCERTAIN_TEXT)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));

    expect(state.create.mock.calls).toHaveLength(2);
    expect(state.navigate).toHaveBeenCalledWith(expect.objectContaining({
      to: "/item/fg",
      search: expect.objectContaining({ search: SKU_NEW }),
    }));
  });

  it("asks Tutup tanpa memastikan status? before an uncertain panel closes", async () => {
    state.create.mockRejectedValueOnce(lostAnswer());
    const onClose = renderCreate();
    await reachTinjau(SKU_NEW);
    fireEvent.click(screen.getByRole("button", { name: "Tambah" }));
    await screen.findByText(UNCERTAIN_TITLE);

    fireEvent.click(screen.getByRole("button", { name: "Batal" }));

    expect(await screen.findByText("Tutup tanpa memastikan status?")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("DS-M07 refresh failure after a confirmed create (FG Builder)", () => {
  it("closes the panel and sets the save notice, with no error toast, when the list refetch fails", async () => {
    state.refreshAfterSave.mockResolvedValueOnce(false);
    const onClose = renderCreate();
    await reachTinjau(SKU_NEW);
    const toastBefore = getDefaultStore().get(errorAtom);

    fireEvent.click(screen.getByRole("button", { name: "Tambah" }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(state.savedRefreshFailed).toHaveBeenCalledWith("Produk GOR-30 tersimpan. Data terbaru gagal dimuat.");
    expect(getDefaultStore().get(errorAtom)).toBe(toastBefore);
  });
});

describe("DS-M07 edit resend answering STALE_VERSION (FG Builder)", () => {
  it("shows the stale message and Muat Ulang, and reloads the item version", async () => {
    state.update
      .mockRejectedValueOnce(lostAnswer())
      .mockRejectedValueOnce(new ApiClientError(409, "Item sudah berubah.", { code: "STALE_VERSION" }));
    renderEdit();
    await goNext("Detail");
    await goTinjau();
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await screen.findByText(UNCERTAIN_TITLE);

    fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));

    expect(await screen.findByText(STALE_RESEND_TEXT)).toBeTruthy();
    expect(screen.queryByText(STALE_MESSAGE)).toBeNull();
    expect(screen.queryByText(UNCERTAIN_TITLE)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect(state.reload).toHaveBeenCalledWith(GOR_ID));
  });
});

describe("F-2 stale text by send (FG Builder)", () => {
  it("keeps the stale message for a first-send 409", async () => {
    state.update.mockRejectedValueOnce(new ApiClientError(409, "Item sudah berubah.", { code: "STALE_VERSION" }));
    renderEdit();
    await goNext("Detail");
    await goTinjau();
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    expect(await screen.findByText(STALE_MESSAGE)).toBeTruthy();
    expect(screen.queryByText(STALE_RESEND_TEXT)).toBeNull();
  });
});

describe("F-1 Muat Ulang resets the form (FG Builder)", () => {
  it("shows the reloaded values and sends them with the reloaded version on the next save", async () => {
    state.update.mockRejectedValueOnce(new ApiClientError(409, "Item sudah berubah.", { code: "STALE_VERSION" }));
    state.reload.mockResolvedValueOnce(itemRow({ version: 4, name: "Nama Server" }));
    renderEdit();
    typeInto("Nama", "Nama Lokal");
    await goNext("Detail");
    await goTinjau();
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await screen.findByText(STALE_MESSAGE);

    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
    await screen.findByText("Nama Server");
    expect(screen.queryByText("Nama Lokal")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(state.update).toHaveBeenCalledTimes(2));
    expect(state.update).toHaveBeenLastCalledWith({ id: GOR_ID, body: expect.objectContaining({ name: "Nama Server", version: 4 }) });
  });
});

describe("F-3 guard while the save outcome is uncertain (FG Builder)", () => {
  it("does not block a clean edit", async () => {
    renderEdit();
    await goNext("Detail");
    await goTinjau();

    expect(state.blockOptions?.shouldBlockFn()).toBe(false);
  });

  it("blocks Back while the outcome is uncertain, even with no changed field", async () => {
    state.update.mockRejectedValueOnce(lostAnswer());
    renderEdit();
    await goNext("Detail");
    await goTinjau();
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await screen.findByText(UNCERTAIN_TITLE);

    expect(state.blockOptions?.shouldBlockFn()).toBe(true);
  });
});
