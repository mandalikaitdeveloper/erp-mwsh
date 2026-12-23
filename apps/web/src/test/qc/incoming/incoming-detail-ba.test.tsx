/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { Provider } from "jotai";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResponseQCAttachmentSchema } from "@erp/shared/qc/attachment/attachment.schema";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { buildInspectionForm } from "@erp/shared/qc/incoming/inspection-form-calculation";

const { printMock } = vi.hoisted(() => ({ printMock: vi.fn() }));
vi.mock("@/lib/utils/print-host", () => ({ printHtmlInHost: printMock }));
vi.mock("@tanstack/react-router", async (original) => ({
  ...await original<typeof import("@tanstack/react-router")>(),
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>, useNavigate: () => vi.fn(), useBlocker: () => ({ status: "idle" }),
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));

import { IncomingDetailPage } from "@/features/qc/incoming/components/incoming-detail";
import * as attachmentService from "@/features/qc/attachment/attachment.service";
import * as countService from "@/features/qc/incoming/incoming-count.service";
import * as decisionService from "@/features/qc/incoming/incoming-decision.service";
import * as holdActionService from "@/features/qc/incoming/incoming-hold-action.service";
import * as service from "@/features/qc/incoming/incoming.service";
import { qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";
import { authScopeFromStore } from "@/features/auth/auth-scope";
import { ApiClientError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { draftRead } from "../draft-read";
import { leaveUnknown, setupQueryClient } from "../qc.render";
import { incomingWith, planFields, wireBaFile, wireCount, wireDecision, wireHold, wireLot } from "./decision.fixtures";

// The Berita Acara of a HOLD on the whole Incoming page: the detail read of the page, its texts, its prints, and its upload. The inspection
// form is here too, because its print reads the detail as the BA print does.
const GRANTS = ["qc:incoming:read", "qc:incoming:decide", "qc:incoming:count", "qc:incoming:release","purchase:po:local:read", "purchase:po:local:receive"];
const DECISION_BA = "BAH-202612-00001";
const COUNT_BA = "BAK-202612-00001";
const SAVED = "Isi BA tersimpan. Data terbaru gagal dimuat.";
const UNKNOWN = "Status penyimpanan belum pasti";
const temporary = () => new ApiClientError(503, "Unavailable");
type Fields = Record<string, unknown>;
const texts = (conclusion: string | null) => ({ root_cause: null, corrective_action: null, preventive_action: null, conclusion });

/** One lot on a quality HOLD or on a quantity HOLD. `hold` changes the HOLD, `lot` the lot. */
const qualityHeld = (version: number, hold: Fields = {}, lot: Fields = {}) =>
  incomingWith([wireLot("lot-hold", { version, quality_status: "HOLD", decisions: [{ ...wireHold(), ...hold }], sampling_plan: planFields, ...lot })]);
const countHeld = (version: number, hold: Fields = {}, lot: Fields = {}) =>
  incomingWith([wireLot("lot-hold", { version, counted_at: null, counts: [wireCount("c-1", { outcome: "HOLD", ba_number: COUNT_BA, ...hold })], sampling_plan: planFields, ...lot })]);

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
/** The follow-up of a Hold opens after the read of its draft (full-inspection BR20). */
const startFollowUp = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Tindak Lanjut Hold" }));
  await draftRead();
};
const disabled = (element: HTMLElement) => element.matches(":disabled") || element.hasAttribute("data-disabled");
const openMenu = async () => fireEvent.keyDown(await screen.findByRole("button", { name: "Dokumen LOT-HOLD" }), { key: "Enter" });
const closeMenu = async () => {
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
};

function page(data: ResponseQCIncomingDTO) {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const { wrapper, client } = setupQueryClient();
  const store = signInWith(GRANTS);
  const read = vi.spyOn(service, "detail").mockResolvedValue(data);
  vi.spyOn(decisionService, "decisionPhotoLinks").mockResolvedValue({ photos: [{ slug: "photo-1", url: "https://files.example.com/photo-1.jpg", expires_at: new Date() }] });
  const ui = <Provider store={store}><IncomingDetailPage slug="inc-1" /></Provider>;
  let view = render(ui, { wrapper });
  return { store, read, client,
    leave: () => view.unmount(),
    /** Leaves the page and opens it again with the same cache. */
    comeBack: () => { view.unmount(); view = render(ui, { wrapper }); },
    readAgain: () => act(async () => {
    await client.refetchQueries({ queryKey: ["qc.incoming", "detail"] });
    // The observers hear of the answer in the next task.
    await new Promise((resolve) => setTimeout(resolve, 0));
  }) };
}
/** The print tab, as `printHtmlInHost` runs it: it opens in the click, and then it takes the HTML of the print. */
const lastPrint = async (): Promise<string> => {
  await waitFor(() => expect(printMock).toHaveBeenCalled());
  return printMock.mock.results.at(-1)!.value;
};
beforeEach(() => { printMock.mockImplementation((load: () => Promise<string>) => load()); });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  printMock.mockReset();
});

const RECEIPT_CORRECTION = {
  corrections: [{ slug: "k-1", kind: "RECEIVE", source_event_slug: "lot-hold", reason: "Salah", occurred_on: "2026-12-16", created_by: "qc@example.com", created_at: "2026-12-16T03:00:00.000Z" }],
};
const CANCELLED = 'aria-hidden="true">DIBATALKAN<';

