/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ResponseApproversSchema, type ResponseApproversUnitDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";

const mocks = vi.hoisted(() => ({
    hasAny: vi.fn(),
    rmView: { data: undefined as unknown, isLoading: false, isFetching: false, refetch: vi.fn() },
    prodevView: { data: undefined as unknown, isLoading: false, isFetching: false, refetch: vi.fn() },
    discontinueView: { data: undefined as unknown, isLoading: false, isFetching: false, refetch: vi.fn() },
    rmParams: vi.fn(),
    prodevParams: vi.fn(),
    rmSign: { mutateAsync: vi.fn(), isPending: false, error: null as unknown, reset: vi.fn() },
    rmRevoke: { mutateAsync: vi.fn(), isPending: false },
    prodevSign: { mutateAsync: vi.fn(), isPending: false, error: null as unknown, reset: vi.fn() },
    prodevRevoke: { mutateAsync: vi.fn(), isPending: false },
    discontinueSign: { mutateAsync: vi.fn(), isPending: false, error: null as unknown, reset: vi.fn() },
    discontinueRevoke: { mutateAsync: vi.fn(), isPending: false },
}));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ hasAny: mocks.hasAny }) }));
vi.mock("@/features/forecast/rm/sign-off/use.sign-off", () => ({
    useRmSignOff: (params: unknown) => { mocks.rmParams(params); return mocks.rmView; },
    useActionRmApproverSignOff: () => mocks.rmSign,
    useActionRmApproverRevokeSignOff: () => mocks.rmRevoke,
}));
vi.mock("@/features/prodev/sign-off/use.sign-off", () => ({
    useProdevSignOff: (id: unknown, params: unknown) => { mocks.prodevParams(id, params); return mocks.prodevView; },
    useActionProdevApproverSignOff: () => mocks.prodevSign,
    useActionProdevApproverRevokeSignOff: () => mocks.prodevRevoke,
}));
vi.mock("@/features/forecast/discontinue/sign-off/use.sign-off", () => ({
    useDiscontinueSignOff: () => mocks.discontinueView,
    useActionDiscontinueApproverSignOff: () => mocks.discontinueSign,
    useActionDiscontinueApproverRevokeSignOff: () => mocks.discontinueRevoke,
}));
vi.mock("@/features/me/signature/use.signature", () => ({
    useSignature: () => ({ data: null, isLoading: false, isError: false, refetch: vi.fn() }),
    useSignatureImageRetry: () => ({ imageFailed: false, onImageError: vi.fn(), resetImageRetry: vi.fn() }),
}));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a href="/me">{children}</a> }));

import { CandidatesUnits } from "@/features/purchase/po/candidates/components/candidates-units";

const PERIOD = { month: 12, year: 2026 };
const FINGERPRINT = "a".repeat(64);
const view = { status: "VALID", fingerprint: FINGERPRINT, signer_name: "Nama A", signer_email: null, signature_url: null, signed_at: new Date("2026-11-23T03:15:00.000Z"), approvers: [], ...WORKFLOW_FIELDS, stage: "DIAJUKAN", all_approved: true };

const draft: ResponseApproversUnitDTO = { kind: "PRODEV", key: "12", label: "Prodev Aurora", stage: "DRAFT", wo_count: 3 };
const submitted = (patch: Partial<Extract<ResponseApproversUnitDTO, { stage: "DIAJUKAN" | "DIRILIS" }>> = {}): ResponseApproversUnitDTO => ({
    kind: "RM_GROUP", key: "FFO", label: "FFO Desember 2026", stage: "DIAJUKAN", wo_count: 4, approved_count: 4, all_approved: true, can_sign: true, can_revoke: false, ...patch,
});

const region = () => screen.getByRole("region", { name: "Status unit" });

