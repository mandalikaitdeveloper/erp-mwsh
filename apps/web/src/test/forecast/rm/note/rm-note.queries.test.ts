import { describe, expect, it, vi } from "vitest";

const historyMock = vi.fn();
vi.mock("@/features/forecast/rm/note/rm-note.service", () => ({
    save: vi.fn(),
    history: (...args: unknown[]) => historyMock(...args),
}));

import { RM_NOTE_KEY, rmNoteQueries } from "@/features/forecast/rm/note/rm-note.queries";

describe("rmNoteQueries", () => {
    it("history keys by RM and query and calls the service", async () => {
        historyMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 20, query: {} });
        const options = rmNoteQueries.history("rm-a", { page: 1, take: 20 });

        expect(options.queryKey).toEqual([RM_NOTE_KEY, "history", "rm-a", { page: 1, take: 20 }]);
        expect(options.staleTime).toBe(30_000);
        await (options.queryFn as () => Promise<unknown>)();
        expect(historyMock).toHaveBeenCalledWith("rm-a", { page: 1, take: 20 });
    });

    it("history of two RM or two periods uses different keys", () => {
        expect(rmNoteQueries.history("rm-a", {}).queryKey).not.toEqual(rmNoteQueries.history("rm-b", {}).queryKey);
        expect(rmNoteQueries.history("rm-a", { month: 11, year: 2026 }).queryKey).not.toEqual(rmNoteQueries.history("rm-a", {}).queryKey);
    });
});
