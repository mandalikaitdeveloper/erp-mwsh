// @vitest-environment jsdom
// Stale approval mode (BR18, BR19; AC24, AC31, AC32). The real hooks run; only the service below them is mocked,
// so what reaches the service is the revision and the key the server would see.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { purchaseOrderCommandIdentity, type PurchaseOrderCommand, type PurchaseOrderCommandTarget } from "@/features/purchase/po/use.po-command";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import type { PermissionKey } from "@/shared/permissions";

const submitMock = vi.fn();
const detailMock = vi.fn();
const policyMock = vi.fn();
const notifyMock = vi.fn();
const held = vi.hoisted(() => ({ keys: new Set<string>() }));

vi.mock("@/features/purchase/po/po.service", () => ({
    submitPurchaseOrder: (...args: unknown[]) => submitMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
    getApprovalPolicy: (...args: unknown[]) => policyMock(...args),
    getPurchaseSettings: vi.fn().mockResolvedValue({ po_approval_enabled: true }),
}));
vi.mock("@/features/auth/use.permissions", () => {
    const has = (key: PermissionKey) => held.keys.has(key);
    return { usePermissions: () => ({ has, hasAny: (keys: PermissionKey[]) => keys.some(has), hasAll: (keys: PermissionKey[]) => keys.every(has) }) };
});
vi.mock("jotai", async () => {
    const actual = await vi.importActual<typeof import("jotai")>("jotai");
    return { ...actual, useSetAtom: () => notifyMock };
});

import { SubmitDialog } from "@/features/purchase/po/components/actions/submit-dialog";
import { poQueries, purchasePoKeys } from "@/features/purchase/po/po.queries";
import { buildPurchaseOrder } from "../fixtures";
import { attachFile, attachSignedPdf, fileOfSize, signedPdf, stubObjectUrls } from "./signed-document-file";

const STALE = new ApiClientError(409, "Kebijakan berubah", { success: false, code: "STALE_PURCHASE_APPROVAL_POLICY_REVISION" });
const ENABLED_3 = { po_approval_enabled: true, revision: "persisted:3" };
const DISABLED_4 = { po_approval_enabled: false, revision: "persisted:4" };
const DISABLED_2 = { po_approval_enabled: false, revision: "persisted:2" };
const ENABLED_5 = { po_approval_enabled: true, revision: "persisted:5" };

const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}>{children}</QueryClientProvider>
);
const po = () => ({ ...buildPurchaseOrder({ items: [{ rmSlug: "rm-a", qty: 10, price: 5 }] }), destination_warehouse: { slug: "wh-rm", name: "Gudang RM" }, completeness_missing: [] });
const keyOf = (call: number) => (submitMock.mock.calls[call] as [string, { idempotency_key: string; expected_policy_revision: string }])[1].idempotency_key;
const revisionOf = (call: number) => (submitMock.mock.calls[call] as [string, { expected_policy_revision: string }])[1].expected_policy_revision;

// The publish needs the signed document (BR6): attach one, wait for the button, then click.
const publish = async () => {
    await screen.findByRole("button", { name: "Terbitkan PO" });
    attachSignedPdf();
    await waitFor(() => expect(screen.getByRole("button", { name: "Terbitkan PO" })).toHaveProperty("disabled", false));
    fireEvent.click(screen.getByRole("button", { name: "Terbitkan PO" }));
};

function renderDialog() {
    detailMock.mockResolvedValue(po());
    return render(<SubmitDialog open onOpenChange={vi.fn()} po={po()} />, { wrapper });
}

beforeEach(() => {
    for (const mock of [submitMock, detailMock, policyMock]) mock.mockReset();
    held.keys = new Set(["purchase:po:local:order", "purchase:po:local:publish"]);
    notifyMock.mockReset();
    stubObjectUrls();
});

