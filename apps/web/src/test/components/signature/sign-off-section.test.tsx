/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiClientError } from "@/lib/api";
import { SignOffSection } from "@/components/signature/sign-off-section";
import { FINGERPRINT, releasedView, submittedAllApprovedView, unsignedView, validView } from "./fixtures";

const mocks = vi.hoisted(() => ({ useSignature: vi.fn(), retry: vi.fn() }));
vi.mock("@/features/me/signature/use.signature", () => ({
    useSignature: mocks.useSignature,
    useSignatureImageRetry: () => ({ imageFailed: false, onImageError: mocks.retry, resetImageRetry: vi.fn() }),
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ to, children }: { to: string; children: React.ReactNode }) => <a href={to}>{children}</a>,
}));

const ownSignature = { id: "sig-1", url: "https://files.example.com/own.png" };

function setup(over: Partial<React.ComponentProps<typeof SignOffSection>> = {}) {
    const props: React.ComponentProps<typeof SignOffSection> = {
        view: unsignedView,
        isLoading: false,
        isError: false,
        isRefreshing: false,
        onReload: vi.fn(),
        canSign: true,
        unitLabel: "Rekomendasi FFO November 2026",
        onSign: vi.fn().mockResolvedValue(undefined),
        signPending: false,
        signError: null,
        onResetSign: vi.fn(),
        onRevoke: vi.fn().mockResolvedValue(undefined),
        revokePending: false,
        approver: {
            canApprove: false,
            onSign: vi.fn().mockResolvedValue(undefined),
            signPending: false,
            signError: null,
            onResetSign: vi.fn(),
            onRevoke: vi.fn().mockResolvedValue(undefined),
            revokePending: false,
        },
        ...over,
    };
    render(<SignOffSection {...props} />);
    return props;
}

afterEach(() => {
    cleanup();
    vi.resetAllMocks();
});

describe("SignOffSection sign dialog", () => {
    it("previews the own signature and signs with the fingerprint of the last view", async () => {
        mocks.useSignature.mockReturnValue({ data: ownSignature, isLoading: false, isError: false, refetch: vi.fn() });
        const props = setup();

        fireEvent.click(screen.getByRole("button", { name: "Tandatangani" }));
        expect((await screen.findByRole("img", { name: "Tanda tangan Anda" })).getAttribute("src")).toBe(ownSignature.url);
        expect(screen.getByRole("heading", { name: "Tandatangani Rekomendasi FFO November 2026?" })).toBeTruthy();
        fireEvent.click(screen.getAllByRole("button", { name: "Tandatangani" }).at(-1) as HTMLElement);

        await waitFor(() => expect(props.onSign).toHaveBeenCalledWith(FINGERPRINT));
    });

    it("warns without a signature and links to the profile", async () => {
        mocks.useSignature.mockReturnValue({ data: null, isLoading: false, isError: false, refetch: vi.fn() });
        setup();

        fireEvent.click(screen.getByRole("button", { name: "Tandatangani" }));

        expect((await screen.findByRole("alert")).textContent).toContain("Anda belum punya TTD. Hanya nama dan waktu yang tersimpan.");
        expect(screen.getByRole("link", { name: "Unggah di Profil" }).getAttribute("href")).toBe("/me");
    });

    it("keeps the dialog open on a stale conflict with the Alert and a reload button", async () => {
        mocks.useSignature.mockReturnValue({ data: null, isLoading: false, isError: false, refetch: vi.fn() });
        const stale = new ApiClientError(409, "stale", { code: "SIGN_OFF_STALE" });
        const props = setup({ onSign: vi.fn().mockRejectedValue(stale), signError: stale });

        fireEvent.click(screen.getByRole("button", { name: "Tandatangani" }));
        fireEvent.click((await screen.findAllByRole("button", { name: "Tandatangani" })).at(-1) as HTMLElement);

        expect(await screen.findByText("Isi rekomendasi berubah. Muat ulang, lalu tanda tangani lagi.")).toBeTruthy();
        expect(screen.getByRole("heading", { name: "Tandatangani Rekomendasi FFO November 2026?" })).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));

        expect(props.onResetSign).toHaveBeenCalledTimes(1);
        expect(props.onReload).toHaveBeenCalledTimes(1);
    });

    it("blocks the confirm while the view refreshes", async () => {
        mocks.useSignature.mockReturnValue({ data: null, isLoading: false, isError: false, refetch: vi.fn() });
        setup({ isRefreshing: true });

        fireEvent.click(screen.getByRole("button", { name: "Tandatangani" }));
        const confirm = (await screen.findAllByRole("button", { name: /Tandatangani|Memproses/ })).at(-1) as HTMLButtonElement;

        expect(confirm.disabled).toBe(true);
    });
});

