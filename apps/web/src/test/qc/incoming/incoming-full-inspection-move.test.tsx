/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { Provider } from "jotai";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The move of a Hold to a full inspection on the real Incoming page (docs/modules/qc/full-inspection/ui.md → Tindak Lanjut Hold, BR13).
// Only the services are fakes. The lot of README → Acceptance criteria: 1.000 Pcs in 40 boxes of 25, a sample of 80.

vi.mock("@tanstack/react-router", async (original) => ({
  ...await original<typeof import("@tanstack/react-router")>(),
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
  useNavigate: () => vi.fn(),
  useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }),
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));

import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import * as countService from "@/features/qc/incoming/incoming-count.service";
import * as decisionService from "@/features/qc/incoming/incoming-decision.service";
import { watchIncomingScope } from "@/features/qc/incoming/incoming-scope";
import { IncomingDetailPage } from "@/features/qc/incoming/components/incoming-detail";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { leaveUnknown } from "../qc.render";
import { incomingWith, planFields, wireCount, wireDecision, wireDefect, wireHold, wireLot } from "./decision.fixtures";
import { UUID } from "./render-incoming-hook";

type Wire = Record<string, unknown>;
type Check = "Hitung 100%" | "Sortir 100%";
const COUNT = "Hitung 100%";
const SORT = "Sortir 100%";
const FOLLOW = "Tindak Lanjut Hold";
const WARNING = "Uji khusus merusak sampel: sortir tidak bisa memeriksa karakteristik ini.";
const UNKNOWN = "Status penyimpanan belum pasti";
const ENDED = "Lot ini tidak bisa dipindahkan lagi. Periksa status terbarunya di halaman Incoming.";

/** The release key requires both check keys, but not the category `receive` key (ui.md → Permission matrix). */
const KEPALA = ["qc:incoming:read", "qc:incoming:count", "qc:incoming:decide", "qc:incoming:release", "purchase:po:local:read"];
const RECEIVE = "purchase:po:local:receive";
const STAFF = [...KEPALA.filter((key) => key !== "qc:incoming:release"), RECEIVE];
const WRITER = [...KEPALA, RECEIVE, "qc:issue:write", "qc:incoming:create", "qc:incoming:correct", "qc:incoming:receive"];

const order = { at_check: false, reason: null, created_by: "kepala@example.com", created_at: "2026-12-16T04:00:00.000Z" };
const countHold = (fields: Wire = {}) => wireCount("c-1", { outcome: "HOLD", ba_number: "KTS-202612-00001", ...fields });
const checked = wireDecision("qcd-1", { result: "RELEASED", sample_defect_qty: 0, sampling_plan: planFields });
const heldCount = (hold: Wire = {}, fields: Wire = {}) => wireLot("lot-0012", { version: 3, counted_at: null, counts: [countHold(hold)], decisions: [checked], ...fields });
const heldQuality = (hold: Wire = {}, fields: Wire = {}, slug = "lot-0012") => wireLot(slug, { version: 3, quality_status: "HOLD", decisions: [{ ...wireHold(), ...hold }], ...fields });
/** The destructive test "Uji Bocor" with 1 failure of 13, at its Re. */
const bocor = {
  position: 1, name: "Uji Bocor", destructive: true, sampling_plan: { ...planFields, level: "S2", cell_sample_size: 13, cell_ac: 0, sample_size: 13, ac: 0, re: 1, was_default: true, chosen_reason: null },
  defect_qty: 1, recommendation: "HOLD", issue: { slug: "iss-13", issue_number: "QCG-202612-00013", qty: 13, status: "POSTED" },
};
const failedTest = heldQuality({
  sample_defect_qty: 3, held_qty: 987, special_tests: [bocor],
  defects: [wireDefect(1, 3, "Tutup retak"), { ...wireDefect(2, 1, "Bocor di segel"), special_test_position: 1 }],
}, { hold_qty: 987, special_sample_qty: 13 });

