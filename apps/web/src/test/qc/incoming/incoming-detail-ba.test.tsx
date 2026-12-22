/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { Provider } from "jotai";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";

const { printMock } = vi.hoisted(() => ({ printMock: vi.fn() }));
vi.mock("@/lib/utils/print-host", () => ({ printHtmlInHost: printMock }));
vi.mock("@tanstack/react-router", async (original) => ({
  ...await original<typeof import("@tanstack/react-router")>(),
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>, useNavigate: () => vi.fn(), useBlocker: () => ({ status: "idle" }),
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));

import { IncomingDetailPage } from "@/features/qc/incoming/components/incoming-detail";
import * as countService from "@/features/qc/incoming/incoming-count.service";
import * as decisionService from "@/features/qc/incoming/incoming-decision.service";
import * as holdActionService from "@/features/qc/incoming/incoming-hold-action.service";
import * as service from "@/features/qc/incoming/incoming.service";
import { ApiClientError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { setupQueryClient } from "../qc.render";
import { incomingWith, planFields, wireCount, wireDecision, wireHold, wireLot } from "./decision.fixtures";

// The Berita Acara of a HOLD on the whole Incoming page: the detail read of the page, its texts, its prints, and its upload.
const GRANTS = ["qc:incoming:read", "qc:incoming:decide", "qc:incoming:count", "qc:incoming:release","purchase:po:local:read", "purchase:po:local:receive"];
const DECISION_BA = "BAH-202612-00001";
const COUNT_BA = "BAK-202612-00001";
const SAVED = "Isi BA tersimpan. Data terbaru gagal dimuat.";
const temporary = () => new ApiClientError(503, "Unavailable");
type Fields = Record<string, unknown>;
const texts = (conclusion: string | null) => ({ root_cause: null, corrective_action: null, preventive_action: null, conclusion });

/** One lot on a quality HOLD or on a quantity HOLD. `hold` changes the HOLD, `lot` the lot. */
const qualityHeld = (version: number, hold: Fields = {}, lot: Fields = {}) =>
  incomingWith([wireLot("lot-hold", { version, quality_status: "HOLD", decisions: [{ ...wireHold(), ...hold }], sampling_plan: planFields, ...lot })]);
const countHeld = (version: number, hold: Fields = {}, lot: Fields = {}) =>
  incomingWith([wireLot("lot-hold", { version, counted_at: null, counts: [wireCount("c-1", { outcome: "HOLD", ba_number: COUNT_BA, ...hold })], sampling_plan: planFields, ...lot })]);

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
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
  render(<Provider store={store}><IncomingDetailPage slug="inc-1" /></Provider>, { wrapper });
  return { store, read, client, readAgain: () => act(() => client.refetchQueries({ queryKey: ["qc.incoming", "detail"] })) };
}
const lastPrint = async (): Promise<string> => {
  await waitFor(() => expect(printMock).toHaveBeenCalled());
  return printMock.mock.calls.at(-1)![0]();
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  printMock.mockReset();
});

