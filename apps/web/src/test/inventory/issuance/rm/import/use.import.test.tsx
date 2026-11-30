/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";

vi.mock("@/features/inventory/issuance/rm/import/import.service", () => ({
    preview: vi.fn(),
    getPreview: vi.fn(),
    execute: vi.fn(),
    getStatus: vi.fn(),
}));

import * as importService from "@/features/inventory/issuance/rm/import/import.service";
import * as authService from "@/features/auth/auth.service";
import { authQueries } from "@/features/auth/auth.queries";
import { applyMeAnswerAtom, clearSessionAtom, rmIssuanceEnabledAtom, setSessionAtom, startMeRequestAtom } from "@/features/auth/auth.store";
import { ApiClientError } from "@/lib/api";
import { makeIssuanceUser, seedRmIssuance } from "../rm-issuance-flag";
import {
    useFormRMIssuanceImportUpload,
    useFormRMIssuanceImportExecute,
    useRMIssuanceImportStatus,
} from "@/features/inventory/issuance/rm/import/use.import";

const previewMock = vi.mocked(importService.preview);
const executeMock = vi.mocked(importService.execute);
const getStatusMock = vi.mocked(importService.getStatus);

// The app keeps a query fresh for 15 minutes (`src/lib/query.ts`); a test passes the same value to see a cached answer.
function makeWrapper(staleTime = 0) {
    const store = createStore();
    const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false, staleTime }, mutations: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
    return { wrapper, queryClient, store };
}

afterEach(() => vi.clearAllMocks());

describe("useFormRMIssuanceImportUpload", () => {
    it("calls preview with the selected file", async () => {
        const { wrapper } = makeWrapper();
        previewMock.mockResolvedValueOnce({ import_id: "x", total: 1, valid: 1, invalid: 0, created_at: 0, rows: [] } as never);
        const { result } = renderHook(() => useFormRMIssuanceImportUpload(), { wrapper });
        const file = new File(["BARCODE,QTY"], "x.csv");

        await result.current.mutateAsync(file);

        expect(previewMock).toHaveBeenCalledWith(file);
    });
});

describe("useFormRMIssuanceImportExecute", () => {
    it("calls execute with the body", async () => {
        const { wrapper } = makeWrapper();
        executeMock.mockResolvedValueOnce({ import_id: "x", jobId: "x", state: "queued" } as never);
        const { result } = renderHook(() => useFormRMIssuanceImportExecute(), { wrapper });
        const body = { import_id: "x", year: 2026, month: 7, channel_code: "ALL" };

        await result.current.mutateAsync(body);

        expect(executeMock).toHaveBeenCalledWith(body);
    });

    it("does not invalidate issuance queries when the job is only enqueued", async () => {
        const { wrapper, queryClient } = makeWrapper();
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        executeMock.mockResolvedValueOnce({ import_id: "x", jobId: "x", state: "queued" } as never);
        const { result } = renderHook(() => useFormRMIssuanceImportExecute(), { wrapper });

        await result.current.mutateAsync({ import_id: "x", year: 2026, month: 7, channel_code: "ALL" });

        expect(invalidate).not.toHaveBeenCalled();
    });
});

describe("useRMIssuanceImportStatus", () => {
    it("does not fetch when importId is undefined", async () => {
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useRMIssuanceImportStatus(undefined), { wrapper });

        await waitFor(() => expect(result.current.isLoading).toBe(false));

        expect(getStatusMock).not.toHaveBeenCalled();
    });

    it("fetches status once when importId is a completed job", async () => {
        const { wrapper, queryClient } = makeWrapper();
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        getStatusMock.mockResolvedValueOnce({ import_id: "x", state: "completed", progress: 100 } as never);

        const { result } = renderHook(() => useRMIssuanceImportStatus("x"), { wrapper });

        await waitFor(() => expect(result.current.data?.state).toBe("completed"));

        expect(getStatusMock).toHaveBeenCalledWith("x");
        await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(2));
        expect(invalidate).toHaveBeenNthCalledWith(1, {
            queryKey: ["inventory", "issuance", "rm", "list"],
            type: "all",
        });
        expect(invalidate).toHaveBeenNthCalledWith(2, {
            queryKey: ["inventory", "issuance", "rm", "rekap"],
            type: "all",
        });

        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(invalidate).toHaveBeenCalledTimes(2);
    });
});

