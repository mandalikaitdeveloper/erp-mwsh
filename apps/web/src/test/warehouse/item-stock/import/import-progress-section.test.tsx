/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { ResponseItemStockImportStatusSchema } from "@erp/shared/warehouse/item-stock/import/import.schema";
import { ImportProgressSection } from "@/features/warehouse/item-stock/import/components/import-progress-section";

afterEach(cleanup);

const IMPORT_ID = "0b1d3f7e-5a84-4c3e-9d2a-7f6c8e1b2a34";

function statusOf(state: "QUEUED" | "RUNNING", processed: number) {
  return ResponseItemStockImportStatusSchema.parse({
    import_id: IMPORT_ID,
    state,
    total: 10,
    processed,
    posted: processed,
    skipped: 0,
    failed: 0,
    failed_reason: null,
    rows: [],
  });
}

it.each([
  ["QUEUED", "Menunggu", 0],
  ["RUNNING", "Berjalan", 2],
] as const)("shows the Indonesian label of the %s state, the bar, and the counts", (state, label, processed) => {
  render(<ImportProgressSection status={statusOf(state, processed)} />);

  expect(screen.getByText(label)).toBeTruthy();
  expect(screen.queryByText(state)).toBeNull();
  const bar = screen.getByRole("progressbar", { name: "Progres import" });
  expect(bar.getAttribute("aria-valuenow")).toBe(String(processed * 10));
  expect(screen.getByText(`${processed} dari 10`)).toBeTruthy();
  expect(screen.getByText(`${processed} diposting, 0 dilewati, 0 gagal.`)).toBeTruthy();
});
