/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { Provider } from "jotai";
import { onlineManager } from "@tanstack/react-query";
import { ApiClientError } from "@/lib/api";
import { useIncomingDecide } from "@/features/qc/incoming/use.incoming";
import type { QCSamplingPlanLiveDTO, ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { KEY_1, KEY_2, wireIncoming, wireItemFields } from "@/test/qc/qc.fixtures";
import { setupQueryClient } from "@/test/qc/qc.render";
import { signInWith } from "@/test/purchase/tracking/render-with-store";
import { qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";
import { samplingStandardKeys } from "@/features/qc/sampling-standard/sampling-standard.queries";
import type { ResponseQCSamplingStandardListItemDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";

const { decideMock, samplingPlansMock, listMock } = vi.hoisted(() => ({ decideMock: vi.fn(), samplingPlansMock: vi.fn(), listMock: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming.service", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/incoming.service")>(),
  decide: decideMock,
  samplingPlans: samplingPlansMock,
}));
vi.mock("@/features/qc/sampling-standard/sampling-standard.service", async (original) => ({
  ...await original<typeof import("@/features/qc/sampling-standard/sampling-standard.service")>(),
  list: listMock,
}));

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);

import { IncomingDecisionDialog as DecisionDialog } from "@/features/qc/incoming/components/incoming-decision-dialog";

const planKey = "a".repeat(64);
const nextKey = "b".repeat(64);
const reasonPlan = (unit: string, plan_key = planKey): QCSamplingPlanLiveDTO => ({ state: "NOT_APPLICABLE", reason: "UNIT_NOT_PCS", unit, plan_key });
const applicable = (sample_size: number, ac: number, plan_key = planKey): QCSamplingPlanLiveDTO => ({
  state: "APPLICABLE", standard: { slug: "std-1", version_number: plan_key === planKey ? 1 : 2, document_code: "STD", revision: "01" },
  level: "III", lot_min: 1, lot_max: null, lot_qty: 10000, full_inspection: null, is_provisional: false,
  cell_sample_size: sample_size, cell_ac: ac, sample_size, ac, re: ac + 1, plan_key,
});

const reload = vi.fn(async () => true);
function IncomingDecisionDialog(props: { open: boolean; onOpenChange: (open: boolean) => void; incoming: ResponseQCIncomingDTO }) {
  const command = useIncomingDecide(props.incoming.slug);
  const [planChanged, setPlanChanged] = useState(false);
  // The page passes the promise of its detail read (FE-fix-r3 F1). The page layer of a refusal: incoming-detail-decision.test.tsx.
  return <DecisionDialog {...props} command={command} planChanged={planChanged} detailRead="ready"
    onPlanChanged={() => { setPlanChanged(true); return reload(); }} onRefused={() => reload()}
    onAccept={() => setPlanChanged(false)} reload={reload} />;
}
const incoming = (holds: number[] = [10]): ResponseQCIncomingDTO => ResponseQCIncomingSchema.parse({
  ...wireIncoming,
  items: [{
    slug: "item-1", po_item_slug: "po-item-1", ...wireItemFields({ sku: "RM1", name: "Bahan A", unit: "KG" }), item_unit_qty: 10,
    sj_qty: 10, allocated_qty: 10, received_qty: 10, accepted_qty: 10, difference_qty: 0,
    lots: holds.map((hold_qty, index) => ({
      ...wireItemFields({ sku: "RM1", name: "Bahan A", unit: "KG" }), item_unit_qty: 10,
      slug: `lot-${index + 1}`, lot_code: `LOT-00${index + 1}`, version: 2, supplier_batch: null, receipt_item_slug: `receipt-${index + 1}`, received_qty: 10, sampling_plan: reasonPlan("KG", hold_qty === 88 ? nextKey : planKey),
      accepted_qty: 10, counted_at: "2026-10-17T11:00:00.000Z", good_qty: 0, hold_qty, reject_qty: 0,
      allocated_good_qty: 0, free_good_qty: 0, permanent_issue_qty: 0, outstanding_loan_qty: 0,
      counts: [], decisions: [], corrections: [],
    })),
  }],
  timeline: [], attachments: [],
});

afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });

describe("IncomingDecisionDialog", () => {
  it("keeps each lot off until selected and submits only selected rows", async () => {
    const { wrapper } = setupQueryClient();
    decideMock.mockResolvedValueOnce(incoming());
    render(<IncomingDecisionDialog open onOpenChange={vi.fn()} incoming={incoming()} />, { wrapper });
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("button", { name: "Simpan" }).className).toContain("bg-success");
    expect(dialog.queryByRole("spinbutton", { name: "GOOD" })).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "Simpan" }));
    expect(await dialog.findByText("Centang minimal satu lot yang diputuskan")).toBeDefined();

    fireEvent.click(dialog.getByRole("checkbox", { name: "Putuskan lot ini" }));
    expect((dialog.getByRole("spinbutton", { name: "GOOD" }) as HTMLInputElement).value).toBe("10");
    fireEvent.change(dialog.getByRole("spinbutton", { name: "REJECT" }), { target: { value: "3" } });
    expect((dialog.getByRole("spinbutton", { name: "GOOD" }) as HTMLInputElement).value).toBe("7");
    fireEvent.change(dialog.getByRole("spinbutton", { name: "GOOD" }), { target: { value: "4" } });
    fireEvent.change(dialog.getByRole("spinbutton", { name: "REJECT" }), { target: { value: "2" } });
    expect((dialog.getByRole("spinbutton", { name: "GOOD" }) as HTMLInputElement).value).toBe("4");
    fireEvent.change(dialog.getByRole("textbox", { name: "Alasan reject" }), { target: { value: "Rusak" } });
    fireEvent.click(dialog.getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(decideMock).toHaveBeenCalledWith("inc-1", expect.objectContaining({
      decision_items: [{ lot_slug: "lot-1", expected_lot_version: 2, sampling_plan_key: planKey, good_qty: 4, reject_qty: 2, reason: "Rusak" }],
    }), expect.any(Function)));
  });

  it("marks a negative remaining HOLD with destructive text", () => {
    const { wrapper } = setupQueryClient();
    render(<IncomingDecisionDialog open onOpenChange={vi.fn()} incoming={incoming()} />, { wrapper });
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("checkbox", { name: "Putuskan lot ini" }));
    fireEvent.change(dialog.getByRole("spinbutton", { name: "GOOD" }), { target: { value: "11" } });
    const remaining = dialog.getByText(/Sisa HOLD sesudah keputusan/).querySelector("span");
    expect(remaining?.className).toContain("text-destructive");
  });

  it("shows the full HOLD as remaining for a lot that is off", () => {
    const { wrapper } = setupQueryClient();
    render(<IncomingDecisionDialog open onOpenChange={vi.fn()} incoming={incoming([30])} />, { wrapper });
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText((_, node) => node?.textContent?.replace(/\s+/g, " ").trim() === "HOLD 30 KG · Sisa HOLD sesudah keputusan 30 KG")).toBeDefined();
  });

  it("updates untouched GOOD after accepting a reload that changes HOLD", async () => {
    const { wrapper } = setupQueryClient();
    const onOpenChange = vi.fn();
    const { rerender } = render(<IncomingDecisionDialog open onOpenChange={onOpenChange} incoming={incoming([98])} />, { wrapper });
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("checkbox", { name: "Putuskan lot ini" }));
    expect((dialog.getByRole("spinbutton", { name: "GOOD" }) as HTMLInputElement).value).toBe("98");
    rerender(<IncomingDecisionDialog open onOpenChange={onOpenChange} incoming={incoming([88])} />);
    fireEvent.click(dialog.getByRole("button", { name: "Tampilkan Rencana Terbaru" }));
    await waitFor(() => expect((dialog.getByRole("spinbutton", { name: "GOOD" }) as HTMLInputElement).value).toBe("88"));
  });

  it("submits only the checked lot from a two-lot decision dialog", async () => {
    const { wrapper } = setupQueryClient();
    decideMock.mockResolvedValueOnce(incoming([10, 20]));
    render(<IncomingDecisionDialog open onOpenChange={vi.fn()} incoming={incoming([10, 20])} />, { wrapper });
    const dialog = within(screen.getByRole("dialog"));
    const choices = dialog.getAllByRole("checkbox", { name: "Putuskan lot ini" });
    fireEvent.click(choices[1]!);
    fireEvent.click(dialog.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(decideMock).toHaveBeenCalledWith("inc-1", expect.objectContaining({
      decision_items: [{ lot_slug: "lot-2", expected_lot_version: 2, sampling_plan_key: planKey, good_qty: 20, reject_qty: 0 }],
    }), expect.any(Function)));
  });
});
const warning = "Lot atau rencana sampling berubah sejak dialog dibuka. Periksa data terbaru sebelum menyimpan.";
const changed = new ApiClientError(409, "Rencana sampling berubah", { code: "SAMPLING_PLAN_CHANGED" });
function planned(plans: QCSamplingPlanLiveDTO[], holds = plans.map(() => 150), uncounted: number[] = []) {
  const data = incoming(holds);
  const item = data.items![0]!;
  item.unit = { id: 1, name: "Pcs" };
  item.item_unit = { id: 1, name: "Pcs" };
  item.lots.forEach((lot, i) => {
    lot.sampling_plan = plans[i]!;
    if (uncounted.includes(i)) lot.counted_at = null;
  });
  return data;
}
function openDialog(data: ResponseQCIncomingDTO) {
  const { wrapper } = setupQueryClient();
  const onOpenChange = vi.fn();
  const ui = (incoming: ResponseQCIncomingDTO, open = true) => <IncomingDecisionDialog open={open} incoming={incoming} onOpenChange={onOpenChange} />;
  const { rerender } = render(ui(data), { wrapper });
  return (next: ResponseQCIncomingDTO, open = true) => rerender(ui(next, open));
}
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const select = (i = 0) => fireEvent.click(screen.getAllByRole("checkbox")[i]!);
const typeGood = (value = "73") => fireEvent.change(screen.getByRole("spinbutton", { name: "GOOD" }), { target: { value } });
const itemBody = (sampling_plan_key: string, good_qty = 73) => ({ lot_slug: "lot-1", expected_lot_version: 2, sampling_plan_key, good_qty, reject_qty: 0 });
const body = (key: string, good = 73) => ({ expected_version: 3, decision_items: [itemBody(key, good)], idempotency_key: expect.stringMatching(/^[a-f0-9-]{36}$/) });
const expectSent = async (...bodies: object[]) => waitFor(() => expect(decideMock.mock.calls).toEqual(bodies.map(b => ["inc-1", b, expect.any(Function)])));
// A server answer that the test releases, so the order of the answers is fixed.
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((onResolve, onReject) => { resolve = onResolve; reject = onReject; });
  return { promise, resolve, reject };
}

