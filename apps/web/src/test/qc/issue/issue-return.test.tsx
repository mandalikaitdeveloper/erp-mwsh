/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "jotai";
import type { ReactNode } from "react";

vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: ReactNode }) => <a>{children}</a> }));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
vi.mock("@/features/qc/issue/issue.service", () => ({ detail: vi.fn(), recordReturn: vi.fn() }));
vi.mock("@/features/qc/attachment/components", () => ({ AttachmentList: () => null, AttachmentUploadDialog: () => null }));

import { ResponseQCIssueSchema } from "@erp/shared/qc/issue/issue.schema";
import { IssueDetailPage } from "@/features/qc/issue/components/issue-detail";
import * as issueService from "@/features/qc/issue/issue.service";
import { ApiClientError } from "@/lib/api";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { wireIssue } from "../qc.fixtures";
import { leaveUnknown, setupQueryClient, stayUnknown } from "../qc.render";

// "Catat Pengembalian" on the page that owns the attempt (FS10, FS12, DS-M07).
const detail = vi.mocked(issueService.detail);
const recordReturn = vi.mocked(issueService.recordReturn);
const line = (number: number, outstanding_qty = 5) => ({
  ...wireIssue.items[0]!, slug: `iss-item-${number}`, returned_qty: 5 - outstanding_qty, outstanding_qty,
  lot: { ...wireIssue.items[0]!.lot, slug: `lot-${number}`, lot_code: `LOT-000${number}` },
});
const issueOf = (lines: ReturnType<typeof line>[], version = 1) => ResponseQCIssueSchema.parse({
  ...wireIssue, version, items: lines, corrections: [], timeline: [], attachments: [],
  summary: { issued_qty: 10, returned_qty: 0, settled_qty: 0, outstanding_qty: lines.reduce((sum, item) => sum + item.outstanding_qty, 0), item_count: lines.length },
});

async function openReturn() {
  render(<Provider store={signInWith(["qc:issue:read", "qc:issue:return"])}><IssueDetailPage slug="iss-1" /></Provider>, { wrapper: setupQueryClient().wrapper });
  fireEvent.click(await screen.findByRole("button", { name: "Catat Pengembalian" }));
  return within(screen.getByRole("dialog"));
}
type Dialog = Awaited<ReturnType<typeof openReturn>>;
const quantities = (dialog: Dialog) => dialog.getAllByLabelText<HTMLInputElement>("Jumlah");
const type = (input: HTMLInputElement, value: string) => fireEvent.change(input, { target: { value } });
const save = (dialog: Dialog) => fireEvent.click(dialog.getByRole("button", { name: "Simpan Pengembalian" }));
// Radix focuses the first quantity at the open, so a focus check starts from the button.
const focusSave = (dialog: Dialog) => dialog.getByRole("button", { name: "Simpan Pengembalian" }).focus();

beforeEach(() => {
  vi.resetAllMocks();
  detail.mockResolvedValue(issueOf([line(1), line(2)]));
});

it("a first refusal shows at its field, the form opens again, and the next save has a new key", async () => {
  recordReturn.mockRejectedValueOnce(new ApiClientError(422, "Periksa isian", { code: "VALIDATION_ERROR", details: [{ path: "event_items.0.qty", message: "Melebihi sisa pinjaman" }] }))
    .mockResolvedValue(issueOf([line(1), line(2, 3)], 2));
  const dialog = await openReturn();
  type(quantities(dialog)[1]!, "4");
  save(dialog);
  const message = await dialog.findByText("Melebihi sisa pinjaman");
  // The only sent line is the second lot of the dialog.
  expect(quantities(dialog)[1]!.closest(".grid")?.contains(message)).toBe(true);
  expect(quantities(dialog)[1]!.closest("fieldset")?.disabled).toBe(false);
  type(quantities(dialog)[1]!, "2");
  save(dialog);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  const [first, second] = recordReturn.mock.calls.map(([, body]) => body);
  expect(second!.event_items).toEqual([{ issue_item_slug: "iss-item-2", qty: 2, expected_lot_version: 2 }]);
  expect(second!.idempotency_key).not.toBe(first!.idempotency_key);
});

it("a lost answer keeps the sent lines, also when the fresh document has fewer, and the replay closes the dialog", async () => {
  recordReturn.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  const dialog = await openReturn();
  type(quantities(dialog)[0]!, "5");
  type(quantities(dialog)[1]!, "2");
  save(dialog);
  expect(await dialog.findByText("Status penyimpanan belum pasti")).toBeTruthy();

  // The first send was stored: the first lot has nothing left.
  detail.mockResolvedValue(issueOf([line(1, 0), line(2, 3)], 2));
  fireEvent.click(dialog.getByRole("button", { name: "Periksa Data" }));
  await waitFor(() => expect(detail).toHaveBeenCalledTimes(2));
  const shown = () => screen.getAllByLabelText<HTMLInputElement>("Jumlah").map((input) => [input.closest(".grid")?.textContent?.match(/LOT-\d+/)?.[0], input.value]);
  await waitFor(() => expect(shown()).toEqual([["LOT-0001", "5"], ["LOT-0002", "2"]]));

  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  await stayUnknown();
  fireEvent.click(dialog.getByRole("button", { name: "Tutup" }));
  await leaveUnknown();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByText("Status penyimpanan belum pasti")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Lihat Pengembalian" }));
  expect(shown()).toEqual([["LOT-0001", "5"], ["LOT-0002", "2"]]);

  recordReturn.mockResolvedValueOnce(issueOf([line(1, 0), line(2, 3)], 2));
  fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(recordReturn.mock.calls[1]!.slice(0, 2)).toEqual(recordReturn.mock.calls[0]!.slice(0, 2));
  expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull();
});

