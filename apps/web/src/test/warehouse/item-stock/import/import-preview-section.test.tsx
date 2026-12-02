/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ImportPreviewSection } from "@/features/warehouse/item-stock/import/components/import-preview-section";
import { ResponseItemStockImportPreviewSchema } from "@erp/shared/warehouse/item-stock/import/import.schema";

afterEach(cleanup);

const data = ResponseItemStockImportPreviewSchema.parse({
  import_id: "0b1d3f7e-5a84-4c3e-9d2a-7f6c8e1b2a34",
  location: { slug: "gudang", name: "Gudang" },
  counts: { valid: 1, skipped: 1, error: 1 },
  rows: [
    { row_number: 2, sku: "A", qty: 12, result: "VALID", message: null },
    { row_number: 3, sku: "B", qty: null, result: "SKIPPED", message: null },
    { row_number: 4, sku: "C", qty: null, result: "ERROR", message: "Jumlah bukan angka" },
  ],
});

it("shows the counts, rows, server message and starts the import", () => {
  const execute = vi.fn();
  render(<ImportPreviewSection preview={data} pending={false} onExecute={execute} />);
  expect(screen.getByText("1 valid, 1 dilewati, 1 error")).toBeTruthy();
  for (const label of ["Baris", "SKU", "Jumlah", "Hasil", "Keterangan"]) {
    expect(screen.getByText(label)).toBeTruthy();
  }
  expect(screen.getByText("Jumlah kosong, dilewati.")).toBeTruthy();
  expect(screen.getByText("Jumlah bukan angka")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));
  expect(execute).toHaveBeenCalledOnce();
});

it("disables execution when every quantity is empty", () => {
  const empty = { ...data, counts: { valid: 0, skipped: 1, error: 0 }, rows: [data.rows[1]] };
  render(<ImportPreviewSection preview={empty} pending={false} onExecute={vi.fn()} />);
  expect(screen.getByText("Semua baris kosong. Isi kolom QTY lalu unggah lagi.")).toBeTruthy();
  expect(screen.getByText("Tidak ada baris yang valid. Perbaiki file lalu unggah lagi.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Jalankan Import" }).hasAttribute("disabled")).toBe(true);
});

it("virtualizes a 10000 row preview", () => {
  const size = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    width: 800, height: 600, top: 0, left: 0, right: 800, bottom: 600, x: 0, y: 0, toJSON: () => ({}),
  });
  const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(600);
  const width = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(800);
  const rows = Array.from({ length: 10000 }, (_, index) => ({
    row_number: index + 2, sku: `SKU-${index}`, qty: 1, result: "VALID" as const, message: null,
  }));
  const large = { ...data, counts: { valid: rows.length, skipped: 0, error: 0 }, rows };
  const { container } = render(<ImportPreviewSection preview={large} pending={false} onExecute={vi.fn()} />);
  expect(container.querySelectorAll("tbody tr").length).toBeLessThan(10000);
  size.mockRestore();
  height.mockRestore();
  width.mockRestore();
});
