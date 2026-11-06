/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// reason: the screen only composes the list and the modal; their own tests cover their behavior.
vi.mock("@/features/prodev/components/list", () => ({
    ProdevProjectionList: ({ onCreate }: { onCreate?: () => void }) => (
        <button type="button" onClick={onCreate}>
            Tambah Proyeksi
        </button>
    ),
}));

vi.mock("@/features/prodev/components/projection-modal", () => ({
    ProjectionModal: ({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) =>
        open ? (
            <div role="dialog" aria-label="Proyeksi New Launching">
                <button type="button" onClick={() => onOpenChange(false)}>
                    Tutup modal
                </button>
            </div>
        ) : null,
}));

import { ProdevProjectionScreen } from "@/features/prodev/components/screen";

beforeEach(() => vi.clearAllMocks());

describe("prodev projection screen", () => {
    it("keeps the create modal closed until the list asks for it, and closes it again", () => {
        render(<ProdevProjectionScreen />);

        expect(screen.queryByRole("dialog")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Tambah Proyeksi" }));
        expect(screen.getByRole("dialog", { name: "Proyeksi New Launching" })).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Tutup modal" }));
        expect(screen.queryByRole("dialog")).toBeNull();
    });
});