const stops: Array<() => void> = [];
async function openPage(incoming: ResponseQCIncomingDTO, grants = KEPALA) {
  const store = signInWith(grants);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const read = vi.spyOn(incomingService, "detail").mockResolvedValue(incoming);
  const move = vi.spyOn(incomingService, "orderFullInspection").mockResolvedValue(incoming);
  stops.push(watchIncomingScope(client, store), () => client.clear());
  render(<Provider store={store}><QueryClientProvider client={client}><IncomingDetailPage slug="inc-1" /></QueryClientProvider></Provider>);
  await screen.findByRole("heading", { name: "QCI-2026-0001" });
  return { store, read, move, refetch: () => act(() => client.refetchQueries({ queryKey: ["qc.incoming", "detail"] })) };
}
const opener = (check: Check) => screen.queryByRole<HTMLButtonElement>("button", { name: `Pindahkan ke ${check}` });
const dialog = () => within(screen.getByRole("dialog", { name: FOLLOW }));
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const openMove = (check: Check) => { fireEvent.click(opener(check)!); return dialog(); };
const save = (check: Check) => fireEvent.click(dialog().getByRole("button", { name: `Pindahkan ke ${check}` }));
const reason = () => dialog().getByRole<HTMLInputElement>("textbox", { name: /^Alasan/ });
const openTab = (name: RegExp) => fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });
const disabled = (name: string) => screen.getAllByRole("button", { name }).map((button) => button.matches(":disabled"));
const lost = () => new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch"));
/** Loses the answer of a move, and closes its dialog. */
async function loseMove(p: Awaited<ReturnType<typeof openPage>>, check: Check) {
  p.move.mockRejectedValueOnce(lost());
  openMove(check);
  save(check);
  await dialog().findByText(UNKNOWN);
}
async function leave() {
  fireEvent.click(dialog().getByRole("button", { name: "Tutup" }));
  await leaveUnknown();
  await closed();
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  stops.splice(0).forEach((stop) => stop());
  vi.unstubAllGlobals();
});

