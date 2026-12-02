/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { createStore, Provider } from "jotai";
import type {
  ResponseItemStockImportPreviewDTO,
  ResponseItemStockImportStatusDTO,
} from "@erp/shared/warehouse/item-stock/import/import.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { itemStockImportQueries } from "@/features/warehouse/item-stock/import/import.queries";
import * as service from "@/features/warehouse/item-stock/import/import.service";
import {
  useActionItemStockImport,
  useItemStockImportPreview,
  useItemStockImportStatus,
} from "@/features/warehouse/item-stock/import/use.import";
import { ITEM_STOCK_QUERY_ROOT } from "@/features/warehouse/item-stock/stock/stock.queries";
import { ITEM_STOCK_TAB_QUERY_ROOT } from "@/features/warehouse/item-stock/tab/tab.queries";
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
const otherId = "0b1d3f7e-5a84-4c3e-9d2a-7f6c8e1b2a34";
const preview: ResponseItemStockImportPreviewDTO = {
  import_id: id,
  location: { slug: "a", name: "A" },
  counts: { valid: 0, skipped: 0, error: 0 },
  rows: [],
};
const RATE_LIMIT_MESSAGE = "Terlalu banyak permintaan impor. Tunggu sebentar, lalu coba lagi.";
const BOTH_ROOTS_INVALIDATED = [
  [{ queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" }],
  [{ queryKey: [ITEM_STOCK_TAB_QUERY_ROOT], type: "all" }],
];

const account = (userId: string) => ({
  id: userId,
  email: "owner@test.local",
  role: "staff",
  status: "ACTIVE" as const,
  permissions: [],
  is_system: false,
  profile: { first_name: "Owner", last_name: null, photo: null },
});

const statusOf = (
  state: ResponseItemStockImportStatusDTO["state"],
  importId = id,
): ResponseItemStockImportStatusDTO => ({
  import_id: importId,
  state,
  total: 0,
  processed: 0,
  posted: 0,
  skipped: 0,
  failed: 0,
  failed_reason: state === "FAILED" ? "failed" : null,
  rows: [],
});

/** The hook runs for the account `u1` unless the test passes `null` (nobody signed in). */
function setup<T, P = undefined>(hook: (props: P) => T, options: { user?: string | null; props?: P } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const store = createStore();
  const userId = options.user === undefined ? "u1" : options.user;
  if (userId) store.set(currentUserAtom, account(userId));
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </Provider>
  );
  return { ...renderHook(hook, { wrapper, initialProps: options.props as P }), invalidate, store, client };
}

async function downloadTemplate(error: ApiClientError) {
  vi.mocked(service.template).mockRejectedValue(error);
  const { result, store } = setup(() => useActionItemStockImport("fg"));
  await act(async () => {
    await result.current.template.mutateAsync().catch(() => undefined);
  });
  return { message: store.get(errorAtom).message, downloaded: vi.mocked(downloadBlob).mock.calls.length };
}

describe("status invalidation", () => {
  it.each(["DONE", "FAILED"] as const)("invalidates the stock and tab roots once when %s", async (state) => {
    vi.mocked(service.getStatus).mockResolvedValue(statusOf(state));
    const { result, invalidate, rerender } = setup(() => useItemStockImportStatus("fg", id));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    rerender();
    expect(invalidate.mock.calls).toEqual(BOTH_ROOTS_INVALIDATED);
    expect(result.current.done).toBe(state === "DONE");
    expect(result.current.failed).toBe(state === "FAILED");
    expect(vi.mocked(service.getStatus).mock.calls).toEqual([["fg", id]]);
  });

  it.each(["QUEUED", "RUNNING"] as const)("does not invalidate while the state is %s", async (state) => {
    vi.mocked(service.getStatus).mockResolvedValue(statusOf(state));
    const { result, invalidate } = setup(() => useItemStockImportStatus("fg", id));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.done).toBe(false);
    expect(result.current.failed).toBe(false);
    expect(invalidate.mock.calls).toEqual([]);
  });

  it("invalidates once per import id", async () => {
    vi.mocked(service.getStatus).mockImplementation(async (_type, importId) => statusOf("DONE", importId));
    const { result, invalidate, rerender } = setup(
      ({ importId }: { importId: string }) => useItemStockImportStatus("fg", importId),
      { props: { importId: id } },
    );
    await waitFor(() => expect(result.current.data?.import_id).toBe(id));
    rerender({ importId: otherId });
    await waitFor(() => expect(result.current.data?.import_id).toBe(otherId));
    rerender({ importId: otherId });
    expect(invalidate.mock.calls).toEqual([...BOTH_ROOTS_INVALIDATED, ...BOTH_ROOTS_INVALIDATED]);
  });
});