describe("submit carries the policy revision the buyer saw", () => {
    test("a lost publish answer keeps the dialog open and reuses the same key", async () => {
        policyMock.mockResolvedValue(DISABLED_2);
        submitMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline"))).mockResolvedValueOnce(po());
        renderDialog();
        await publish();
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(2));
        expect(submitMock.mock.calls[0]?.[1]).toEqual(submitMock.mock.calls[1]?.[1]);
    });
    test("a restored uncertain publish keeps its title when policy is unavailable", async () => {
        policyMock.mockRejectedValue(new Error("offline"));
        function Harness() {
            const slot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
            if (!slot.get()) {
                const payload = { kind: "submit" as const, body: { expected_version: 1, expected_policy_revision: "persisted:2" } };
                Object.defineProperty(payload, "policyEnabled", { value: false });
                slot.claim({ key: "key", payload, identity: purchaseOrderCommandIdentity("", "po-new"), target: { slug: "po-new", kind: "submit" }, postReplayCodes: [] });
                slot.markUncertain("key", new ApiOutcomeUnknownError("network", new TypeError("offline")));
            }
            return <SubmitDialog open onOpenChange={vi.fn()} po={po()} slot={slot} />;
        }
        render(<Harness />, { wrapper });
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        expect(screen.getByRole("heading", { name: "Terbitkan PO" })).toBeDefined();
    });
    test("a restored submit dialog closes when its own attempt commits", async () => {
        const close = vi.fn();
        function Harness() {
            const slot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
            if (!slot.get() && !slot.committedKey) {
                const payload = { kind: "submit" as const, body: { expected_version: 1, expected_policy_revision: "persisted:2" } };
                Object.defineProperty(payload, "policyEnabled", { value: false });
                slot.claim({ key: "key", payload, identity: purchaseOrderCommandIdentity("", "po-new"), target: { slug: "po-new", kind: "submit" }, postReplayCodes: [] });
                slot.markUncertain("key", new ApiOutcomeUnknownError("network", new TypeError("offline")));
            }
            return <><button type="button" onClick={() => slot.release("key", true)}>Commit attempt</button><SubmitDialog open onOpenChange={close} po={po()} slot={slot} /></>;
        }
        render(<Harness />, { wrapper });
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        fireEvent.click(screen.getByText("Commit attempt"));
        await waitFor(() => expect(close).toHaveBeenCalledWith(false));
    });
    test("a confirmed submit reports success even when the detail refresh fails", async () => {
        policyMock.mockResolvedValue(DISABLED_2);
        submitMock.mockResolvedValueOnce(po());
        const close = vi.fn();
        const refresh = vi.fn();
        render(<SubmitDialog open onOpenChange={close} po={po()} onRefreshResult={refresh} />, { wrapper });
        await publish();
        await waitFor(() => expect(close).toHaveBeenCalledWith(false));
        expect(notifyMock).toHaveBeenCalledWith(expect.objectContaining({ message: "PO diterbitkan." }));
        await waitFor(() => expect(refresh).toHaveBeenCalledWith(false));
    });
    test("Ajukan sends the revision of the enabled policy", async () => {
        policyMock.mockResolvedValue(ENABLED_3);
        submitMock.mockResolvedValue(po());
        renderDialog();
        fireEvent.click(await screen.findByRole("button", { name: "Ajukan approval" }));
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1));
        expect(revisionOf(0)).toBe("persisted:3");
    });

    test("an inherited revision is sent as it is", async () => {
        policyMock.mockResolvedValue({ po_approval_enabled: false, revision: "inherited:disabled" });
        submitMock.mockResolvedValue(po());
        renderDialog();
        await publish();
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1));
        expect(revisionOf(0)).toBe("inherited:disabled");
    });
});

