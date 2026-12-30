/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SignaturePanel } from "@/components/signature/signature-panel";
import { approverSignOff, releasedView, staleView, submittedAllApprovedView, unsignedView, validView } from "./fixtures";

afterEach(() => cleanup());

describe("SignaturePanel read-only view (BR12, D15)", () => {
    it("DIAJUKAN shows the signer and the image and the approver caption", () => {
        render(<SignaturePanel view={validView} isLoading={false} isError={false} onRetry={vi.fn()} />);

        expect(screen.getByText("Dibuat Oleh")).toBeTruthy();
        expect(screen.getByText("Nama A")).toBeTruthy();
        expect(screen.getAllByText(/Oleh$/).map((node) => node.textContent)).toEqual(["Dibuat Oleh", "Diketahui Oleh", "Disetujui Oleh"]);
        expect(screen.queryByText("Nama C")).toBeNull();
        expect(screen.getByText("( Head Dept / Manager )")).toBeTruthy();
        expect(screen.getByText("( Direktur / CSCO )")).toBeTruthy();
        expect(screen.getByRole("img", { name: "Tanda tangan Nama A" }).getAttribute("src")).toBe("https://files.example.com/a.png");
    });

    it("VALID without an image shows the name and the time without an img", () => {
        render(<SignaturePanel view={{ ...validView, signature_url: null, approvers: [] }} isLoading={false} isError={false} onRetry={vi.fn()} />);

        expect(screen.getByText("Nama A")).toBeTruthy();
        expect(screen.queryByRole("img")).toBeNull();
    });

    it("UNSIGNED shows the unsigned text", () => {
        render(<SignaturePanel view={unsignedView} isLoading={false} isError={false} onRetry={vi.fn()} />);

        expect(screen.getByText("Belum ditandatangani")).toBeTruthy();
        expect(screen.getAllByText(/Oleh$/).map((node) => node.textContent)).toEqual(["Dibuat Oleh", "Diketahui Oleh", "Disetujui Oleh"]);
        expect(screen.getByText("( Head Dept / Manager )")).toBeTruthy();
        expect(screen.getByText("( Direktur / CSCO )")).toBeTruthy();
    });

    it("STALE shows the stale text with no name and no image", () => {
        render(<SignaturePanel view={staleView} isLoading={false} isError={false} onRetry={vi.fn()} />);

        expect(screen.getByText("Belum ditandatangani — isi berubah setelah ditandatangani")).toBeTruthy();
        expect(screen.queryByRole("img")).toBeNull();
    });

    it.each([
        ["DRAFT", unsignedView],
        ["STALE", staleView],
        ["DIAJUKAN", validView],
        ["DIAJUKAN with all WOs approved", submittedAllApprovedView],
        ["DIRILIS", releasedView],
    ] as const)("%s shows no sign, revoke, or approver control", (_name, view) => {
        render(<SignaturePanel view={view} isLoading={false} isError={false} onRetry={vi.fn()} />);

        expect(screen.queryByRole("button")).toBeNull();
    });

    it("DIRILIS shows the approver sign-off in Diketahui Oleh", () => {
        render(<SignaturePanel view={releasedView} isLoading={false} isError={false} onRetry={vi.fn()} />);

        expect(screen.getByText(approverSignOff.signer_name)).toBeTruthy();
        expect(screen.queryByText("( Head Dept / Manager )")).toBeNull();
    });

    it.each([
        [unsignedView, "Draf"],
        [validView, "Diajukan"],
        [releasedView, "Dirilis"],
    ] as const)("shows the stage pill above the boxes", (view, label) => {
        render(<SignaturePanel view={view} isLoading={false} isError={false} onRetry={vi.fn()} />);

        expect(screen.getByText(label)).toBeTruthy();
    });

    it("shows a busy skeleton while loading, with no buttons", () => {
        render(<SignaturePanel view={undefined} isLoading isError={false} onRetry={vi.fn()} />);

        expect(screen.getByLabelText("Memuat tanda tangan")).toBeTruthy();
        expect(screen.queryByRole("button")).toBeNull();
    });

    it("shows the error Alert with a retry button", () => {
        const onRetry = vi.fn();
        render(<SignaturePanel view={undefined} isLoading={false} isError onRetry={onRetry} />);

        expect(screen.getByRole("alert").textContent).toContain("Tanda tangan tidak dapat dimuat");
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));

        expect(onRetry).toHaveBeenCalledTimes(1);
    });
});

describe("SignaturePanel image failure", () => {
    it("shows the fallback when the refresh completes with the same broken URL", async () => {
        const onRetry = vi.fn().mockResolvedValue(undefined);
        const panel = (url: string, signedAt = validView.signed_at) => <SignaturePanel view={{ ...validView, signature_url: url, signed_at: signedAt }}
            isLoading={false} isError={false} onRetry={onRetry} />;
        const view = render(panel("https://files.example.com/missing.png"));
        fireEvent.error(screen.getByRole("img", { name: "Tanda tangan Nama A" }));
        expect(await screen.findByText("TTD tidak dapat dimuat")).toBeTruthy();
        expect(screen.getByText("Nama A")).toBeTruthy();
        expect(screen.queryByRole("img")).toBeNull();
        expect(onRetry).toHaveBeenCalledTimes(1);
        view.rerender(panel("https://files.example.com/renewed.png"));
        expect(screen.getByRole("img", { name: "Tanda tangan Nama A" })).toBeTruthy();
        expect(screen.queryByText("TTD tidak dapat dimuat")).toBeNull();
        view.rerender(panel("https://files.example.com/missing.png", new Date("2026-12-28T03:15:00.000Z")));
        expect(screen.getByRole("img", { name: "Tanda tangan Nama A" })).toBeTruthy();
    });

    it("refetches once on the first error, then shows the failure text on the second", () => {
        const onRetry = vi.fn();
        render(<SignaturePanel view={{ ...validView, approvers: [] }} isLoading={false} isError={false} onRetry={onRetry} />);

        fireEvent.error(screen.getByRole("img", { name: "Tanda tangan Nama A" }));
        expect(onRetry).toHaveBeenCalledTimes(1);
        expect(screen.queryByText("TTD tidak dapat dimuat")).toBeNull();

        fireEvent.error(screen.getByRole("img", { name: "Tanda tangan Nama A" }));
        expect(onRetry).toHaveBeenCalledTimes(1);
        expect(screen.getByText("TTD tidak dapat dimuat")).toBeTruthy();
        expect(screen.getByText("Nama A")).toBeTruthy();
    });

    it("does not render an image with an unsafe URL", () => {
        render(<SignaturePanel view={{ ...validView, signature_url: "javascript:alert(1)", approvers: [] }} isLoading={false} isError={false} onRetry={vi.fn()} />);

        expect(screen.queryByRole("img")).toBeNull();
        expect(screen.getByText("Nama A")).toBeTruthy();
    });
});
