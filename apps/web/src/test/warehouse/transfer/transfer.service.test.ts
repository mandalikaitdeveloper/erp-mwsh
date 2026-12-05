import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as transferService from "@/features/warehouse/transfer/transfer.service";

const apiFetchMock = vi.mocked(apiFetch);
const slug = "trf/1";
const receipt = "receipt/1";
const resolution = "resolution/1";
const actionBody = { expected_version: 4, idempotency_key: "action-key" };
const reasonBody = { ...actionBody, reason: "Alasan operasional" };
const transferBody = {
  entity_type: "FG" as const,
  source_warehouse_slug: "gudang-a",
  destination_warehouse_slug: "gudang-b",
  notes: "Transfer antar gudang",
  items: [{ item_id: "00000000-0000-4000-8000-000000000001", stock_condition: "GOOD" as const, qty: 3 }],
  idempotency_key: "transfer-key",
};
const prepareBody = {
  items: [{ line_id: "line-a", prepared_qty: 2 }],
  expected_version: 4,
  idempotency_key: "prepare-key",
};
const receiptBody = {
  items: [{ line_id: "line-a", qty: 2 }],
  expected_version: 4,
  idempotency_key: "receipt-key",
};
const resolutionBody = {
  line_id: "line-a",
  kind: "RETURN" as const,
  qty: 1,
  reason: "Barang berlebih",
  expected_version: 4,
  idempotency_key: "resolution-key",
};
const expectedPost = (path: string, json: object) => [path, { method: "POST", json }];
// S7f (ADR 0028): a Retur has an outlet source; a Kiriman has an outlet destination.
const returnBody = {
  entity_type: "FG" as const,
  source_outlet_slug: "otl-tp",
  destination_warehouse_slug: "gudang-a",
  items: [{ item_id: "00000000-0000-4000-8000-000000000001", stock_condition: "RETURN" as const, qty: 1 }],
  idempotency_key: "return-key",
};
const outletReceiptBody = {
  expected_version: 4,
  lines: [{ item_id: "00000000-0000-4000-8000-000000000001", received_qty: 2 }],
  idempotency_key: "outlet-receipt-key",
};
const transferCalls = [
  {
    name: "list",
    call: () => transferService.list({ page: 2, take: 25, status_group: "in_transit" }),
    expected: [["/warehouse/transfer", { searchParams: { page: 2, take: 25, status_group: "in_transit" } }]],
  },
  {
    name: "list with the outlet and direction filters",
    call: () => transferService.list({ page: 1, take: 25, outlet: "otl-tp", direction: "RETURN" }),
    expected: [["/warehouse/transfer", { searchParams: { page: 1, take: 25, outlet: "otl-tp", direction: "RETURN" } }]],
  },
  {
    name: "list of the transfers with an outlet end (S7f, has_outlet_end)",
    call: () => transferService.list({ page: 1, take: 25, has_outlet_end: true }),
    expected: [["/warehouse/transfer", { searchParams: { page: 1, take: 25, has_outlet_end: true } }]],
  },
  {
    name: "warehouseOptions",
    call: () => transferService.warehouseOptions({ purpose: "destination", source_warehouse: "gudang-a" }),
    expected: [["/warehouse/transfer/warehouse-options", { searchParams: { purpose: "destination", source_warehouse: "gudang-a" } }]],
  },
  {
    name: "itemOptions",
    call: () => transferService.itemOptions({ source_warehouse_slug: "gudang-a", entity_type: "FG", take: 25 }),
    expected: [["/warehouse/transfer/item-options", { searchParams: { source_warehouse_slug: "gudang-a", entity_type: "FG", take: 25 } }]],
  },
  {
    name: "outletWarehouseOptions",
    call: () => transferService.outletWarehouseOptions({ outlet_slug: "otl-tp" }),
    expected: [["/warehouse/transfer/outlet-warehouse-options", { searchParams: { outlet_slug: "otl-tp" } }]],
  },
  {
    name: "outletItemOptions",
    call: () => transferService.outletItemOptions({ source_outlet_slug: "otl-tp", search: "gor", take: 25 }),
    expected: [["/warehouse/transfer/outlet-item-options", { searchParams: { source_outlet_slug: "otl-tp", search: "gor", take: 25 } }]],
  },
  {
    name: "detail encodes slug",
    call: () => transferService.detail(slug),
    expected: [["/warehouse/transfer/trf%2F1"]],
  },
  {
    name: "printData",
    call: () => transferService.printData("trf-1", { kind: "PACKING_LIST" }),
    expected: [["/warehouse/transfer/trf-1/print", { searchParams: { kind: "PACKING_LIST" } }]],
  },
  {
    name: "create",
    call: () => transferService.create(transferBody),
    expected: [["/warehouse/transfer", { method: "POST", json: transferBody, throwOnUnknownOutcome: true }]],
  },
  {
    name: "create sends an outlet source for a Retur",
    call: () => transferService.create(returnBody),
    expected: [["/warehouse/transfer", { method: "POST", json: returnBody, throwOnUnknownOutcome: true }]],
  },
  {
    name: "edit uses PUT",
    call: () => transferService.edit(slug, { ...transferBody, expected_version: 4 }),
    expected: [["/warehouse/transfer/trf%2F1", { method: "PUT", json: { ...transferBody, expected_version: 4 }, throwOnUnknownOutcome: true }]],
  },
  {
    name: "reduce reservation",
    call: () => transferService.reduceReservation(slug, { lines: [{ line_id: "line-a", reserved_qty: 1 }], reason: "Alasan", expected_version: 4, idempotency_key: "reduction-key" }),
    expected: [["/warehouse/transfer/trf%2F1/reservation-reductions", { method: "POST", json: { lines: [{ line_id: "line-a", reserved_qty: 1 }], reason: "Alasan", expected_version: 4, idempotency_key: "reduction-key" }, throwOnUnknownOutcome: true }]],
  },
  {
    name: "submit",
    call: () => transferService.submit(slug, actionBody),
    expected: [expectedPost("/warehouse/transfer/trf%2F1/submit", actionBody)],
  },
  {
    name: "requestSend with prepared items",
    call: () => transferService.requestSend(slug, prepareBody),
    expected: [expectedPost("/warehouse/transfer/trf%2F1/request-send", prepareBody)],
  },
  {
    name: "requestSend without prepared items",
    call: () => transferService.requestSend(slug, { expected_version: 4, idempotency_key: "request-key" }),
    expected: [expectedPost("/warehouse/transfer/trf%2F1/request-send", { expected_version: 4, idempotency_key: "request-key" })],
  },
  {
    name: "approveSend",
    call: () => transferService.approveSend(slug, actionBody),
    expected: [expectedPost("/warehouse/transfer/trf%2F1/approve", actionBody)],
  },
  {
    name: "rejectSend",
    call: () => transferService.rejectSend(slug, reasonBody),
    expected: [expectedPost("/warehouse/transfer/trf%2F1/reject", reasonBody)],
  },
  {
    name: "cancel",
    call: () => transferService.cancel(slug, reasonBody),
    expected: [expectedPost("/warehouse/transfer/trf%2F1/cancel", reasonBody)],
  },
  {
    name: "prepare",
    call: () => transferService.prepare(slug, prepareBody),
    expected: [expectedPost("/warehouse/transfer/trf%2F1/prepare", prepareBody)],
  },
  {
    name: "send",
    call: () => transferService.send(slug, actionBody),
    expected: [expectedPost("/warehouse/transfer/trf%2F1/send", actionBody)],
  },
  {
    name: "receive creates receipt",
    call: () => transferService.receive(slug, receiptBody),
    expected: [expectedPost("/warehouse/transfer/trf%2F1/receipts", receiptBody)],
  },
  {
    name: "outletReceipt receives a Kiriman in one step",
    call: () => transferService.outletReceipt(slug, outletReceiptBody),
    expected: [["/warehouse/transfer/trf%2F1/outlet-receipt", { method: "POST", json: outletReceiptBody, throwOnUnknownOutcome: true }]],
  },
  {
    name: "approveReceipt encodes receipt id",
    call: () => transferService.approveReceipt(slug, receipt, actionBody),
    expected: [expectedPost("/warehouse/transfer/trf%2F1/receipts/receipt%2F1/approve", actionBody)],
  },
  {
    name: "rejectReceipt encodes receipt id",
    call: () => transferService.rejectReceipt(slug, receipt, reasonBody),
    expected: [expectedPost("/warehouse/transfer/trf%2F1/receipts/receipt%2F1/reject", reasonBody)],
  },
  {
    name: "resolveDifference creates resolution",
    call: () => transferService.resolveDifference(slug, resolutionBody),
    expected: [expectedPost("/warehouse/transfer/trf%2F1/resolutions", resolutionBody)],
  },
  {
    name: "confirmReturn encodes resolution id",
    call: () => transferService.confirmReturn(slug, resolution, actionBody),
    expected: [expectedPost("/warehouse/transfer/trf%2F1/resolutions/resolution%2F1/confirm", actionBody)],
  },
  {
    name: "approveLoss encodes resolution id",
    call: () => transferService.approveLoss(slug, resolution, actionBody),
    expected: [expectedPost("/warehouse/transfer/trf%2F1/resolutions/resolution%2F1/approve", actionBody)],
  },
  {
    name: "rejectLoss encodes resolution id",
    call: () => transferService.rejectLoss(slug, resolution, reasonBody),
    expected: [expectedPost("/warehouse/transfer/trf%2F1/resolutions/resolution%2F1/reject", reasonBody)],
  },
  {
    name: "cancelResolution encodes resolution id",
    call: () => transferService.cancelResolution(slug, resolution, reasonBody),
    expected: [expectedPost("/warehouse/transfer/trf%2F1/resolutions/resolution%2F1/cancel", reasonBody)],
  },
];

