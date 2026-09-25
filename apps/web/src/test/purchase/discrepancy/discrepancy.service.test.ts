import { beforeEach, describe, expect, test, vi, type Mock } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
import { apiFetch } from "@/lib/api";
import { listPurchaseOrderDiscrepancies } from "@/features/purchase/discrepancy/discrepancy.service";

const fetchMock = apiFetch as Mock<typeof apiFetch>;
const row = {
  po_item_slug: "item-a", po_slug: "po-a", po_number: "PO-1", po_date: "2026-09-01T00:00:00.000Z",
  category: "LOCAL", supplier: { slug: "sup-a", code: "SUP", name: "Supplier" },
  rm: { slug: "rm-a", code: "RM", name: "RM", uom: "KG" }, destination_warehouse: { slug: "wh-a", name: "Gudang" },
  ordered_qty: 10, net_received_qty: 7, missing_qty: 3, missing_value_idr: 300, last_receipt_date: "2026-09-03T00:00:00.000Z",
};

describe("purchase discrepancy service", () => {
  beforeEach(() => fetchMock.mockReset());
  test("serializes canonical query and parses response DTOs", async () => {
    fetchMock.mockResolvedValue({ items: [row], total: 1, page: 1, take: 25, query: {} } as never);
    const result = await listPurchaseOrderDiscrepancies({ page: 1, take: 25, sort_by: "missing_value_idr", sort_order: "desc" });
    expect(fetchMock).toHaveBeenCalledWith("/purchase/discrepancy", { searchParams: expect.objectContaining({ page: 1, take: 25 }) });
    expect(result.items[0]?.missing_qty).toBe(3);
  });
});
