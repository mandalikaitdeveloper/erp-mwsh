/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ItemStockImportPage } from "@/features/warehouse/item-stock/import/components/item-stock-import-page";
import { ApiClientError } from "@/lib/api";
import { createStore, Provider } from "jotai";
import { errorAtom } from "@/shared/store";

const preview = vi.hoisted(() => vi.fn());

vi.mock("@/components/providers/page-title", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/features/warehouse/item-stock/stock/use.stock", () => ({
  useItemStockLocations: () => ({ data: { locations: [] }, isLoading: false, isError: false }),
}));
vi.mock("@/features/warehouse/item-stock/import/use.import", () => ({
  useActionItemStockImport: () => ({ preview: { mutateAsync: preview }, template: { mutate: vi.fn() } }),
}));
afterEach(cleanup);
async function upload() {
  fireEvent.change(screen.getByLabelText("File CSV"), { target: { files: [new File(["x"], "x.csv")] } });
}
it("shows all four wizard steps", () => {
  render(<ItemStockImportPage type="fg" />);
  for (const step of ["1. Unggah", "2. Pratinjau", "3. Jalankan", "4. Hasil"]) {
    expect(screen.getByText(step)).toBeTruthy();
  }
});
it.each([
  [new ApiClientError(400, "Header NOTE"), "Header NOTE"],
  [new ApiClientError(400, "Format CSV tidak valid", { code: "IMPORT_FILE_INVALID" }),
    'File CSV tidak valid. Di file berkoma, tulis desimal koma pakai tanda kutip: "2,5". Atau simpan file dengan pemisah titik koma.'],
  [new ApiClientError(413, "File terlalu besar"), "File terlalu besar"],
])("shows the upload error in an alert", async (error, message) => {
  preview.mockRejectedValueOnce(error);
  render(<ItemStockImportPage type="fg" />);
  await upload();
  expect((await screen.findByRole("alert")).textContent).toContain(message);
});
it("shows the rate limit toast", async () => {
  const store = createStore();
  preview.mockRejectedValueOnce(new ApiClientError(429, "rate limit"));
  render(<Provider store={store}><ItemStockImportPage type="fg" /></Provider>);
  await upload();
  await waitFor(() => expect(store.get(errorAtom).message)
    .toBe("Terlalu banyak permintaan impor. Tunggu sebentar, lalu coba lagi."));
});