describe("SignOffSection revoke dialog", () => {
    it("names the signer, confirms with a destructive button, and revokes", async () => {
        const props = setup({ view: validView });

        fireEvent.click(screen.getByRole("button", { name: "Batalkan tanda tangan" }));
        expect(await screen.findByText("Tanda tangan Nama A tidak lagi tampil di layar dan print.")).toBeTruthy();
        expect(screen.getByRole("heading", { name: "Batalkan tanda tangan Rekomendasi FFO November 2026?" })).toBeTruthy();
        fireEvent.click(screen.getAllByRole("button", { name: "Batalkan tanda tangan" }).at(-1) as HTMLElement);

        await waitFor(() => expect(props.onRevoke).toHaveBeenCalledTimes(1));
    });
});

describe("SignOffSection approver dialogs (AC43, AC45)", () => {
    const approverProps = (over: Partial<React.ComponentProps<typeof SignOffSection>["approver"]> = {}) => ({
        canApprove: true,
        onSign: vi.fn().mockResolvedValue(undefined),
        signPending: false,
        signError: null,
        onResetSign: vi.fn(),
        onRevoke: vi.fn().mockResolvedValue(undefined),
        revokePending: false,
        ...over,
    });

    it("signs as Diketahui with the maker fingerprint of the last view", async () => {
        mocks.useSignature.mockReturnValue({ data: ownSignature, isLoading: false, isError: false, refetch: vi.fn() });
        const approver = approverProps();
        const props = setup({ view: submittedAllApprovedView, canSign: false, approver });

        fireEvent.click(screen.getByRole("button", { name: "Tandatangani (Diketahui)" }));
        expect(await screen.findByRole("heading", { name: "Tandatangani Rekomendasi FFO November 2026? sebagai Diketahui" })).toBeTruthy();
        fireEvent.click(screen.getAllByRole("button", { name: "Tandatangani" }).at(-1) as HTMLElement);

        await waitFor(() => expect(approver.onSign).toHaveBeenCalledWith(submittedAllApprovedView.fingerprint));
        expect(props.onSign).not.toHaveBeenCalled();
    });

    it("keeps the approver dialog open on a stale conflict with the reload Alert", async () => {
        mocks.useSignature.mockReturnValue({ data: null, isLoading: false, isError: false, refetch: vi.fn() });
        const stale = new ApiClientError(409, "stale", { code: "SIGN_OFF_STALE" });
        const approver = approverProps({ onSign: vi.fn().mockRejectedValue(stale), signError: stale });
        const props = setup({ view: submittedAllApprovedView, canSign: false, approver });

        fireEvent.click(screen.getByRole("button", { name: "Tandatangani (Diketahui)" }));
        fireEvent.click((await screen.findAllByRole("button", { name: "Tandatangani" })).at(-1) as HTMLElement);

        expect(await screen.findByText("Isi rekomendasi berubah. Muat ulang, lalu tanda tangani lagi.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));

        expect(approver.onResetSign).toHaveBeenCalledTimes(1);
        expect(props.onReload).toHaveBeenCalledTimes(1);
    });

    it("revokes the approver sign-off from the released unit", async () => {
        const approver = approverProps();
        setup({ view: releasedView, canSign: false, approver });

        fireEvent.click(screen.getByRole("button", { name: "Batalkan tanda tangan" }));
        expect(await screen.findByText("Tanda tangan Nama E tidak lagi tampil di layar dan print.")).toBeTruthy();
        fireEvent.click(screen.getAllByRole("button", { name: "Batalkan tanda tangan" }).at(-1) as HTMLElement);

        await waitFor(() => expect(approver.onRevoke).toHaveBeenCalledTimes(1));
    });
});
