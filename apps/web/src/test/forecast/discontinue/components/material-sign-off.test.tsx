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
}));
vi.mock("@/features/forecast/discontinue/sign-off/use.sign-off", () => ({
    useDiscontinueSignOff: () => mocks.view,
    useActionDiscontinueSignOff: () => mocks.sign,
    useActionDiscontinueRevokeSignOff: () => mocks.revoke,
    useActionDiscontinueApproverSignOff: () => mocks.approverSign,
    useActionDiscontinueApproverRevokeSignOff: () => mocks.approverRevoke,
}));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: mocks.has, hasAny: mocks.hasAny }) }));
vi.mock("@/features/me/signature/use.signature", () => ({
    useSignature: () => ({ data: null, isLoading: false, isError: false, refetch: vi.fn() }),
    useSignatureImageRetry: () => ({ imageFailed: false, onImageError: vi.fn(), resetImageRetry: vi.fn() }),
}));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a href="/me">{children}</a> }));
import { MaterialSignOff } from "@/features/forecast/discontinue/components/material-sign-off";
import { WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";

const FINGERPRINT = "3".repeat(64);
const stale: ResponseSignOffDTO = { status: "STALE", fingerprint: FINGERPRINT, signer_name: null, signer_email: null, signature_url: null, signed_at: null, approvers: [], ...WORKFLOW_FIELDS };

beforeEach(() => {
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
