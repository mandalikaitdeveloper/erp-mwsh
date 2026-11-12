/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import { errorAtom, notificationAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";

const saveMock = vi.fn();
const historyMock = vi.fn();
vi.mock("@/features/forecast/rm/note/rm-note.service", () => ({
    save: (...args: unknown[]) => saveMock(...args),
    history: (...args: unknown[]) => historyMock(...args),
}));

import { useFormRmNote, useRmNoteHistory } from "@/features/forecast/rm/note/use.rm-note";
import { RM_NOTE_KEY } from "@/features/forecast/rm/note/rm-note.queries";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { DISCONTINUE_KEY } from "@/features/forecast/discontinue/discontinue.queries";

// Plan T6: success invalidates the RM lists, the Discontinue material lists, and the note history.
function createTestWrapper() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const store = createStore();
    const wrapper = ({ children }: { children: ReactNode }) => (
        <JotaiProvider store={store}>
            <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
        </JotaiProvider>
    );
    return { wrapper, queryClient, store };
}

afterEach(() => {
    vi.clearAllMocks();
});

const body = { month: 11, year: 2026, text: "Order maju", version: 0 };

describe("useFormRmNote", () => {
    it("saves, notifies, and invalidates the RM list, Discontinue materials, and the note history", async () => {
        const note = { text: "Order maju", version: 1, updated_by: "a@b.c", updated_at: new Date() };
        saveMock.mockResolvedValueOnce(note);
        const { wrapper, queryClient, store } = createTestWrapper();
        const spy = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useFormRmNote("rm-a"), { wrapper });

        await act(async () => {
            await result.current.mutateAsync(body);
        });

        expect(saveMock).toHaveBeenCalledWith("rm-a", body);
        expect(spy).toHaveBeenCalledWith({ queryKey: [...forecastRmKeys.all, "list"] });
        expect(spy).toHaveBeenCalledWith({ queryKey: [DISCONTINUE_KEY, "materials"] });
        expect(spy).toHaveBeenCalledWith({ queryKey: [RM_NOTE_KEY, "history", "rm-a"] });
        expect(store.get(notificationAtom)).toMatchObject({ title: "Catatan RM", message: "Catatan disimpan" });
    });

    it("says the note was removed after an empty save", async () => {
        saveMock.mockResolvedValueOnce(null);
        const { wrapper, store } = createTestWrapper();
        const { result } = renderHook(() => useFormRmNote("rm-a"), { wrapper });

        await act(async () => {
            await result.current.mutateAsync({ ...body, text: "", version: 1 });
        });

        expect(store.get(notificationAtom)).toMatchObject({ message: "Catatan dihapus" });
    });

    it("on 409: passes the error to the caller, reloads the lists and history, and shows the reload toast", async () => {
        const conflict = new ApiClientError(409, "Catatan sudah diubah pengguna lain. Muat ulang data.");
        saveMock.mockRejectedValueOnce(conflict);
        const { wrapper, queryClient, store } = createTestWrapper();
        const spy = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useFormRmNote("rm-a"), { wrapper });

        act(() => {
            result.current.mutate(body);
        });

        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(result.current.error).toBe(conflict);
        expect(result.current.error?.status).toBe(409);
        expect(spy).toHaveBeenCalledWith({ queryKey: [...forecastRmKeys.all, "list"] });
        expect(spy).toHaveBeenCalledWith({ queryKey: [DISCONTINUE_KEY, "materials"] });
        expect(spy).toHaveBeenCalledWith({ queryKey: [RM_NOTE_KEY, "history", "rm-a"] });
        expect(store.get(errorAtom)).toMatchObject({ message: "Catatan sudah diubah pengguna lain. Data dimuat ulang." });
    });

    it("on another error: reloads nothing and leaves the message to the dialog", async () => {
        saveMock.mockRejectedValueOnce(new ApiClientError(422, "Catatan maksimal 2000 karakter"));
        const { wrapper, queryClient, store } = createTestWrapper();
        const spy = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useFormRmNote("rm-a"), { wrapper });

        act(() => {
            result.current.mutate(body);
        });

        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(spy).not.toHaveBeenCalled();
        expect(store.get(errorAtom).message).toBe("");
    });
});

describe("useRmNoteHistory", () => {
    it("loads the history only when enabled", async () => {
        historyMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 20, query: {} });
        const { wrapper } = createTestWrapper();

        const closed = renderHook(() => useRmNoteHistory("rm-a", { page: 1, take: 20 }, false), { wrapper });
        expect(historyMock).not.toHaveBeenCalled();
        closed.unmount();

        const open = renderHook(() => useRmNoteHistory("rm-a", { page: 1, take: 20 }, true), { wrapper });
        await waitFor(() => expect(open.result.current.isSuccess).toBe(true));
        expect(historyMock).toHaveBeenCalledWith("rm-a", { page: 1, take: 20 });
    });
});
