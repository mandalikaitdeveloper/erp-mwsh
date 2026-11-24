/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SignaturePanel } from "@/components/signature/signature-panel";
import { staleView, unsignedView, validView } from "./fixtures";

const handlers = () => ({ onRetry: vi.fn(), onSignClick: vi.fn(), onRevokeClick: vi.fn() });

afterEach(() => cleanup());

describe("SignaturePanel states", () => {
    it("VALID shows the signer, the image, the approvers, and only the revoke button", () => {
        render(<SignaturePanel view={validView} isLoading={false} isError={false} canSign {...handlers()} />);

        expect(screen.getByText("Dibuat Oleh")).toBeTruthy();
        expect(screen.getByText("Nama A")).toBeTruthy();
        expect(screen.getAllByText(/Oleh$/).map((node) => node.textContent)).toEqual(["Dibuat Oleh", "Diketahui Oleh", "Disetujui Oleh"]);
        expect(screen.getByText("Nama C")).toBeTruthy();
        expect(screen.queryByText("Nama D")).toBeNull();
        expect(screen.getByText("( Direktur / COO )")).toBeTruthy();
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
        expect(screen.getByText("( Direktur / COO )")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Tandatangani" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Batalkan tanda tangan" })).toBeNull();
    });

    it("STALE shows the stale text with no name and both buttons", () => {
        render(<SignaturePanel view={staleView} isLoading={false} isError={false} canSign {...handlers()} />);

        expect(screen.getByText("Belum ditandatangani — isi berubah setelah ditandatangani")).toBeTruthy();
        expect(screen.queryByRole("img")).toBeNull();
        expect(screen.getByRole("button", { name: "Tandatangani" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Batalkan tanda tangan" })).toBeTruthy();
    });

    it("hides both buttons without the sign permission", () => {
        render(<SignaturePanel view={staleView} isLoading={false} isError={false} canSign={false} {...handlers()} />);

        expect(screen.queryByRole("button", { name: "Tandatangani" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Batalkan tanda tangan" })).toBeNull();
    });

    it("calls the click handlers", () => {
        const h = handlers();
        render(<SignaturePanel view={staleView} isLoading={false} isError={false} canSign {...h} />);

        fireEvent.click(screen.getByRole("button", { name: "Tandatangani" }));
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
