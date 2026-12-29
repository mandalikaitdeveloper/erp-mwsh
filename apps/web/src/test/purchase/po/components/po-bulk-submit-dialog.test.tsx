// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { actAsTokenAtom, currentUserAtom } from "@/features/auth/auth.store";
import { notificationAtom } from "@/shared/store";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

const service = vi.hoisted(() => ({ bulkSubmit: vi.fn() }));
const policyState = vi.hoisted(() => ({ refetch: vi.fn(), isError: false, policy: { po_approval_enabled: true, revision: "persisted:3" } as { po_approval_enabled: boolean; revision: string } | undefined }));
const held = new Set<string>();

// FQ03: the dialog runs the real outcome hook; only the service below it and the policy read are faked.
vi.mock("@/features/purchase/po/po.service", () => service);
vi.mock("@/features/purchase/po/use.po", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/features/purchase/po/use.po")>();
    return {
        ...actual,
        usePurchaseApprovalPolicy: () => ({ policy: policyState.policy, isReady: policyState.policy !== undefined, isLoading: false, isError: policyState.isError, isFetching: false, refetch: policyState.refetch }),
    };
});
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, to }: { children?: ReactNode; to?: string }) => <a data-to={to}>{children}</a> }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({
    has: (key: string) => held.has(key),
    hasAll: (keys: readonly string[]) => keys.every((key) => held.has(key)),
}) }));

import { PurchaseOrderBulkSubmitAction } from "@/features/purchase/po/components/po-bulk-submit-dialog";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const user = { id: "u1", email: "a@b.com", status: "ACTIVE", role: "STAFF", permissions: [], profile: { first_name: "Mika", last_name: null, photo: null } } as const;

const rowsOf = (count: number) => Array.from({ length: count }, (_, index) => ({
    slug: `po-${index + 1}`, version: index + 2, category: "LOCAL" as const, po_number: null,
})) as unknown as ResponsePurchaseOrderDTO[];

const ok = (slug: string) => ({ slug, po_number: null, outcome: "SUBMITTED" as const, status: "PENDING_APPROVAL" as const, code: null, missing: [], message: null });
const failed = (slug: string) => ({ slug, po_number: null, outcome: "FAILED" as const, status: "DRAFT" as const, code: "PO_INCOMPLETE" as const, missing: ["expected_delivery_date"], message: null });

let store: ReturnType<typeof createStore>;
let client: QueryClient;
const onClear = vi.fn();
const onResolved = vi.fn();

function renderAction(count: number) {
    return render(
        <Provider store={store}>
            <QueryClientProvider client={client}>
                <PurchaseOrderBulkSubmitAction rows={rowsOf(count)} onClear={onClear} onResolved={onResolved} />
            </QueryClientProvider>
        </Provider>,
    );
}
const openDialog = (count: number) => {
    renderAction(count);
    fireEvent.click(screen.getByRole("button", { name: `Ajukan Persetujuan (${count})` }));
};
const confirm = () => fireEvent.click(screen.getByRole("button", { name: "Ajukan" }));

beforeEach(() => {
    held.clear();
    held.add("purchase:po:local:order");
    policyState.policy = { po_approval_enabled: true, revision: "persisted:3" };
    policyState.isError = false;
    store = createStore();
    store.set(currentUserAtom, { ...user, permissions: [] });
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    for (const mock of [service.bulkSubmit, onClear, onResolved, policyState.refetch]) mock.mockReset();
});
afterEach(cleanup);

describe("toolbar action (BR12, AC29, AC30)", () => {
    test("shows 'Ajukan Persetujuan (3)' with 3 selected", () => {
        renderAction(3);
        expect(screen.getByRole("button", { name: "Ajukan Persetujuan (3)" })).toBeDefined();
    });

    test("AC29: 100 selected is allowed, 101 is disabled with the reason 'Pilih maksimal 100 PO'", () => {
        renderAction(100);
        expect(screen.getByRole("button", { name: "Ajukan Persetujuan (100)" }).hasAttribute("disabled")).toBe(false);
        expect(screen.queryByText("Pilih maksimal 100 PO")).toBeNull();
        cleanup();
        renderAction(101);
        expect(screen.getByRole("button", { name: "Ajukan Persetujuan (101)" }).hasAttribute("disabled")).toBe(true);
        expect(screen.getByText("Pilih maksimal 100 PO")).toBeDefined();
    });

    test("AC30: the action is hidden under act-as", () => {
        store.set(actAsTokenAtom, "act-as-token");
        renderAction(3);
        expect(screen.queryByRole("button", { name: /Ajukan Persetujuan/ })).toBeNull();
    });

    test("the action is hidden without the order key of any category", () => {
        held.clear();
        held.add("purchase:po:local:read");
        renderAction(3);
        expect(screen.queryByRole("button", { name: /Ajukan Persetujuan/ })).toBeNull();
    });

    test("with no row selected there is no action", () => {
        renderAction(0);
        expect(screen.queryByRole("button", { name: /Ajukan Persetujuan/ })).toBeNull();
    });
});