describe("RM_ISSUANCE_DISABLED in the import flow (BR3, BR4, AC36)", () => {
    const disabled = () => new ApiClientError(409, "RM Issuance nonaktif karena FG Forecast aktif", { success: false, code: "RM_ISSUANCE_DISABLED" });
    const body = { import_id: "x", year: 2026, month: 7, channel_code: "ALL" };

    function signedIn(enabled = true, staleTime = 0) {
        const { store, wrapper, queryClient } = makeWrapper(staleTime);
        seedRmIssuance(store, enabled);
        return { store, wrapper, queryClient };
    }

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("preview 409: sets the flag false and refetches /api/auth/me", async () => {
        const { store, wrapper } = signedIn();
        const me = vi.spyOn(authService, "me").mockResolvedValue({ account: makeIssuanceUser(false) } as never);
        previewMock.mockRejectedValueOnce(disabled());
        const { result } = renderHook(() => useFormRMIssuanceImportUpload(), { wrapper });

        await expect(result.current.mutateAsync(new File(["BARCODE,QTY"], "x.csv"))).rejects.toBeInstanceOf(ApiClientError);

        expect(store.get(rmIssuanceEnabledAtom)).toBe(false);
        await waitFor(() => expect(me).toHaveBeenCalledTimes(1));
    });

    it("execute 409 (no jobId in the answer): sets the flag false and refetches /api/auth/me", async () => {
        const { store, wrapper } = signedIn();
        const me = vi.spyOn(authService, "me").mockResolvedValue({ account: makeIssuanceUser(false) } as never);
        executeMock.mockRejectedValueOnce(disabled());
        const { result } = renderHook(() => useFormRMIssuanceImportExecute(), { wrapper });

        await expect(result.current.mutateAsync(body)).rejects.toBeInstanceOf(ApiClientError);

        expect(store.get(rmIssuanceEnabledAtom)).toBe(false);
        await waitFor(() => expect(me).toHaveBeenCalledTimes(1));
    });

    it("another preview error leaves the flag alone", async () => {
        const { store, wrapper } = signedIn();
        const me = vi.spyOn(authService, "me");
        previewMock.mockRejectedValueOnce(new ApiClientError(400, "Format CSV tidak valid"));
        const { result } = renderHook(() => useFormRMIssuanceImportUpload(), { wrapper });

        await expect(result.current.mutateAsync(new File(["x"], "x.csv"))).rejects.toBeInstanceOf(ApiClientError);

        expect(store.get(rmIssuanceEnabledAtom)).toBe(true);
        expect(me).not.toHaveBeenCalled();
    });

    it("AC36: a status failed with RM_ISSUANCE_DISABLED sets the flag false once and refetches /api/auth/me", async () => {
        const { store, wrapper, queryClient } = signedIn();
        const me = vi.spyOn(authService, "me").mockResolvedValue({ account: makeIssuanceUser(false) } as never);
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        getStatusMock.mockResolvedValue({ import_id: "x", state: "failed", progress: 0, failedReason: "RM_ISSUANCE_DISABLED", attemptsMade: 1 } as never);
        const { result } = renderHook(() => useRMIssuanceImportStatus("x"), { wrapper });

        await waitFor(() => expect(result.current.data?.failedReason).toBe("RM_ISSUANCE_DISABLED"));

        await waitFor(() => expect(store.get(rmIssuanceEnabledAtom)).toBe(false));
        await waitFor(() => expect(me).toHaveBeenCalledTimes(1));
        // the failed job wrote nothing: the list and rekap stay as they are
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(invalidate).not.toHaveBeenCalled();
        expect(me).toHaveBeenCalledTimes(1);
    });

    it("FE2-DAUTH-1: a cached failed status from an earlier mount runs the query function again on a new mount and turns the flag false for the current session", async () => {
        const { store, wrapper } = signedIn(true, 15 * 60 * 1000);
        const me = vi.spyOn(authService, "me").mockResolvedValue({ account: makeIssuanceUser(false) } as never);
        getStatusMock.mockResolvedValue({ import_id: "x", state: "failed", progress: 0, failedReason: "RM_ISSUANCE_DISABLED", attemptsMade: 1 } as never);
        const first = renderHook(() => useRMIssuanceImportStatus("x"), { wrapper });
        await waitFor(() => expect(store.get(rmIssuanceEnabledAtom)).toBe(false));
        await waitFor(() => expect(me).toHaveBeenCalledTimes(1));
        first.unmount();

        // A new login brings a session whose flag is true again; the failed status of the import stays in the query cache.
        act(() => {
            store.set(clearSessionAtom);
            store.set(setSessionAtom, { user: makeIssuanceUser(true), tokens: { accessToken: "TOKEN-OF-b", refreshToken: "r", accessTokenExpiresIn: 60, refreshTokenExpiresIn: 600 } });
            store.set(applyMeAnswerAtom, { ticket: store.set(startMeRequestAtom), account: makeIssuanceUser(true), replaceUser: true });
        });
        expect(store.get(rmIssuanceEnabledAtom)).toBe(true);
        getStatusMock.mockClear();
        me.mockClear();

        renderHook(() => useRMIssuanceImportStatus("x"), { wrapper });

        await waitFor(() => expect(getStatusMock).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(store.get(rmIssuanceEnabledAtom)).toBe(false));
        await waitFor(() => expect(me).toHaveBeenCalledTimes(1));
    });

    it("N6: a status and a /me answer of session A that arrive after session B is live leave B's flag alone", async () => {
        const { store, wrapper, queryClient } = signedIn();
        const me = vi.spyOn(authService, "me").mockResolvedValue({ account: makeIssuanceUser(false) } as never);
        let answerStatus: (value: unknown) => void = () => undefined;
        getStatusMock.mockImplementation(() => new Promise((resolve) => { answerStatus = resolve; }) as never);
        const ticketOfA = store.set(startMeRequestAtom); // a /me request of session A starts before the switch
        const { result } = renderHook(() => useRMIssuanceImportStatus("x"), { wrapper });
        await waitFor(() => expect(getStatusMock).toHaveBeenCalledTimes(1)); // the request of session A started
        act(() => {
            store.set(clearSessionAtom);
            store.set(setSessionAtom, { user: makeIssuanceUser(true), tokens: { accessToken: "TOKEN-OF-b", refreshToken: "r", accessTokenExpiresIn: 60, refreshTokenExpiresIn: 600 } });
            store.set(applyMeAnswerAtom, { ticket: store.set(startMeRequestAtom), account: makeIssuanceUser(true), replaceUser: true });
        });
        const cacheKeyOfB = authQueries.me("TOKEN-OF-b").queryKey;
        queryClient.setQueryData(cacheKeyOfB, { account: makeIssuanceUser(true) } as never);
        expect(store.get(rmIssuanceEnabledAtom)).toBe(true);

        let applied = true;
        act(() => {
            // the answer of the /me request of A arrives now, after B is live
            applied = store.set(applyMeAnswerAtom, { ticket: ticketOfA, account: makeIssuanceUser(false), replaceUser: true });
        });
        expect(applied).toBe(false);
        expect(store.get(rmIssuanceEnabledAtom)).toBe(true);

        answerStatus({ import_id: "x", state: "failed", progress: 0, failedReason: "RM_ISSUANCE_DISABLED", attemptsMade: 1 });
        await waitFor(() => expect(result.current.data?.failedReason).toBe("RM_ISSUANCE_DISABLED"));

        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(store.get(rmIssuanceEnabledAtom)).toBe(true);
        expect(queryClient.getQueryData(cacheKeyOfB)).toEqual({ account: makeIssuanceUser(true) });
        expect(me).not.toHaveBeenCalled();
    });

    it("a status failed for another reason leaves the flag alone", async () => {
        const { store, wrapper } = signedIn();
        const me = vi.spyOn(authService, "me");
        getStatusMock.mockResolvedValue({ import_id: "x", state: "failed", progress: 0, failedReason: "IMPORT_FAILED" } as never);
        const { result } = renderHook(() => useRMIssuanceImportStatus("x"), { wrapper });

        await waitFor(() => expect(result.current.data?.state).toBe("failed"));

        expect(store.get(rmIssuanceEnabledAtom)).toBe(true);
        expect(me).not.toHaveBeenCalled();
    });
});
