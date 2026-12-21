/** @vitest-environment jsdom */
import { Profiler, type ReactNode } from "react";
import { Provider } from "jotai";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResponseQCIncomingSchema, type QCSamplingPlanLiveDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { ApiClientError } from "@/lib/api";
import { jotaiStore } from "@/lib/store";
import { errorAtom, notificationAtom } from "@/shared/store";
import { actAsOwnUserAtom, actAsTokenAtom, currentUserAtom } from "@/features/auth/auth.store";
import { registerAuthBridge } from "@/features/auth/auth.bridge";
import { watchIncomingScope } from "@/features/qc/incoming/incoming-scope";
import * as service from "@/features/qc/incoming/incoming.service";
import * as decisionService from "@/features/qc/incoming/incoming-decision.service";
import * as attachmentService from "@/features/qc/attachment/attachment.service";
import * as standardService from "@/features/qc/sampling-standard/sampling-standard.service";
import type { useIncomingDecide } from "@/features/qc/incoming/use.incoming-decide";
import type { IncomingWorkSearch } from "@/features/qc/incoming/incoming-work-search";
import { IncomingDetailPage } from "@/features/qc/incoming/components/incoming-detail";
import { signInWith, testUser } from "../../purchase/tracking/render-with-store";
import { plainLot, wireIncoming, wireItemFields } from "../qc.fixtures";
import { leaveUnknown } from "../qc.render";
import { incomingWith, noPlan, planFields, wireDecision, wireHold, wireLot } from "./decision.fixtures";