describe("a mode change after the buyer opened the action (BR19)", () => {
    test("a stale policy refresh also invalidates purchase settings", async () => {
        policyMock.mockResolvedValueOnce(ENABLED_3).mockResolvedValue(DISABLED_4);
        submitMock.mockRejectedValueOnce(STALE);
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const invalidate = vi.spyOn(client, "invalidateQueries");
        render(<QueryClientProvider client={client}><SubmitDialog open onOpenChange={vi.fn()} po={po()} /></QueryClientProvider>);
        fireEvent.click(await screen.findByRole("button", { name: "Ajukan approval" }));
        await waitFor(() => expect(invalidate).toHaveBeenCalledWith(expect.objectContaining({ queryKey: purchasePoKeys.settings() })));
    });
    test("AC24: saw Ajukan, approval is now off: the draft stays, the view reloads, and Terbitkan needs a new confirmation", async () => {
        policyMock.mockResolvedValueOnce(ENABLED_3).mockResolvedValue(DISABLED_4);
        submitMock.mockRejectedValueOnce(STALE);
        renderDialog();
        fireEvent.click(await screen.findByRole("button", { name: "Ajukan approval" }));
        expect(await screen.findByRole("button", { name: "Terbitkan PO" })).toBeDefined();
        expect(screen.getByText(/Pengaturan persetujuan PO berubah/)).toBeDefined();
        expect(screen.getByText(/Aksi sekarang: Terbitkan PO/)).toBeDefined();
        // The rejected confirmation published nothing and nothing re-sent it.
        expect(submitMock).toHaveBeenCalledTimes(1);

        submitMock.mockResolvedValue(po());
        // The refreshed mode publishes, so the file field appears now (BR6).
        await publish();
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(2));
        expect(revisionOf(1)).toBe("persisted:4");
        expect(keyOf(1)).not.toBe(keyOf(0));
    });

    test("AC31: saw Terbitkan, approval is now on: the draft stays until the buyer confirms the refreshed Ajukan", async () => {
        policyMock.mockResolvedValueOnce(DISABLED_2).mockResolvedValue(ENABLED_5);
        submitMock.mockRejectedValueOnce(STALE);
        renderDialog();
        await publish();
        expect(await screen.findByRole("button", { name: "Ajukan approval" })).toBeDefined();
        expect(screen.getByText(/Aksi sekarang: Ajukan approval/)).toBeDefined();
        expect(submitMock).toHaveBeenCalledTimes(1);

        submitMock.mockResolvedValue(po());
        fireEvent.click(screen.getByRole("button", { name: "Ajukan approval" }));
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(2));
        expect(revisionOf(1)).toBe("persisted:5");
    });

    test("AC32: a buyer without publish access sees why, gets no action, and the draft is unchanged", async () => {
        held.keys = new Set(["purchase:po:local:order"]);
        policyMock.mockResolvedValueOnce(ENABLED_3).mockResolvedValue(DISABLED_4);
        submitMock.mockRejectedValueOnce(STALE);
        renderDialog();
        fireEvent.click(await screen.findByRole("button", { name: "Ajukan approval" }));
        expect(await screen.findByText("Anda tidak punya akses menerbitkan PO")).toBeDefined();
        expect(screen.queryByRole("button", { name: "Terbitkan PO" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Ajukan approval" })).toBeNull();
        expect(submitMock).toHaveBeenCalledTimes(1);
        // The mode notice must not ask for a confirmation that this buyer cannot give.
        expect(screen.queryByText(/Konfirmasi lagi untuk melanjutkan/)).toBeNull();
    });

    test("a buyer who can confirm the refreshed action is asked to confirm it", async () => {
        policyMock.mockResolvedValueOnce(ENABLED_3).mockResolvedValue(DISABLED_4);
        submitMock.mockRejectedValueOnce(STALE);
        renderDialog();
        fireEvent.click(await screen.findByRole("button", { name: "Ajukan approval" }));
        expect(await screen.findByText(/Konfirmasi lagi untuk melanjutkan/)).toBeDefined();
    });

    test("an ordinary version conflict is not a mode change: no mode notice", async () => {
        policyMock.mockResolvedValue(ENABLED_3);
        submitMock.mockRejectedValueOnce(new ApiClientError(409, "Versi berubah", { success: false, code: "VERSION_CONFLICT" }));
        renderDialog();
        fireEvent.click(await screen.findByRole("button", { name: "Ajukan approval" }));
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1));
        expect(screen.queryByText(/Pengaturan persetujuan PO berubah/)).toBeNull();
    });
    test("a stale version holds submit until the detail is reloaded", async () => {
        policyMock.mockResolvedValue(ENABLED_3);
        submitMock.mockRejectedValueOnce(new ApiClientError(409, "Versi berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
        renderDialog();
        fireEvent.click(await screen.findByRole("button", { name: "Ajukan approval" }));
        expect(await screen.findByRole("button", { name: "Muat Ulang Data" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Ajukan approval" }).hasAttribute("disabled")).toBe(true);
    });
});

describe("the policy reload after a stale revision fails (F)", () => {
    const reloadFailure = new ApiClientError(500, "Gagal memuat");

    test("the rejected revision stays unconfirmable with a clear failure, and a retry that fails keeps it so, until a different revision loads", async () => {
        policyMock.mockResolvedValueOnce(ENABLED_3).mockRejectedValue(reloadFailure);
        submitMock.mockRejectedValueOnce(STALE);
        renderDialog();
        fireEvent.click(await screen.findByRole("button", { name: "Ajukan approval" }));
        const alert = await screen.findByText(/Pengaturan terbaru belum berhasil dimuat/);
        expect(alert).toBeDefined();
        expect(screen.queryByRole("button", { name: "Ajukan approval" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Terbitkan PO" })).toBeNull();
        expect(screen.queryByText(/Aksi sekarang/)).toBeNull();
        expect(submitMock).toHaveBeenCalledTimes(1);

        // The retry fails again: still no confirmation, and the rejected revision was not cleared by the click.
        const calls = policyMock.mock.calls.length;
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        await waitFor(() => expect(policyMock.mock.calls.length).toBeGreaterThan(calls));
        expect(await screen.findByText(/Pengaturan terbaru belum berhasil dimuat/)).toBeDefined();
        expect(screen.queryByRole("button", { name: "Ajukan approval" })).toBeNull();
        expect(submitMock).toHaveBeenCalledTimes(1);

        // A different revision loads: only now can the buyer confirm the new action, by hand.
        policyMock.mockResolvedValue(DISABLED_4);
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(await screen.findByRole("button", { name: "Terbitkan PO" })).toBeDefined();
        expect(screen.getByText(/Aksi sekarang: Terbitkan PO/)).toBeDefined();
        expect(submitMock).toHaveBeenCalledTimes(1);
    });

    test("a reload that returns the same rejected revision is not a confirmation either", async () => {
        policyMock.mockResolvedValue(ENABLED_3);
        submitMock.mockRejectedValueOnce(STALE);
        renderDialog();
        fireEvent.click(await screen.findByRole("button", { name: "Ajukan approval" }));
        expect(await screen.findByText(/Pengaturan terbaru belum berhasil dimuat/)).toBeDefined();
        expect(screen.queryByRole("button", { name: "Ajukan approval" })).toBeNull();
    });
});

describe("the key survives an unknown response", () => {
    test("a retry of the same confirmation reuses its key and revision", async () => {
        policyMock.mockResolvedValue(ENABLED_3);
        submitMock.mockRejectedValueOnce(new ApiClientError(500, "Gagal"));
        renderDialog();
        fireEvent.click(await screen.findByRole("button", { name: "Ajukan approval" }));
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1));
        submitMock.mockResolvedValue(po());
        fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(2));
        expect(keyOf(1)).toBe(keyOf(0));
        expect(revisionOf(1)).toBe(revisionOf(0));
    });
});

describe("a failed policy refetch with an old revision in the cache (S14-F1)", () => {
    test("holds the confirmation, shows the retry, and enables the action after a successful retry", async () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        client.setQueryData(poQueries.approvalPolicy().queryKey, ENABLED_3);
        policyMock.mockRejectedValueOnce(new ApiClientError(500, "Gagal", { success: false, code: "INTERNAL" })).mockResolvedValue(ENABLED_5);
        detailMock.mockResolvedValue(po());
        render(<SubmitDialog open onOpenChange={vi.fn()} po={po()} />, { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
        fireEvent.click(await screen.findByRole("button", { name: "Coba lagi" }));
        // The failed refetch never confirmed the cached revision.
        expect(submitMock).not.toHaveBeenCalled();
        expect(await screen.findByRole("button", { name: "Ajukan approval" })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Coba lagi" })).toBeNull();
        submitMock.mockResolvedValue(po());
        fireEvent.click(screen.getByRole("button", { name: "Ajukan approval" }));
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1));
        expect(revisionOf(0)).toBe("persisted:5");
    });

    test("no confirm button is offered while the refetch has failed", async () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        client.setQueryData(poQueries.approvalPolicy().queryKey, ENABLED_3);
        policyMock.mockRejectedValue(new ApiClientError(500, "Gagal", { success: false, code: "INTERNAL" }));
        detailMock.mockResolvedValue(po());
        render(<SubmitDialog open onOpenChange={vi.fn()} po={po()} />, { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
        expect(await screen.findByRole("button", { name: "Coba lagi" })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Ajukan approval" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Terbitkan PO" })).toBeNull();
    });
});

describe("a failed policy refetch after a revision was confirmed (R2-F1)", () => {
    test("hides the action and shows retry; a successful retry restores the action", async () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        policyMock.mockResolvedValueOnce(ENABLED_3);
        detailMock.mockResolvedValue(po());
        render(<SubmitDialog open onOpenChange={vi.fn()} po={po()} />, { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
        expect(await screen.findByRole("button", { name: "Ajukan approval" })).toBeDefined();
        policyMock.mockRejectedValueOnce(new ApiClientError(500, "Gagal", { success: false, code: "INTERNAL" })).mockResolvedValue(ENABLED_3);
        await client.refetchQueries({ queryKey: poQueries.approvalPolicy().queryKey });
        fireEvent.click(await screen.findByRole("button", { name: "Coba lagi" }));
        expect(screen.queryByRole("button", { name: "Ajukan approval" })).toBeNull();
        expect(await screen.findByRole("button", { name: "Ajukan approval" })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Coba lagi" })).toBeNull();
    });
});

describe("a retry of a failed policy refetch (R3-F1)", () => {
    test("keeps the action hidden while the retry is pending and restores it after success", async () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        policyMock.mockResolvedValueOnce(ENABLED_3);
        detailMock.mockResolvedValue(po());
        render(<SubmitDialog open onOpenChange={vi.fn()} po={po()} />, { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
        expect(await screen.findByRole("button", { name: "Ajukan approval" })).toBeDefined();
        policyMock.mockRejectedValueOnce(new ApiClientError(500, "Gagal", { success: false, code: "INTERNAL" }));
        await client.refetchQueries({ queryKey: poQueries.approvalPolicy().queryKey });
        let release!: (value: typeof ENABLED_3) => void;
        policyMock.mockReturnValueOnce(new Promise((resolve) => { release = resolve; }));
        fireEvent.click(await screen.findByRole("button", { name: "Coba lagi" }));
        expect(await screen.findByRole("button", { name: "Memuat ulang..." })).toHaveProperty("disabled", true);
        expect(screen.queryByRole("button", { name: "Ajukan approval" })).toBeNull();
        release(ENABLED_3);
        expect(await screen.findByRole("button", { name: "Ajukan approval" })).toHaveProperty("disabled", false);
    });
});

// PU3 T48: with the approval setting off the publish holds the signed document (BR6, AC9).
describe("publish with the signed document (PU3)", () => {
    const REASON = "Lampirkan Dokumen PO TTD CSCO";
    const publishButton = () => screen.getByRole("button", { name: "Terbitkan PO" });

    test("AC9: Terbitkan PO stays disabled without a file, then sends the file with the policy revision", async () => {
        policyMock.mockResolvedValue(DISABLED_2);
        submitMock.mockResolvedValueOnce(po());
        renderDialog();
        await screen.findByRole("button", { name: "Terbitkan PO" });
        expect(publishButton().hasAttribute("disabled")).toBe(true);
        expect(screen.getByText(REASON)).toBeDefined();
        const file = attachFile(signedPdf());
        await waitFor(() => expect(publishButton().hasAttribute("disabled")).toBe(false));
        fireEvent.click(publishButton());
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1));
        expect(submitMock.mock.calls[0]?.[1]).toEqual({ expected_version: 1, expected_policy_revision: "persisted:2", document: file, idempotency_key: expect.any(String) });
    });

    test("with the approval setting on the dialog has no upload and sends no document", async () => {
        policyMock.mockResolvedValue(ENABLED_3);
        submitMock.mockResolvedValueOnce(po());
        renderDialog();
        const button = await screen.findByRole("button", { name: "Ajukan approval" });
        await waitFor(() => expect(button.hasAttribute("disabled")).toBe(false));
        expect(document.querySelector('input[type="file"]')).toBeNull();
        expect(screen.queryByText("Dokumen PO TTD CSCO")).toBeNull();
        expect(screen.queryByText(REASON)).toBeNull();
        fireEvent.click(button);
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1));
        expect(submitMock.mock.calls[0]?.[1]).not.toHaveProperty("document");
    });

    test("a lost answer resends the same key and the same file", async () => {
        policyMock.mockResolvedValue(DISABLED_2);
        submitMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline"))).mockResolvedValueOnce(po());
        renderDialog();
        await screen.findByRole("button", { name: "Terbitkan PO" });
        const file = attachFile(signedPdf());
        await waitFor(() => expect(publishButton().hasAttribute("disabled")).toBe(false));
        fireEvent.click(publishButton());
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(2));
        const [first, second] = submitMock.mock.calls.map((call) => call[1] as { idempotency_key: string; document: File });
        expect(second?.idempotency_key).toBe(first?.idempotency_key);
        expect(first?.document).toBe(file);
        expect(second?.document).toBe(file);
    });

    test("a 422 SIGNED_DOCUMENT_INVALID shows at the file field and holds the button until another file is picked", async () => {
        policyMock.mockResolvedValue(DISABLED_2);
        submitMock.mockRejectedValueOnce(new ApiClientError(422, "Isi file bukan PDF, JPG, atau PNG", { code: "SIGNED_DOCUMENT_INVALID" }));
        renderDialog();
        await screen.findByRole("button", { name: "Terbitkan PO" });
        attachFile(signedPdf());
        await waitFor(() => expect(publishButton().hasAttribute("disabled")).toBe(false));
        fireEvent.click(publishButton());
        expect((await screen.findByText("Isi file bukan PDF, JPG, atau PNG")).tagName).toBe("P");
        expect(publishButton().hasAttribute("disabled")).toBe(true);
        attachFile(signedPdf("po-signed-2.pdf"));
        await waitFor(() => expect(publishButton().hasAttribute("disabled")).toBe(false));
    });

    test("a refused file type shows the field message and keeps the button disabled", async () => {
        policyMock.mockResolvedValue(DISABLED_2);
        renderDialog();
        await screen.findByRole("button", { name: "Terbitkan PO" });
        attachFile(fileOfSize("virus.exe", "application/x-msdownload", 1024));
        expect((await screen.findByText("Format harus PDF, JPG, atau PNG")).tagName).toBe("P");
        expect(publishButton().hasAttribute("disabled")).toBe(true);
    });

    test("Batal drops the file and sends nothing", async () => {
        policyMock.mockResolvedValue(DISABLED_2);
        const close = vi.fn();
        render(<SubmitDialog open onOpenChange={close} po={po()} />, { wrapper });
        await screen.findByRole("button", { name: "Terbitkan PO" });
        attachFile(signedPdf());
        await screen.findByText("po-signed.pdf");
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(close).toHaveBeenCalledWith(false);
        expect(screen.queryByText("po-signed.pdf")).toBeNull();
        expect(submitMock).not.toHaveBeenCalled();
    });

    test("the button reads Menerbitkan... while the request runs", async () => {
        policyMock.mockResolvedValue(DISABLED_2);
        submitMock.mockReturnValueOnce(new Promise(() => undefined));
        renderDialog();
        await screen.findByRole("button", { name: "Terbitkan PO" });
        attachFile(signedPdf());
        await waitFor(() => expect(publishButton().hasAttribute("disabled")).toBe(false));
        fireEvent.click(publishButton());
        expect((await screen.findByRole("button", { name: "Menerbitkan..." })).hasAttribute("disabled")).toBe(true);
    });
});
