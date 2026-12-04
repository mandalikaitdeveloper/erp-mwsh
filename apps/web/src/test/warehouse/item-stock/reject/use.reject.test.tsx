/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import * as service from "@/features/warehouse/item-stock/reject/reject.service";
import { useActionRejectFG, useActionReverseReject, useActionUploadRejectAttachment, useRejectList, useRejectDetail, downloadRejectAttachment } from "@/features/warehouse/item-stock/reject/use.reject";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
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
 return { client, wrapper, store };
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
 vi.mocked(service.upload).mockRejectedValueOnce(new ApiClientError(400, "Invalid", { code: "INVALID" })).mockResolvedValueOnce(uploadAnswer);
 const { result } = renderHook(() => useActionUploadRejectAttachment("doc"), { wrapper });
 const file = new File(["x"], "a.pdf", { type: "application/pdf" });
 await act(async () => { await expect(result.current.submit({ file, title: "Test" })).rejects.toBeInstanceOf(ApiClientError); });
 act(() => { if (result.current.firstSendFailure) result.current.acknowledge(result.current.firstSendFailure.key); });
 const other = new File(["y"], "a.pdf", { type: "application/pdf" });
 await act(async () => { await result.current.submit({ file: other, title: "Test" }); });
 expect(vi.mocked(service.upload).mock.calls[0][1].idempotency_key).not.toBe(vi.mocked(service.upload).mock.calls[1][1].idempotency_key);
});