it.each([
  [applicable(32, 3), "Sampel 32 pcs · Ac 3 / Re 4"],
  [reasonPlan("ROLL"), "Rencana sampling tidak berlaku: Satuan ROLL"],
  [reasonPlan(""), "Rencana sampling tidak berlaku: Satuan kosong"],
  ...([["QTY_NOT_WHOLE", "Qty lot PCS bukan bilangan bulat"], ["QTY_ABOVE_LIMIT", "Qty lot di luar batas hitung"], ["NO_ACTIVE_STANDARD", "Standar sampling belum berlaku"]] as const)
    .map(([reason, label]) => [{ state: "NOT_APPLICABLE", reason, plan_key: planKey }, "Rencana sampling tidak berlaku: " + label] as const),
] as const)("T24.4 renders %j as %s", (plan, line) => {
  openDialog(planned([plan]));
  expect(screen.getByText(line)).toBeTruthy();
});

describe.each(["T24.5 server refusal", "T24.7 background reload"])("%s", source => {
  beforeEach(async () => {
    const update = openDialog(planned([applicable(315, 21)], [10000]));
    select(); typeGood();
    if (source.startsWith("T24.5")) {
      decideMock.mockRejectedValueOnce(changed);
      click("Simpan");
      await screen.findByText(warning);
      expect(reload).toHaveBeenCalledTimes(1);
    }
    update(planned([applicable(200, 14, nextKey)], [10000]));
  });
  it("retains the confirmed 315 pcs line", () => { expect(screen.getByText(/Sampel 315 pcs/)).toBeTruthy(); });
  it("shows the plan warning", () => { expect(screen.getByText(warning)).toBeTruthy(); });
  it("blocks the write and focuses the alert on Simpan", async () => {
    click("Simpan");
    await waitFor(() => expect(screen.getByRole("alert")).toBe(document.activeElement));
    expect(decideMock).toHaveBeenCalledTimes(source.startsWith("T24.5") ? 1 : 0);
  });
});

describe.each([
  ["T24.6 version 2", applicable(315, 21), applicable(200, 14, nextKey), "Sampel 200 pcs · Ac 14 / Re 15"],
  ["T24.8 PCS to ROLL", applicable(32, 3), reasonPlan("ROLL", nextKey), "Rencana sampling tidak berlaku: Satuan ROLL"],
  ["T24.9 ROLL to ML", reasonPlan("ROLL"), reasonPlan("ML", nextKey), "Rencana sampling tidak berlaku: Satuan ML"],
  ["T24.9 empty to ROLL", reasonPlan(""), reasonPlan("ROLL", nextKey), "Rencana sampling tidak berlaku: Satuan ROLL"],
] as const)("%s", (_name, first, latest, text) => {
  beforeEach(async () => {
    const holds = [_name.startsWith("T24.6") ? 10000 : 150];
    const update = openDialog(planned([first], holds));
    vi.spyOn(crypto, "randomUUID").mockReturnValueOnce(KEY_1).mockReturnValueOnce(KEY_2);
    select(); typeGood();
    decideMock.mockRejectedValueOnce(changed);
    click("Simpan");
    await screen.findByText(warning);
    update(planned([latest], holds));
    click("Tampilkan Rencana Terbaru");
  });
  it("displays the accepted line and marks the change", () => {
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByText("Rencana berubah")).toBeTruthy();
    expect(screen.queryByText(warning)).toBeNull();
  });
  it("preserves the typed quantity", () => { expect(screen.getByRole("spinbutton", { name: "GOOD" })).toHaveProperty("value", "73"); });
  it("sends exactly one new decision with the accepted key and original quantities", async () => {
    click("Simpan");
    await expectSent({ ...body(planKey), idempotency_key: KEY_1 }, { ...body(nextKey), idempotency_key: KEY_2 });
    expect(decideMock.mock.calls[0]![1].idempotency_key).not.toBe(decideMock.mock.calls[1]![1].idempotency_key);
  });
});

describe.each(["T24.10 exhausted HOLD", "T24.13 reversed count"])("%s", variant => {
  beforeEach(() => {
    // AC39 (QA Q15): two counted PCS lots, each with its plan; T24.13 keeps a lot of another unit.
    const plans = variant.startsWith("T24.10") ? [applicable(32, 3), applicable(50, 5)] : [applicable(32, 3), reasonPlan("ROLL")];
    const update = openDialog(planned(plans));
    select(); typeGood(); select(1);
    update(variant.startsWith("T24.10") ? planned(plans, [150, 0]) : planned(plans, [150, 150], [1]));
  });
  it("keeps both lots with the warning until acceptance", () => {
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
    expect(screen.getByText(warning)).toBeTruthy();
  });
  it("blocks Simpan until acceptance", async () => {
    click("Simpan");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("alert")));
    expect(decideMock).not.toHaveBeenCalled();
  });
  it("removes B and retains A's quantity on acceptance", () => {
    click("Tampilkan Rencana Terbaru");
    expect(screen.queryByText("LOT-002")).toBeNull();
    expect(screen.getByRole("spinbutton", { name: "GOOD" })).toHaveProperty("value", "73");
  });
  it("sends only lot A with its confirmed key", async () => {
    click("Tampilkan Rencana Terbaru");
    click("Simpan");
    await expectSent(body(planKey));
  });
});

function countChanged(counted: boolean) {
  const plans = [applicable(32, 3), reasonPlan("ROLL")];
  const update = openDialog(planned(plans, [150, 150], [1]));
  select(); typeGood();
  update(planned(plans, [150, 150], counted ? [] : [1]));
}
describe("T24.11 still uncounted", () => {
  beforeEach(() => countChanged(false));
  it("shows A only", () => { expect(screen.queryByText("LOT-002")).toBeNull(); });
  it("keeps the form free of a warning", () => { expect(screen.queryByText(warning)).toBeNull(); });
  it("sends A only", async () => { click("Simpan"); await expectSent(body(planKey)); });
});
describe("T24.12 counted meanwhile", () => {
  beforeEach(() => countChanged(true));
  it("warns and keeps A checked with its typed quantity", () => {
    expect(screen.getByText(warning)).toBeTruthy();
    expect(screen.getByRole("checkbox").getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("spinbutton", { name: "GOOD" })).toHaveProperty("value", "73");
  });
  it("blocks submit", async () => {
    click("Simpan");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("alert")));
    expect(decideMock).not.toHaveBeenCalled();
  });
  it("adds B unchecked and preserves A after acceptance", async () => {
    click("Tampilkan Rencana Terbaru");
    expect(screen.getAllByRole("checkbox").map(box => box.getAttribute("aria-checked"))).toEqual(["true", "false"]);
    expect(screen.getByRole("spinbutton", { name: "GOOD" })).toHaveProperty("value", "73");
    click("Simpan");
    await expectSent(body(planKey));
  });
});

