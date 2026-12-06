/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { ApiClientError } from "@/lib/api";
import { useIncomingDecide } from "@/features/qc/incoming/use.incoming";
import type { QCSamplingPlanLiveDTO, ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { KEY_1, KEY_2, wireIncoming } from "@/test/qc/qc.fixtures";
import { setupQueryClient } from "@/test/qc/qc.render";

const { decideMock } = vi.hoisted(() => ({ decideMock: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming.service", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/incoming.service")>(),
  decide: decideMock,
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
  return <DecisionDialog {...props} command={command} planChanged={planChanged} reloadReady
    onPlanChanged={() => { setPlanChanged(true); void reload(); }} onAccept={() => setPlanChanged(false)} reload={reload} />;
}
const incoming = (holds: number[] = [10]): ResponseQCIncomingDTO => ResponseQCIncomingSchema.parse({
  ...wireIncoming,
  items: [{
    slug: "item-1", po_item_slug: "po-item-1", rm: { slug: "rm-1", code: "RM1", name: "Bahan A", uom: "KG" },
    sj_qty: 10, allocated_qty: 10, received_qty: 10, accepted_qty: 10, difference_qty: 0,
    lots: holds.map((hold_qty, index) => ({
      slug: `lot-${index + 1}`, lot_code: `LOT-00${index + 1}`, version: 2, supplier_batch: null, receipt_item_slug: `receipt-${index + 1}`, received_qty: 10, sampling_plan: reasonPlan("KG", hold_qty === 88 ? nextKey : planKey),
      accepted_qty: 10, counted_at: "2026-10-17T11:00:00.000Z", good_qty: 0, hold_qty, reject_qty: 0,
      allocated_good_qty: 0, free_good_qty: 0, permanent_issue_qty: 0, outstanding_loan_qty: 0, handed_over_qty: 0,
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
  item.rm.uom = "Pcs";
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

it.each([
  [applicable(32, 3), "HOLD 150 Pcs · Sampel 32 pcs · Ac 3 / Re 4"],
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
  ["T24.6 version 2", applicable(315, 21), applicable(200, 14, nextKey), "HOLD 10.000 Pcs · Sampel 200 pcs · Ac 14 / Re 15"],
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
    expect(screen.getByText(/^HOLD 150 Pcs · Sampel/)).toBeTruthy();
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
    expect(screen.getByText(/^HOLD 100 Pcs · Sampel/)).toBeTruthy();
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
