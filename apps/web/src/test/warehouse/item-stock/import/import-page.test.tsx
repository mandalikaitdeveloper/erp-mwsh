/** @vitest-environment jsdom */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
    execute: { mutateAsync: execute, isPending: false },
  }),
  useItemStockImportPreview: previewQuery,
  useItemStockImportStatus: statusQuery,
}));
// The page renders without a router, so `Link` is a plain anchor that builds the same href.
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  Link: (await import("../card/link-mock")).MockLink,
}));

const LOCATIONS_OK = { data: { locations: [] }, isLoading: false, isError: false, refetch: vi.fn() };
const UPLOAD_FAILED = "File gagal diunggah. Coba lagi.";

beforeEach(() => {
  locations.mockReturnValue(LOCATIONS_OK);
  searchId.value = "";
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

it("shows all four wizard steps", () => {
  render(<ItemStockImportPage type="fg" />);
  for (const step of ["1. Unggah", "2. Pratinjau", "3. Jalankan", "4. Hasil"]) {
    expect(screen.getByText(step)).toBeTruthy();
  }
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
  searchId.value = NEW_IMPORT_ID;
  previewQuery.mockReturnValue({ data: {
    import_id: NEW_IMPORT_ID, location: { slug: "gudang", name: "Gudang" },
    counts: COUNTS, rows: [{ row_number: 2, sku: "A", qty: 1, result: "VALID", message: null }],
  } });
  execute.mockRejectedValueOnce(new ApiClientError(400, "Tidak ada baris yang valid untuk diimpor.",
    { code: "IMPORT_NO_VALID_ROWS" }));
  render(<ItemStockImportPage type="fg" />);
  fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));
  expect(await screen.findByText("Tidak ada baris yang valid untuk diimpor.")).toBeTruthy();
});

async function startImport(type: "fg" | "rm") {
  searchId.value = NEW_IMPORT_ID;
  previewQuery.mockReturnValue({ data: {
    import_id: NEW_IMPORT_ID, location: { slug: "gudang", name: "Gudang" },
    counts: COUNTS, rows: [{ row_number: 2, sku: "A", qty: 1, result: "VALID", message: null }],
  } });
  execute.mockResolvedValueOnce({ import_id: NEW_IMPORT_ID, state: "QUEUED" });
  render(<ItemStockImportPage type={type} />);
  fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));
  await waitFor(() => expect(execute).toHaveBeenCalledOnce());
}

it("shows the status rate limit with a retry", async () => {
  const refetch = vi.fn();
  statusQuery.mockReturnValue({ isError: true, error: new ApiClientError(429, "rate limit"), refetch });
  await startImport("fg");
  expect(await screen.findByText("Terlalu banyak permintaan impor. Tunggu sebentar, lalu coba lagi.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
  expect(refetch).toHaveBeenCalledOnce();
});

it("shows the expired status message", async () => {
  statusQuery.mockReturnValue({ isError: true, error: new ApiClientError(404, "not found"), refetch: vi.fn() });
  await startImport("fg");
  expect(await screen.findByText("Status impor tidak ditemukan atau sudah kedaluwarsa.")).toBeTruthy();
});

it.each([new Error("network"), new ApiClientError(500, "server")])(
  "shows an uncertain outcome when status cannot load", async (error) => {
    const refetch = vi.fn();
    statusQuery.mockReturnValue({ isError: true, error, refetch });
    await startImport("fg");
    expect(await screen.findByText(
      "Status impor tidak dapat dimuat. Impor mungkin masih berjalan. Coba lagi untuk memeriksa hasilnya.",
    )).toBeTruthy();
    expect(screen.queryByText("Import gagal")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
    expect(refetch).toHaveBeenCalledOnce();
  },
);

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
  const alert = await screen.findByRole("alert");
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
  await waitFor(() => {
    expect(store.get(errorAtom).message)
      .toBe("Terlalu banyak permintaan impor. Tunggu sebentar, lalu coba lagi.");
  });
});

const NEW_IMPORT_ID = "0b1d3f7e-5a84-4c3e-9d2a-7f6c8e1b2a34";
const COUNTS = { valid: 1, skipped: 0, error: 0 };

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
  await screen.findByRole("alert");
  expect(setImportId.mock.calls).toEqual([[undefined]]);
});

it("names the failed Warehouse lookup and retries it", () => {
  const refetch = vi.fn();
  locations.mockReturnValue({ ...LOCATIONS_OK, data: undefined, isError: true, refetch });
  render(<ItemStockImportPage type="fg" />);
  const alert = screen.getByRole("alert");
  expect(alert.textContent).toContain("Daftar gudang tidak dapat dimuat");
  fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
  expect(refetch).toHaveBeenCalledOnce();
});

it("downloads the template from the upload step", () => {
  render(<ItemStockImportPage type="rm" />);
  fireEvent.click(screen.getByRole("button", { name: "Unduh Template" }));
  expect(templateMutate).toHaveBeenCalledOnce();
});

it("executes the preview once and advances to step three", async () => {
  searchId.value = NEW_IMPORT_ID;
  previewQuery.mockReturnValue({ data: {
    import_id: NEW_IMPORT_ID, location: { slug: "gudang", name: "Gudang" },
    counts: COUNTS, rows: [{ row_number: 2, sku: "A", qty: 1, result: "VALID", message: null }],
  } });
  execute.mockResolvedValueOnce({ import_id: NEW_IMPORT_ID, state: "QUEUED" });
  render(<ItemStockImportPage type="fg" />);
  fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));
  await waitFor(() => expect(execute.mock.calls).toEqual([[NEW_IMPORT_ID]]));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Jalankan Import" })).toBeNull());
});

it.each([
  [404, "Pratinjau tidak ditemukan. Unggah file lagi."],
  [409, "Import untuk gudang ini sedang berjalan. Coba lagi nanti."],
])("shows the execute %s alert", async (status, message) => {
  searchId.value = NEW_IMPORT_ID;
  previewQuery.mockReturnValue({ data: {
    import_id: NEW_IMPORT_ID, location: { slug: "gudang", name: "Gudang" },
    counts: COUNTS, rows: [{ row_number: 2, sku: "A", qty: 1, result: "VALID", message: null }],
  } });
  execute.mockRejectedValueOnce(new ApiClientError(status, "error"));
  render(<ItemStockImportPage type="fg" />);
  fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));
  expect(await screen.findByText(message)).toBeTruthy();
});
