/** @vitest-environment jsdom */
// PU2 T46 (ui.md U8, U10; BR8, BR18; AC10, AC28): the Gabungkan confirmation dialog. It only shows what the page gives it.
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MergeConfirmDialog } from "@/features/purchase/po/merge/components/merge-confirm-dialog";

type Props = Parameters<typeof MergeConfirmDialog>[0];
const handlers = () => ({ onOpenChange: vi.fn(), onConfirm: vi.fn(), onResend: vi.fn(), onCheckData: vi.fn(), onDiscard: vi.fn(() => true) });
const base = (overrides: Partial<Props> = {}): Props => ({
    open: true, mainLabel: "DPO-001", removedLabels: ["DPO-002", "DPO-003"], saving: false, uncertain: false, uncertainText: "", canResend: false, ...handlers(), ...overrides,
});
const renderDialog = (overrides: Partial<Props> = {}) => {
    const props = base(overrides);
    render(<MergeConfirmDialog {...props} />);
    return props;
};
afterEach(() => cleanup());

describe("AC10 the title and the text", () => {
    test("names the count, the main draft, and every removed draft", () => {
        renderDialog();
        expect(screen.getByRole("heading", { name: "Gabungkan 3 draft ke DPO-001?" })).toBeTruthy();
        expect(screen.getByText('DPO-002 dan DPO-003 dihapus dan tercatat di Draft Logs dengan catatan "Digabung ke DPO-001". Semua baris pindah ke DPO-001.')).toBeTruthy();
    });

    test("a list of three removed drafts uses commas and a last dan", () => {
        renderDialog({ removedLabels: ["DPO-002", "DPO-003", "DPO-004"] });
        expect(screen.getByRole("heading", { name: "Gabungkan 4 draft ke DPO-001?" })).toBeTruthy();
        expect(screen.getByText(/^DPO-002, DPO-003, dan DPO-004 dihapus/)).toBeTruthy();
    });

    test("Gabungkan calls the confirm, and Batal closes", () => {
        const props = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: "Gabungkan" }));
        expect(props.onConfirm).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(props.onOpenChange).toHaveBeenCalledWith(false);
    });
});

describe("the busy state (ui.md States)", () => {
    test("shows Menggabungkan... on a disabled button and does not close", () => {
        const props = renderDialog({ saving: true });
        const busy = screen.getByRole("button", { name: "Menggabungkan..." }) as HTMLButtonElement;
        expect(busy.disabled).toBe(true);
        expect((screen.getByRole("button", { name: "Batal" }) as HTMLButtonElement).disabled).toBe(true);
        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
        expect(props.onOpenChange).not.toHaveBeenCalled();
    });
});

describe("AC28 the lost answer (DS-M07)", () => {
    test("shows the strip with Periksa Data and Kirim Ulang, and hides Gabungkan", () => {
        const props = renderDialog({ uncertain: true, canResend: true, uncertainText: "Server belum memberi jawaban yang dapat dibaca." });
        expect(screen.getByText("Status penyimpanan belum pasti")).toBeTruthy();
        expect(screen.getByText("Server belum memberi jawaban yang dapat dibaca.")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Gabungkan" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        expect(props.onResend).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
        expect(props.onCheckData).toHaveBeenCalledTimes(1);
    });

    test("without a resend (access ended) there is no Kirim Ulang", () => {
        renderDialog({ uncertain: true, canResend: false });
        expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
    });

    test("a running resend shows Menggabungkan... and disables the actions", () => {
        renderDialog({ uncertain: true, canResend: true, saving: true });
        expect((screen.getByRole("button", { name: "Menggabungkan..." }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("button", { name: "Periksa Data" }) as HTMLButtonElement).disabled).toBe(true);
    });

    test("Tutup asks first, and only the confirmation drops the attempt and closes", () => {
        const props = renderDialog({ uncertain: true, canResend: true });
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        expect(props.onDiscard).not.toHaveBeenCalled();
        expect(screen.getByText("Tutup tanpa memastikan status?")).toBeTruthy();
        fireEvent.click(screen.getAllByRole("button", { name: "Tutup" }).at(-1)!);
        expect(props.onDiscard).toHaveBeenCalledTimes(1);
        expect(props.onOpenChange).toHaveBeenCalledWith(false);
    });
});
