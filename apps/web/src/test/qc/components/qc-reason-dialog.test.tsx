/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QCReasonDialog } from "@/features/qc/components/qc-reason-dialog";
import { ApiClientError } from "@/lib/api";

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
                title="Balik Dokumen"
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

const props = { title: "Balik Pengeluaran", description: "Barang kembali ke saldo QC.", confirmLabel: "Balik Pengeluaran", destructive: true };
const field = () => screen.getByRole<HTMLTextAreaElement>("textbox");

describe("QCReasonDialog without recovery (the default of its other callers)", () => {
    it("starts with an empty reason on each open, and closes after the action", async () => {
        const onOpenChange = vi.fn();
        const onSubmit = vi.fn(async () => undefined);
        const view = render(<QCReasonDialog open onOpenChange={onOpenChange} {...props} onSubmit={onSubmit} />);
        fireEvent.change(field(), { target: { value: "Salah input" } });
        view.rerender(<QCReasonDialog open={false} onOpenChange={onOpenChange} {...props} onSubmit={onSubmit} />);
        view.rerender(<QCReasonDialog open onOpenChange={onOpenChange} {...props} onSubmit={onSubmit} />);
        expect(field().value).toBe("");

        fireEvent.change(field(), { target: { value: "Salah input" } });
        fireEvent.click(screen.getByRole("button", { name: "Balik Pengeluaran" }));
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(onSubmit).toHaveBeenCalledWith("Salah input");
    });

    it("keeps the dialog open with the message of a refusal", async () => {
        const onOpenChange = vi.fn();
        const onSubmit = vi.fn(async () => { throw new ApiClientError(409, "Data sudah berubah. Muat ulang.", { code: "STALE_VERSION" }); });
        render(<QCReasonDialog open onOpenChange={onOpenChange} {...props} onSubmit={onSubmit} />);
        fireEvent.change(field(), { target: { value: "Salah input" } });
        fireEvent.click(screen.getByRole("button", { name: "Balik Pengeluaran" }));
        expect(await screen.findByText("Data sudah berubah. Muat ulang.")).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalled();
        expect(field().closest("fieldset")?.disabled).toBe(false);
    });
});

describe("QCReasonDialog with recovery (special-test N9, DS-M07)", () => {
    const blocked = { sent: false as const, reason: "blocked" as const };
    // A page-owned attempt whose answer was lost, with the reason it was sent with.
    const recovery = (reason: string) => ({
        command: {
            attempt: { payload: { reason } }, isSaving: false, canResend: true, error: null, firstSendFailure: null, postReplayRejection: null,
            acknowledge: () => false, resend: vi.fn(async () => blocked), discard: vi.fn(() => false),
        },
        uncertain: true, check: vi.fn(async () => undefined), subject: "pembalikan", submit: vi.fn(async () => blocked),
    });

    it("shows the kept reason read-only on each open, and offers Kirim Ulang in place of the action", () => {
        const kept = recovery("Uji diulang dengan sampel baru");
        const view = render(<QCReasonDialog open onOpenChange={vi.fn()} {...props} recovery={kept} />);
        expect(field().value).toBe("Uji diulang dengan sampel baru");
        expect(field().closest("fieldset")?.disabled).toBe(true);
        expect(screen.getByText("Status penyimpanan belum pasti")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Balik Pengeluaran" })).toBeNull();

        view.rerender(<QCReasonDialog open={false} onOpenChange={vi.fn()} {...props} recovery={kept} />);
        view.rerender(<QCReasonDialog open onOpenChange={vi.fn()} {...props} recovery={kept} />);
        expect(field().value).toBe("Uji diulang dengan sampel baru");
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        expect(kept.command.resend).toHaveBeenCalledTimes(1);
        expect(kept.submit).not.toHaveBeenCalled();
    });

    it("F5 a late success of a send from an earlier open does not close the dialog that opened after it", async () => {
        let answer: (result: { sent: true; response: unknown }) => void = () => undefined;
        const fresh = {
            command: {
                attempt: null, isSaving: false, canResend: false, error: null, firstSendFailure: null, postReplayRejection: null,
                acknowledge: () => false, resend: vi.fn(async () => blocked), discard: vi.fn(() => true),
            },
            uncertain: false, check: vi.fn(async () => undefined), subject: "pembalikan",
            submit: vi.fn(() => new Promise<{ sent: true; response: unknown }>((resolve) => { answer = resolve; })),
        };
        const onOpenChange = vi.fn();
        const view = render(<QCReasonDialog open onOpenChange={onOpenChange} {...props} recovery={fresh} />);
        fireEvent.change(field(), { target: { value: "Uji diulang" } });
        fireEvent.click(screen.getByRole("button", { name: "Balik Pengeluaran" }));
        await waitFor(() => expect(fresh.submit).toHaveBeenCalledTimes(1));
        view.rerender(<QCReasonDialog open={false} onOpenChange={onOpenChange} {...props} recovery={fresh} />);
        view.rerender(<QCReasonDialog open onOpenChange={onOpenChange} {...props} recovery={fresh} />);

        answer({ sent: true, response: null });
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });
});

describe("QCReasonDialog focus after a refused save (DS-O04)", () => {
    const save = () => {
        const button = screen.getByRole("button", { name: "Balik Pengeluaran" });
        button.focus();
        fireEvent.click(button);
    };

    it("an empty reason, then the open confirmation, gets the focus", async () => {
        render(<QCReasonDialog open onOpenChange={vi.fn()} {...props} confirmation="Barang sudah kembali" onSubmit={vi.fn()} />);
        save();
        await waitFor(() => expect(document.activeElement).toBe(field()));
        fireEvent.change(field(), { target: { value: "Salah input" } });
        save();
        await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("checkbox")));
    });

    it("a refusal of the server without a field focuses the message", async () => {
        const onSubmit = vi.fn(async () => { throw new ApiClientError(409, "Data sudah berubah. Muat ulang.", { code: "STALE_VERSION" }); });
        render(<QCReasonDialog open onOpenChange={vi.fn()} {...props} onSubmit={onSubmit} />);
        fireEvent.change(field(), { target: { value: "Salah input" } });
        save();
        const message = await screen.findByText("Data sudah berubah. Muat ulang.");
        await waitFor(() => expect(document.activeElement).toBe(message.closest("[data-form-error]")));
    });
});