describe("T24.24 concurrent partial decision", () => {
  const plan = applicable(32, 3);
  function reloadLot(hold: number, lotVersion: number, incomingVersion = 4) {
    const update = openDialog(planned([plan]));
    select();
    typeGood("50");
    fireEvent.change(screen.getByRole("spinbutton", { name: "REJECT" }), { target: { value: "7" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Alasan reject" }), { target: { value: "Rusak" } });
    const latest = planned([plan], [hold]);
    latest.version = incomingVersion;
    latest.items![0]!.lots[0]!.version = lotVersion;
    update(latest);
  }
  function expectedBody(lotVersion: number) {
    return { ...body(planKey), expected_version: 4, decision_items: [{
      ...itemBody(planKey, 50), expected_lot_version: lotVersion, reject_qty: 7, reason: "Rusak",
    }] };
  }
  it("keeps HOLD 150 and warns before review", () => {
    reloadLot(100, 3);
    expect(screen.getByText(/^HOLD 150 Pcs · Sisa HOLD/)).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain(warning);
  });
  it("blocks Simpan before review", async () => {
    reloadLot(100, 3);
    click("Simpan");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("alert")));
    expect(decideMock.mock.calls).toEqual([]);
  });
  it("shows HOLD 100 and preserves the check and typed REJECT after review", () => {
    reloadLot(100, 3);
    click("Tampilkan Rencana Terbaru");
    expect(screen.getByText(/^HOLD 100 Pcs · Sisa HOLD/)).toBeTruthy();
    expect(screen.getByRole("checkbox").getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("spinbutton", { name: "REJECT" })).toHaveProperty("value", "7");
  });
  it("sends the reviewed lot version after acceptance", async () => {
    reloadLot(100, 3);
    click("Tampilkan Rencana Terbaru");
    click("Simpan");
    await expectSent(expectedBody(3));
  });
  it("warns when only the lot version changes", () => {
    reloadLot(150, 3, 3);
    expect(screen.getByRole("alert").textContent).toContain(warning);
  });
  it("warns when only HOLD changes", () => {
    reloadLot(100, 2, 3);
    expect(screen.getByRole("alert").textContent).toContain(warning);
  });
  it("sends the shown lot version and new Incoming version without a warning", async () => {
    reloadLot(150, 2);
    expect(screen.queryByRole("alert")).toBeNull();
    click("Simpan");
    await expectSent(expectedBody(2));
  });
});

describe("T24.14 lost answer", () => {
  let update: ReturnType<typeof openDialog>;
  const data = planned([applicable(32, 3)]);
  beforeEach(async () => {
    update = openDialog(data);
    select(); typeGood("100");
    decideMock.mockRejectedValueOnce(new TypeError("Lost"));
    click("Simpan");
    await screen.findByText("Status penyimpanan belum pasti");
  });
  it("locks the form and offers Kirim Ulang", () => {
    expect(screen.getByRole("spinbutton", { name: "GOOD" }).matches(":disabled,[readonly]")).toBe(true);
    expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
  });
  it("asks before closing", () => { click("Tutup"); expect(screen.getByText("Tutup tanpa memastikan status?")).toBeTruthy(); });
  async function reopen() {
    click("Tutup");
    fireEvent.click(within(screen.getByRole("dialog", { name: "Tutup tanpa memastikan status?" })).getByRole("button", { name: "Tutup" }));
    update(data, false);
    update(data);
    await screen.findByRole("button", { name: "Kirim Ulang" });
  }
  it("restores the typed attempt after close and reopen", async () => {
    await reopen();
    expect(screen.getByRole("spinbutton", { name: "GOOD" })).toHaveProperty("value", "100");
    expect(decideMock).toHaveBeenCalledTimes(1);
  });
  it("replays exactly once with the original key and payload", async () => {
    await reopen();
    click("Kirim Ulang");
    await expectSent(body(planKey, 100), body(planKey, 100));
    expect(decideMock.mock.calls[1]![1]).toEqual(decideMock.mock.calls[0]![1]);
    await waitFor(() => expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull());
  });
  it("replaces resend with an access check on 403", async () => {
    decideMock.mockRejectedValueOnce(new ApiClientError(403, "Forbidden", { code: "FORBIDDEN" }));
    click("Kirim Ulang");
    await screen.findByRole("button", { name: "Periksa Akses" });
    expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
    click("Periksa Akses");
    expect(reload.mock.calls).toEqual([[]]);
    expect(decideMock).toHaveBeenCalledTimes(2);
  });
});

it("T24.15 hidden key validation error shows the reload instruction", async () => {
  openDialog(planned([reasonPlan("ROLL")]));
  select();
  decideMock.mockRejectedValueOnce(new ApiClientError(422, "Invalid", { code: "VALIDATION_ERROR", details: [{ path: ["decision_items", 0, "sampling_plan_key"], message: "Invalid key" }] }));
  click("Simpan");
  expect((await screen.findByText("Keputusan tidak dapat disimpan. Muat ulang halaman, lalu coba lagi.")).closest('[role="alert"]')).toBeTruthy();
});
it("T24.7 waits for explicit confirmation even when the background plan changes back", async () => {
  const first = planned([applicable(315, 21)], [10000]);
  const update = openDialog(first);
  select();
  update(planned([applicable(200, 14, nextKey)], [10000]));
  expect(screen.getByText(warning)).toBeTruthy();
  update(first);
  click("Simpan");
  await waitFor(() => expect(screen.getByRole("alert")).toBe(document.activeElement));
  expect(decideMock).not.toHaveBeenCalled();
  click("Tampilkan Rencana Terbaru");
  expect(screen.queryByText(warning)).toBeNull();
});
it("T24.3 starts a new key on reopen after a confirmed refusal", async () => {
  const data = planned([reasonPlan("ROLL")]);
  const update = openDialog(data);
  select();
  decideMock.mockRejectedValueOnce(new ApiClientError(422, "Diperiksa", { code: "VALIDATION_ERROR" }));
  click("Simpan");
  await screen.findByText("Diperiksa");
  update(data, false);
  update(data);
  select();
  click("Simpan");
  await expectSent(body(planKey, 150), body(planKey, 150));
  expect(decideMock.mock.calls[1]![1].idempotency_key).not.toBe(decideMock.mock.calls[0]![1].idempotency_key);
});

// ─── T18: version choice in "Keputusan Kualitas" (sampling-standard-simplify ui.md, plan N9) ─────────────────────────
const CHOOSER = ["qc:incoming:read", "qc:incoming:decide", "qc:incoming:sampling-choose", "qc:sampling-standard:read", "purchase:po:local:read"];
const DECIDER = ["qc:incoming:read", "qc:incoming:decide", "purchase:po:local:read"];
const umumKey = "c".repeat(64);
const kritisKey = "d".repeat(64);
const mlKey = "e".repeat(64);
const standardOf = (slug: string, name: string, version_number: number, is_default: boolean) => ({ slug, name, version_number, is_default });
const umum = standardOf("umum", "Umum AQL 4,0", 1, true);
const kritis = standardOf("kritis", "Kritis AQL 1,0", 2, false);
const ketat = standardOf("ketat", "Ketat AQL 0,65", 3, false);
const versionPlan = (standard: typeof umum, ac: number, plan_key: string, sample_size = 80): QCSamplingPlanLiveDTO => ({
  state: "APPLICABLE", standard: { ...standard, document_code: "", revision: "" }, level: "II", lot_min: 501, lot_max: 1200,
  lot_qty: 1000, is_provisional: false, cell_sample_size: sample_size, cell_ac: ac, sample_size, ac, re: ac + 1, full_inspection: null, plan_key,
});
const umumPlan = versionPlan(umum, 7, umumKey);
const kritisPlan = versionPlan(kritis, 2, kritisKey);
const mlPlan = reasonPlan("ML", mlKey);
const listRow = ({ slug, name, version_number, is_default }: typeof umum): ResponseQCSamplingStandardListItemDTO => ({
  slug, name, status: "PUBLISHED", is_default, iso_based: true, version_number, document_code: "", revision: "", basis: "", aql: 4,
  default_level: "II", full_inspection_limit: 0, effective_from: "2026-12-09", notes: "", version: 1, created_by: "kepala@example.test",
  created_at: new Date("2026-12-09T01:00:00Z"), published_by: "kepala@example.test", published_at: new Date("2026-12-09T02:00:00Z"),
});
const listPage = (rows: (typeof umum)[], total = rows.length, page = 1) =>
  ({ items: rows.map(listRow), total, page, take: 25, query: { status: "PUBLISHED", page, take: 25 } });
const plansOf = (standard: typeof umum, plans: Record<string, QCSamplingPlanLiveDTO>) =>
  ({ standard, lots: Object.entries(plans).map(([lot_slug, sampling_plan]) => ({ lot_slug, sampling_plan })) });
const listQuery = (page = 1, search?: string) => ({ status: "PUBLISHED", search, page, take: 25 });
const combobox = (name = "Standar sampling") => screen.getByRole("combobox", { name });
const lotGroup = (code: string) => within(screen.getByRole("group", { name: new RegExp(code) }));
const typeIn = (name: string | RegExp, value: string, scope = within(document.body)) => fireEvent.change(scope.getByRole("textbox", { name }), { target: { value } });
// The required mark follows the label (DS-O01).
const reasonLabel = /^Alasan memakai standar ini/;
const notPublished = new ApiClientError(409, "Standar sampling tidak terbit", { code: "SAMPLING_STANDARD_NOT_PUBLISHED" });
async function pick(option: string, name = "Standar sampling") {
  await waitFor(() => expect(combobox(name).hasAttribute("disabled")).toBe(false));
  fireEvent.click(combobox(name));
  fireEvent.click(await screen.findByRole("option", { name: option }));
}
function openChoice(data: ResponseQCIncomingDTO, grants = CHOOSER) {
  const store = signInWith(grants);
  const { wrapper, client } = setupQueryClient();
  const ui = (next: ResponseQCIncomingDTO, open = true) =>
    <Provider store={store}><IncomingDecisionDialog open={open} incoming={next} onOpenChange={vi.fn()} /></Provider>;
  const { rerender } = render(ui(data), { wrapper });
  return { client, update: (next: ResponseQCIncomingDTO, open = true) => rerender(ui(next, open)) };
}
const decided = (lot: string, key: string, extra: object = {}) => ({ lot_slug: lot, expected_lot_version: 2, good_qty: 1000, reject_qty: 0, sampling_plan_key: key, ...extra });
const sent = (...items: object[]) => ({ expected_version: 3, decision_items: items, idempotency_key: expect.stringMatching(/^[a-f0-9-]{36}$/) });
const chosen = (reason = "Botol kaca, supplier baru") => ({ sampling_standard_slug: "kritis", sampling_reason: reason });
const oneLot = () => planned([umumPlan], [1000]);

describe("T18 version choice", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    listMock.mockResolvedValue(listPage([umum, kritis]));
    samplingPlansMock.mockResolvedValue(plansOf(kritis, { "lot-1": kritisPlan, "lot-2": kritisPlan }));
  });

  it("T18.1 AC9 preselects the default, and after a default move the new default", async () => {
    const { update } = openChoice(oneLot());
    expect(combobox().textContent).toBe("Umum AQL 4,0 (Default)");
    update(oneLot(), false);
    update(planned([versionPlan({ ...kritis, is_default: true }, 2, kritisKey)], [1000]));
    expect(combobox().textContent).toBe("Kritis AQL 1,0 (Default)");
  });

  it("T18.2 AC15 shows the version as text without the choose key", () => {
    openChoice(oneLot(), DECIDER);
    expect(screen.getByText("Standar sampling: Umum AQL 4,0 (Default)")).toBeTruthy();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Ubah standar" })).toBeNull();
    expect(listMock).not.toHaveBeenCalled();
  });

  it("T18.3 AC14 reads the plans of the chosen version and sends its slug, reason, and plan key", async () => {
    openChoice(oneLot());
    expect(screen.getByText("Sampel 80 pcs · Ac 7 / Re 8")).toBeTruthy();
    await pick("Kritis AQL 1,0");
    await screen.findByText("Sampel 80 pcs · Ac 2 / Re 3");
    expect(combobox().textContent).toBe("Kritis AQL 1,0");
    expect(samplingPlansMock.mock.calls).toEqual([["inc-1", "kritis", expect.any(Function)]]);
    expect(listMock.mock.calls).toEqual([[listQuery()]]);
    select();
    typeIn(reasonLabel, "Botol kaca, supplier baru");
    click("Simpan");
    await expectSent(sent(decided("lot-1", kritisKey, chosen())));
  });

  it("T18.4 AC11 offers only the PUBLISHED versions of the server list, and a restored one again", async () => {
    const { client } = openChoice(oneLot());
    await waitFor(() => expect(combobox().hasAttribute("disabled")).toBe(false));
    fireEvent.click(combobox());
    expect(await screen.findByRole("option", { name: "Kritis AQL 1,0" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: "Ketat AQL 0,65" })).toBeNull();
    listMock.mockResolvedValue(listPage([umum, kritis, ketat]));
    await act(() => client.invalidateQueries({ queryKey: samplingStandardKeys.all }));
    expect(await screen.findByRole("option", { name: "Ketat AQL 0,65" })).toBeTruthy();
    expect(listMock.mock.calls).toEqual([[listQuery()], [listQuery()]]);
  });

  it("T18.5 AC16 requires the reason of a chosen version and sends nothing", async () => {
    openChoice(oneLot());
    await pick("Kritis AQL 1,0");
    await screen.findByText("Sampel 80 pcs · Ac 2 / Re 3");
    select();
    click("Simpan");
    expect(await screen.findByText("Alasan wajib diisi")).toBeTruthy();
    expect(decideMock).not.toHaveBeenCalled();
  });

  it("T18.6 Ubah standar gives one lot its own version and reason with the same combobox", async () => {
    openChoice(planned([umumPlan, umumPlan], [1000, 1000]));
    fireEvent.click(lotGroup("LOT-002").getByRole("button", { name: "Ubah standar" }));
    await pick("Kritis AQL 1,0", "Standar sampling LOT-002");
    await lotGroup("LOT-002").findByText("Sampel 80 pcs · Ac 2 / Re 3");
    expect(lotGroup("LOT-001").getByText("Sampel 80 pcs · Ac 7 / Re 8")).toBeTruthy();
    expect(screen.getAllByRole("textbox", { name: reasonLabel })).toHaveLength(1);
    typeIn(reasonLabel, "Lot retur supplier", lotGroup("LOT-002"));
    select(0); select(1);
    click("Simpan");
    await expectSent(sent(decided("lot-1", umumKey), decided("lot-2", kritisKey, chosen("Lot retur supplier"))));
  });

  it("T18.6 Pakai standar dialog returns the lot to the dialog choice", async () => {
    openChoice(planned([umumPlan, umumPlan], [1000, 1000]));
    fireEvent.click(lotGroup("LOT-002").getByRole("button", { name: "Ubah standar" }));
    await pick("Kritis AQL 1,0", "Standar sampling LOT-002");
    await lotGroup("LOT-002").findByText("Sampel 80 pcs · Ac 2 / Re 3");
    fireEvent.click(lotGroup("LOT-002").getByRole("button", { name: "Pakai standar dialog" }));
    expect(lotGroup("LOT-002").getByText("Sampel 80 pcs · Ac 7 / Re 8")).toBeTruthy();
    expect(lotGroup("LOT-002").queryByRole("combobox")).toBeNull();
    select(1);
    click("Simpan");
    await expectSent(sent(decided("lot-2", umumKey)));
  });

  it("T18.7 AC29 gives the chosen version only to the lot with a plan", async () => {
    samplingPlansMock.mockResolvedValue(plansOf(kritis, { "lot-1": kritisPlan, "lot-2": reasonPlan("ML", "f".repeat(64)) }));
    openChoice(planned([umumPlan, mlPlan], [1000, 1000]));
    expect(lotGroup("LOT-002").queryByRole("button", { name: "Ubah standar" })).toBeNull();
    await pick("Kritis AQL 1,0");
    await lotGroup("LOT-001").findByText("Sampel 80 pcs · Ac 2 / Re 3");
    expect(lotGroup("LOT-002").getByText("Rencana sampling tidak berlaku: Satuan ML")).toBeTruthy();
    typeIn(reasonLabel, "Botol kaca, supplier baru");
    select(0); select(1);
    click("Simpan");
    await expectSent(sent(decided("lot-1", kritisKey, chosen()), decided("lot-2", mlKey)));
  });

  describe("T18.8 AC18 a chosen version archived in another session", () => {
    beforeEach(async () => {
      openChoice(oneLot());
      await pick("Kritis AQL 1,0");
      await screen.findByText("Sampel 80 pcs · Ac 2 / Re 3");
      select();
      typeIn(reasonLabel, "Botol kaca, supplier baru");
      decideMock.mockRejectedValueOnce(changed);
      samplingPlansMock.mockRejectedValueOnce(notPublished);
      click("Simpan");
      await screen.findByText(warning);
    });
    it("shows Rencana sampling berubah and reads the chosen version again", async () => {
      expect(screen.getByText("Rencana sampling berubah")).toBeTruthy();
      await waitFor(() => expect(samplingPlansMock).toHaveBeenCalledTimes(2));
      expect(reload).toHaveBeenCalledTimes(1);
    });
    it("falls back to the default with Rencana berubah and without the reason", async () => {
      await waitFor(() => expect(samplingPlansMock).toHaveBeenCalledTimes(2));
      click("Tampilkan Rencana Terbaru");
      expect(screen.getByText("Sampel 80 pcs · Ac 7 / Re 8")).toBeTruthy();
      expect(screen.getByText("Rencana berubah")).toBeTruthy();
      expect(combobox().textContent).toBe("Umum AQL 4,0 (Default)");
      expect(screen.queryByRole("textbox", { name: reasonLabel })).toBeNull();
      click("Simpan");
      await expectSent(sent(decided("lot-1", kritisKey, chosen())), sent(decided("lot-1", umumKey)));
    });
  });

  it("T18.9 BR14 compares each chosen version with a new read and takes it on Tampilkan Rencana Terbaru", async () => {
    const { client } = openChoice(oneLot());
    await pick("Kritis AQL 1,0");
    await screen.findByText("Sampel 80 pcs · Ac 2 / Re 3");
    typeIn(reasonLabel, "Botol kaca, supplier baru");
    samplingPlansMock.mockResolvedValueOnce(plansOf(kritis, { "lot-1": versionPlan(kritis, 3, "f".repeat(64), 125) }));
    await act(() => client.invalidateQueries({ queryKey: qcIncomingKeys.all }));
    await screen.findByText(warning);
    expect(screen.getByText("Sampel 80 pcs · Ac 2 / Re 3")).toBeTruthy();
    click("Tampilkan Rencana Terbaru");
    expect(screen.getByText("Sampel 125 pcs · Ac 3 / Re 4")).toBeTruthy();
    expect(screen.getByText("Rencana berubah")).toBeTruthy();
    expect(screen.getByRole("textbox", { name: reasonLabel })).toHaveProperty("value", "Botol kaca, supplier baru");
    expect(combobox().textContent).toBe("Kritis AQL 1,0");
  });

  it("T18.10 AC19 a 409 on a lot on the default shows Rencana sampling berubah and reloads the plans", async () => {
    openChoice(oneLot());
    select();
    decideMock.mockRejectedValueOnce(changed);
    click("Simpan");
    await screen.findByText(warning);
    expect(screen.getByText("Rencana sampling berubah")).toBeTruthy();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("T18.11 DS-M04 shows a busy lot line and holds Simpan while the plans of a choice load", async () => {
    let answer: (value: unknown) => void = () => undefined;
    samplingPlansMock.mockReturnValueOnce(new Promise(resolve => { answer = resolve; }));
    openChoice(oneLot());
    await pick("Kritis AQL 1,0");
    expect(await screen.findByText("Memuat rencana sampling...")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Simpan" })).toHaveProperty("disabled", true);
    await act(async () => answer(plansOf(kritis, { "lot-1": kritisPlan })));
    await screen.findByText("Sampel 80 pcs · Ac 2 / Re 3");
    expect(screen.getByRole("button", { name: "Simpan" })).toHaveProperty("disabled", false);
  });

  it("T18.12 keeps the previous choice with an inline error when the plans of a choice fail", async () => {
    samplingPlansMock.mockRejectedValueOnce(new ApiClientError(503, "Unavailable"));
    openChoice(oneLot());
    await pick("Kritis AQL 1,0");
    expect(await screen.findByText("Rencana sampling gagal dimuat.")).toBeTruthy();
    expect(combobox().textContent).toBe("Umum AQL 4,0 (Default)");
    expect(screen.getByText("Sampel 80 pcs · Ac 7 / Re 8")).toBeTruthy();
    click("Coba Lagi");
    await screen.findByText("Sampel 80 pcs · Ac 2 / Re 3");
    expect(screen.queryByText("Rencana sampling gagal dimuat.")).toBeNull();
  });

  it("T18.13 shows the list error with Coba Lagi and holds Simpan until the list loads", async () => {
    listMock.mockRejectedValueOnce(new ApiClientError(503, "Unavailable"));
    openChoice(oneLot());
    expect(await screen.findByText("Standar sampling gagal dimuat.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Simpan" })).toHaveProperty("disabled", true);
    click("Coba Lagi");
    await waitFor(() => expect(screen.queryByText("Standar sampling gagal dimuat.")).toBeNull());
    expect(screen.getByRole("button", { name: "Simpan" })).toHaveProperty("disabled", false);
  });

  it("T18.14 states that no version is published when no standard applies", () => {
    openChoice(planned([{ state: "NOT_APPLICABLE", reason: "NO_ACTIVE_STANDARD", plan_key: planKey }], [1000]));
    expect(screen.getByText("Standar sampling belum terbit")).toBeTruthy();
    expect(screen.getByText("Rencana sampling tidak berlaku: Standar sampling belum berlaku")).toBeTruthy();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("T18.15 DS-O02 reaches the next page of versions with Muat lagi", async () => {
    listMock.mockResolvedValueOnce(listPage([umum, kritis], 26)).mockResolvedValueOnce(listPage([ketat], 26, 2));
    openChoice(oneLot());
    await waitFor(() => expect(combobox().hasAttribute("disabled")).toBe(false));
    fireEvent.click(combobox());
    fireEvent.click(await screen.findByRole("button", { name: "Muat lagi" }));
    expect(await screen.findByRole("option", { name: "Ketat AQL 0,65" })).toBeTruthy();
    expect(listMock.mock.calls).toEqual([[listQuery()], [listQuery(2)]]);
  });

  it("T18.16 FD06 sends one list read with the trimmed term after a burst of keystrokes", async () => {
    openChoice(oneLot());
    await waitFor(() => expect(combobox().hasAttribute("disabled")).toBe(false));
    fireEvent.click(combobox());
    const search = await screen.findByPlaceholderText("Cari...");
    vi.useFakeTimers();
    try {
      for (const term of ["k", "kr", "kri", "kri "]) fireEvent.change(search, { target: { value: term } });
      await act(() => vi.advanceTimersByTimeAsync(299));
      expect(listMock.mock.calls).toEqual([[listQuery()]]);
      await act(() => vi.advanceTimersByTimeAsync(1));
    } finally {
      vi.useRealTimers();
    }
    await waitFor(() => expect(listMock.mock.calls).toEqual([[listQuery()], [listQuery(1, "kri")]]));
  });

  // ─── Shared by the review fix rounds of the fe track ─────────────────────────────────────────────────────────────
  const ketatPlan = versionPlan(ketat, 1, "9".repeat(64));
  const kritisDefault = { ...kritis, is_default: true };
  const kritisDefaultKey = "8".repeat(64);
  const kritisDefaultPlan = versionPlan(kritisDefault, 2, kritisDefaultKey);
  const ketatDefaultKey = "7".repeat(64);
  const ketatDefaultPlan = versionPlan({ ...ketat, is_default: true }, 1, ketatDefaultKey);
  const unavailable = () => new ApiClientError(503, "Unavailable");
  const hint = "Alasan tampil di Riwayat. Jangan isi data pribadi.";
  // clearAllMocks keeps the once-queues: a case that stops early must not hand its queued answers to the next case.
  function resetChoiceMocks() {
    for (const mock of [decideMock, samplingPlansMock, listMock, reload]) mock.mockReset();
    reload.mockImplementation(async () => true);
    listMock.mockResolvedValue(listPage([umum, kritis]));
    samplingPlansMock.mockResolvedValue(plansOf(kritis, { "lot-1": kritisPlan, "lot-2": kritisPlan }));
  }
  async function chooseKritis(data = oneLot()) {
    const view = openChoice(data);
    await pick("Kritis AQL 1,0");
    await screen.findAllByText("Sampel 80 pcs · Ac 2 / Re 3");
    return view;
  }
  async function lotChoice(option: string, code = "LOT-002") {
    fireEvent.click(lotGroup(code).getByRole("button", { name: "Ubah standar" }));
    await pick(option, `Standar sampling ${code}`);
  }
  async function reloadWith(view: ReturnType<typeof openChoice>, next: ResponseQCIncomingDTO) {
    view.update(next);
    await act(() => view.client.invalidateQueries({ queryKey: qcIncomingKeys.all }));
  }

  // ─── FE-fix-r1: CODE review r1 of the fe track, findings F2–F4 and F6–F9 ─────────────────────────────────────────
  describe("FE-fix-r1", () => {
    beforeEach(() => { resetChoiceMocks(); });

    it("F2 BR14 after a 409 and a 503 read of the chosen version, offers Coba Lagi and takes the plans only after the reads end", async () => {
      await chooseKritis();
      select();
      typeIn(reasonLabel, "Botol kaca, supplier baru");
      decideMock.mockRejectedValueOnce(changed);
      samplingPlansMock.mockRejectedValueOnce(unavailable());
      click("Simpan");
      await screen.findByText(warning);
      expect(await screen.findByText("Rencana sampling terbaru gagal dimuat.")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Tampilkan Rencana Terbaru" })).toBeNull();
      samplingPlansMock.mockRejectedValueOnce(notPublished);
      click("Coba Lagi");
      fireEvent.click(await screen.findByRole("button", { name: "Tampilkan Rencana Terbaru" }));
      expect(reload).toHaveBeenCalledTimes(2);
      expect(samplingPlansMock).toHaveBeenCalledTimes(3);
      expect(screen.getByText("Sampel 80 pcs · Ac 7 / Re 8")).toBeTruthy();
      expect(combobox().textContent).toBe("Umum AQL 4,0 (Default)");
      click("Simpan");
      await expectSent(sent(decided("lot-1", kritisKey, chosen())), sent(decided("lot-1", umumKey)));
    });

    it("F2 another 409 reloads the detail and the chosen versions together", async () => {
      await chooseKritis();
      select();
      typeIn(reasonLabel, "Botol kaca, supplier baru");
      decideMock.mockRejectedValueOnce(new ApiClientError(409, "Data Incoming berubah", { code: "STALE_VERSION" }));
      click("Simpan");
      await waitFor(() => expect(samplingPlansMock).toHaveBeenCalledTimes(2));
      expect(reload).toHaveBeenCalledTimes(1);
    });

    it("F3 BR14 reads a version again when it is chosen again, and keeps the default when it left PUBLISHED", async () => {
      await chooseKritis();
      await pick("Umum AQL 4,0 (Default)");
      await screen.findByText("Sampel 80 pcs · Ac 7 / Re 8");
      samplingPlansMock.mockRejectedValueOnce(notPublished);
      await pick("Kritis AQL 1,0");
      expect(await screen.findByText("Rencana sampling gagal dimuat.")).toBeTruthy();
      expect(samplingPlansMock.mock.calls).toEqual(Array(2).fill(["inc-1", "kritis", expect.any(Function)]));
      expect(combobox().textContent).toBe("Umum AQL 4,0 (Default)");
      expect(screen.getByText("Sampel 80 pcs · Ac 7 / Re 8")).toBeTruthy();
      expect(screen.queryByRole("textbox", { name: reasonLabel })).toBeNull();
      select();
      click("Simpan");
      await expectSent(sent(decided("lot-1", umumKey)));
    });

    it("F3 merges a choice read with the running read of the same version", async () => {
      const view = openChoice(planned([umumPlan, umumPlan], [1000, 1000]));
      await lotChoice("Kritis AQL 1,0");
      await lotGroup("LOT-002").findByText("Sampel 80 pcs · Ac 2 / Re 3");
      let answer: (value: unknown) => void = () => undefined;
      samplingPlansMock.mockReturnValueOnce(new Promise(resolve => { answer = resolve; }));
      void view.client.invalidateQueries({ queryKey: qcIncomingKeys.all });
      await waitFor(() => expect(samplingPlansMock).toHaveBeenCalledTimes(2));
      await pick("Kritis AQL 1,0");
      await act(async () => answer(plansOf(kritis, { "lot-1": kritisPlan, "lot-2": kritisPlan })));
      await lotGroup("LOT-001").findByText("Sampel 80 pcs · Ac 2 / Re 3");
      expect(samplingPlansMock).toHaveBeenCalledTimes(2);
    });

    it("F4 BR13 AC16 clears the reason when the chosen version changes, and sends the new version with its own reason", async () => {
      listMock.mockResolvedValue(listPage([umum, kritis, ketat]));
      await chooseKritis();
      typeIn(reasonLabel, "Botol kaca, supplier baru");
      samplingPlansMock.mockResolvedValueOnce(plansOf(ketat, { "lot-1": ketatPlan }));
      await pick("Ketat AQL 0,65");
      await screen.findByText("Sampel 80 pcs · Ac 1 / Re 2");
      expect(screen.getByRole("textbox", { name: reasonLabel })).toHaveProperty("value", "");
      select();
      click("Simpan");
      expect(await screen.findByText("Alasan wajib diisi")).toBeTruthy();
      expect(decideMock).not.toHaveBeenCalled();
      typeIn(reasonLabel, "Uji ketat supplier baru");
      click("Simpan");
      await expectSent(sent(decided("lot-1", ketatPlan.plan_key, { sampling_standard_slug: "ketat", sampling_reason: "Uji ketat supplier baru" })));
    });

    it("F4 BR13 a dialog choice that became the default after a reload is sent as the default, without its reason", async () => {
      const view = await chooseKritis();
      typeIn(reasonLabel, "Botol kaca, supplier baru");
      samplingPlansMock.mockResolvedValue(plansOf(kritisDefault, { "lot-1": kritisDefaultPlan }));
      await reloadWith(view, planned([kritisDefaultPlan], [1000]));
      fireEvent.click(await screen.findByRole("button", { name: "Tampilkan Rencana Terbaru" }));
      expect(combobox().textContent).toBe("Kritis AQL 1,0 (Default)");
      expect(screen.queryByRole("textbox", { name: reasonLabel })).toBeNull();
      select();
      click("Simpan");
      await expectSent(sent(decided("lot-1", kritisDefaultKey)));
    });

    it("F4 BR13 a lot choice that became the default after a reload is sent as the default, without its reason", async () => {
      const view = openChoice(planned([umumPlan, umumPlan], [1000, 1000]));
      await lotChoice("Kritis AQL 1,0");
      await lotGroup("LOT-002").findByText("Sampel 80 pcs · Ac 2 / Re 3");
      typeIn(reasonLabel, "Lot retur supplier", lotGroup("LOT-002"));
      samplingPlansMock.mockResolvedValue(plansOf(kritisDefault, { "lot-1": kritisDefaultPlan, "lot-2": kritisDefaultPlan }));
      await reloadWith(view, planned([kritisDefaultPlan, kritisDefaultPlan], [1000, 1000]));
      fireEvent.click(await screen.findByRole("button", { name: "Tampilkan Rencana Terbaru" }));
      expect(combobox("Standar sampling LOT-002").textContent).toBe("Kritis AQL 1,0 (Default)");
      expect(screen.queryByRole("textbox", { name: reasonLabel })).toBeNull();
      select(1);
      click("Simpan");
      await expectSent(sent(decided("lot-2", kritisDefaultKey)));
    });

    it("F6 FD06 reads no chosen version while the dialog is closed and the detail is invalidated", async () => {
      const view = await chooseKritis();
      expect(samplingPlansMock).toHaveBeenCalledTimes(1);
      view.update(oneLot(), false);
      await act(() => view.client.invalidateQueries({ queryKey: qcIncomingKeys.detail("inc-1") }));
      expect(samplingPlansMock).toHaveBeenCalledTimes(1);
    });

    it("F7 FU06 shows every version that the server returns for the term, without a local filter", async () => {
      const sigma = standardOf("os", "ΟΣ", 4, false);
      listMock.mockImplementation(async ({ search }: { search?: string }) => search ? listPage([sigma]) : listPage([umum, kritis]));
      openChoice(oneLot());
      await waitFor(() => expect(combobox().hasAttribute("disabled")).toBe(false));
      fireEvent.click(combobox());
      fireEvent.change(await screen.findByPlaceholderText("Cari..."), { target: { value: "Σ" } });
      expect(await screen.findByRole("option", { name: "ΟΣ" })).toBeTruthy();
      expect(listMock.mock.calls).toEqual([[listQuery()], [listQuery(1, "Σ")]]);
    });

    it("F7 FU04 shows the load and the failure of the active term, and Simpan waits for the failed term", async () => {
      let refuse: (error: Error) => void = () => undefined;
      listMock.mockImplementation(({ search }: { search?: string }) => search
        ? new Promise((_, reject) => { refuse = reject; }) : Promise.resolve(listPage([umum, kritis])));
      openChoice(oneLot());
      await waitFor(() => expect(combobox().hasAttribute("disabled")).toBe(false));
      fireEvent.click(combobox());
      fireEvent.change(await screen.findByPlaceholderText("Cari..."), { target: { value: "kri" } });
      expect(await screen.findByText("Memuat standar sampling...")).toBeTruthy();
      // FE-fix-r2 F4: the load shows from the first keystroke, so wait for the request of the term before its answer.
      await waitFor(() => expect(listMock).toHaveBeenLastCalledWith(listQuery(1, "kri")));
      expect(screen.getByText("Memuat standar sampling...")).toBeTruthy();
      await act(async () => refuse(unavailable()));
      expect(await screen.findByText("Standar sampling gagal dimuat.")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Simpan", hidden: true })).toHaveProperty("disabled", true);
      listMock.mockImplementation(async () => listPage([kritis]));
      click("Coba Lagi");
      expect(await screen.findByRole("option", { name: "Kritis AQL 1,0" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Simpan", hidden: true })).toHaveProperty("disabled", false);
    });

    it("F8 marks Rencana berubah only on the lot on the default when the default moves", async () => {
      const view = openChoice(planned([umumPlan, umumPlan], [1000, 1000]));
      await lotChoice("Kritis AQL 1,0");
      await lotGroup("LOT-002").findByText("Sampel 80 pcs · Ac 2 / Re 3");
      typeIn(reasonLabel, "Lot retur supplier", lotGroup("LOT-002"));
      await reloadWith(view, planned([ketatDefaultPlan, ketatDefaultPlan], [1000, 1000]));
      fireEvent.click(await screen.findByRole("button", { name: "Tampilkan Rencana Terbaru" }));
      expect(lotGroup("LOT-001").getByText("Rencana berubah")).toBeTruthy();
      expect(lotGroup("LOT-002").queryByText("Rencana berubah")).toBeNull();
      select(0); select(1);
      click("Simpan");
      await expectSent(sent(decided("lot-1", ketatDefaultKey), decided("lot-2", kritisKey, chosen("Lot retur supplier"))));
    });

    it("F9 C10 tells the user to keep personal data out of the dialog and the lot reason", async () => {
      await chooseKritis(planned([umumPlan, umumPlan], [1000, 1000]));
      await lotChoice("Kritis AQL 1,0");
      const fields = await screen.findAllByRole("textbox", { name: reasonLabel });
      expect(fields).toHaveLength(2);
      for (const field of fields) {
        expect(document.getElementById(field.getAttribute("aria-describedby") ?? "")?.textContent).toBe(hint);
      }
    });
  });

  // ─── FE-fix-r2: CODE review r2 of the fe track, findings F1–F4 ──────────────────────────────────────────────────
  describe("FE-fix-r2", () => {
    const saveButton = () => screen.getByRole("button", { name: "Simpan", hidden: true });
    const refreshFailed = "Rencana sampling terbaru gagal dimuat.";
    const optionNames = () => screen.queryAllByRole("option").map(option => option.textContent);
    beforeEach(() => { resetChoiceMocks(); });
    afterEach(() => { onlineManager.setOnline(true); });

    async function openSearch() {
      await waitFor(() => expect(combobox().hasAttribute("disabled")).toBe(false));
      fireEvent.click(combobox());
      return screen.findByPlaceholderText("Cari...");
    }

    it("F1 BR14 AC18 after a generic 409, holds Simpan until the detail and the chosen version load, offers Coba Lagi on a 503, then sends the new Incoming version", async () => {
      const view = await chooseKritis();
      select();
      typeIn(reasonLabel, "Botol kaca, supplier baru");
      const detail = deferred<boolean>();
      const plans = deferred<unknown>();
      reload.mockImplementationOnce(() => detail.promise);
      samplingPlansMock.mockReturnValueOnce(plans.promise);
      decideMock.mockRejectedValueOnce(new ApiClientError(409, "Data Incoming berubah", { code: "STALE_VERSION" }));
      click("Simpan");
      await waitFor(() => expect(samplingPlansMock).toHaveBeenCalledTimes(2));
      // The detail answers first: a new Incoming version with the same lots. The read of the chosen version then fails.
      view.update({ ...oneLot(), version: 4 });
      await act(async () => detail.resolve(true));
      expect(saveButton()).toHaveProperty("disabled", true);
      await act(async () => plans.reject(unavailable()));
      expect(await screen.findByText(refreshFailed)).toBeTruthy();
      expect(saveButton()).toHaveProperty("disabled", true);
      expect(screen.queryByRole("button", { name: "Tampilkan Rencana Terbaru" })).toBeNull();
      click("Coba Lagi");
      await waitFor(() => expect(saveButton()).toHaveProperty("disabled", false));
      expect(screen.queryByText(refreshFailed)).toBeNull();
      expect(reload).toHaveBeenCalledTimes(2);
      expect(samplingPlansMock).toHaveBeenCalledTimes(3);
      click("Simpan");
      await expectSent(sent(decided("lot-1", kritisKey, chosen())), { ...sent(decided("lot-1", kritisKey, chosen())), expected_version: 4 });
    });

    it("F1 BR14 AC19 keeps Tampilkan Rencana Terbaru back while the read of the chosen version is paused offline", async () => {
      await chooseKritis();
      select();
      typeIn(reasonLabel, "Botol kaca, supplier baru");
      decideMock.mockImplementationOnce(async () => { onlineManager.setOnline(false); throw changed; });
      click("Simpan");
      await screen.findByText("Rencana sampling berubah");
      expect(screen.queryByRole("button", { name: "Tampilkan Rencana Terbaru" })).toBeNull();
      expect(saveButton()).toHaveProperty("disabled", true);
      expect(samplingPlansMock).toHaveBeenCalledTimes(1);
      act(() => onlineManager.setOnline(true));
      fireEvent.click(await screen.findByRole("button", { name: "Tampilkan Rencana Terbaru" }));
      expect(samplingPlansMock).toHaveBeenCalledTimes(2);
      click("Simpan");
      await expectSent(sent(decided("lot-1", kritisKey, chosen())), sent(decided("lot-1", kritisKey, chosen())));
    });

    it("F2 BR12 BR13 a lot choice that became the default stays on the default when the dialog choice changes later", async () => {
      listMock.mockResolvedValue(listPage([umum, kritis, ketat]));
      const view = openChoice(planned([umumPlan, umumPlan], [1000, 1000]));
      await lotChoice("Kritis AQL 1,0");
      await lotGroup("LOT-002").findByText("Sampel 80 pcs · Ac 2 / Re 3");
      typeIn(reasonLabel, "Lot retur supplier", lotGroup("LOT-002"));
      samplingPlansMock.mockResolvedValue(plansOf(kritisDefault, { "lot-1": kritisDefaultPlan, "lot-2": kritisDefaultPlan }));
      await reloadWith(view, planned([kritisDefaultPlan, kritisDefaultPlan], [1000, 1000]));
      fireEvent.click(await screen.findByRole("button", { name: "Tampilkan Rencana Terbaru" }));
      samplingPlansMock.mockResolvedValueOnce(plansOf(ketat, { "lot-1": ketatPlan, "lot-2": ketatPlan }));
      await pick("Ketat AQL 0,65");
      await lotGroup("LOT-001").findByText("Sampel 80 pcs · Ac 1 / Re 2");
      expect(lotGroup("LOT-002").getByText("Sampel 80 pcs · Ac 2 / Re 3")).toBeTruthy();
      expect(combobox("Standar sampling LOT-002").textContent).toBe("Kritis AQL 1,0 (Default)");
      expect(screen.getAllByRole("textbox", { name: reasonLabel })).toHaveLength(1);
      typeIn(reasonLabel, "Uji ketat supplier baru");
      select(0); select(1);
      click("Simpan");
      await expectSent(sent(
        decided("lot-1", ketatPlan.plan_key, { sampling_standard_slug: "ketat", sampling_reason: "Uji ketat supplier baru" }),
        decided("lot-2", kritisDefaultKey),
      ));
    });

    it("F3 BR13 BR14 holds Tampilkan Rencana Terbaru while the plans of a choice load, then takes the new default without a reason", async () => {
      const view = openChoice(oneLot());
      await reloadWith(view, planned([kritisDefaultPlan], [1000]));
      await screen.findByText(warning);
      const plans = deferred<unknown>();
      samplingPlansMock.mockReturnValueOnce(plans.promise);
      await pick("Kritis AQL 1,0");
      expect(await screen.findByText("Memuat rencana sampling...")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Tampilkan Rencana Terbaru" })).toBeNull();
      await act(async () => plans.resolve(plansOf(kritisDefault, { "lot-1": kritisDefaultPlan })));
      fireEvent.click(await screen.findByRole("button", { name: "Tampilkan Rencana Terbaru" }));
      expect(combobox().textContent).toBe("Kritis AQL 1,0 (Default)");
      expect(screen.queryByRole("textbox", { name: reasonLabel })).toBeNull();
      select();
      click("Simpan");
      await expectSent(sent(decided("lot-1", kritisDefaultKey)));
    });

    it("F4 FU06 shows the server answer of a typed name as it is, without the chosen version above the exact match", async () => {
      listMock.mockImplementation(async ({ search }: { search?: string }) => search ? listPage([kritis]) : listPage([umum, ketat]));
      openChoice(oneLot());
      fireEvent.change(await openSearch(), { target: { value: "Kritis AQL 1,0" } });
      expect(await screen.findByRole("option", { name: "Kritis AQL 1,0" })).toBeTruthy();
      expect(optionNames()).toEqual(["Kritis AQL 1,0"]);
      expect(screen.getByRole("combobox", { name: "Standar sampling", hidden: true }).textContent).toBe("Umum AQL 4,0 (Default)");
    });

    it("F4 FU04 shows Tidak ada hasil when the server finds no version for the typed term", async () => {
      listMock.mockImplementation(async ({ search }: { search?: string }) => search ? listPage([]) : listPage([umum, kritis]));
      openChoice(oneLot());
      fireEvent.change(await openSearch(), { target: { value: "Tidak terdaftar" } });
      expect(await screen.findByText("Tidak ada hasil")).toBeTruthy();
      expect(optionNames()).toEqual([]);
      expect(screen.queryByText("Memuat standar sampling...")).toBeNull();
    });

    it("F4 FU04 holds the choice while a new term waits for its answer, then shows the answer of that term in server order", async () => {
      const ketatAnswer = deferred<ReturnType<typeof listPage>>();
      listMock.mockImplementation(({ search }: { search?: string }) => search === "ket"
        ? ketatAnswer.promise : Promise.resolve(search ? listPage([kritis]) : listPage([umum, kritis])));
      openChoice(oneLot());
      const input = await openSearch();
      fireEvent.change(input, { target: { value: "kri" } });
      expect(await screen.findByRole("option", { name: "Kritis AQL 1,0" })).toBeTruthy();
      fireEvent.change(input, { target: { value: "ket" } });
      // The answer of "kri" is not the answer of the typed term: no option can be chosen during the pause in typing.
      expect(optionNames()).toEqual([]);
      expect(screen.getByText("Memuat standar sampling...")).toBeTruthy();
      expect(screen.queryByText("Tidak ada hasil")).toBeNull();
      await waitFor(() => expect(listMock).toHaveBeenLastCalledWith(listQuery(1, "ket")));
      expect(optionNames()).toEqual([]);
      expect(screen.getByText("Memuat standar sampling...")).toBeTruthy();
      await act(async () => ketatAnswer.resolve(listPage([ketat, umum])));
      expect(await screen.findByRole("option", { name: "Ketat AQL 0,65" })).toBeTruthy();
      expect(optionNames()).toEqual(["Ketat AQL 0,65", "Umum AQL 4,0 (Default)"]);
      expect(screen.queryByText("Memuat standar sampling...")).toBeNull();
    });
  });

  // ─── FE-fix-r3: CODE review r3 of the fe track, findings F1–F3 ──────────────────────────────────────────────────
  // Rounds 1–3 each found a response order of the 409 recovery or the version choice that one patch missed. One table
  // drives every order through the one refresh cycle and the one apply point, and checks the payload of Simpan.
  describe("FE-fix-r3 response orders", () => {
    const saveButton = () => screen.getByRole("button", { name: "Simpan", hidden: true });
    const acceptButton = () => screen.queryByRole("button", { name: "Tampilkan Rencana Terbaru" });
    const refreshFailed = "Rencana sampling terbaru gagal dimuat.";
    const choiceFailed = "Rencana sampling gagal dimuat.";
    const conflict = () => new ApiClientError(409, "Data Incoming berubah", { code: "STALE_VERSION" });
    // The answer of the chosen version that the choice read gave: the same plans, so only the order of the answers matters.
    const kritisPlans = () => plansOf(kritis, { "lot-1": kritisPlan, "lot-2": kritisPlan });
    const keptChoice = sent(decided("lot-1", kritisKey, chosen()));
    const nextIncoming = () => ({ ...oneLot(), version: 4 });
    beforeEach(() => { resetChoiceMocks(); });
    afterEach(() => { onlineManager.setOnline(true); });

    // Each row: the refusal, the read that answers first, and the read that then fails. Coba Lagi reruns both reads.
    it.each([
      { round: "r3 F1", refusal: "SAMPLING_PLAN_CHANGED", first: "plans", fails: "detail" },
      { round: "r1 F2", refusal: "SAMPLING_PLAN_CHANGED", first: "detail", fails: "plans" },
      { round: "r2 F1", refusal: "STALE_VERSION", first: "detail", fails: "plans" },
      // The page keeps the dialog through this order (FE-fix-r4 F1, incoming-detail-decision.test.tsx).
      { round: "r3 F1", refusal: "STALE_VERSION", first: "plans", fails: "detail" },
    ] as const)("$round BR14 a 409 $refusal: the $first read answers, the $fails read fails, Coba Lagi reruns both", async ({ refusal, first, fails }) => {
      const view = await chooseKritis();
      select();
      typeIn(reasonLabel, "Botol kaca, supplier baru");
      const detail = deferred<boolean>();
      const plans = deferred<unknown>();
      reload.mockImplementationOnce(() => detail.promise);
      samplingPlansMock.mockReturnValueOnce(plans.promise);
      decideMock.mockRejectedValueOnce(refusal === "SAMPLING_PLAN_CHANGED" ? changed : conflict());
      click("Simpan");
      await waitFor(() => expect(samplingPlansMock).toHaveBeenCalledTimes(2));
      expect(reload).toHaveBeenCalledTimes(1);
      const answer = {
        // A failed detail read keeps the earlier detail on the page.
        detail: async (ok: boolean) => {
          if (ok) view.update(nextIncoming());
          await act(async () => detail.resolve(ok));
        },
        plans: async (ok: boolean) => act(async () => (ok ? plans.resolve(kritisPlans()) : plans.reject(unavailable()))),
      };
      await answer[first](true);
      // The other read still runs: one cycle covers both.
      expect(saveButton()).toHaveProperty("disabled", true);
      expect(acceptButton()).toBeNull();
      await answer[fails](false);
      expect(await screen.findByText(refreshFailed)).toBeTruthy();
      expect(saveButton()).toHaveProperty("disabled", true);
      expect(acceptButton()).toBeNull();
      click("Coba Lagi");
      if (fails === "detail") view.update(nextIncoming());
      await waitFor(() => expect(saveButton()).toHaveProperty("disabled", false));
      expect(screen.queryByText(refreshFailed)).toBeNull();
      expect(reload).toHaveBeenCalledTimes(2);
      expect(samplingPlansMock).toHaveBeenCalledTimes(3);
      if (refusal === "SAMPLING_PLAN_CHANGED") click("Tampilkan Rencana Terbaru");
      click("Simpan");
      await expectSent(keptChoice, { ...keptChoice, expected_version: 4 });
    });

    // Each row: the detail moved the default to "Kritis AQL 1,0" while the dialog shows "Umum AQL 4,0". The user picks
    // Kritis in the dialog or for the lot, its read is pending or fails, then the user accepts the new default (BR13).
    it.each([
      { round: "r2 F3", target: "dialog", read: "pending" },
      { round: "r3 F2", target: "dialog", read: "failed" },
      { round: "r3 F2", target: "dialog", read: "failed, then pending on Coba Lagi" },
      { round: "r3 F2", target: "lot", read: "failed" },
    ] as const)("$round BR13 a $target choice read $read when a new default is accepted sends the default without a reason", async ({ target, read }) => {
      const view = openChoice(oneLot());
      await reloadWith(view, planned([kritisDefaultPlan], [1000]));
      await screen.findByText(warning);
      const plans = deferred<unknown>();
      if (read === "pending") samplingPlansMock.mockReturnValueOnce(plans.promise);
      else samplingPlansMock.mockRejectedValueOnce(unavailable());
      if (target === "lot") await lotChoice("Kritis AQL 1,0", "LOT-001");
      else await pick("Kritis AQL 1,0");
      if (read !== "pending") expect(await screen.findByText(choiceFailed)).toBeTruthy();
      if (read.endsWith("Coba Lagi")) {
        samplingPlansMock.mockReturnValueOnce(plans.promise);
        click("Coba Lagi");
      }
      if (read !== "failed") {
        // The plans of the choice belong to the snapshot that started it: acceptance and Simpan wait for them.
        await waitFor(() => expect(saveButton()).toHaveProperty("disabled", true));
        expect(acceptButton()).toBeNull();
        await act(async () => plans.resolve(plansOf(kritisDefault, { "lot-1": kritisDefaultPlan })));
      }
      fireEvent.click(await screen.findByRole("button", { name: "Tampilkan Rencana Terbaru" }));
      // The accepted snapshot clears the failed choice and settles each choice against its default.
      expect(screen.queryByText(choiceFailed)).toBeNull();
      expect(combobox(target === "lot" ? "Standar sampling LOT-001" : "Standar sampling").textContent).toBe("Kritis AQL 1,0 (Default)");
      expect(screen.queryByRole("textbox", { name: reasonLabel })).toBeNull();
      select();
      click("Simpan");
      await expectSent(sent(decided("lot-1", kritisDefaultKey)));
    });

    // Each row: a read that waits offline has not answered. The dialog keeps loading until the connection returns.
    it.each([
      { round: "r2 F1", paused: "the chosen version read of the 409 refresh" },
      { round: "r3 F1", paused: "the detail and the chosen version reads of the 409 refresh" },
      { round: "r3 F1", paused: "the choice read" },
    ] as const)("$round BR14 $paused paused offline holds acceptance and Simpan until it answers", async ({ paused }) => {
      if (paused === "the choice read") {
        openChoice(oneLot());
        onlineManager.setOnline(false);
        await pick("Kritis AQL 1,0");
        expect(await screen.findByText("Memuat rencana sampling...")).toBeTruthy();
        expect(saveButton()).toHaveProperty("disabled", true);
        expect(samplingPlansMock).not.toHaveBeenCalled();
        act(() => onlineManager.setOnline(true));
        await screen.findByText("Sampel 80 pcs · Ac 2 / Re 3");
        select();
        typeIn(reasonLabel, "Botol kaca, supplier baru");
        click("Simpan");
        await expectSent(keptChoice);
        return;
      }
      await chooseKritis();
      select();
      typeIn(reasonLabel, "Botol kaca, supplier baru");
      const detail = deferred<boolean>();
      if (paused.startsWith("the detail")) reload.mockImplementationOnce(() => detail.promise);
      decideMock.mockImplementationOnce(async () => { onlineManager.setOnline(false); throw changed; });
      click("Simpan");
      await screen.findByText("Rencana sampling berubah");
      expect(acceptButton()).toBeNull();
      expect(saveButton()).toHaveProperty("disabled", true);
      expect(samplingPlansMock).toHaveBeenCalledTimes(1);
      act(() => onlineManager.setOnline(true));
      await waitFor(() => expect(samplingPlansMock).toHaveBeenCalledTimes(2));
      if (paused.startsWith("the detail")) {
        // The plans answered; the detail read still waits.
        await act(async () => undefined);
        expect(acceptButton()).toBeNull();
        expect(saveButton()).toHaveProperty("disabled", true);
        await act(async () => detail.resolve(true));
      }
      fireEvent.click(await screen.findByRole("button", { name: "Tampilkan Rencana Terbaru" }));
      click("Simpan");
      await expectSent(keptChoice, keptChoice);
    });

    it("r3 F3 FU04 shows the wait of a term read paused offline, holds the earlier options, and loads the term when the connection returns", async () => {
      const paused = "Menunggu koneksi untuk memuat standar sampling...";
      listMock.mockImplementation(async ({ search }: { search?: string }) => search ? listPage([kritis]) : listPage([umum, kritis]));
      openChoice(oneLot());
      await waitFor(() => expect(combobox().hasAttribute("disabled")).toBe(false));
      fireEvent.click(combobox());
      const input = await screen.findByPlaceholderText("Cari...");
      expect(await screen.findByRole("option", { name: "Kritis AQL 1,0" })).toBeTruthy();
      onlineManager.setOnline(false);
      fireEvent.change(input, { target: { value: "kri" } });
      expect((await screen.findByText(paused)).closest("[role=status]")).toBeTruthy();
      expect(screen.queryAllByRole("option")).toEqual([]);
      expect(screen.queryByText("Memuat standar sampling...")).toBeNull();
      expect(screen.queryByText("Tidak ada hasil")).toBeNull();
      expect(listMock.mock.calls).toEqual([[listQuery()]]);
      act(() => onlineManager.setOnline(true));
      expect(await screen.findByRole("option", { name: "Kritis AQL 1,0" })).toBeTruthy();
      expect(screen.queryByText(paused)).toBeNull();
      expect(listMock.mock.calls).toEqual([[listQuery()], [listQuery(1, "kri")]]);
    });
  });

  // ─── FE-fix-r4: CODE review r4 of the fe track, finding F2 ───────────────────────────────────────────────────────
  describe("FE-fix-r4", () => {
    const busyLine = "Memuat rencana sampling...";
    beforeEach(() => { resetChoiceMocks(); });

    it("F2 FU04 DS-M04 a dialog choice read without a busy lot line shows its wait at the dialog picker", async () => {
      listMock.mockResolvedValue(listPage([umum, kritis, ketat]));
      const view = openChoice(oneLot());
      await lotChoice("Kritis AQL 1,0", "LOT-001");
      await lotGroup("LOT-001").findByText("Sampel 80 pcs · Ac 2 / Re 3");
      typeIn(reasonLabel, "Lot retur supplier", lotGroup("LOT-001"));
      // The HOLD changed in another session, so the warning opens.
      await reloadWith(view, planned([umumPlan], [990]));
      await screen.findByRole("button", { name: "Tampilkan Rencana Terbaru" });
      const plans = deferred<unknown>();
      samplingPlansMock.mockReturnValueOnce(plans.promise);
      await pick("Ketat AQL 0,65");
      // The only lot keeps its own choice: no lot line waits for this read, so the dialog picker shows the wait.
      expect((await screen.findByText(busyLine)).getAttribute("role")).toBe("status");
      expect(lotGroup("LOT-001").queryByText(busyLine)).toBeNull();
      expect(screen.queryByRole("button", { name: "Tampilkan Rencana Terbaru" })).toBeNull();
      expect(screen.getByRole("button", { name: "Simpan", hidden: true })).toHaveProperty("disabled", true);
      await act(async () => plans.resolve(plansOf(ketat, { "lot-1": ketatPlan })));
      expect(await screen.findByRole("button", { name: "Tampilkan Rencana Terbaru" })).toBeTruthy();
      expect(screen.queryByText(busyLine)).toBeNull();
    });
  });
});