describe("Ajukan dialog (BR12, AC14)", () => {
    test("the title names the count, and the text says each PO is checked on its own", () => {
        openDialog(5);
        expect(screen.getByRole("dialog", { name: "Ajukan 5 PO untuk persetujuan?" })).toBeDefined();
        expect(screen.getByText("Setiap PO dicek sendiri. PO yang belum lengkap tidak diajukan dan tampil di hasil.")).toBeDefined();
    });

    test("Ajukan sends slug and version of each selected PO, the policy revision, and one UUID key", async () => {
        service.bulkSubmit.mockResolvedValueOnce({ results: [ok("po-1"), ok("po-2")], submitted_count: 2, published_count: 0, failed_count: 0, replayed: false });
        openDialog(2);
        confirm();
        await waitFor(() => expect(service.bulkSubmit).toHaveBeenCalledTimes(1));
        expect(service.bulkSubmit.mock.calls[0]?.[0]).toEqual({
            items: [{ slug: "po-1", expected_version: 2 }, { slug: "po-2", expected_version: 3 }],
            expected_policy_revision: "persisted:3",
            idempotency_key: expect.stringMatching(UUID),
        });
    });

    test("Ajukan waits for the policy revision", () => {
        policyState.policy = undefined;
        openDialog(2);
        expect(screen.getByRole("button", { name: "Memuat pengaturan..." }).hasAttribute("disabled")).toBe(true);
        expect(service.bulkSubmit).not.toHaveBeenCalled();
    });

    test("AC14: all passed shows the toast '<n> PO diajukan', closes the dialog, and prunes the selection", async () => {
        service.bulkSubmit.mockResolvedValueOnce({ results: [ok("po-1"), ok("po-2"), ok("po-3")], submitted_count: 3, published_count: 0, failed_count: 0, replayed: false });
        openDialog(3);
        confirm();
        await waitFor(() => expect(store.get(notificationAtom).message).toBe("3 PO diajukan"));
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(onResolved).toHaveBeenCalledTimes(1);
        expect(onResolved.mock.calls[0]?.[0].results).toHaveLength(3);
    });

    test("with the approval setting off the toast says '<n> PO terbit'", async () => {
        service.bulkSubmit.mockResolvedValueOnce({
            results: [{ ...ok("po-1"), outcome: "PUBLISHED" as const, po_number: "PO-001", status: "ORDERED" as const }],
            submitted_count: 0, published_count: 1, failed_count: 0, replayed: false,
        });
        openDialog(1);
        confirm();
        await waitFor(() => expect(store.get(notificationAtom).message).toBe("1 PO terbit"));
    });

    test("AC14: any failed opens 'Hasil Ajukan Persetujuan' with each failed PO and its cause", async () => {
        service.bulkSubmit.mockResolvedValueOnce({ results: [ok("po-1"), failed("po-2")], submitted_count: 1, published_count: 0, failed_count: 1, replayed: false });
        openDialog(2);
        confirm();
        expect(await screen.findByRole("dialog", { name: "Hasil Ajukan Persetujuan" })).toBeDefined();
        expect(screen.queryByRole("dialog", { name: /Ajukan 2 PO/ })).toBeNull();
        expect(screen.getByText("po-2")).toBeDefined();
        expect(store.get(notificationAtom).message).toBe("");
    });

    test("AC14: the Hasil dialog names the cause of each failed PO from its missing keys", async () => {
        const incomplete = (slug: string) => ({ ...failed(slug), missing: ["expected_delivery_date", "payment_terms"] });
        service.bulkSubmit.mockResolvedValueOnce({ results: [ok("po-1"), incomplete("po-2"), incomplete("po-3")], submitted_count: 1, published_count: 0, failed_count: 2, replayed: false });
        openDialog(3);
        confirm();
        const dialog = await screen.findByRole("dialog", { name: "Hasil Ajukan Persetujuan" });
        expect(screen.getByText("po-2")).toBeDefined();
        expect(screen.getByText("po-3")).toBeDefined();
        expect(screen.getAllByText("PO belum lengkap")).toHaveLength(2);
        expect(dialog.querySelectorAll("tbody tr")).toHaveLength(2);
        for (const row of Array.from(dialog.querySelectorAll("tbody tr"))) {
            const causes = Array.from(row.querySelectorAll("li")).map((item) => item.textContent);
            expect(causes).toEqual(["ETA belum diisi", "Termin pembayaran kosong atau tidak sama dengan total supplier"]);
        }
    });

    test("Tutup of the Hasil dialog refetches the PO list and keeps only the failed PO selected", async () => {
        service.bulkSubmit.mockResolvedValueOnce({ results: [ok("po-1"), failed("po-2")], submitted_count: 1, published_count: 0, failed_count: 1, replayed: false });
        const invalidate = vi.spyOn(client, "invalidateQueries");
        openDialog(2);
        confirm();
        await screen.findByRole("dialog", { name: "Hasil Ajukan Persetujuan" });
        invalidate.mockClear();
        fireEvent.click(screen.getAllByRole("button", { name: "Tutup" })[0]!);
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["purchase-po"], type: "all" });
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(onResolved).toHaveBeenCalledTimes(1);
    });

    test("a confirmed refusal (403) shows an Alert in the dialog and keeps it open", async () => {
        service.bulkSubmit.mockRejectedValueOnce(new ApiClientError(403, "Tidak dapat mengajukan PO saat mode act-as"));
        openDialog(2);
        confirm();
        expect(await screen.findByText("Tidak dapat mengajukan PO saat mode act-as")).toBeDefined();
        expect(screen.getByRole("dialog", { name: "Ajukan 2 PO untuk persetujuan?" })).toBeDefined();
    });
});

