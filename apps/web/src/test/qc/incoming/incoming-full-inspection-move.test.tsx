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
import { draftRead } from "../draft-read";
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
const KEPALA = ["qc:incoming:read", "qc:incoming:count", "qc:incoming:decide", "qc:incoming:release", "qc:category:local:read"];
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
    await openPage(incoming, KEPALA.filter((key) => key !== "qc:category:local:read"));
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

  describe("FE-r1 F4 the dialog belongs to the HOLD that Kepala QC opened", () => {
    const REPLACED = "Hold lot ini sudah berganti. Periksa status terbarunya di halaman Incoming.";
    /** Another user's Cek lagi replaced HOLD A with HOLD B, which offers the same move. */
    const next: Record<Check, () => ResponseQCIncomingDTO> = {
      [COUNT]: () => incomingWith([heldCount({}, { version: 5, counts: [countHold(), countHold({ slug: "c-2", ba_number: "KTS-202612-00002" })] })], { version: 5 }),
      [SORT]: () => {
        const [before] = failedTest.decisions as Wire[];
        return incomingWith([{ ...failedTest, version: 5, decisions: [before!, { ...before, slug: "qcd-b", ba_number: "BAH-202612-00002" }] }], { version: 5 });
      },
    };
    const first: Record<Check, () => ResponseQCIncomingDTO> = { [COUNT]: () => incomingWith([heldCount()]), [SORT]: () => incomingWith([failedTest]) };
    const ended = (check: Check) => {
      expect(dialog().getByText(REPLACED)).toBeTruthy();
      expect(dialog().queryByRole("button", { name: `Pindahkan ke ${check}` })).toBeNull();
      expect(dialog().queryByRole("textbox")).toBeNull();
    };

    it.each([COUNT, SORT] as const)("%s: a refresh with another HOLD ends the offer, and the new HOLD starts without the old reason", async (check) => {
      const p = await openPage(first[check]());
      openMove(check);
      if (check === SORT) fireEvent.change(reason(), { target: { value: "Alasan Hold lama" } });
      p.read.mockResolvedValue(next[check]());
      await p.refetch();
      await dialog().findByText(REPLACED);
      ended(check);
      expect(p.move).not.toHaveBeenCalled();

      fireEvent.click(dialog().getByRole("button", { name: "Tutup" }));
      await closed();
      openMove(check);
      expect(dialog().queryByText(REPLACED)).toBeNull();
      if (check === SORT) {
        expect(reason().value).toBe("");
        fireEvent.change(reason(), { target: { value: "Alasan Hold baru" } });
      }
      save(check);
      await closed();
      expect(p.move.mock.calls.map(([, body]) => body)).toEqual([expect.objectContaining({ expected_version: 5, expected_lot_version: 5, ...(check === SORT && { reason: "Alasan Hold baru" }) })]);
    });

    it.each([COUNT, SORT] as const)("%s: a 409 that loads another HOLD ends the offer", async (check) => {
      const p = await openPage(first[check]());
      p.move.mockRejectedValueOnce(new ApiClientError(409, "Data sudah berubah. Muat ulang.", { code: "STALE_VERSION" }));
      openMove(check);
      if (check === SORT) fireEvent.change(reason(), { target: { value: "Alasan Hold lama" } });
      p.read.mockResolvedValue(next[check]());
      save(check);
      await dialog().findByText(REPLACED);
      ended(check);
      expect(p.move).toHaveBeenCalledTimes(1);
    });

    it.each([COUNT, SORT] as const)("%s: a kept attempt still sends its own body again; a sure refusal then ends the offer", async (check) => {
      const p = await openPage(first[check]());
      p.move.mockRejectedValueOnce(lost()).mockRejectedValueOnce(new ApiClientError(409, "Data sudah berubah.", { code: "STALE_VERSION" }));
      openMove(check);
      if (check === SORT) fireEvent.change(reason(), { target: { value: "Alasan Hold lama" } });
      save(check);
      await dialog().findByText(UNKNOWN);
      await leave();
      p.read.mockResolvedValue(next[check]());
      await p.refetch();
      click("Lihat Pemindahan");
      expect(dialog().queryByText(REPLACED)).toBeNull();
      if (check === SORT) expect(reason().value).toBe("Alasan Hold lama");
      fireEvent.click(dialog().getByRole("button", { name: "Kirim Ulang" }));
      await dialog().findByText(REPLACED);
      ended(check);
      expect(p.move.mock.calls[1]!.slice(0, 3)).toEqual(p.move.mock.calls[0]!.slice(0, 3));
      expect(p.move).toHaveBeenCalledTimes(2);
    });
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

describe("F4 one key for each open dialog (FS10, FS12)", () => {
  const refusal = () => new ApiClientError(400, "Status lot sudah berubah.", { code: "QC_STATE_INVALID" });
  const REFUSED = "Status lot sudah berubah.";
  const countLot = () => wireLot("lot-0012", { decisions: [], counted_at: null, packing_lines: [{ box_count: 40, box_content_qty: 25 }] });
  /** Each write: its page, how it opens and sends, and its service. */
  const writes = [
    {
      name: "the move", dialog: FOLLOW, lots: () => [heldCount()], open: async () => { openMove(COUNT); }, send: () => save(COUNT),
      service: (p: Awaited<ReturnType<typeof openPage>>) => p.move,
    },
    {
      name: "the count", dialog: "Cek Kuantitas", lots: () => [countLot()], open: async () => { click("Cek Kuantitas"); await draftRead(); }, send: () => click("Simpan"),
      service: () => vi.spyOn(countService, "count"),
    },
    {
      name: "the count correction", dialog: "Koreksi Hitung", lots: () => [heldCount()], open: async () => {
        openTab(/Riwayat/);
        fireEvent.click(screen.getByRole("button", { name: /^Koreksi hitung lot LOT-0012/ }));
        fireEvent.change(screen.getByRole("textbox", { name: /^Alasan Koreksi/ }), { target: { value: "Salah baca" } });
        fireEvent.click(screen.getByRole("radio", { name: "Release" }));
      }, send: () => click("Simpan Koreksi"),
      service: () => vi.spyOn(countService, "correctCount"),
    },
  ];
  describe.each(writes)("$name", ({ dialog: title, lots, open: openIt, send, service }) => {
    const shown = () => within(screen.getByRole("dialog", { name: title }));
    async function start() {
      const p = await openPage(incomingWith(lots()), WRITER);
      const sent = service(p);
      await openIt();
      /** The key, and the rest of the body, of each send. */
      const calls = () => sent.mock.calls.map((call) => { const { idempotency_key = call[2], ...body } = call[1] as Wire; return { key: idempotency_key, body }; });
      return { sent, calls };
    }
    const shut = async () => {
      fireEvent.click(shown().getAllByRole("button", { name: /^(Batal|Tutup)$/ })[0]!);
      const question = screen.queryByRole("dialog", { name: "Buang perubahan?" });
      if (question) fireEvent.click(within(question).getByRole("button", { name: /^Buang/ }));
      await closed();
    };

    it("a retry in the same dialog keeps the key; a new open after the sure refusal takes a new one", async () => {
      const { sent, calls } = await start();
      sent.mockRejectedValue(refusal());
      send();
      await shown().findByText(REFUSED);
      send();
      await waitFor(() => expect(sent).toHaveBeenCalledTimes(2));
      await shown().findByText(REFUSED);
      await shut();
      await openIt();
      send();
      await waitFor(() => expect(sent).toHaveBeenCalledTimes(3));
      const [first, retry, reopened] = calls();
      expect(first!.key).toMatch(UUID);
      expect(retry).toEqual(first);
      expect(reopened!.body).toEqual(first!.body);
      expect(reopened!.key).toMatch(UUID);
      expect(reopened!.key).not.toBe(first!.key);
    });

    it("an unknown result keeps its key and its body through a close and a new open", async () => {
      const { sent, calls } = await start();
      sent.mockRejectedValueOnce(lost()).mockRejectedValueOnce(refusal());
      send();
      await shown().findByText(UNKNOWN);
      fireEvent.click(shown().getAllByRole("button", { name: "Tutup" })[0]!);
      await leaveUnknown();
      await closed();
      const back = screen.queryByRole("button", { name: "Lihat Pemindahan" });
      if (back) {
        fireEvent.click(back);
        fireEvent.click(shown().getByRole("button", { name: "Kirim Ulang" }));
      } else click("Kirim Ulang");
      await waitFor(() => expect(sent).toHaveBeenCalledTimes(2));
      expect(calls()[1]).toEqual(calls()[0]);
    });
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
    await draftRead();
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
    await draftRead();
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

const CORRECTOR = ["qc:incoming:read", "qc:incoming:correct", "qc:category:local:read"];
const steps = (lot = "LOT-0012") => within(screen.getByRole("list", { name: `Pekerjaan ${lot}` })).getAllByRole("listitem");

describe("a correction on the Incoming page (BR17)", () => {
  const ordered = { ...wireHold(), full_inspection: { ...order, at_check: true } };
  /** Kepala QC gives one more check after the HOLD with an order: its result, or a Release without a result. */
  const after = (fields: Wire) => wireDecision("qcd-2", { result: "RELEASED", sample_decision_slug: "qcd-hold", sampling_plan: planFields, ...fields });
  async function correctNewest() {
    openTab(/Riwayat/);
    fireEvent.click(screen.getAllByRole("button", { name: /^Koreksi keputusan lot LOT-0012/ }).at(-1)!);
    const question = within(await screen.findByRole("alertdialog", { name: "Koreksi Transaksi Lot" }));
    fireEvent.change(question.getByRole("textbox", { name: /^Alasan/ }), { target: { value: "Salah hitung" } });
    fireEvent.click(question.getByRole("button", { name: "Simpan Koreksi" }));
    return question;
  }

  it("AC27 the correction of the sort result shows Menunggu sortir again, with the same BA", async () => {
    const result = { checked_qty: 991, defects: [wireDefect(1, 91, "Tutup bocor", "SORTING")] };
    const p = await openPage(incomingWith([wireLot("lot-0012", { version: 4, decisions: [ordered, after(result)] })]), CORRECTOR);
    expect(within(steps()[2]!).getByText("Menunggu keputusan rilis")).toBeTruthy();
    const correct = vi.spyOn(incomingService, "correct").mockImplementation(async () => {
      const fresh = incomingWith([wireLot("lot-0012", { version: 5, quality_status: "HOLD", decisions: [ordered, after({ ...result, reversed: true })] })], { version: 4 });
      p.read.mockResolvedValue(fresh);
      return fresh;
    });
    await correctNewest();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(correct.mock.calls[0]!.slice(0, 2)).toEqual(["inc-1", expect.objectContaining({ correction_kind: "DECISION", source_event_slug: "qcd-2", reason: "Salah hitung" })]);
    openTab(/Pemeriksaan/);
    await waitFor(() => expect(within(steps()[1]!).getByText("Menunggu sortir")).toBeTruthy());
    expect(within(steps()[1]!).getByRole("button", { name: "Unduh BA BAH-202612-00001" })).toBeTruthy();
    expect(within(steps()[2]!).getByText("Menunggu kedua cek")).toBeTruthy();
  });

  it("AC34 a correction that would open the HOLD on a lot with nothing left is refused, and the history stays", async () => {
    const refusal = "Koreksi ini membuka lagi HOLD BAH-202612-00001, tetapi lot LOT-0012 tidak punya jumlah yang belum diputuskan. Koreksi hitungnya dulu";
    await openPage(incomingWith([wireLot("lot-0012", { version: 5, accepted_qty: 0, hold_qty: 0, decisions: [ordered, after({ deviation_reason: "Semua barang hilang" })] })]), CORRECTOR);
    vi.spyOn(incomingService, "correct").mockRejectedValueOnce(new ApiClientError(400, refusal, { code: "QC_STATE_INVALID" }));
    const question = await correctNewest();
    expect(await question.findByText(refusal)).toBeTruthy();
    expect(question.getByRole<HTMLTextAreaElement>("textbox", { name: /^Alasan/ }).value).toBe("Salah hitung");
    fireEvent.click(question.getByRole("button", { name: "Batal" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(document.body.textContent).toContain("Cek kualitas 16 Des 2026: Release · Alasan: Semua barang hilang");
    expect(document.body.textContent).not.toContain("(dikoreksi)");
  });
});

// BR19: a "Cek ulang" with 5 issues before the HOLD sets 5 of the 1.000 units apart.
describe("a HOLD after a Cek ulang (BR19)", () => {
  const recheck = wireDecision("qcd-1", {
    result: "RECHECK", sample_defect_qty: 5, recommendation: "ACCEPT", deviation_reason: "Salah ambil sampel", sampling_plan: planFields, defects: [wireDefect(1, 5, "Tutup retak")],
  });
  const heldAfter = (sample_size: number) => heldQuality({}, { decisions: [recheck, { ...wireHold(), sampling_plan: { ...planFields, lot_qty: 995, sample_size } }] });

  it.each([[995, false], [994, true]])("AC48 a sample of %i of the 995 units offers the move: %s", async (sample, offered) => {
    await openPage(incomingWith([heldAfter(sample)]));
    expect(opener(SORT) !== null).toBe(offered);
  });

  it("AC44 the correction of a check that would leave 5 or less shows why, and keeps the reason", async () => {
    const refusal = "Sisa lot harus lebih dari 5 untuk issue Cek ulang. Periksa Goods Issue dan Cek Kuantitas lot ini";
    await openPage(incomingWith([heldAfter(80)]), CORRECTOR);
    vi.spyOn(incomingService, "correct").mockRejectedValueOnce(new ApiClientError(400, refusal, { code: "QC_STATE_INVALID" }));
    fireEvent.mouseDown(screen.getByRole("tab", { name: /Riwayat/ }), { button: 0 });
    fireEvent.click(screen.getAllByRole("button", { name: /^Koreksi keputusan lot LOT-0012/ }).at(-1)!);
    const question = within(await screen.findByRole("alertdialog", { name: "Koreksi Transaksi Lot" }));
    fireEvent.change(question.getByRole("textbox", { name: /^Alasan/ }), { target: { value: "Salah hitung" } });
    fireEvent.click(question.getByRole("button", { name: "Simpan Koreksi" }));
    expect(await question.findByText(refusal)).toBeTruthy();
    expect(question.getByRole<HTMLTextAreaElement>("textbox", { name: /^Alasan/ }).value).toBe("Salah hitung");
  });
});

// ui.md → Permission matrix. LOT-A has no check yet, LOT-B waits for both results, LOT-C has a plain HOLD of both checks.
describe("the permission matrix of the full inspection on the Incoming page (FS01, FQ04)", () => {
  const QUALITY = ["qc:incoming:read", "qc:incoming:decide", "qc:category:local:read"];
  const QUANTITY = ["qc:incoming:read", "qc:incoming:count", "qc:category:local:read", RECEIVE];
  const waits = { ...order, at_check: true };
  const lots = () => incomingWith([
    wireLot("lot-a", { counted_at: null }),
    heldQuality({ full_inspection: waits }, { counted_at: null, counts: [countHold({ full_inspection: waits })] }, "lot-b"),
    heldQuality({}, { counted_at: null, counts: [countHold()] }, "lot-c"),
  ]);
  const has = (lot: string, step: number, name: string) => within(steps(lot)[step]!).queryByRole("button", { name }) !== null;

  it.each([
    { role: "QC staff, quality", grants: QUALITY, count: false, quality: true, move: false, correctCount: false, correctQuality: false },
    { role: "QC staff, quantity with receive", grants: QUANTITY, count: true, quality: false, move: false, correctCount: true, correctQuality: false },
    { role: "Kepala QC without receive", grants: KEPALA, count: false, quality: true, move: true, correctCount: false, correctQuality: false },
    { role: "Kepala QC with receive", grants: [...KEPALA, RECEIVE], count: true, quality: true, move: true, correctCount: true, correctQuality: false },
    { role: "Corrector", grants: CORRECTOR, count: false, quality: false, move: false, correctCount: false, correctQuality: true },
  ])("$role", async ({ grants, count, quality, move, correctCount, correctQuality }) => {
    await openPage(lots(), grants);
    expect({ choose: has("LOT-A", 0, "Cek Kuantitas"), result: has("LOT-B", 0, "Isi Hasil") }).toEqual({ choose: count, result: count });
    expect({ choose: has("LOT-A", 1, "Cek Kualitas"), result: has("LOT-B", 1, "Isi Hasil") }).toEqual({ choose: quality, result: quality });
    expect([has("LOT-C", 0, "Pindahkan ke Hitung 100%"), has("LOT-C", 1, "Pindahkan ke Sortir 100%")]).toEqual([move, move]);
    expect(screen.queryByText("Menunggu hitung 100%")).toBeTruthy();
    expect(screen.queryByText("Menunggu sortir")).toBeTruthy();
    openTab(/Riwayat/);
    expect(screen.queryAllByRole("button", { name: /^Koreksi hitung/ }).length > 0).toBe(correctCount);
    expect(screen.queryAllByRole("button", { name: /^Koreksi keputusan/ }).length > 0).toBe(correctQuality);
  });

  // BR18, AC35. LOT-B waits after a choice, LOT-D after a move. LOT-C has a plain HOLD. LOT-E has a full count, and LOT-F a Release without one.
  describe("Koreksi Hitung of a HOLD that waits for its full count", () => {
    const counted = "2026-12-16T05:00:00.000Z";
    const heldLot = (slug: string, hold: Wire = {}) => heldCount(hold, { slug, lot_code: slug.toUpperCase() });
    const released = (fields: Wire = {}) => wireCount("c-2", { reason: "Dipakai segera", ...fields });
    const answered = (slug: string, result: Wire) => wireLot(slug, { version: 4, counted_at: counted, counts: [countHold({ full_inspection: waits }), result], decisions: [checked] });
    const every = () => incomingWith([
      heldLot("lot-b", { full_inspection: waits }), heldLot("lot-c"), heldLot("lot-d", { full_inspection: order }),
      answered("lot-e", released({ full_count: true, opened_box_count: 40 })), answered("lot-f", released()),
    ]);
    /** The lots that offer "Koreksi" of a count. */
    const correctable = () => [...new Set(screen.queryAllByRole("button", { name: /^Koreksi hitung lot/ }).map((button) => button.getAttribute("aria-label")!.split(" ")[3]))];

    it.each([
      { role: "QC staff, quality", grants: QUALITY, lots: [] },
      { role: "QC staff, quantity with receive", grants: QUANTITY, lots: ["LOT-C", "LOT-E", "LOT-F"] },
      { role: "Kepala QC without receive", grants: KEPALA, lots: [] },
      { role: "Kepala QC with receive", grants: [...KEPALA, RECEIVE], lots: ["LOT-B", "LOT-C", "LOT-D", "LOT-E", "LOT-F"] },
      { role: "Corrector", grants: CORRECTOR, lots: [] },
    ])("AC35 $role", async ({ grants, lots: expected }) => {
      await openPage(every(), grants);
      openTab(/Riwayat/);
      expect(correctable()).toEqual(expected);
    });

    it("AC35 the button of staff goes away when a correction opens the order again", async () => {
      const p = await openPage(incomingWith([answered("lot-f", released())]), QUANTITY);
      openTab(/Riwayat/);
      expect(correctable()).toEqual(["LOT-F"]);
      p.read.mockResolvedValue(incomingWith([wireLot("lot-f", { version: 5, counted_at: null, counts: [countHold({ full_inspection: waits }), released({ reversed: true })], decisions: [checked] })], { version: 4 }));
      await p.refetch();
      await waitFor(() => expect(correctable()).toEqual([]));
    });

    it("AC35 a move behind the open dialog of staff: the 403 closes it, sends nothing again, and the button is gone", async () => {
      const p = await openPage(incomingWith([heldLot("lot-c")]), QUANTITY);
      const correct = vi.spyOn(countService, "correctCount").mockRejectedValueOnce(new ApiClientError(403, "Missing permission", { code: "FORBIDDEN" }));
      openTab(/Riwayat/);
      fireEvent.click(screen.getByRole("button", { name: /^Koreksi hitung lot LOT-C/ }));
      const form = within(screen.getByRole("dialog", { name: "Koreksi Hitung" }));
      fireEvent.change(form.getByRole("textbox", { name: /^Alasan Koreksi/ }), { target: { value: "Salah baca" } });
      fireEvent.click(form.getByRole("radio", { name: "Release" }));
      p.read.mockResolvedValue(incomingWith([heldLot("lot-c", { full_inspection: order })], { version: 4 }));
      fireEvent.click(form.getByRole("button", { name: "Simpan Koreksi" }));
      await closed();
      await waitFor(() => expect(correctable()).toEqual([]));
      expect(document.body.textContent).toContain("Dipindahkan ke Hitung 100%");
      expect(correct).toHaveBeenCalledTimes(1);
      expect(screen.queryByText(UNKNOWN)).toBeNull();
    });

    describe("FE-r2 F5 the page reads the move before the open dialog sends", () => {
      const STOPPED = "Lot ini menunggu hasil Hitung 100%. Hanya Kepala QC yang bisa mengoreksi hitungannya.";
      const correction = () => within(screen.getByRole("dialog", { name: "Koreksi Hitung" }));
      const send = () => fireEvent.click(correction().getByRole("button", { name: "Simpan Koreksi" }));
      /** Opens "Koreksi Hitung" of the plain HOLD, and types a correction. */
      async function correcting(grants: string[]) {
        const p = await openPage(incomingWith([heldLot("lot-c")]), grants);
        const correct = vi.spyOn(countService, "correctCount").mockResolvedValue(incomingWith([heldLot("lot-c")], { version: 5 }));
        openTab(/Riwayat/);
        fireEvent.click(screen.getByRole("button", { name: /^Koreksi hitung lot LOT-C/ }));
        fireEvent.change(correction().getByRole("textbox", { name: /^Alasan Koreksi/ }), { target: { value: "Salah baca" } });
        fireEvent.click(correction().getByRole("radio", { name: "Release" }));
        p.read.mockResolvedValue(incomingWith([heldLot("lot-c", { full_inspection: order })], { version: 4 }));
        return { ...p, correct };
      }

      it("staff get the reason and no save, and nothing is sent", async () => {
        const p = await correcting(QUANTITY);
        await p.refetch();
        expect(await screen.findByText(STOPPED)).toBeTruthy();
        expect(correction().queryByRole("button", { name: "Simpan Koreksi" })).toBeNull();
        expect(p.correct).not.toHaveBeenCalled();
      });

      it("Kepala QC with receive still saves the correction", async () => {
        const p = await correcting([...KEPALA, RECEIVE]);
        await p.refetch();
        await waitFor(() => expect(document.body.textContent).toContain("Dipindahkan ke Hitung 100%"));
        expect(screen.queryByText(STOPPED)).toBeNull();
        send();
        await waitFor(() => expect(p.correct).toHaveBeenCalledTimes(1));
        expect(p.correct.mock.calls[0]![1]).toMatchObject({ expected_version: 4, source_event_slug: "c-1", reason: "Salah baca" });
      });

      it("an unknown save of staff stays with its Kirim Ulang, and a sure refusal then stops the dialog", async () => {
        const p = await correcting(QUANTITY);
        p.correct.mockReset().mockRejectedValueOnce(lost()).mockRejectedValueOnce(new ApiClientError(409, "Versi lama", { code: "STALE_VERSION" }));
        send();
        await correction().findByText(UNKNOWN);
        await p.refetch();
        expect(correction().getByRole<HTMLInputElement>("textbox", { name: /^Alasan Koreksi/ }).value).toBe("Salah baca");
        expect(screen.queryByText(STOPPED)).toBeNull();
        fireEvent.click(correction().getByRole("button", { name: "Kirim Ulang" }));
        expect(await screen.findByText(STOPPED)).toBeTruthy();
        expect(p.correct).toHaveBeenCalledTimes(2);
        expect(p.correct.mock.calls[1]).toEqual([p.correct.mock.calls[0]![0], p.correct.mock.calls[0]![1], expect.any(Function)]);
        showsRefusal();
      });

      // FE-r4 F3: the form is gone, so the message names the next step and no entries to check.
      const CHANGED = "Data Incoming berubah, jadi koreksi Anda belum tersimpan. Tutup dialog, lalu periksa Riwayat.";
      /** FE-r3 F5: the message of the refusal stands above the text that stops the correction. */
      const showsRefusal = (message = CHANGED) => {
        const shown = screen.getByRole("dialog", { name: "Koreksi Hitung" }).textContent!;
        expect(shown).toContain(message);
        expect(shown.indexOf(message)).toBeLessThan(shown.indexOf(STOPPED));
        expect(correction().getByRole("alert").textContent).toBe(message);
        expect(correction().queryByRole("button", { name: "Simpan Koreksi" })).toBeNull();
      };

      it.each([
        ["STALE_VERSION", "Versi lama", CHANGED], ["STOCK_WAREHOUSE_FROZEN", "Gudang QC sedang stock opname.", "Gudang QC sedang stock opname."],
      ])("FE-r3 F5 a first send that is refused with %s: the move that loads after it keeps the message", async (code, server, message) => {
        const p = await correcting(QUANTITY);
        p.correct.mockReset().mockRejectedValueOnce(new ApiClientError(409, server, { code }));
        send();
        await screen.findByText(STOPPED);
        showsRefusal(message);
        expect(p.correct).toHaveBeenCalledTimes(1);
      });

      it("FE-r3 F5 a first send that is refused after the move loaded shows both texts", async () => {
        const p = await correcting(QUANTITY);
        let refuse: (error: unknown) => void = () => {};
        p.correct.mockReset().mockReturnValueOnce(new Promise((_resolve, reject) => { refuse = reject; }));
        send();
        await waitFor(() => expect(p.correct).toHaveBeenCalledTimes(1));
        await p.refetch();
        expect(screen.queryByText(STOPPED)).toBeNull();
        refuse(new ApiClientError(409, "Versi lama", { code: "STALE_VERSION" }));
        await screen.findByText(STOPPED);
        showsRefusal();
      });
    });
  });
});
