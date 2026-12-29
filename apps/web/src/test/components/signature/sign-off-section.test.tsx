/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SignOffSection } from "@/components/signature/sign-off-section";
import { releasedView, submittedAllApprovedView, unsignedView, validView } from "./fixtures";

vi.mock("@/features/me/signature/use.signature", () => ({
    useSignature: vi.fn(),
    useSignatureImageRetry: () => ({ imageFailed: false, onImageError: vi.fn(), resetImageRetry: vi.fn() }),
}));

afterEach(() => cleanup());

describe("SignOffSection read-only view (BR12, D15)", () => {
    it.each([
        ["DRAFT", unsignedView],
        ["DIAJUKAN", validView],
        ["DIAJUKAN with all WOs approved", submittedAllApprovedView],
        ["DIRILIS", releasedView],
    ] as const)("%s shows the boxes and no sign, revoke, or approver control", (_name, view) => {
        render(<SignOffSection view={view} isLoading={false} isError={false} onReload={vi.fn()} />);

        expect(screen.getAllByText(/Oleh$/).map((node) => node.textContent)).toEqual(["Dibuat Oleh", "Diketahui Oleh", "Disetujui Oleh"]);
        expect(screen.queryByRole("button")).toBeNull();
    });

    it("reads the view again from the error Alert", () => {
        const onReload = vi.fn();
        render(<SignOffSection view={undefined} isLoading={false} isError onReload={onReload} />);

        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));

        expect(onReload).toHaveBeenCalledTimes(1);
    });
});
