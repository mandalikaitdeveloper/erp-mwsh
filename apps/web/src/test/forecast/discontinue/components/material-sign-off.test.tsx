/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { PERIOD } from "./discontinue.fixtures";

const mocks = vi.hoisted(() => ({
    view: { data: undefined as unknown, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() },
    has: vi.fn(),
    hasAny: vi.fn(),
}));
vi.mock("@/features/forecast/discontinue/sign-off/use.sign-off", () => ({ useDiscontinueSignOff: () => mocks.view }));
// A system position passes every permission check, so `has` and `hasAny` answer true for every key (BR12).
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: mocks.has, hasAny: mocks.hasAny }) }));
vi.mock("@/features/me/signature/use.signature", () => ({
    useSignature: () => ({ data: null, isLoading: false, isError: false, refetch: vi.fn() }),
    useSignatureImageRetry: () => ({ imageFailed: false, onImageError: vi.fn(), resetImageRetry: vi.fn() }),
}));
import { MaterialSignOff } from "@/features/forecast/discontinue/components/material-sign-off";
import { WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";

const FINGERPRINT = "3".repeat(64);
const stale: ResponseSignOffDTO = { status: "STALE", fingerprint: FINGERPRINT, signer_name: null, signer_email: null, signature_url: null, signed_at: null, approvers: [], ...WORKFLOW_FIELDS };
const submitted: ResponseSignOffDTO = { ...stale, status: "VALID", stage: "DIAJUKAN", all_approved: true, signer_name: "Nama A", signed_at: new Date("2026-11-23T03:15:00.000Z") };
const released: ResponseSignOffDTO = { ...submitted, stage: "DIRILIS", approver_sign_off: { signer_name: "Nama E", signature_url: null, signed_at: new Date("2026-11-25T03:00:00.000Z") } };

beforeEach(() => {
    mocks.view.data = stale;
    mocks.has.mockReturnValue(true);
    mocks.hasAny.mockReturnValue(true);
});
afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

// BR12, D15: a finished legacy unit shows the read-only sign-off view. It has no sign, revoke, or approver sign control,
// also for a system position that holds every key.
describe("MaterialSignOff read-only view", () => {
    it.each([
        ["STALE", stale],
        ["DIAJUKAN", submitted],
        ["DIRILIS", released],
    ] as const)("%s shows the boxes and no control for a holder of every key", (_name, view) => {
        mocks.view.data = view;
        render(<MaterialSignOff period={PERIOD} />);

        expect(screen.getAllByText(/Oleh$/).map((node) => node.textContent)).toEqual(["Dibuat Oleh", "Diketahui Oleh", "Disetujui Oleh"]);
        expect(screen.queryByRole("button")).toBeNull();
    });

    it("shows the signer and the approver sign-off of a released unit", () => {
        mocks.view.data = released;
        render(<MaterialSignOff period={PERIOD} />);

        expect(screen.getByText("Nama A")).toBeTruthy();
        expect(screen.getByText("Nama E")).toBeTruthy();
    });

    it("asks for no permission key at all", () => {
        render(<MaterialSignOff period={PERIOD} />);

        expect(mocks.has).not.toHaveBeenCalled();
        expect(mocks.hasAny).not.toHaveBeenCalled();
    });
});
