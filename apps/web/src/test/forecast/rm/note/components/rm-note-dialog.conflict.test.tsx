// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getDefaultStore } from "jotai";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";

// AC21 (S3b-1 T19): the real hook runs; a 409 from the item note endpoint shows the reload message.
const save = vi.hoisted(() => vi.fn());
vi.mock("@/features/forecast/rm/note/rm-note.service", () => ({ save, history: vi.fn() }));

import { RmNoteDialog } from "@/features/forecast/rm/note/components/rm-note-dialog";

const ITEM_ID = "11111111-1111-4111-8111-111111111111";
const note = { text: "Order normal", version: 1, updated_by: "planner@test.local", updated_at: new Date("2026-11-11T07:00:00Z") };

beforeEach(() => {
    save.mockReset();
    getDefaultStore().set(errorAtom, { message: "", details: [] });
});
afterEach(cleanup);

describe("RmNoteDialog conflict", () => {
    test("AC21: saves with the item_id and shows the reload message on a 409; the dialog stays open", async () => {
        save.mockRejectedValueOnce(new ApiClientError(409, "Versi catatan berubah"));
        const onOpenChange = vi.fn();
        render(
            <QueryClientProvider client={new QueryClient()}>
                <RmNoteDialog open onOpenChange={onOpenChange} itemId={ITEM_ID} sku="RM-001" name="Alkohol" period={{ month: 1, year: 2027 }} note={note} />
            </QueryClientProvider>,
        );

        fireEvent.change(screen.getByLabelText("Catatan"), { target: { value: "Teks saya" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(getDefaultStore().get(errorAtom).message).toBe("Catatan sudah diubah pengguna lain. Data dimuat ulang."));
        expect(save).toHaveBeenCalledWith(ITEM_ID, { month: 1, year: 2027, text: "Teks saya", version: 1 });
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });
});