describe.each([
  { check: "quality", number: DECISION_BA, held: qualityHeld, endpoint: "updateDecisionTexts", item: `Unduh BA ${DECISION_BA}`, corrected: `Unduh BA ${DECISION_BA} (Dibatalkan)` },
  { check: "quantity", number: COUNT_BA, held: countHeld, endpoint: "updateCountTexts", item: `Unduh BA Kuantitas ${COUNT_BA}`, corrected: `Unduh BA Kuantitas ${COUNT_BA} (Dibatalkan)` },
] as const)("R2-1 R2-2 each BA print of a $check Hold reads the detail in its click (AC2, BR5, BR8)", ({ number, held, endpoint, item, corrected }) => {
  const before = held(7, { hold_action: texts("Kesimpulan A") });
  const after = held(8, { hold_action: texts("Kesimpulan B") });
  const besideStep = () => screen.getByRole("button", { name: `Unduh BA ${number}` });
  const followUp = () => within(screen.getByRole("dialog", { name: "Tindak Lanjut Hold" }));
  const PRINTS = {
    "beside the step": async () => fireEvent.click(besideStep()),
    "in Dokumen": async () => { await openMenu(); fireEvent.click(screen.getByRole("menuitem", { name: item })); },
    "in the follow-up": async () => { await startFollowUp(); fireEvent.click(followUp().getByRole("button", { name: "Unduh BA" })); },
  };
  const places = Object.keys(PRINTS) as (keyof typeof PRINTS)[];

  /** Sends "Kesimpulan B" over A from "Dokumen", or from the follow-up. */
  async function send(from: "Dokumen" | "follow-up" = "Dokumen") {
    if (from === "Dokumen") {
      await openMenu();
      fireEvent.click(screen.getByRole("menuitem", { name: `Isi ${number}` }));
    } else {
      await startFollowUp();
      fireEvent.click(followUp().getByRole("button", { name: "Isi Berita Acara" }));
    }
    const dialog = within(screen.getByRole("dialog", { name: `Isi Berita Acara ${number}` }));
    fireEvent.change(dialog.getByLabelText("Kesimpulan"), { target: { value: "Kesimpulan B" } });
    fireEvent.click(dialog.getByRole("button", { name: "Simpan" }));
    return dialog;
  }
  async function open(data = before) {
    const p = page(data);
    await screen.findByRole("button", { name: "Dokumen LOT-HOLD" });
    return p;
  }

  it.each(places)("%s: the tab opens in the click, and it gets the texts of the read, not the ones on the page", async (place) => {
    const p = await open();
    const late = Promise.withResolvers<ResponseQCIncomingDTO>();
    p.read.mockReturnValueOnce(late.promise);
    await PRINTS[place]();
    expect(printMock).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(p.read).toHaveBeenCalledTimes(2));
    late.resolve(after);
    const html = await lastPrint();
    expect(html).toContain("Kesimpulan B");
    expect(html).not.toContain("Kesimpulan A");
  });

  it("after a save, leave and return: while the page still reads, the print has the saved texts", async () => {
    const save = vi.spyOn(holdActionService, endpoint).mockResolvedValue(after);
    const p = await open();
    const late = Promise.withResolvers<ResponseQCIncomingDTO>();
    p.read.mockReturnValueOnce(late.promise).mockReturnValueOnce(late.promise);
    await send();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    p.comeBack();
    // The cache still has the detail from before the save, and the read of the new page runs.
    await waitFor(() => expect(p.read).toHaveBeenCalledTimes(3));
    p.read.mockResolvedValue(after);
    await PRINTS["beside the step"]();
    const html = await lastPrint();
    expect(html).toContain("Kesimpulan B");
    expect(html).not.toContain("Kesimpulan A");
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => late.resolve(after));
  });

  it("a refresh of the page during the read does not give the print the older detail", async () => {
    const p = await open();
    const late = Promise.withResolvers<ResponseQCIncomingDTO>();
    p.read.mockReturnValueOnce(late.promise);
    await PRINTS["beside the step"]();
    await waitFor(() => expect(p.read).toHaveBeenCalledTimes(2));
    // "Periksa Data" and the refresh after a save cancel the read of the page first.
    await act(() => p.client.cancelQueries({ queryKey: qcIncomingKeys.scopedDetail("inc-1", authScopeFromStore(p.store)), exact: true }));
    late.resolve(after);
    expect(await lastPrint()).toContain("Kesimpulan B");
  });

  it("a lost answer keeps each print of its Hold off until the result is known, then it prints the stored texts", async () => {
    const save = vi.spyOn(holdActionService, endpoint).mockRejectedValueOnce(new TypeError("Lost")).mockResolvedValue(after);
    const p = await open();
    const dialog = await send("follow-up");
    await dialog.findByText(UNKNOWN);
    fireEvent.click(dialog.getByRole("button", { name: "Tutup" }));
    await leaveUnknown();
    const inFollowUp = await waitFor(() => followUp().getByRole("button", { name: "Unduh BA" }));
    expect(disabled(inFollowUp)).toBe(true);
    fireEvent.click(followUp().getByRole("button", { name: "Tutup" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    expect(disabled(besideStep())).toBe(true);
    fireEvent.click(besideStep());
    await openMenu();
    expect(disabled(screen.getByRole("menuitem", { name: item }))).toBe(true);
    fireEvent.click(screen.getByRole("menuitem", { name: item }));
    await closeMenu();
    expect(printMock).not.toHaveBeenCalled();

    p.read.mockResolvedValue(after);
    click("Lihat Isi Berita Acara");
    fireEvent.click(within(screen.getByRole("dialog", { name: `Isi Berita Acara ${number}` })).getByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(disabled(besideStep())).toBe(false);
    fireEvent.click(besideStep());
    expect(await lastPrint()).toContain("Kesimpulan B");
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("a failed read stops the print with its message, and the page keeps its detail", async () => {
    const p = await open();
    p.read.mockRejectedValueOnce(new ApiClientError(503, "Server sibuk"));
    await PRINTS["beside the step"]();
    await expect(lastPrint()).rejects.toThrow("Server sibuk");
    await waitFor(() => expect(p.store.get(errorAtom).message).toBe("Server sibuk"));
    expect(screen.getByText("LOT-HOLD")).toBeTruthy();
    expect(screen.queryByText("Gagal memuat Incoming.")).toBeNull();
    expect(disabled(besideStep())).toBe(false);
    expect(p.read).toHaveBeenCalledTimes(2);
  });

  it.each([[403, "Gagal memuat Incoming."], [404, "Incoming tidak ditemukan atau tidak dapat diakses."]])("R3-1 a %i of the read of the print reads the page again, and the page hides its detail", async (status, message) => {
    const p = await open();
    p.read.mockRejectedValue(new ApiClientError(status, "Ditolak"));
    await PRINTS["beside the step"]();
    await expect(lastPrint()).rejects.toThrow("Ditolak");
    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.queryByText("LOT-HOLD")).toBeNull();
    expect(screen.queryByRole("button", { name: "Dokumen LOT-HOLD" })).toBeNull();
    // The page, the print, and one read of the page after the refusal.
    await waitFor(() => expect(p.read).toHaveBeenCalledTimes(3));
  });

  it("after a save whose refresh failed, the print has the saved texts", async () => {
    vi.spyOn(holdActionService, endpoint).mockResolvedValue(after);
    const p = await open();
    p.read.mockRejectedValueOnce(temporary());
    await send();
    expect(await screen.findByText(SAVED)).toBeTruthy();
    p.read.mockResolvedValue(after);
    await PRINTS["in Dokumen"]();
    expect(await lastPrint()).toContain("Kesimpulan B");
  });

  it.each([["Hold", { reversed: true }, {}], ["receipt", {}, RECEIPT_CORRECTION]])("a corrected %s that only the read of the print finds prints DIBATALKAN", async (_case, hold, lot) => {
    const p = await open();
    p.read.mockResolvedValueOnce(held(8, { hold_action: texts("Kesimpulan B"), ...hold }, lot));
    await PRINTS["beside the step"]();
    const html = await lastPrint();
    expect(html).toContain(CANCELLED);
    expect(html).toContain("Kesimpulan B");
  });

  it("a Hold that the read no longer has prints nothing and says so", async () => {
    const p = await open();
    p.read.mockResolvedValueOnce(incomingWith([wireLot("lot-hold", { version: 8 })]));
    await PRINTS["beside the step"]();
    await expect(lastPrint()).rejects.toThrow("BA tidak ditemukan");
    await waitFor(() => expect(p.store.get(errorAtom).message).toBe("BA tidak ditemukan. Muat ulang halaman."));
    // The read had an answer, so the access of the page did not end (R3-1).
    expect(p.read).toHaveBeenCalledTimes(2);
    expect(screen.getByText("LOT-HOLD")).toBeTruthy();
  });

  it("a corrected Hold on the page prints from Dokumen", async () => {
    await open(held(8, { reversed: true }));
    await openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: corrected }));
    expect(await lastPrint()).toContain(CANCELLED);
  });
});

