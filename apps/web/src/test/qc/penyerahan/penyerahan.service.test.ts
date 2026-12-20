import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as penyerahanService from "@/features/qc/penyerahan/penyerahan.service";
import { KEY_1 } from "../qc.fixtures";
import { wireDocument, wireDocuments, wireHoldLot, wireLine, wireLots, wireReadyLot, wireReversed } from "./penyerahan.fixtures";

const fetchMock = vi.mocked(apiFetch);
afterEach(() => { fetchMock.mockReset(); });

describe("penyerahan.service reads", () => {
  it("listLots sends the query and reads both kinds of rows", async () => {
    fetchMock.mockResolvedValueOnce(wireLots([wireReadyLot(), wireHoldLot()]));
    const result = await penyerahanService.listLots({ status: "WAITING", page: 2 });
    expect(fetchMock.mock.calls).toEqual([["/qc/penyerahan/lots", { searchParams: { status: "WAITING", page: 2 } }]]);
    expect(result.items.map((row) => [row.lot_code, row.available_qty, row.holds[0]?.ba_number])).toEqual([["LOT-0012", 982, undefined], ["LOT-0013", 0, "BAH-202612-00001"]]);
  });

  it("list reads the documents with real dates", async () => {
    fetchMock.mockResolvedValueOnce(wireDocuments([wireReversed()]));
    const result = await penyerahanService.list({ search: "QCH" });
    expect(fetchMock.mock.calls).toEqual([["/qc/penyerahan", { searchParams: { search: "QCH" } }]]);
    expect(result.items[0]!.reversed_at).toBeInstanceOf(Date);
  });

  it("detail escapes the slug", async () => {
    fetchMock.mockResolvedValueOnce(wireDocument({ items: [wireLine()] }));
    expect((await penyerahanService.detail("qch/1")).items?.[0]?.qty).toBe(982);
    expect(fetchMock.mock.calls).toEqual([["/qc/penyerahan/qch%2F1"]]);
  });

  it("refuses an answer that breaks the contract", async () => {
    fetchMock.mockResolvedValueOnce(wireLots([wireReadyLot({ status: "REJECT" })]));
    await expect(penyerahanService.listLots()).rejects.toMatchObject({ message: "Respons penyerahan tidak valid. Coba lagi." });
  });
});

describe("penyerahan.service writes", () => {
  it("create posts only the lots, and reports a lost answer as unknown (FS12)", async () => {
    fetchMock.mockResolvedValueOnce(wireDocument({ items: [wireLine()] }));
    const isCurrent = () => true;
    const body = { idempotency_key: KEY_1, items: [{ lot_slug: "lot-0012", expected_lot_version: 4, qty: 982 }] };
    expect((await penyerahanService.create(body, isCurrent)).handover_number).toBe("QCH-202612-00001");
    expect(fetchMock.mock.calls).toEqual([["/qc/penyerahan", { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true }]]);
  });

  it("reverse posts the reason with the version", async () => {
    fetchMock.mockResolvedValueOnce(wireReversed());
    const isCurrent = () => true;
    const body = { idempotency_key: KEY_1, expected_version: 1, reason: "Salah gudang" };
    expect((await penyerahanService.reverse("qch/1", body, isCurrent)).status).toBe("REVERSED");
    expect(fetchMock.mock.calls).toEqual([["/qc/penyerahan/qch%2F1/reverse", { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true }]]);
  });
});
