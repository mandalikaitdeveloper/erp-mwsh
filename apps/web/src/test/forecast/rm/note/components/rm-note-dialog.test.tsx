// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiClientError } from "@/lib/api";
import { getDefaultStore } from "jotai";
import { errorAtom } from "@/shared/store";

// UI of docs/modules/forecast/rm-notes/ui.md → Dialog "Catatan RM". Plan T7.
const mutateAsync = vi.fn();
vi.mock("@/features/forecast/rm/note/use.rm-note", () => ({
    useFormRmNote: () => ({ mutateAsync, isPending: false }),
}));

import { RmNoteDialog } from "@/features/forecast/rm/note/components/rm-note-dialog";

const note = { text: "Order normal", version: 2, updated_by: "planner@test.local", updated_at: new Date("2026-11-11T07:00:00Z") };
const props = { itemId: "11111111-1111-4111-8111-111111111111", name: "Alkohol", sku: "RM-001", period: { month: 11, year: 2026 } };

beforeEach(() => {
    mutateAsync.mockReset();
    getDefaultStore().set(errorAtom, { message: "", details: [] });
});
afterEach(cleanup);

const textarea = () => screen.getByLabelText("Catatan") as HTMLTextAreaElement;

describe("RmNoteDialog", () => {
    test("shows the RM, the period, the current text, the counter, and the last change", () => {
        render(<RmNoteDialog {...props} open onOpenChange={() => undefined} note={note} />);

        expect(screen.getByText("Alkohol · Periode Nov 2026")).toBeTruthy();
        expect(screen.getByText("SKU RM-001")).toBeTruthy();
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
        expect(getDefaultStore().get(errorAtom).message).toBe("");
        mutateAsync.mockResolvedValueOnce({ ...note, text: "Teks saya", version: 4 });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(mutateAsync).toHaveBeenLastCalledWith({ month: 11, year: 2026, text: "Teks saya", version: 3 }));
    });

    test("FF06: a 422 with the backend details maps the issue to the Catatan field and keeps the dialog open", async () => {
        // The real backend body: validator.ts throws ValidationError("Validasi gagal", issues).
        mutateAsync.mockRejectedValueOnce(new ApiClientError(422, "Validasi gagal", {
            status: "error", message: "Validasi gagal", details: [{ path: ["text"], message: "Catatan maksimal 2000 karakter" }],
        }));
        const onOpenChange = vi.fn();
        render(<RmNoteDialog {...props} open onOpenChange={onOpenChange} note={note} />);

        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        expect(await screen.findByText("Catatan maksimal 2000 karakter")).toBeTruthy();
        expect(screen.queryByText("Validasi gagal")).toBeNull();
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });

    test("FF06: an error without field details goes to the error toast and keeps the dialog open", async () => {
        mutateAsync.mockRejectedValueOnce(new ApiClientError(500, "Terjadi kesalahan pada server"));
        const onOpenChange = vi.fn();
        render(<RmNoteDialog {...props} open onOpenChange={onOpenChange} note={note} />);

        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(getDefaultStore().get(errorAtom).message).toBe("Terjadi kesalahan pada server"));
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });

    test("the client schema refuses a text over 2000 characters before any request", async () => {
        render(<RmNoteDialog {...props} open onOpenChange={() => undefined} note={null} />);
        // maxLength stops typing; a paste through the DOM value can still pass it.
        fireEvent.change(textarea(), { target: { value: "x".repeat(2001) } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        expect(await screen.findByText("Catatan maksimal 2000 karakter")).toBeTruthy();
        expect(mutateAsync).not.toHaveBeenCalled();
    });

    test("Batal closes without saving", () => {
        const onOpenChange = vi.fn();
        render(<RmNoteDialog {...props} open onOpenChange={onOpenChange} note={note} />);

        fireEvent.click(screen.getByRole("button", { name: "Batal" }));

        expect(onOpenChange).toHaveBeenCalledWith(false);
        expect(mutateAsync).not.toHaveBeenCalled();
    });
});
