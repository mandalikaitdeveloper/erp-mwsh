/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiOutcomeUnknownError } from "@/lib/api";
import * as service from "@/features/warehouse/item-stock/condition/condition.service";
import { downloadConditionAttachment, useActionConditionFG, useActionReverseCondition, useActionUploadConditionAttachment } from "@/features/warehouse/item-stock/condition/use.condition";
import { CONDITION_QUERY_ROOT } from "@/features/warehouse/item-stock/condition/condition.queries";
import { ITEM_STOCK_QUERY_ROOT } from "@/features/warehouse/item-stock/stock/stock.queries";
import { ITEM_STOCK_TAB_QUERY_ROOT } from "@/features/warehouse/item-stock/tab/tab.queries";
import { describeOutcomePaths, requestKey, STOCK_REVERSE_CODES, STOCK_UPLOAD_CODES, STOCK_WRITE_CODES, unknownOutcome } from "../shared/outcome-paths";
import { ResponseItemStockConditionSchema } from "@erp/shared/warehouse/item-stock/condition/condition.schema";
import { ResponseItemStockConditionAttachmentUploadSchema } from "@erp/shared/warehouse/item-stock/condition/condition-attachment.schema";
vi.mock("@/features/warehouse/item-stock/condition/condition.service", () => ({ list: vi.fn(), detail: vi.fn(), create: vi.fn(), reverse: vi.fn(), upload: vi.fn(), download: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });
function setup() {
 const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
 const store = createStore();
 const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
 return { client, wrapper };
}
const row = { slug: "irj-1", document_number: "IRJ-1", status: "POSTED", operation: "RECLASSIFY", version: 1, item: { id: "item-1", sku: "sku", name: "Name" }, location: { slug: "loc", name: "Location" }, occurred_on: "2026-12-01", qty: 1, reason: "Cacat", notes: null, created_by: "user", from_condition: "GOOD", to_condition: "REJECT" };
const answer = ResponseItemStockConditionSchema.parse({ document: { ...row, posted_at: "2026-12-02T01:00:00.000Z", balances: [{ condition: "GOOD", before: 2, after: 1 }, { condition: "REJECT", before: 0, after: 1 }], reversal_of: null, reversed_by: null, attachments: [] }, replayed: false });
const uploadAnswer = ResponseItemStockConditionAttachmentUploadSchema.parse({ attachment: { slug: "a", title: "Test", original_name: "a.pdf", mime_type: "application/pdf", size_bytes: 1, uploaded_by: "user", created_at: "2026-12-02T01:00:00.000Z" }, replayed: false });
const payload = { item_id: "item-1", location_slug: "loc", occurred_on: "2026-12-01", qty: 1, reason: "Cacat", from_condition: "GOOD" as const, to_condition: "REJECT" as const };
function expectInvalidation(spy: ReturnType<typeof vi.spyOn>, stock: boolean) {
 expect(spy).toHaveBeenCalledWith({ queryKey: [CONDITION_QUERY_ROOT], type: "all" });
 if (stock) {
  expect(spy).toHaveBeenCalledWith({ queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" });
  expect(spy).toHaveBeenCalledWith({ queryKey: [ITEM_STOCK_TAB_QUERY_ROOT], type: "all" });
 }
}
it("create reuses the key for an uncertain retry and makes a new key on reopen", async () => {
 const { client, wrapper } = setup(); const invalidate = vi.spyOn(client, "invalidateQueries");
 vi.mocked(service.create).mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new Error("lost"))).mockResolvedValue(answer);
 const first = renderHook(() => useActionConditionFG(), { wrapper });
 await act(async () => { await expect(first.result.current.submit(payload)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
 await act(async () => { await first.result.current.resend(); });
 const firstKey = vi.mocked(service.create).mock.calls[0][0].idempotency_key;
 expect(firstKey).toBe(vi.mocked(service.create).mock.calls[1][0].idempotency_key);
 expect(firstKey).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
 expectInvalidation(invalidate, true);
 first.unmount();
 const second = renderHook(() => useActionConditionFG(), { wrapper });
 await act(async () => { await second.result.current.submit(payload); });
 expect(vi.mocked(service.create).mock.calls[2][0].idempotency_key).not.toBe(firstKey);
});
it("reverse invalidates condition and stock", async () => {
 const { client, wrapper } = setup(); const invalidate = vi.spyOn(client, "invalidateQueries");
 vi.mocked(service.reverse).mockResolvedValue(answer);
 const { result } = renderHook(() => useActionReverseCondition("doc"), { wrapper });
 await act(async () => { await result.current.submit({ expected_version: 1, reason: "Salah" }); });
 expectInvalidation(invalidate, true);
});
it("upload invalidates condition", async () => {
 const { client, wrapper } = setup(); const invalidate = vi.spyOn(client, "invalidateQueries");
 vi.mocked(service.upload).mockResolvedValue(uploadAnswer);
 const { result } = renderHook(() => useActionUploadConditionAttachment("doc"), { wrapper });
 await act(async () => { await result.current.submit({ file: new File(["x"], "a.pdf"), title: "Test" }); });
 expectInvalidation(invalidate, false);
 expect(invalidate).not.toHaveBeenCalledWith({ queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" });
});

const reversePayload = { expected_version: 1, reason: "Salah" };
describeOutcomePaths({
 label: "condition create", useHook: () => useActionConditionFG(), payload: () => payload, keyOf: (call) => requestKey(call[0]),
 codes: [...STOCK_WRITE_CODES, "STOCK_CONDITION_INVALID"], frozen: true, scoped: false,
 service: { lose: () => vi.mocked(service.create).mockRejectedValueOnce(unknownOutcome()), succeed: () => vi.mocked(service.create).mockResolvedValueOnce(answer), fail: (error) => vi.mocked(service.create).mockRejectedValueOnce(error), calls: () => vi.mocked(service.create).mock.calls },
});
describeOutcomePaths({
 label: "condition reverse", useHook: (slug) => useActionReverseCondition(slug), payload: () => reversePayload, keyOf: (call) => requestKey(call[1]),
 codes: STOCK_REVERSE_CODES, frozen: true, scoped: true,
 service: { lose: () => vi.mocked(service.reverse).mockRejectedValueOnce(unknownOutcome()), succeed: () => vi.mocked(service.reverse).mockResolvedValueOnce(answer), fail: (error) => vi.mocked(service.reverse).mockRejectedValueOnce(error), calls: () => vi.mocked(service.reverse).mock.calls },
});
const file = new File(["x"], "a.pdf", { type: "application/pdf" });
describeOutcomePaths({
 label: "condition attachment upload", useHook: (slug) => useActionUploadConditionAttachment(slug), payload: () => ({ file, title: "Test" }), changedPayload: () => ({ file: new File(["y"], "a.pdf", { type: "application/pdf" }), title: "Test" }), keyOf: (call) => requestKey(call[1]),
 codes: STOCK_UPLOAD_CODES, frozen: false, scoped: true,
 service: { lose: () => vi.mocked(service.upload).mockRejectedValueOnce(unknownOutcome()), succeed: () => vi.mocked(service.upload).mockResolvedValueOnce(uploadAnswer), fail: (error) => vi.mocked(service.upload).mockRejectedValueOnce(error), calls: () => vi.mocked(service.upload).mock.calls },
});
it("downloads one attachment of the document with its own service and opens it in the tab", async () => {
 const popup = { opener: window, location: { href: "" }, close: vi.fn() };
 vi.mocked(service.download).mockResolvedValueOnce({ url: "https://example.com/file", expires_at: new Date("2026-12-02T01:00:00.000Z") });
 // reason: a stand-in for the popup window; the helper reads only opener, location.href, and close.
 await downloadConditionAttachment("doc/1", "att/1", popup as unknown as Window);
 expect(vi.mocked(service.download).mock.calls).toEqual([["doc/1", "att/1"]]);
 expect(popup.location.href).toBe("https://example.com/file");
});
