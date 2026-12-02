/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiOutcomeUnknownError } from "@/lib/api";
import * as service from "@/features/warehouse/item-stock/reject/reject.service";
import { useActionRejectFG, useActionReverseReject, useActionUploadRejectAttachment } from "@/features/warehouse/item-stock/reject/use.reject";
import { REJECT_QUERY_ROOT } from "@/features/warehouse/item-stock/reject/reject.queries";
import { ITEM_STOCK_QUERY_ROOT } from "@/features/warehouse/item-stock/stock/stock.queries";
import { ResponseItemStockRejectSchema } from "@erp/shared/warehouse/item-stock/reject/reject.schema";
import { ResponseItemStockRejectAttachmentUploadSchema } from "@erp/shared/warehouse/item-stock/reject/reject-attachment.schema";
vi.mock("@/features/warehouse/item-stock/reject/reject.service", () => ({ list: vi.fn(), detail: vi.fn(), create: vi.fn(), reverse: vi.fn(), upload: vi.fn(), download: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });
function setup() {
 const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
 const store = createStore();
 const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
 return { client, wrapper };
}
const row = { slug: "irj-1", document_number: "IRJ-1", status: "POSTED", operation: "RECLASSIFY", version: 1, item: { id: "item-1", sku: "sku", name: "Name" }, location: { slug: "loc", name: "Location" }, occurred_on: "2026-12-01", qty: 1, reason: "Cacat", notes: null, created_by: "user" };
const answer = ResponseItemStockRejectSchema.parse({ document: { ...row, posted_at: "2026-12-02T01:00:00.000Z", balances: { good: { before: 2, after: 1 }, reject: { before: 0, after: 1 } }, reversal_of: null, reversed_by: null, attachments: [] }, replayed: false });
const uploadAnswer = ResponseItemStockRejectAttachmentUploadSchema.parse({ attachment: { slug: "a", title: "Test", original_name: "a.pdf", mime_type: "application/pdf", size_bytes: 1, uploaded_by: "user", created_at: "2026-12-02T01:00:00.000Z" }, replayed: false });
const unknown = () => new ApiOutcomeUnknownError("network", new Error("lost"));
it("create resends a lost answer with the same key and invalidates stock and reject once", async () => {
 const { client, wrapper } = setup(); const invalidate = vi.spyOn(client, "invalidateQueries");
 vi.mocked(service.create).mockRejectedValueOnce(unknown()).mockResolvedValueOnce(answer);
 const { result } = renderHook(() => useActionRejectFG(), { wrapper });
 const payload = { item_id: "item-1", location_slug: "loc", occurred_on: "2026-12-01", qty: 1, reason: "Cacat" };
 await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
 expect(result.current.status).toBe("uncertain");
 await act(async () => { await result.current.resend(); });
 expect(vi.mocked(service.create).mock.calls[0][0].idempotency_key).toBe(vi.mocked(service.create).mock.calls[1][0].idempotency_key);
 expect(invalidate.mock.calls.filter(([x]) => x?.queryKey?.[0] === REJECT_QUERY_ROOT)).toHaveLength(1);
 expect(invalidate.mock.calls.filter(([x]) => x?.queryKey?.[0] === ITEM_STOCK_QUERY_ROOT)).toHaveLength(1);
});
it("reverse resends a lost answer with the same key and invalidates reads", async () => {
 const { client, wrapper } = setup(); const invalidate = vi.spyOn(client, "invalidateQueries");
 vi.mocked(service.reverse).mockRejectedValueOnce(unknown()).mockResolvedValueOnce(answer);
 const { result } = renderHook(() => useActionReverseReject("doc"), { wrapper });
 await act(async () => { await expect(result.current.submit({ expected_version: 1, reason: "Salah" })).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
 await act(async () => { await result.current.resend(); });
 expect(vi.mocked(service.reverse).mock.calls[0][1].idempotency_key).toBe(vi.mocked(service.reverse).mock.calls[1][1].idempotency_key);
 expect(invalidate.mock.calls.filter(([x]) => x?.queryKey?.[0] === REJECT_QUERY_ROOT)).toHaveLength(1);
 expect(invalidate.mock.calls.filter(([x]) => x?.queryKey?.[0] === ITEM_STOCK_QUERY_ROOT)).toHaveLength(1);
});
it("upload retries a lost answer with the same file and key", async () => {
 const { wrapper } = setup(); vi.mocked(service.upload).mockRejectedValueOnce(unknown()).mockResolvedValueOnce(uploadAnswer);
 const { result } = renderHook(() => useActionUploadRejectAttachment("doc"), { wrapper });
 const file = new File(["x"], "a.pdf", { type: "application/pdf" });
 await act(async () => { await expect(result.current.submit({ file, title: "Test" })).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
 await act(async () => { await result.current.resend(); });
 expect(vi.mocked(service.upload).mock.calls[0][1]).toEqual(vi.mocked(service.upload).mock.calls[1][1]);
 await waitFor(() => expect(result.current.status).toBe("success"));
});

it("upload uses a new key after the file changes following a confirmed failure", async () => {
 const { wrapper } = setup();
 const { ApiClientError } = await import("@/lib/api");
 vi.mocked(service.upload).mockRejectedValueOnce(new ApiClientError(400, "Invalid", { code: "INVALID" })).mockResolvedValueOnce(uploadAnswer);
 const { result } = renderHook(() => useActionUploadRejectAttachment("doc"), { wrapper });
 const file = new File(["x"], "a.pdf", { type: "application/pdf" });
 await act(async () => { await expect(result.current.submit({ file, title: "Test" })).rejects.toBeInstanceOf(ApiClientError); });
 act(() => { if (result.current.firstSendFailure) result.current.acknowledge(result.current.firstSendFailure.key); });
 const other = new File(["y"], "a.pdf", { type: "application/pdf" });
 await act(async () => { await result.current.submit({ file: other, title: "Test" }); });
 expect(vi.mocked(service.upload).mock.calls[0][1].idempotency_key).not.toBe(vi.mocked(service.upload).mock.calls[1][1].idempotency_key);
});
