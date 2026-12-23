/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { Provider } from "jotai";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The Berita Acara of a HOLD with a full inspection on the real Incoming page: its prints and its texts (docs/modules/qc/form-templates
// BR5-BR8; full-inspection BR5, BR10, BR12). Only the services are fakes.

const { printMock } = vi.hoisted(() => ({ printMock: vi.fn() }));
vi.mock("@/lib/utils/print-host", () => ({ printHtmlInHost: printMock }));
vi.mock("@tanstack/react-router", async (original) => ({
  ...await original<typeof import("@tanstack/react-router")>(),
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>, useNavigate: () => vi.fn(), useBlocker: () => ({ status: "idle" }),
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
vi.mock("@/features/qc/incoming/defect-photo-copy", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/defect-photo-copy")>(), copyDefectPhoto: async (file: File) => file,
}));
// jsdom has no IndexedDB, so a map stands in for the entries that stay on the device.
const drafts = new Map<string, object>();
vi.mock("@/lib/draft-store", () => ({
  readDraft: async (key: string, parse: (value: unknown) => object | null) => ({ available: true, value: drafts.has(key) ? parse(structuredClone(drafts.get(key))) : null }),
  writeDraft: async (key: string, value: object) => { drafts.set(key, structuredClone(value)); return true; },
  removeDraft: async (key: string) => { drafts.delete(key); return true; },
}));

import { IncomingDetailPage } from "@/features/qc/incoming/components/incoming-detail";
import * as countService from "@/features/qc/incoming/incoming-count.service";
import * as decisionService from "@/features/qc/incoming/incoming-decision.service";
import * as holdActionService from "@/features/qc/incoming/incoming-hold-action.service";
import * as service from "@/features/qc/incoming/incoming.service";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { draftRead } from "../draft-read";
import { setupQueryClient } from "../qc.render";
import { incomingWith, planFields, wireCount, wireDecision, wireHold, wireLot } from "./decision.fixtures";
import { fillDefect, pick, type, typeTotal } from "./decision.render";

type Wire = Record<string, unknown>;
const GRANTS = ["qc:incoming:read", "qc:incoming:decide", "qc:incoming:count", "qc:incoming:release", "purchase:po:local:read", "purchase:po:local:receive"];
const WITHOUT = "Putuskan tanpa hasil";
const FOLLOW = "Tindak Lanjut Hold";
const texts = (conclusion: string) => ({ root_cause: null, corrective_action: null, preventive_action: null, conclusion });
const order = { at_check: true, reason: null, created_by: "qc@example.com", created_at: "2026-12-16T03:00:00.000Z" };
const packing_lines = [{ box_content_qty: 25, box_count: 40 }];

const quality = (slug: string, hold: Wire = {}, rest: Wire[] = [], fields: Wire = {}) =>
  wireLot(slug, { version: 3, quality_status: "HOLD", decisions: [{ ...wireHold(), slug: `hold-${slug}`, ba_number: `KUA-${slug}`, ...hold }, ...rest], ...fields });
const quantity = (slug: string, hold: Wire = {}, rest: Wire[] = [], fields: Wire = {}) =>
  wireLot(slug, { version: 3, counted_at: null, packing_lines, counts: [wireCount(`hold-${slug}`, { outcome: "HOLD", ba_number: `KTS-${slug}`, ...hold }), ...rest], ...fields });

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const dialog = (name: string | RegExp) => within(screen.getByRole("dialog", { name }));
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
const openMenu = async (lot = "LOT-A") => {
  fireEvent.keyDown(await screen.findByRole("button", { name: `Dokumen ${lot}` }), { key: "Enter" });
  return screen.getAllByRole("menuitem").map((item) => item.textContent!.trim());
};
const choose = (name: string) => fireEvent.click(screen.getByRole("menuitem", { name }));
/** The buttons of a step name the lot in their description, so the first one belongs to the first lot. */
const start = async (name: string) => { fireEvent.click(screen.getAllByRole("button", { name })[0]!); await draftRead(); };

async function page(lots: Wire[]) {
  const { wrapper } = setupQueryClient();
  const read = vi.spyOn(service, "detail").mockResolvedValue(incomingWith(lots));
  render(<Provider store={signInWith(GRANTS)}><IncomingDetailPage slug="inc-1" /></Provider>, { wrapper });
  await screen.findByRole("heading", { name: "QCI-2026-0001" });
  return read;
}
const lastPrint = async (): Promise<string> => {
  await waitFor(() => expect(printMock).toHaveBeenCalled());
  return printMock.mock.results.at(-1)!.value;
};

beforeEach(() => {
  drafts.clear();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
  printMock.mockImplementation((load: () => Promise<string>) => load());
  vi.spyOn(decisionService, "decisionPhotoLinks").mockResolvedValue({ photos: [{ slug: "photo-1", url: "https://files.example.com/photo-1.jpg", expires_at: new Date() }] });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); printMock.mockReset(); });

const QUALITY = {
  check: "Sortir 100%", waits: "Menunggu sortir", result: "Hasil Sortir 100%", ba: "KUA-lot-a", print: "Unduh BA KUA-lot-a", upload: "Unggah BA", held: quality,
  done: (hold: Wire = {}) => quality("lot-a", { full_inspection: order, ...hold }, [wireDecision("qcd-2", { result: "RELEASED", checked_qty: 991, sample_decision_slug: "hold-lot-a", sampling_plan: planFields })], { quality_status: null }),
  fresh: wireLot("lot-c", { version: 2 }),
  saveTexts: () => vi.spyOn(holdActionService, "updateDecisionTexts"), saveCheck: () => vi.spyOn(decisionService, "decide"),
  fillResult: async () => { type(/^Jumlah diperiksa/, "991"); typeTotal("0"); },
  fillRelease: async () => { pick("Release"); type(/^Alasan release/, "Disetujui pembeli"); },
  release: "Simpan", step: "Cek Kualitas",
  /** Cek Kualitas shows changed data only after this button. */
  shows: "Tampilkan Rencana Terbaru" as string | undefined,
  fillChoice: async () => { typeTotal("9"); await fillDefect(1, "9", "Tutup bocor", "tutup.jpg"); pick("Sortir 100%"); },
};
const QUANTITY: typeof QUALITY = {
  check: "Hitung 100%", waits: "Menunggu hitung 100%", result: "Hasil Hitung 100%", ba: "KTS-lot-a", print: "Unduh BA Kuantitas KTS-lot-a", upload: "Unggah BA Kuantitas", held: quantity,
  done: (hold: Wire = {}) => quantity("lot-a", { full_inspection: order, ...hold }, [wireCount("c-2", { full_count: true, opened_box_count: 40 })], { counted_at: "2026-12-16T04:00:00.000Z" }),
  fresh: wireLot("lot-c", { version: 2, counted_at: null, packing_lines }),
  saveTexts: () => vi.spyOn(holdActionService, "updateCountTexts"), saveCheck: () => vi.spyOn(countService, "count") as never, // reason: one mock type for both services
  fillResult: async () => undefined,
  fillRelease: async () => { type(/^Alasan release/, "Disetujui pembeli"); },
  release: "Release", step: "Cek Kuantitas", shows: undefined,
  fillChoice: async () => {
    const row = within(screen.getByRole("group", { name: "Issue 1" }));
    fireEvent.change(row.getByRole("textbox", { name: /^Jumlah Box/ }), { target: { value: "1" } });
    fireEvent.change(row.getByRole("textbox", { name: /per Box$/ }), { target: { value: "2" } });
    pick("Hitung 100%");
  },
};

describe.each([QUALITY, QUANTITY])("the BA of a Hold with $check (form-templates BR5-BR8)", (kind) => {
  const { ba, held, waits, done } = kind;
  const waiting = (hold: Wire = {}) => held("lot-a", { full_inspection: order, ...hold });
  const typed = async (value: string) => {
    fireEvent.change(dialog(`Isi Berita Acara ${ba}`).getByLabelText("Kesimpulan"), { target: { value } });
    fireEvent.click(dialog(`Isi Berita Acara ${ba}`).getByRole("button", { name: "Simpan" }));
  };
  const PRINTS = {
    "beside the step": async () => click(`Unduh BA ${ba}`),
    "in Dokumen": async () => { await openMenu(); choose(kind.print); },
    "in the follow-up": async () => { await start("Isi Hasil"); click(WITHOUT); fireEvent.click(dialog(FOLLOW).getByRole("button", { name: "Unduh BA" })); },
  };

  it.each(Object.keys(PRINTS) as (keyof typeof PRINTS)[])("BR12 while the result waits, the print %s reads in its click: the new texts and the action", async (place) => {
    const read = await page([waiting({ hold_action: texts("Kesimpulan A") })]);
    expect(screen.getByText(waits)).toBeTruthy();
    read.mockResolvedValue(incomingWith([waiting({ hold_action: texts("Kesimpulan B") })]));
    await PRINTS[place]();
    const html = await lastPrint();
    expect(html).toContain("Kesimpulan B");
    expect(html).not.toContain("Kesimpulan A");
    expect(html).toContain(`<span class="block-label">Tindakan Perbaikan</span><span class="block-text">${kind.check}</span>`);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("while the result waits, Dokumen saves the texts and uploads the signed BA", async () => {
    const save = kind.saveTexts().mockResolvedValue(incomingWith([waiting()]));
    await page([waiting()]);
    expect(await openMenu()).toEqual(expect.arrayContaining([`Isi ${ba}`, kind.upload]));
    choose(kind.upload);
    expect(dialog(`Unggah BA ${ba}`).getByLabelText("File BA bertanda tangan")).toBeTruthy();
    fireEvent.click(dialog(`Unggah BA ${ba}`).getByRole("button", { name: "Batal" }));
    await closed();
    await openMenu();
    choose(`Isi ${ba}`);
    await typed("Barang disortir");
    await closed();
    expect(save.mock.calls[0]!.slice(0, 3)).toEqual(["inc-1", "hold-lot-a", expect.objectContaining({ conclusion: "Barang disortir", expected_lot_version: 3 })]);
  });

  it("the follow-up without a result has the texts and the upload too", async () => {
    await page([waiting()]);
    await start("Isi Hasil");
    click(WITHOUT);
    const follow = dialog(FOLLOW);
    for (const name of ["Isi Berita Acara", "Unduh BA", "Unggah BA"]) expect(follow.getByRole("button", { name })).toBeTruthy();
  });

  it("after the result the texts still change and the BA still prints, and no file is added to the ended Hold", async () => {
    const save = kind.saveTexts().mockResolvedValue(incomingWith([done()]));
    await page([done()]);
    const items = await openMenu();
    expect(items).toEqual(expect.arrayContaining([kind.print, `Isi ${ba}`]));
    expect(items).not.toContain(kind.upload);
    choose(`Isi ${ba}`);
    await typed("Barang disortir");
    await closed();
    expect(save).toHaveBeenCalledTimes(1);
    await openMenu();
    choose(kind.print);
    expect(await lastPrint()).toContain(kind.check);
  });
});
