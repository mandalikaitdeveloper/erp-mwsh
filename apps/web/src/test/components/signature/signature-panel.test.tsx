/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SignaturePanel } from "@/components/signature/signature-panel";
import { approverSignOff, releasedView, staleView, submittedAllApprovedView, unsignedView, validView } from "./fixtures";

const handlers = () => ({ onRetry: vi.fn(), onSignClick: vi.fn(), onRevokeClick: vi.fn(), canApprove: false, onApproverSignClick: vi.fn(), onApproverRevokeClick: vi.fn() });

afterEach(() => cleanup());

describe("SignaturePanel states", () => {
    it("DIAJUKAN shows the signer and the image, the approver caption, and only the maker revoke button", () => {
        render(<SignaturePanel view={validView} isLoading={false} isError={false} canSign {...handlers()} />);

        expect(screen.getByText("Dibuat Oleh")).toBeTruthy();
        expect(screen.getByText("Nama A")).toBeTruthy();
        expect(screen.getAllByText(/Oleh$/).map((node) => node.textContent)).toEqual(["Dibuat Oleh", "Diketahui Oleh", "Disetujui Oleh"]);
        expect(screen.queryByText("Nama C")).toBeNull();
        expect(screen.getByText("( Head Dept / Manager )")).toBeTruthy();
        expect(screen.getByText("( Direktur / CSCO )")).toBeTruthy();
        expect(screen.getByRole("img", { name: "Tanda tangan Nama A" }).getAttribute("src")).toBe("https://files.example.com/a.png");
        expect(screen.getByRole("button", { name: "Batalkan tanda tangan" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Tandatangani" })).toBeNull();
    });

    it("VALID without an image shows the name and the time without an img", () => {
        render(<SignaturePanel view={{ ...validView, signature_url: null, approvers: [] }} isLoading={false} isError={false} canSign {...handlers()} />);

        expect(screen.getByText("Nama A")).toBeTruthy();
        expect(screen.queryByRole("img")).toBeNull();
    });

    it("UNSIGNED shows the unsigned text and only the sign button", () => {
        render(<SignaturePanel view={unsignedView} isLoading={false} isError={false} canSign {...handlers()} />);

        expect(screen.getByText("Belum ditandatangani")).toBeTruthy();
        expect(screen.getAllByText(/Oleh$/).map((node) => node.textContent)).toEqual(["Dibuat Oleh", "Diketahui Oleh", "Disetujui Oleh"]);
        expect(screen.getByText("( Head Dept / Manager )")).toBeTruthy();
        expect(screen.getByText("( Direktur / CSCO )")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Tandatangani" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Batalkan tanda tangan" })).toBeNull();
    });

    it("STALE (DRAFT) shows the stale text with no name and only the sign button", () => {
        render(<SignaturePanel view={staleView} isLoading={false} isError={false} canSign {...handlers()} />);

        expect(screen.getByText("Belum ditandatangani — isi berubah setelah ditandatangani")).toBeTruthy();
        expect(screen.queryByRole("img")).toBeNull();
        expect(screen.getByRole("button", { name: "Tandatangani" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Batalkan tanda tangan" })).toBeNull();
    });

    it("hides both buttons without the sign permission", () => {
        render(<SignaturePanel view={staleView} isLoading={false} isError={false} canSign={false} {...handlers()} />);

        expect(screen.queryByRole("button", { name: "Tandatangani" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Batalkan tanda tangan" })).toBeNull();
    });

    it("calls the maker click handlers", () => {
        const h = handlers();
        const { unmount } = render(<SignaturePanel view={staleView} isLoading={false} isError={false} canSign {...h} />);
        fireEvent.click(screen.getByRole("button", { name: "Tandatangani" }));
        unmount();
        render(<SignaturePanel view={validView} isLoading={false} isError={false} canSign {...h} />);
        fireEvent.click(screen.getByRole("button", { name: "Batalkan tanda tangan" }));

        expect(h.onSignClick).toHaveBeenCalledTimes(1);
        expect(h.onRevokeClick).toHaveBeenCalledTimes(1);
    });

    it("shows a busy skeleton while loading, with no buttons", () => {
        render(<SignaturePanel view={undefined} isLoading isError={false} canSign {...handlers()} />);

        expect(screen.getByLabelText("Memuat tanda tangan")).toBeTruthy();
        expect(screen.queryByRole("button")).toBeNull();
    });

    it("shows the error Alert with a retry button", () => {
        const h = handlers();
        render(<SignaturePanel view={undefined} isLoading={false} isError canSign {...h} />);

        expect(screen.getByRole("alert").textContent).toContain("Tanda tangan tidak dapat dimuat");
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));

        expect(h.onRetry).toHaveBeenCalledTimes(1);
    });
});

describe("SignaturePanel image failure", () => {
    it("shows the fallback when the refresh completes with the same broken URL", async () => {
        const onRetry = vi.fn().mockResolvedValue(undefined);
        const panel = (url: string, signedAt = validView.signed_at) => <SignaturePanel view={{ ...validView, signature_url: url, signed_at: signedAt }}
            isLoading={false} isError={false} canSign {...handlers()} onRetry={onRetry} />;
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
        const h = handlers();
        render(<SignaturePanel view={{ ...validView, approvers: [] }} isLoading={false} isError={false} canSign {...h} />);

        fireEvent.error(screen.getByRole("img", { name: "Tanda tangan Nama A" }));
        expect(h.onRetry).toHaveBeenCalledTimes(1);
        expect(screen.queryByText("TTD tidak dapat dimuat")).toBeNull();

        fireEvent.error(screen.getByRole("img", { name: "Tanda tangan Nama A" }));
        expect(h.onRetry).toHaveBeenCalledTimes(1);
        expect(screen.getByText("TTD tidak dapat dimuat")).toBeTruthy();
        expect(screen.getByText("Nama A")).toBeTruthy();
    });

    it("does not render an image with an unsafe URL", () => {
        render(<SignaturePanel view={{ ...validView, signature_url: "javascript:alert(1)", approvers: [] }} isLoading={false} isError={false} canSign {...handlers()} />);

        expect(screen.queryByRole("img")).toBeNull();
        expect(screen.getByText("Nama A")).toBeTruthy();
    });
});

describe("SignaturePanel stage and approver actions (AC38, AC43, AC45)", () => {
    it.each([
        [unsignedView, "Draf"],
        [validView, "Diajukan"],
        [releasedView, "Dirilis"],
    ] as const)("shows the stage pill above the boxes", (view, label) => {
        render(<SignaturePanel view={view} isLoading={false} isError={false} canSign {...handlers()} />);

        expect(screen.getByText(label)).toBeTruthy();
    });

    it("DIRILIS hides the maker revoke and shows the approver sign-off in Diketahui Oleh", () => {
        render(<SignaturePanel view={releasedView} isLoading={false} isError={false} canSign {...handlers()} />);

        expect(screen.queryByRole("button", { name: "Batalkan tanda tangan" })).toBeNull();
        expect(screen.getByText(approverSignOff.signer_name)).toBeTruthy();
        expect(screen.queryByText("( Head Dept / Manager )")).toBeNull();
    });

    it("DIAJUKAN with all WOs approved: the approver signs", () => {
        const h = { ...handlers(), canApprove: true };
        render(<SignaturePanel view={submittedAllApprovedView} isLoading={false} isError={false} canSign={false} {...h} />);

        fireEvent.click(screen.getByRole("button", { name: "Tandatangani (Diketahui)" }));

        expect(h.onApproverSignClick).toHaveBeenCalledTimes(1);
        expect(screen.queryByText("Semua WO harus disetujui dulu")).toBeNull();
    });

    it("DIAJUKAN with a WO not approved: the approver sign is disabled with the hint", () => {
        render(<SignaturePanel view={validView} isLoading={false} isError={false} canSign={false} {...handlers()} canApprove />);

        expect((screen.getByRole("button", { name: "Tandatangani (Diketahui)" }) as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByText("Semua WO harus disetujui dulu")).toBeTruthy();
    });

    it("DIRILIS: the approver revokes", () => {
        const h = { ...handlers(), canApprove: true };
        render(<SignaturePanel view={releasedView} isLoading={false} isError={false} canSign={false} {...h} />);

        fireEvent.click(screen.getByRole("button", { name: "Batalkan tanda tangan" }));

        expect(h.onApproverRevokeClick).toHaveBeenCalledTimes(1);
    });

    it("DRAFT: the approver has no button", () => {
        render(<SignaturePanel view={unsignedView} isLoading={false} isError={false} canSign={false} {...handlers()} canApprove />);

        expect(screen.queryByRole("button")).toBeNull();
    });

    it("hides the approver buttons without a mapped key", () => {
        render(<SignaturePanel view={submittedAllApprovedView} isLoading={false} isError={false} canSign={false} {...handlers()} />);

        expect(screen.queryByRole("button")).toBeNull();
    });
});
