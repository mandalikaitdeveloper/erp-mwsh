/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { createStore, Provider } from "jotai";
import * as service from "@/features/warehouse/item-stock/import/import.service";
import {
  useActionItemStockImport,
  useItemStockImportPreview,
  useItemStockImportStatus,
} from "@/features/warehouse/item-stock/import/use.import";
import { ITEM_STOCK_QUERY_ROOT } from "@/features/warehouse/item-stock/stock/stock.queries";
import { downloadBlob } from "@/lib/utils";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";

vi.mock("@/features/warehouse/item-stock/import/import.service", () => ({
  preview: vi.fn(),
  getPreview: vi.fn(),
  execute: vi.fn(),
  getStatus: vi.fn(),
  template: vi.fn(),
}));
vi.mock("@/lib/utils", async (original) => ({
  ...(await original<typeof import("@/lib/utils")>()),
  downloadBlob: vi.fn(),
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const id = "c5b5e331-dce0-43cf-94cc-2eb376fa4d90";
const preview = {
  import_id: id,
  location: { slug: "a", name: "A" },
  counts: { valid: 0, skipped: 0, error: 0 },
  rows: [],
};
const RATE_LIMIT_MESSAGE = "Terlalu banyak permintaan impor. Tunggu sebentar, lalu coba lagi.";

function setup<T>(hook: () => T) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const store = createStore();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </Provider>
  );
  return { ...renderHook(hook, { wrapper }), invalidate, store };
}

async function downloadTemplate(error: ApiClientError) {
  vi.mocked(service.template).mockRejectedValue(error);
  const { result, store } = setup(() => useActionItemStockImport("fg"));
  await act(async () => {
    await result.current.template.mutateAsync().catch(() => undefined);
  });
  return store.get(errorAtom).message;
}

it.each(["DONE", "FAILED"] as const)("invalidates once when %s", async (state) => {
  vi.mocked(service.getStatus).mockResolvedValue({
    import_id: id,
    state,
    total: 0,
    processed: 0,
    posted: 0,
    skipped: 0,
    failed: 0,
    failed_reason: state === "FAILED" ? "failed" : null,
    rows: [],
  });
  const { result, invalidate, rerender } = setup(() => useItemStockImportStatus("fg", id));
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  rerender();
  expect(invalidate.mock.calls).toEqual([[{ queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" }]]);
});

it("shows the import rate-limit message for template download", async () => {
  expect(await downloadTemplate(new ApiClientError(429, "rate limit"))).toBe(RATE_LIMIT_MESSAGE);
});

it.each([
  [
    new ApiClientError(400, "bad", { code: "IMPORT_TEMPLATE_TOO_LARGE" }),
    "Template tidak bisa dibuat: item aktif lebih dari 10.000.",
  ],
  [new ApiClientError(400, "bad", { code: "OTHER" }), "Template gagal diunduh. Coba lagi."],
])("shows the correct template error", async (error, message) => {
  expect(await downloadTemplate(error)).toBe(message);
});

it("reloads preview by id and downloads the template", async () => {
  vi.mocked(service.getPreview).mockResolvedValue(preview);
  const read = setup(() => useItemStockImportPreview("rm", id));
  await waitFor(() => expect(read.result.current.data).toEqual(preview));
  expect(service.getPreview).toHaveBeenCalledWith("rm", id);

  const blob = new Blob(["x"]);
  vi.mocked(service.template).mockResolvedValue(blob);
  const action = setup(() => useActionItemStockImport("rm"));
  await act(async () => {
    await action.result.current.template.mutateAsync();
  });
  expect(downloadBlob).toHaveBeenCalledWith(blob, "template-saldo-awal-rm.csv");
});

it("does not read a preview or status without an import id", () => {
  setup(() => useItemStockImportPreview("fg", ""));
  setup(() => useItemStockImportStatus("fg", ""));
  expect(service.getPreview).not.toHaveBeenCalled();
  expect(service.getStatus).not.toHaveBeenCalled();
});
