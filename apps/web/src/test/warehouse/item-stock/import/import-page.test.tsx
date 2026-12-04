/** @vitest-environment jsdom */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { ItemStockImportPage } from "@/features/warehouse/item-stock/import/components/item-stock-import-page";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";

const preview = vi.hoisted(() => vi.fn());
const templateMutate = vi.hoisted(() => vi.fn());
const locations = vi.hoisted(() => vi.fn());
const setImportId = vi.hoisted(() => vi.fn());
const searchId = vi.hoisted(() => ({ value: "" }));
const execute = vi.hoisted(() => vi.fn());
const executeState = vi.hoisted(() => ({ pending: false }));
const previewQuery = vi.hoisted(() => vi.fn());
const statusQuery = vi.hoisted(() => vi.fn());

vi.mock("@/components/providers/page-title", () => ({ usePageTitle: vi.fn() }));
// The import id of the URL is read and written through the typed search hook (T18).
vi.mock("@/features/warehouse/item-stock/import/use.import-search", () => ({
  useItemStockImportSearch: () => ({ importId: searchId.value, setImportId }),
}));
vi.mock("@/features/warehouse/item-stock/stock/use.stock", () => ({
  useItemStockLocations: locations,
}));
vi.mock("@/features/warehouse/item-stock/import/use.import", () => ({
  useActionItemStockImport: () => ({
    preview: { mutateAsync: preview },
    template: { mutate: templateMutate, isPending: false },
    execute: { mutateAsync: execute, isPending: executeState.pending },
  }),
  useItemStockImportPreview: previewQuery,
  useItemStockImportStatus: statusQuery,
}));
// The page renders without a router, so `Link` is a plain anchor that builds the same href.
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  Link: (await import("../card/link-mock")).MockLink,
}));

const NEW_IMPORT_ID = "0b1d3f7e-5a84-4c3e-9d2a-7f6c8e1b2a34";
const COUNTS = { valid: 1, skipped: 0, error: 0 };
const LOCATIONS_OK = { data: { locations: [] }, isLoading: false, isError: false, refetch: vi.fn() };
const UPLOAD_FAILED = "File gagal diunggah. Coba lagi.";
const RATE_LIMIT = "Terlalu banyak permintaan impor. Tunggu sebentar, lalu coba lagi.";
const PREVIEW_DATA = {
  import_id: NEW_IMPORT_ID,
  location: { slug: "gudang", name: "Gudang" },
  counts: COUNTS,
  rows: [{ row_number: 2, sku: "A", qty: 1, result: "VALID", message: null }],
};
const RUNNING_STATUS = {
  import_id: NEW_IMPORT_ID,
  state: "RUNNING",
  total: 10,
  processed: 2,
  posted: 2,
  skipped: 0,
  failed: 0,
  failed_reason: null,
  rows: [],
};

beforeEach(() => {
  locations.mockReturnValue(LOCATIONS_OK);
  searchId.value = "";
  executeState.pending = false;
  previewQuery.mockReturnValue({ isLoading: false, isError: false });
  statusQuery.mockReturnValue({ isLoading: false, isError: false, done: false, failed: false });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function upload() {
  const file = new File(["x"], "x.csv");
  fireEvent.change(screen.getByLabelText("File CSV"), { target: { files: [file] } });
}

/** Shows step 2 for the import id of the URL, with a valid preview. */
function showPreviewStep() {
  searchId.value = NEW_IMPORT_ID;
  previewQuery.mockReturnValue({ data: PREVIEW_DATA });
}

async function startImport(type: "fg" | "rm") {
  showPreviewStep();
  execute.mockResolvedValueOnce({ import_id: NEW_IMPORT_ID, state: "QUEUED" });
  const view = render(<ItemStockImportPage type={type} />);
  fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));
  await waitFor(() => expect(execute).toHaveBeenCalledOnce());
  return view;
}

