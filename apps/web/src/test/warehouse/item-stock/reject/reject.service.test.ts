import { afterEach, expect, it, vi } from "vitest";
import { apiFetch, ApiClientError } from "@/lib/api";
import * as service from "@/features/warehouse/item-stock/reject/reject.service";
import { QueryItemStockRejectSchema, RequestItemStockRejectSchema, RequestItemStockRejectReverseSchema, ResponseItemStockRejectSchema, ResponseItemStockRejectListSchema } from "@erp/shared/warehouse/item-stock/reject/reject.schema";
import { ResponseItemStockRejectAttachmentUploadSchema, ResponseItemStockRejectAttachmentDownloadSchema } from "@erp/shared/warehouse/item-stock/reject/reject-attachment.schema";
vi.mock("@/lib/api", async (original) => ({ ...await original<typeof import("@/lib/api")>(), apiFetch: vi.fn() }));
afterEach(() => vi.clearAllMocks());
const key = "123e4567-e89b-42d3-a456-426614174000";
const row = { slug: "irj-1", document_number: "IRJ-1", status: "POSTED", operation: "RECLASSIFY", version: 1, item: { id: "item-1", sku: "sku", name: "Name" }, location: { slug: "loc", name: "Location" }, occurred_on: "2026-12-01", qty: 1, reason: "Cacat", notes: null, created_by: "user" };
const document = { ...row, posted_at: "2026-12-02T01:00:00.000Z", balances: { good: { before: 2, after: 1 }, reject: { before: 0, after: 1 } }, reversal_of: null, reversed_by: null, attachments: [] };
it("sends all six endpoint calls and parses their responses", async () => {
 const query = QueryItemStockRejectSchema.parse({});
 const create = RequestItemStockRejectSchema.parse({ item_id: "item-1", location_slug: "loc", occurred_on: "2026-12-01", qty: 1, reason: "Cacat", idempotency_key: key });
 const reverse = RequestItemStockRejectReverseSchema.parse({ expected_version: 1, reason: "Salah", idempotency_key: key });
 const list = { items: [row], total: 1, page: 1, take: 25 };
 const result = { document, replayed: false };
 const attachment = { attachment: { slug: "a", title: "Test", original_name: "test.pdf", mime_type: "application/pdf", size_bytes: 1, uploaded_by: "user", created_at: "2026-12-02T01:00:00.000Z" }, replayed: false };
 const download = { url: "https://example.com/file", expires_at: "2026-12-02T01:00:00.000Z" };
 vi.mocked(apiFetch).mockResolvedValueOnce(list).mockResolvedValueOnce(result).mockResolvedValueOnce(result).mockResolvedValueOnce(result).mockResolvedValueOnce(attachment).mockResolvedValueOnce(download);
 const file = new File(["x"], "test.pdf", { type: "application/pdf" });
 expect(await service.list(query)).toEqual(ResponseItemStockRejectListSchema.parse(list));
 expect(await service.detail("irj/1")).toEqual(ResponseItemStockRejectSchema.parse(result));
 expect(await service.create(create)).toEqual(ResponseItemStockRejectSchema.parse(result));
 expect(await service.reverse("irj/1", reverse)).toEqual(ResponseItemStockRejectSchema.parse(result));
 expect(await service.upload("irj/1", { file, title: "Test", idempotency_key: key })).toEqual(ResponseItemStockRejectAttachmentUploadSchema.parse(attachment));
 expect(await service.download("irj/1", "a/1")).toEqual(ResponseItemStockRejectAttachmentDownloadSchema.parse(download));
 const formData = new FormData(); formData.append("file", file); formData.append("title", "Test"); formData.append("idempotency_key", key);
 expect(vi.mocked(apiFetch).mock.calls).toEqual([
  ["/warehouse/item-stock/fg/reject", { searchParams: query }],
  ["/warehouse/item-stock/fg/reject/irj%2F1"],
  ["/warehouse/item-stock/fg/reject", { method: "POST", json: create, throwOnUnknownOutcome: true }],
  ["/warehouse/item-stock/fg/reject/irj%2F1/reverse", { method: "POST", json: reverse, throwOnUnknownOutcome: true }],
  ["/warehouse/item-stock/fg/reject/irj%2F1/attachments", { method: "POST", formData, throwOnUnknownOutcome: true }],
  ["/warehouse/item-stock/fg/reject/irj%2F1/attachments/a%2F1/download"],
 ]);
});
it("maps an HTTP 413 to a clear message", async () => {
 vi.mocked(apiFetch).mockRejectedValueOnce(new ApiClientError(413, "Request gagal (413)"));
 await expect(service.upload("doc", { file: new File(["x"], "x.pdf"), title: "x", idempotency_key: key })).rejects.toMatchObject({ status: 413, message: "File terlalu besar untuk diunggah ke server. Coba file yang lebih kecil." });
});