afterEach(() => apiFetchMock.mockReset());

describe("warehouse transfer service", () => {
  it("passes the identity guard for outcome-aware commands", async () => {
    const isCurrent = () => true;
    const reduction = { lines: [{ line_id: "line-a", reserved_qty: 1 }], reason: "Alasan", expected_version: 4, idempotency_key: "key" };
    apiFetchMock.mockResolvedValue({} as never);
    await transferService.create(transferBody, isCurrent);
    await transferService.edit(slug, transferBody, isCurrent);
    await transferService.reduceReservation(slug, reduction, isCurrent);
    await transferService.outletReceipt(slug, outletReceiptBody, isCurrent);
    expect(apiFetchMock.mock.calls).toEqual([
      ["/warehouse/transfer", { method: "POST", json: transferBody, throwOnUnknownOutcome: true, isCurrent }],
      ["/warehouse/transfer/trf%2F1", { method: "PUT", json: transferBody, throwOnUnknownOutcome: true, isCurrent }],
      ["/warehouse/transfer/trf%2F1/reservation-reductions", { method: "POST", json: reduction, throwOnUnknownOutcome: true, isCurrent }],
      ["/warehouse/transfer/trf%2F1/outlet-receipt", { method: "POST", json: outletReceiptBody, throwOnUnknownOutcome: true, isCurrent }],
    ]);
  });
  it.each(transferCalls)("$name calls apiFetch exactly once", async ({ call, expected }) => {
    apiFetchMock.mockResolvedValueOnce({} as never);

    await call();

    expect(apiFetchMock.mock.calls).toEqual(expected);
  });
});