/** The retry button must sit inside the description: the Alert grid puts a direct child in the 0 px column. */
function expectRetryInsideDescription(alert: HTMLElement) {
  const retry = within(alert).getByRole("button", { name: "Coba Lagi" });
  expect(retry.closest('[data-slot="alert-description"]')).not.toBeNull();
  expect(retry.getAttribute("type")).toBe("button");
}

it("shows all four wizard steps", () => {
  render(<ItemStockImportPage type="fg" />);
  for (const step of ["1. Unggah", "2. Pratinjau", "3. Jalankan", "4. Hasil"]) {
    expect(screen.getByText(step)).toBeTruthy();
  }
});

it.each(["fg", "rm"] as const)("shows CSV rules before choosing a file on the %s page", (type) => {
  render(<ItemStockImportPage type={type} />);
  const alert = screen.getByText("Aturan file CSV").closest('[role="alert"]');
  expect(alert).not.toBeNull();
  expect(within(alert as HTMLElement).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
    "Pemisah kolom: koma (,) atau titik koma (;).",
    "Desimal: koma atau titik, contoh 1,5 = 1.5.",
    "Tanpa pemisah ribuan: tulis 10000.",
    "1,500 atau 10.000 ditolak karena ambigu. Tulis 1500 atau 1,5.",
    "Simpan dari Excel atau Google Sheets sebagai CSV, bukan .xlsx.",
  ]);
  expect(preview).not.toHaveBeenCalled();
});

it("shows a step skeleton while the preview reloads", () => {
  searchId.value = NEW_IMPORT_ID;
  previewQuery.mockReturnValue({ isLoading: true, isError: false });
  render(<ItemStockImportPage type="fg" />);
  expect(screen.getByLabelText("Memuat pratinjau").querySelector('[data-slot="skeleton"]')).toBeTruthy();
});

it.each([
  ["fg", "/warehouse/item-stock/fg"],
  ["rm", "/warehouse/item-stock/rm"],
] as const)("links back to the Daftar tab of the %s stock screen", (type, path) => {
  render(<ItemStockImportPage type={type} />);
  const link = screen.getByRole("link", { name: "Kembali ke Daftar" });
  expect(link.getAttribute("href")?.startsWith(path)).toBe(true);
});

it("shows the server no-valid-rows refusal on execute", async () => {
  showPreviewStep();
  execute.mockRejectedValueOnce(
    new ApiClientError(400, "Tidak ada baris yang valid untuk diimpor.", { code: "IMPORT_NO_VALID_ROWS" }),
  );
  render(<ItemStockImportPage type="fg" />);
  fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));
  expect(await screen.findByText("Tidak ada baris yang valid untuk diimpor.")).toBeTruthy();
});

it("shows the status rate limit with a retry inside the alert", async () => {
  const refetch = vi.fn();
  statusQuery.mockReturnValue({ isError: true, error: new ApiClientError(429, "rate limit"), refetch });
  await startImport("fg");
  const alert = (await screen.findByText(RATE_LIMIT)).closest('[role="alert"]') as HTMLElement;
  expectRetryInsideDescription(alert);
  fireEvent.click(within(alert).getByRole("button", { name: "Coba Lagi" }));
  expect(refetch).toHaveBeenCalledOnce();
});

it("shows the expired status message", async () => {
  statusQuery.mockReturnValue({ isError: true, error: new ApiClientError(404, "not found"), refetch: vi.fn() });
  await startImport("fg");
  expect(await screen.findByText("Status impor tidak ditemukan atau sudah kedaluwarsa.")).toBeTruthy();
});

it.each([new Error("network"), new ApiClientError(500, "server")])(
  "shows an uncertain outcome as a warning when status cannot load", async (error) => {
    const refetch = vi.fn();
    statusQuery.mockReturnValue({ isError: true, error, refetch });
    await startImport("fg");
    const text = "Status impor tidak dapat dimuat. Impor mungkin masih berjalan. Coba lagi untuk memeriksa hasilnya.";
    const alert = (await screen.findByText(text)).closest('[role="alert"]') as HTMLElement;
    expect(alert.className).toContain("bg-warning/10");
    expect(screen.queryByText("Import gagal")).toBeNull();
    expectRetryInsideDescription(alert);
    fireEvent.click(within(alert).getByRole("button", { name: "Coba Lagi" }));
    expect(refetch).toHaveBeenCalledOnce();
  },
);

