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

import { ResponseQCIssueSchema } from "@erp/shared/qc/issue/issue.schema";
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
    lot: { ...wireIssue.items[0]!.lot, lot_code: "L1", rm: { ...wireIssue.items[0]!.lot.rm, uom: "Pcs" } },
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
    reverse.mockRejectedValueOnce(new ApiClientError(422, "Lot sampel uji khusus sudah diputuskan", { code: "QC_SPECIAL_SAMPLE_LOT_DECIDED" }));
    fireEvent.click(reasonDialog().getByRole("button", { name: "Kirim Ulang" }));
    expect(await reasonDialog().findByText("Lot sampel uji khusus sudah diputuskan")).toBeTruthy();
    expect(readOnly()).toBe(false);
    expect(reasonDialog().queryByText(UNCERTAIN)).toBeNull();
    expect(reasonDialog().getByRole("button", { name: BALIK })).toBeTruthy();
    await waitFor(() => expect(detail.mock.calls.length).toBeGreaterThan(reads));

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