vi.mock("@tanstack/react-router", async original => ({ ...await original<typeof import("@tanstack/react-router")>(),
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>, useNavigate: () => vi.fn(), useBlocker: () => ({ status: "idle" }),
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
let observed: ReturnType<typeof useIncomingDecide>;
vi.mock("@/features/qc/incoming/use.incoming-decide", async original => {
  const real = await original<typeof import("@/features/qc/incoming/use.incoming-decide")>();
  return { ...real, useIncomingDecide: (...args: Parameters<typeof real.useIncomingDecide>) => {
    observed = real.useIncomingDecide(...args);
    return observed;
  } };
});
const key = "a".repeat(64);
const changed = new ApiClientError(409, "Changed", { code: "SAMPLING_PLAN_CHANGED" });
const temporary = new ApiClientError(503, "Unavailable");
const refused = (status: number) => new ApiClientError(status, "Access", { code: "NOT_FOUND" });
const grants = ["qc:incoming:read", "qc:incoming:decide", "purchase:po:local:read"];
const planWarning = "Lot atau rencana sampling berubah sejak dialog dibuka. Periksa data terbaru sebelum menyimpan.";
const saved = "Keputusan tersimpan. Data terbaru gagal dimuat.";
const uncertain = "Status penyimpanan belum pasti";
const originalDetail = service.detail;
function detail(hold = 150, lot = "LOT-PRIVATE") {
  return ResponseQCIncomingSchema.parse({ ...wireIncoming, items: [{
    slug: "item-1", po_item_slug: "po-item-1", ...wireItemFields({ sku: "RM", name: "Bahan", unit: "Pcs" }), item_unit_qty: 150,
    delivery_note_qty: 150, allocated_qty: 150, received_qty: 150, accepted_qty: 150, difference_qty: 0,
    lots: [{ slug: "lot-1", lot_code: lot, version: 2, supplier_batch: null, receipt_item_slug: "receipt-1", received_qty: 150,
      accepted_qty: 150, counted_at: "2026-10-17T12:00:00.000Z", good_qty: 150 - hold, hold_qty: hold, reject_qty: 0,
      allocated_good_qty: 0, free_good_qty: 0, permanent_issue_qty: 0, outstanding_loan_qty: 0,
      sampling_plan: hold ? { state: "NOT_APPLICABLE", reason: "UNIT_NOT_PCS", unit: "ROLL-PRIVATE", plan_key: key } : undefined,
      surplus_remainder_qty: 0, ...plainLot, counts: [], decisions: [], corrections: [] }],
  }], timeline: [], attachments: [] });
}
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const stops: Array<() => void> = [];
function page(store = signInWith(grants), frame = () => {}, data = detail(), work?: IncomingWorkSearch) {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const read = vi.spyOn(service, "detail").mockResolvedValue(data);
  const write = vi.spyOn(decisionService, "decide").mockResolvedValue(detail(0));
  stops.push(watchIncomingScope(client, store), () => client.clear());
  render(<Provider store={store}><QueryClientProvider client={client}><Profiler id="incoming" onRender={frame}>
    <IncomingDetailPage slug="inc-1" work={work} />
  </Profiler></QueryClientProvider></Provider>);
  return { store, read, write, client };
}
describe("the release decision (final-decision BR36)", () => {
  const released = () => incomingWith([wireLot("lot-0012", { decisions: [wireDecision("qcd-1", { result: "RELEASED", good_qty: 0, reject_qty: 0 })] })]);
  const work = { lot: "lot-0012", step: "final" } as const;
  it("Putuskan of Penyerahan opens Keputusan Akhir of its lot for a holder of the release key", async () => {
    page(signInWith([...grants, "qc:incoming:release"]), undefined, released(), work);
    expect(await screen.findByRole("dialog", { name: "Keputusan Akhir" })).toBeTruthy();
  });
  it("without the key the lot waits, and nothing opens", async () => {
    page(signInWith(grants), undefined, released(), work);
    expect(await screen.findByText("Menunggu keputusan rilis Kepala QC")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Keputusan Akhir" })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
async function decide(save = "Simpan") {
  fireEvent.click((await screen.findAllByRole("button", { name: "Cek Kualitas" }))[0]!);
  fireEvent.change(screen.getByRole("textbox", { name: /^Total Issue/ }), { target: { value: "0" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Catatan (opsional)" }), { target: { value: "payload-private" } });
  click(save);
}
async function lost(p: ReturnType<typeof page>, save?: string) {
  p.write.mockRejectedValueOnce(new TypeError("Lost"));
  await decide(save);
  await screen.findByText(uncertain);
}
async function closeUnknown() {
  click("Tutup");
  fireEvent.click(within(screen.getByRole("dialog", { name: "Tutup tanpa memastikan status?" })).getByRole("button", { name: "Tutup" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}
function privateValuesHidden() {
  return !document.body.textContent?.match(/LOT-PRIVATE|ROLL-PRIVATE|payload-private|QCI-2026-0001|150 Pcs/) &&
    !screen.queryByDisplayValue("payload-private") && !document.querySelector('[role="dialog"]') &&
    !screen.queryByRole("button", { name: "Cek Kualitas" });
}
afterEach(() => {
  cleanup();
  stops.splice(0).forEach(stop => stop());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  onlineManager.setOnline(true);
});
// FE-fix-r3 F1: the refresh after the 409 waits for the detail read itself; its failure shows the text and "Coba Lagi".
describe("T24.16 temporary read failure after a 409", () => {
  let p: ReturnType<typeof page>;
  beforeEach(async () => {
    p = page();
    await screen.findByText("LOT-PRIVATE");
    p.write.mockRejectedValueOnce(changed);
    p.read.mockRejectedValueOnce(temporary);
    await decide();
    await screen.findByRole("button", { name: "Coba Lagi" });
  });
  it("shows the failure of the refresh and holds Simpan", () => {
    expect(within(screen.getByRole("dialog")).getByText("Rencana sampling terbaru gagal dimuat.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Simpan" })).toHaveProperty("disabled", true);
    expect(screen.queryByRole("button", { name: "Tampilkan Rencana Terbaru" })).toBeNull();
  });
  it("acknowledges the 409 and releases the slot", () => { expect(observed.command.attempt).toBeNull(); });
  it("keeps the dialog with its confirmed line and warning", () => {
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(planWarning)).toBeTruthy();
    expect(dialog.getByText(/Satuan ROLL-PRIVATE/)).toBeTruthy();
  });
  it("keeps Simpan blocked after acknowledge", async () => {
    // FE-fix-r3 F1: a failed refresh disables Simpan, so the click sends nothing.
    expect(screen.getByRole("button", { name: "Simpan" })).toHaveProperty("disabled", true);
    click("Simpan");
    await act(async () => undefined);
    expect(p.write).toHaveBeenCalledTimes(1);
  });
  it("changes Coba Lagi to Tampilkan Rencana Terbaru after a successful reload", async () => {
    click("Coba Lagi");
    await screen.findByRole("button", { name: "Tampilkan Rencana Terbaru" });
    expect(p.read.mock.calls).toEqual(Array(3).fill(["inc-1", expect.any(Function)]));
    expect(p.write).toHaveBeenCalledTimes(1);
  });
});
// FE-fix-r4 F1 (L472): acknowledge releases the slot of a refused decision. The page keeps the dialog through its read.
describe("FE-fix-r4 F1 BR14 a 409 STALE_VERSION, then a temporary detail read failure", () => {
  const stale = new ApiClientError(409, "Versi sudah berubah", { code: "STALE_VERSION" });
  let p: ReturnType<typeof page>;
  beforeEach(async () => {
    p = page();
    await screen.findByText("LOT-PRIVATE");
    p.write.mockRejectedValueOnce(stale);
    p.read.mockRejectedValueOnce(temporary);
    await decide();
    await waitFor(() => expect(p.read).toHaveBeenCalledTimes(2));
    await act(async () => undefined);
  });
  it("keeps the dialog with the typed values, shows the failed refresh, and holds Simpan", async () => {
    const dialog = within(await screen.findByRole("dialog"));
    expect(await dialog.findByRole("button", { name: "Coba Lagi" })).toBeTruthy();
    expect(dialog.getByText("Rencana sampling terbaru gagal dimuat.")).toBeTruthy();
    expect(dialog.getByDisplayValue("payload-private")).toBeTruthy();
    expect(dialog.getByRole("status", { name: "Good" }).textContent).toBe("150 Pcs");
    expect(dialog.getByRole("button", { name: "Simpan" })).toHaveProperty("disabled", true);
    expect(observed.command.attempt).toBeNull();
  });
  it("Coba Lagi reads the latest detail and sends the kept values with its version", async () => {
    const retry = await screen.findByRole("button", { name: "Coba Lagi" });
    p.read.mockResolvedValue({ ...detail(), version: 4 });
    fireEvent.click(retry);
    await waitFor(() => expect(screen.getByRole("button", { name: "Simpan" })).toHaveProperty("disabled", false));
    click("Simpan");
    await waitFor(() => expect(p.write).toHaveBeenCalledTimes(2));
    expect(p.write.mock.calls[1]?.[1]).toMatchObject({ expected_version: 4,
      decision_items: [{ lot_slug: "lot-1", expected_lot_version: 2, sampling_plan_key: key, total_reject_qty: 0, notes: "payload-private" }] });
  });
  it.each([403, 404])("a terminal %i on Coba Lagi closes the dialog and hides the private values", async status => {
    const retry = await screen.findByRole("button", { name: "Coba Lagi" });
    p.read.mockRejectedValue(refused(status));
    fireEvent.click(retry);
    await waitFor(() => expect(privateValuesHidden()).toBe(true));
    expect(p.write).toHaveBeenCalledTimes(1);
  });
  it("Batal ends the recovery, and the page shows only its read error", async () => {
    fireEvent.click(await within(await screen.findByRole("dialog")).findByRole("button", { name: "Batal" }));
    // D5: the entries are not saved, so the close asks first.
    fireEvent.click(within(screen.getByRole("dialog", { name: "Buang perubahan?" })).getByRole("button", { name: "Buang" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("Gagal memuat Incoming.")).toBeTruthy();
    expect(privateValuesHidden()).toBe(true);
  });
});
describe.each(["T24.17 exhausted HOLD", "T24.18 temporary failure"])("%s", variant => {
  let p: ReturnType<typeof page>;
  beforeEach(async () => {
    p = page();
    await lost(p);
    if (variant.startsWith("T24.17")) p.read.mockResolvedValue(detail(0));
    else p.read.mockRejectedValueOnce(temporary);
    await closeUnknown();
    await act(() => p.client.refetchQueries({ queryKey: ["qc.incoming", "detail"] }));
    if (variant.startsWith("T24.18")) await screen.findByRole("button", { name: "Coba lagi" });
    else await screen.findByText("LOT-PRIVATE");
  });
  it("retains the detail and decision entry", () => {
    expect(screen.getByText("LOT-PRIVATE")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cek Kualitas" })).toBeTruthy();
    if (variant.startsWith("T24.18")) expect(screen.getByText("Gagal memuat Incoming.")).toBeTruthy();
  });
  it("reopens the original attempt", () => {
    click("Cek Kualitas");
    expect(screen.getByDisplayValue("payload-private")).toBeTruthy();
    expect(screen.getByRole("status", { name: "Good" }).textContent).toBe("150 Pcs");
  });
  it("resends the whole first payload and key exactly once", async () => {
    click("Cek Kualitas");
    click("Kirim Ulang");
    // No lot has both checks done in the new data, so the dialog only closes (final-decision BR28).
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const first = { idempotency_key: expect.stringMatching(/^[a-f0-9-]{36}$/), expected_version: 3,
      decision_items: [{ lot_slug: "lot-1", expected_lot_version: 2, result: "RELEASED", total_reject_qty: 0, notes: "payload-private", sampling_plan_key: key }] };
    expect(p.write.mock.calls).toEqual(Array(2).fill(["inc-1", first, [], expect.any(Function)]));
    expect(p.write.mock.calls[1]![1]).toEqual(p.write.mock.calls[0]![1]);
  });
});
it("ui.md Uncertain save: while a decision is uncertain, another lot on HOLD offers no Unggah BA", async () => {
  const held = wireLot("lot-hold", { quality_status: "HOLD", decisions: [wireHold()], sampling_plan: planFields });
  const p = page(signInWith(grants), undefined, incomingWith([wireLot("lot-open", { sampling_plan: noPlan }), held]));
  const documents = async () => {
    fireEvent.keyDown(await screen.findByRole("button", { name: "Dokumen LOT-HOLD" }), { key: "Enter" });
    const names = screen.getAllByRole("menuitem").map((entry) => entry.textContent?.trim());
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    return names;
  };
  expect(await documents()).toContain("Unggah BA");
  // BR34: the held lot is no next lot of the check.
  await lost(p);
  await closeUnknown();
  expect(await documents()).toEqual(["Unduh BA BAH-202612-00001", "Unduh Laporan Kualitas"]);
});

const WRITER = [...grants, "qc:issue:write", "qc:incoming:create", "qc:incoming:correct"];
// The fieldset around a button can disable it too.
const disabled = (name: string) => screen.getByRole("button", { name }).matches(":disabled");
const openTab = (name: RegExp) => fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });

it("DS-M07 an uncertain decision stops every other write of the Incoming", async () => {
  const decided = wireLot("lot-done", { hold_qty: 0, quality_status: "RELEASE", sampling_plan: planFields, decisions: [wireDecision("qcd-1", { good_qty: 1000, reject_qty: 0 })] });
  const p = page(signInWith(WRITER), undefined, incomingWith([wireLot("lot-open", { sampling_plan: noPlan }), decided]));
  await screen.findByRole("button", { name: "Keluarkan Barang" });
  expect(disabled("Keluarkan Barang")).toBe(false);
  openTab(/Riwayat/);
  expect(screen.getAllByRole("button", { name: /^Koreksi/ }).length).toBeGreaterThan(0);
  openTab(/Pemeriksaan/);
  await lost(p);
  await closeUnknown();

  expect(disabled("Keluarkan Barang")).toBe(true);
  expect(disabled("Cek Kualitas")).toBe(false);
  openTab(/Dokumen/);
  expect(disabled("Tambah Lampiran")).toBe(true);
  openTab(/Riwayat/);
  expect(screen.queryByRole("button", { name: /^Koreksi/ })).toBeNull();
});

it("DS-M07 an uncertain Unggah BA from Cek Kualitas stays on the page and stops the other writes", async () => {
  const upload = vi.spyOn(attachmentService, "upload").mockRejectedValueOnce(new TypeError("Lost"));
  const held = wireLot("lot-hold", { quality_status: "HOLD", decisions: [wireHold()], sampling_plan: planFields });
  page(signInWith(WRITER), undefined, incomingWith([held]));
  fireEvent.click(await screen.findByRole("button", { name: "Tindak Lanjut Hold" }));
  click("Unggah BA");
  const dialog = () => within(screen.getByRole("dialog", { name: "Unggah BA BAH-202612-00001" }));
  fireEvent.change(dialog().getByLabelText("File BA bertanda tangan"), { target: { files: [new File(["%PDF"], "ba.pdf", { type: "application/pdf" })] } });
  fireEvent.click(dialog().getByRole("button", { name: "Unggah" }));
  await dialog().findByText(uncertain);
  fireEvent.click(dialog().getByRole("button", { name: "Tutup" }));
  await leaveUnknown();
  const decision = within(await screen.findByRole("dialog", { name: "Tindak Lanjut Hold" }));
  expect(decision.getByText(uncertain)).toBeTruthy();
  expect(decision.queryByRole("button", { name: "Unggah BA" })).toBeNull();
  fireEvent.click(decision.getByRole("button", { name: "Tutup" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  expect(disabled("Tindak Lanjut Hold")).toBe(true);
  expect(disabled("Keluarkan Barang")).toBe(true);
  click("Lihat Unggahan BA");
  upload.mockResolvedValueOnce({ owner_version: 4 } as Awaited<ReturnType<typeof attachmentService.upload>>);
  fireEvent.click(dialog().getByRole("button", { name: "Kirim Ulang" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(upload.mock.calls[1]!.slice(0, 3)).toEqual(upload.mock.calls[0]!.slice(0, 3));
  await waitFor(() => expect(disabled("Tindak Lanjut Hold")).toBe(false));
});

it("T24.18 no recovery shows only QCError after a temporary failure", async () => {
  const p = page();
  await screen.findByText("LOT-PRIVATE");
  p.read.mockRejectedValueOnce(temporary);
  await act(() => p.client.refetchQueries({ queryKey: ["qc.incoming", "detail"] }));
  await screen.findByText("Gagal memuat Incoming.");
  expect(privateValuesHidden()).toBe(true);
});
describe("T24.19 confirmed whole HOLD with a failed refresh", () => {
  let p: ReturnType<typeof page>;
  beforeEach(async () => {
    p = page();
    await screen.findByText("LOT-PRIVATE");
    p.read.mockRejectedValueOnce(temporary);
    await decide();
    await screen.findByText(saved);
  });
  it("closes the dialog and keeps the detail", () => {
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("LOT-PRIVATE")).toBeTruthy();
  });
  it("shows the success toast without an error toast", () => {
    expect(p.store.get(notificationAtom).title).toBe("Cek kualitas LOT-PRIVATE tersimpan");
    expect(p.store.get(errorAtom).message).toBeFalsy();
  });
  it("shows the saved warning with Muat Ulang", () => {
    expect(screen.getByText(saved).closest('[role="alert"]')).toBeTruthy();
    expect(screen.getByRole("button", { name: "Muat Ulang" })).toBeTruthy();
  });
  it("clears the warning and shows newer data with one read and no second write", async () => {
    p.read.mockResolvedValue(detail(0, "LOT-UPDATED"));
    click("Muat Ulang");
    await screen.findByText("LOT-UPDATED");
    expect(screen.queryByText(saved)).toBeNull();
    expect(p.read.mock.calls).toEqual(Array(3).fill(["inc-1", expect.any(Function)]));
    expect(p.write).toHaveBeenCalledTimes(1);
  });
});
it.each([["decide", [grants[0]!, grants[2]!], false], ["category read", grants.slice(0, 2), false],
  ["both grants", grants, true]] as const)("T24.20 permission case %s", async (_label, permissions, allowed) => {
  page(signInWith([...permissions]));
  await screen.findByText("LOT-PRIVATE");
  expect(Boolean(screen.queryByRole("button", { name: "Cek Kualitas" }))).toBe(allowed);
});
describe.each([403, 404])("T24.21 terminal %i", status => {
  let p: ReturnType<typeof page>;
  let held: NonNullable<typeof observed.command.attempt>;
  beforeEach(async () => {
    p = page();
    await lost(p);
    held = observed.command.attempt!;
    p.read.mockRejectedValue(refused(status));
    click("Periksa Data");
    await screen.findByRole("button", { name: "Periksa Akses" });
  });
  it("hides detail, lots, plan, entry, dialog and private payload", () => { expect(privateValuesHidden()).toBe(true); });
  it("retains the original key and payload in the slot", () => { expect(observed.command.attempt).toMatchObject({ key: held.key, payload: held.payload }); });
  it("offers only Periksa Akses and never sends another decision", async () => {
    expect(screen.getByText(uncertain)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
    click("Periksa Akses");
    await waitFor(() => expect(p.read.mock.calls).toEqual(Array(3).fill(["inc-1", expect.any(Function)])));
    expect(p.write).toHaveBeenCalledTimes(1);
  });
});
it.each(["plan changed", "saved refresh"])("T24.21 terminal 403 clears %s mark", async mark => {
  const p = page();
  await screen.findByText("LOT-PRIVATE");
  if (mark === "plan changed") p.write.mockRejectedValueOnce(changed);
  p.read.mockRejectedValueOnce(temporary);
  await decide();
  // FE-fix-r4 F3: the warning shows while the refresh still runs; Coba Lagi shows only after the 503 answered.
  if (mark === "plan changed") await screen.findByRole("button", { name: "Coba Lagi" });
  else await screen.findByText(saved);
  p.read.mockRejectedValueOnce(refused(403));
  // FE-fix-r3 F1: the dialog offers Coba Lagi for its failed refresh; the page offers Muat Ulang for the saved refresh.
  click(mark === "plan changed" ? "Coba Lagi" : "Muat Ulang");
  await waitFor(() => expect(privateValuesHidden()).toBe(true));
  expect(screen.queryByText(planWarning)).toBeNull();
  expect(screen.queryByText(saved)).toBeNull();
  expect(observed.command.attempt).toBeNull();
  click("Coba lagi");
  await screen.findByText("LOT-PRIVATE");
  expect(screen.queryByText(planWarning)).toBeNull();
  expect(screen.queryByText(saved)).toBeNull();
  expect(p.write).toHaveBeenCalledTimes(1);
});
it.each(["account", "act-as", "grants", "returning grants", "batched returning grants"])("T24.22 scope changes via %s drop all private state in every committed render", async change => {
  const store = signInWith(grants);
  let recording = false;
  const frames: boolean[] = [];
  const p = page(store, () => { if (recording) frames.push(privateValuesHidden() && observed.command.attempt === null); });
  await lost(p);
  const user = store.get(currentUserAtom)!;
  const held = Promise.withResolvers<ReturnType<typeof detail>>();
  p.read.mockImplementation(() => held.promise);
  recording = true;
  act(() => {
    if (change === "act-as") store.set(actAsTokenAtom, "acting");
    else store.set(currentUserAtom, change === "account" ? { ...user, id: "new" } : testUser([...grants, "purchase:po:import:read"]));
    if (change === "batched returning grants") store.set(currentUserAtom, user);
  });
  if (change === "returning grants") act(() => store.set(currentUserAtom, user));
  expect(screen.getByLabelText("Memuat data")).toBeTruthy();
  expect(frames.length).toBeGreaterThan(0);
  expect(frames.every(Boolean)).toBe(true);
  expect(observed.command.attempt).toBeNull();
  recording = false;
  if (change === "grants") {
    held.reject(refused(403));
    await screen.findByText("Gagal memuat Incoming.");
  } else {
    held.resolve(detail(150, "LOT-UPDATED"));
    await screen.findByText("LOT-UPDATED");
  }
  expect(p.write).toHaveBeenCalledTimes(1);
});
it("T24.23 a real act-as 401 clears the attempt and private values while the page stays mounted", async () => {
  registerAuthBridge();
  jotaiStore.set(currentUserAtom, testUser(grants));
  jotaiStore.set(actAsOwnUserAtom, testUser(grants, { id: "owner" }));
  jotaiStore.set(actAsTokenAtom, "acting");
  const frames: boolean[] = [];
  const p = page(jotaiStore, () => { if (!jotaiStore.get(actAsTokenAtom)) frames.push(privateValuesHidden() && observed.command.attempt === null); });
  try {
    await lost(p);
    p.read.mockImplementationOnce(originalDetail).mockImplementation(() => new Promise(() => {}));
    const fetchMock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => new Response("{}", { status: init?.method === "DELETE" ? 200 : 401 }));
    vi.stubGlobal("fetch", fetchMock);
    click("Periksa Data");
    await waitFor(() => expect(jotaiStore.get(actAsTokenAtom)).toBeNull());
    await waitFor(() => expect(frames.length).toBeGreaterThan(0));
    expect(frames.every(Boolean)).toBe(true);
    expect(observed.command.attempt).toBeNull();
    expect(p.write).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/qc/incoming/inc-1"))).toHaveLength(1);
  } finally {
    cleanup();
    jotaiStore.set(actAsTokenAtom, null);
    jotaiStore.set(currentUserAtom, null);
    jotaiStore.set(actAsOwnUserAtom, null);
  }
});
it("T24.21 restored access reopens the original payload after the whole HOLD was exhausted", async () => {
  const p = page();
  await lost(p);
  p.read.mockRejectedValueOnce(refused(403));
  click("Periksa Data");
  await screen.findByRole("button", { name: "Periksa Akses" });
  p.read.mockResolvedValue(detail(0));
  click("Periksa Akses");
  fireEvent.click(await screen.findByRole("button", { name: "Cek Kualitas" }));
  expect(screen.getByDisplayValue("payload-private")).toBeTruthy();
  expect(screen.getByRole("status", { name: "Good" }).textContent).toBe("150 Pcs");
  expect(p.write).toHaveBeenCalledTimes(1);
});
describe("T18 AC19 a chosen version refused at the detail page", () => {
  const umum = { slug: "umum", name: "Umum AQL 4,0", version_number: 1, is_default: true };
  const kritis = { slug: "kritis", name: "Kritis AQL 1,0", version_number: 2, is_default: false };
  const plan = (standard: typeof umum, ac: number, plan_key: string, sample_size = 13): QCSamplingPlanLiveDTO => ({
    state: "APPLICABLE", standard: { ...standard, document_code: "", revision: "" }, level: "II", lot_min: 91, lot_max: 150,
    lot_qty: 150, is_provisional: false, cell_sample_size: sample_size, cell_ac: ac, sample_size, ac, re: ac + 1, full_inspection: null, plan_key,
  });
  const listRow = ({ slug, name, version_number, is_default }: typeof umum) => ({
    slug, name, status: "PUBLISHED" as const, is_default, iso_based: true, version_number, document_code: "", revision: "", basis: "", aql: 4,
    default_level: "II" as const, full_inspection_limit: 0, effective_from: "2026-12-09", notes: "", version: 1, created_by: "kepala@example.test",
    created_at: new Date("2026-12-09T01:00:00Z"), published_by: "kepala@example.test", published_at: new Date("2026-12-09T02:00:00Z"),
  });
  const withPlan = () => {
    const base = detail();
    const [item] = base.items ?? [];
    return { ...base, items: item ? [{ ...item, lots: item.lots.map(lot => ({ ...lot, sampling_plan: plan(umum, 1, "c".repeat(64)) })) }] : [] };
  };
  const plansOf = (sampling_plan: QCSamplingPlanLiveDTO) => ({ standard: kritis, lots: [{ lot_slug: "lot-1", sampling_plan }] });

  it("shows Rencana sampling berubah and reads the detail and the chosen version again", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const p = page(signInWith([...grants, "qc:incoming:sampling-choose", "qc:sampling-standard:read"]), () => {}, withPlan());
    vi.spyOn(standardService, "list").mockResolvedValue({
      items: [listRow(umum), listRow(kritis)], total: 2, page: 1, take: 25, query: { status: "PUBLISHED", page: 1, take: 25 },
    });
    const plans = vi.spyOn(decisionService, "samplingPlans")
      .mockResolvedValueOnce(plansOf(plan(kritis, 0, "d".repeat(64))))
      .mockResolvedValue(plansOf(plan(kritis, 1, "e".repeat(64), 20)));
    p.write.mockRejectedValueOnce(changed);
    fireEvent.click(await screen.findByRole("button", { name: "Cek Kualitas" }));
    click("Ubah Standar");
    const standard = screen.getByRole("combobox", { name: "Standar sampling" });
    await waitFor(() => expect(standard.hasAttribute("disabled")).toBe(false));
    fireEvent.click(standard);
    fireEvent.click(await screen.findByRole("option", { name: "Kritis AQL 1,0" }));
    await waitFor(() => expect(screen.getByRole("dialog").textContent).toContain("Diperiksa13 Pcs"));
    fireEvent.change(screen.getByRole("textbox", { name: /^Alasan memakai standar ini/ }), { target: { value: "Lot kaca" } });
    fireEvent.change(screen.getByRole("textbox", { name: /^Total Issue/ }), { target: { value: "0" } });
    click("Simpan");

    await screen.findByText("Rencana sampling berubah");
    await waitFor(() => expect(plans).toHaveBeenCalledTimes(2));
    expect(p.write.mock.calls[0]?.[1]).toMatchObject({ decision_items: [{ sampling_plan_key: "d".repeat(64),
      sampling_standard_slug: "kritis", sampling_reason: "Lot kaca" }] });
    await waitFor(() => expect(p.read.mock.calls.length).toBeGreaterThanOrEqual(2));
    await screen.findByRole("button", { name: "Tampilkan Rencana Terbaru" });
    click("Tampilkan Rencana Terbaru");
    expect(screen.getByRole("dialog").textContent).toContain("Diperiksa20 Pcs");
    expect(screen.getByText("Rencana berubah")).toBeTruthy();
    expect(p.write).toHaveBeenCalledTimes(1);
  });
});
it("FE-fix-r3 F1 BR14 a detail read paused offline after SAMPLING_PLAN_CHANGED holds Tampilkan Rencana Terbaru and Simpan until it answers", async () => {
  const p = page();
  await screen.findByText("LOT-PRIVATE");
  p.write.mockImplementationOnce(async () => { onlineManager.setOnline(false); throw changed; });
  await decide();
  await screen.findByText("Rencana sampling berubah");
  expect(screen.queryByRole("button", { name: "Tampilkan Rencana Terbaru" })).toBeNull();
  expect(screen.getByRole("button", { name: "Simpan" })).toHaveProperty("disabled", true);
  expect(p.read).toHaveBeenCalledTimes(1);
  act(() => onlineManager.setOnline(true));
  fireEvent.click(await screen.findByRole("button", { name: "Tampilkan Rencana Terbaru" }));
  expect(p.read).toHaveBeenCalledTimes(2);
  click("Simpan");
  await waitFor(() => expect(p.write).toHaveBeenCalledTimes(2));
  expect(p.write.mock.calls[1]?.[1]).toMatchObject({ expected_version: 3,
    decision_items: [{ lot_slug: "lot-1", expected_lot_version: 2, sampling_plan_key: key, total_reject_qty: 0, notes: "payload-private" }] });
});
