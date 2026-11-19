/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import * as poService from "@/features/purchase/po/po.service";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { useActionPurchaseOrder, useFormPurchaseApprovalPolicy, usePurchaseApprovalPolicy } from "@/features/purchase/po/use.po";

vi.mock("@/features/purchase/po/po.service");
const service = vi.mocked(poService);

let client: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const STALE = new ApiClientError(409, "Kebijakan berubah", { success: false, code: "STALE_PURCHASE_APPROVAL_POLICY_REVISION" });
const VERSION = new ApiClientError(409, "Versi berubah", { success: false, code: "VERSION_CONFLICT" });
const KEY = "8b3c1d2e-0f6a-4b7c-9d8e-1a2b3c4d5e6f";

beforeEach(() => {
    vi.resetAllMocks();
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
});

describe("usePurchaseApprovalPolicy", () => {
    test("the mode is unknown until the server answers, and a failure is not a mode", async () => {
        service.getApprovalPolicy.mockRejectedValue(new Error("down"));
        const { result } = renderHook(() => usePurchaseApprovalPolicy(true), { wrapper });
        expect(result.current).toMatchObject({ policy: undefined, isReady: false });
        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(result.current.policy).toBeUndefined();
    });

    test("a user without the permission never calls the route", () => {
        renderHook(() => usePurchaseApprovalPolicy(false), { wrapper });
        expect(service.getApprovalPolicy).not.toHaveBeenCalled();
    });
});

describe("useFormPurchaseApprovalPolicy", () => {
    test("a saved change replaces the cached policy and refreshes settings and PO lists", async () => {
        client.setQueryData(purchasePoKeys.approvalPolicy(), { po_approval_enabled: true, revision: "inherited:enabled" });
        client.setQueryData(purchasePoKeys.settings(), { po_approval_enabled: true });
        client.setQueryData(purchasePoKeys.list({}), { items: [] });
        service.updateApprovalPolicy.mockResolvedValue({ po_approval_enabled: false, revision: "persisted:1" });
        const { result } = renderHook(() => useFormPurchaseApprovalPolicy(), { wrapper });
        await act(() => result.current.mutateAsync({ po_approval_enabled: false, expected_revision: "inherited:enabled", reason: "Tim kecil" }));
        expect(client.getQueryData(purchasePoKeys.approvalPolicy())).toEqual({ po_approval_enabled: false, revision: "persisted:1" });
        expect(client.getQueryState(purchasePoKeys.settings())?.isInvalidated).toBe(true);
        expect(client.getQueryState(purchasePoKeys.list({}))?.isInvalidated).toBe(true);
    });

    test("a stale revision refetches only the policy and keeps lists and settings untouched", async () => {
        client.setQueryData(purchasePoKeys.approvalPolicy(), { po_approval_enabled: true, revision: "inherited:enabled" });
        client.setQueryData(purchasePoKeys.settings(), { po_approval_enabled: true });
        client.setQueryData(purchasePoKeys.list({}), { items: [] });
        service.getApprovalPolicy.mockResolvedValue({ po_approval_enabled: false, revision: "persisted:4" });
        service.updateApprovalPolicy.mockRejectedValue(STALE);
        const { result } = renderHook(() => useFormPurchaseApprovalPolicy(), { wrapper });
        await act(() => result.current.mutateAsync({ po_approval_enabled: false, expected_revision: "inherited:enabled", reason: "Tim kecil" }).catch(() => undefined));
        await waitFor(() => expect(service.getApprovalPolicy).toHaveBeenCalledTimes(1));
        expect(client.getQueryState(purchasePoKeys.settings())?.isInvalidated).toBe(false);
        expect(client.getQueryState(purchasePoKeys.list({}))?.isInvalidated).toBe(false);
    });
});

describe("submit with a policy revision (BR18, BR19)", () => {
    const body = { expected_version: 2, idempotency_key: KEY, expected_policy_revision: "persisted:3" } as const;

    test("a stale policy conflict refetches the policy and the detail, and does not invalidate the lists", async () => {
        client.setQueryData(purchasePoKeys.list({}), { items: [] });
        service.submitPurchaseOrder.mockRejectedValue(STALE);
        service.getApprovalPolicy.mockResolvedValue({ po_approval_enabled: false, revision: "persisted:4" });
        service.detail.mockResolvedValue({ slug: "po-a" } as never);
        const { result } = renderHook(() => useActionPurchaseOrder(), { wrapper });
        await act(() => result.current.submit.mutateAsync({ slug: "po-a", body }).catch(() => undefined));
        await waitFor(() => expect(service.getApprovalPolicy).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(service.detail).toHaveBeenCalledWith("po-a"));
        expect(client.getQueryState(purchasePoKeys.list({}))?.isInvalidated).toBe(false);
    });

    test("an ordinary version conflict refreshes the detail but not the policy", async () => {
        service.submitPurchaseOrder.mockRejectedValue(VERSION);
        service.detail.mockResolvedValue({ slug: "po-a" } as never);
        const { result } = renderHook(() => useActionPurchaseOrder(), { wrapper });
        await act(() => result.current.submit.mutateAsync({ slug: "po-a", body }).catch(() => undefined));
        await waitFor(() => expect(service.detail).toHaveBeenCalledWith("po-a"));
        expect(service.getApprovalPolicy).not.toHaveBeenCalled();
    });
});
