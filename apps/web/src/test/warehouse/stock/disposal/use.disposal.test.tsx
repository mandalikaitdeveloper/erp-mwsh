/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiOutcomeUnknownError } from "@/lib/api";
import * as service from "@/features/warehouse/stock/disposal/disposal.service";
import { downloadDisposalAttachment, useActionDisposalFG, useActionDisposalRM, useActionUpdateDisposal, useActionCancelDisposal, useActionApproveDisposal, useActionUploadDisposalAttachment } from "@/features/warehouse/stock/disposal/use.disposal";
import { DISPOSAL_QUERY_ROOT } from "@/features/warehouse/stock/disposal/disposal.queries";
import { ITEM_STOCK_QUERY_ROOT } from "@/features/warehouse/stock/stock/stock.queries";
import { ITEM_STOCK_TAB_QUERY_ROOT } from "@/features/warehouse/stock/tab/tab.queries";
import { describeOutcomePaths, requestKey, STOCK_UPLOAD_CODES, STOCK_WRITE_CODES, unknownOutcome } from "../outcome-paths";
import { ResponseItemStockDisposalSchema } from "@erp/shared/warehouse/stock/disposal/disposal.schema";
import { ResponseItemStockDisposalAttachmentUploadSchema } from "@erp/shared/warehouse/stock/disposal/disposal-attachment.schema";
vi.mock("@/features/warehouse/stock/disposal/disposal.service", () => ({ list: vi.fn(), detail: vi.fn(), create: vi.fn(), update: vi.fn(), cancel: vi.fn(), approve: vi.fn(), upload: vi.fn(), download: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });
function setup() {
 const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
 const store = createStore();
 const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
 return { client, wrapper };
}
const row = { slug: "dsp-1", document_number: "DSP-1", status: "WAITING_APPROVAL", version: 1, location: { slug: "loc", name: "Location" }, line_count: 1, total_qty: 1, occurred_on: "2026-12-01", reason: "Reason", notes: null, created_by: "user", approved_by: null };
const answer = ResponseItemStockDisposalSchema.parse({ document: { ...row, approved_at: null, cancelled_by: null, cancelled_at: null, cancel_reason: null, lines: [{ item: { id: "item-1", sku: "sku", name: "Name" }, qty: 1, reserved_qty: 0, reject_qty: 5, reject_reserved_qty: 0 }], attachments: [] }, replayed: false });
const uploadAnswer = ResponseItemStockDisposalAttachmentUploadSchema.parse({ attachment: { slug: "a", title: "Test", original_name: "a.pdf", mime_type: "application/pdf", size_bytes: 1, uploaded_by: "user", created_at: "2026-12-02T01:00:00.000Z" }, replayed: false });
const payload = { location_slug: "loc", occurred_on: "2026-12-01", reason: "Reason", lines: [{ item_id: "item-1", qty: 1 }] };
function expectInvalidation(spy: ReturnType<typeof vi.spyOn>, stock: boolean) {
 expect(spy).toHaveBeenCalledWith({ queryKey: [DISPOSAL_QUERY_ROOT], type: "all" });
 if (stock) {
  expect(spy).toHaveBeenCalledWith({ queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" });
  expect(spy).toHaveBeenCalledWith({ queryKey: [ITEM_STOCK_TAB_QUERY_ROOT], type: "all" });
 }
}
it("create reuses the key for an uncertain retry and makes a new key on reopen", async () => {
 const { client, wrapper } = setup(); const invalidate = vi.spyOn(client, "invalidateQueries");
 vi.mocked(service.create).mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new Error("lost"))).mockResolvedValue(answer);
 const first = renderHook(() => useActionDisposalFG(), { wrapper });
 await act(async () => { await expect(first.result.current.submit(payload)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
 await act(async () => { await first.result.current.resend(); });
 expect(vi.mocked(service.create).mock.calls[0][0]).toBe("fg");
 const firstKey = vi.mocked(service.create).mock.calls[0][1].idempotency_key;
 expect(firstKey).toBe(vi.mocked(service.create).mock.calls[1][1].idempotency_key);
 expect(firstKey).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
 expectInvalidation(invalidate, true);
 first.unmount();
 const second = renderHook(() => useActionDisposalFG(), { wrapper });
 await act(async () => { await second.result.current.submit(payload); });
 expect(vi.mocked(service.create).mock.calls[2][1].idempotency_key).not.toBe(firstKey);
});
// S4-2c (BR47): the RM hooks call the same service with the rm type, and commit the same invalidations.
it("RM create sends the rm type with its own key and invalidates disposal and stock", async () => {
 const { client, wrapper } = setup(); const invalidate = vi.spyOn(client, "invalidateQueries");
 vi.mocked(service.create).mockResolvedValue(answer);
 const { result } = renderHook(() => useActionDisposalRM(), { wrapper });
 await act(async () => { await result.current.submit({ ...payload, location_slug: "gudang-qc", lines: [{ item_id: "item-1", qty: 2.5 }] }); });
 const [type, body] = vi.mocked(service.create).mock.calls[0];
 expect(type).toBe("rm");
 expect(body).toMatchObject({ location_slug: "gudang-qc", lines: [{ item_id: "item-1", qty: 2.5 }], idempotency_key: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i) });
 expectInvalidation(invalidate, true);
});
it("RM update, cancel, approve, upload, and download send the rm type", async () => {
 const { wrapper } = setup();
 vi.mocked(service.update).mockResolvedValue(answer); vi.mocked(service.cancel).mockResolvedValue(answer); vi.mocked(service.approve).mockResolvedValue(answer); vi.mocked(service.upload).mockResolvedValue(uploadAnswer);
 const update = renderHook(() => useActionUpdateDisposal("doc", "rm"), { wrapper });
 const cancel = renderHook(() => useActionCancelDisposal("doc", "rm"), { wrapper });
 const approve = renderHook(() => useActionApproveDisposal("doc", "rm"), { wrapper });
 const upload = renderHook(() => useActionUploadDisposalAttachment("doc", "rm"), { wrapper });
 await act(async () => {
  await update.result.current.mutateAsync({ expected_version: 1, occurred_on: "2026-12-15", reason: "Reason", lines: [{ item_id: "item-1", qty: 2.5 }] });
  await cancel.result.current.mutateAsync({ expected_version: 1, reason: "Reason" });
  await approve.result.current.mutateAsync({ expected_version: 1 });
  await upload.result.current.submit({ file: new File(["x"], "a.pdf"), title: "Test" });
 });
 expect(vi.mocked(service.update).mock.calls[0].slice(0, 2)).toEqual(["rm", "doc"]);
 expect(vi.mocked(service.cancel).mock.calls[0].slice(0, 2)).toEqual(["rm", "doc"]);
 expect(vi.mocked(service.approve).mock.calls[0].slice(0, 2)).toEqual(["rm", "doc"]);
 expect(vi.mocked(service.upload).mock.calls[0].slice(0, 2)).toEqual(["rm", "doc"]);
 const popup = { opener: window, location: { href: "" }, close: vi.fn() };
 vi.mocked(service.download).mockResolvedValueOnce({ url: "https://example.com/file", expires_at: new Date("2026-12-02T01:00:00.000Z") });
 // reason: a stand-in for the popup window; the helper reads only opener, location.href, and close.
 await downloadDisposalAttachment("doc/1", "att/1", popup as unknown as Window, "rm");
 expect(vi.mocked(service.download).mock.calls).toEqual([["rm", "doc/1", "att/1"]]);
});
it("update invalidates disposal and stock", async () => {
 const { client, wrapper } = setup(); const invalidate = vi.spyOn(client, "invalidateQueries");
 vi.mocked(service.update).mockResolvedValue(answer);
 const { result } = renderHook(() => useActionUpdateDisposal("doc"), { wrapper });
 await act(async () => { await result.current.mutateAsync({ expected_version: 1, occurred_on: "2026-12-01", reason: "Reason", lines: [{ item_id: "item-1", qty: 1 }] }); });
 expectInvalidation(invalidate, true);
});
it("cancel invalidates disposal and stock", async () => {
 const { client, wrapper } = setup(); const invalidate = vi.spyOn(client, "invalidateQueries");
 vi.mocked(service.cancel).mockResolvedValue(answer);
 const { result } = renderHook(() => useActionCancelDisposal("doc"), { wrapper });
 await act(async () => { await result.current.mutateAsync({ expected_version: 1, reason: "Reason" }); });
 expectInvalidation(invalidate, true);
});
it("approve invalidates disposal and stock", async () => {
 const { client, wrapper } = setup(); const invalidate = vi.spyOn(client, "invalidateQueries");
 vi.mocked(service.approve).mockResolvedValue(answer);
 const { result } = renderHook(() => useActionApproveDisposal("doc"), { wrapper });
 await act(async () => { await result.current.mutateAsync({ expected_version: 1 }); });
 expectInvalidation(invalidate, true);
});
it("upload invalidates disposal", async () => {
 const { client, wrapper } = setup(); const invalidate = vi.spyOn(client, "invalidateQueries");
 vi.mocked(service.upload).mockResolvedValue(uploadAnswer);
 const { result } = renderHook(() => useActionUploadDisposalAttachment("doc"), { wrapper });
 await act(async () => { await result.current.submit({ file: new File(["x"], "a.pdf"), title: "Test" }); });
 expectInvalidation(invalidate, false);
 expect(invalidate).not.toHaveBeenCalledWith({ queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" });
});

describeOutcomePaths({
 label: "disposal create", useHook: () => useActionDisposalFG(), payload: () => payload, keyOf: (call) => requestKey(call[1]),
 codes: STOCK_WRITE_CODES, frozen: true, scoped: false,
 service: { lose: () => vi.mocked(service.create).mockRejectedValueOnce(unknownOutcome()), succeed: () => vi.mocked(service.create).mockResolvedValueOnce(answer), fail: (error) => vi.mocked(service.create).mockRejectedValueOnce(error), calls: () => vi.mocked(service.create).mock.calls },
});
const file = new File(["x"], "a.pdf", { type: "application/pdf" });
describeOutcomePaths({
 label: "disposal attachment upload", useHook: (slug) => useActionUploadDisposalAttachment(slug), payload: () => ({ file, title: "Test" }), changedPayload: () => ({ file: new File(["y"], "a.pdf", { type: "application/pdf" }), title: "Test" }), keyOf: (call) => requestKey(call[2]),
 codes: STOCK_UPLOAD_CODES, frozen: false, scoped: true,
 service: { lose: () => vi.mocked(service.upload).mockRejectedValueOnce(unknownOutcome()), succeed: () => vi.mocked(service.upload).mockResolvedValueOnce(uploadAnswer), fail: (error) => vi.mocked(service.upload).mockRejectedValueOnce(error), calls: () => vi.mocked(service.upload).mock.calls },
});
it("downloads one attachment of the document with its own service and opens it in the tab", async () => {
 const popup = { opener: window, location: { href: "" }, close: vi.fn() };
 vi.mocked(service.download).mockResolvedValueOnce({ url: "https://example.com/file", expires_at: new Date("2026-12-02T01:00:00.000Z") });
 // reason: a stand-in for the popup window; the helper reads only opener, location.href, and close.
 await downloadDisposalAttachment("doc/1", "att/1", popup as unknown as Window);
 expect(vi.mocked(service.download).mock.calls).toEqual([["fg", "doc/1", "att/1"]]);
 expect(popup.location.href).toBe("https://example.com/file");
});
