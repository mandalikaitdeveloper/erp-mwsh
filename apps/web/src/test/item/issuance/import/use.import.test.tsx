/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import { downloadBlob } from "@/lib/utils";
import * as authService from "@/features/auth/auth.service";
import { authQueries } from "@/features/auth/auth.queries";
import { applyMeAnswerAtom, clearSessionAtom, rmIssuanceEnabledAtom, setSessionAtom, startMeRequestAtom } from "@/features/auth/auth.store";
import { errorAtom, notificationAtom } from "@/shared/store";
import { makeIssuanceUser, seedRmIssuance } from "../../../inventory/issuance/rm/rm-issuance-flag";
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

// The app keeps a query fresh for 15 minutes (`src/lib/query.ts`); a test passes the same value to see a cached answer.
function setup<T>(useHook: () => T, staleTime = 0) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime }, mutations: { retry: false } } });
  const store = createStore();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
  );
  return { ...renderHook(useHook, { wrapper }), invalidate, store, client, wrapper };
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

describe("RM_ISSUANCE_DISABLED in the import flow (BR3, AC9, N6)", () => {
  const disabled = () => new ApiClientError(409, "RM Issuance nonaktif karena FG Forecast aktif", { success: false, code: "RM_ISSUANCE_DISABLED" });
  const rejectedStatus = () => statusOf({ state: "failed", failed_reason: "Import dibatalkan: RM Issuance nonaktif karena FG Forecast aktif.", failed_code: "RM_ISSUANCE_DISABLED" });
  const previewBody = (file = new File(["SKU,QTY\n"], "rm.csv")) => ({ file, request: { year: 2026, month: 10, channel_code: "SHOPEE" } });

  // A signed-in user whose /api/auth/me answer carries the flag (BR5); /me answers false after the rejection.
  function signedIn<T>(useHook: () => T, staleTime = 0) {
    const harness = setup(useHook, staleTime);
    seedRmIssuance(harness.store, true);
    const me = vi.spyOn(authService, "me").mockResolvedValue({ account: makeIssuanceUser(false) } as never);
    return { ...harness, me };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("RM preview 409: shows the toast, sets the flag false, and refetches /api/auth/me", async () => {
    vi.mocked(importService.preview).mockRejectedValueOnce(disabled());
    const { result, store, me } = signedIn(() => useActionItemIssuanceImport("rm"));

    await act(async () => { await expect(result.current.preview.mutateAsync(previewBody())).rejects.toBeInstanceOf(ApiClientError); });

    expect(store.get(rmIssuanceEnabledAtom)).toBe(false);
    expect(store.get(errorAtom).message).toBe("RM Issuance nonaktif karena FG Forecast aktif");
    await waitFor(() => expect(me).toHaveBeenCalledTimes(1));
    expect(me).toHaveBeenCalledWith("TOKEN-OF-issuance-user");
  });

  it("RM execute 409: shows the toast, not the generic text, sets the flag false, and refetches /api/auth/me", async () => {
    vi.mocked(importService.execute).mockRejectedValueOnce(disabled());
    const { result, store, me } = signedIn(() => useActionItemIssuanceImport("rm"));

    await act(async () => { await expect(result.current.execute.mutateAsync(IMPORT_ID)).rejects.toBeInstanceOf(ApiClientError); });

    expect(store.get(rmIssuanceEnabledAtom)).toBe(false);
    expect(store.get(errorAtom).message).toBe("RM Issuance nonaktif karena FG Forecast aktif");
    await waitFor(() => expect(me).toHaveBeenCalledTimes(1));
  });

  it("another RM preview or execute failure keeps the fixed toast text and leaves the flag alone", async () => {
    vi.mocked(importService.preview).mockRejectedValueOnce(new ApiClientError(500, "boom"));
    vi.mocked(importService.execute).mockRejectedValueOnce(new ApiClientError(409, "lock", { code: "IMPORT_LOCKED" }));
    const { result, store, me } = signedIn(() => useActionItemIssuanceImport("rm"));

    await act(async () => { await result.current.preview.mutateAsync(previewBody()).catch(() => undefined); });
    expect(store.get(errorAtom).message).toBe("File belum bisa diproses. Periksa format file lalu unggah lagi.");
    await act(async () => { await result.current.execute.mutateAsync(IMPORT_ID).catch(() => undefined); });
    expect(store.get(errorAtom).message).toBe("Import belum dijalankan. Coba lagi.");

    expect(store.get(rmIssuanceEnabledAtom)).toBe(true);
    expect(me).not.toHaveBeenCalled();
  });

  it("FG preview and execute with the same 409 code leave the flag alone: BR3 covers RM only", async () => {
    vi.mocked(importService.preview).mockRejectedValueOnce(disabled());
    vi.mocked(importService.execute).mockRejectedValueOnce(disabled());
    const { result, store, me } = signedIn(() => useActionItemIssuanceImport("fg"));

    await act(async () => { await result.current.preview.mutateAsync(previewBody()).catch(() => undefined); });
    await act(async () => { await result.current.execute.mutateAsync(IMPORT_ID).catch(() => undefined); });

    expect(store.get(rmIssuanceEnabledAtom)).toBe(true);
    expect(store.get(errorAtom).message).toBe("Import belum dijalankan. Coba lagi.");
    expect(me).not.toHaveBeenCalled();
  });

  it("N6: a 409 of session A that arrives after session B is live leaves B's flag alone and sends no refetch", async () => {
    let rejectExecute: (error: unknown) => void = () => undefined;
    vi.mocked(importService.execute).mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectExecute = reject; }));
    const { result, store, me } = signedIn(() => useActionItemIssuanceImport("rm"));

    let pending: Promise<unknown> = Promise.resolve();
    act(() => { pending = result.current.execute.mutateAsync(IMPORT_ID).catch((error: unknown) => error); }); // session A starts the write
    await waitFor(() => expect(vi.mocked(importService.execute)).toHaveBeenCalledTimes(1));
    act(() => {
      store.set(clearSessionAtom);
      store.set(setSessionAtom, { user: makeIssuanceUser(true), tokens: { accessToken: "TOKEN-OF-b", refreshToken: "r", accessTokenExpiresIn: 60, refreshTokenExpiresIn: 600 } });
      store.set(applyMeAnswerAtom, { ticket: store.set(startMeRequestAtom), account: makeIssuanceUser(true), replaceUser: true });
    });
    expect(store.get(rmIssuanceEnabledAtom)).toBe(true);

    await act(async () => { rejectExecute(disabled()); await pending; }); // the 409 of A arrives now

    expect(store.get(rmIssuanceEnabledAtom)).toBe(true);
    expect(store.get(errorAtom).message).toBe("");
    expect(me).not.toHaveBeenCalled();
  });

  it("AC9: an RM status failed with failed_code sets the flag false once and refetches /api/auth/me", async () => {
    vi.mocked(importService.getStatus).mockResolvedValue(rejectedStatus());
    const { result, store, me } = signedIn(() => useItemIssuanceImportStatus("rm", IMPORT_ID));

    await waitFor(() => expect(result.current.failed).toBe(true));

    await waitFor(() => expect(store.get(rmIssuanceEnabledAtom)).toBe(false));
    await waitFor(() => expect(me).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(me).toHaveBeenCalledTimes(1);
    // The panel text is the stored failed_reason; the status stays untouched for the page.
    expect(result.current.data?.failed_reason).toBe("Import dibatalkan: RM Issuance nonaktif karena FG Forecast aktif.");
  });

  it("a cached failed RM status of an earlier mount runs the query function again and turns the flag false for the current session", async () => {
    vi.mocked(importService.getStatus).mockResolvedValue(rejectedStatus());
    const first = signedIn(() => useItemIssuanceImportStatus("rm", IMPORT_ID), 15 * 60 * 1000);
    await waitFor(() => expect(first.store.get(rmIssuanceEnabledAtom)).toBe(false));
    await waitFor(() => expect(first.me).toHaveBeenCalledTimes(1));
    first.unmount();

    // A new login brings a session whose flag is true again; the failed status of the import stays in the query cache.
    act(() => {
      first.store.set(clearSessionAtom);
      first.store.set(setSessionAtom, { user: makeIssuanceUser(true), tokens: { accessToken: "TOKEN-OF-b", refreshToken: "r", accessTokenExpiresIn: 60, refreshTokenExpiresIn: 600 } });
      first.store.set(applyMeAnswerAtom, { ticket: first.store.set(startMeRequestAtom), account: makeIssuanceUser(true), replaceUser: true });
    });
    expect(first.store.get(rmIssuanceEnabledAtom)).toBe(true);
    vi.mocked(importService.getStatus).mockClear();
    first.me.mockClear();

    renderHook(() => useItemIssuanceImportStatus("rm", IMPORT_ID), { wrapper: first.wrapper });

    await waitFor(() => expect(vi.mocked(importService.getStatus)).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(first.store.get(rmIssuanceEnabledAtom)).toBe(false));
    await waitFor(() => expect(first.me).toHaveBeenCalledTimes(1));
  });

  it("N6: a status of session A that arrives after session B is live leaves B's flag and /me cache alone", async () => {
    let answerStatus: (value: unknown) => void = () => undefined;
    vi.mocked(importService.getStatus).mockImplementation(() => new Promise((resolve) => { answerStatus = resolve; }) as never);
    const { result, store, client, me } = signedIn(() => useItemIssuanceImportStatus("rm", IMPORT_ID));
    await waitFor(() => expect(vi.mocked(importService.getStatus)).toHaveBeenCalledTimes(1)); // the request of session A started
    act(() => {
      store.set(clearSessionAtom);
      store.set(setSessionAtom, { user: makeIssuanceUser(true), tokens: { accessToken: "TOKEN-OF-b", refreshToken: "r", accessTokenExpiresIn: 60, refreshTokenExpiresIn: 600 } });
      store.set(applyMeAnswerAtom, { ticket: store.set(startMeRequestAtom), account: makeIssuanceUser(true), replaceUser: true });
    });
    const cacheKeyOfB = authQueries.me("TOKEN-OF-b").queryKey;
    client.setQueryData(cacheKeyOfB, { account: makeIssuanceUser(true) } as never);
    expect(store.get(rmIssuanceEnabledAtom)).toBe(true);

    answerStatus(rejectedStatus());
    await waitFor(() => expect(result.current.failed).toBe(true));

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(store.get(rmIssuanceEnabledAtom)).toBe(true);
    expect(client.getQueryData(cacheKeyOfB)).toEqual({ account: makeIssuanceUser(true) });
    expect(me).not.toHaveBeenCalled();
  });

  it("an RM status failed with no failed_code, or a completed one, leaves the flag alone", async () => {
    vi.mocked(importService.getStatus).mockResolvedValueOnce(statusOf({ state: "failed", failed_reason: "Job gagal" }));
    const failed = signedIn(() => useItemIssuanceImportStatus("rm", IMPORT_ID));
    await waitFor(() => expect(failed.result.current.failed).toBe(true));

    vi.mocked(importService.getStatus).mockResolvedValueOnce(statusOf({ state: "completed" }));
    const completed = signedIn(() => useItemIssuanceImportStatus("rm", IMPORT_ID));
    await waitFor(() => expect(completed.result.current.done).toBe(true));

    expect(failed.store.get(rmIssuanceEnabledAtom)).toBe(true);
    expect(completed.store.get(rmIssuanceEnabledAtom)).toBe(true);
    expect(failed.me).not.toHaveBeenCalled();
  });

  it("an FG status with failed_code leaves the flag alone: BR3 covers RM only", async () => {
    vi.mocked(importService.getStatus).mockResolvedValue(rejectedStatus());
    const { result, store, me } = signedIn(() => useItemIssuanceImportStatus("fg", IMPORT_ID));

    await waitFor(() => expect(result.current.failed).toBe(true));

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(store.get(rmIssuanceEnabledAtom)).toBe(true);
    expect(me).not.toHaveBeenCalled();
  });
});
