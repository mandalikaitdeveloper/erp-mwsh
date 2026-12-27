/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { ApiClientError } from "@/lib/api";

const service = vi.hoisted(() => ({ bulkSubmit: vi.fn() }));
// Hook test: only the service below the hook is mocked (FQ03).
vi.mock("@/features/purchase/po/po.service", () => service);

import { useActionBulkSubmitPurchaseOrders } from "@/features/purchase/po/use.po-bulk-submit";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const body = { items: [{ slug: "po-a", expected_version: 2 }, { slug: "po-b", expected_version: 1 }], expected_policy_revision: "persisted:3" };
const answer = {
    results: [
        { slug: "po-a", po_number: null, outcome: "SUBMITTED", status: "PENDING_APPROVAL", code: null, missing: [] },
        { slug: "po-b", po_number: null, outcome: "FAILED", status: "DRAFT", code: "PO_INCOMPLETE", missing: ["items"] },
    ],
    submitted_count: 1, published_count: 0, failed_count: 1, replayed: false,
};

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
const sentKeys = (): unknown[] => service.bulkSubmit.mock.calls.map(([sent]) => (sent as { idempotency_key?: unknown }).idempotency_key);

async function send(result: { current: ReturnType<typeof useActionBulkSubmitPurchaseOrders> }, sent: typeof body): Promise<void> {
    await act(async () => {
        await result.current.mutateAsync(sent).catch(() => undefined);
    });
}

beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    service.bulkSubmit.mockReset();
});

describe("useActionBulkSubmitPurchaseOrders (BR12)", () => {
    test("sends the drafts with a UUID key and returns one result per draft", async () => {
        service.bulkSubmit.mockResolvedValueOnce(answer);
        const { result } = renderHook(() => useActionBulkSubmitPurchaseOrders(true), { wrapper });
        await send(result, body);
        expect(service.bulkSubmit.mock.calls).toEqual([[{ ...body, idempotency_key: expect.stringMatching(UUID_REGEX) }]]);
        await waitFor(() => expect(result.current.data).toEqual(answer));
    });

    test("a retry of the same payload after a network error sends the same key", async () => {
        service.bulkSubmit.mockRejectedValueOnce(new ApiClientError(0, "Request gagal (0)"));
        service.bulkSubmit.mockResolvedValueOnce(answer);
        const { result } = renderHook(() => useActionBulkSubmitPurchaseOrders(true), { wrapper });
        await send(result, body);
        await send(result, { ...body });
        const [first, second] = sentKeys();
        expect(first).toMatch(UUID_REGEX);
        expect(second).toBe(first);
    });

    test("a changed selection gets a new key", async () => {
        service.bulkSubmit.mockRejectedValueOnce(new ApiClientError(0, "Request gagal (0)"));
        service.bulkSubmit.mockResolvedValueOnce(answer);
        const { result } = renderHook(() => useActionBulkSubmitPurchaseOrders(true), { wrapper });
        await send(result, body);
        await send(result, { ...body, items: [body.items[0]!] });
        const [first, second] = sentKeys();
        expect(second).toMatch(UUID_REGEX);
        expect(second).not.toBe(first);
    });

    test("a success gets a new key for the next run of the same payload", async () => {
        service.bulkSubmit.mockResolvedValue(answer);
        const { result } = renderHook(() => useActionBulkSubmitPurchaseOrders(true), { wrapper });
        await send(result, body);
        await send(result, body);
        const [first, second] = sentKeys();
        expect(second).not.toBe(first);
    });

    test("a 409 IDEMPOTENCY_CONFLICT gets a new key for the same payload", async () => {
        service.bulkSubmit.mockRejectedValueOnce(new ApiClientError(409, "Idempotency key sudah dipakai", { code: "IDEMPOTENCY_CONFLICT" }));
        service.bulkSubmit.mockResolvedValueOnce(answer);
        const { result } = renderHook(() => useActionBulkSubmitPurchaseOrders(true), { wrapper });
        await send(result, body);
        await send(result, body);
        const [first, second] = sentKeys();
        expect(second).not.toBe(first);
    });

    test("opening the dialog again gets a new key", async () => {
        service.bulkSubmit.mockRejectedValue(new ApiClientError(0, "Request gagal (0)"));
        const { result, rerender } = renderHook(({ open }) => useActionBulkSubmitPurchaseOrders(open), { wrapper, initialProps: { open: true } });
        await send(result, body);
        rerender({ open: false });
        rerender({ open: true });
        await send(result, body);
        const [first, second] = sentKeys();
        expect(second).not.toBe(first);
    });

    test("a success invalidates the PO list keys and the forecast and candidate roots", async () => {
        service.bulkSubmit.mockResolvedValueOnce(answer);
        const spy = vi.spyOn(client, "invalidateQueries");
        const { result } = renderHook(() => useActionBulkSubmitPurchaseOrders(true), { wrapper });
        await send(result, body);
        const keys = spy.mock.calls.flatMap(([filters]) => (filters?.queryKey ? [filters.queryKey] : []));
        expect(keys).toContainEqual(["purchase-po"]);
        expect(keys).toContainEqual(["purchase-po-candidates"]);
        expect(keys).toContainEqual(["forecast-rm"]);
        expect(spy.mock.calls.find(([filters]) => filters?.queryKey?.[0] === "purchase-po")?.[0]).toMatchObject({ type: "all" });
    });

    test("a failed request invalidates nothing", async () => {
        service.bulkSubmit.mockRejectedValueOnce(new ApiClientError(403, "Forbidden"));
        const spy = vi.spyOn(client, "invalidateQueries");
        const { result } = renderHook(() => useActionBulkSubmitPurchaseOrders(true), { wrapper });
        await send(result, body);
        expect(spy).not.toHaveBeenCalled();
        await waitFor(() => expect(result.current.error).toBeInstanceOf(ApiClientError));
    });
});
