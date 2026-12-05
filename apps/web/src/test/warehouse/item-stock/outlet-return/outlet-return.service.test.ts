import { afterEach, expect, it, vi } from "vitest";
import { apiFetch } from "@/lib/api";
import * as service from "@/features/warehouse/item-stock/outlet-return/outlet-return.service";
import { RequestItemStockOutletReturnSchema, RequestItemStockOutletReturnReverseSchema } from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return.schema";
vi.mock("@/lib/api", async (original) => ({ ...await original<typeof import("@/lib/api")>(), apiFetch: vi.fn() }));
afterEach(() => vi.clearAllMocks());
it("sends list and options requests", async () => {
 vi.mocked(apiFetch).mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25 }).mockResolvedValueOnce([]);
 await service.list({ page: 1, take: 25 });
 await service.outletOptions("loc");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([
  ["/warehouse/item-stock/fg/outlet-return", { searchParams: { page: 1, take: 25 } }],
  ["/warehouse/item-stock/fg/outlet-return/outlet-options", { searchParams: { location_slug: "loc" } }],
 ]);
});

it("sends document and attachment requests", async () => {
 const error = new Error("network");
 vi.mocked(apiFetch).mockRejectedValue(error);
 const body = RequestItemStockOutletReturnSchema.parse({ location_slug: "loc", occurred_on: "2026-12-01", reason: "Reason", lines: [{ item_id: "item-1", qty: 1 }], idempotency_key: "123e4567-e89b-42d3-a456-426614174000", outlet_slug: "outlet" });
 const file = new File(["x"], "test.pdf");
 const upload = { file, title: "Test", idempotency_key: "123e4567-e89b-42d3-a456-426614174000" };
 await expect(service.detail("a/b")).rejects.toBe(error);
 await expect(service.create(body)).rejects.toBe(error);
 await expect(service.upload("a/b", upload)).rejects.toBe(error);
 await expect(service.download("a/b", "c/d")).rejects.toBe(error);
 const formData = new FormData(); formData.append("file", file); formData.append("title", "Test"); formData.append("idempotency_key", upload.idempotency_key);
 expect(vi.mocked(apiFetch).mock.calls).toEqual([
  ["/warehouse/item-stock/fg/outlet-return/a%2Fb"],
  ["/warehouse/item-stock/fg/outlet-return", { method: "POST", json: body, throwOnUnknownOutcome: true }],
  ["/warehouse/item-stock/fg/outlet-return/a%2Fb/attachments", { method: "POST", formData, throwOnUnknownOutcome: true }],
  ["/warehouse/item-stock/fg/outlet-return/a%2Fb/attachments/c%2Fd/download"],
 ]);
});

it("sends action requests", async () => {
 const error = new Error("network"); vi.mocked(apiFetch).mockRejectedValue(error);
 const reverse = RequestItemStockOutletReturnReverseSchema.parse({ expected_version: 1, reason: "Reason", idempotency_key: "123e4567-e89b-42d3-a456-426614174000" });
 await expect(service.reverse("a/b", reverse)).rejects.toBe(error);
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/item-stock/fg/outlet-return/a%2Fb/reverse", { method: "POST", json: reverse, throwOnUnknownOutcome: true }]]);
});

const key = "123e4567-e89b-42d3-a456-426614174000";
const body = RequestItemStockOutletReturnSchema.parse({ location_slug: "loc", outlet_slug: "outlet", occurred_on: "2026-12-01", reason: "Reason", lines: [{ item_id: "item-1", qty: 1 }], idempotency_key: key });
const reverseBody = RequestItemStockOutletReturnReverseSchema.parse({ expected_version: 1, reason: "Reason", idempotency_key: key });
it("list sends its exact request", async () => {
 vi.mocked(apiFetch).mockRejectedValueOnce(new Error("network"));
 await expect(service.list({ page: 1, take: 25 })).rejects.toThrow("network");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/item-stock/fg/outlet-return", { searchParams: { page: 1, take: 25 } }]]);
});
it("detail sends its exact request", async () => {
 vi.mocked(apiFetch).mockRejectedValueOnce(new Error("network"));
 await expect(service.detail("a/b")).rejects.toThrow("network");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/item-stock/fg/outlet-return/a%2Fb"]]);
});
it("create sends its exact request", async () => {
 vi.mocked(apiFetch).mockRejectedValueOnce(new Error("network"));
 await expect(service.create(body)).rejects.toThrow("network");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/item-stock/fg/outlet-return", { method: "POST", json: body, throwOnUnknownOutcome: true }]]);
});
it("reverse sends its exact request", async () => {
 vi.mocked(apiFetch).mockRejectedValueOnce(new Error("network"));
 await expect(service.reverse("a/b", reverseBody)).rejects.toThrow("network");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/item-stock/fg/outlet-return/a%2Fb/reverse", { method: "POST", json: reverseBody, throwOnUnknownOutcome: true }]]);
});
it("download sends its exact request", async () => {
 vi.mocked(apiFetch).mockRejectedValueOnce(new Error("network"));
 await expect(service.download("a/b", "c/d")).rejects.toThrow("network");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/item-stock/fg/outlet-return/a%2Fb/attachments/c%2Fd/download"]]);
});
it("outletOptions sends its exact request", async () => {
 vi.mocked(apiFetch).mockRejectedValueOnce(new Error("network"));
 await expect(service.outletOptions("loc")).rejects.toThrow("network");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/item-stock/fg/outlet-return/outlet-options", { searchParams: { location_slug: "loc" } }]]);
});
it("upload sends its exact request", async () => {
 const file = new File(["x"], "test.pdf");
 const formData = new FormData(); formData.append("file", file); formData.append("title", "Test"); formData.append("idempotency_key", key);
 vi.mocked(apiFetch).mockRejectedValueOnce(new Error("network"));
 await expect(service.upload("a/b", { file, title: "Test", idempotency_key: key })).rejects.toThrow("network");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/item-stock/fg/outlet-return/a%2Fb/attachments", { method: "POST", formData, throwOnUnknownOutcome: true }]]);
});
