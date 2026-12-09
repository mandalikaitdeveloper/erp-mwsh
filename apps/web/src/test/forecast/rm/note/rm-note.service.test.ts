import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as rmNoteService from "@/features/forecast/rm/note/rm-note.service";

// docs/modules/forecast/rm-notes/api.md. Plan T6.
const ITEM = "0f6a5c2e-8b1d-4c3a-9e7f-1a2b3c4d5e6f";
const apiFetchMock = apiFetch as unknown as Mock;

beforeEach(() => {
    apiFetchMock.mockReset();
});

describe("rmNoteService", () => {
    it("save calls PUT /forecast/rm/notes/:item_id with the parsed body", async () => {
        const note = { text: "Order maju", version: 1, updated_by: "a@b.c", updated_at: "2026-11-11T07:00:00.000Z" };
        apiFetchMock.mockResolvedValueOnce(note);

        const result = await rmNoteService.save(ITEM, { month: 11, year: 2026, text: "Order maju", version: 0 });

        expect(result).toEqual(note);
        expect(apiFetchMock.mock.calls).toEqual([
            [`/forecast/rm/notes/${ITEM}`, { method: "PUT", json: { month: 11, year: 2026, text: "Order maju", version: 0 } }],
        ]);
    });

    it("save puts the item_id UUID in the path", async () => {
        apiFetchMock.mockResolvedValueOnce(null);

        await rmNoteService.save(ITEM, { month: 11, year: 2026, text: "", version: 1 });

        expect(apiFetchMock.mock.calls[0]?.[0]).toBe(`/forecast/rm/notes/${ITEM}`);
    });

    it("save refuses an invalid body before any request", async () => {
        await expect(rmNoteService.save(ITEM, { month: 13, year: 2026, text: "a", version: 0 })).rejects.toThrow();
        await expect(rmNoteService.save(ITEM, { month: 11, year: 2026, text: "x".repeat(2001), version: 0 })).rejects.toThrow();
        expect(apiFetchMock).not.toHaveBeenCalled();
    });

    it("history calls GET /forecast/rm/notes/:item_id/history with searchParams", async () => {
        const page = { items: [], total: 0, page: 2, take: 20, query: { page: 2, take: 20, month: 11, year: 2026 } };
        apiFetchMock.mockResolvedValueOnce(page);

        const result = await rmNoteService.history(ITEM, { page: 2, take: 20, month: 11, year: 2026 });

        expect(result).toEqual(page);
        expect(apiFetchMock.mock.calls).toEqual([
            [`/forecast/rm/notes/${ITEM}/history`, { searchParams: { page: 2, take: 20, month: 11, year: 2026 } }],
        ]);
    });
});
