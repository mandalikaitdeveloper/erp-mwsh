// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

// UI of docs/modules/forecast/rm-notes/ui.md → Column "Catatan". Plan T7.
const permission = vi.hoisted(() => ({ adjust: true }));
vi.mock("@/features/auth/use.permissions", () => {
    const has = (key: string) => key !== "forecast:rm:adjust" || permission.adjust;
    return { usePermissions: () => ({ has, hasAny: (keys: string[]) => keys.some(has), hasAll: (keys: string[]) => keys.every(has) }) };
});
vi.mock("@/features/forecast/rm/note/components/rm-note-dialog", () => ({
    RmNoteDialog: ({ period, note }: { period: { month: number; year: number }; note: { version: number } | null }) =>
        <div data-testid="note-dialog">{`${period.month}/${period.year} v${note?.version ?? 0}`}</div>,
}));
vi.mock("@/features/forecast/rm/note/components/rm-note-history-dialog", () => ({
    RmNoteHistoryDialog: ({ period }: { period: { month: number; year: number } }) => <div data-testid="history-dialog">{`${period.month}/${period.year}`}</div>,
}));

import { RmNoteCell } from "@/features/forecast/rm/note/components/rm-note-cell";

const note = { text: "Supplier libur, order maju", version: 3, updated_by: "a@b.c", updated_at: new Date("2026-11-11T07:00:00Z") };
const base = { itemId: "11111111-1111-4111-8111-111111111111", name: "Alkohol", sku: "RM-001", period: { month: 11, year: 2026 } };

beforeEach(() => {
    permission.adjust = true;
});
afterEach(cleanup);

describe("RmNoteCell", () => {
    test("shows the note text, an edit button, and a history button", () => {
        render(<RmNoteCell {...base} note={note} />);

        expect(screen.getByText("Supplier libur, order maju")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Ubah catatan" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Riwayat catatan" })).toBeTruthy();
    });

    test("opens the read-only note on keyboard focus and keeps focus on Escape", async () => {
        const text = "Supplier libur.\nMajukan pemesanan bahan.";
        render(<RmNoteCell {...base} note={{ ...note, text }} readOnly />);

        const preview = screen.getByRole("button", { name: text });
        expect(screen.queryByRole("dialog")).toBeNull();
        act(() => preview.focus());

        const popover = await screen.findByRole("dialog", { name: "Catatan Alkohol" });
        expect(within(popover).getByText(/Supplier libur/).textContent).toBe(text);
        fireEvent.keyDown(popover, { key: "Escape" });

        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        await waitFor(() => expect(document.activeElement).toBe(preview));
    });

    test("opens one popover on hover and leaves it open on a mouse click", async () => {
        render(<><button type="button">Kontrol lain</button><RmNoteCell {...base} note={note} /></>);

        const preview = screen.getByRole("button", { name: note.text });
        const otherControl = screen.getByRole("button", { name: "Kontrol lain" });
        act(() => otherControl.focus());
        fireEvent.pointerDown(preview, { pointerType: "mouse" });
        fireEvent.click(preview, { detail: 1 });
        expect(screen.queryByRole("dialog")).toBeNull();

        fireEvent.pointerOver(preview, { pointerType: "mouse" });

        const popover = await screen.findByRole("dialog", { name: "Catatan Alkohol" });
        expect(within(popover).getByText(note.text)).toBeTruthy();
        fireEvent.pointerDown(preview, { pointerType: "mouse" });
        fireEvent.click(preview, { detail: 1 });

        expect(screen.getByRole("dialog")).toBe(popover);
        expect(screen.queryByRole("tooltip")).toBeNull();
        fireEvent.pointerOut(preview, { pointerType: "mouse" });
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        await act(async () => {});
        expect(document.activeElement).toBe(otherControl);
    });

    test.each(["touch", "pen"])("opens and dismisses the same popover with a %s tap", (pointerType) => {
        vi.useFakeTimers();
        try {
            render(<RmNoteCell {...base} note={note} />);
            const preview = screen.getByRole("button", { name: note.text });
            const event = { pointerType };

            fireEvent.pointerOver(preview, event);
            act(() => { vi.advanceTimersByTime(300); });
            expect(screen.queryByRole("dialog")).toBeNull();

            fireEvent.pointerDown(preview, event);
            fireEvent.pointerUp(preview, event);
            fireEvent.click(preview, { detail: 1 });
            fireEvent.pointerOut(preview, event);
            act(() => { vi.advanceTimersByTime(200); });

            const popover = screen.getByRole("dialog", { name: "Catatan Alkohol" });
            expect(within(popover).getByText(note.text)).toBeTruthy();
            fireEvent.pointerDown(preview, event);
            fireEvent.pointerUp(preview, event);
            fireEvent.click(preview, { detail: 1 });
            expect(screen.queryByRole("dialog")).toBeNull();
        } finally {
            vi.useRealTimers();
        }
    });

    test("shows a dash and an add button without a note", () => {
        render(<RmNoteCell {...base} note={null} />);

        expect(screen.getByText("—")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Tambah catatan" })).toBeTruthy();
    });

    test("opens the edit dialog with the read period and the note version", () => {
        render(<RmNoteCell {...base} note={note} />);

        fireEvent.click(screen.getByRole("button", { name: "Ubah catatan" }));

        expect(screen.getByTestId("note-dialog").textContent).toBe("11/2026 v3");
    });

    test("opens the history dialog for the read period", () => {
        render(<RmNoteCell {...base} note={undefined} />);

        fireEvent.click(screen.getByRole("button", { name: "Riwayat catatan" }));

        expect(screen.getByTestId("history-dialog").textContent).toBe("11/2026");
    });

    test("AC5: without forecast:rm:adjust there is no edit button; history stays", () => {
        permission.adjust = false;

        render(<RmNoteCell {...base} note={note} />);

        expect(screen.queryByRole("button", { name: "Ubah catatan" })).toBeNull();
        expect(screen.getByRole("button", { name: "Riwayat catatan" })).toBeTruthy();
    });

    test("a read-only table hides the edit button", () => {
        render(<RmNoteCell {...base} note={null} readOnly />);

        expect(screen.queryByRole("button", { name: "Tambah catatan" })).toBeNull();
        expect(screen.getByRole("button", { name: "Riwayat catatan" })).toBeTruthy();
    });

    test("renders the preview and full note as plain text", async () => {
        const { container } = render(<RmNoteCell {...base} note={{ ...note, text: "<b>x</b>" }} />);

        expect(container.querySelector("b")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "<b>x</b>" }));

        const popover = await screen.findByRole("dialog", { name: "Catatan Alkohol" });
        expect(popover.querySelector("b")).toBeNull();
        expect(within(popover).getByText("<b>x</b>")).toBeTruthy();
    });

    test("without a period shows a dash and no actions", () => {
        render(<RmNoteCell {...base} period={undefined} note={note} />);

        expect(screen.getByText("—")).toBeTruthy();
        expect(screen.queryAllByRole("button")).toHaveLength(0);
    });
});
