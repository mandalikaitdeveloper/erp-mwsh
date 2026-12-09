// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getDefaultStore } from "jotai";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";

// AC21 (S3b-1 T19): the hook module is mocked (FQ03). The hook owns the reload toast (use.rm-note.test.tsx); on a 409 the dialog sends the item version, adds no message, and stays open.
const save = vi.hoisted(() => vi.fn());
vi.mock("@/features/forecast/rm/note/use.rm-note", () => ({ useFormRmNote: () => ({ mutateAsync: save, isPending: false }) }));

import { RmNoteDialog } from "@/features/forecast/rm/note/components/rm-note-dialog";

const ITEM_ID = "11111111-1111-4111-8111-111111111111";
const note = { text: "Order normal", version: 1, updated_by: "planner@test.local", updated_at: new Date("2026-11-11T07:00:00Z") };

beforeEach(() => {
    save.mockReset();
    getDefaultStore().set(errorAtom, { message: "", details: [] });
});
afterEach(cleanup);

describe("RmNoteDialog conflict", () => {
    test("AC21: saves the note with its version and stays open on a 409 without a second message", async () => {
        save.mockRejectedValueOnce(new ApiClientError(409, "Versi catatan berubah"));
        const onOpenChange = vi.fn();
        render(
            <QueryClientProvider client={new QueryClient()}>
                <RmNoteDialog open onOpenChange={onOpenChange} itemId={ITEM_ID} sku="RM-001" name="Alkohol" period={{ month: 1, year: 2027 }} note={note} />
            </QueryClientProvider>,
        );

        fireEvent.change(screen.getByLabelText("Catatan"), { target: { value: "Teks saya" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
        expect(getDefaultStore().get(errorAtom).message).toBe("");
        expect(save).toHaveBeenCalledWith({ month: 1, year: 2027, text: "Teks saya", version: 1 });
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });
});
