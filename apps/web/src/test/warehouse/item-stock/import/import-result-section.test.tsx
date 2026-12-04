/** @vitest-environment jsdom */
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ResponseItemStockImportStatusSchema } from "@erp/shared/warehouse/item-stock/import/import.schema";
import { ImportResultSection } from "@/features/warehouse/item-stock/import/components/import-result-section";

afterEach(cleanup);

const IMPORT_ID = "0b1d3f7e-5a84-4c3e-9d2a-7f6c8e1b2a34";
const FAILED_NOTE = "Baris yang gagal tampil di bawah dengan keterangannya.";
const DONE_SENTENCE = /^Saldo awal selesai\./;
const SKIP_MESSAGE = "Item sudah punya stok di gudang ini. Pakai Adjust.";
const TRASH_MESSAGE = "Item ada di Sampah.";
const WAREHOUSE_MESSAGE = "Gudang tidak dapat dipakai.";

const statusOf = (input: Record<string, unknown>) =>
  ResponseItemStockImportStatusSchema.parse({
    import_id: IMPORT_ID,
    failed_reason: null,
    rows: [],
    ...input,
  });

it("shows counts, the reason of a skipped row, and the movement reason", () => {
  render(
    <ImportResultSection
      status={statusOf({
        state: "DONE",
        total: 3,
        processed: 3,
        posted: 2,
        skipped: 1,
        failed: 0,
        rows: [{ row_number: 2, sku: "SKU", result: "SKIPPED", message: SKIP_MESSAGE }],
      })}
    />,
  );

  expect(screen.getByText("Saldo awal selesai. 2 diposting, 1 dilewati, 0 gagal.")).toBeTruthy();
  expect(screen.getByText("Alasan pergerakan: Impor saldo awal")).toBeTruthy();
  expect(screen.getByText(SKIP_MESSAGE)).toBeTruthy();
  expect(screen.getByText("Dilewati")).toBeTruthy();
  expect(screen.queryByText("SKIPPED")).toBeNull();
  expect(screen.queryByText(FAILED_NOTE)).toBeNull();
});

it("shows the failed reason, the counts already posted, and the back link inside the alert", () => {
  render(
    <ImportResultSection
      status={statusOf({
        state: "FAILED",
        total: 505,
        processed: 505,
        posted: 500,
        skipped: 1,
        failed: 4,
        failed_reason: "Import terhenti.",
        rows: [{ row_number: 3, sku: "SKU", result: "FAILED", message: WAREHOUSE_MESSAGE }],
      })}
      backLink={<a href="/daftar">Kembali ke Daftar</a>}
    />,
  );

  expect(screen.getByText("Import gagal")).toBeTruthy();
  const alert = screen.getByRole("alert");
  expect(within(alert).getByText("Import terhenti.")).toBeTruthy();
  expect(within(alert).getByText("500 diposting, 1 dilewati, 4 gagal.")).toBeTruthy();
  expect(within(alert).getByRole("link", { name: "Kembali ke Daftar" })).toBeTruthy();
  expect(screen.queryByText(DONE_SENTENCE)).toBeNull();
  expect(screen.queryByText(FAILED_NOTE)).toBeNull();
  expect(screen.getByText(WAREHOUSE_MESSAGE)).toBeTruthy();
  expect(screen.getByText("Gagal")).toBeTruthy();
});

it("shows the completed counts in one sentence, every row reason, and the failed-row note", () => {
  render(
    <ImportResultSection
      status={statusOf({
        state: "DONE",
        total: 505,
        processed: 505,
        posted: 500,
        skipped: 1,
        failed: 4,
        rows: [
          { row_number: 2, sku: "A", result: "SKIPPED", message: SKIP_MESSAGE },
          { row_number: 3, sku: "B", result: "FAILED", message: TRASH_MESSAGE },
        ],
      })}
    />,
  );

  expect(screen.getByText("Saldo awal selesai. 500 diposting, 1 dilewati, 4 gagal.")).toBeTruthy();
  expect(screen.getByText(SKIP_MESSAGE)).toBeTruthy();
  expect(screen.getByText(TRASH_MESSAGE)).toBeTruthy();
  expect(screen.getByText("Dilewati")).toBeTruthy();
  expect(screen.getByText("Gagal")).toBeTruthy();
  expect(screen.getByText(FAILED_NOTE)).toBeTruthy();
});

it("shows the retry result of AC70 in one sentence with no row list and no failed-row note", () => {
  render(
    <ImportResultSection
      status={statusOf({ state: "DONE", total: 501, processed: 501, posted: 501, skipped: 0, failed: 0 })}
    />,
  );

  expect(screen.getByText("Saldo awal selesai. 501 diposting, 0 dilewati, 0 gagal.")).toBeTruthy();
  expect(screen.queryByText(FAILED_NOTE)).toBeNull();
  expect(screen.queryByRole("table")).toBeNull();
});

it("shows neither the done sentence nor the failure alert for a state that has not ended", () => {
  render(
    <ImportResultSection
      status={statusOf({ state: "RUNNING", total: 5, processed: 1, posted: 1, skipped: 0, failed: 0 })}
    />,
  );

  expect(screen.queryByText(DONE_SENTENCE)).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("virtualizes a 10000 row result list", () => {
  const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    width: 800, height: 600, top: 0, left: 0, right: 800, bottom: 600, x: 0, y: 0, toJSON: () => ({}),
  });
  const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(600);
  const width = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(800);
  try {
    const rows = Array.from({ length: 10000 }, (_, index) => ({
      row_number: index + 2, sku: `SKU-${index}`, result: "FAILED" as const, message: WAREHOUSE_MESSAGE,
    }));
    const { container } = render(
      <ImportResultSection
        status={statusOf({ state: "DONE", total: 10000, processed: 10000, posted: 0, skipped: 0, failed: 10000, rows })}
      />,
    );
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
  const { container } = render(
    <ImportResultSection
      status={statusOf({
        state: "DONE", total: 1, processed: 1, posted: 0, skipped: 1, failed: 0,
        rows: [{ row_number: 2, sku: "SKU", result: "SKIPPED", message: SKIP_MESSAGE }],
      })}
    />,
  );
  const card = container.querySelector("section");
  const table = container.querySelector("table");
  const scrollBox = table?.closest("div.overflow-auto");
  expect(card?.classList.contains("grid")).toBe(true);
  expect(card?.classList.contains("grid-cols-1")).toBe(true);
  expect(scrollBox).toBeInstanceOf(HTMLDivElement);
  expect(card?.contains(scrollBox as HTMLDivElement)).toBe(true);
});
