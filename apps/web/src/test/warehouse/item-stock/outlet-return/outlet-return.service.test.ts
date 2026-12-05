import { afterEach, expect, it, vi } from "vitest";
import { apiFetch } from "@/lib/api";
import * as service from "@/features/warehouse/item-stock/outlet-return/outlet-return.service";
import { RequestItemStockOutletReturnReverseSchema } from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return.schema";
vi.mock("@/lib/api", async (original) => ({ ...await original<typeof import("@/lib/api")>(), apiFetch: vi.fn() }));
afterEach(() => vi.clearAllMocks());
const key = "123e4567-e89b-42d3-a456-426614174000";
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