describe("the move of a Hold from the Incoming page (BR13)", () => {
  it("AC16 Kepala QC without the receive key moves a count Hold, and count, result, and correction stay closed", async () => {
    const p = await openPage(incomingWith([heldCount()]));
    expect(screen.queryByRole("button", { name: FOLLOW })).toBeNull();
    const card = openMove(COUNT);
    expect(card.getByText("Berita Acara lama tetap berlaku.")).toBeTruthy();
    expect(card.getByText("Cek Kuantitas · LOT-0012 · Box Parfum 50 ml")).toBeTruthy();
    expect(card.queryByRole("textbox")).toBeNull();
    p.read.mockResolvedValue(incomingWith([heldCount({ full_inspection: order }, { version: 4 })], { version: 4 }));
    save(COUNT);
    await closed();
    expect(p.move.mock.calls).toEqual([["inc-1", { expected_version: 3, lot_slug: "lot-0012", expected_lot_version: 3, check: "COUNT" }, expect.stringMatching(UUID), expect.any(Function)]]);
    expect(p.store.get(notificationAtom).title).toBe("LOT-0012 dipindahkan ke Hitung 100%");

    await waitFor(() => expect(opener(COUNT)).toBeNull());
    for (const name of [FOLLOW, "Cek Kuantitas", "Isi Hasil"]) expect(screen.queryByRole("button", { name })).toBeNull();
    expect(screen.getByRole("button", { name: /^Unduh BA/ })).toBeTruthy();
    openTab(/Riwayat/);
    expect(screen.queryByRole("button", { name: /^Koreksi/ })).toBeNull();
  });

  it("AC16 Kepala QC moves a quality Hold to a sort", async () => {
    const p = await openPage(incomingWith([heldQuality()]));
    expect(openMove(SORT).getByText("Cek Kualitas · LOT-0012 · Box Parfum 50 ml")).toBeTruthy();
    save(SORT);
    await closed();
    expect(p.move.mock.calls[0]![1]).toEqual({ expected_version: 3, lot_slug: "lot-0012", expected_lot_version: 3, check: "QUALITY" });
  });

  it("a lot with both Holds has one move per check, and each opens its own card", async () => {
    await openPage(incomingWith([heldQuality({}, { counted_at: null, counts: [countHold()] })]));
    for (const [check, other] of [[COUNT, SORT], [SORT, COUNT]] as const) {
      const card = openMove(check);
      expect(card.getByRole("button", { name: `Pindahkan ke ${check}` })).toBeTruthy();
      expect(card.queryByRole("button", { name: `Pindahkan ke ${other}` })).toBeNull();
      fireEvent.click(card.getByRole("button", { name: "Batal" }));
      await closed();
    }
  });

  it("FQ04 staff, and Kepala QC without the category read key, see no move", async () => {
    const incoming = incomingWith([heldQuality({}, { counted_at: null, counts: [countHold()] })]);
    await openPage(incoming, STAFF);
    expect([opener(COUNT), opener(SORT)]).toEqual([null, null]);
    expect(screen.getAllByRole("button", { name: FOLLOW })).toHaveLength(2);
    document.body.innerHTML = "";
    await openPage(incoming, KEPALA.filter((key) => key !== "purchase:po:local:read"));
    expect([opener(COUNT), opener(SORT)]).toEqual([null, null]);
  });

  const weighed = (total: number) => incomingWith([heldCount({ box_lines: [{ position: 1, box_content_qty: 1, box_count: total, remainder_qty: null, normal_box_count: total, average_weight_qty: null, is_average_below: false, findings: [] }] })], { uom: "KG" });
  it.each([
    ["AC29 a Hold without its own sample", incomingWith([wireLot("lot-0012", {
      version: 3, quality_status: "HOLD", good_qty: 600, hold_qty: 400,
      decisions: [
        wireDecision("qcd-1", { good_qty: 600, sample_defect_qty: 0, recommendation: "ACCEPT", sampling_plan: planFields }),
        { ...wireHold(), sample_defect_qty: null, sample_decision_slug: "qcd-1", defects: [], held_qty: 400 },
      ],
    })])],
    ["AC29 a KG lot of 501 boxes", weighed(501)],
    ["BR4 a count that opened every box", incomingWith([heldCount({ opened_box_count: 40 })])],
    ["a count Hold that waits for its result", incomingWith([heldCount({ full_inspection: order })])],
    ["a quality Hold that waits for its result", incomingWith([heldQuality({ full_inspection: order })])],
  ])("%s has no move", async (_name, incoming) => {
    await openPage(incoming);
    expect(screen.getByRole("list", { name: "Pekerjaan LOT-0012" })).toBeTruthy();
    expect([opener(COUNT), opener(SORT)]).toEqual([null, null]);
  });

  it("AC29 a KG lot of 500 boxes has the move", async () => {
    await openPage(weighed(500));
    expect(opener(COUNT)).not.toBeNull();
  });

  it("BR14 a destructive test at its Re shows the warning and needs a reason", async () => {
    const p = await openPage(incomingWith([failedTest]));
    expect(openMove(SORT).getByText(WARNING)).toBeTruthy();
    save(SORT);
    expect(await dialog().findByText("Alasan wajib diisi")).toBeTruthy();
    expect(p.move).not.toHaveBeenCalled();
    fireEvent.change(reason(), { target: { value: "Visual juga buruk" } });
    save(SORT);
    await closed();
    expect(p.move.mock.calls[0]![1]).toMatchObject({ check: "QUALITY", reason: "Visual juga buruk" });
  });

  it("a refusal shows in the dialog; when the lot no longer offers the move, the dialog says so", async () => {
    const p = await openPage(incomingWith([heldCount()]));
    p.move.mockRejectedValueOnce(new ApiClientError(422, "Box sudah dibuka semua.", { code: "QC_FULL_INSPECTION_NOT_OFFERED" }));
    openMove(COUNT);
    save(COUNT);
    expect(await dialog().findByText("Box sudah dibuka semua.")).toBeTruthy();

    // Another user moved the lot first.
    p.move.mockRejectedValueOnce(new ApiClientError(409, "Data sudah berubah. Muat ulang.", { code: "STALE_VERSION" }));
    p.read.mockResolvedValue(incomingWith([heldCount({ full_inspection: order }, { version: 4 })], { version: 4 }));
    save(COUNT);
    expect(await dialog().findByText(ENDED)).toBeTruthy();
    expect(dialog().queryByRole("button", { name: `Pindahkan ke ${COUNT}` })).toBeNull();
    fireEvent.click(dialog().getByRole("button", { name: "Tutup" }));
    await closed();
  });

  it("a saved move with a failed refresh shows Muat Ulang, and sends nothing again", async () => {
    const p = await openPage(incomingWith([heldCount()]));
    p.read.mockRejectedValueOnce(new ApiClientError(503, "Unavailable"));
    openMove(COUNT);
    save(COUNT);
    expect(await screen.findByText("Pemindahan tersimpan. Data terbaru gagal dimuat.")).toBeTruthy();
    expect(opener(COUNT)!.disabled).toBe(true);
    p.read.mockResolvedValue(incomingWith([heldCount({ full_inspection: order }, { version: 4 })], { version: 4 }));
    fireEvent.click(screen.getAllByRole("button", { name: "Muat Ulang" })[0]!);
    await waitFor(() => expect(opener(COUNT)).toBeNull());
    await waitFor(() => expect(screen.queryByText("Pemindahan tersimpan. Data terbaru gagal dimuat.")).toBeNull());
    expect(p.move).toHaveBeenCalledTimes(1);
  });
});

