/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { PERIOD } from "./discontinue.fixtures";

const mocks = vi.hoisted(() => ({
    view: { data: undefined as unknown, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() },
    sign: { mutateAsync: vi.fn(), isPending: false, error: null as unknown, reset: vi.fn() },
    revoke: { mutateAsync: vi.fn(), isPending: false },
    approverSign: { mutateAsync: vi.fn(), isPending: false, error: null as unknown, reset: vi.fn() },
    approverRevoke: { mutateAsync: vi.fn(), isPending: false },
    has: vi.fn(),
    hasAny: vi.fn(),
    // T91: a test that sets `real` runs the real action hooks over a mocked apiFetch, to test their own onError path (L294).
    real: false,
    toastError: vi.fn(),
}));
vi.mock("@/features/forecast/discontinue/sign-off/use.sign-off", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/features/forecast/discontinue/sign-off/use.sign-off")>();
    return {
        useDiscontinueSignOff: () => mocks.view,
        useActionDiscontinueSignOff: () => (mocks.real ? actual.useActionDiscontinueSignOff() : mocks.sign),
        useActionDiscontinueRevokeSignOff: () => (mocks.real ? actual.useActionDiscontinueRevokeSignOff() : mocks.revoke),
        useActionDiscontinueApproverSignOff: () => (mocks.real ? actual.useActionDiscontinueApproverSignOff() : mocks.approverSign),
        useActionDiscontinueApproverRevokeSignOff: () => (mocks.real ? actual.useActionDiscontinueApproverRevokeSignOff() : mocks.approverRevoke),
    };
});
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));
vi.mock("sonner", async (importOriginal) => {
    const actual = await importOriginal<typeof import("sonner")>();
    return { ...actual, toast: Object.assign(actual.toast, { error: mocks.toastError }) };
});
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: mocks.has, hasAny: mocks.hasAny }) }));
vi.mock("@/features/me/signature/use.signature", () => ({
    useSignature: () => ({ data: null, isLoading: false, isError: false, refetch: vi.fn() }),
    useSignatureImageRetry: () => ({ imageFailed: false, onImageError: vi.fn(), resetImageRetry: vi.fn() }),
}));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a href="/me">{children}</a> }));
import { getDefaultStore } from "jotai";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiClientError, apiFetch } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { ErrorToastProvider } from "@/components/providers/error";
import { MaterialSignOff } from "@/features/forecast/discontinue/components/material-sign-off";
import { WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";

const FINGERPRINT = "3".repeat(64);
const stale: ResponseSignOffDTO = { status: "STALE", fingerprint: FINGERPRINT, signer_name: null, signer_email: null, signature_url: null, signed_at: null, approvers: [], ...WORKFLOW_FIELDS };

beforeEach(() => {
    mocks.real = false;
    getDefaultStore().set(errorAtom, { message: "" });
    mocks.view.data = stale;
    mocks.has.mockReturnValue(true);
    mocks.hasAny.mockReturnValue(false);
    mocks.approverSign.mutateAsync.mockResolvedValue(undefined);
    mocks.approverRevoke.mutateAsync.mockResolvedValue(undefined);
    mocks.sign.mutateAsync.mockResolvedValue(undefined);
    mocks.revoke.mutateAsync.mockResolvedValue(undefined);
});
afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("MaterialSignOff wiring", () => {
    it("gates both buttons by forecast:rm:finalize", () => {
        mocks.has.mockReturnValue(false);
        render(<MaterialSignOff period={PERIOD} />);

        expect(mocks.has).toHaveBeenCalledWith("forecast:rm:finalize");
        expect(screen.queryByRole("button", { name: "Tandatangani" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Batalkan tanda tangan" })).toBeNull();
    });

    it("signs the month with the fingerprint of the view", async () => {
        render(<MaterialSignOff period={PERIOD} />);

        fireEvent.click(screen.getByRole("button", { name: "Tandatangani" }));
        fireEvent.click((await screen.findAllByRole("button", { name: "Tandatangani" })).at(-1) as HTMLElement);

        await waitFor(() => expect(mocks.sign.mutateAsync).toHaveBeenCalledWith({ ...PERIOD, fingerprint: FINGERPRINT }));
    });

    it("revokes the month of a submitted unit", async () => {
        mocks.view.data = { ...stale, status: "VALID", stage: "DIAJUKAN", signer_name: "Nama A", signed_at: new Date("2026-11-23T03:15:00.000Z") };
        render(<MaterialSignOff period={PERIOD} />);

        fireEvent.click(screen.getByRole("button", { name: "Batalkan tanda tangan" }));
        fireEvent.click((await screen.findAllByRole("button", { name: "Batalkan tanda tangan" })).at(-1) as HTMLElement);

        await waitFor(() => expect(mocks.revoke.mutateAsync).toHaveBeenCalledWith(PERIOD));
    });

    it("lets a holder of any candidate-approve key sign Diketahui and revoke it (A6)", async () => {
        mocks.has.mockReturnValue(false);
        mocks.hasAny.mockReturnValue(true);
        mocks.view.data = { ...stale, status: "VALID", stage: "DIAJUKAN", all_approved: true, signer_name: "Nama A", signed_at: new Date("2026-11-23T03:15:00.000Z") };
        const { unmount } = render(<MaterialSignOff period={PERIOD} />);

        expect(mocks.hasAny).toHaveBeenLastCalledWith(["purchase:po:fragrance:candidate-approve", "purchase:po:local:candidate-approve", "purchase:po:import:candidate-approve"]);
        fireEvent.click(screen.getByRole("button", { name: "Tandatangani (Diketahui)" }));
        fireEvent.click((await screen.findAllByRole("button", { name: "Tandatangani" })).at(-1) as HTMLElement);
        await waitFor(() => expect(mocks.approverSign.mutateAsync).toHaveBeenCalledWith({ ...PERIOD, fingerprint: FINGERPRINT }));
        unmount();

        mocks.view.data = { ...stale, status: "VALID", stage: "DIRILIS", all_approved: true, signer_name: "Nama A", signed_at: new Date("2026-11-23T03:15:00.000Z"), approver_sign_off: { signer_name: "Nama E", signature_url: null, signed_at: new Date("2026-11-25T03:00:00.000Z") } };
        render(<MaterialSignOff period={PERIOD} />);
        fireEvent.click(screen.getByRole("button", { name: "Batalkan tanda tangan" }));
        fireEvent.click((await screen.findAllByRole("button", { name: "Batalkan tanda tangan" })).at(-1) as HTMLElement);
        await waitFor(() => expect(mocks.approverRevoke.mutateAsync).toHaveBeenCalledWith(PERIOD));
    });
});

// T91 (BR27, FD05, R37; PN4, P4-R11-F2): the action hooks show the text through errorAtom, so the panel renders with ErrorToastProvider.
describe("MaterialSignOff answers 409 RECOMMENDATION_LEGACY_CLOSED (T91)", () => {
    const wrapper = ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
            {children}
            <ErrorToastProvider />
        </QueryClientProvider>
    );
    const TEXT = "Unit lama sudah selesai. Tidak ada aksi lagi.";

    /** The text of the sonner toast: its description is a React element that holds the message. */
    const toastText = () => {
        const options = mocks.toastError.mock.calls.at(-1)?.[1] as { description: React.ReactElement } | undefined;
        return options ? render(options.description).container.textContent : "";
    };

    it("sign: the toast shows the text and the screen sends one sign request", async () => {
        mocks.real = true;
        vi.mocked(apiFetch).mockRejectedValueOnce(new ApiClientError(409, "server text", { code: "RECOMMENDATION_LEGACY_CLOSED" }));
        render(<MaterialSignOff period={PERIOD} />, { wrapper });

        fireEvent.click(screen.getByRole("button", { name: "Tandatangani" }));
        fireEvent.click((await screen.findAllByRole("button", { name: "Tandatangani" })).at(-1) as HTMLElement);

        await waitFor(() => expect(mocks.toastError).toHaveBeenCalledTimes(1));
        expect(toastText()).toContain(TEXT);
        expect(vi.mocked(apiFetch).mock.calls.map(([path]) => path)).toEqual(["/forecast/discontinue/sign-off"]);
    });

    it("revoke: the toast shows the text and the screen sends one revoke request", async () => {
        mocks.real = true;
        mocks.view.data = { ...stale, status: "VALID", stage: "DIAJUKAN", signer_name: "Nama A", signed_at: new Date("2026-11-23T03:15:00.000Z") };
        vi.mocked(apiFetch).mockRejectedValueOnce(new ApiClientError(409, "server text", { code: "RECOMMENDATION_LEGACY_CLOSED" }));
        render(<MaterialSignOff period={PERIOD} />, { wrapper });

        fireEvent.click(screen.getByRole("button", { name: "Batalkan tanda tangan" }));
        fireEvent.click((await screen.findAllByRole("button", { name: "Batalkan tanda tangan" })).at(-1) as HTMLElement);

        await waitFor(() => expect(mocks.toastError).toHaveBeenCalledTimes(1));
        expect(toastText()).toContain(TEXT);
        expect(vi.mocked(apiFetch).mock.calls.map(([path]) => path)).toEqual(["/forecast/discontinue/sign-off/revoke"]);
    });
});
