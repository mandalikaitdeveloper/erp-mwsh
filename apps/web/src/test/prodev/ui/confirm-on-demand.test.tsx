/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { ConfirmOnDemand, type ConfirmOnDemandHandle } from "@/features/prodev/components/projection-modal/confirm-on-demand";

function Asker({ onConfirm }: { onConfirm: () => void }) {
    const handle = useRef<ConfirmOnDemandHandle>(null);
    return (
        <>
            <button type="button" onClick={() => handle.current?.open()}>
                Minta konfirmasi
            </button>
            <ConfirmOnDemand handleRef={handle} title="Yakin?" description="Aksi ini mengganti data." onConfirm={onConfirm} />
        </>
    );
}

describe("ConfirmOnDemand", () => {
    it("returns focus to the element that asked, when the user cancels", async () => {
        render(<Asker onConfirm={vi.fn()} />);
        const asker = screen.getByRole("button", { name: "Minta konfirmasi" });
        asker.focus();

        fireEvent.click(asker);
        fireEvent.click(await screen.findByRole("button", { name: "Batal" }));

        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        await waitFor(() => expect(document.activeElement).toBe(asker));
    });

    it("returns focus to the element that asked, when the user confirms", async () => {
        const onConfirm = vi.fn();
        render(<Asker onConfirm={onConfirm} />);
        const asker = screen.getByRole("button", { name: "Minta konfirmasi" });
        asker.focus();

        fireEvent.click(asker);
        fireEvent.click(await screen.findByRole("button", { name: "Konfirmasi" }));

        await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        await waitFor(() => expect(document.activeElement).toBe(asker));
    });
});