describe("the page lock of the move (DS-M07, FS12)", () => {
  const second = heldQuality({}, {}, "lot-0013");
  const open = wireLot("lot-0014", { decisions: [], counted_at: null, sampling_plan: { state: "NOT_APPLICABLE", reason: "UNIT_NOT_PCS", unit: "KG", plan_key: "a".repeat(64) } });

  it("an uncertain move stays after the dialog closes, stops the other writes, and Kirim Ulang sends the same move", async () => {
    const p = await openPage(incomingWith([failedTest, second, open]), WRITER);
    p.move.mockRejectedValueOnce(lost());
    fireEvent.click(screen.getAllByRole("button", { name: `Pindahkan ke ${SORT}` })[0]!);
    fireEvent.change(reason(), { target: { value: "Visual juga buruk" } });
    save(SORT);
    await dialog().findByText(UNKNOWN);
    expect(reason().matches(":disabled")).toBe(true);
    await leave();

    expect(screen.getByText(UNKNOWN)).toBeTruthy();
    // Only the lot of the attempt opens it again.
    expect(disabled(`Pindahkan ke ${SORT}`)).toEqual([false, true]);
    expect(disabled(FOLLOW)).toEqual([true, true]);
    for (const name of ["Cek Kuantitas", "Cek Kualitas", "Keluarkan Barang", "Ubah Terima Fisik"]) expect(disabled(name)).toEqual([true]);
    openTab(/Dokumen/);
    expect(disabled("Tambah Lampiran")).toEqual([true]);
    openTab(/Riwayat/);
    expect(screen.queryByRole("button", { name: /^Koreksi/ })).toBeNull();
    openTab(/Pemeriksaan/);

    click("Lihat Pemindahan");
    expect(dialog().getByText("Cek Kualitas · LOT-0012 · Box Parfum 50 ml")).toBeTruthy();
    expect(reason().value).toBe("Visual juga buruk");
    fireEvent.click(dialog().getByRole("button", { name: "Kirim Ulang" }));
    await closed();
    expect(p.move.mock.calls).toHaveLength(2);
    expect(p.move.mock.calls[1]!.slice(0, 3)).toEqual(p.move.mock.calls[0]!.slice(0, 3));
    await waitFor(() => expect(disabled("Keluarkan Barang")).toEqual([false]));
    expect(screen.queryByText(UNKNOWN)).toBeNull();
  });

  it("an uncertain move that the page already shows as stored still offers Kirim Ulang", async () => {
    const p = await openPage(incomingWith([heldCount()]));
    await loseMove(p, COUNT);
    p.read.mockResolvedValue(incomingWith([heldCount({ full_inspection: order }, { version: 4 })], { version: 4 }));
    await p.refetch();
    expect(dialog().queryByText(ENDED)).toBeNull();
    await leave();
    expect(opener(COUNT)).toBeNull();
    click("Lihat Pemindahan");
    fireEvent.click(dialog().getByRole("button", { name: "Kirim Ulang" }));
    await closed();
    expect(p.move.mock.calls[1]!.slice(0, 3)).toEqual(p.move.mock.calls[0]!.slice(0, 3));
  });

  it("an uncertain quality check stops the move", async () => {
    const p = await openPage(incomingWith([heldCount(), open]), WRITER);
    vi.spyOn(decisionService, "decide").mockRejectedValueOnce(lost());
    expect(opener(COUNT)!.disabled).toBe(false);
    click("Cek Kualitas");
    fireEvent.change(screen.getByRole("textbox", { name: /^Total Issue/ }), { target: { value: "0" } });
    click("Simpan");
    await screen.findByText(UNKNOWN);
    click("Tutup");
    await leaveUnknown();
    await closed();
    expect(opener(COUNT)!.disabled).toBe(true);
    expect(p.move).not.toHaveBeenCalled();
  });

  it("an uncertain count stops the move", async () => {
    await openPage(incomingWith([heldQuality(), { ...open, packing_lines: [{ box_count: 40, box_content_qty: 25 }] }]), WRITER);
    vi.spyOn(countService, "count").mockRejectedValueOnce(lost());
    click("Cek Kuantitas");
    click("Simpan");
    await screen.findByText(UNKNOWN);
    click("Tutup");
    await leaveUnknown();
    await closed();
    expect(opener(SORT)!.disabled).toBe(true);
  });

  it("a lost access hides the lot and the dialog, and the unknown move keeps its notice without a resend", async () => {
    const p = await openPage(incomingWith([heldCount()]));
    await loseMove(p, COUNT);
    p.read.mockRejectedValue(new ApiClientError(404, "Tidak ditemukan", { code: "NOT_FOUND" }));
    await p.refetch();
    await closed();
    expect(document.body.textContent).not.toContain("LOT-0012");
    expect(screen.getByText(UNKNOWN)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Periksa Akses" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Kirim Ulang|Lihat Pemindahan/ })).toBeNull();
  });
});