describe("R3-1 a print that fails on the Incoming page", () => {
  const printBa = async () => fireEvent.click(await screen.findByRole("button", { name: `Unduh BA ${DECISION_BA}` }));

  it.each([403, 404])("a %i of the photos keeps the page and reads nothing again", async (status) => {
    const p = page(qualityHeld(7));
    vi.mocked(decisionService.decisionPhotoLinks).mockRejectedValue(new ApiClientError(status, "Foto ditolak"));
    await printBa();
    await waitFor(() => expect(p.store.get(errorAtom)?.message).toBe("Foto ditolak"));
    expect(p.read).toHaveBeenCalledTimes(2);
    expect(screen.getByText("LOT-HOLD")).toBeTruthy();
  });

  /** An upload with a lost answer, in a closed dialog. The recovery keeps the detail through a temporary failure. */
  async function closedUnknownUpload() {
    const send = vi.spyOn(attachmentService, "upload").mockRejectedValueOnce(new TypeError("Lost"));
    const p = page(qualityHeld(7));
    await openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Unggah BA" }));
    fireEvent.change(screen.getByLabelText("File BA bertanda tangan"), { target: { files: [new File(["%PDF"], "hal-1.pdf", { type: "application/pdf" })] } });
    click("Unggah");
    const dialog = within(screen.getByRole("dialog", { name: `Unggah BA ${DECISION_BA}` }));
    await dialog.findByText(UNKNOWN);
    fireEvent.click(dialog.getByRole("button", { name: "Tutup" }));
    await leaveUnknown();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    return { ...p, send };
  }
  const expectDenied = () => {
    expect(screen.queryByText("LOT-HOLD")).toBeNull();
    expect(screen.queryByRole("button", { name: "Dokumen LOT-HOLD" })).toBeNull();
    expect(screen.getByText(UNKNOWN)).toBeTruthy();
  };
  async function openAgainWithoutSend(send: Awaited<ReturnType<typeof closedUnknownUpload>>["send"]) {
    await screen.findByText("LOT-HOLD");
    click("Lihat Unggahan BA");
    expect(within(screen.getByRole("dialog", { name: `Unggah BA ${DECISION_BA}` })).getByText("hal-1.pdf")).toBeTruthy();
    expect(send).toHaveBeenCalledTimes(1);
  }

  it("FS12 a refused read keeps an unknown upload, and it opens again with its file after the access", async () => {
    const p = await closedUnknownUpload();
    p.read.mockRejectedValue(new ApiClientError(403, "Ditolak"));
    await printBa();
    expect(await screen.findByRole("button", { name: "Periksa Akses" })).toBeTruthy();
    expectDenied();

    p.read.mockResolvedValue(qualityHeld(7));
    click("Periksa Akses");
    await openAgainWithoutSend(p.send);
  });

  it.each([[403, 429], [404, 503]])("R4-1 a %i of the print hides the detail at once, and a %i of the page read does not bring it back", async (status, temporaryStatus) => {
    const p = await closedUnknownUpload();
    const late = Promise.withResolvers<ResponseQCIncomingDTO>();
    p.read.mockRejectedValueOnce(new ApiClientError(status, "Ditolak")).mockReturnValueOnce(late.promise);
    await printBa();
    const access = await screen.findByRole("button", { name: "Periksa Akses" });
    expectDenied();
    await waitFor(() => expect(p.read).toHaveBeenCalledTimes(3));
    await act(async () => { late.reject(new ApiClientError(temporaryStatus, "Coba nanti")); await new Promise((resolve) => setTimeout(resolve, 0)); });
    await waitFor(() => expect(disabled(access)).toBe(false));
    expectDenied();

    p.read.mockResolvedValue(qualityHeld(7));
    fireEvent.click(access);
    await openAgainWithoutSend(p.send);
  });

  it("R4-1 a page read that fails before the page has shown the refusal does not bring the detail back", async () => {
    const p = await closedUnknownUpload();
    p.read.mockRejectedValueOnce(new ApiClientError(403, "Ditolak")).mockRejectedValue(new ApiClientError(429, "Coba nanti"));
    await printBa();
    await waitFor(() => expect(p.read).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(disabled(screen.getByRole("button", { name: "Periksa Akses" }))).toBe(false));
    expectDenied();
  });

  it("R4-1 a page read from before the refusal does not bring the detail back", async () => {
    const p = await closedUnknownUpload();
    const early = Promise.withResolvers<ResponseQCIncomingDTO>();
    const late = Promise.withResolvers<ResponseQCIncomingDTO>();
    p.read.mockReturnValueOnce(early.promise).mockRejectedValueOnce(new ApiClientError(403, "Ditolak")).mockReturnValueOnce(late.promise);
    // Without act: the read stays open over the next steps.
    const reading = p.client.refetchQueries({ queryKey: qcIncomingKeys.details() });
    await waitFor(() => expect(p.read).toHaveBeenCalledTimes(2));
    // The earlier read answers right after the refusal, before the next read of the page starts.
    const stop = p.client.getQueryCache().subscribe((event) => { if (event.type === "updated" && event.action.type === "setState") early.resolve(qualityHeld(7)); });
    await printBa();
    await waitFor(() => expect(p.read).toHaveBeenCalledTimes(4));
    stop();
    await screen.findByRole("button", { name: "Periksa Akses" });
    expectDenied();
    await act(async () => late.resolve(qualityHeld(7)));
    await reading;
    await openAgainWithoutSend(p.send);
  });

  it("R4-1 a 404 of the print with a successful page read shows the detail", async () => {
    const p = page(qualityHeld(7));
    await screen.findByText("LOT-HOLD");
    p.read.mockRejectedValueOnce(new ApiClientError(404, "Ditolak"));
    await printBa();
    await waitFor(() => expect(p.read).toHaveBeenCalledTimes(3));
    expect(await screen.findByText("LOT-HOLD")).toBeTruthy();
    expect(screen.queryByText("Incoming tidak ditemukan atau tidak dapat diakses.")).toBeNull();
  });

  it("R4-1 a refusal that arrives after the user left the page hides the cached detail on the return, until a read succeeds", async () => {
    const p = page(qualityHeld(7));
    await screen.findByText("LOT-HOLD");
    const print = Promise.withResolvers<ResponseQCIncomingDTO>();
    const late = Promise.withResolvers<ResponseQCIncomingDTO>();
    p.read.mockReturnValueOnce(print.promise).mockReturnValue(late.promise);
    await printBa();
    await waitFor(() => expect(p.read).toHaveBeenCalledTimes(2));
    p.leave();
    await act(async () => print.reject(new ApiClientError(403, "Ditolak")));
    p.comeBack();
    expect(screen.queryByText("LOT-HOLD")).toBeNull();
    await act(async () => late.resolve(qualityHeld(7)));
    expect(await screen.findByText("LOT-HOLD")).toBeTruthy();
  });
});

