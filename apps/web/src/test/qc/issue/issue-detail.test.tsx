/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "jotai";
import type { ReactNode } from "react";

vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: ReactNode }) => <a>{children}</a> }));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
// The real hooks of use.issue run over a mocked service, so the page owns the attempt as in the app (FS12, L472).
vi.mock("@/features/qc/issue/issue.service", () => ({
  list: vi.fn(), detail: vi.fn(), create: vi.fn(), recordReturn: vi.fn(), settle: vi.fn(), reverse: vi.fn(), reverseReturn: vi.fn(), reverseSettlement: vi.fn(),
}));
vi.mock("@/features/qc/attachment/components", () => ({ AttachmentList: () => null, AttachmentUploadDialog: () => null }));

import { ResponseQCIssueSchema, type ResponseQCIssueDTO } from "@erp/shared/qc/issue/issue.schema";
import { IssueDetailPage } from "@/features/qc/issue/components/issue-detail";
import * as issueService from "@/features/qc/issue/issue.service";
import { ApiClientError } from "@/lib/api";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { wireIssue } from "../qc.fixtures";
import { leaveUnknown, setupQueryClient, stayUnknown } from "../qc.render";

const detail = vi.mocked(issueService.detail);
const reverse = vi.mocked(issueService.reverse);

const renderPage = (permissions: string[] = ["qc:issue:read"]) =>
  render(<Provider store={signInWith(permissions)}><IssueDetailPage slug="iss-1" /></Provider>, { wrapper: setupQueryClient().wrapper });

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("IssueDetailPage correction history", () => {
  it("labels issue corrections in Indonesian", async () => {
    detail.mockResolvedValue(ResponseQCIssueSchema.parse({
      ...wireIssue,
      corrections: (["ISSUE", "RETURN", "SETTLEMENT"] as const).map((kind) => ({
        slug: `correction-${kind}`, kind, source_event_slug: null, reason: "Perbaikan data", occurred_on: "2026-10-17", created_by: "qc@example.com",
        created_at: "2026-10-17T10:00:00.000Z",
      })),
      timeline: [],
      attachments: [],
    }));
    renderPage();

    await screen.findAllByText(/Perbaikan data/);
    const history = screen.getAllByText((_, node) => node?.textContent?.includes("Perbaikan data") ?? false).map((entry) => entry.textContent).join(" ");
    expect(history).toContain("Koreksi pengeluaran");
    expect(history).toContain("Koreksi pengembalian");
    expect(history).toContain("Koreksi penyelesaian");
    expect(history).not.toContain("Koreksi ISSUE");
    expect(history).not.toContain("Koreksi RETURN");
    expect(history).not.toContain("Koreksi SETTLEMENT");
  });
});

// The lot of a Goods Issue names the SJ number with the mark of an internal one (final-decision BR67, AC95).
describe("IssueDetailPage internal SJ number (AC95)", () => {
  const issueWithSj = (lot: Record<string, unknown>) => ResponseQCIssueSchema.parse({
    ...wireIssue, timeline: [], attachments: [], items: [{ ...wireIssue.items[0]!, lot: { ...wireIssue.items[0]!.lot, ...lot } }],
  });

  it("AC95 SJ-2612-IMP-005 shows with Nomor internal", async () => {
    detail.mockResolvedValue(issueWithSj({ delivery_note_number: "SJ-2612-IMP-005", delivery_note_number_internal: true }));
    renderPage();
    const line = within((await screen.findByText(/SJ SJ-2612-IMP-005/)).parentElement!);
    expect(line.getByText("Nomor internal")).toBeTruthy();
  });

  it("AC95 SJ-01 and a replaced number show without the mark", async () => {
    detail.mockResolvedValue(issueWithSj({ delivery_note_number: "SJ-01", delivery_note_number_internal: false }));
    const view = renderPage();
    expect(within((await screen.findByText(/SJ SJ-01/)).parentElement!).queryByText("Nomor internal")).toBeNull();
    view.unmount();

    detail.mockResolvedValue(issueWithSj({ delivery_note_number: "SJ/XII/778", delivery_note_number_internal: false }));
    renderPage();
    expect(within((await screen.findByText(/SJ SJ\/XII\/778/)).parentElement!).queryByText("Nomor internal")).toBeNull();
  });
});

