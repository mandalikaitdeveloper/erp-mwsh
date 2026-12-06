import { afterEach, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import { apiFetch } from "@/lib/api";
import * as service from "@/features/warehouse/item-stock/disposal/disposal.service";
import { RequestItemStockDisposalSchema, RequestItemStockDisposalUpdateSchema, RequestItemStockDisposalCancelSchema, RequestItemStockDisposalApproveSchema } from "@erp/shared/warehouse/item-stock/disposal/disposal.schema";
vi.mock("@/lib/api", async (original) => ({ ...await original<typeof import("@/lib/api")>(), apiFetch: vi.fn() }));
afterEach(() => vi.clearAllMocks());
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
it("itemOptions returns the rows parsed with the shared schema and refuses a malformed row", async () => {
 const row = { item_id: "item-1", sku: "SKU-1", name: "Name", reject_qty: 5, reject_reserved_qty: 1, reject_available_qty: 4 };
 vi.mocked(apiFetch).mockResolvedValueOnce([row]).mockResolvedValueOnce([{ item_id: "item-1" }]);
 expect(await service.itemOptions({ location_slug: "loc", take: 25 })).toEqual([row]);
 await expect(service.itemOptions({ location_slug: "loc", take: 25 })).rejects.toBeInstanceOf(ZodError);
});
