import { afterEach, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import { apiFetch } from "@/lib/api";
import * as service from "@/features/warehouse/stock/disposal/disposal.service";
import { RequestItemStockRmDisposalSchema, RequestItemStockRmDisposalUpdateSchema, RequestItemStockDisposalSchema,RequestItemStockDisposalUpdateSchema, RequestItemStockDisposalCancelSchema, RequestItemStockDisposalApproveSchema } from "@erp/shared/warehouse/stock/disposal/disposal.schema";
vi.mock("@/lib/api", async (original) => ({ ...await original<typeof import("@/lib/api")>(), apiFetch: vi.fn() }));
afterEach(() => vi.clearAllMocks());
const key = "123e4567-e89b-42d3-a456-426614174000";
const body = RequestItemStockDisposalSchema.parse({ location_slug: "loc", occurred_on: "2026-12-01", reason: "Reason", lines: [{ item_id: "item-1", qty: 1 }], idempotency_key: key });
const updateBody = RequestItemStockDisposalUpdateSchema.parse({ expected_version: 1, occurred_on: "2026-12-01", reason: "Reason", lines: [{ item_id: "item-1", qty: 1 }] });
const cancelBody = RequestItemStockDisposalCancelSchema.parse({ expected_version: 1, reason: "Reason" });
const approveBody = RequestItemStockDisposalApproveSchema.parse({ expected_version: 1 });
it("list sends its exact request", async () => {
 vi.mocked(apiFetch).mockRejectedValueOnce(new Error("network"));
 await expect(service.list("fg", { page: 1, take: 25 })).rejects.toThrow("network");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/stock/fg/disposal", { searchParams: { page: 1, take: 25 } }]]);
});
it("detail sends its exact request", async () => {
 vi.mocked(apiFetch).mockRejectedValueOnce(new Error("network"));
 await expect(service.detail("fg", "a/b")).rejects.toThrow("network");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/stock/fg/disposal/a%2Fb"]]);
});
it("create sends its exact request", async () => {
 vi.mocked(apiFetch).mockRejectedValueOnce(new Error("network"));
 await expect(service.create("fg", body)).rejects.toThrow("network");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/stock/fg/disposal", { method: "POST", json: body, throwOnUnknownOutcome: true }]]);
});
it("download sends its exact request", async () => {
 vi.mocked(apiFetch).mockRejectedValueOnce(new Error("network"));
 await expect(service.download("fg", "a/b", "c/d")).rejects.toThrow("network");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/stock/fg/disposal/a%2Fb/attachments/c%2Fd/download"]]);
});
it("itemOptions sends its exact request", async () => {
 vi.mocked(apiFetch).mockRejectedValueOnce(new Error("network"));
 await expect(service.itemOptions("fg", { location_slug: "loc", take: 25 })).rejects.toThrow("network");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/stock/fg/disposal/item-options", { searchParams: { location_slug: "loc", take: 25 } }]]);
});
it("update sends its exact request", async () => {
 vi.mocked(apiFetch).mockRejectedValueOnce(new Error("network"));
 await expect(service.update("fg", "a/b", updateBody)).rejects.toThrow("network");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/stock/fg/disposal/a%2Fb", { method: "PUT", json: updateBody }]]);
});
it("cancel sends its exact request", async () => {
 vi.mocked(apiFetch).mockRejectedValueOnce(new Error("network"));
 await expect(service.cancel("fg", "a/b", cancelBody)).rejects.toThrow("network");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/stock/fg/disposal/a%2Fb/cancel", { method: "POST", json: cancelBody }]]);
});
it("approve sends its exact request", async () => {
 vi.mocked(apiFetch).mockRejectedValueOnce(new Error("network"));
 await expect(service.approve("fg", "a/b", approveBody)).rejects.toThrow("network");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/stock/fg/disposal/a%2Fb/approve", { method: "POST", json: approveBody }]]);
});
it("upload sends its exact request", async () => {
 const file = new File(["x"], "test.pdf");
 const formData = new FormData(); formData.append("file", file); formData.append("title", "Test"); formData.append("idempotency_key", key);
 vi.mocked(apiFetch).mockRejectedValueOnce(new Error("network"));
 await expect(service.upload("fg", "a/b", { file, title: "Test", idempotency_key: key })).rejects.toThrow("network");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/stock/fg/disposal/a%2Fb/attachments", { method: "POST", formData, throwOnUnknownOutcome: true }]]);
});
it("itemOptions returns the rows parsed with the shared schema and refuses a malformed row", async () => {
 const row = { item_id: "item-1", sku: "SKU-1", name: "Name", reject_qty: 5, reject_reserved_qty: 1, reject_available_qty: 4 };
 vi.mocked(apiFetch).mockResolvedValueOnce([row]).mockResolvedValueOnce([{ item_id: "item-1" }]);
 expect(await service.itemOptions("fg", { location_slug: "loc", take: 25 })).toEqual([row]);
 await expect(service.itemOptions("fg", { location_slug: "loc", take: 25 })).rejects.toBeInstanceOf(ZodError);
});

// S4-2c (BR47, api.md → RM disposal contract): the RM routes copy the FG paths under /warehouse/stock/rm/disposal.
const RM = "/warehouse/stock/rm/disposal";
const rmBody = RequestItemStockRmDisposalSchema.parse({ location_slug: "gudang-qc", occurred_on: "2026-12-15", reason: "Reject", lines: [{ item_id: "item-1", qty: 2.5 }], idempotency_key: key });
const rmUpdateBody = RequestItemStockRmDisposalUpdateSchema.parse({ expected_version: 1, occurred_on: "2026-12-15", reason: "Reject", lines: [{ item_id: "item-1", qty: 2.5 }] });
const rmDocument = {
 slug: "dsp-rm-1", document_number: "PMS-202612-00009", status: "WAITING_APPROVAL", version: 1, location: { slug: "gudang-qc", name: "Gudang QC" },
 line_count: 1, total_qty: 2.5, occurred_on: "2026-12-15", reason: "Reject", notes: null, created_by: "Operator", approved_by: null,
 approved_at: null, cancelled_by: null, cancelled_at: null, cancel_reason: null,
 lines: [{ item: { id: "item-1", sku: "KA-0.6MM", name: "Kawat 0.6MM" }, qty: 2.5, reserved_qty: 2.5, reject_qty: 3.25, reject_reserved_qty: 2.5 }],
 attachments: [],
};
it("rm sends the exact requests to /warehouse/stock/rm/disposal", async () => {
 const file = new File(["x"], "test.pdf");
 const formData = new FormData(); formData.append("file", file); formData.append("title", "Test"); formData.append("idempotency_key", key);
 vi.mocked(apiFetch).mockRejectedValue(new Error("network"));
 await expect(service.list("rm", { page: 1, take: 25 })).rejects.toThrow("network");
 await expect(service.detail("rm", "a/b")).rejects.toThrow("network");
 await expect(service.create("rm", rmBody)).rejects.toThrow("network");
 await expect(service.itemOptions("rm", { location_slug: "gudang-qc", take: 25 })).rejects.toThrow("network");
 await expect(service.update("rm", "a/b", rmUpdateBody)).rejects.toThrow("network");
 await expect(service.cancel("rm", "a/b", cancelBody)).rejects.toThrow("network");
 await expect(service.approve("rm", "a/b", approveBody)).rejects.toThrow("network");
 await expect(service.download("rm", "a/b", "c/d")).rejects.toThrow("network");
 await expect(service.upload("rm", "a/b", { file, title: "Test", idempotency_key: key })).rejects.toThrow("network");
 expect(vi.mocked(apiFetch).mock.calls).toEqual([
  [RM, { searchParams: { page: 1, take: 25 } }],
  [`${RM}/a%2Fb`],
  [RM, { method: "POST", json: rmBody, throwOnUnknownOutcome: true }],
  [`${RM}/item-options`, { searchParams: { location_slug: "gudang-qc", take: 25 } }],
  [`${RM}/a%2Fb`, { method: "PUT", json: rmUpdateBody }],
  [`${RM}/a%2Fb/cancel`, { method: "POST", json: cancelBody }],
  [`${RM}/a%2Fb/approve`, { method: "POST", json: approveBody }],
  [`${RM}/a%2Fb/attachments/c%2Fd/download`],
  [`${RM}/a%2Fb/attachments`, { method: "POST", formData, throwOnUnknownOutcome: true }],
 ]);
});
it("rm reads parse 2 decimals with the RM schemas, and the FG reads refuse them", async () => {
 const option = { item_id: "item-1", sku: "KA-0.6MM", name: "Kawat", reject_qty: 3.25, reject_reserved_qty: 0.5, reject_available_qty: 2.75 };
 const { lines: _lines, attachments: _files, approved_at: _a, cancelled_by: _b, cancelled_at: _c, cancel_reason: _d, ...listRow } = rmDocument;
 vi.mocked(apiFetch)
  .mockResolvedValueOnce({ items: [listRow], total: 1, page: 1, take: 25 })
  .mockResolvedValueOnce({ document: rmDocument })
  .mockResolvedValueOnce([option])
  .mockResolvedValueOnce({ document: rmDocument });
 expect((await service.list("rm", { page: 1, take: 25 })).items[0]?.total_qty).toBe(2.5);
 expect((await service.detail("rm", "dsp-rm-1")).document.lines[0]?.qty).toBe(2.5);
 expect(await service.itemOptions("rm", { location_slug: "gudang-qc", take: 25 })).toEqual([option]);
 await expect(service.detail("fg", "dsp-rm-1")).rejects.toBeInstanceOf(ZodError);
});