describe("template download", () => {
  it("shows the import rate-limit message and downloads nothing", async () => {
    expect(await downloadTemplate(new ApiClientError(429, "rate limit"))).toEqual({
      message: RATE_LIMIT_MESSAGE,
      downloaded: 0,
    });
  });

  it.each([
    [
      new ApiClientError(400, "bad", { code: "IMPORT_TEMPLATE_TOO_LARGE" }),
      "Template tidak bisa dibuat: item aktif lebih dari 10.000.",
    ],
    [new ApiClientError(400, "bad", { code: "OTHER" }), "Template gagal diunduh. Coba lagi."],
  ])("shows the correct template error", async (error, message) => {
    expect(await downloadTemplate(error)).toEqual({ message, downloaded: 0 });
  });

  it("asks the service for the type and downloads the file", async () => {
    const blob = new Blob(["x"]);
    vi.mocked(service.template).mockResolvedValue(blob);
    const action = setup(() => useActionItemStockImport("rm"));
    await act(async () => {
      await action.result.current.template.mutateAsync();
    });
    expect(vi.mocked(service.template).mock.calls).toEqual([["rm"]]);
    expect(downloadBlob).toHaveBeenCalledWith(blob, "template-saldo-awal-rm.csv");
  });
});

describe("upload and execute", () => {
  it("sends the file and the Warehouse of the type to the service", async () => {
    vi.mocked(service.preview).mockResolvedValue(preview);
    const file = new File(["SKU,QTY"], "stock.csv");
    const { result } = setup(() => useActionItemStockImport("rm"));
    await act(async () => {
      await result.current.preview.mutateAsync({ file, request: { location_slug: "a" } });
    });
    expect(vi.mocked(service.preview).mock.calls).toEqual([["rm", file, { location_slug: "a" }]]);
  });

  it("seeds the preview cache of the account from the upload, so no GET follows", async () => {
    vi.mocked(service.preview).mockResolvedValue(preview);
    const { result, rerender, client } = setup(
      ({ importId }: { importId: string }) => ({
        action: useActionItemStockImport("fg"),
        read: useItemStockImportPreview("fg", importId),
      }),
      { props: { importId: "" } },
    );
    await act(async () => {
      await result.current.action.preview.mutateAsync({
        file: new File(["SKU,QTY"], "stock.csv"),
        request: { location_slug: "a" },
      });
    });
    expect(client.getQueryData(itemStockImportQueries.preview("u1", "fg", id).queryKey)).toEqual(preview);
    expect(client.getQueryData(itemStockImportQueries.preview("u2", "fg", id).queryKey)).toBeUndefined();

    rerender({ importId: id });
    await waitFor(() => expect(result.current.read.data).toEqual(preview));
    expect(service.getPreview).not.toHaveBeenCalled();
  });

  it("does not seed the cache when the upload fails", async () => {
    vi.mocked(service.preview).mockRejectedValue(new ApiClientError(400, "bad"));
    const { result, client } = setup(() => useActionItemStockImport("fg"));
    await act(async () => {
      await result.current.preview
        .mutateAsync({ file: new File(["x"], "x.csv"), request: { location_slug: "a" } })
        .catch(() => undefined);
    });
    expect(client.getQueryCache().findAll()).toEqual([]);
  });

  it("runs the execute for the import id of the type", async () => {
    vi.mocked(service.execute).mockResolvedValue({ import_id: id, state: "QUEUED" });
    const { result } = setup(() => useActionItemStockImport("fg"));
    await act(async () => {
      await result.current.execute.mutateAsync(id);
    });
    expect(vi.mocked(service.execute).mock.calls).toEqual([["fg", id]]);
  });
});

describe("reads", () => {
  it("reloads the preview by id", async () => {
    vi.mocked(service.getPreview).mockResolvedValue(preview);
    const read = setup(() => useItemStockImportPreview("rm", id));
    await waitFor(() => expect(read.result.current.data).toEqual(preview));
    expect(vi.mocked(service.getPreview).mock.calls).toEqual([["rm", id]]);
  });

  it("does not read a preview or status without an import id", () => {
    setup(() => useItemStockImportPreview("fg", ""));
    setup(() => useItemStockImportStatus("fg", ""));
    expect(service.getPreview).not.toHaveBeenCalled();
    expect(service.getStatus).not.toHaveBeenCalled();
  });

  it("does not read a preview or status without a signed-in account", () => {
    setup(() => useItemStockImportPreview("fg", id), { user: null });
    setup(() => useItemStockImportStatus("fg", id), { user: null });
    expect(service.getPreview).not.toHaveBeenCalled();
    expect(service.getStatus).not.toHaveBeenCalled();
  });
});
