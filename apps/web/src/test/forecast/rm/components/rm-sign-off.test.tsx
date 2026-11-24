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
}));
vi.mock("@/features/forecast/rm/sign-off/use.sign-off", () => ({
    useRmSignOff: () => mocks.view,
    useActionRmSignOff: () => mocks.sign,
    useActionRmRevokeSignOff: () => mocks.revoke,
    useActionRmApproverSignOff: () => mocks.approverSign,
    useActionRmApproverRevokeSignOff: () => mocks.approverRevoke,
}));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: mocks.has, hasAny: mocks.hasAny }) }));
vi.mock("@/features/me/signature/use.signature", () => ({
    useSignature: () => ({ data: { id: "s1", url: "https://files.example.com/own.png" }, isLoading: false, isError: false, refetch: vi.fn() }),
    useSignatureImageRetry: () => ({ imageFailed: false, onImageError: vi.fn(), resetImageRetry: vi.fn() }),
}));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a href="/me">{children}</a> }));
import { RmSignOff } from "@/features/forecast/rm/components/rm-sign-off";
import { WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";

const FINGERPRINT = "9".repeat(64);
const unsigned: ResponseSignOffDTO = { status: "UNSIGNED", fingerprint: FINGERPRINT, signer_name: null, signer_email: null, signature_url: null, signed_at: null, approvers: [], ...WORKFLOW_FIELDS };
const valid: ResponseSignOffDTO = { ...unsigned, stage: "DIAJUKAN", status: "VALID", signer_name: "Nama A", signer_email: "a@x.id", signed_at: new Date("2026-11-23T03:15:00.000Z") };

beforeEach(() => {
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