describe("IssueDetailPage purpose and condition", () => {
  it("shows Prodev, and Belum diputuskan for an undecided source (lot-inspection AC64, BR50)", async () => {
    detail.mockResolvedValue(ResponseQCIssueSchema.parse({
      ...wireIssue, purpose: "PRODEV", items: wireIssue.items.map((item) => ({ ...item, source_condition: "HOLD" })), corrections: [], timeline: [], attachments: [],
    }));
    renderPage();

    expect(await screen.findByText("Pinjaman · Prodev")).toBeTruthy();
    expect(screen.getByRole("cell", { name: "Belum diputuskan" })).toBeTruthy();
    expect(screen.queryByText(/HOLD/)).toBeNull();
  });
});

// special-test AC25 and AC42: lot L1 of 1.000 Pcs; the destructive "Uji Bocor" posted 13 Pcs as one CONSUMPTION Goods Issue of purpose SAMPLING.
// Before the final decision of L1 the reversal returns the 13 Pcs (L1 shows 1.000 undecided again); after it the reversal is refused.
const REASON = "Uji diulang dengan sampel baru";
const specialIssue = (fields: Record<string, unknown> = {}) => ResponseQCIssueSchema.parse({
  ...wireIssue,
  issue_number: "QCG-202612-00013",
  type: "CONSUMPTION",
  purpose: "SAMPLING",
  due_date: null,
  version: 1,
  summary: { issued_qty: 13, returned_qty: 0, settled_qty: 0, outstanding_qty: 0, item_count: 1 },
  items: [{
    ...wireIssue.items[0]!, source_condition: "HOLD", issued_qty: 13, returned_qty: 0, settled_qty: 0, outstanding_qty: 0,
    lot: { ...wireIssue.items[0]!.lot, lot_code: "L1", unit: { ...wireIssue.items[0]!.lot.unit, name: "Pcs" }, item_unit: { ...wireIssue.items[0]!.lot.item_unit, name: "Pcs" } },
  }],
  lot_code: "L1",
  special_test: { name: "Uji Bocor" },
  reversal_blocked: null,
  corrections: [],
  timeline: [],
  attachments: [],
  ...fields,
});
const reversed = () => specialIssue({ status: "REVERSED", version: 2, reversed_by: "kepala.qc@example.com", reversed_at: "2026-12-21T04:00:00.000Z", reverse_reason: REASON });
const UNCERTAIN = "Status penyimpanan belum pasti";
const REVERSER = ["qc:issue:read", "qc:issue:reverse"];
const BALIK = "Balik Pengeluaran";

const pageButton = () => screen.getByText(BALIK, { selector: "button" }) as HTMLButtonElement;
const reasonDialog = () => within(screen.getByRole("alertdialog", { name: BALIK }));
const reasonField = () => reasonDialog().getByRole<HTMLTextAreaElement>("textbox");
const readOnly = () => reasonField().closest("fieldset")?.disabled;

async function sendReversal() {
  renderPage(REVERSER);
  fireEvent.click(await screen.findByRole("button", { name: BALIK }));
  fireEvent.change(reasonField(), { target: { value: REASON } });
  fireEvent.click(reasonDialog().getByRole("button", { name: BALIK }));
}

