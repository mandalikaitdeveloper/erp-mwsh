/** @vitest-environment jsdom */
import { beforeEach, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";

const { printMock } = vi.hoisted(() => ({ printMock: vi.fn() }));
vi.mock("@/lib/utils/print-host", () => ({ printHtmlInHost: printMock }));
vi.mock("@tanstack/react-router", async (original) => ({
  ...await original<typeof import("@tanstack/react-router")>(), useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }),
}));
vi.mock("@/features/qc/incoming/incoming-count.service", () => ({ count: vi.fn(), correctCount: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming.service", () => ({ detail: vi.fn() }));

import * as incomingCountService from "@/features/qc/incoming/incoming-count.service";
import { incomingWith, wireLot } from "./decision.fixtures";
import { DECIDE_GRANTS, openDecision } from "./decision.render";
import { click, countIncoming, countLot, dialog, openCount, pick, type } from "./render-count-dialog";

// "Unduh SPK" beside the lot select of "Hitung Kuantitas" and "Keputusan Kualitas" (lot-release BR7).
const READ = ["qc:incoming:read", "purchase:po:local:read"];
const SPK = "Unduh SPK";
const printed = async (call = 0): Promise<string> => {
  await waitFor(() => expect(printMock).toHaveBeenCalledTimes(call + 1));
  return printMock.mock.calls[call]![0]();
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
});

it("AC7 AC8 the count dialog prints the SPK of the shown lot with its received quantity", async () => {
  openCount(countIncoming([countLot("a", 1_000), countLot("b", 250)]), { kind: "COUNT" }, READ);
  pick(dialog().getByRole("combobox", { name: "Lot 1 dari 2" }), /Bahan b/);
  click(SPK);
  const html = await printed();
  expect(html).toContain("Bahan b");
  expect(html).toContain("250 PCS");
  expect(html).not.toContain("Bahan a");
});

it("AC8 the decision dialog prints the counted quantity", async () => {
  openDecision(incomingWith([wireLot("lot-0012", { accepted_qty: 990, hold_qty: 990 })]));
  click(SPK);
  const html = await printed();
  expect(html).toContain("LOT-0012");
  expect(html).toContain("990 Pcs");
});

it("the SPK stays available while a save is uncertain", async () => {
  vi.mocked(incomingCountService.count).mockRejectedValue(new TypeError("Lost"));
  openCount(countIncoming([countLot("a", 90)]), { kind: "COUNT" }, READ);
  type("Isi per Box", "30");
  type("Jumlah Box Fisik", "3");
  type("Jumlah Box Dibuka", "3");
  click("Simpan Hitung");
  await dialog().findByText("Status penyimpanan belum pasti");
  click(SPK);
  expect(await printed()).toContain("Bahan a");
});

it("FS01 without the PO category key there is no SPK", () => {
  openCount(countIncoming([countLot("a", 90)]), { kind: "COUNT" }, ["qc:incoming:read"]);
  expect(dialog().queryByRole("button", { name: SPK })).toBeNull();
});

it("FS01 without qc:incoming:read there is no SPK", () => {
  openDecision(incomingWith([wireLot("lot-0012")]), DECIDE_GRANTS.filter((grant) => grant !== "qc:incoming:read"));
  expect(screen.queryByRole("button", { name: SPK })).toBeNull();
});