beforeEach(() => {
    mocks.hasAny.mockReturnValue(true);
    mocks.rmView.data = view;
    mocks.prodevView.data = view;
    mocks.discontinueView.data = view;
    mocks.rmSign.mutateAsync.mockResolvedValue(undefined);
    mocks.rmRevoke.mutateAsync.mockResolvedValue(undefined);
    mocks.prodevSign.mutateAsync.mockResolvedValue(undefined);
    mocks.discontinueSign.mutateAsync.mockResolvedValue(undefined);
    mocks.discontinueRevoke.mutateAsync.mockResolvedValue(undefined);
});
afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("CandidatesUnits region (AC38)", () => {
    it("renders nothing without units", () => {
        const { container } = render(<CandidatesUnits units={[]} period={PERIOD} />);

        expect(container.textContent).toBe("");
    });

    it("shows a DRAFT unit with its pill, WO count, and the not-submitted text, without count or action (BR24)", () => {
        render(<CandidatesUnits units={[draft]} period={PERIOD} />);

        const row = within(region()).getByRole("listitem");
        expect(within(row).getByText("Prodev Aurora")).toBeTruthy();
        expect(within(row).getByText("Draf")).toBeTruthy();
        expect(within(row).getByText("3 WO")).toBeTruthy();
        expect(within(row).getByText("Prodev Aurora belum diajukan pembuat")).toBeTruthy();
        expect(within(row).queryByText(/disetujui/)).toBeNull();
        expect(within(row).queryByRole("button")).toBeNull();
    });

    it("shows the approval count of a DIAJUKAN and a DIRILIS unit", () => {
        render(<CandidatesUnits units={[submitted({ approved_count: 2, all_approved: false, can_sign: false }), submitted({ key: "TESTER", label: "Kertas Tester", stage: "DIRILIS", approved_count: 1, wo_count: 1 })]} period={PERIOD} />);

        expect(within(region()).getByText("2 dari 4 WO disetujui")).toBeTruthy();
        expect(within(region()).getByText("Diajukan")).toBeTruthy();
        expect(within(region()).getByText("Dirilis")).toBeTruthy();
        expect(within(region()).getByText("1 dari 1 WO disetujui")).toBeTruthy();
    });
});

