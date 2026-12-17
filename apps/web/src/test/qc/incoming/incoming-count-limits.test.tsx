/** @vitest-environment jsdom */
import { within } from "@testing-library/react";
import { expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({ useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }) }));
vi.mock("@/features/qc/incoming/incoming-count.service", () => ({ count: vi.fn(), correctCount: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming.service", () => ({ detail: vi.fn() }));
// The limit of 500 findings is too many rows for a component test. The screen reads the same constant.
vi.mock("@erp/shared/qc/incoming/incoming-count.schema", async (importOriginal) => ({
  ...await importOriginal<typeof import("@erp/shared/qc/incoming/incoming-count.schema")>(), QC_COUNT_MAX_FINDINGS: 2,
}));

import { QC_COUNT_MAX_BOX_LINES } from "@erp/shared/qc/incoming/incoming-count.schema";
import { click, countIncoming, countLot, dialog, openCount } from "./render-count-dialog";

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);

// At the limit the add button is gone. A removal brings it back, and it takes the focus of the removed row (ui.md → Accessibility).
it.each([
  { list: "baris isi", add: "Tambah Isi Lain", remove: `Hapus baris isi ${QC_COUNT_MAX_BOX_LINES}`, clicks: QC_COUNT_MAX_BOX_LINES - 1 },
  { list: "box tidak sesuai", add: "Tambah Box", remove: "Hapus box tidak sesuai 2", clicks: 2 },
])("a removal at the limit of $list gives the focus to $add", ({ add, remove, clicks }) => {
  openCount(countIncoming([countLot("a", 9_000)]));
  for (let step = 0; step < clicks; step++) click(add);
  expect(dialog().queryByRole("button", { name: add })).toBeNull();

  click(remove);

  expect(document.activeElement).toBe(within(document.body).getByRole("button", { name: add }));
});