describe("a lost answer (AC15, DS-M07)", () => {
    const lost = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));

    test("shows the strip and Kirim Ulang, and Kirim Ulang sends the same key and payload", async () => {
        service.bulkSubmit.mockRejectedValueOnce(lost());
        service.bulkSubmit.mockResolvedValueOnce({ results: [ok("po-1"), ok("po-2")], submitted_count: 2, published_count: 0, failed_count: 0, replayed: true });
        openDialog(2);
        confirm();
        expect(await screen.findByText("Jawaban server tidak diterima")).toBeDefined();
        expect(screen.queryByRole("button", { name: "Ajukan" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(service.bulkSubmit).toHaveBeenCalledTimes(2));
        const [first, second] = service.bulkSubmit.mock.calls.map(([sent]) => sent);
        expect(second.idempotency_key).toBe(first.idempotency_key);
        expect(second.items).toEqual(first.items);
        expect(second.expected_policy_revision).toBe(first.expected_policy_revision);
        await waitFor(() => expect(store.get(notificationAtom).message).toBe("2 PO diajukan"));
    });

    test("a policy change during the wait does not change the held revision on the resend", async () => {
        service.bulkSubmit.mockRejectedValueOnce(lost());
        service.bulkSubmit.mockResolvedValueOnce({ results: [ok("po-1")], submitted_count: 1, published_count: 0, failed_count: 0, replayed: true });
        openDialog(1);
        confirm();
        await screen.findByText("Jawaban server tidak diterima");
        policyState.policy = { po_approval_enabled: false, revision: "persisted:4" };
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(service.bulkSubmit).toHaveBeenCalledTimes(2));
        expect(service.bulkSubmit.mock.calls[1]?.[0].expected_policy_revision).toBe("persisted:3");
    });
});

describe("busy state of the Ajukan dialog (ui.md → States)", () => {
    test("while the request runs the button reads 'Mengajukan...' and is disabled", async () => {
        service.bulkSubmit.mockReturnValue(new Promise(() => undefined));
        openDialog(2);
        confirm();
        const busy = await screen.findByRole("button", { name: "Mengajukan..." }) as HTMLButtonElement;
        expect(busy.disabled).toBe(true);
        expect(screen.queryByRole("button", { name: "Ajukan" })).toBeNull();
    });
});