describe("CandidatesUnits approver actions (AC43, AC44, AC45)", () => {
    it("signs Diketahui for an RM group with the maker fingerprint read for the unit and period", async () => {
        render(<CandidatesUnits units={[submitted()]} period={PERIOD} />);

        expect(mocks.hasAny).toHaveBeenCalledWith(["purchase:po:fragrance:candidate-approve"]);
        fireEvent.click(screen.getByRole("button", { name: "Tandatangani (Diketahui)" }));
        expect(await screen.findByRole("heading", { name: "Tandatangani Rekomendasi FFO Desember 2026? sebagai Diketahui" })).toBeTruthy();
        fireEvent.click(screen.getAllByRole("button", { name: "Tandatangani" }).at(-1) as HTMLElement);

        await waitFor(() => expect(mocks.rmSign.mutateAsync).toHaveBeenCalledWith({ group: "FFO", ...PERIOD, fingerprint: FINGERPRINT }));
        expect(mocks.rmParams).toHaveBeenCalledWith({ group: "FFO", ...PERIOD });
    });

    it("reads the unit view only after the dialog opens", () => {
        render(<CandidatesUnits units={[submitted()]} period={PERIOD} />);

        expect(mocks.rmParams).not.toHaveBeenCalled();
    });

    it("signs a Prodev unit with its Projection id", async () => {
        render(<CandidatesUnits units={[submitted({ kind: "PRODEV", key: "12", label: "Prodev Aurora" })]} period={PERIOD} />);

        fireEvent.click(screen.getByRole("button", { name: "Tandatangani (Diketahui)" }));
        fireEvent.click((await screen.findAllByRole("button", { name: "Tandatangani" })).at(-1) as HTMLElement);

        await waitFor(() => expect(mocks.prodevSign.mutateAsync).toHaveBeenCalledWith({ ...PERIOD, fingerprint: FINGERPRINT }));
        expect(mocks.prodevParams).toHaveBeenCalledWith("12", PERIOD);
    });

    it("signs a Discontinue unit with the month and year and the maker fingerprint", async () => {
        render(<CandidatesUnits units={[submitted({ kind: "DISCONTINUE", key: "DISCONTINUE", label: "Discontinue" })]} period={PERIOD} />);

        fireEvent.click(screen.getByRole("button", { name: "Tandatangani (Diketahui)" }));
        fireEvent.click((await screen.findAllByRole("button", { name: "Tandatangani" })).at(-1) as HTMLElement);

        await waitFor(() => expect(mocks.discontinueSign.mutateAsync).toHaveBeenCalledWith({ ...PERIOD, fingerprint: FINGERPRINT }));
    });

    it("does not close or sign when the unit view failed to load: confirm disabled, error text, reload action (FD03)", async () => {
        mocks.rmView.data = undefined;
        (mocks.rmView as { isError?: boolean }).isError = true;
        render(<CandidatesUnits units={[submitted()]} period={PERIOD} />);

        fireEvent.click(screen.getByRole("button", { name: "Tandatangani (Diketahui)" }));

        expect(await screen.findByText("Data rekomendasi tidak dapat dimuat. Muat ulang, lalu tandatangani lagi.")).toBeTruthy();
        const confirm = screen.getAllByRole("button", { name: "Tandatangani" }).at(-1) as HTMLButtonElement;
        expect(confirm.disabled).toBe(true);
        fireEvent.click(confirm);
        expect(mocks.rmSign.mutateAsync).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
        expect(mocks.rmView.refetch).toHaveBeenCalledOnce();
        (mocks.rmView as { isError?: boolean }).isError = false;
    });

    it("disables the sign with the hint while a WO is not approved", () => {
        render(<CandidatesUnits units={[submitted({ approved_count: 3, all_approved: false, can_sign: false })]} period={PERIOD} />);

        expect((screen.getByRole("button", { name: "Tandatangani (Diketahui)" }) as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByText("Semua WO harus disetujui dulu")).toBeTruthy();
    });

    it("revokes a released unit that has no PO", async () => {
        render(<CandidatesUnits units={[submitted({ kind: "DISCONTINUE", key: "DISCONTINUE", label: "Discontinue", stage: "DIRILIS", can_sign: false, can_revoke: true })]} period={PERIOD} />);

        fireEvent.click(screen.getByRole("button", { name: "Batalkan tanda tangan" }));
        fireEvent.click((await screen.findAllByRole("button", { name: "Batalkan tanda tangan" })).at(-1) as HTMLElement);

        await waitFor(() => expect(mocks.discontinueRevoke.mutateAsync).toHaveBeenCalledWith(PERIOD));
    });

    it("names the unit once in the dialog titles: the server label already holds the period", async () => {
        render(<CandidatesUnits units={[submitted({ key: "FP_LOCAL", label: "FP Local Desember 2026", stage: "DIRILIS", can_sign: false, can_revoke: true })]} period={PERIOD} />);

        fireEvent.click(screen.getByRole("button", { name: "Batalkan tanda tangan" }));

        expect(await screen.findByRole("heading", { name: "Batalkan tanda tangan Rekomendasi FP Local Desember 2026?" })).toBeTruthy();
    });

    it("hides the revoke when the server says it cannot (a PO exists)", () => {
        render(<CandidatesUnits units={[submitted({ stage: "DIRILIS", can_sign: false, can_revoke: false })]} period={PERIOD} />);

        expect(screen.queryByRole("button")).toBeNull();
    });

    it("hides every action without the mapped candidate-approve key", () => {
        mocks.hasAny.mockReturnValue(false);
        render(<CandidatesUnits units={[submitted()]} period={PERIOD} />);

        expect(screen.queryByRole("button")).toBeNull();
    });
});

describe("CandidatesUnits from a server-shaped response (T41 live QA)", () => {
    // The shape the API sends: the natural key per kind, parsed with the shared schema (never a hand-made key).
    const serverUnits = (unit: Record<string, unknown>) => ResponseApproversSchema.parse({
        approvers: [],
        sign_off: { status: "VALID", signer_name: "Nama A", signature_url: null, signed_at: "2026-11-23T03:15:00.000Z" },
        approver_sign_off: null,
        units: [{ kind: "RM_GROUP", key: "FP_LOCAL", label: "FP Local Desember 2026", stage: "DIAJUKAN", wo_count: 4, approved_count: 3, all_approved: false, can_sign: false, can_revoke: false, ...unit }],
    }).units;

    it("FP_LOCAL DIAJUKAN with all_approved false: a disabled sign button and the not-all-approved hint", () => {
        render(<CandidatesUnits units={serverUnits({})} period={PERIOD} />);

        expect(mocks.hasAny).toHaveBeenCalledWith(["purchase:po:local:candidate-approve"]);
        const button = screen.getByRole("button", { name: "Tandatangani (Diketahui)" }) as HTMLButtonElement;
        expect(button.disabled).toBe(true);
        expect(screen.getByText("Semua WO harus disetujui dulu")).toBeTruthy();
        expect(screen.getByText("3 dari 4 WO disetujui")).toBeTruthy();
    });

    it("all_approved true and can_sign true: an enabled sign button that opens the RM dialog for FP_LOCAL", async () => {
        render(<CandidatesUnits units={serverUnits({ approved_count: 4, all_approved: true, can_sign: true })} period={PERIOD} />);

        const button = screen.getByRole("button", { name: "Tandatangani (Diketahui)" }) as HTMLButtonElement;
        expect(button.disabled).toBe(false);
        fireEvent.click(button);
        expect(await screen.findByRole("heading", { name: "Tandatangani Rekomendasi FP Local Desember 2026? sebagai Diketahui" })).toBeTruthy();
        expect(mocks.rmParams).toHaveBeenCalledWith({ group: "FP_LOCAL", ...PERIOD });
    });
});
