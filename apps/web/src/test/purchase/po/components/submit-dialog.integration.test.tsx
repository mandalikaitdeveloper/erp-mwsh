// @vitest-environment jsdom
// Integration proof (FS10, AC18, BR5): this file mocks the SERVICE below the hooks on purpose, so the real
// useActionPurchaseOrderCommand runs and the key that reaches the service call is the one
// asserted. The component behaviour (checklist, gating) is in submit-dialog.test.tsx, which mocks the hooks (FQ03).
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import type { PermissionKey } from "@/shared/permissions";

const submitMock = vi.fn();
const detailMock = vi.fn();
const policyMock = vi.fn();
const held = vi.hoisted(() => ({ keys: new Set<string>() }));

vi.mock("@/features/purchase/po/po.service", () => ({
    submitPurchaseOrder: (...args: unknown[]) => submitMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
    getApprovalPolicy: (...args: unknown[]) => policyMock(...args),
}));
vi.mock("@/features/auth/use.permissions", () => {
    const has = (key: PermissionKey) => held.keys.has(key);
    return { usePermissions: () => ({ has, hasAny: (keys: PermissionKey[]) => keys.some(has), hasAll: (keys: PermissionKey[]) => keys.every(has) }) };
});
vi.mock("jotai", async () => {
    const actual = await vi.importActual<typeof import("jotai")>("jotai");
    return { ...actual, useSetAtom: () => vi.fn() };
});

import { SubmitDialog } from "@/features/purchase/po/components/actions/submit-dialog";
import { buildPurchaseOrder } from "../fixtures";

const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}>{children}</QueryClientProvider>
);

const draft = (patch: Record<string, unknown> = {}) => ({
    ...buildPurchaseOrder({ items: [{ rmSlug: "rm-a", qty: 10, price: 5 }] }),
    destination_warehouse: { slug: "wh-rm", name: "Gudang RM" },
    completeness_missing: [],
    ...patch,
});

function renderDialog(po = draft()) {
    detailMock.mockResolvedValue(po);
    return render(<SubmitDialog open onOpenChange={vi.fn()} po={po} />, { wrapper });
}

beforeEach(() => {
    submitMock.mockReset();
    detailMock.mockReset();
    policyMock.mockReset();
    held.keys = new Set(["purchase:po:local:order", "purchase:po:local:publish"]);
    policyMock.mockResolvedValue({ po_approval_enabled: false, revision: "inherited:disabled" });
});

// FS10, AC18: the key lives per dialog open and per payload, read from the service calls (s3-F3).
describe("SubmitDialog idempotency key lifecycle", () => {
    const keyOf = (call: number) => (submitMock.mock.calls[call] as [string, { idempotency_key: string }])[1].idempotency_key;
    const publish = async () => fireEvent.click(await screen.findByRole("button", { name: "Terbitkan PO" }));

    test("a network-error retry of the same payload sends the same key", async () => {
        submitMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline"))).mockResolvedValueOnce({ slug: "po-new" });
        renderDialog();
        await publish();
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1));
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        expect(screen.queryByRole("button", { name: "Terbitkan PO" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(2));
        expect(keyOf(1)).toBe(keyOf(0));
        expect(submitMock.mock.calls[1]?.[1]).toEqual(submitMock.mock.calls[0]?.[1]);
    });

    test("a version change sends a new key", async () => {
        submitMock.mockRejectedValue(new ApiClientError(422, "Ditolak", { code: "VALIDATION_ERROR" }));
        const po = draft();
        const view = renderDialog(po);
        await publish();
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1));
        expect(await screen.findByText("Ditolak")).toBeDefined();
        view.rerender(<SubmitDialog open onOpenChange={vi.fn()} po={{ ...po, version: 2 }} />);
        await publish();
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(2));
        expect(keyOf(1)).not.toBe(keyOf(0));
        expect(submitMock.mock.calls[1]?.[1]).toMatchObject({ expected_version: 2 });
    });

    test("a version change during an uncertain attempt cannot send a new body", async () => {
        submitMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline"))).mockResolvedValueOnce({ slug: "po-new" });
        const po = draft();
        const view = renderDialog(po);
        await publish();
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        view.rerender(<SubmitDialog open onOpenChange={vi.fn()} po={{ ...po, version: 2 }} />);
        expect(screen.queryByRole("button", { name: "Terbitkan PO" })).toBeNull();
        expect(submitMock).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(2));
        expect(submitMock.mock.calls[1]?.[1]).toEqual(submitMock.mock.calls[0]?.[1]);
        expect(submitMock.mock.calls[1]?.[1]).toMatchObject({ expected_version: 1 });
    });

    test("a success renews the key", async () => {
        submitMock.mockResolvedValue({ slug: "po-new" });
        renderDialog();
        await publish();
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1));
        await publish();
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(2));
        expect(keyOf(1)).not.toBe(keyOf(0));
    });

    test("closing and reopening the dialog sends a new key", async () => {
        submitMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline"))).mockResolvedValueOnce({ slug: "po-new" });
        const po = draft();
        const onOpenChange = vi.fn();
        detailMock.mockResolvedValue(po);
        const view = render(<SubmitDialog open onOpenChange={onOpenChange} po={po} />, { wrapper });
        await publish();
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1));
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        const confirm = await screen.findByRole("dialog", { name: "Tutup tanpa memastikan status?" });
        fireEvent.click(within(confirm).getByRole("button", { name: "Tutup" }));
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        view.rerender(<SubmitDialog open={false} onOpenChange={onOpenChange} po={po} />);
        view.rerender(<SubmitDialog open onOpenChange={onOpenChange} po={po} />);
        await publish();
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(2));
        expect(keyOf(1)).not.toBe(keyOf(0));
    });
});

describe("SubmitDialog server gate (BR5)", () => {
    test("a 422 PO_INCOMPLETE replaces the checklist with the server's missing list", async () => {
        submitMock.mockRejectedValue(new ApiClientError(422, "PO belum lengkap", { code: "PO_INCOMPLETE", details: { missing: ["charges"] } }));
        renderDialog();
        fireEvent.click(await screen.findByRole("button", { name: "Terbitkan PO" }));
        expect(await screen.findByText("Tambah biaya atau aktifkan Tanpa biaya tambahan")).toBeDefined();
        expect(screen.getByTestId("checklist-Biaya tambahan").getAttribute("data-done")).toBe("false");
    });

    test("a 422 PO_INCOMPLETE refetches the detail so the editor opens with the server's missing keys (s1-F3)", async () => {
        submitMock.mockRejectedValue(new ApiClientError(422, "PO belum lengkap", { code: "PO_INCOMPLETE", details: { missing: ["items[poi-rm-a].manual_reason"] } }));
        renderDialog();
        detailMock.mockClear();
        fireEvent.click(await screen.findByRole("button", { name: "Terbitkan PO" }));
        await screen.findByText("Catatan qty beda WO wajib diisi");
        await waitFor(() => expect(detailMock).toHaveBeenCalledWith("po-new"));
    });
});
