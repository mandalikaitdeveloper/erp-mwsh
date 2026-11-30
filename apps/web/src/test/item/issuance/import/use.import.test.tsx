/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import { downloadBlob } from "@/lib/utils";
import { errorAtom, notificationAtom } from "@/shared/store";
import { useActionItemIssuanceImport, useItemIssuanceImportStatus } from "@/features/item/issuance/import/use.import";
import * as importService from "@/features/item/issuance/import/import.service";
import { ITEM_ISSUANCE_KEY } from "@/features/item/issuance/issuance.queries";
import { IMPORT_ID, previewOf, statusOf } from "./fixtures";

vi.mock("@/features/item/issuance/import/import.service", () => ({
  preview: vi.fn(),
  getPreview: vi.fn(),
  execute: vi.fn(),
  getStatus: vi.fn(),
  template: vi.fn(),
}));
vi.mock("@/lib/utils", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/utils")>()), downloadBlob: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function setup<T>(useHook: () => T) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const store = createStore();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
  );
  return { ...renderHook(useHook, { wrapper }), invalidate, store };
}

describe("useActionItemIssuanceImport", () => {
  it("preview sends the type, the file, and the year, month, and channel of the request", async () => {
    const file = new File(["SKU,QTY\n"], "fg.csv");
    vi.mocked(importService.preview).mockResolvedValueOnce(previewOf([]));
    const { result } = setup(() => useActionItemIssuanceImport("fg"));

    await act(async () => { await result.current.preview.mutateAsync({ file, request: { year: 2026, month: 10, channel_code: "SHOPEE" } }); });

    expect(vi.mocked(importService.preview).mock.calls).toEqual([["fg", file, { year: 2026, month: 10, channel_code: "SHOPEE" }]]);
  });

  it("a header error (400 INVALID_CSV_FORMAT) shows no toast: the page shows it as an Alert", async () => {
    vi.mocked(importService.preview).mockRejectedValueOnce(new ApiClientError(400, "Header CODE tidak dipakai", { code: "INVALID_CSV_FORMAT" }));
    const { result, store } = setup(() => useActionItemIssuanceImport("fg"));

    await act(async () => {
      await result.current.preview.mutateAsync({ file: new File(["x"], "a.csv"), request: { year: 2026, month: 10 } }).catch(() => undefined);
    });

    expect(store.get(errorAtom).message).toBe("");
  });

  it("any other preview failure shows the fixed toast text, not the server message", async () => {
    vi.mocked(importService.preview).mockRejectedValueOnce(new ApiClientError(500, "boom"));
    const { result, store } = setup(() => useActionItemIssuanceImport("fg"));

    await act(async () => {
      await result.current.preview.mutateAsync({ file: new File(["x"], "a.csv"), request: { year: 2026, month: 10 } }).catch(() => undefined);
    });

    expect(store.get(errorAtom).message).toBe("File belum bisa diproses. Periksa format file lalu unggah lagi.");
  });

  it("execute sends one call with the type and the import id, and sets the notice", async () => {
    vi.mocked(importService.execute).mockResolvedValueOnce({ import_id: IMPORT_ID, jobId: "j", state: "queued" });
    const { result, store } = setup(() => useActionItemIssuanceImport("rm"));

    await act(async () => { await result.current.execute.mutateAsync(IMPORT_ID); });

    expect(vi.mocked(importService.execute).mock.calls).toEqual([["rm", IMPORT_ID]]);
    expect(store.get(notificationAtom).message).toBe("Import diproses di latar belakang");
  });

  it("an execute failure shows the fixed toast text", async () => {
    vi.mocked(importService.execute).mockRejectedValueOnce(new ApiClientError(409, "lock"));
    const { result, store } = setup(() => useActionItemIssuanceImport("rm"));

    await act(async () => { await result.current.execute.mutateAsync(IMPORT_ID).catch(() => undefined); });

    expect(store.get(errorAtom).message).toBe("Import belum dijalankan. Coba lagi.");
  });

  it("template fetches the type and mode, then saves the file under the server name (BR13)", async () => {
    const blob = new Blob(["SKU,QTY\n"], { type: "text/csv" });
    vi.mocked(importService.template).mockResolvedValueOnce(blob);
    const { result } = setup(() => useActionItemIssuanceImport("fg"));

    await act(async () => { await result.current.template.mutateAsync("single"); });

    expect(vi.mocked(importService.template).mock.calls).toEqual([["fg", "single"]]);
    expect(vi.mocked(downloadBlob).mock.calls).toEqual([[blob, "template-import-issuance-fg-satu-channel.csv"]]);
  });

  it("a failed template download shows the fixed toast text and saves no file (DS-M01)", async () => {
    vi.mocked(importService.template).mockRejectedValueOnce(new ApiClientError(500, "boom"));
    const { result, store } = setup(() => useActionItemIssuanceImport("rm"));

    await act(async () => { await result.current.template.mutateAsync("multi").catch(() => undefined); });

    expect(store.get(errorAtom).message).toBe("Template gagal diunduh. Coba lagi.");
    expect(vi.mocked(downloadBlob)).not.toHaveBeenCalled();
  });
});

describe("useItemIssuanceImportStatus invalidation", () => {
  const ROOT = [{ queryKey: [ITEM_ISSUANCE_KEY], type: "all" }];

  it("invalidates the issuance root once when the job completes", async () => {
    vi.mocked(importService.getStatus).mockResolvedValue(statusOf({ state: "completed" }));
    const { result, invalidate, rerender } = setup(() => useItemIssuanceImportStatus("fg", IMPORT_ID));

    await vi.waitFor(() => expect(result.current.done).toBe(true));
    rerender();

    expect(invalidate.mock.calls).toEqual([ROOT]);
  });

  it("invalidates the same key when the job fails, because earlier batches are already written", async () => {
    vi.mocked(importService.getStatus).mockResolvedValue(statusOf({ state: "failed", failed_reason: "Job gagal" }));
    const { result, invalidate } = setup(() => useItemIssuanceImportStatus("fg", IMPORT_ID));

    await vi.waitFor(() => expect(result.current.failed).toBe(true));

    expect(invalidate.mock.calls).toEqual([ROOT]);
  });

  it("does not invalidate while the job is queued, and sends no request for an empty id", async () => {
    vi.mocked(importService.getStatus).mockResolvedValue(statusOf({ state: "queued" }));
    const queued = setup(() => useItemIssuanceImportStatus("fg", IMPORT_ID));
    await vi.waitFor(() => expect(queued.result.current.isSuccess).toBe(true));
    expect(queued.invalidate).not.toHaveBeenCalled();

    vi.mocked(importService.getStatus).mockClear();
    setup(() => useItemIssuanceImportStatus("fg", ""));
    expect(vi.mocked(importService.getStatus).mock.calls).toEqual([]);
  });
});
