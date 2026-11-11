// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiClientError } from "@/lib/api";

// UI of docs/modules/forecast/rm-notes/ui.md → Dialog "Catatan RM". Plan T7.
const mutateAsync = vi.fn();
vi.mock("@/features/forecast/rm-note/use.rm-note", () => ({
    useFormRmNote: () => ({ mutateAsync, isPending: false }),
}));

import { RmNoteDialog } from "@/features/forecast/rm-note/components/rm-note-dialog";

const note = { text: "Order normal", version: 2, updated_by: "planner@test.local", updated_at: new Date("2026-11-11T07:00:00Z") };
const props = { rmSlug: "rm-a", rmName: "Alkohol", rmCode: "RM-001", period: { month: 11, year: 2026 } };

beforeEach(() => {
    mutateAsync.mockReset();
});
afterEach(cleanup);

const textarea = () => screen.getByLabelText("Catatan") as HTMLTextAreaElement;

describe("RmNoteDialog", () => {
    test("shows the RM, the period, the current text, the counter, and the last change", () => {
        render(<RmNoteDialog {...props} open onOpenChange={() => undefined} note={note} />);

        expect(screen.getByText("Alkohol · Periode Nov 2026")).toBeTruthy();
        expect(textarea().value).toBe("Order normal");
        expect(screen.getByText("12/2000")).toBeTruthy();
        expect(screen.getByText(/Terakhir diubah oleh planner@test.local/)).toBeTruthy();
        expect(textarea().maxLength).toBe(2000);
    });

    test("saves month, year, text, and the row version, then closes", async () => {
        mutateAsync.mockResolvedValueOnce({ ...note, text: "Order maju", version: 3 });
        const onOpenChange = vi.fn();
        render(<RmNoteDialog {...props} open onOpenChange={onOpenChange} note={note} />);

        fireEvent.change(textarea(), { target: { value: "Order maju" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(mutateAsync).toHaveBeenCalledWith({ month: 11, year: 2026, text: "Order maju", version: 2 });
    });

    test("a first note sends version 0; an empty text is sent to clear", async () => {
        mutateAsync.mockResolvedValue(null);
        render(<RmNoteDialog {...props} open onOpenChange={() => undefined} note={null} />);

        expect(screen.getByText("Kosongkan untuk menghapus catatan bulan ini.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ month: 11, year: 2026, text: "", version: 0 }));
    });

    test("409: keeps the dialog open and the user's text; the next save uses the reloaded version", async () => {
        mutateAsync.mockRejectedValueOnce(new ApiClientError(409, "Catatan sudah diubah pengguna lain. Muat ulang data."));
        const onOpenChange = vi.fn();
        const { rerender } = render(<RmNoteDialog {...props} open onOpenChange={onOpenChange} note={note} />);

        fireEvent.change(textarea(), { target: { value: "Teks saya" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
        rerender(<RmNoteDialog {...props} open onOpenChange={onOpenChange} note={{ ...note, text: "Teks orang lain", version: 3 }} />);

        expect(onOpenChange).not.toHaveBeenCalledWith(false);
        expect(textarea().value).toBe("Teks saya");
        expect(screen.queryByRole("alert")).toBeNull();
        mutateAsync.mockResolvedValueOnce({ ...note, text: "Teks saya", version: 4 });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(mutateAsync).toHaveBeenLastCalledWith({ month: 11, year: 2026, text: "Teks saya", version: 3 }));
    });

    test("another error shows the message at the field and keeps the dialog open", async () => {
        mutateAsync.mockRejectedValueOnce(new ApiClientError(422, "Catatan maksimal 2000 karakter"));
        const onOpenChange = vi.fn();
        render(<RmNoteDialog {...props} open onOpenChange={onOpenChange} note={note} />);

        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        expect((await screen.findByRole("alert")).textContent).toBe("Catatan maksimal 2000 karakter");
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });

    test("Batal closes without saving", () => {
        const onOpenChange = vi.fn();
        render(<RmNoteDialog {...props} open onOpenChange={onOpenChange} note={note} />);

        fireEvent.click(screen.getByRole("button", { name: "Batal" }));

        expect(onOpenChange).toHaveBeenCalledWith(false);
        expect(mutateAsync).not.toHaveBeenCalled();
    });
});