describe("special-test Goods Issue detail: Balik (AC42, N9, DS-M07)", () => {
  it("names the special test of the Goods Issue, and Balik is on while the lot is undecided", async () => {
    detail.mockResolvedValue(specialIssue());
    renderPage(REVERSER);
    expect(await screen.findByText("Uji khusus merusak: Uji Bocor")).toBeTruthy();
    expect(pageButton().disabled).toBe(false);
    expect(screen.queryByText("Lot sudah diputuskan")).toBeNull();
  });

  it("permission matrix: a reader without qc:issue:reverse sees the special test but no Balik", async () => {
    detail.mockResolvedValue(specialIssue());
    renderPage(["qc:issue:read"]);
    expect(await screen.findByText("Uji khusus merusak: Uji Bocor")).toBeTruthy();
    expect(screen.queryByText(BALIK, { selector: "button" })).toBeNull();
  });

  it("AC42 FE: Balik is off with Lot sudah diputuskan when the final decision of the lot is saved (reversal_blocked LOT_DECIDED)", async () => {
    detail.mockResolvedValue(specialIssue({ reversal_blocked: "LOT_DECIDED" }));
    renderPage(REVERSER);
    expect(await screen.findByText("Lot sudah diputuskan")).toBeTruthy();
    expect(pageButton().disabled).toBe(true);
    expect(pageButton().getAttribute("aria-describedby")).toBe(screen.getByText("Lot sudah diputuskan").id);
  });

  // full-inspection A5: the server gives one value, and LOT_DECIDED goes first.
  const SORTED = "Lot sudah disortir. Koreksi hasil sortir dulu.";
  it("full-inspection AC23 Balik is off with its text while a sort result is active (reversal_blocked LOT_SORTED)", async () => {
    detail.mockResolvedValue(specialIssue({ reversal_blocked: "LOT_SORTED" }));
    renderPage(REVERSER);
    const hint = await screen.findByText(SORTED);
    expect(screen.queryByText("Lot sudah diputuskan")).toBeNull();
    expect(pageButton().disabled).toBe(true);
    expect(pageButton().getAttribute("aria-describedby")).toBe(hint.id);
  });

  it("full-inspection AC23 a sort result that lands before the reversal refuses it, and the open dialog and the page follow", async () => {
    detail.mockResolvedValue(specialIssue());
    reverse.mockImplementationOnce(async () => {
      detail.mockResolvedValue(specialIssue({ reversal_blocked: "LOT_SORTED" }));
      throw new ApiClientError(409, SORTED, { code: "QC_LOT_SORTED" });
    });
    await sendReversal();
    await reasonDialog().findAllByText(SORTED);
    expect(reasonField().value).toBe(REASON);
    await waitFor(() => expect(reasonDialog().getByRole<HTMLButtonElement>("button", { name: BALIK }).disabled).toBe(true));
    fireEvent.click(reasonDialog().getByRole("button", { name: "Batal" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog", { name: BALIK })).toBeNull());
    expect(screen.getByText(SORTED)).toBeTruthy();
    expect(pageButton().disabled).toBe(true);
  });

  it("full-inspection AC23 a lost answer that the resend answers with QC_LOT_SORTED unlocks the reason and shows the text", async () => {
    detail.mockResolvedValue(specialIssue());
    reverse.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockRejectedValueOnce(new ApiClientError(409, SORTED, { code: "QC_LOT_SORTED" }));
    await sendReversal();
    await reasonDialog().findByText(UNCERTAIN);
    fireEvent.click(reasonDialog().getByRole("button", { name: "Kirim Ulang" }));
    expect(await reasonDialog().findByText(SORTED)).toBeTruthy();
    expect(reasonDialog().queryByText(UNCERTAIN)).toBeNull();
    expect(readOnly()).toBe(false);
  });

  it("a lost answer keeps the reason read-only, a reopen does not reset it, and Kirim Ulang sends the same body and key", async () => {
    detail.mockResolvedValue(specialIssue());
    reverse.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await sendReversal();
    expect(await reasonDialog().findByText(UNCERTAIN)).toBeTruthy();
    expect(reasonField().value).toBe(REASON);
    expect(readOnly()).toBe(true);
    expect(reasonDialog().queryByRole("button", { name: BALIK })).toBeNull();

    fireEvent.keyDown(screen.getByRole("alertdialog", { name: BALIK }), { key: "Escape" });
    await stayUnknown();
    fireEvent.click(reasonDialog().getByRole("button", { name: "Tutup" }));
    await leaveUnknown();
    await waitFor(() => expect(screen.queryByRole("alertdialog", { name: BALIK })).toBeNull());
    expect(screen.getByText(UNCERTAIN)).toBeTruthy();
    expect(pageButton().disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Lihat Pembalikan" }));
    expect(reasonField().value).toBe(REASON);
    expect(readOnly()).toBe(true);
    reverse.mockResolvedValueOnce(reversed());
    detail.mockResolvedValue(reversed());
    fireEvent.click(reasonDialog().getByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog", { name: BALIK })).toBeNull());
    expect(reverse.mock.calls[1]!.slice(0, 2)).toEqual(reverse.mock.calls[0]!.slice(0, 2));
    expect(reverse.mock.calls[0]!.slice(0, 2)).toEqual(["iss-1", { expected_version: 1, reason: REASON, idempotency_key: expect.any(String) }]);
    await waitFor(() => expect(screen.queryByText(UNCERTAIN)).toBeNull());
    expect(await screen.findByText(new RegExp(`: ${REASON}$`))).toBeTruthy();
  });

  it("a definite refusal of the resend unlocks the reason, shows its message, and reloads the detail, so Balik follows reversal_blocked", async () => {
    detail.mockResolvedValue(specialIssue());
    reverse.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await sendReversal();
    await reasonDialog().findByText(UNCERTAIN);
    const reads = detail.mock.calls.length;

    detail.mockResolvedValue(specialIssue({ reversal_blocked: "LOT_DECIDED" }));
    // api.md: the server refuses the reversal of a decided lot with 409.
    reverse.mockRejectedValueOnce(new ApiClientError(409, "Lot sampel uji khusus sudah diputuskan", { code: "QC_SPECIAL_SAMPLE_LOT_DECIDED" }));
    fireEvent.click(reasonDialog().getByRole("button", { name: "Kirim Ulang" }));
    expect(await reasonDialog().findByText("Lot sampel uji khusus sudah diputuskan")).toBeTruthy();
    expect(readOnly()).toBe(false);
    expect(reasonDialog().queryByText(UNCERTAIN)).toBeNull();
    expect(reasonDialog().getByRole("button", { name: BALIK })).toBeTruthy();
    await waitFor(() => expect(detail.mock.calls.length).toBeGreaterThan(reads));
    // F6: the open dialog follows the reload too.
    await waitFor(() => expect(reasonDialog().getByRole<HTMLButtonElement>("button", { name: BALIK }).disabled).toBe(true));

    fireEvent.click(reasonDialog().getByRole("button", { name: "Batal" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog", { name: BALIK })).toBeNull());
    expect(screen.queryByText(UNCERTAIN)).toBeNull();
    expect(await screen.findByText("Lot sudah diputuskan")).toBeTruthy();
    expect(pageButton().disabled).toBe(true);
  });

  it("a refusal of the first send stays in the dialog with its message, and the form stays open to edit", async () => {
    detail.mockResolvedValue(specialIssue());
    reverse.mockRejectedValueOnce(new ApiClientError(409, "Data sudah berubah. Muat ulang.", { code: "STALE_VERSION" }));
    await sendReversal();
    expect(await reasonDialog().findByText("Data sudah berubah. Muat ulang.")).toBeTruthy();
    expect(readOnly()).toBe(false);
    expect(reasonField().value).toBe(REASON);
    expect(reasonDialog().queryByText(UNCERTAIN)).toBeNull();
  });

  it("a stored reversal whose page read fails closes the dialog and shows the success notice with Muat Ulang", async () => {
    detail.mockResolvedValueOnce(specialIssue()).mockRejectedValueOnce(new ApiClientError(503, "x")).mockResolvedValue(reversed());
    reverse.mockResolvedValueOnce(reversed());
    await sendReversal();
    expect(await screen.findByText("Pembalikan tersimpan. Data terbaru gagal dimuat.")).toBeTruthy();
    expect(screen.queryByRole("alertdialog", { name: BALIK })).toBeNull();
    expect(screen.queryByText(UNCERTAIN)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect(screen.queryByText(/Data terbaru gagal dimuat/)).toBeNull());
    expect(await screen.findByText(new RegExp(`: ${REASON}$`))).toBeTruthy();
    expect(reverse).toHaveBeenCalledTimes(1);
  });

  it("closing the dialog during a pending send keeps the attempt: its lost answer shows on the page, and the reopened dialog holds the reason", async () => {
    detail.mockResolvedValue(specialIssue());
    let loseAnswer: (error: unknown) => void = () => undefined;
    reverse.mockImplementationOnce(() => new Promise((_, reject) => { loseAnswer = reject; }));
    await sendReversal();
    await waitFor(() => expect(reverse).toHaveBeenCalledTimes(1));
    fireEvent.keyDown(screen.getByRole("alertdialog", { name: BALIK }), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("alertdialog", { name: BALIK })).toBeNull());

    loseAnswer(new TypeError("Failed to fetch"));
    expect(await screen.findByText(UNCERTAIN)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Lihat Pembalikan" }));
    expect(reasonField().value).toBe(REASON);
    expect(readOnly()).toBe(true);
    expect(reasonDialog().getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
  });
});

// CODE review fe r1: the refusals and the lock of Balik while its dialog is closed, the eligibility of a fresh send, the key of a fresh open.
const LOT_DECIDED_MESSAGE = "Lot sampel uji khusus sudah diputuskan";
const lotDecided = () => new ApiClientError(409, LOT_DECIDED_MESSAGE, { code: "QC_SPECIAL_SAMPLE_LOT_DECIDED" });
/** The next reversal waits for its answer, which `reject` gives. */
function holdReverse() {
  const answer = { reject: (_: unknown) => undefined as void };
  reverse.mockImplementationOnce(() => new Promise((_, reject) => { answer.reject = reject; }));
  return answer;
}
const closeWithEscape = async () => {
  fireEvent.keyDown(screen.getByRole("alertdialog", { name: BALIK }), { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("alertdialog", { name: BALIK })).toBeNull());
};
/** The detail reads settle: exactly `count` reads after `before`, also a moment later. */
async function readsSettle(before: number, count: number) {
  await waitFor(() => expect(detail.mock.calls.length).toBe(before + count));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(detail.mock.calls.length).toBe(before + count);
}
const loanIssue = () => ResponseQCIssueSchema.parse({ ...wireIssue, corrections: [], timeline: [], attachments: [] });

describe("Balik with its dialog closed and a fresh open (CODE review fe r1)", () => {
  it("F4 a 409 refusal of the first send after a close shows on the page, reloads the detail once, and Balik follows reversal_blocked", async () => {
    detail.mockResolvedValue(specialIssue());
    const answer = holdReverse();
    await sendReversal();
    await waitFor(() => expect(reverse).toHaveBeenCalledTimes(1));
    await closeWithEscape();
    const reads = detail.mock.calls.length;

    detail.mockResolvedValue(specialIssue({ reversal_blocked: "LOT_DECIDED" }));
    answer.reject(lotDecided());
    expect(await screen.findByText(LOT_DECIDED_MESSAGE)).toBeTruthy();
    expect(await screen.findByText("Lot sudah diputuskan")).toBeTruthy();
    expect(pageButton().disabled).toBe(true);
    expect(screen.queryByText(UNCERTAIN)).toBeNull();
    await readsSettle(reads, 1);
  });

  it("F4 a 409 refusal of a resend after a close ends the unknown save on the page, shows its message, and reloads the detail once", async () => {
    detail.mockResolvedValue(specialIssue());
    reverse.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await sendReversal();
    await reasonDialog().findByText(UNCERTAIN);
    const answer = holdReverse();
    fireEvent.click(reasonDialog().getByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(reverse).toHaveBeenCalledTimes(2));
    fireEvent.click(reasonDialog().getByRole("button", { name: "Tutup" }));
    await leaveUnknown();
    await waitFor(() => expect(screen.queryByRole("alertdialog", { name: BALIK })).toBeNull());
    const reads = detail.mock.calls.length;

    detail.mockResolvedValue(specialIssue({ reversal_blocked: "LOT_DECIDED" }));
    answer.reject(lotDecided());
    expect(await screen.findByText(LOT_DECIDED_MESSAGE)).toBeTruthy();
    await waitFor(() => expect(screen.queryByText(UNCERTAIN)).toBeNull());
    expect(await screen.findByText("Lot sudah diputuskan")).toBeTruthy();
    expect(pageButton().disabled).toBe(true);
    await readsSettle(reads, 1);
  });

  it("F5 a reversal that runs or has an unknown answer locks Tambah Lampiran and Catat Pengembalian; Lihat Pembalikan stays", async () => {
    detail.mockResolvedValue(loanIssue());
    const answer = holdReverse();
    renderPage([...REVERSER, "qc:issue:write", "qc:issue:return"]);
    fireEvent.click(await screen.findByRole("button", { name: BALIK }));
    fireEvent.change(reasonField(), { target: { value: REASON } });
    fireEvent.click(reasonDialog().getByRole("button", { name: BALIK }));
    await waitFor(() => expect(reverse).toHaveBeenCalledTimes(1));
    await closeWithEscape();
    const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
    expect(button("Tambah Lampiran").disabled).toBe(true);
    expect(button("Catat Pengembalian").disabled).toBe(true);

    answer.reject(new TypeError("Failed to fetch"));
    expect(await screen.findByText(UNCERTAIN)).toBeTruthy();
    expect(button("Tambah Lampiran").disabled).toBe(true);
    expect(button("Catat Pengembalian").disabled).toBe(true);
    expect(button("Lihat Pembalikan").disabled).toBe(false);
  });

  it("F6 a 409 refusal while the dialog is open turns its Balik off once the reload shows the lot decided", async () => {
    detail.mockResolvedValue(specialIssue());
    reverse.mockImplementationOnce(async () => {
      detail.mockResolvedValue(specialIssue({ reversal_blocked: "LOT_DECIDED" }));
      throw lotDecided();
    });
    await sendReversal();
    expect(await reasonDialog().findByText(LOT_DECIDED_MESSAGE)).toBeTruthy();
    const dialogButton = () => reasonDialog().getByRole<HTMLButtonElement>("button", { name: BALIK });
    await waitFor(() => expect(dialogButton().disabled).toBe(true));
    expect(reasonDialog().getByText("Lot sudah diputuskan")).toBeTruthy();
    fireEvent.submit(reasonField().closest("form")!);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(reverse).toHaveBeenCalledTimes(1);
  });

  it("F6 a stored reversal whose page read fails keeps Balik off on the stale page until Muat Ulang", async () => {
    detail.mockResolvedValueOnce(specialIssue()).mockRejectedValueOnce(new ApiClientError(503, "x")).mockResolvedValue(reversed());
    reverse.mockResolvedValueOnce(reversed());
    await sendReversal();
    expect(await screen.findByText("Pembalikan tersimpan. Data terbaru gagal dimuat.")).toBeTruthy();
    expect(pageButton().disabled).toBe(true);
  });

  it("F19 a close and a reopen during a delayed successful resend: the reload shows REVERSED and the open dialog sends no third POST", async () => {
    detail.mockResolvedValue(specialIssue());
    reverse.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await sendReversal();
    await reasonDialog().findByText(UNCERTAIN);
    let answer: (value: ResponseQCIssueDTO) => void = () => undefined;
    reverse.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
    fireEvent.click(reasonDialog().getByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(reverse).toHaveBeenCalledTimes(2));
    fireEvent.click(reasonDialog().getByRole("button", { name: "Tutup" }));
    await leaveUnknown();
    await waitFor(() => expect(screen.queryByRole("alertdialog", { name: BALIK })).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Lihat Pembalikan" }));
    expect(reasonField().value).toBe(REASON);

    // The resend commits. The reload shows the reversal: REVERSED, reversal_blocked null, version 2.
    detail.mockResolvedValue(reversed());
    answer(reversed());
    expect(await screen.findByText(new RegExp(`: ${REASON}$`))).toBeTruthy();
    await waitFor(() => expect(screen.queryByText(UNCERTAIN)).toBeNull());
    // Enter in the reopened dialog: a fresh send follows the REVERSED status of the reload.
    fireEvent.submit(reasonField().closest("form")!);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(reverse).toHaveBeenCalledTimes(2);
    expect(reasonDialog().getByRole<HTMLButtonElement>("button", { name: BALIK }).disabled).toBe(true);
    expect(reasonDialog().getByText("Pengeluaran sudah dibalik")).toBeTruthy();
  });

  it("F20 a stored reversal of a loan whose page read fails locks Catat Pengembalian, Selesaikan Pinjaman, and Tambah Lampiran; Muat Ulang stays", async () => {
    detail.mockResolvedValueOnce(loanIssue()).mockRejectedValueOnce(new ApiClientError(503, "x"));
    reverse.mockResolvedValueOnce(ResponseQCIssueSchema.parse({ ...wireIssue, status: "REVERSED", version: 2, corrections: [], timeline: [], attachments: [] }));
    renderPage([...REVERSER, "qc:issue:write", "qc:issue:return", "qc:issue:settle"]);
    fireEvent.click(await screen.findByRole("button", { name: BALIK }));
    fireEvent.change(reasonField(), { target: { value: REASON } });
    fireEvent.click(reasonDialog().getByRole("button", { name: BALIK }));
    expect(await screen.findByText("Pembalikan tersimpan. Data terbaru gagal dimuat.")).toBeTruthy();
    const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
    expect(button("Catat Pengembalian").disabled).toBe(true);
    expect(button("Selesaikan Pinjaman").disabled).toBe(true);
    expect(button("Tambah Lampiran").disabled).toBe(true);
    expect(pageButton().disabled).toBe(true);
    expect(button("Muat Ulang").disabled).toBe(false);
  });

  it("F8 a fresh open after a confirmed 429 sends the same reason with a new key", async () => {
    detail.mockResolvedValue(specialIssue());
    reverse.mockRejectedValueOnce(new ApiClientError(429, "Terlalu banyak permintaan. Coba lagi nanti.", { code: "RATE_LIMITED" }));
    await sendReversal();
    expect(await reasonDialog().findByText("Terlalu banyak permintaan. Coba lagi nanti.")).toBeTruthy();
    fireEvent.click(reasonDialog().getByRole("button", { name: "Batal" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog", { name: BALIK })).toBeNull());

    reverse.mockResolvedValueOnce(reversed());
    fireEvent.click(pageButton());
    fireEvent.change(reasonField(), { target: { value: REASON } });
    fireEvent.click(reasonDialog().getByRole("button", { name: BALIK }));
    await waitFor(() => expect(reverse).toHaveBeenCalledTimes(2));
    const [first, second] = reverse.mock.calls.map(([slug, body]) => ({ slug, body }));
    expect({ ...second!, body: { ...second!.body, idempotency_key: "" } }).toEqual({ ...first!, body: { ...first!.body, idempotency_key: "" } });
    expect(second!.body.idempotency_key).not.toBe(first!.body.idempotency_key);
  });

  it("F17 the header names the special test once when purpose_detail carries the same text", async () => {
    detail.mockResolvedValue(specialIssue({ purpose_detail: "Uji khusus merusak: Uji Bocor" }));
    renderPage(REVERSER);
    expect(await screen.findByText("Uji khusus merusak: Uji Bocor")).toBeTruthy();
    expect(screen.getAllByText(/Uji khusus merusak: Uji Bocor/)).toHaveLength(1);
  });
});

// full-inspection BR19 (A10): the reversal of a loan return takes units out of the lot, so it follows the limit of a Goods Issue.
describe("Balik Pengembalian (full-inspection AC46)", () => {
  const returned = (fields: Record<string, unknown> = {}) => ({ slug: "ret-1", qty: 1, occurred_on: "2026-12-21", notes: null, created_by: "qc@example.com", created_at: "2026-12-21T03:00:00.000Z", reversed: false, ...fields });
  const loan = (event = returned()) => ResponseQCIssueSchema.parse({
    ...wireIssue, version: 2, summary: { issued_qty: 995, returned_qty: 1, settled_qty: 0, outstanding_qty: 994, item_count: 1 },
    items: [{ ...wireIssue.items[0]!, source_condition: "HOLD", issued_qty: 995, returned_qty: 1, outstanding_qty: 994, returns: [event] }], corrections: [], timeline: [], attachments: [],
  });

  it("the refusal shows its text in the dialog and keeps the reason, and the reversal at the limit closes it", async () => {
    const refusal = "Koreksi Cek ulang dulu";
    detail.mockResolvedValue(loan());
    const reverseReturn = vi.mocked(issueService.reverseReturn);
    reverseReturn.mockRejectedValueOnce(new ApiClientError(400, refusal, { code: "QC_STATE_INVALID" })).mockResolvedValueOnce(loan(returned({ reversed: true })));
    renderPage(REVERSER);
    fireEvent.click(await screen.findByRole("button", { name: /^Balik pengembalian lot/ }));
    const question = within(screen.getByRole("alertdialog", { name: "Balik Pengembalian" }));
    fireEvent.change(question.getByRole("textbox"), { target: { value: "Salah catat" } });
    fireEvent.click(question.getByRole("button", { name: "Balik" }));
    expect(await question.findByText(refusal)).toBeTruthy();
    expect(question.getByRole<HTMLTextAreaElement>("textbox").value).toBe("Salah catat");
    fireEvent.click(question.getByRole("button", { name: "Balik" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(reverseReturn.mock.calls.map(([slug, event]) => [slug, event])).toEqual([["iss-1", "ret-1"], ["iss-1", "ret-1"]]);
  });
});
