import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as rmNoteService from "@/features/forecast/rm/note/rm-note.service";

// docs/modules/forecast/rm-notes/api.md. Plan T6.
const apiFetchMock = apiFetch as unknown as Mock;

beforeEach(() => {
    apiFetchMock.mockReset();
});

describe("rmNoteService", () => {
    it("save calls PUT /forecast/rm/notes/:item_id with the parsed body", async () => {
        const note = { text: "Order maju", version: 1, updated_by: "a@b.c", updated_at: "2026-11-11T07:00:00.000Z" };
        apiFetchMock.mockResolvedValueOnce(note);

        const result = await rmNoteService.save("rm-alkohol", { month: 11, year: 2026, text: "Order maju", version: 0 });

        expect(result).toEqual(note);
        expect(apiFetchMock.mock.calls).toEqual([
            ["/forecast/rm/notes/rm-alkohol", { method: "PUT", json: { month: 11, year: 2026, text: "Order maju", version: 0 } }],
        ]);
    });

    it("save encodes the item_id in the path", async () => {
        apiFetchMock.mockResolvedValueOnce(null);

        await rmNoteService.save("rm a/b", { month: 11, year: 2026, text: "", version: 1 });

        expect(apiFetchMock.mock.calls[0]?.[0]).toBe("/forecast/rm/notes/rm%20a%2Fb");
    });

    it("save refuses an invalid body before any request", async () => {
        await expect(rmNoteService.save("rm-a", { month: 13, year: 2026, text: "a", version: 0 })).rejects.toThrow();
        await expect(rmNoteService.save("rm-a", { month: 11, year: 2026, text: "x".repeat(2001), version: 0 })).rejects.toThrow();
        expect(apiFetchMock).not.toHaveBeenCalled();
    });

    it("history calls GET /forecast/rm/notes/:item_id/history with searchParams", async () => {
        const page = { items: [], total: 0, page: 2, take: 20, query: { page: 2, take: 20, month: 11, year: 2026 } };
        apiFetchMock.mockResolvedValueOnce(page);

        const result = await rmNoteService.history("rm-alkohol", { page: 2, take: 20, month: 11, year: 2026 });

        expect(result).toEqual(page);
        expect(apiFetchMock.mock.calls).toEqual([
            ["/forecast/rm/notes/rm-alkohol/history", { searchParams: { page: 2, take: 20, month: 11, year: 2026 } }],
        ]);
    });
});