describe("B2 the inspection form reads the detail in its click (form-templates BR19, AC18, AC24)", () => {
  const FORM = "Unduh Pemeriksaan Barang Datang";
  const COUNTED = {
    received_qty: 52_000, accepted_qty: 52_000, hold_qty: 52_000, counts: [wireCount("c-1", { expected_qty: 52_000, previous_qty: 52_000, actual_qty: 52_000, delta_qty: 0 })],
    sampling_plan: planFields,
  };
  const checked = wireDecision("qcd-1", { result: "RELEASED", sample_defect_qty: 12, deviation_reason: "Disetujui", sampling_plan: planFields });
  /** One lot as the detail read sends it: the server computes its form. */
  const inspected = (version: number, fields: Fields) => {
    const lot = { version, ...COUNTED, ...fields };
    return incomingWith([wireLot("lot-hold", { ...lot, inspection_form: buildInspectionForm(incomingWith([wireLot("lot-hold", lot)]).items![0]!.lots[0]!) })]);
  };
  const waiting = inspected(7, { quality_status: null, decisions: [checked] });
  const decided = inspected(8, { quality_status: "RELEASE", hold_qty: 0, good_qty: 51_988, reject_qty: 12, decisions: [checked, wireDecision("qcd-2", { good_qty: 51_988, reject_qty: 12 })] });
  const printForm = async () => {
    await openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: FORM }));
  };

  /** Confirms Keputusan Akhir. `prepareRead` answers the read of the page after the save. */
  async function decide(prepareRead: (read: ReturnType<typeof page>["read"]) => void) {
    Element.prototype.scrollIntoView = vi.fn();
    vi.spyOn(service, "destinationWarehouses").mockResolvedValue([{ slug: "wh-rm", name: "Gudang RM", kind: "RM" }]);
    const save = vi.spyOn(decisionService, "decideFinal").mockResolvedValue(decided);
    const p = page(waiting);
    await screen.findByText("LOT-HOLD");
    click("Keputusan Akhir");
    const dialog = within(await screen.findByRole("dialog", { name: "Keputusan Akhir" }));
    prepareRead(p.read);
    fireEvent.click(dialog.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(p.read).toHaveBeenCalledTimes(2));
    return p;
  }
  const expectDecided = (html: string) => {
    for (const text of ["RELEASE SEBAGIAN", "Good 51.988 Pcs", "Issue 12 Pcs"]) expect(html).toContain(text);
    expect(html).not.toContain("MENUNGGU KEPUTUSAN RILIS");
  };

  it("while the refresh after a confirmed final decision runs, the print has the decision", async () => {
    const late = Promise.withResolvers<ResponseQCIncomingDTO>();
    const p = await decide((read) => read.mockReturnValueOnce(late.promise));
    p.read.mockResolvedValue(decided);
    await printForm();
    expectDecided(await lastPrint());
    expect(p.read).toHaveBeenCalledTimes(3);
    await act(async () => late.resolve(decided));
  });

  it("after a refresh that failed with 503, the print has the decision", async () => {
    const p = await decide((read) => read.mockRejectedValueOnce(temporary()));
    p.read.mockResolvedValue(decided);
    await printForm();
    expectDecided(await lastPrint());
  });

  it.each([
    ["whose receipt was corrected", inspected(8, { decisions: [], ...RECEIPT_CORRECTION })],
    ["that left the Incoming", incomingWith([])],
  ])("a lot %s in the fresh detail has no form: the message, no print, and the page stays", async (_case, fresh) => {
    const p = page(waiting);
    await screen.findByText("LOT-HOLD");
    p.read.mockResolvedValueOnce(fresh);
    await printForm();
    await expect(lastPrint()).rejects.toMatchObject({ status: 404 });
    await waitFor(() => expect(p.store.get(errorAtom).message).toBe("Form pemeriksaan lot ini tidak tersedia. Muat ulang halaman."));
    expect(p.read).toHaveBeenCalledTimes(2);
    expect(screen.getByText("LOT-HOLD")).toBeTruthy();
  });

  it("a 503 of its read prints nothing from the loaded detail", async () => {
    const p = page(waiting);
    await screen.findByText("LOT-HOLD");
    p.read.mockRejectedValueOnce(new ApiClientError(503, "Server sibuk"));
    await printForm();
    await expect(lastPrint()).rejects.toThrow("Server sibuk");
    expect(p.read).toHaveBeenCalledTimes(2);
    expect(screen.getByText("LOT-HOLD")).toBeTruthy();
  });

  it.each([[403, "Gagal memuat Incoming."], [404, "Incoming tidak ditemukan atau tidak dapat diakses."]])("FS01 a %i of its read hides the detail", async (status, message) => {
    const p = page(waiting);
    await screen.findByText("LOT-HOLD");
    p.read.mockRejectedValue(new ApiClientError(status, "Ditolak"));
    await printForm();
    await expect(lastPrint()).rejects.toThrow("Ditolak");
    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.queryByText("LOT-HOLD")).toBeNull();
  });
});

