/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";

const mocks = vi.hoisted(() => ({
    view: { data: undefined as unknown, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() },
    has: vi.fn(),
    hasAny: vi.fn(),
}));
vi.mock("@/features/forecast/rm/sign-off/use.sign-off", () => ({ useRmSignOff: () => mocks.view }));
// A system position passes every permission check, so `has` and `hasAny` answer true for every key (BR12).
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: mocks.has, hasAny: mocks.hasAny }) }));
vi.mock("@/features/me/signature/use.signature", () => ({
    useSignature: () => ({ data: { id: "s1", url: "https://files.example.com/own.png" }, isLoading: false, isError: false, refetch: vi.fn() }),
    useSignatureImageRetry: () => ({ imageFailed: false, onImageError: vi.fn(), resetImageRetry: vi.fn() }),
}));
import { RmSignOff } from "@/features/forecast/rm/components/rm-sign-off";
import { WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";

const FINGERPRINT = "9".repeat(64);
const unsigned: ResponseSignOffDTO = { status: "UNSIGNED", fingerprint: FINGERPRINT, signer_name: null, signer_email: null, signature_url: null, signed_at: null, approvers: [], ...WORKFLOW_FIELDS };
const valid: ResponseSignOffDTO = { ...unsigned, stage: "DIAJUKAN", status: "VALID", signer_name: "Nama A", signer_email: "a@x.id", signed_at: new Date("2026-11-23T03:15:00.000Z") };
const released: ResponseSignOffDTO = { ...valid, stage: "DIRILIS", all_approved: true, approver_sign_off: { signer_name: "Nama E", signature_url: null, signed_at: new Date("2026-11-25T03:00:00.000Z") } };

beforeEach(() => {
    mocks.view.data = unsigned;
    mocks.has.mockReturnValue(true);
    mocks.hasAny.mockReturnValue(true);
});
afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

// BR12, D15: a finished legacy unit shows the read-only sign-off view. It has no sign, revoke, or approver sign control,
// also for a system position that holds every key.
describe("RmSignOff read-only view", () => {
    it.each([
        ["DRAFT", unsigned],
        ["DIAJUKAN", valid],
        ["DIAJUKAN with all WOs approved", { ...valid, all_approved: true }],
        ["DIRILIS", released],
    ] as const)("%s shows the boxes and no control for a holder of every key", (_name, view) => {
        mocks.view.data = view;
        render(<RmSignOff group="FFO" month={11} year={2026} />);

        expect(screen.getAllByText(/Oleh$/).map((node) => node.textContent)).toEqual(["Dibuat Oleh", "Diketahui Oleh", "Disetujui Oleh"]);
        expect(screen.queryByRole("button")).toBeNull();
    });

    it("shows the signer and the approver sign-off of a released unit", () => {
        mocks.view.data = released;
        render(<RmSignOff group="FFO" month={11} year={2026} />);

        expect(screen.getByText("Nama A")).toBeTruthy();
        expect(screen.getByText("Nama E")).toBeTruthy();
    });

    it("asks for no permission key at all", () => {
        render(<RmSignOff group="FFO" month={11} year={2026} />);

        expect(mocks.has).not.toHaveBeenCalled();
        expect(mocks.hasAny).not.toHaveBeenCalled();
    });
});
