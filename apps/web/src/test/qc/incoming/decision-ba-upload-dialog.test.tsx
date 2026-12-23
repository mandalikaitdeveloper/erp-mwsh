/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "jotai";
import { onlineManager, useQuery } from "@tanstack/react-query";
import { currentUserAtom } from "@/features/auth/auth.store";
import { ApiClientError } from "@/lib/api";

const { uploadMock } = vi.hoisted(() => ({ uploadMock: vi.fn() }));
vi.mock("@/features/qc/attachment/attachment.service", () => ({ upload: uploadMock, download: vi.fn(), remove: vi.fn() }));

import type { BaHold } from "@/features/qc/incoming/incoming-decision-forms";
import { qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";
import { notificationAtom } from "@/shared/store";
import { leaveUnknown, setupQueryClient, stayUnknown } from "../qc.render";
import { authScopeFromStore } from "@/features/auth/auth-scope";
import { signInWith, testUser } from "../../purchase/tracking/render-with-store";
import { BaOpener, WithBaUpload } from "./ba-upload.render";
import { incomingWith, wireBaFile, wireHold, wireLot } from "./decision.fixtures";
import { DECIDE_GRANTS } from "./decision.render";

const hold: BaHold = {
  owner: "DECISION", slug: "qcd-hold", ba_number: "BAH-202612-00001", held_qty: 1000, uom: "Pcs", item_name: "Box Parfum 50 ml", lot_code: "LOT-0012", lot_version: 3, file_count: 0,
};
const pdf = (name = "ba.pdf", size = 4) => {
  const file = new File(["%PDF"], name, { type: "application/pdf" });
  Object.defineProperty(file, "size", { value: size });
  return file;
};
const stored = (owner_version: number) => ({ ...wireBaFile(), owner_version });
const pick = (...files: File[]) => fireEvent.change(screen.getByLabelText("File BA bertanda tangan"), { target: { files } });
const send = () => fireEvent.click(screen.getByRole("button", { name: "Unggah" }));
const sent = (call: number) => uploadMock.mock.calls[call]![2];

/** The Incoming page part: an opener, the notice, and the dialog. `update` is a fresh read of the page. */
function open(fields: Partial<BaHold> = {}) {
  const { wrapper, client } = setupQueryClient();
  const store = signInWith(DECIDE_GRANTS);
  const key = qcIncomingKeys.scopedDetail("inc-1", authScopeFromStore(store));
  const ui = (next: BaHold) => <Provider store={store}><WithBaUpload><BaOpener hold={next} /></WithBaUpload></Provider>;
  const { rerender } = render(ui({ ...hold, ...fields }), { wrapper });
  fireEvent.click(screen.getByRole("button", { name: "Buka LOT-0012" }));
  return {
    client, store,
    update: (next: Partial<BaHold>) => {
      client.setQueryData(key, incomingWith([wireLot("lot-0012", { version: next.lot_version, decisions: [{ ...wireHold(), slug: hold.slug }] })]));
      rerender(ui({ ...hold, ...next }));
    },
  };
}
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
afterEach(() => { vi.resetAllMocks(); });

it("AC62 names the BA, the item, the lot, and the held quantity, and sends one request per file with the next lot version", async () => {
  uploadMock.mockResolvedValueOnce(stored(4)).mockResolvedValueOnce(stored(5));
  const { store } = open();
  expect(screen.getByRole("dialog", { name: "Unggah BA BAH-202612-00001" })).toBeTruthy();
  expect(screen.getByText("Box Parfum 50 ml · LOT-0012 · HOLD 1.000 Pcs")).toBeTruthy();
  pick(pdf("hal-1.pdf"), pdf("hal-2.pdf"));
  expect(screen.getByText("2 dari 5 file")).toBeTruthy();
  send();
  await closed();
  expect(uploadMock).toHaveBeenCalledTimes(2);
  expect(sent(0)).toMatchObject({ title: "hal-1", document_type: "BERITA_ACARA", expected_version: 3 });
  expect(sent(1)).toMatchObject({ title: "hal-2", expected_version: 4 });
  expect(sent(0).idempotency_key).not.toBe(sent(1).idempotency_key);
  expect(store.get(notificationAtom)?.title).toBe("BA BAH-202612-00001 terunggah");
});

it.each([
  ["a .docx", new File(["x"], "ba.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }), "ba.docx: Format harus PDF, JPEG, PNG, atau WebP"],
  ["more than 10 MB", pdf("besar.pdf", 10 * 1024 * 1024 + 1), "besar.pdf: Ukuran maksimal 10 MB"],
])("AC62 refuses %s before a request", (_case, file, message) => {
  open();
  pick(file);
  expect(screen.getByRole("alert").textContent).toContain(message);
  expect(screen.getByText("0 dari 5 file")).toBeTruthy();
  send();
  expect(screen.getByRole("alert").textContent).toContain("Pilih file BA");
  expect(uploadMock).not.toHaveBeenCalled();
});

it("counts the stored files: one of two more fits after four", () => {
  open({ file_count: 4 });
  pick(pdf("a.pdf"), pdf("b.pdf"));
  expect(screen.getByText("5 dari 5 file")).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toContain("b.pdf: Paling banyak 5 file BA per HOLD");
  expect(screen.getByRole("button", { name: "Pilih File" }).hasAttribute("disabled")).toBe(true);
});

it.each([[400, "Isi file tidak cocok dengan formatnya", "DOCUMENT_FILE_INVALID"], [413, "File terlalu besar", "DOCUMENT_FILE_TOO_LARGE"]])("a %i shows at its file, and the stored files leave the list", async (status, message, code) => {
  uploadMock.mockResolvedValueOnce(stored(4)).mockRejectedValueOnce(new ApiClientError(status, message, { code }));
  open();
  pick(pdf("baik.pdf"), pdf("rusak.pdf"));
  send();
  const files = within(await screen.findByRole("list", { name: "File BA" }));
  expect((await files.findByRole("alert")).textContent).toBe(message);
  expect(files.queryByText("baik.pdf")).toBeNull();
  expect(screen.getByText("2 dari 5 file")).toBeTruthy();
  expect(screen.getByRole("dialog")).toBeTruthy();
});

it("409 QC_ATTACHMENT_LOCKED shows on the form and reads the Incoming again", async () => {
  uploadMock.mockRejectedValueOnce(new ApiClientError(409, "HOLD sudah dikoreksi", { code: "QC_ATTACHMENT_LOCKED" }));
  const { client } = open();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  pick(pdf());
  send();
  expect((await screen.findByRole("alert")).textContent).toContain("HOLD sudah dikoreksi");
  expect(within(screen.getByRole("list", { name: "File BA" })).queryByRole("alert")).toBeNull();
  expect(invalidate).toHaveBeenCalledWith({ queryKey: qcIncomingKeys.details() });
});

const lose = async () => {
  uploadMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  const page = open();
  pick(pdf("hal-1.pdf"), pdf("hal-2.pdf"));
  send();
  expect(await screen.findByText("Status penyimpanan belum pasti")).toBeTruthy();
  return page;
};

it("FS10 FS12 a lost answer outlives the dialog: the same request goes again, then the rest of the files", async () => {
  const { update } = await lose();
  expect(screen.queryByRole("button", { name: "Unggah" })).toBeNull();
  expect(screen.getByRole("button", { name: "Hapus hal-1.pdf" }).hasAttribute("disabled")).toBe(true);
  expect(screen.getByRole("button", { name: "Pilih File" }).hasAttribute("disabled")).toBe(true);
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  await stayUnknown();
  fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
  await leaveUnknown();
  await closed();
  expect(screen.getByText("Status penyimpanan belum pasti")).toBeTruthy();

  // The detail can already show the stored file. Every opener shows the same attempt again.
  update({ lot_version: 4, file_count: 1 });
  fireEvent.click(screen.getByRole("button", { name: "Lihat Unggahan BA" }));
  expect(screen.getByText("2 dari 5 file")).toBeTruthy();
  uploadMock.mockResolvedValueOnce(stored(4)).mockResolvedValueOnce(stored(5));
  fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
  await closed();
  expect(sent(1)).toEqual(sent(0));
  expect(sent(2)).toMatchObject({ title: "hal-2", expected_version: 4 });
  expect(uploadMock).toHaveBeenCalledTimes(3);
  expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull();
});

it("FS12 a 429 keeps the attempt, and a locked HOLD ends it with its message", async () => {
  await lose();
  uploadMock.mockRejectedValueOnce(new ApiClientError(429, "Terlalu banyak permintaan", { code: "RATE_LIMITED" }));
  fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
  expect(await screen.findByText(/Terlalu banyak permintaan/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
  uploadMock.mockRejectedValueOnce(new ApiClientError(409, "HOLD sudah berakhir", { code: "QC_ATTACHMENT_LOCKED" }));
  fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
  expect(await screen.findByText("HOLD sudah berakhir")).toBeTruthy();
  expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull();
  expect(sent(2)).toEqual(sent(0));
});

it("FS12 a page that closes between two files sends no more", async () => {
  let finish: (value: unknown) => void = () => undefined;
  uploadMock.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  open();
  pick(pdf("hal-1.pdf"), pdf("hal-2.pdf"));
  send();
  await screen.findByRole("button", { name: "Mengunggah…" });
  cleanup();
  await act(async () => { finish(stored(4)); });
  expect(uploadMock).toHaveBeenCalledTimes(1);
});

it("Escape gives the focus back to the opener", async () => {
  const { wrapper } = setupQueryClient();
  render(<Provider store={signInWith(DECIDE_GRANTS)}><WithBaUpload><BaOpener hold={hold} /></WithBaUpload></Provider>, { wrapper });
  const opener = screen.getByRole("button", { name: "Buka LOT-0012" });
  opener.focus();
  fireEvent.click(opener);
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  await waitFor(() => expect(document.activeElement).toBe(opener));
});

const stale = () => new ApiClientError(409, "Data berubah", { code: "STALE_VERSION" });
const NONE_STORED = "Data lot berubah. Tidak ada file dari pilihan ini yang terunggah untuk BA BAH-202612-00001. Periksa file yang sudah tersimpan dan cocokkan BA terbaru dengan BA yang ditandatangani, lalu unggah file yang belum ada.";
const SOME_STORED = "Data lot berubah. 1 dari 2 file pilihan ini terunggah untuk BA BAH-202612-00001. Periksa file yang tersimpan, lalu unggah sisanya dari halaman Incoming.";
const reopen = () => fireEvent.click(screen.getByRole("button", { name: "Buka LOT-0012" }));

it("AC7 says before the upload that it locks the texts", () => {
  open();
  expect(within(screen.getByRole("dialog")).getByText("Sesudah BA diunggah, isi Berita Acara (akar permasalahan, tindakan, kesimpulan) terkunci.")).toBeTruthy();
});

// file_count 1: a HOLD with an older file. Another account can also have stored one, so the notice counts only this choice.
it.each([0, 1])("AB7 a refused version closes the dialog and drops its files, and the next opening takes the fresh one with a new key (%i older files)", async (file_count) => {
  uploadMock.mockRejectedValueOnce(stale()).mockResolvedValueOnce(stored(8));
  const { client, update } = open({ file_count });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  pick(pdf());
  send();
  await closed();
  expect(screen.getByText(NONE_STORED)).toBeTruthy();
  // The page reads its own data itself, so the notice knows the result. Here it has none, so the notice offers the read.
  expect(invalidate).toHaveBeenCalledWith({ queryKey: qcIncomingKeys.details(), refetchType: "none" });
  expect(within(await screen.findByRole("alert")).getByRole("button", { name: "Muat Ulang" })).toBeTruthy();
  reopen();
  expect(screen.queryByRole("dialog")).toBeNull();

  // The page loads again: another account stored a file. The notice stays until the next opening.
  update({ lot_version: 7, file_count: file_count + 1 });
  expect(screen.getByText(NONE_STORED)).toBeTruthy();
  reopen();
  expect(screen.queryByText(NONE_STORED)).toBeNull();
  expect(screen.queryByRole("list", { name: "File BA" })).toBeNull();
  expect(screen.getByText(`${file_count + 1} dari 5 file`)).toBeTruthy();
  pick(pdf());
  send();
  await closed();
  expect(sent(1).expected_version).toBe(7);
  expect(sent(1).idempotency_key).not.toBe(sent(0).idempotency_key);
  expect(screen.queryByText(/Data lot berubah/)).toBeNull();
});

it("AB7 a refusal of the second file says how many files of this choice are stored", async () => {
  uploadMock.mockResolvedValueOnce(stored(4)).mockRejectedValueOnce(stale());
  open();
  pick(pdf("hal-1.pdf"), pdf("hal-2.pdf"));
  send();
  await closed();
  expect(screen.getByText(SOME_STORED)).toBeTruthy();
  expect(screen.queryByText(NONE_STORED)).toBeNull();
  // This page has no read to refresh, so the refresh of the stored file failed. The one Alert has its action too.
  expect(screen.getAllByRole("alert")).toHaveLength(1);
  expect(within(screen.getByRole("alert")).getByRole("button", { name: "Muat Ulang" })).toBeTruthy();
});

it("FF06 a double click sends one request, and the dialog stays open while it runs", async () => {
  let finish: (value: unknown) => void = () => undefined;
  uploadMock.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  open();
  pick(pdf());
  send();
  const busy = await screen.findByRole("button", { name: "Mengunggah…" });
  fireEvent.click(busy);
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  expect(screen.getByRole("dialog")).toBeTruthy();
  finish(stored(4));
  await closed();
  expect(uploadMock).toHaveBeenCalledTimes(1);
});

it("FS12 another user gets a clean page: the lost upload is gone, and a resend that waits offline is not sent", async () => {
  const { store } = await lose();
  try {
    onlineManager.setOnline(false);
    fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
    act(() => store.set(currentUserAtom, testUser(DECIDE_GRANTS, { id: "other" })));
    await act(async () => { onlineManager.setOnline(true); });
  } finally { onlineManager.setOnline(true); }
  await waitFor(() => expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull());
  expect(uploadMock).toHaveBeenCalledTimes(1);
});

it("FQ08 a stored BA whose page read fails stays stored, and Muat Ulang reads the page again", async () => {
  const readPage = vi.fn(async () => incomingWith([wireLot("lot-0012", { version: 3, decisions: [{ ...wireHold(), slug: hold.slug }] })]));
  const { wrapper } = setupQueryClient();
  const store = signInWith(DECIDE_GRANTS);
  const queryKey = qcIncomingKeys.scopedDetail("inc-1", authScopeFromStore(store));
  function Page() {
    const page = useQuery({ queryKey, queryFn: readPage, retry: false });
    return page.data ? <BaOpener hold={hold} /> : null;
  }
  render(<Provider store={store}><WithBaUpload><Page /></WithBaUpload></Provider>, { wrapper });
  fireEvent.click(await screen.findByRole("button", { name: "Buka LOT-0012" }));
  uploadMock.mockResolvedValueOnce(stored(4));
  readPage.mockRejectedValueOnce(new ApiClientError(503, "x"));
  pick(pdf());
  send();
  await closed();
  expect(await screen.findByText("BA BAH-202612-00001 tersimpan. Data terbaru gagal dimuat.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
  await waitFor(() => expect(screen.queryByText(/Data terbaru gagal dimuat/)).toBeNull());
  expect(readPage).toHaveBeenCalledTimes(3);
  expect(uploadMock).toHaveBeenCalledTimes(1);
});
