// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useController } from "react-hook-form";
import { ApiClientError } from "@/lib/api";

const mutateMock = vi.fn();
const refetchMock = vi.fn();
const notifyMock = vi.fn();
const errorMock = vi.fn();
let policyState: { policy?: { po_approval_enabled: boolean; revision: string }; isReady: boolean; isLoading: boolean; isError: boolean; isFetching: boolean };

vi.mock("@/features/purchase/po/use.po", () => ({
    usePurchaseApprovalPolicy: () => ({ ...policyState, refetch: refetchMock }),
    useFormPurchaseApprovalPolicy: () => ({ mutateAsync: mutateMock, isPending: false }),
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
vi.mock("jotai", async (importOriginal) => {
    const actual = await importOriginal<typeof import("jotai")>();
    return { ...actual, useSetAtom: (atom: { debugLabel?: string }) => (atom.debugLabel === "error" ? errorMock : notifyMock) };
});
vi.mock("@/shared/store", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/shared/store")>();
    return { ...actual, errorAtom: Object.assign(actual.errorAtom, { debugLabel: "error" }), notificationAtom: Object.assign(actual.notificationAtom, { debugLabel: "notification" }) };
});
vi.mock("@/components/ui/form/select", () => ({
    SelectForm: ({ name, control, label, options }: { name: string; control: never; label: string; options: { value: string; label: string }[] }) => {
        const { field } = useController({ name, control });
        return (
            <label>
                {label}
                <select aria-label={label} value={field.value} onChange={(event) => field.onChange(event.target.value)}>
                    {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
            </label>
        );
    },
}));

import { ApprovalPolicyPage } from "@/features/purchase/po/settings/components/approval-policy-page";

const ENABLED = { po_approval_enabled: true, revision: "inherited:enabled" };
const STALE = new ApiClientError(409, "Kebijakan berubah", { success: false, code: "STALE_PURCHASE_APPROVAL_POLICY_REVISION" });

beforeEach(() => {
    for (const mock of [mutateMock, refetchMock, notifyMock, errorMock]) mock.mockReset();
    policyState = { policy: ENABLED, isReady: true, isLoading: false, isError: false, isFetching: false };
});
afterEach(cleanup);

const mode = () => screen.getByLabelText("Mode persetujuan PO") as HTMLSelectElement;
const reason = () => screen.getByLabelText(/Alasan perubahan/) as HTMLTextAreaElement;
const apply = () => screen.getByRole("button", { name: "Terapkan" }) as HTMLButtonElement;

describe("Pengaturan System page", () => {
    test("shows the saved mode and has one primary action", () => {
        render(<ApprovalPolicyPage />);
        expect(screen.getByRole("heading", { name: "Pengaturan System" })).toBeDefined();
        expect(screen.getByText("Mode saat ini: Aktif")).toBeDefined();
        expect(mode().value).toBe("ENABLED");
        expect(screen.getAllByRole("button")).toHaveLength(1);
    });

    test("shows the disabled mode after the policy is off (AC20)", () => {
        policyState = { ...policyState, policy: { po_approval_enabled: false, revision: "persisted:1" } };
        render(<ApprovalPolicyPage />);
        expect(screen.getByText("Mode saat ini: Nonaktif")).toBeDefined();
        expect(mode().value).toBe("DISABLED");
    });

    test("loading shows a skeleton and no form; an error shows retry and no form", () => {
        policyState = { policy: undefined, isReady: false, isLoading: true, isError: false, isFetching: true };
        render(<ApprovalPolicyPage />);
        expect(screen.queryByRole("button", { name: "Terapkan" })).toBeNull();
        cleanup();
        policyState = { policy: undefined, isReady: false, isLoading: false, isError: true, isFetching: false };
        render(<ApprovalPolicyPage />);
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(refetchMock).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole("button", { name: "Terapkan" })).toBeNull();
    });

    test("Terapkan stays off until the mode differs from the saved one", () => {
        render(<ApprovalPolicyPage />);
        expect(apply().disabled).toBe(true);
        fireEvent.change(mode(), { target: { value: "DISABLED" } });
        expect(apply().disabled).toBe(false);
    });

    test("a blank reason shows the field error and sends nothing (AC34)", async () => {
        render(<ApprovalPolicyPage />);
        fireEvent.change(mode(), { target: { value: "DISABLED" } });
        fireEvent.change(reason(), { target: { value: "   " } });
        fireEvent.click(apply());
        expect(await screen.findByText("Alasan perubahan wajib diisi")).toBeDefined();
        expect(mutateMock).not.toHaveBeenCalled();
    });

    test("applies the new mode with the observed revision and the trimmed reason (AC20, AC28)", async () => {
        mutateMock.mockResolvedValue({ po_approval_enabled: false, revision: "persisted:1" });
        render(<ApprovalPolicyPage />);
        fireEvent.change(mode(), { target: { value: "DISABLED" } });
        fireEvent.change(reason(), { target: { value: "  Tim kecil, terbit langsung  " } });
        fireEvent.click(apply());
        await waitFor(() => expect(mutateMock).toHaveBeenCalledWith({ po_approval_enabled: false, expected_revision: "inherited:enabled", reason: "Tim kecil, terbit langsung" }));
        await waitFor(() => expect(notifyMock).toHaveBeenCalledWith(expect.objectContaining({ title: "Pengaturan System" })));
        await waitFor(() => expect(reason().value).toBe(""));
    });

    test("an update failure keeps the proposed mode and reason and shows the error (S05)", async () => {
        mutateMock.mockRejectedValue(new ApiClientError(403, "Tidak punya akses", { success: false }));
        render(<ApprovalPolicyPage />);
        fireEvent.change(mode(), { target: { value: "DISABLED" } });
        fireEvent.change(reason(), { target: { value: "Tim kecil" } });
        fireEvent.click(apply());
        await waitFor(() => expect(errorMock).toHaveBeenCalledWith({ message: "Tidak punya akses" }));
        expect(mode().value).toBe("DISABLED");
        expect(reason().value).toBe("Tim kecil");
        expect(notifyMock).not.toHaveBeenCalled();
    });

    test("a revision conflict keeps the proposal, names the saved mode and needs a new apply (AC33)", async () => {
        mutateMock.mockRejectedValueOnce(STALE);
        const view = render(<ApprovalPolicyPage />);
        fireEvent.change(mode(), { target: { value: "DISABLED" } });
        fireEvent.change(reason(), { target: { value: "Tim kecil" } });
        fireEvent.click(apply());
        expect(await screen.findByRole("alert")).toBeDefined();
        expect(screen.getByRole("alert").textContent).toContain("diubah pengguna lain");
        // The hook refetched: another manager already disabled approval and the revision moved on.
        policyState = { ...policyState, policy: { po_approval_enabled: false, revision: "persisted:4" } };
        view.rerender(<ApprovalPolicyPage />);
        expect(screen.getByText("Mode saat ini: Nonaktif")).toBeDefined();
        expect(mode().value).toBe("DISABLED");
        expect(reason().value).toBe("Tim kecil");
        expect(mutateMock).toHaveBeenCalledTimes(1);
        // The proposed mode now equals the saved one: nothing to apply until the user reviews it.
        expect(apply().disabled).toBe(true);
        fireEvent.change(mode(), { target: { value: "ENABLED" } });
        mutateMock.mockResolvedValue({ po_approval_enabled: true, revision: "persisted:5" });
        fireEvent.click(apply());
        await waitFor(() => expect(mutateMock).toHaveBeenLastCalledWith({ po_approval_enabled: true, expected_revision: "persisted:4", reason: "Tim kecil" }));
    });

    test("Terapkan waits while the policy refetches, so a stale revision is not sent twice", () => {
        policyState = { ...policyState, isFetching: true };
        render(<ApprovalPolicyPage />);
        fireEvent.change(mode(), { target: { value: "DISABLED" } });
        fireEvent.change(reason(), { target: { value: "Tim kecil" } });
        expect(apply().disabled).toBe(true);
    });
});
