/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiOutcomeUnknownError } from "@/lib/api";
import * as service from "@/features/warehouse/item-stock/outlet-return/outlet-return.service";
import { downloadOutletReturnAttachment, useActionOutletReturnFG, useActionReverseOutletReturn, useActionUploadOutletReturnAttachment } from "@/features/warehouse/item-stock/outlet-return/use.outlet-return";
import { OUTLET_RETURN_QUERY_ROOT } from "@/features/warehouse/item-stock/outlet-return/outlet-return.queries";
import { ITEM_STOCK_QUERY_ROOT } from "@/features/warehouse/item-stock/stock/stock.queries";
import { ITEM_STOCK_TAB_QUERY_ROOT } from "@/features/warehouse/item-stock/tab/tab.queries";
import { describeOutcomePaths, requestKey, STOCK_REVERSE_CODES, STOCK_UPLOAD_CODES, STOCK_WRITE_CODES, unknownOutcome } from "../shared/outcome-paths";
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

const reversePayload = { expected_version: 1, reason: "Salah" };
describeOutcomePaths({
 label: "outlet return create", useHook: () => useActionOutletReturnFG(), payload: () => payload, keyOf: (call) => requestKey(call[0]),
 codes: [...STOCK_WRITE_CODES, "STOCK_OUTLET_NOT_SUPPLIED", "STOCK_CONDITION_INVALID"], frozen: true, scoped: false,
 service: { lose: () => vi.mocked(service.create).mockRejectedValueOnce(unknownOutcome()), succeed: () => vi.mocked(service.create).mockResolvedValueOnce(answer), fail: (error) => vi.mocked(service.create).mockRejectedValueOnce(error), calls: () => vi.mocked(service.create).mock.calls },
});
describeOutcomePaths({
 label: "outlet return reverse", useHook: (slug) => useActionReverseOutletReturn(slug), payload: () => reversePayload, keyOf: (call) => requestKey(call[1]),
 codes: STOCK_REVERSE_CODES, frozen: true, scoped: true,
 service: { lose: () => vi.mocked(service.reverse).mockRejectedValueOnce(unknownOutcome()), succeed: () => vi.mocked(service.reverse).mockResolvedValueOnce(answer), fail: (error) => vi.mocked(service.reverse).mockRejectedValueOnce(error), calls: () => vi.mocked(service.reverse).mock.calls },
});
const file = new File(["x"], "a.pdf", { type: "application/pdf" });
describeOutcomePaths({
 label: "outlet return attachment upload", useHook: (slug) => useActionUploadOutletReturnAttachment(slug), payload: () => ({ file, title: "Test" }), changedPayload: () => ({ file: new File(["y"], "a.pdf", { type: "application/pdf" }), title: "Test" }), keyOf: (call) => requestKey(call[1]),
 codes: STOCK_UPLOAD_CODES, frozen: false, scoped: true,
 service: { lose: () => vi.mocked(service.upload).mockRejectedValueOnce(unknownOutcome()), succeed: () => vi.mocked(service.upload).mockResolvedValueOnce(uploadAnswer), fail: (error) => vi.mocked(service.upload).mockRejectedValueOnce(error), calls: () => vi.mocked(service.upload).mock.calls },
});
it("downloads one attachment of the document with its own service and opens it in the tab", async () => {
 const popup = { opener: window, location: { href: "" }, close: vi.fn() };
 vi.mocked(service.download).mockResolvedValueOnce({ url: "https://example.com/file", expires_at: new Date("2026-12-02T01:00:00.000Z") });
 // reason: a stand-in for the popup window; the helper reads only opener, location.href, and close.
 await downloadOutletReturnAttachment("doc/1", "att/1", popup as unknown as Window);
 expect(vi.mocked(service.download).mock.calls).toEqual([["doc/1", "att/1"]]);
 expect(popup.location.href).toBe("https://example.com/file");
});
