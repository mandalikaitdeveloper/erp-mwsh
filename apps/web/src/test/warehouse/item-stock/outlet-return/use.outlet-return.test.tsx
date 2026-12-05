/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import * as service from "@/features/warehouse/item-stock/outlet-return/outlet-return.service";
import { useActionOutletReturnFG, useActionReverseOutletReturn, useActionUploadOutletReturnAttachment } from "@/features/warehouse/item-stock/outlet-return/use.outlet-return";
import { OUTLET_RETURN_QUERY_ROOT } from "@/features/warehouse/item-stock/outlet-return/outlet-return.queries";
import { ITEM_STOCK_QUERY_ROOT } from "@/features/warehouse/item-stock/stock/stock.queries";
import { ITEM_STOCK_TAB_QUERY_ROOT } from "@/features/warehouse/item-stock/tab/tab.queries";
import { ResponseItemStockOutletReturnSchema } from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return.schema";
import { ResponseItemStockOutletReturnAttachmentUploadSchema } from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return-attachment.schema";
vi.mock("@/features/warehouse/item-stock/outlet-return/outlet-return.service", () => ({ list: vi.fn(), detail: vi.fn(), create: vi.fn(), reverse: vi.fn(), upload: vi.fn(), download: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });
function setup() {
 const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
 const store = createStore();
 const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
 return { client, wrapper };
}
const row = { slug: "rtn-1", document_number: "RTN-1", status: "POSTED", version: 1, location: { slug: "loc", name: "Location" }, outlet: { slug: "outlet", code: "O", name: "Outlet" }, line_count: 1, total_qty: 1, occurred_on: "2026-12-01", reason: "Reason", notes: null, created_by: "user" };
const answer = ResponseItemStockOutletReturnSchema.parse({ document: { ...row, posted_at: "2026-12-02T01:00:00.000Z", reversed_at: null, reversed_by: null, reversal_reason: null, lines: [{ item: { id: "item-1", sku: "sku", name: "Name" }, qty: 1, return_before: 0, return_after: 1 }], attachments: [] }, replayed: false });
const uploadAnswer = ResponseItemStockOutletReturnAttachmentUploadSchema.parse({ attachment: { slug: "a", title: "Test", original_name: "a.pdf", mime_type: "application/pdf", size_bytes: 1, uploaded_by: "user", created_at: "2026-12-02T01:00:00.000Z" }, replayed: false });
const payload = { location_slug: "loc", outlet_slug: "outlet", occurred_on: "2026-12-01", reason: "Reason", lines: [{ item_id: "item-1", qty: 1 }] };
function expectInvalidation(spy: ReturnType<typeof vi.spyOn>, stock: boolean) {
 expect(spy).toHaveBeenCalledWith({ queryKey: [OUTLET_RETURN_QUERY_ROOT], type: "all" });
 if (stock) {
  expect(spy).toHaveBeenCalledWith({ queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" });
  expect(spy).toHaveBeenCalledWith({ queryKey: [ITEM_STOCK_TAB_QUERY_ROOT], type: "all" });
 }
}
it("create reuses the key for an uncertain retry and makes a new key on reopen", async () => {
 const { client, wrapper } = setup(); const invalidate = vi.spyOn(client, "invalidateQueries");
 vi.mocked(service.create).mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new Error("lost"))).mockResolvedValue(answer);
 const first = renderHook(() => useActionOutletReturnFG(), { wrapper });
 await act(async () => { await expect(first.result.current.submit(payload)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
 await act(async () => { await first.result.current.resend(); });
 const firstKey = vi.mocked(service.create).mock.calls[0][0].idempotency_key;
 expect(firstKey).toBe(vi.mocked(service.create).mock.calls[1][0].idempotency_key);
 expect(firstKey).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
 expectInvalidation(invalidate, true);
 first.unmount();
 const second = renderHook(() => useActionOutletReturnFG(), { wrapper });
 await act(async () => { await second.result.current.submit(payload); });
 expect(vi.mocked(service.create).mock.calls[2][0].idempotency_key).not.toBe(firstKey);
});
it("reverse invalidates outlet return and stock", async () => {
 const { client, wrapper } = setup(); const invalidate = vi.spyOn(client, "invalidateQueries");
 vi.mocked(service.reverse).mockResolvedValue(answer);
 const { result } = renderHook(() => useActionReverseOutletReturn("doc"), { wrapper });
 await act(async () => { await result.current.submit({ expected_version: 1, reason: "Salah" }); });
 expectInvalidation(invalidate, true);
});
it("upload invalidates outlet return", async () => {
 const { client, wrapper } = setup(); const invalidate = vi.spyOn(client, "invalidateQueries");
 vi.mocked(service.upload).mockResolvedValue(uploadAnswer);
 const { result } = renderHook(() => useActionUploadOutletReturnAttachment("doc"), { wrapper });
 await act(async () => { await result.current.submit({ file: new File(["x"], "a.pdf"), title: "Test" }); });
 expectInvalidation(invalidate, false);
 expect(invalidate).not.toHaveBeenCalledWith({ queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" });
});
it.each(["STOCK_OUTLET_NOT_SUPPLIED", "STOCK_CONDITION_INVALID"])("create resend answered with %s shows the rejection and offers no more resend (FQ08)", async (code) => {
 const { wrapper } = setup();
 vi.mocked(service.create).mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new Error("lost"))).mockRejectedValueOnce(new ApiClientError(400, "Ditolak", { code }));
 const { result } = renderHook(() => useActionOutletReturnFG(), { wrapper });
 await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
 await act(async () => { await expect(result.current.resend()).rejects.toBeInstanceOf(ApiClientError); });
 expect(result.current.postReplayRejection?.error.message).toBe("Ditolak");
 expect(result.current.canResend).toBe(false);
});
