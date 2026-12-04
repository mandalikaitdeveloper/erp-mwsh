/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ImportPreviewSection } from "@/features/warehouse/item-stock/import/components/import-preview-section";
import { ResponseItemStockImportPreviewSchema } from "@erp/shared/warehouse/item-stock/import/import.schema";

afterEach(cleanup);

const ALL_EMPTY_TEXT = "Semua baris kosong. Isi kolom QTY lalu unggah lagi.";
const NO_VALID_TEXT = "Tidak ada baris yang valid. Perbaiki file lalu unggah lagi.";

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

it("shows the counts, the labeled results, the server message, and starts the import", () => {
  const execute = vi.fn();
  render(<ImportPreviewSection preview={data} pending={false} onExecute={execute} />);
  expect(screen.getByText("1 valid, 1 dilewati, 1 error")).toBeTruthy();
  for (const label of ["Baris", "SKU", "Jumlah", "Hasil", "Keterangan"]) {
    expect(screen.getByText(label)).toBeTruthy();
  }
  for (const label of ["Valid", "Dilewati", "Error"]) expect(screen.getByText(label)).toBeTruthy();
  expect(screen.getByText("Jumlah kosong, dilewati.")).toBeTruthy();
  expect(screen.getByText("Jumlah bukan angka")).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));
  expect(execute).toHaveBeenCalledOnce();
});

it("aligns the numeric headers like their cells and keeps the SKU column visible", () => {
  render(<ImportPreviewSection preview={data} pending={false} onExecute={vi.fn()} />);
  for (const label of ["Baris", "Jumlah"]) {
    expect(screen.getByText(label).className).toContain("text-right");
  }
  expect(screen.getByText("SKU").className).not.toContain("text-right");
  const row = screen.getByText("A").closest("tr");
  const cells = within(row as HTMLElement).getAllByRole("cell");
  expect(cells[0]?.className).toContain("tabular-nums");
  expect(cells[2]?.className).toContain("tabular-nums");
  fireEvent.click(screen.getByRole("button", { name: "Kolom" }));
  expect(screen.getByRole("checkbox", { name: "SKU" }).hasAttribute("disabled")).toBe(true);
  expect(screen.getByRole("checkbox", { name: "Keterangan" }).hasAttribute("disabled")).toBe(false);
});

it("shows only the all-empty alert when every quantity is empty", () => {
  const empty = { ...data, counts: { valid: 0, skipped: 1, error: 0 }, rows: [data.rows[1]!] };
  render(<ImportPreviewSection preview={empty} pending={false} onExecute={vi.fn()} />);
  expect(screen.getAllByRole("alert")).toHaveLength(1);
  expect(screen.getByText(ALL_EMPTY_TEXT)).toBeTruthy();
  expect(screen.queryByText(NO_VALID_TEXT)).toBeNull();
  expect(screen.getByRole("button", { name: "Jalankan Import" }).hasAttribute("disabled")).toBe(true);
});

it("shows only the no-valid-rows alert when rows have errors and none is valid", () => {
  const errors = { ...data, counts: { valid: 0, skipped: 0, error: 1 }, rows: [data.rows[2]!] };
  render(<ImportPreviewSection preview={errors} pending={false} onExecute={vi.fn()} />);
  expect(screen.getAllByRole("alert")).toHaveLength(1);
  expect(screen.getByText(NO_VALID_TEXT)).toBeTruthy();
  expect(screen.queryByText(ALL_EMPTY_TEXT)).toBeNull();
  expect(screen.getByRole("button", { name: "Jalankan Import" }).hasAttribute("disabled")).toBe(true);
});

it("shows the busy text and blocks a second execute while the import starts", () => {
  const execute = vi.fn();
  render(<ImportPreviewSection preview={data} pending onExecute={execute} />);
  const button = screen.getByRole("button", { name: "Menjalankan..." });
  expect(button.hasAttribute("disabled")).toBe(true);
  fireEvent.click(button);
  expect(execute).not.toHaveBeenCalled();
});

it("keeps the primary button at its own width", () => {
  render(<ImportPreviewSection preview={data} pending={false} onExecute={vi.fn()} />);
  expect(screen.getByRole("button", { name: "Jalankan Import" }).className).toContain("justify-self-start");
});

it("virtualizes a 10000 row preview", () => {
  const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    width: 800, height: 600, top: 0, left: 0, right: 800, bottom: 600, x: 0, y: 0, toJSON: () => ({}),
  });
  const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(600);
  const width = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(800);
  try {
    const rows = Array.from({ length: 10000 }, (_, index) => ({
      row_number: index + 2, sku: `SKU-${index}`, qty: 1, result: "VALID" as const, message: null,
    }));
    const large = { ...data, counts: { valid: rows.length, skipped: 0, error: 0 }, rows };
    const { container } = render(<ImportPreviewSection preview={large} pending={false} onExecute={vi.fn()} />);
    const rendered = container.querySelectorAll("tbody tr").length;
    expect(rendered).toBeGreaterThan(0);
    expect(rendered).toBeLessThan(10000);
    expect(screen.getByText("SKU-0")).toBeTruthy();
  } finally {
    rect.mockRestore();
    height.mockRestore();
    width.mockRestore();
  }
});

it("fixes the card grid to one card-wide track and scrolls the wide table inside its own box", () => {
  const { container } = render(<ImportPreviewSection preview={data} pending={false} onExecute={vi.fn()} />);
  const card = container.querySelector("section");
  const table = container.querySelector("table");
  const scrollBox = table?.closest("div.overflow-auto");
  expect(card?.classList.contains("grid")).toBe(true);
  expect(card?.classList.contains("grid-cols-1")).toBe(true);
  expect(scrollBox).toBeInstanceOf(HTMLDivElement);
  expect(card?.contains(scrollBox as HTMLDivElement)).toBe(true);
});
