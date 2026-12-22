/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { Provider } from "jotai";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ResponseQCAttachmentSchema } from "@erp/shared/qc/attachment/attachment.schema";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";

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
import { ApiClientError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { setupQueryClient } from "../qc.render";
import { incomingWith, planFields, wireBaFile, wireCount, wireDecision, wireHold, wireLot } from "./decision.fixtures";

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
  return { store, read, client, readAgain: () => act(async () => {
    await client.refetchQueries({ queryKey: ["qc.incoming", "detail"] });
    // The observers hear of the answer in the next task.
    await new Promise((resolve) => setTimeout(resolve, 0));
  }) };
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

const UNKNOWN = "Status penyimpanan belum pasti";
const denied = (status: number) => new ApiClientError(status, "Access", { code: "NOT_FOUND" });
const stale = () => new ApiClientError(409, "Data lot berubah", { code: "STALE_VERSION" });

describe.each([
  {
    part: "Isi Berita Acara", dialogName: `Isi Berita Acara ${DECISION_BA}`, reopen: "Lihat Isi Berita Acara",
    spy: () => vi.spyOn(holdActionService, "updateDecisionTexts"), sendLabel: "Simpan", answer: () => qualityHeld(8, { hold_action: texts("Teks rahasia") }),
    openItem: `Isi ${DECISION_BA}`, shows: "Teks rahasia", locked: "QC_HOLD_ACTION_LOCKED", toast: "Isi Berita Acara tidak tersimpan.",
    enter: (dialog: ReturnType<typeof within>) => fireEvent.change(dialog.getByLabelText("Kesimpulan"), { target: { value: "Teks rahasia" } }),
    has: (dialog: ReturnType<typeof within>) => dialog.queryByDisplayValue("Teks rahasia"),
  },
  {
    part: "Unggah BA", dialogName: `Unggah BA ${DECISION_BA}`, reopen: "Lihat Unggahan BA",
    spy: () => vi.spyOn(attachmentService, "upload"), sendLabel: "Unggah", answer: () => ResponseQCAttachmentSchema.parse({ ...wireBaFile(), owner_version: 8 }),
    openItem: "Unggah BA", shows: "rahasia.pdf", locked: "QC_ATTACHMENT_LOCKED", toast: "BA tidak terunggah.",
    enter: (dialog: ReturnType<typeof within>) => fireEvent.change(dialog.getByLabelText("File BA bertanda tangan"), { target: { files: [new File(["%PDF"], "rahasia.pdf", { type: "application/pdf" })] } }),
    has: (dialog: ReturnType<typeof within>) => dialog.queryByText("rahasia.pdf"),
  },
])("F3 $part while the page hides its detail (FS12, L472)", ({ dialogName, reopen, spy, sendLabel, answer, openItem, shows, locked, toast, enter, has }) => {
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
    click("Tindak Lanjut Hold");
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
});
