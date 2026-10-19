/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QCReasonDialog } from "@/features/qc/components/qc-reason-dialog";

// The Radix checkbox measures its size; jsdom has no ResizeObserver.
class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);

afterEach(() => {
    vi.clearAllMocks();
});

describe("QCReasonDialog with a confirmation", () => {
    it("sends the action after the officer ticks the box that a first submit asked for", async () => {
        const onSubmit = vi.fn(async () => undefined);
        render(
            <QCReasonDialog
                open
                onOpenChange={vi.fn()}
                title="Balik Penyerahan"
                description="GOOD kembali ke lot QC asal."
                confirmLabel="Balik"
                confirmation="Barang sudah kembali secara fisik"
                onSubmit={onSubmit}
            />,
        );

        fireEvent.change(screen.getByRole("textbox"), { target: { value: "Salah gudang tujuan" } });
        fireEvent.click(screen.getByRole("button", { name: "Balik" }));
        expect((await screen.findByRole("alert")).textContent).toContain("Centang konfirmasi");
        expect(onSubmit).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole("checkbox"));
        fireEvent.click(screen.getByRole("button", { name: "Balik" }));

        await waitFor(() => expect(onSubmit).toHaveBeenCalledWith("Salah gudang tujuan"));
    });
});