it("shows a post-replay rejection after an uncertain create", async () => {
 const { wrapper } = setup();
 vi.mocked(service.create).mockRejectedValueOnce(unknown()).mockRejectedValueOnce(new ApiClientError(400, "Invalid", { code: "STOCK_INSUFFICIENT" }));
 const { result } = renderHook(() => useActionRejectFG(), { wrapper });
 const payload = { item_id: "item-1", location_slug: "loc", occurred_on: "2026-12-01", qty: 1, reason: "Cacat" };
 await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
 await act(async () => { await expect(result.current.resend()).rejects.toBeInstanceOf(ApiClientError); });
 expect(result.current.postReplayRejection).toBeTruthy();
});
it("does not show or resend an uncertain reverse for another document", async () => {
 const { wrapper } = setup();
 vi.mocked(service.reverse).mockRejectedValueOnce(unknown());
 const { result, rerender } = renderHook(({ slug }) => useActionReverseReject(slug), { wrapper, initialProps: { slug: "doc-a" } });
 await act(async () => { await expect(result.current.submit({ expected_version: 1, reason: "Salah" })).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
 rerender({ slug: "doc-b" });
 expect(result.current.attempt).toBeNull();
 await act(async () => { expect(await result.current.resend()).toEqual({ sent: false, reason: "blocked" }); });
 expect(service.reverse).toHaveBeenCalledTimes(1);
});

it("gates list and detail until both permissions are present", async () => {
 const { wrapper, store } = setup();
 vi.mocked(service.list).mockResolvedValue({ items: [], total: 0, page: 1, take: 25 } as never);
 vi.mocked(service.detail).mockResolvedValue(answer);
 renderHook(() => [useRejectList({ page: 1, take: 25, sortBy: "created_at", sortOrder: "desc" }), useRejectDetail("doc")], { wrapper });
 expect(service.list).not.toHaveBeenCalled(); expect(service.detail).not.toHaveBeenCalled();
 const user = { id: "u1", email: "a@b.com", status: "ACTIVE" as const, role: "STAFF", permissions: [PERMISSIONS.warehouse.itemStockFgRead], profile: { first_name: "Mika", last_name: null, photo: null } };
 act(() => store.set(currentUserAtom, user));
 expect(service.list).not.toHaveBeenCalled(); expect(service.detail).not.toHaveBeenCalled();
 act(() => store.set(currentUserAtom, { ...user, permissions: [...user.permissions, PERMISSIONS.warehouse.itemStockFgReject] }));
 await waitFor(() => { expect(service.list).toHaveBeenCalledOnce(); expect(service.detail).toHaveBeenCalledOnce(); });
});
it("downloads safely and closes the tab on failure", async () => {
 const tab = { opener: window, location: { href: "" }, close: vi.fn() } as unknown as Window;
 vi.mocked(service.download).mockResolvedValueOnce({ url: "https://example.com/file" } as never);
 await downloadRejectAttachment("doc", "file", tab);
 expect(tab.opener).toBeNull(); expect(tab.location.href).toBe("https://example.com/file");
 vi.mocked(service.download).mockResolvedValueOnce({ url: "javascript:alert(1)" } as never);
 await expect(downloadRejectAttachment("doc", "file", tab)).rejects.toThrow(); expect(tab.close).toHaveBeenCalledOnce();
});
it("reuses the key after a confirmed failure with unchanged payload", async () => {
 const { wrapper } = setup();
 vi.mocked(service.reverse).mockRejectedValueOnce(new ApiClientError(400, "Invalid", { code: "INVALID" })).mockResolvedValueOnce(answer);
 const { result } = renderHook(() => useActionReverseReject("doc"), { wrapper });
 const payload = { expected_version: 1, reason: "Salah" };
 await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiClientError); });
 act(() => { if (result.current.firstSendFailure) result.current.acknowledge(result.current.firstSendFailure.key); });
 await act(async () => { await result.current.submit(payload); });
 expect(vi.mocked(service.reverse).mock.calls[0][1].idempotency_key).toBe(vi.mocked(service.reverse).mock.calls[1][1].idempotency_key);
});
it.each(["create", "reverse"] as const)("a 409 STOCK_WAREHOUSE_FROZEN on %s ends in a first send failure and offers no resend (BR57)", async (action) => {
 const { wrapper } = setup();
 const message = "Gudang sedang stock opname SO-001.";
 const frozen = new ApiClientError(409, message, { code: "STOCK_WAREHOUSE_FROZEN", message });
 const method = action === "create" ? vi.mocked(service.create) : vi.mocked(service.reverse);
 method.mockRejectedValueOnce(frozen);
 const { result } = renderHook(() => ({ create: useActionRejectFG(), reverse: useActionReverseReject("doc") }), { wrapper });
 await act(async () => { await expect(action === "create" ? result.current.create.submit({ item_id: "item-1", location_slug: "loc", occurred_on: "2026-12-01", qty: 1, reason: "Cacat" }) : result.current.reverse.submit({ expected_version: 1, reason: "Salah" })).rejects.toBe(frozen); });
 const failed = result.current[action];
 expect(failed.status).toBe("failure");
 expect(failed.firstSendFailure?.error).toBe(frozen);
 expect(failed.canResend).toBe(false);
 let resent: unknown;
 await act(async () => { resent = await failed.resend(); });
 expect(resent).toEqual({ sent: false, reason: "blocked" });
 expect(method).toHaveBeenCalledTimes(1);
});
it.each([["reverse", "STALE_VERSION"], ["upload", "DOCUMENT_LIMIT_REACHED"], ["upload", "DOCUMENT_FILE_INVALID"]] as const)("shows %s post-replay rejection", async (action, code) => {
 const { wrapper } = setup();
 const method = action === "reverse" ? vi.mocked(service.reverse) : vi.mocked(service.upload);
 method.mockRejectedValueOnce(unknown()).mockRejectedValueOnce(new ApiClientError(400, "Invalid", { code }));
 const { result } = renderHook(() => ({ reverse: useActionReverseReject("doc"), upload: useActionUploadRejectAttachment("doc") }), { wrapper });
 await act(async () => { if (action === "reverse") await expect(result.current.reverse.submit({ expected_version: 1, reason: "Salah" })).rejects.toBeInstanceOf(ApiOutcomeUnknownError); else await expect(result.current.upload.submit({ file: new File(["x"], "a.pdf"), title: "Test" })).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
 await act(async () => { await expect(result.current[action].resend()).rejects.toBeInstanceOf(ApiClientError); });
 expect(result.current[action].postReplayRejection).toBeTruthy();
});
