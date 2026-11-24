/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/features/me/signature/use.signature", () => ({
    useSignature: () => ({ data: null, isLoading: false, isError: false, refetch: vi.fn() }),
    useSignatureImageRetry: () => ({ imageFailed: false, onImageError: vi.fn(), resetImageRetry: vi.fn() }),
}));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a href="/me">{children}</a> }));

import { SignDialog } from "@/components/signature/sign-off-dialogs";

afterEach(cleanup);

const dialog = (patch: Partial<React.ComponentProps<typeof SignDialog>> = {}) => {
    const props = { open: true, onOpenChange: vi.fn(), unitLabel: "Rekomendasi FFO Desember 2026", stale: false, onReload: vi.fn(), onConfirm: vi.fn().mockResolvedValue(undefined), isPending: false, ...patch };
    render(<SignDialog {...props} />);
    return props;
};

describe("SignDialog without the unit view (FD03)", () => {
    it("disables the confirm, shows the error text, and signs nothing", () => {
        const props = dialog({ unavailable: true });

        expect((screen.getByRole("button", { name: "Tandatangani" }) as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByText("Data rekomendasi tidak dapat dimuat. Muat ulang, lalu tandatangani lagi.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Tandatangani" }));
        expect(props.onConfirm).not.toHaveBeenCalled();
    });

    it("reloads the view from the Muat ulang action", () => {
        const props = dialog({ unavailable: true });

        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));

        expect(props.onReload).toHaveBeenCalledOnce();
    });

    it("keeps the confirm enabled when the view is there", () => {
        dialog();

        expect((screen.getByRole("button", { name: "Tandatangani" }) as HTMLButtonElement).disabled).toBe(false);
        expect(screen.queryByText(/tidak dapat dimuat\. Muat ulang/)).toBeNull();
    });
});
