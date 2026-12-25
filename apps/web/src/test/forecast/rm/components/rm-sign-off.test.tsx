/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";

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
vi.mock("@/features/forecast/rm/sign-off/use.sign-off", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/features/forecast/rm/sign-off/use.sign-off")>();
    return {
        useRmSignOff: () => mocks.view,
        useActionRmSignOff: () => (mocks.real ? actual.useActionRmSignOff() : mocks.sign),
        useActionRmRevokeSignOff: () => (mocks.real ? actual.useActionRmRevokeSignOff() : mocks.revoke),
        useActionRmApproverSignOff: () => (mocks.real ? actual.useActionRmApproverSignOff() : mocks.approverSign),
        useActionRmApproverRevokeSignOff: () => (mocks.real ? actual.useActionRmApproverRevokeSignOff() : mocks.approverRevoke),
    };
});
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));
vi.mock("sonner", async (importOriginal) => {
    const actual = await importOriginal<typeof import("sonner")>();
    return { ...actual, toast: Object.assign(actual.toast, { error: mocks.toastError }) };
});
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: mocks.has, hasAny: mocks.hasAny }) }));
vi.mock("@/features/me/signature/use.signature", () => ({
    useSignature: () => ({ data: { id: "s1", url: "https://files.example.com/own.png" }, isLoading: false, isError: false, refetch: vi.fn() }),
    useSignatureImageRetry: () => ({ imageFailed: false, onImageError: vi.fn(), resetImageRetry: vi.fn() }),
}));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a href="/me">{children}</a> }));
import { getDefaultStore } from "jotai";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiClientError, apiFetch } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { ErrorToastProvider } from "@/components/providers/error";
import { RmSignOff } from "@/features/forecast/rm/components/rm-sign-off";
import { WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";

const FINGERPRINT = "9".repeat(64);
const unsigned: ResponseSignOffDTO = { status: "UNSIGNED", fingerprint: FINGERPRINT, signer_name: null, signer_email: null, signature_url: null, signed_at: null, approvers: [], ...WORKFLOW_FIELDS };
const valid: ResponseSignOffDTO = { ...unsigned, stage: "DIAJUKAN", status: "VALID", signer_name: "Nama A", signer_email: "a@x.id", signed_at: new Date("2026-11-23T03:15:00.000Z") };

beforeEach(() => {
    mocks.real = false;
    getDefaultStore().set(errorAtom, { message: "" });
    mocks.view.data = unsigned;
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

describe("RmSignOff wiring", () => {
    it("gates the buttons by the forecast:rm:finalize key", () => {
        mocks.has.mockReturnValue(false);
        render(<RmSignOff group="FFO" month={11} year={2026} />);

        expect(mocks.has).toHaveBeenCalledWith("forecast:rm:finalize");
        expect(screen.queryByRole("button", { name: "Tandatangani" })).toBeNull();
        expect(screen.getByText("Belum ditandatangani")).toBeTruthy();
    });

    it("signs the group and the read month with the fingerprint of the view", async () => {
        render(<RmSignOff group="FFO" month={11} year={2026} />);

        fireEvent.click(screen.getByRole("button", { name: "Tandatangani" }));
        expect(await screen.findByRole("heading", { name: "Tandatangani Rekomendasi FFO November 2026?" })).toBeTruthy();
        fireEvent.click(screen.getAllByRole("button", { name: "Tandatangani" }).at(-1) as HTMLElement);

        await waitFor(() => expect(mocks.sign.mutateAsync).toHaveBeenCalledWith({ group: "FFO", month: 11, year: 2026, fingerprint: FINGERPRINT }));
    });

    it("revokes the unit without a fingerprint", async () => {
        mocks.view.data = valid;
        render(<RmSignOff group="FP_IMPORT" month={11} year={2026} />);

        fireEvent.click(screen.getByRole("button", { name: "Batalkan tanda tangan" }));
        fireEvent.click((await screen.findAllByRole("button", { name: "Batalkan tanda tangan" })).at(-1) as HTMLElement);

        await waitFor(() => expect(mocks.revoke.mutateAsync).toHaveBeenCalledWith({ group: "FP_IMPORT", month: 11, year: 2026 }));
    });
});

describe("RmSignOff approver wiring (AC43, AC44, AC45)", () => {
    it("asks for the candidate-approve key mapped to the group", () => {
        render(<RmSignOff group="FFO" month={11} year={2026} />);
        expect(mocks.hasAny).toHaveBeenLastCalledWith(["purchase:po:fragrance:candidate-approve"]);
        cleanup();
        render(<RmSignOff group="TESTER" month={11} year={2026} />);
        expect(mocks.hasAny).toHaveBeenLastCalledWith(["purchase:po:local:candidate-approve", "purchase:po:import:candidate-approve"]);
    });

    it("signs Diketahui for the unit with the fingerprint of the view", async () => {
        mocks.hasAny.mockReturnValue(true);
        mocks.has.mockReturnValue(false);
        mocks.view.data = { ...valid, all_approved: true };
        render(<RmSignOff group="FFO" month={11} year={2026} />);

        fireEvent.click(screen.getByRole("button", { name: "Tandatangani (Diketahui)" }));
        expect(await screen.findByRole("heading", { name: "Tandatangani Rekomendasi FFO November 2026? sebagai Diketahui" })).toBeTruthy();
        fireEvent.click(screen.getAllByRole("button", { name: "Tandatangani" }).at(-1) as HTMLElement);

        await waitFor(() => expect(mocks.approverSign.mutateAsync).toHaveBeenCalledWith({ group: "FFO", month: 11, year: 2026, fingerprint: FINGERPRINT }));
        expect(mocks.sign.mutateAsync).not.toHaveBeenCalled();
    });

    it("revokes the approver sign-off of a released unit without a fingerprint", async () => {
        mocks.hasAny.mockReturnValue(true);
        mocks.has.mockReturnValue(false);
        mocks.view.data = { ...valid, stage: "DIRILIS", all_approved: true, approver_sign_off: { signer_name: "Nama E", signature_url: null, signed_at: new Date("2026-11-25T03:00:00.000Z") } };
        render(<RmSignOff group="FFO" month={11} year={2026} />);

        fireEvent.click(screen.getByRole("button", { name: "Batalkan tanda tangan" }));
        fireEvent.click((await screen.findAllByRole("button", { name: "Batalkan tanda tangan" })).at(-1) as HTMLElement);

        await waitFor(() => expect(mocks.approverRevoke.mutateAsync).toHaveBeenCalledWith({ group: "FFO", month: 11, year: 2026 }));
    });

    it("hides the approver buttons without a mapped key", () => {
        mocks.view.data = { ...valid, all_approved: true };
        mocks.has.mockReturnValue(false);
        render(<RmSignOff group="FFO" month={11} year={2026} />);

        expect(screen.queryByRole("button", { name: "Tandatangani (Diketahui)" })).toBeNull();
    });
});

// T91 (BR27, FD05, R37; PN4, P4-R11-F2): the action hooks show the text through errorAtom, so the panel renders with ErrorToastProvider.
describe("RmSignOff answers 409 RECOMMENDATION_LEGACY_CLOSED (T91)", () => {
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
        render(<RmSignOff group="FFO" month={11} year={2026} />, { wrapper });

        fireEvent.click(screen.getByRole("button", { name: "Tandatangani" }));
        fireEvent.click((await screen.findAllByRole("button", { name: "Tandatangani" })).at(-1) as HTMLElement);

        await waitFor(() => expect(mocks.toastError).toHaveBeenCalledTimes(1));
        expect(toastText()).toContain(TEXT);
        expect(vi.mocked(apiFetch).mock.calls.map(([path]) => path)).toEqual(["/forecast/rm/sign-off"]);
    });

    it("revoke: the toast shows the text and the screen sends one revoke request", async () => {
        mocks.real = true;
        mocks.view.data = valid;
        vi.mocked(apiFetch).mockRejectedValueOnce(new ApiClientError(409, "server text", { code: "RECOMMENDATION_LEGACY_CLOSED" }));
        render(<RmSignOff group="FFO" month={11} year={2026} />, { wrapper });

        fireEvent.click(screen.getByRole("button", { name: "Batalkan tanda tangan" }));
        fireEvent.click((await screen.findAllByRole("button", { name: "Batalkan tanda tangan" })).at(-1) as HTMLElement);

        await waitFor(() => expect(mocks.toastError).toHaveBeenCalledTimes(1));
        expect(toastText()).toContain(TEXT);
        expect(vi.mocked(apiFetch).mock.calls.map(([path]) => path)).toEqual(["/forecast/rm/sign-off/revoke"]);
    });
});
