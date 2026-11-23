// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { errorAtom, notificationAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";
import type { AuthUser } from "@/features/auth/auth.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";

const mutateMock = vi.fn();
const refetchMock = vi.fn();
class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);
Element.prototype.scrollIntoView = vi.fn();
let store = createStore();
let pending = false;
let policyState: { policy?: { po_approval_enabled: boolean; revision: string }; isReady: boolean; isLoading: boolean; isError: boolean; isFetching: boolean };

vi.mock("@/features/purchase/po/use.po", () => ({
    usePurchaseApprovalPolicy: () => ({ ...policyState, refetch: refetchMock }),
    useFormPurchaseApprovalPolicy: () => ({ mutateAsync: mutateMock, isPending: pending }),
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));

import { ApprovalPolicyPage } from "@/features/purchase/po/settings/components/approval-policy-page";

const ENABLED = { po_approval_enabled: true, revision: "inherited:enabled" };
const STALE = new ApiClientError(409, "Kebijakan berubah", { success: false, code: "STALE_PURCHASE_APPROVAL_POLICY_REVISION" });

beforeEach(() => {
    for (const mock of [mutateMock, refetchMock]) mock.mockReset();
    store = createStore();
    store.set(currentUserAtom, userWith([PERMISSIONS.system.settingsManage]));
    pending = false;
    policyState = { policy: ENABLED, isReady: true, isLoading: false, isError: false, isFetching: false };
});
afterEach(cleanup);

const renderPage = () => render(<Provider store={store}><ApprovalPolicyPage /></Provider>);
const modeBox = () => screen.getByRole("combobox", { name: /Mode persetujuan PO/ });
const mode = () => ({ get value() { return modeBox().textContent?.includes("Nonaktif") ? "DISABLED" : "ENABLED"; } });
const choose = (label: "Aktif" | "Nonaktif") => {
    fireEvent.click(modeBox());
    fireEvent.click(screen.getByRole("option", { name: label }));
};
const reason = () => screen.getByLabelText(/Catatan perubahan/) as HTMLTextAreaElement;
const apply = () => screen.getByRole("button", { name: "Terapkan" }) as HTMLButtonElement;

const userWith = (permissions: string[]) => ({
    id: "u1",
    email: "a@b.com",
    status: "ACTIVE",
    role: "STAFF",
    permissions,
    profile: { first_name: "Mika", last_name: null, photo: null },
}) as AuthUser;

describe("Pengaturan System page", () => {
    test("a user without the settings permission sees the saved mode read-only, with no write control (S06-F1)", () => {
        store.set(currentUserAtom, userWith([PERMISSIONS.purchase.fragranceRead]));
        renderPage();
        expect(screen.getByText("Mode saat ini: Aktif")).toBeDefined();
        expect(screen.queryByRole("button", { name: "Terapkan" })).toBeNull();
        expect(screen.queryByRole("combobox", { name: /Mode persetujuan PO/ })).toBeNull();
        expect(screen.queryByLabelText(/Catatan perubahan/)).toBeNull();
    });

    test("shows the saved mode and has one primary action", () => {
        renderPage();
        expect(screen.getByRole("heading", { name: "Pengaturan System" })).toBeDefined();
        expect(screen.getByText("Mode saat ini: Aktif")).toBeDefined();
        expect(reason().getAttribute("placeholder")).toBe("Jelaskan catatan perubahan ini");
        expect(mode().value).toBe("ENABLED");
        expect(screen.getAllByRole("button")).toHaveLength(1);
    });

    test("shows the disabled mode after the policy is off (AC20)", () => {
        policyState = { ...policyState, policy: { po_approval_enabled: false, revision: "persisted:1" } };
        renderPage();
        expect(screen.getByText("Mode saat ini: Nonaktif")).toBeDefined();
        expect(mode().value).toBe("DISABLED");
    });

    test("loading shows a skeleton and no form; an error shows retry and no form", () => {
        policyState = { policy: undefined, isReady: false, isLoading: true, isError: false, isFetching: true };
        renderPage();
        expect(screen.queryByRole("button", { name: "Terapkan" })).toBeNull();
        cleanup();
        policyState = { policy: undefined, isReady: false, isLoading: false, isError: true, isFetching: false };
        renderPage();
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(refetchMock).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole("button", { name: "Terapkan" })).toBeNull();
    });

    test("Terapkan stays off until the mode differs from the saved one", () => {
        renderPage();
        expect(apply().disabled).toBe(true);
        choose("Nonaktif");
        expect(apply().disabled).toBe(false);
    });

    test("a blank reason shows the field error and sends nothing (AC34)", async () => {
        renderPage();
        choose("Nonaktif");
        fireEvent.change(reason(), { target: { value: "   " } });
        fireEvent.click(apply());
        expect(await screen.findByText("Catatan perubahan wajib diisi")).toBeDefined();
        expect(mutateMock).not.toHaveBeenCalled();
    });

    test("an empty reason shows the Indonesian message, not the native bubble (AC34)", async () => {
        const { container } = renderPage();
        expect(container.querySelector("form")?.noValidate).toBe(true);
        choose("Nonaktif");
        fireEvent.click(apply());
        expect(await screen.findByText("Catatan perubahan wajib diisi")).toBeDefined();
        expect(mutateMock).not.toHaveBeenCalled();
    });

    test("applies the new mode with the observed revision and the trimmed reason (AC20, AC28)", async () => {
        mutateMock.mockResolvedValue({ po_approval_enabled: false, revision: "persisted:1" });
        renderPage();
        choose("Nonaktif");
        fireEvent.change(reason(), { target: { value: "  Tim kecil, terbit langsung  " } });
        fireEvent.click(apply());
        await waitFor(() => expect(mutateMock).toHaveBeenCalledWith({ po_approval_enabled: false, expected_revision: "inherited:enabled", reason: "Tim kecil, terbit langsung" }));
        await waitFor(() => expect(store.get(notificationAtom).title).toBe("Pengaturan System"));
        await waitFor(() => expect(reason().value).toBe(""));
    });

    test("an update failure keeps the proposed mode and reason and shows the error (S05)", async () => {
        mutateMock.mockRejectedValue(new ApiClientError(403, "Tidak punya akses", { success: false }));
        renderPage();
        choose("Nonaktif");
        fireEvent.change(reason(), { target: { value: "Tim kecil" } });
        fireEvent.click(apply());
        await waitFor(() => expect(store.get(errorAtom)?.message).toBe("Tidak punya akses"));
        expect(mode().value).toBe("DISABLED");
        expect(reason().value).toBe("Tim kecil");
        expect(store.get(notificationAtom).title).toBe("");
    });

    test("a revision conflict keeps the proposal, names the saved mode and needs a new apply (AC33)", async () => {
        mutateMock.mockRejectedValueOnce(STALE);
        const view = renderPage();
        choose("Nonaktif");
        fireEvent.change(reason(), { target: { value: "Tim kecil" } });
        fireEvent.click(apply());
        expect(await screen.findByRole("alert")).toBeDefined();
        expect(screen.getByRole("alert").textContent).toContain("diubah pengguna lain");
        // The hook refetched: another manager already disabled approval and the revision moved on.
        policyState = { ...policyState, policy: { po_approval_enabled: false, revision: "persisted:4" } };
        view.rerender(<Provider store={store}><ApprovalPolicyPage /></Provider>);
        expect(screen.getByRole("alert").textContent).toContain("Tinjau pilihan dan catatan Anda, lalu tekan Terapkan lagi.");
        expect(screen.getByText("Mode saat ini: Nonaktif")).toBeDefined();
        expect(mode().value).toBe("DISABLED");
        expect(reason().value).toBe("Tim kecil");
        expect(mutateMock).toHaveBeenCalledTimes(1);
        // The proposed mode now equals the saved one: nothing to apply until the user reviews it.
        expect(apply().disabled).toBe(true);
        choose("Aktif");
        mutateMock.mockResolvedValue({ po_approval_enabled: true, revision: "persisted:5" });
        fireEvent.click(apply());
        await waitFor(() => expect(mutateMock).toHaveBeenLastCalledWith({ po_approval_enabled: true, expected_revision: "persisted:4", reason: "Tim kecil" }));
    });

    test("Terapkan waits while the policy refetches, so a stale revision is not sent twice", () => {
        policyState = { ...policyState, isFetching: true };
        renderPage();
        choose("Nonaktif");
        fireEvent.change(reason(), { target: { value: "Tim kecil" } });
        expect(apply().disabled).toBe(true);
    });

    test("a server validation error on po_approval_enabled lands on the mode control, and one on the reason on its field (FF06)", async () => {
        mutateMock.mockRejectedValue(new ApiClientError(422, "Tidak valid", { success: false, details: [
            { path: ["po_approval_enabled"], message: "Mode tidak valid" },
            { path: ["reason"], message: "Catatan perubahan maksimal 500 karakter" },
            { path: ["expected_revision"], message: "Revisi tidak valid" },
        ] }));
        renderPage();
        choose("Nonaktif");
        fireEvent.change(reason(), { target: { value: "Tim kecil" } });
        fireEvent.click(apply());
        expect(await screen.findByText("Mode tidak valid")).toBeDefined();
        expect(screen.getByText("Catatan perubahan maksimal 500 karakter")).toBeDefined();
        // A path with no control of its own shows in the form message.
        expect(screen.getByText("Revisi tidak valid")).toBeDefined();
    });

    test("the real PUT validation status 400 maps to the mode control as well (FF06)", async () => {
        mutateMock.mockRejectedValue(new ApiClientError(400, "Tidak valid", { success: false, details: [{ path: ["po_approval_enabled"], message: "Mode tidak valid" }] }));
        renderPage();
        choose("Nonaktif");
        fireEvent.change(reason(), { target: { value: "Tim kecil" } });
        fireEvent.click(apply());
        expect(await screen.findByText("Mode tidak valid")).toBeDefined();
        expect(mode().value).toBe("DISABLED");
        expect(reason().value).toBe("Tim kecil");
    });

    test("while the change is applied, Terapkan shows progress and cannot be pressed again", () => {
        pending = true;
        renderPage();
        choose("Nonaktif");
        const busy = screen.getByRole("button", { name: "Menerapkan..." }) as HTMLButtonElement;
        expect(busy.disabled).toBe(true);
    });

    describe("the reload after a stale revision fails (F)", () => {
        async function conflictThenFailedReload() {
            mutateMock.mockRejectedValueOnce(STALE);
            const view = renderPage();
            choose("Nonaktif");
            fireEvent.change(reason(), { target: { value: "Tim kecil" } });
            fireEvent.click(apply());
            await screen.findByRole("alert");
            policyState = { ...policyState, isError: true };
            view.rerender(<Provider store={store}><ApprovalPolicyPage /></Provider>);
            return view;
        }

        test("keeps Terapkan off, names the failure with a retry, and does not call the cached mode current", async () => {
            await conflictThenFailedReload();
            expect(screen.getByText(/Gagal memuat pengaturan terbaru/)).toBeDefined();
            expect(screen.queryByText(/Mode tersimpan sekarang/)).toBeNull();
            expect(screen.queryByText(/^Mode saat ini:/)).toBeNull();
            expect(apply().disabled).toBe(true);
            expect(mode().value).toBe("DISABLED");
            expect(reason().value).toBe("Tim kecil");
            expect(mutateMock).toHaveBeenCalledTimes(1);
        });

        test("a retry that fails again changes nothing; a different revision unlocks the write and names its mode", async () => {
            const view = await conflictThenFailedReload();
            fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
            expect(refetchMock).toHaveBeenCalledTimes(1);
            view.rerender(<Provider store={store}><ApprovalPolicyPage /></Provider>);
            expect(apply().disabled).toBe(true);
            policyState = { policy: { po_approval_enabled: true, revision: "persisted:4" }, isReady: true, isLoading: false, isError: false, isFetching: false };
            view.rerender(<Provider store={store}><ApprovalPolicyPage /></Provider>);
            expect(screen.getByText(/Mode tersimpan sekarang: Aktif/)).toBeDefined();
            expect(apply().disabled).toBe(false);
            expect(reason().value).toBe("Tim kecil");
        });

        test("while the reload is running, the write is off and the cached mode is not named", async () => {
            const view = await conflictThenFailedReload();
            policyState = { ...policyState, isError: false, isFetching: true };
            view.rerender(<Provider store={store}><ApprovalPolicyPage /></Provider>);
            expect(screen.getByText(/Memuat pengaturan terbaru/)).toBeDefined();
            expect(screen.queryByText(/Mode tersimpan sekarang/)).toBeNull();
            expect(apply().disabled).toBe(true);
        });
    });

    test("layout: a full-width page root, one h1, a labelled section, a compact form, and the finishing action in a footer (DS-L01, DS-B02)", () => {
        const { container } = renderPage();
        const root = container.firstElementChild as HTMLElement;
        expect(root.className).toContain("w-full");
        expect(root.className).not.toMatch(/max-w-/);
        expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
        const section = screen.getByRole("region", { name: "Persetujuan PO" });
        expect(section.querySelector("form")?.className).toMatch(/max-w-/);
        const footer = section.querySelector("footer") as HTMLElement;
        expect(within(footer).getByRole("button", { name: "Terapkan" })).toBeDefined();
    });
});