describe.each([
  { check: "quality", number: DECISION_BA, held: qualityHeld, endpoint: "updateDecisionTexts", item: `Unduh BA ${DECISION_BA}`, follow: "Tindak Lanjut Hold" },
  { check: "quantity", number: COUNT_BA, held: countHeld, endpoint: "updateCountTexts", item: `Unduh BA Kuantitas ${COUNT_BA}`, follow: "Tindak Lanjut Hold" },
] as const)("F1 a saved text of a $check Hold: no BA prints before a fresh detail read (AC2, BR5)", ({ number, held, endpoint, item, follow }) => {
  const before = held(7, { hold_action: texts("Kesimpulan A") });
  const after = held(8, { hold_action: texts("Kesimpulan B") });
  const menuItem = () => screen.getByRole("menuitem", { name: item });
  const besideStep = () => screen.getByRole("button", { name: `Unduh BA ${number}` });

  /** Saves "Kesimpulan B" over A from "Dokumen". */
  async function save() {
    await openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: `Isi ${number}` }));
    const dialog = within(screen.getByRole("dialog", { name: `Isi Berita Acara ${number}` }));
    fireEvent.change(dialog.getByLabelText("Kesimpulan"), { target: { value: "Kesimpulan B" } });
    fireEvent.click(dialog.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  }
  /** Tries every BA print of the page. */
  async function expectBlocked() {
    expect(disabled(besideStep())).toBe(true);
    fireEvent.click(besideStep());
    await openMenu();
    expect(disabled(menuItem())).toBe(true);
    fireEvent.click(menuItem());
    await closeMenu();
    click(follow);
    const print = within(screen.getByRole("dialog", { name: "Tindak Lanjut Hold" })).getByRole("button", { name: "Unduh BA" });
    expect(disabled(print)).toBe(true);
    fireEvent.click(print);
    expect(printMock).not.toHaveBeenCalled();
    return print;
  }

  it("a delayed read holds each print, and the fresh detail prints the saved text", async () => {
    vi.spyOn(holdActionService, endpoint).mockResolvedValue(after);
    const p = page(before);
    await screen.findByRole("button", { name: "Dokumen LOT-HOLD" });
    const late = Promise.withResolvers<ResponseQCIncomingDTO>();
    p.read.mockReturnValueOnce(late.promise);
    await save();
    expect(p.store.get(notificationAtom)?.title).toBe(`Isi BA ${number} tersimpan`);
    const print = await expectBlocked();

    await act(async () => late.resolve(after));
    await waitFor(() => expect(disabled(print)).toBe(false));
    fireEvent.click(print);
    const html = await lastPrint();
    expect(html).toContain("Kesimpulan B");
    expect(html).not.toContain("Kesimpulan A");
  });

  it("a failed read holds each print, the save stays a success, and Muat Ulang reads without a second save", async () => {
    const send = vi.spyOn(holdActionService, endpoint).mockResolvedValue(after);
    const p = page(before);
    await screen.findByRole("button", { name: "Dokumen LOT-HOLD" });
    p.read.mockRejectedValueOnce(temporary());
    await save();
    expect(await screen.findByText(SAVED)).toBeTruthy();
    const print = await expectBlocked();

    p.read.mockResolvedValue(after);
    fireEvent.click(within(screen.getByRole("dialog", { name: "Tindak Lanjut Hold" })).getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect(disabled(print)).toBe(false));
    expect(screen.queryByText(SAVED)).toBeNull();
    fireEvent.click(print);
    expect(await lastPrint()).toContain("Kesimpulan B");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("a read that still answers the version before the save does not open the prints", async () => {
    vi.spyOn(holdActionService, endpoint).mockResolvedValue(after);
    const p = page(before);
    await screen.findByRole("button", { name: "Dokumen LOT-HOLD" });
    await save();
    await waitFor(() => expect(p.read).toHaveBeenCalledTimes(2));
    await expectBlocked();
  });
});

const RECEIPT_CORRECTION = {
  corrections: [{ slug: "k-1", kind: "RECEIVE", source_event_slug: "lot-hold", reason: "Salah", occurred_on: "2026-12-16", created_by: "qc@example.com", created_at: "2026-12-16T03:00:00.000Z" }],
};
const CANCELLED = 'aria-hidden="true">DIBATALKAN<';

describe("F2 the BA part of an open follow-up reads its Hold from the present detail (BR8, AC10)", () => {
  const followUp = () => within(screen.getByRole("dialog", { name: "Tindak Lanjut Hold" }));
  const openFollowUp = async () => fireEvent.click(await screen.findByRole("button", { name: "Tindak Lanjut Hold" }));
  const expectReadOnly = (scope: ReturnType<typeof followUp>) => {
    for (const name of ["Isi Berita Acara", "Unggah BA", /^Hapus /]) expect(scope.queryByRole("button", { name })).toBeNull();
  };

  it.each([
    ["the Hold", { reversed: true }, { quality_status: null }],
    ["the receipt", {}, RECEIPT_CORRECTION],
  ])("a correction of %s ends the changes and prints DIBATALKAN with the present texts, and the entries stay", async (_case, hold, lot) => {
    const p = page(qualityHeld(7, { hold_action: texts("Kesimpulan A") }));
    await openFollowUp();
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
    await openFollowUp();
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
    await openFollowUp();
    expect(followUp().getByRole("button", { name: "Unggah BA" })).toBeTruthy();
    p.read.mockResolvedValue(countHeld(8, { reversed: true }));
    await p.readAgain();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Tindak Lanjut Hold" })).toBeNull());
    expect(within(screen.getByRole("dialog")).queryByRole("button", { name: /BA$/ })).toBeNull();
  });

  it("DS-M07 the follow-up of a quantity Hold that an unknown save keeps open takes no upload after a receipt correction", async () => {
    vi.spyOn(countService, "count").mockRejectedValue(new TypeError("Lost"));
    const p = page(countHeld(7));
    await openFollowUp();
    fireEvent.change(followUp().getByRole("textbox", { name: /^Alasan release/ }), { target: { value: "Disetujui pembeli" } });
    fireEvent.click(followUp().getByRole("button", { name: "Release" }));
    await followUp().findByText("Status penyimpanan belum pasti");
    p.read.mockResolvedValue(countHeld(8, {}, RECEIPT_CORRECTION));
    await p.readAgain();
    await waitFor(() => expect(followUp().queryByRole("button", { name: "Unggah BA" })).toBeNull());
    expectReadOnly(followUp());
    fireEvent.click(followUp().getByRole("button", { name: "Unduh BA" }));
    expect(await lastPrint()).toContain(CANCELLED);
  });
});