it("shows a skeleton while the first status loads", async () => {
  statusQuery.mockReturnValue({ isLoading: true, isError: false, done: false, failed: false });
  await startImport("fg");
  const skeleton = await screen.findByLabelText("Memuat status impor");
  expect(skeleton.querySelector('[data-slot="skeleton"]')).toBeTruthy();
});

it("starts step three with the import id of the execute and shows its progress", async () => {
  statusQuery.mockReturnValue({ isLoading: false, isError: false, done: false, failed: false, data: RUNNING_STATUS });
  await startImport("fg");
  expect(await screen.findByRole("progressbar", { name: "Progres import" })).toBeTruthy();
  expect(screen.getByText("Berjalan")).toBeTruthy();
  expect(statusQuery).toHaveBeenLastCalledWith("fg", NEW_IMPORT_ID);
  expect(screen.queryByRole("button", { name: "Jalankan Import" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Unggah file lain" })).toBeNull();
});

it("hides step three when the URL loses the import id after the execute", async () => {
  statusQuery.mockReturnValue({ isLoading: false, isError: false, done: false, failed: false, data: RUNNING_STATUS });
  const view = await startImport("fg");
  await screen.findByRole("progressbar");

  searchId.value = "";
  view.rerender(<ItemStockImportPage type="fg" />);

  expect(screen.queryByRole("progressbar")).toBeNull();
  expect(screen.getByLabelText("File CSV")).toBeTruthy();
  expect(statusQuery).toHaveBeenLastCalledWith("fg", "");
});

it.each(["fg", "rm"] as const)("links to the %s Daftar tab after a result", async (type) => {
  statusQuery.mockReturnValue({ done: true, failed: false, data: {
    import_id: NEW_IMPORT_ID, state: "DONE", total: 0, processed: 0, posted: 0, skipped: 0, failed: 0,
    failed_reason: null, rows: [],
  } });
  await startImport(type);
  await screen.findByText("Saldo awal selesai. 0 diposting, 0 dilewati, 0 gagal.");
  const link = screen.getByRole("link", { name: "Kembali ke Daftar" });
  const url = new URL(link.getAttribute("href")!, "http://localhost");
  expect(url.pathname).toBe(`/warehouse/item-stock/${type}`);
  expect(url.searchParams.get("tab")).toBe("daftar");
});

it.each(["fg", "rm"] as const)("links to the %s Daftar tab inside the failed alert", async (type) => {
  statusQuery.mockReturnValue({ done: false, failed: true, data: {
    import_id: NEW_IMPORT_ID, state: "FAILED", total: 2, processed: 1, posted: 1, skipped: 0, failed: 0,
    failed_reason: "Import terhenti.", rows: [],
  } });
  await startImport(type);
  const alert = await screen.findByRole("alert");
  const link = alert.querySelector("a");
  expect(link).not.toBeNull();
  const url = new URL(link!.getAttribute("href")!, "http://localhost");
  expect(url.pathname).toBe(`/warehouse/item-stock/${type}`);
  expect(url.searchParams.get("tab")).toBe("daftar");
});

it.each([
  [new ApiClientError(400, "Header NOTE"), "Header NOTE"],
  [new ApiClientError(400, "File Excel (.xlsx) tidak didukung. Simpan sebagai CSV.",
    { code: "XLSX_NOT_SUPPORTED" }), "File Excel (.xlsx) tidak didukung. Simpan sebagai CSV."],
  [
    new ApiClientError(400, "Format CSV tidak valid", { code: "IMPORT_FILE_INVALID" }),
    'File CSV tidak valid. Di file berkoma, tulis desimal koma pakai tanda kutip: "2,5". '
      + "Atau simpan file dengan pemisah titik koma.",
  ],
  [new ApiClientError(413, "File terlalu besar"), "Berkas terlalu besar. Maksimal 5 MB dan 10.000 baris."],
  [new ApiClientError(500, "Internal server error"), UPLOAD_FAILED],
  [new Error("network down"), UPLOAD_FAILED],
])("shows the upload error in an alert", async (error, message) => {
  preview.mockRejectedValueOnce(error);
  render(<ItemStockImportPage type="fg" />);
  upload();
  const alert = (await screen.findByText(message)).closest('[role="alert"]')!;
  expect(alert.textContent).toContain(message);
  expect(alert.textContent).not.toContain("Internal server error");
});

it("shows the rate limit toast", async () => {
  const store = createStore();
  preview.mockRejectedValueOnce(new ApiClientError(429, "rate limit"));
  render(
    <Provider store={store}>
      <ItemStockImportPage type="fg" />
    </Provider>,
  );
  upload();
  await waitFor(() => expect(store.get(errorAtom).message).toBe(RATE_LIMIT));
});

it("clears the old import id when a new file starts, then writes the id of the new preview", async () => {
  const location = { slug: "gfg-sby", name: "Gudang Surabaya" };
  preview.mockResolvedValueOnce({ import_id: NEW_IMPORT_ID, location, counts: COUNTS, rows: [] });
  render(<ItemStockImportPage type="fg" />);
  upload();
  await waitFor(() => expect(setImportId).toHaveBeenCalledTimes(2));
  expect(setImportId.mock.calls).toEqual([[undefined], [NEW_IMPORT_ID]]);
});

it("keeps the URL without an import id when the new file is refused", async () => {
  preview.mockRejectedValueOnce(new ApiClientError(400, "Header NOTE"));
  render(<ItemStockImportPage type="fg" />);
  upload();
  expect((await screen.findByText("Header NOTE")).closest('[role="alert"]')).not.toBeNull();
  expect(setImportId.mock.calls).toEqual([[undefined]]);
});

it("names the failed Warehouse lookup, keeps the picker closed, and retries the lookup", () => {
  const refetch = vi.fn();
  locations.mockReturnValue({ ...LOCATIONS_OK, data: undefined, isError: true, refetch });
  render(<ItemStockImportPage type="fg" />);
  const alert = screen.getByText("Daftar gudang tidak dapat dimuat").closest('[role="alert"]')!;
  expect(alert.textContent).toContain("Daftar gudang tidak dapat dimuat");
  expect(screen.queryByText("Belum ada gudang untuk stok")).toBeNull();
  expect((screen.getByRole("button", { name: "Pilih File" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
  expect(refetch).toHaveBeenCalledOnce();
});

it("downloads the template from the upload step", () => {
  render(<ItemStockImportPage type="rm" />);
  fireEvent.click(screen.getByRole("button", { name: "Unduh Template" }));
  expect(templateMutate).toHaveBeenCalledOnce();
});

it("executes the preview once and leaves step two", async () => {
  await startImport("fg");
  expect(execute.mock.calls).toEqual([[NEW_IMPORT_ID]]);
  await waitFor(() => expect(screen.queryByRole("button", { name: "Jalankan Import" })).toBeNull());
  expect(statusQuery).toHaveBeenLastCalledWith("fg", NEW_IMPORT_ID);
});

it.each([
  [404, "Pratinjau tidak ditemukan. Unggah file lagi."],
  [409, "Import untuk gudang ini sedang berjalan. Coba lagi nanti."],
  [500, "Import gagal dijalankan. Coba lagi."],
])("shows the execute %s alert", async (status, message) => {
  showPreviewStep();
  execute.mockRejectedValueOnce(new ApiClientError(status, "error"));
  render(<ItemStockImportPage type="fg" />);
  fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));
  expect(await screen.findByText(message)).toBeTruthy();
});

it("shows an unknown execute error as the fixed text", async () => {
  showPreviewStep();
  execute.mockRejectedValueOnce(new Error("network"));
  render(<ItemStockImportPage type="fg" />);
  fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));
  expect(await screen.findByText("Import gagal dijalankan. Coba lagi.")).toBeTruthy();
});

it("shows the execute rate limit as a toast, not an alert", async () => {
  const store = createStore();
  showPreviewStep();
  execute.mockRejectedValueOnce(new ApiClientError(429, "rate limit"));
  render(
    <Provider store={store}>
      <ItemStockImportPage type="fg" />
    </Provider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));
  await waitFor(() => expect(store.get(errorAtom).message).toBe(RATE_LIMIT));
  expect(screen.queryByRole("alert")).toBeNull();
});

it("shows the 404 of a preview reload with no retry", () => {
  searchId.value = NEW_IMPORT_ID;
  previewQuery.mockReturnValue({ isError: true, error: new ApiClientError(404, "not found"), refetch: vi.fn() });
  render(<ItemStockImportPage type="fg" />);
  const alert = screen.getByRole("alert");
  expect(alert.textContent).toContain("Pratinjau tidak ditemukan. Unggah file lagi.");
  expect(within(alert).queryByRole("button")).toBeNull();
});

it("shows the 429 of a preview reload with a retry inside the alert", () => {
  const refetch = vi.fn();
  searchId.value = NEW_IMPORT_ID;
  previewQuery.mockReturnValue({ isError: true, error: new ApiClientError(429, "rate limit"), refetch });
  render(<ItemStockImportPage type="fg" />);
  const alert = screen.getByRole("alert");
  expect(alert.textContent).toContain(RATE_LIMIT);
  expectRetryInsideDescription(alert);
  fireEvent.click(within(alert).getByRole("button", { name: "Coba Lagi" }));
  expect(refetch).toHaveBeenCalledOnce();
});

it.each([new Error("network"), new ApiClientError(500, "server")])(
  "names a failed preview reload and retries it (%s)", (error) => {
    const refetch = vi.fn();
    searchId.value = NEW_IMPORT_ID;
    previewQuery.mockReturnValue({ isError: true, error, refetch });
    render(<ItemStockImportPage type="fg" />);
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("Pratinjau tidak dapat dimuat");
    fireEvent.click(within(alert).getByRole("button", { name: "Coba Lagi" }));
    expect(refetch).toHaveBeenCalledOnce();
  },
);

it("clears the alert and the import id when the user picks another file", async () => {
  showPreviewStep();
  execute.mockRejectedValueOnce(new ApiClientError(409, "busy"));
  render(<ItemStockImportPage type="fg" />);
  fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));
  await screen.findByText("Import untuk gudang ini sedang berjalan. Coba lagi nanti.");

  const other = screen.getByRole("button", { name: "Unggah file lain" });
  expect(other.className).toContain("self-start");
  fireEvent.click(other);

  expect(setImportId.mock.calls).toEqual([[undefined]]);
  expect(screen.queryByText("Import untuk gudang ini sedang berjalan. Coba lagi nanti.")).toBeNull();
});

it("blocks another upload while the execute request runs", () => {
  executeState.pending = true;
  showPreviewStep();
  render(<ItemStockImportPage type="fg" />);
  expect((screen.getByRole("button", { name: "Unggah file lain" }) as HTMLButtonElement).disabled).toBe(true);
});

it("keeps preview open and shows the frozen warehouse message", async () => { showPreviewStep(); const message = "Gudang sedang stock opname SO-001."; execute.mockRejectedValueOnce(new ApiClientError(409, message, { code: "STOCK_WAREHOUSE_FROZEN" })); render(<ItemStockImportPage type="fg" />); fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" })); expect(await screen.findByText(message)).toBeTruthy(); expect(screen.getByRole("button", { name: "Jalankan Import" })).toBeTruthy(); });

it("keeps upload open and shows the frozen warehouse message on preview", async () => { const message = "Gudang sedang stock opname SO-001."; preview.mockRejectedValueOnce(new ApiClientError(409, message, { code: "STOCK_WAREHOUSE_FROZEN" })); render(<ItemStockImportPage type="fg" />); upload(); expect(await screen.findByText(message)).toBeTruthy(); expect(screen.getByLabelText("File CSV")).toBeTruthy(); });
