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
import * as holdActionService from "@/features/qc/incoming/incoming-hold-action.service";
import * as attachmentService from "@/features/qc/attachment/attachment.service";
import * as standardService from "@/features/qc/sampling-standard/sampling-standard.service";
import type { useIncomingDecide } from "@/features/qc/incoming/use.incoming-decide";
import type { IncomingWorkSearch } from "@/features/qc/incoming/incoming-work-search";
import { IncomingDetailPage } from "@/features/qc/incoming/components/incoming-detail";
import { signInWith, testUser } from "../../purchase/tracking/render-with-store";
import { plainLot, wireIncoming, wireItemFields } from "../qc.fixtures";
import { leaveUnknown } from "../qc.render";
import { draftRead } from "../draft-read";
import { incomingWith, livePlan, noPlan, planFields, wireDecision, wireDefect, wireHold, wireLot } from "./decision.fixtures";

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
const grants = ["qc:incoming:read", "qc:incoming:decide", "qc:category:local:read"];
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
  await draftRead();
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
  await draftRead();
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

describe("Isi Berita Acara on the page (form-templates)", () => {
  const texts = { root_cause: "Segel rusak", corrective_action: null, preventive_action: null, conclusion: null };
  const held = (version = 2) => incomingWith([wireLot("lot-hold", { version, quality_status: "HOLD", decisions: [wireHold()], sampling_plan: planFields })]);
  const dialog = () => within(screen.getByRole("dialog", { name: "Isi Berita Acara BAH-202612-00001" }));
  const menu = async () => fireEvent.keyDown(await screen.findByRole("button", { name: "Dokumen LOT-HOLD" }), { key: "Enter" });
  /** Opens the texts from "Dokumen" and types one. */
  async function typed(p = page(signInWith(WRITER), undefined, held())) {
    await menu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Isi BAH-202612-00001" }));
    fireEvent.change(dialog().getByLabelText("Akar Permasalahan"), { target: { value: "Segel rusak" } });
    return p;
  }
  const save = () => fireEvent.click(dialog().getByRole("button", { name: "Simpan" }));
  const readAgain = (p: ReturnType<typeof page>) => act(() => p.client.refetchQueries({ queryKey: ["qc.incoming", "detail"] }));

  it("DS-M07 an unknown save stays on the page, stops the other writes, and opens again from the notice", async () => {
    const send = vi.spyOn(holdActionService, "updateDecisionTexts").mockRejectedValueOnce(new TypeError("Lost"));
    await typed();
    save();
    await dialog().findByText(uncertain);
    fireEvent.click(dialog().getByRole("button", { name: "Tutup" }));
    await leaveUnknown();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    expect(disabled("Tindak Lanjut Hold")).toBe(true);
    expect(disabled("Keluarkan Barang")).toBe(true);
    await menu();
    expect(screen.getAllByRole("menuitem").map((entry) => entry.textContent?.trim())).toEqual(["Unduh BA BAH-202612-00001", "Unduh Laporan Kualitas"]);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });

    click("Lihat Isi Berita Acara");
    expect(dialog().getByLabelText("Akar Permasalahan")).toHaveProperty("value", "Segel rusak");
    send.mockResolvedValueOnce(held(3));
    fireEvent.click(dialog().getByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(send.mock.calls[1]!.slice(0, 3)).toEqual(send.mock.calls[0]!.slice(0, 3));
    await waitFor(() => expect(disabled("Tindak Lanjut Hold")).toBe(false));
  });

  it("L472 a temporary read failure keeps the typed text, and a refused read closes the dialog", async () => {
    const p = await typed();
    p.read.mockRejectedValueOnce(temporary);
    await readAgain(p);
    expect(dialog().getByLabelText("Akar Permasalahan")).toHaveProperty("value", "Segel rusak");
    // The page keeps its lots behind the dialog too.
    expect(screen.getByText("LOT-HOLD")).toBeTruthy();
    p.read.mockRejectedValueOnce(refused(403));
    await readAgain(p);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByDisplayValue("Segel rusak")).toBeNull();
  });

  it("a saved text whose refresh failed shows Muat Ulang, and the next read of the page ends it", async () => {
    vi.spyOn(holdActionService, "updateDecisionTexts").mockResolvedValueOnce(incomingWith([wireLot("lot-hold", { version: 3, decisions: [{ ...wireHold(), hold_action: texts }] })]));
    const p = await typed();
    p.read.mockRejectedValueOnce(temporary);
    save();
    const notice = "Isi BA tersimpan. Data terbaru gagal dimuat.";
    expect(await screen.findByText(notice)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    click("Coba lagi");
    await waitFor(() => expect(screen.queryByText(notice)).toBeNull());
  });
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
    else store.set(currentUserAtom, change === "account" ? { ...user, id: "new" } : testUser([...grants, "qc:category:import:read"]));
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
    await draftRead();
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

// special-test (docs/modules/qc/special-test/README.md → Acceptance criteria): lot L1 of 1.000 Pcs, counted, in Gudang QC, with a plan.
// The visual default gives n 80, Ac 7 / Re 8. The Default Uji Khusus "Uji Khusus AQL 1,0" gives n 13, Ac 0 / Re 1. The destructive
// test "Uji Bocor" destroys its 13 units at the save: one Goods Issue of 13, so the lot has 1.000 − 13 = 987 undecided (BR11).
describe("special-test: the lot and the Hold follow-up after a destructive test", () => {
  const releaser = () => signInWith([...grants, "qc:incoming:release"]);
  const pick = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));
  const ujiKhusus = { slug: "uji-khusus", version_number: 3, document_code: "STD", revision: "01", name: "Uji Khusus AQL 1,0" };
  const specialFields = { ...planFields, standard: ujiKhusus, level: "S2", cell_sample_size: 13, cell_ac: 0, sample_size: 13, ac: 0, re: 1 };
  const bocor = {
    position: 1, name: "Uji Bocor", destructive: true, sampling_plan: { ...specialFields, was_default: true, chosen_reason: null }, defect_qty: 1, recommendation: "HOLD",
    issue: { slug: "iss-13", issue_number: "QCG-202612-00013", qty: 13, status: "POSTED" },
  };
  /** Visual baris issue 3 (Jumlah cacat 3 of 80, below Re 8) and the line of "Uji Bocor" (1 of 13, at Re 1), each with a photo. */
  const lines = [wireDefect(1, 3, "Tutup retak"), { ...wireDefect(2, 1, "Bocor di segel"), special_test_position: 1 }];
  const check = (slug: string, fields = {}) => wireDecision(slug, { sample_defect_qty: 3, recommendation: "HOLD", sampling_plan: planFields, defects: lines, special_tests: [bocor], ...fields });
  const l1 = (fields: Record<string, unknown>) => incomingWith([wireLot("lot-0012", {
    hold_qty: 987, special_sample_qty: 13, special_test_blockers: [], special_plan: { ...livePlan, ...specialFields, plan_key: "c".repeat(64) }, ...fields,
  })]);
  /** AC32: the check saved as Hold: BA number, held 987, and the Goods Issue of 13. */
  const heldL1 = () => l1({ quality_status: "HOLD", decisions: [check("qcd-hold", { result: "HOLD", ba_number: "BA-QC-KUA-26-12-21-001", held_qty: 987 })] });
  async function followUp() {
    fireEvent.click(await screen.findByRole("button", { name: "Tindak Lanjut Hold" }));
    return within(await screen.findByRole("dialog", { name: "Tindak Lanjut Hold" }));
  }

  it("AC25 after Cek ulang with the destructive test the lot shows 987 undecided and the 13 Pcs that left for the test", async () => {
    page(signInWith(grants), undefined, l1({ decisions: [check("qcd-1", { result: "RECHECK" })] }));
    const row = (await screen.findByRole("table", { name: "Perbandingan hitung Box Parfum 50 ml" })).textContent;
    expect(row).toContain("Belum diputuskan 987 Pcs");
    expect(row).toContain("Keluar untuk uji khusus 13 Pcs");
  });

  it("AC32 the follow-up sorts from 984, shows the hint of BR15, the 3 visual lines, and the stored test read-only with its Goods Issue", async () => {
    page(releaser(), undefined, heldL1());
    const dialog = await followUp();
    expect(dialog.getByText("Ditahan 987 Pcs")).toBeTruthy();
    expect(dialog.getByText("Uji khusus merusak sampel: sortir tidak bisa memeriksa karakteristik ini.")).toBeTruthy();
    expect(dialog.getByRole("region", { name: "Issue sampel" }).textContent).toBe("Issue sampel3Tutup retakfoto-1.jpg");
    const stored = dialog.getByRole("region", { name: "Uji khusus" }).textContent;
    expect(stored).toContain("Uji khusus 1: Uji Bocor · Sampel 13 pcs · Ac 0 / Re 1 · Uji Khusus AQL 1,0");
    expect(stored).toContain("1 cacat · Uji merusak sampel: QCG-202612-00013 13 Pcs (Diposting)");
    expect(stored).toContain("Issue Uji Bocor 1 · Bocor di segel");
    expect(dialog.queryByRole("checkbox", { name: "Ada uji khusus" })).toBeNull();
    pick("Release");
    expect(dialog.getByRole("group", { name: "Hasil sortir" }).textContent).toContain("Diperiksa984 Pcs");
    expect(dialog.getByRole("textbox", { name: /^Total Issue Hasil Sortir/ })).toBeTruthy();
  });

  it("ui.md Tab of an earlier check: the visual Total Issue and line, then the special test read-only with its Goods Issue number", async () => {
    page(releaser(), undefined, heldL1());
    const dialog = await followUp();
    fireEvent.mouseDown(dialog.getByRole("tab", { name: "Cek 1 · Hold" }), { button: 0 });
    const panel = within(dialog.getByRole("tabpanel"));
    expect(panel.getByText("3 Pcs")).toBeTruthy();
    expect(panel.getByRole("region", { name: "Keterangan issue" }).textContent).not.toContain("Bocor di segel");
    const stored = panel.getByRole("region", { name: "Uji khusus" }).textContent;
    expect(stored).toContain("Uji khusus 1: Uji Bocor · Sampel 13 pcs · Ac 0 / Re 1");
    expect(stored).toContain("Uji merusak sampel: QCG-202612-00013 13 Pcs (Diposting)");
    expect(stored).toContain("Issue Uji Bocor 1 · Bocor di segel");
  });

  it("BR15 a destructive test below its Re and a test that is not destructive show no hint", async () => {
    const passed = { ...bocor, defect_qty: 0, recommendation: "ACCEPT" };
    const kept = { ...bocor, position: 2, name: "Uji Aroma", destructive: false, issue: null };
    page(releaser(), undefined, l1({ quality_status: "HOLD", decisions: [check("qcd-hold", {
      result: "HOLD", ba_number: "BA-QC-KUA-26-12-21-001", held_qty: 987, defects: [lines[0], { ...lines[1], special_test_position: 2 }], special_tests: [passed, kept],
    })] }));
    const dialog = await followUp();
    expect(dialog.getByRole("region", { name: "Uji khusus" }).textContent).toContain("Uji khusus 2: Uji Aroma");
    expect(dialog.queryByText(/sortir tidak bisa memeriksa/)).toBeNull();
  });

  it("AC33 Mulai Cek 2 starts without a special test and copies only the visual lines", async () => {
    page(releaser(), undefined, heldL1());
    const dialog = await followUp();
    click("Mulai Cek 2");
    expect(dialog.getByRole<HTMLInputElement>("checkbox", { name: "Ada uji khusus" }).getAttribute("aria-checked")).toBe("false");
    expect(dialog.queryByRole("group", { name: "Uji Khusus 1" })).toBeNull();
    expect(dialog.getByRole<HTMLInputElement>("textbox", { name: /^Total Issue/ }).value).toBe("3");
    expect(within(dialog.getByRole("group", { name: "Issue 1" })).getByRole<HTMLInputElement>("textbox", { name: /^Keterangan/ }).value).toBe("Tutup retak");
    expect(dialog.queryByRole("group", { name: "Issue 2" })).toBeNull();
  });

  it("AC40 F15 F21 a Release from the follow-up sends no special test, so no Goods Issue is added and 987 stays", async () => {
    const p = page(releaser(), undefined, heldL1());
    // The answer and the next read: L1 released with 987 undecided, and the Release reuses the sample of the HOLD with its one Goods Issue.
    // As the API sends it (special-test api.md → Stored result, incoming.decision-view.test.ts T12), the Release has no Jumlah cacat,
    // no recommendation, no SAMPLE line, and an empty special_tests: sample_decision_slug names the HOLD that owns the special tests.
    // Before Keputusan Akhir good_qty is 0, so quality_status is null (decision-calculation.ts).
    const hold = check("qcd-hold", { result: "HOLD", ba_number: "BA-QC-KUA-26-12-21-001", held_qty: 987 });
    const release = check("qcd-release", {
      result: "RELEASED", sample_decision_slug: "qcd-hold", deviation_reason: "Disetujui pembeli", sample_defect_qty: null, recommendation: null,
      defects: [], special_tests: [],
    });
    const released = incomingWith([wireLot("lot-0012", {
      version: 3, quality_status: null, hold_qty: 987, special_sample_qty: 13, special_test_blockers: [], decisions: [hold, release],
    })], { version: 9 });
    p.write.mockResolvedValue(released);
    p.read.mockResolvedValue(released);
    const dialog = await followUp();
    pick("Release");
    fireEvent.change(dialog.getByRole("textbox", { name: /^Alasan release/ }), { target: { value: "Disetujui pembeli" } });
    click("Simpan");
    await waitFor(() => expect(p.write).toHaveBeenCalledTimes(1));
    expect(p.write.mock.calls[0]![1].decision_items).toEqual([
      { lot_slug: "lot-0012", expected_lot_version: 2, result: "RELEASED", total_reject_qty: 0, deviation_reason: "Disetujui pembeli" },
    ]);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Tindak Lanjut Hold" })).toBeNull());
    // The page goes on with Keputusan Akhir (BR14), which hides the lot table behind its dialog.
    const table = () => screen.getByRole("table", { name: "Perbandingan hitung Box Parfum 50 ml", hidden: true }).textContent;
    await waitFor(() => expect(p.read.mock.calls.length).toBeGreaterThanOrEqual(2));
    await waitFor(() => expect(table()).toContain("Belum diputuskan 987 Pcs"));
    // No status before Keputusan Akhir: the lot shows no RELEASE label.
    expect(table()).not.toContain("RELEASE");
    // One Goods Issue of 13 left for the test: a second one would show 26.
    expect(table()).toContain("Keluar untuk uji khusus 13 Pcs");
    // The refreshed Riwayat names that Goods Issue once: at the HOLD that took the sample, not again at the Release.
    fireEvent.mouseDown(screen.getByRole("tab", { name: /Riwayat/, hidden: true }), { button: 0 });
    expect(await screen.findByText(/^HOLD .*BA-QC-KUA-26-12-21-001/)).toBeTruthy();
    expect(screen.getByText(/Cek kualitas .*: Release/)).toBeTruthy();
    expect(screen.getAllByText(/QCG-202612-00013/).map((line) => line.textContent)).toEqual([
      expect.stringContaining("Uji khusus 1: Uji Bocor · Sampel 13 pcs · Ac 0 / Re 1"),
    ]);
  });

  it("AC41 Tolak seluruh lot stays after the 13 destroyed units and rejects the 987 undecided", async () => {
    page(releaser(), undefined, heldL1());
    await followUp();
    pick("Tolak seluruh lot");
    expect(screen.getByText("ISSUE 987 Pcs")).toBeTruthy();
  });
});
