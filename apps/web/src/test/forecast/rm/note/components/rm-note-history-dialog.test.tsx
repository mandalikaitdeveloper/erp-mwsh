// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

// UI of docs/modules/forecast/rm-notes/ui.md → Dialog "Riwayat Catatan". Plan T7.
const historyState = vi.hoisted(() => ({ calls: [] as Array<{ itemId: string; query: Record<string, unknown>; enabled: boolean }>, result: {} as Record<string, unknown> }));
vi.mock("@/features/forecast/rm/note/use.rm-note", () => ({
    useRmNoteHistory: (itemId: string, query: Record<string, unknown>, enabled: boolean) => {
        historyState.calls.push({ itemId, query, enabled });
        return historyState.result;
    },
}));

import { RmNoteHistoryDialog } from "@/features/forecast/rm/note/components/rm-note-history-dialog";

const at = "2026-11-11T07:00:00.000Z";
const items = [
    { id: "3", month: 11, year: 2026, text_before: "Order normal", text_after: "Supplier libur", version_after: 2, changed_by: "planner@test.local", changed_at: new Date(at) },
    { id: "2", month: 10, year: 2026, text_before: null, text_after: "Stok aman", version_after: 1, changed_by: "planner@test.local", changed_at: new Date(at) },
    { id: "1", month: 9, year: 2026, text_before: "Cek MOQ", text_after: null, version_after: 0, changed_by: "admin@test.local", changed_at: new Date(at) },
];
const props = { itemId: "11111111-1111-4111-8111-111111111111", sku: "RM-001", name: "Alkohol", period: { month: 11, year: 2026 }, onOpenChange: () => undefined };

beforeEach(() => {
    historyState.calls = [];
    historyState.result = { data: { items, total: 25, page: 1, take: 20, query: {} }, isLoading: false, isError: false, isFetching: false };
});
afterEach(cleanup);

describe("RmNoteHistoryDialog", () => {
    test("lists revisions with period, actor, and the action label", () => {
        render(<RmNoteHistoryDialog {...props} open />);

        expect(screen.getByText("Riwayat Catatan — Alkohol")).toBeTruthy();
        expect(screen.getByText("SKU RM-001")).toBeTruthy();
        expect(screen.getByText("Diubah")).toBeTruthy();
        expect(screen.getByText("Dibuat")).toBeTruthy();
        expect(screen.getByText("Dihapus")).toBeTruthy();
        expect(screen.getByText("Sebelum: Order normal")).toBeTruthy();
        expect(screen.getByText("Sesudah: Supplier libur")).toBeTruthy();
        expect(screen.getByText("Sebelum: Cek MOQ")).toBeTruthy();
        expect(screen.getByText("Okt 2026")).toBeTruthy();
    });

    test("loads all periods, page 1, take 20, and only while open", () => {
        render(<RmNoteHistoryDialog {...props} open />);

        expect(historyState.calls.at(-1)).toEqual({ itemId: "11111111-1111-4111-8111-111111111111", query: { page: 1, take: 20 }, enabled: true });
        cleanup();
        render(<RmNoteHistoryDialog {...props} open={false} />);
        expect(historyState.calls.at(-1)?.enabled).toBe(false);
    });

    test("pages with Berikutnya; Sebelumnya is disabled on page 1", () => {
        render(<RmNoteHistoryDialog {...props} open />);

        expect((screen.getByRole("button", { name: "Sebelumnya" }) as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByText("Halaman 1 dari 2")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Berikutnya" }));

        expect(historyState.calls.at(-1)?.query).toEqual({ page: 2, take: 20 });
    });

    test("shows the empty, loading, and error states", () => {
        historyState.result = { data: { items: [], total: 0, page: 1, take: 20, query: {} }, isLoading: false, isError: false, isFetching: false };
        render(<RmNoteHistoryDialog {...props} open />);
        expect(screen.getByText("Belum ada catatan untuk item ini.")).toBeTruthy();
        cleanup();

        historyState.result = { data: undefined, isLoading: true, isError: false, isFetching: true };
        render(<RmNoteHistoryDialog {...props} open />);
        expect(screen.getByText("Memuat riwayat…")).toBeTruthy();
        cleanup();

        historyState.result = { data: undefined, isLoading: false, isError: true, isFetching: false };
        render(<RmNoteHistoryDialog {...props} open />);
        expect(screen.getByRole("alert").textContent).toBe("Gagal memuat riwayat catatan. Tutup dialog lalu coba lagi.");
    });

    test("renders revision text as text, never as HTML", () => {
        historyState.result = { data: { items: [{ ...items[1], text_after: "<img src=x onerror=alert(1)>" }], total: 1, page: 1, take: 20, query: {} }, isLoading: false, isError: false, isFetching: false };

        const { baseElement } = render(<RmNoteHistoryDialog {...props} open />);

        expect(baseElement.querySelector("img")).toBeNull();
    });
});