describe("F2 the BA part of an open follow-up reads its Hold from the present detail (BR8, AC10)", () => {
  const followUp = () => within(screen.getByRole("dialog", { name: "Tindak Lanjut Hold" }));
  const expectReadOnly = (scope: ReturnType<typeof followUp>) => {
    for (const name of ["Isi Berita Acara", "Unggah BA", /^Hapus /]) expect(scope.queryByRole("button", { name })).toBeNull();
  };

  it.each([
    ["the Hold", { reversed: true }, { quality_status: null }],
    ["the receipt", {}, RECEIPT_CORRECTION],
  ])("a correction of %s ends the changes and prints DIBATALKAN with the present texts, and the entries stay", async (_case, hold, lot) => {
    const p = page(qualityHeld(7, { hold_action: texts("Kesimpulan A") }));
    await startFollowUp();
    fireEvent.click(followUp().getByRole("radio", { name: "Release" }));
    fireEvent.change(followUp().getByRole("textbox", { name: /^Alasan release/ }), { target: { value: "Disetujui pembeli" } });
    expect(followUp().getByRole("button", { name: "Unggah BA" })).toBeTruthy();

    p.read.mockResolvedValue(qualityHeld(8, { hold_action: texts("Kesimpulan B"), ...hold }, lot));
    await p.readAgain();
    await waitFor(() => expect(followUp().queryByRole("button", { name: "Unggah BA" })).toBeNull());
    expectReadOnly(followUp());
    expect(followUp().getByText("Kesimpulan B")).toBeTruthy();
    expect(followUp().getByRole("textbox", { name: /^Alasan release/ })).toHaveProperty("value", "Disetujui pembeli");

    fireEvent.click(followUp().getByRole("button", { name: "Unduh BA" }));
    const html = await lastPrint();
    expect(html).toContain(CANCELLED);
    expect(html).toContain("Kesimpulan B");
  });

  it("a Hold that a check of another operator ended takes no upload, and its texts and its print stay", async () => {
    const p = page(qualityHeld(7));
    await startFollowUp();
    p.read.mockResolvedValue(incomingWith([wireLot("lot-hold", {
      version: 8, quality_status: "RELEASE", decisions: [wireHold(), wireDecision("qcd-2", { result: "RELEASED", good_qty: 0, reject_qty: 0 })], sampling_plan: planFields,
    })]));
    await p.readAgain();
    await waitFor(() => expect(followUp().queryByRole("button", { name: "Unggah BA" })).toBeNull());
    expect(followUp().getByRole("button", { name: "Isi Berita Acara" })).toBeTruthy();
    fireEvent.click(followUp().getByRole("button", { name: "Unduh BA" }));
    expect(await lastPrint()).not.toContain(CANCELLED);
  });

  it("a corrected quantity Hold leaves the follow-up", async () => {
    const p = page(countHeld(7));
    await startFollowUp();
    expect(followUp().getByRole("button", { name: "Unggah BA" })).toBeTruthy();
    p.read.mockResolvedValue(countHeld(8, { reversed: true }));
    await p.readAgain();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Tindak Lanjut Hold" })).toBeNull());
    expect(within(screen.getByRole("dialog")).queryByRole("button", { name: /BA$/ })).toBeNull();
  });

  it("DS-M07 the follow-up of a quantity Hold that an unknown save keeps open takes no upload after a receipt correction", async () => {
    vi.spyOn(countService, "count").mockRejectedValue(new TypeError("Lost"));
    const p = page(countHeld(7));
    await startFollowUp();
    fireEvent.change(followUp().getByRole("textbox", { name: /^Alasan release/ }), { target: { value: "Disetujui pembeli" } });
    fireEvent.click(followUp().getByRole("button", { name: "Release" }));
    await followUp().findByText("Status penyimpanan belum pasti");
    p.read.mockResolvedValue(countHeld(8, {}, RECEIPT_CORRECTION));
    await p.readAgain();
    await waitFor(() => expect(followUp().queryByRole("button", { name: "Unggah BA" })).toBeNull());
    expectReadOnly(followUp());
    // R2-7: the unknown save locks the whole form, so the user prints from "Dokumen" after a close.
    expect(disabled(followUp().getByRole("button", { name: "Unduh BA" }))).toBe(true);
    fireEvent.click(followUp().getByRole("button", { name: "Tutup" }));
    await leaveUnknown();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: `Unduh BA Kuantitas ${COUNT_BA} (Dibatalkan)` }));
    expect(await lastPrint()).toContain(CANCELLED);
  });

  it("R2-8 BR6 a signed Hold that another operator ended keeps the reason of its lock, without the advice to delete", async () => {
    const LOCKED = "Isi Berita Acara terkunci karena BA bertanda tangan sudah diunggah.";
    const p = page(qualityHeld(7, { ba_files: [wireBaFile()] }));
    await startFollowUp();
    expect(followUp().getByText(`${LOCKED} Hapus semua file itu dulu untuk mengubahnya.`)).toBeTruthy();
    p.read.mockResolvedValue(incomingWith([wireLot("lot-hold", {
      version: 8, quality_status: "RELEASE", decisions: [wireHold([wireBaFile()]), wireDecision("qcd-2", { result: "RELEASED", good_qty: 0, reject_qty: 0 })], sampling_plan: planFields,
    })]));
    await p.readAgain();
    expect(await followUp().findByText(LOCKED)).toBeTruthy();
    expect(followUp().queryByRole("button", { name: /^Hapus / })).toBeNull();
  });
});

const denied = (status: number) => new ApiClientError(status, "Access", { code: "NOT_FOUND" });
const stale = () => new ApiClientError(409, "Data lot berubah", { code: "STALE_VERSION" });