// full-inspection AB8, A5: units of a loan do not come back while a sort result is active.
describe("a return into a sorted lot (full-inspection AB8)", () => {
  const SORTED = "Lot sudah disortir. Koreksi hasil sortir dulu.";
  const refused = () => new ApiClientError(409, SORTED, { code: "QC_LOT_SORTED" });

  it("the refusal shows in the dialog, and the entries stay", async () => {
    recordReturn.mockRejectedValueOnce(refused());
    const dialog = await openReturn();
    type(quantities(dialog)[1]!, "4");
    save(dialog);
    expect(await dialog.findByText(SORTED)).toBeTruthy();
    expect(quantities(dialog)[1]!.value).toBe("4");
    expect(quantities(dialog)[1]!.closest("fieldset")?.disabled).toBe(false);
    expect(dialog.getByRole("button", { name: "Simpan Pengembalian" })).toBeTruthy();
  });

  it("a lost answer that the resend answers with the refusal shows it and unlocks the form", async () => {
    recordReturn.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockRejectedValueOnce(refused());
    const dialog = await openReturn();
    type(quantities(dialog)[1]!, "4");
    save(dialog);
    await dialog.findByText("Status penyimpanan belum pasti");
    fireEvent.click(dialog.getByRole("button", { name: "Kirim Ulang" }));
    expect(await dialog.findByText(SORTED)).toBeTruthy();
    expect(dialog.queryByText("Status penyimpanan belum pasti")).toBeNull();
    expect(quantities(dialog)[1]!.value).toBe("4");
    expect(quantities(dialog)[1]!.closest("fieldset")?.disabled).toBe(false);
  });
});

// full-inspection A10 (ui.md → Goods Issue detail): the refusal shows its text in the dialog, and the entries stay.
it("full-inspection AC46: a refused return shows its text in the dialog", async () => {
  const refusal = "Koreksi Cek ulang dulu";
  recordReturn.mockRejectedValueOnce(new ApiClientError(400, refusal, { code: "QC_STATE_INVALID" }));
  const dialog = await openReturn();
  type(quantities(dialog)[1]!, "4");
  save(dialog);
  expect(await dialog.findByText(refusal)).toBeTruthy();
  expect(quantities(dialog)[1]!.value).toBe("4");
  expect(quantities(dialog)[1]!.closest("fieldset")?.disabled).toBe(false);
});

it("a stored return whose page read fails stays stored, and Muat Ulang reads the document", async () => {
  recordReturn.mockResolvedValueOnce(issueOf([line(1, 3), line(2)], 2));
  const dialog = await openReturn();
  detail.mockRejectedValueOnce(new ApiClientError(503, "x")).mockResolvedValue(issueOf([line(1, 3), line(2)], 2));
  type(quantities(dialog)[0]!, "2");
  save(dialog);
  expect(await screen.findByText("Pengembalian tersimpan. Data terbaru gagal dimuat.")).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Catat Pengembalian" }).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
  await waitFor(() => expect(screen.queryByText(/Data terbaru gagal dimuat/)).toBeNull());
  expect(recordReturn).toHaveBeenCalledTimes(1);
});

it("DS-O04: a refusal of the form, then one of the server, focuses its quantity after the form opens again", async () => {
  const dialog = await openReturn();
  type(quantities(dialog)[0]!, "-1");
  focusSave(dialog);
  save(dialog);
  await waitFor(() => expect(quantities(dialog)[0]!.getAttribute("aria-invalid")).toBe("true"));
  await waitFor(() => expect(document.activeElement).toBe(quantities(dialog)[0]));
  expect(recordReturn).not.toHaveBeenCalled();

  recordReturn.mockRejectedValueOnce(new ApiClientError(422, "Periksa isian", { code: "VALIDATION_ERROR", details: [{ path: "event_items.0.qty", message: "Melebihi sisa pinjaman" }] }));
  type(quantities(dialog)[0]!, "");
  type(quantities(dialog)[1]!, "4");
  focusSave(dialog);
  save(dialog);
  await dialog.findByText("Melebihi sisa pinjaman");
  await waitFor(() => expect(document.activeElement).toBe(quantities(dialog)[1]));
});
