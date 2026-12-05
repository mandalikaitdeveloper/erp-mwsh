import { afterEach, expect, it, vi } from "vitest";
import { apiFetch } from "@/lib/api";
import * as service from "@/features/warehouse/item-stock/disposal/disposal.service";
import { RequestItemStockDisposalSchema, RequestItemStockDisposalUpdateSchema, RequestItemStockDisposalCancelSchema, RequestItemStockDisposalApproveSchema } from "@erp/shared/warehouse/item-stock/disposal/disposal.schema";
vi.mock("@/lib/api", async (original) => ({ ...await original<typeof import("@/lib/api")>(), apiFetch: vi.fn() }));
afterEach(() => vi.clearAllMocks());
it("sends list and options requests", async () => {
 vi.mocked(apiFetch).mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25 }).mockResolvedValueOnce([]);
 await service.list({ page: 1, take: 25 });
 await service.itemOptions({ location_slug: "loc", take: 25 });
 expect(vi.mocked(apiFetch).mock.calls).toEqual([
  ["/warehouse/item-stock/fg/disposal", { searchParams: { page: 1, take: 25 } }],
  ["/warehouse/item-stock/fg/disposal/item-options", { searchParams: { location_slug: "loc", take: 25 } }],
 ]);
});

it("sends document and attachment requests", async () => {
 const error = new Error("network");
 vi.mocked(apiFetch).mockRejectedValue(error);
 const body = RequestItemStockDisposalSchema.parse({ location_slug: "loc", occurred_on: "2026-12-01", reason: "Reason", lines: [{ item_id: "item-1", qty: 1 }], idempotency_key: "123e4567-e89b-42d3-a456-426614174000" });
 const file = new File(["x"], "test.pdf");
 const upload = { file, title: "Test", idempotency_key: "123e4567-e89b-42d3-a456-426614174000" };
 await expect(service.detail("a/b")).rejects.toBe(error);
 await expect(service.create(body)).rejects.toBe(error);
 await expect(service.upload("a/b", upload)).rejects.toBe(error);
 await expect(service.download("a/b", "c/d")).rejects.toBe(error);
 const formData = new FormData(); formData.append("file", file); formData.append("title", "Test"); formData.append("idempotency_key", upload.idempotency_key);
 expect(vi.mocked(apiFetch).mock.calls).toEqual([
  ["/warehouse/item-stock/fg/disposal/a%2Fb"],
  ["/warehouse/item-stock/fg/disposal", { method: "POST", json: body, throwOnUnknownOutcome: true }],
  ["/warehouse/item-stock/fg/disposal/a%2Fb/attachments", { method: "POST", formData, throwOnUnknownOutcome: true }],
  ["/warehouse/item-stock/fg/disposal/a%2Fb/attachments/c%2Fd/download"],
 ]);
});

it("sends action requests", async () => {
 const error = new Error("network"); vi.mocked(apiFetch).mockRejectedValue(error);
 const update = RequestItemStockDisposalUpdateSchema.parse({ expected_version: 1, occurred_on: "2026-12-01", reason: "Reason", lines: [{ item_id: "item-1", qty: 1 }] });
 const cancel = RequestItemStockDisposalCancelSchema.parse({ expected_version: 1, reason: "Reason" });
 const approve = RequestItemStockDisposalApproveSchema.parse({ expected_version: 1 });
 await expect(service.update("a/b", update)).rejects.toBe(error);
 await expect(service.cancel("a/b", cancel)).rejects.toBe(error);
 await expect(service.approve("a/b", approve)).rejects.toBe(error);
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/item-stock/fg/disposal/a%2Fb", { method: "PUT", json: update }], ["/warehouse/item-stock/fg/disposal/a%2Fb/cancel", { method: "POST", json: cancel }], ["/warehouse/item-stock/fg/disposal/a%2Fb/approve", { method: "POST", json: approve }]]);
});

const key = "123e4567-e89b-42d3-a456-426614174000";
const body = RequestItemStockDisposalSchema.parse({ location_slug: "loc", occurred_on: "2026-12-01", reason: "Reason", lines: [{ item_id: "item-1", qty: 1 }], idempotency_key: key });
const updateBody = RequestItemStockDisposalUpdateSchema.parse({ expected_version: 1, occurred_on: "2026-12-01", reason: "Reason", lines: [{ item_id: "item-1", qty: 1 }] });
const cancelBody = RequestItemStockDisposalCancelSchema.parse({ expected_version: 1, reason: "Reason" });
const approveBody = RequestItemStockDisposalApproveSchema.parse({ expected_version: 1 });
it("list sends its exact request", async () => {
 vi.mocked(apiFetch).mockRejectedValueOnce(new Error("network"));
 await expect(service.list({ page: 1, take: 25 })).rejects.toThrow("network");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/item-stock/fg/disposal", { searchParams: { page: 1, take: 25 } }]]);
});
it("detail sends its exact request", async () => {
 vi.mocked(apiFetch).mockRejectedValueOnce(new Error("network"));
 await expect(service.detail("a/b")).rejects.toThrow("network");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/item-stock/fg/disposal/a%2Fb"]]);
});
it("create sends its exact request", async () => {
 vi.mocked(apiFetch).mockRejectedValueOnce(new Error("network"));
 await expect(service.create(body)).rejects.toThrow("network");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/item-stock/fg/disposal", { method: "POST", json: body, throwOnUnknownOutcome: true }]]);
});
it("download sends its exact request", async () => {
 vi.mocked(apiFetch).mockRejectedValueOnce(new Error("network"));
 await expect(service.download("a/b", "c/d")).rejects.toThrow("network");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/item-stock/fg/disposal/a%2Fb/attachments/c%2Fd/download"]]);
});
it("itemOptions sends its exact request", async () => {
 vi.mocked(apiFetch).mockRejectedValueOnce(new Error("network"));
 await expect(service.itemOptions({ location_slug: "loc", take: 25 })).rejects.toThrow("network");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/item-stock/fg/disposal/item-options", { searchParams: { location_slug: "loc", take: 25 } }]]);
});
it("update sends its exact request", async () => {
 vi.mocked(apiFetch).mockRejectedValueOnce(new Error("network"));
 await expect(service.update("a/b", updateBody)).rejects.toThrow("network");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/item-stock/fg/disposal/a%2Fb", { method: "PUT", json: updateBody }]]);
});
it("cancel sends its exact request", async () => {
 vi.mocked(apiFetch).mockRejectedValueOnce(new Error("network"));
 await expect(service.cancel("a/b", cancelBody)).rejects.toThrow("network");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/item-stock/fg/disposal/a%2Fb/cancel", { method: "POST", json: cancelBody }]]);
});
it("approve sends its exact request", async () => {
 vi.mocked(apiFetch).mockRejectedValueOnce(new Error("network"));
 await expect(service.approve("a/b", approveBody)).rejects.toThrow("network");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/item-stock/fg/disposal/a%2Fb/approve", { method: "POST", json: approveBody }]]);
});
it("upload sends its exact request", async () => {
 const file = new File(["x"], "test.pdf");
 const formData = new FormData(); formData.append("file", file); formData.append("title", "Test"); formData.append("idempotency_key", key);
 vi.mocked(apiFetch).mockRejectedValueOnce(new Error("network"));
 await expect(service.upload("a/b", { file, title: "Test", idempotency_key: key })).rejects.toThrow("network");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/item-stock/fg/disposal/a%2Fb/attachments", { method: "POST", formData, throwOnUnknownOutcome: true }]]);
});