describe.each([
  {
    part: "Isi Berita Acara", dialogName: `Isi Berita Acara ${DECISION_BA}`, reopen: "Lihat Isi Berita Acara",
    spy: () => vi.spyOn(holdActionService, "updateDecisionTexts"), sendLabel: "Simpan", answer: () => qualityHeld(8, { hold_action: texts("Teks rahasia") }),
    openItem: `Isi ${DECISION_BA}`, shows: "Teks rahasia", locked: "QC_HOLD_ACTION_LOCKED", toast: "Isi Berita Acara tidak tersimpan.", hiddenToast: "Isi Berita Acara tersimpan",
    enter: (dialog: ReturnType<typeof within>) => fireEvent.change(dialog.getByLabelText("Kesimpulan"), { target: { value: "Teks rahasia" } }),
    has: (dialog: ReturnType<typeof within>) => dialog.queryByDisplayValue("Teks rahasia"),
  },
  {
    part: "Unggah BA", dialogName: `Unggah BA ${DECISION_BA}`, reopen: "Lihat Unggahan BA",
    spy: () => vi.spyOn(attachmentService, "upload"), sendLabel: "Unggah", answer: () => ResponseQCAttachmentSchema.parse({ ...wireBaFile(), owner_version: 8 }),
    openItem: "Unggah BA", shows: "rahasia.pdf", locked: "QC_ATTACHMENT_LOCKED", toast: "BA tidak terunggah.", hiddenToast: "BA terunggah",
    enter: (dialog: ReturnType<typeof within>) => fireEvent.change(dialog.getByLabelText("File BA bertanda tangan"), { target: { files: [new File(["%PDF"], "rahasia.pdf", { type: "application/pdf" })] } }),
    has: (dialog: ReturnType<typeof within>) => dialog.queryByText("rahasia.pdf"),
  },
])("F3 $part while the page hides its detail (FS12, L472)", ({ dialogName, reopen, spy, sendLabel, answer, openItem, shows, locked, toast, hiddenToast, enter, has }) => {
  const dialog = () => within(screen.getByRole("dialog", { name: dialogName }));
  const expectHidden = () => {
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.body.textContent).not.toContain(shows);
    expect(screen.queryByDisplayValue(shows)).toBeNull();
    expect(document.body.textContent).not.toContain(DECISION_BA);
    expect(screen.queryByText("LOT-HOLD")).toBeNull();
  };

  /** A lost answer, then "Periksa Data" and "Kirim Ulang": the read and the resend both run. */
  async function readAndResend() {
    const sent = Promise.withResolvers<never>();
    const accepted = Promise.withResolvers<ReturnType<typeof answer>>();
    const read = Promise.withResolvers<ResponseQCIncomingDTO>();
    // The service of each part has its own answer type.
    const send = spy() as unknown as ReturnType<typeof vi.fn>; // reason: one mock type for both services
    send.mockRejectedValueOnce(new TypeError("Lost")).mockReturnValueOnce(Promise.race([sent.promise, accepted.promise]));
    const p = page(qualityHeld(7));
    await openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: openItem }));
    enter(dialog());
    fireEvent.click(dialog().getByRole("button", { name: sendLabel }));
    await dialog().findByText(UNKNOWN);
    p.read.mockReturnValueOnce(read.promise);
    fireEvent.click(dialog().getByRole("button", { name: "Periksa Data" }));
    fireEvent.click(dialog().getByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    return {
      ...p, send,
      deny: async (status: number) => {
        p.read.mockRejectedValue(denied(status));
        await act(async () => read.reject(denied(status)));
      },
      refuse: (error: unknown) => act(async () => sent.reject(error)),
      accept: () => act(async () => accepted.resolve(answer())),
      /** The access comes back through "Periksa Akses" or "Coba lagi". */
      restore: async () => {
        p.read.mockResolvedValue(qualityHeld(8));
        await p.readAgain();
        await screen.findByText("LOT-HOLD");
      },
    };
  }

  /** The first send runs while an earlier read of the page answers 404. */
  async function hideFirstSend() {
    const sent = Promise.withResolvers<ReturnType<typeof answer>>();
    const send = spy() as unknown as ReturnType<typeof vi.fn>; // reason: one mock type for both services
    send.mockReturnValueOnce(sent.promise);
    const p = page(qualityHeld(7));
    await openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: openItem }));
    enter(dialog());
    const read = Promise.withResolvers<ResponseQCIncomingDTO>();
    p.read.mockReturnValueOnce(read.promise);
    const reading = p.readAgain();
    fireEvent.click(dialog().getByRole("button", { name: sendLabel }));
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    p.read.mockRejectedValue(denied(404));
    read.reject(denied(404));
    await reading;
    await waitFor(expectHidden);
    return { ...p, send, sent };
  }

  it("R2-5 a first send behind a hidden detail shows the data-free status, and Periksa Akses reads without a second send", async () => {
    const p = await hideFirstSend();
    expect(screen.getByText(UNKNOWN)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
    const reads = p.read.mock.calls.length;
    click("Periksa Akses");
    await waitFor(() => expect(p.read).toHaveBeenCalledTimes(reads + 1));
    expect(p.send).toHaveBeenCalledTimes(1);
    await act(async () => p.sent.reject(new TypeError("Lost")));
    expectHidden();
    expect(screen.getByText(UNKNOWN)).toBeTruthy();
  });

  it("R2-5 R2-6 its success ends the status, and the toast names no Hold", async () => {
    const p = await hideFirstSend();
    await act(async () => p.sent.resolve(answer()));
    await waitFor(() => expect(screen.queryByText(UNKNOWN)).toBeNull());
    expect(p.store.get(notificationAtom)).toEqual({ title: hiddenToast, message: "" });
    expectHidden();
  });

  it("R2-5 its refusal ends the status and says without data that nothing was saved", async () => {
    const p = await hideFirstSend();
    await act(async () => p.sent.reject(new ApiClientError(409, `${DECISION_BA} terkunci`, { code: locked })));
    await waitFor(() => expect(p.store.get(errorAtom).message).toBe(toast));
    expect(screen.queryByText(UNKNOWN)).toBeNull();
    expectHidden();
  });

  it.each([403, 404])("a terminal %i during the resend hides the dialog at once and shows the data-free status, and a lost resend opens again after the access", async (status) => {
    const p = await readAndResend();
    await p.deny(status);
    expectHidden();
    expect(screen.getByText(UNKNOWN)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Periksa Akses" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();

    await p.refuse(new TypeError("Lost"));
    expectHidden();
    expect(screen.getByText(UNKNOWN)).toBeTruthy();

    await p.restore();
    expect(screen.queryByRole("dialog")).toBeNull();
    click(reopen);
    expect(has(dialog())).toBeTruthy();
    expect(p.send).toHaveBeenCalledTimes(2);
  });

  it("a refused resend behind a hidden detail ends the attempt, and the page is free after the access", async () => {
    const p = await readAndResend();
    await p.deny(403);
    await p.refuse(stale());
    await waitFor(() => expect(screen.queryByText(UNKNOWN)).toBeNull());
    expectHidden();
    await p.restore();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText(UNKNOWN)).toBeNull();
    expect(disabled(screen.getByRole("button", { name: "Tindak Lanjut Hold" }))).toBe(false);
    expect(screen.queryByDisplayValue(shows)).toBeNull();
  });

  it("a refusal that has no notice on the page says without data that nothing was saved", async () => {
    const p = await readAndResend();
    await p.deny(403);
    await p.refuse(new ApiClientError(409, `${DECISION_BA} terkunci`, { code: locked }));
    await waitFor(() => expect(p.store.get(errorAtom)?.message).toBe(toast));
    expectHidden();
    expect(screen.queryByText(UNKNOWN)).toBeNull();
  });

  it("an accepted resend behind a hidden detail leaves no dialog and no status", async () => {
    const p = await readAndResend();
    await p.deny(403);
    await p.accept();
    await waitFor(() => expect(screen.queryByText(UNKNOWN)).toBeNull());
    expect(p.store.get(notificationAtom)?.title).toBe(hiddenToast);
    expect(screen.queryByRole("dialog")).toBeNull();
    await p.restore();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText(/Data terbaru gagal dimuat/)).toBeNull();
  });

  it("the other order: a resend that is lost first, then the terminal read, shows the data-free status", async () => {
    const p = await readAndResend();
    await p.refuse(new TypeError("Lost"));
    expect(has(dialog())).toBeTruthy();
    await p.deny(404);
    expectHidden();
    expect(screen.getByText(UNKNOWN)).toBeTruthy();
    click("Periksa Akses");
    await waitFor(() => expect(p.read).toHaveBeenCalledTimes(3));
    expect(p.send).toHaveBeenCalledTimes(2);
  });
});

