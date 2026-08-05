/** @vitest-environment jsdom */
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, test, vi, beforeEach } from "vitest";

const mutationState = vi.hoisted((): {
    mutate: ReturnType<typeof vi.fn>;
    isPending: boolean;
} => ({
    mutate: vi.fn(),
    isPending: false,
}));

vi.mock("@/features/forecast/settings/use.settings", () => ({
    useActionClearHistory: () => mutationState,
}));

import { ClearHistoryDialog } from "@/features/forecast/settings/components/clear-history-dialog";

describe("ClearHistoryDialog", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mutationState.isPending = false;
    });

    test("defaults to olderThan mode with a visible days input", () => {
        render(<ClearHistoryDialog open onOpenChange={vi.fn()} />);
        expect(screen.getByLabelText("Jumlah Hari")).toBeTruthy();
    });

    test("submitting olderThan mode calls mutate with mode/days", () => {
        render(<ClearHistoryDialog open onOpenChange={vi.fn()} />);
        fireEvent.change(screen.getByLabelText("Jumlah Hari"), { target: { value: "45" } });
        fireEvent.click(screen.getByRole("button", { name: /hapus riwayat/i }));
        expect(mutationState.mutate).toHaveBeenCalledWith(
            { mode: "olderThan", days: 45 },
            expect.objectContaining({ onSuccess: expect.any(Function) }),
        );
    });

    test("switching to 'Semua Riwayat' hides the days input and submits mode: all", () => {
        render(<ClearHistoryDialog open onOpenChange={vi.fn()} />);
        fireEvent.click(screen.getByRole("button", { name: "Semua Riwayat" }));
        expect(screen.queryByLabelText("Jumlah Hari")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: /hapus riwayat/i }));
        expect(mutationState.mutate).toHaveBeenCalledWith(
            { mode: "all" },
            expect.objectContaining({ onSuccess: expect.any(Function) }),
        );
    });

    test("disables the confirm button for an invalid day count", () => {
        render(<ClearHistoryDialog open onOpenChange={vi.fn()} />);
        fireEvent.change(screen.getByLabelText("Jumlah Hari"), { target: { value: "0" } });
        expect(screen.getByRole("button", { name: /hapus riwayat/i })).toHaveProperty("disabled", true);
    });

    test("cancel calls onOpenChange(false) without mutating", () => {
        const onOpenChange = vi.fn();
        render(<ClearHistoryDialog open onOpenChange={onOpenChange} />);
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(onOpenChange).toHaveBeenCalledWith(false);
        expect(mutationState.mutate).not.toHaveBeenCalled();
    });

    test("disables the confirm button while pending", () => {
        mutationState.isPending = true;
        render(<ClearHistoryDialog open onOpenChange={vi.fn()} />);
        expect(screen.getByRole("button", { name: /menghapus/i })).toHaveProperty("disabled", true);
    });
});