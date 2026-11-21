import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as transferService from "@/features/warehouse/transfer/transfer.service";

const apiFetchMock = vi.mocked(apiFetch);

afterEach(() => apiFetchMock.mockReset());

describe("warehouse transfer service", () => {
  it("lists transfers with query parameters", async () => {
    apiFetchMock.mockResolvedValueOnce({ items: [], total: 0 } as never);

    await transferService.list({ page: 2, take: 25, status_group: "in_transit" });

    expect(apiFetchMock.mock.calls).toEqual([["/warehouse/transfer", {
      searchParams: { page: 2, take: 25, status_group: "in_transit" },
    }]]);
  });

  it("loads print data with requested print kind", async () => {
    apiFetchMock.mockResolvedValueOnce({ kind: "PACKING_LIST" } as never);

    await transferService.printData("trf-1", { kind: "PACKING_LIST" });

    expect(apiFetchMock.mock.calls).toEqual([["/warehouse/transfer/trf-1/print", {
      searchParams: { kind: "PACKING_LIST" },
    }]]);
  });

  it("sends request-send once with prepared quantities", async () => {
    apiFetchMock.mockResolvedValueOnce({ slug: "trf-1" } as never);
    const body = { items: [{ line_id: "line-1", prepared_qty: 3 }], idempotency_key: "key" };

    await transferService.requestSend("trf-1", body);

    expect(apiFetchMock.mock.calls).toEqual([["/warehouse/transfer/trf-1/request-send", {
      method: "POST", json: body,
    }]]);
  });
});