it("F3 a temporary read failure keeps the open Unggah BA with its files", async () => {
  const p = page(qualityHeld(7));
  await openMenu();
  fireEvent.click(screen.getByRole("menuitem", { name: "Unggah BA" }));
  fireEvent.change(screen.getByLabelText("File BA bertanda tangan"), { target: { files: [new File(["%PDF"], "hal-1.pdf", { type: "application/pdf" })] } });
  p.read.mockRejectedValueOnce(temporary());
  await p.readAgain();
  expect(within(screen.getByRole("dialog", { name: `Unggah BA ${DECISION_BA}` })).getByText("hal-1.pdf")).toBeTruthy();
  expect(screen.getByText("LOT-HOLD")).toBeTruthy();
});

describe("F4 Unggah BA after a refused version (AB7)", () => {
  const NONE_STORED = /^Data lot berubah\. Tidak ada file dari pilihan ini yang terunggah/;
  const pdf = () => new File(["%PDF"], "hal-1.pdf", { type: "application/pdf" });
  const uploadItem = () => screen.getByRole("menuitem", { name: "Unggah BA" });
  const versions = (send: { mock: { calls: unknown[][] } }) => send.mock.calls.map((call) => (call[2] as { expected_version: number }).expected_version);

  /** Sends one file at version 7. The server refuses it, and the page reads the lot again. */
  async function refuse(prepareRead: (read: ReturnType<typeof page>["read"]) => void) {
    const send = vi.spyOn(attachmentService, "upload").mockRejectedValueOnce(stale());
    const p = page(qualityHeld(7));
    await openMenu();
    fireEvent.click(uploadItem());
    fireEvent.change(screen.getByLabelText("File BA bertanda tangan"), { target: { files: [pdf()] } });
    prepareRead(p.read);
    click("Unggah");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await screen.findByText(NONE_STORED)).toBeTruthy();
    return { ...p, send };
  }
  /** Tries each opener of the page on the refused version. */
  async function expectNoOpening() {
    await openMenu();
    expect(disabled(uploadItem())).toBe(true);
    fireEvent.click(uploadItem());
    await closeMenu();
    await startFollowUp();
    const follow = within(screen.getByRole("dialog", { name: "Tindak Lanjut Hold" }));
    expect(disabled(follow.getByRole("button", { name: "Unggah BA" }))).toBe(true);
    fireEvent.click(follow.getByRole("button", { name: "Unggah BA" }));
    expect(screen.queryByRole("dialog", { name: `Unggah BA ${DECISION_BA}` })).toBeNull();
    expect(follow.getByText(NONE_STORED)).toBeTruthy();
    return follow;
  }
  async function uploadAgain(follow: ReturnType<typeof within>, send: Awaited<ReturnType<typeof refuse>>["send"]) {
    await waitFor(() => expect(disabled(follow.getByRole("button", { name: "Unggah BA" }))).toBe(false));
    expect(follow.getByText(NONE_STORED)).toBeTruthy();
    expect(follow.queryByRole("button", { name: "Muat Ulang" })).toBeNull();
    fireEvent.click(follow.getByRole("button", { name: "Unggah BA" }));
    fireEvent.change(screen.getByLabelText("File BA bertanda tangan"), { target: { files: [pdf()] } });
    send.mockResolvedValueOnce(ResponseQCAttachmentSchema.parse({ ...wireBaFile(), owner_version: 9 }));
    click("Unggah");
    await waitFor(() => expect(versions(send)).toEqual([7, 8]));
  }

  it("while the read runs no opening starts on the refused version, and the next one sends the fresh version", async () => {
    const late = Promise.withResolvers<ResponseQCIncomingDTO>();
    const p = await refuse((read) => read.mockReturnValue(late.promise));
    const follow = await expectNoOpening();
    p.read.mockResolvedValue(qualityHeld(8));
    await act(async () => late.resolve(qualityHeld(8)));
    await uploadAgain(follow, p.send);
  });

  it("a failed read keeps the lots and the notice, and Muat Ulang reads again", async () => {
    const p = await refuse((read) => read.mockRejectedValue(temporary()));
    expect(await screen.findByRole("button", { name: "Muat Ulang" })).toBeTruthy();
    expect(screen.getByText("LOT-HOLD")).toBeTruthy();
    const follow = await expectNoOpening();
    fireEvent.click(follow.getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect(disabled(follow.getByRole("button", { name: "Muat Ulang" }))).toBe(false));
    expect(follow.getByText(NONE_STORED)).toBeTruthy();
    p.read.mockResolvedValue(qualityHeld(8));
    fireEvent.click(follow.getByRole("button", { name: "Muat Ulang" }));
    await uploadAgain(follow, p.send);
  });

  it("R2-3 a read that still answers the refused version keeps Muat Ulang, until a read has the next version", async () => {
    const p = await refuse(() => undefined);
    await waitFor(() => expect(p.read).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole("button", { name: "Muat Ulang" })).toBeTruthy();
    const follow = await expectNoOpening();
    fireEvent.click(follow.getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect(p.read).toHaveBeenCalledTimes(3));
    expect(await follow.findByRole("button", { name: "Muat Ulang" })).toBeTruthy();
    p.read.mockResolvedValue(qualityHeld(8));
    fireEvent.click(follow.getByRole("button", { name: "Muat Ulang" }));
    await uploadAgain(follow, p.send);
  });

  const OTHER_BA = "BAH-202612-00002";
  const OTHER_SAVED = `BA ${OTHER_BA} tersimpan. Data terbaru gagal dimuat.`;
  const twoLots = (version: number, other: number) => incomingWith([
    wireLot("lot-hold", { version, quality_status: "HOLD", decisions: [wireHold()], sampling_plan: planFields }),
    wireLot("lot-other", { version: other, quality_status: "HOLD", decisions: [{ ...wireHold(), slug: "qcd-other", ba_number: OTHER_BA }], sampling_plan: planFields }),
  ]);
  async function choose(lot: string) {
    fireEvent.keyDown(await screen.findByRole("button", { name: `Dokumen ${lot}` }), { key: "Enter" });
    fireEvent.click(uploadItem());
    fireEvent.change(screen.getByLabelText("File BA bertanda tangan"), { target: { files: [pdf()] } });
    click("Unggah");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  }

  it("R2-4 the refused choice of one lot and the stored file of another lot both show, and one read ends both retries", async () => {
    const send = vi.spyOn(attachmentService, "upload").mockRejectedValueOnce(stale()).mockResolvedValueOnce(ResponseQCAttachmentSchema.parse({ ...wireBaFile(), owner_version: 5 }));
    const p = page(twoLots(7, 4));
    await screen.findByText("LOT-OTHER");
    p.read.mockRejectedValue(temporary());
    await choose("LOT-HOLD");
    expect(await screen.findByRole("button", { name: "Muat Ulang" })).toBeTruthy();
    await choose("LOT-OTHER");
    expect(await screen.findByText(OTHER_SAVED)).toBeTruthy();
    expect(screen.getByText(NONE_STORED)).toBeTruthy();

    p.read.mockResolvedValue(twoLots(8, 5));
    fireEvent.click(within(screen.getByText(OTHER_SAVED).closest<HTMLElement>('[role="alert"]')!).getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect(screen.queryByText(OTHER_SAVED)).toBeNull());
    expect(screen.getByText(NONE_STORED)).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Muat Ulang" })).toBeNull());
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("R3-3 two refused lots: an opening of the second one keeps Muat Ulang for the first one, until a read has its next version", async () => {
    const send = vi.spyOn(attachmentService, "upload").mockRejectedValue(stale());
    const p = page(twoLots(7, 4));
    await screen.findByText("LOT-OTHER");
    const noneStored = (ba: string) => screen.queryByText(new RegExp(`^Data lot berubah\\..* untuk BA ${ba}\\.`));
    const uploadOf = async (lot: string) => {
      fireEvent.keyDown(await screen.findByRole("button", { name: `Dokumen ${lot}` }), { key: "Enter" });
      return uploadItem();
    };
    await choose("LOT-HOLD");
    expect(await screen.findByRole("button", { name: "Muat Ulang" })).toBeTruthy();
    p.read.mockResolvedValue(twoLots(7, 5));
    await choose("LOT-OTHER");
    await waitFor(() => expect(noneStored(OTHER_BA)).toBeTruthy());
    await waitFor(() => expect(screen.queryAllByRole("button", { name: "Muat Ulang" }).length).toBeGreaterThan(0));

    // The second lot has its next version, so its opening answers its own notice only.
    fireEvent.click(await uploadOf("LOT-OTHER"));
    fireEvent.click(within(screen.getByRole("dialog", { name: `Unggah BA ${OTHER_BA}` })).getByRole("button", { name: "Batal" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(disabled(await uploadOf("LOT-HOLD"))).toBe(true);
    await closeMenu();
    expect(screen.queryByRole("button", { name: "Muat Ulang" })).toBeTruthy();
    expect(noneStored(OTHER_BA)).toBeNull();
    expect(noneStored(DECISION_BA)).toBeTruthy();

    p.read.mockResolvedValue(twoLots(8, 5));
    click("Muat Ulang");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Muat Ulang" })).toBeNull());
    expect(disabled(await uploadOf("LOT-HOLD"))).toBe(false);
    expect(versions(send)).toEqual([7, 4]);
  });

  it("R4-2 a read that goes back to the refused version blocks the lot again and keeps Muat Ulang, also without its notice", async () => {
    const p = await refuse((read) => read.mockResolvedValue(qualityHeld(8)));
    const waits = async () => {
      await openMenu();
      const off = disabled(uploadItem());
      await closeMenu();
      return off;
    };
    await waitFor(() => expect(screen.queryByRole("button", { name: "Muat Ulang" })).toBeNull());
    await openMenu();
    fireEvent.click(uploadItem());
    fireEvent.click(within(screen.getByRole("dialog", { name: `Unggah BA ${DECISION_BA}` })).getByRole("button", { name: "Batal" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByText(NONE_STORED)).toBeNull();

    p.read.mockResolvedValue(qualityHeld(7));
    await p.readAgain();
    expect(await waits()).toBe(true);
    p.read.mockResolvedValue(qualityHeld(8));
    click("Muat Ulang");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Muat Ulang" })).toBeNull());
    expect(await waits()).toBe(false);
    expect(p.send).toHaveBeenCalledTimes(1);
  });

  it("R2-4 the order around: a stored file stays named when a later choice of another lot is refused", async () => {
    vi.spyOn(attachmentService, "upload").mockResolvedValueOnce(ResponseQCAttachmentSchema.parse({ ...wireBaFile(), owner_version: 5 })).mockRejectedValueOnce(stale());
    const p = page(twoLots(7, 4));
    await screen.findByText("LOT-OTHER");
    p.read.mockRejectedValue(temporary());
    await choose("LOT-OTHER");
    expect(await screen.findByText(OTHER_SAVED)).toBeTruthy();
    await choose("LOT-HOLD");
    expect(await screen.findByText(NONE_STORED)).toBeTruthy();
    expect(screen.getByText(OTHER_SAVED)).toBeTruthy();
  });

  it("R2-4 one choice keeps one notice: its stored file is in the count of the refusal", async () => {
    vi.spyOn(attachmentService, "upload").mockResolvedValueOnce(ResponseQCAttachmentSchema.parse({ ...wireBaFile(), owner_version: 8 })).mockRejectedValueOnce(stale());
    const p = page(qualityHeld(7));
    await openMenu();
    fireEvent.click(uploadItem());
    fireEvent.change(screen.getByLabelText("File BA bertanda tangan"), { target: { files: [pdf(), new File(["%PDF"], "hal-2.pdf", { type: "application/pdf" })] } });
    p.read.mockRejectedValue(temporary());
    click("Unggah");
    expect(await screen.findByText(/^Data lot berubah\. 1 dari 2 file/)).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Muat Ulang" })).toBeTruthy();
    expect(screen.queryByText(/tersimpan\. Data terbaru gagal dimuat/)).toBeNull();
  });
});
