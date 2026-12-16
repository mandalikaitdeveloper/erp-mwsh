/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { ApiClientError } from "@/lib/api";

const { uploadMock } = vi.hoisted(() => ({ uploadMock: vi.fn() }));
vi.mock("@/features/qc/attachment/attachment.service", () => ({ upload: uploadMock, download: vi.fn(), remove: vi.fn() }));

import { DecisionBaUploadDialog } from "@/features/qc/incoming/components/decision-ba-upload-dialog";
import type { BaHold } from "@/features/qc/incoming/incoming-decision-forms";
import { qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";
import { notificationAtom } from "@/shared/store";
import { setupQueryClient } from "../qc.render";
import { wireBaFile } from "./decision.fixtures";

const hold: BaHold = {
  slug: "qcd-hold", ba_number: "BAH-202612-00001", held_qty: 1000, uom: "Pcs", item_name: "Box Parfum 50 ml", lot_code: "LOT-0012", lot_version: 3, file_count: 0,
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

function open(fields: Partial<BaHold> = {}) {
  const { wrapper, client } = setupQueryClient();
  const store = createStore();
  const onClose = vi.fn();
  const ui = (next: BaHold) => <Provider store={store}><DecisionBaUploadDialog hold={next} onClose={onClose} /></Provider>;
  const { rerender } = render(ui({ ...hold, ...fields }), { wrapper });
  return { client, store, onClose, update: (next: Partial<BaHold>) => rerender(ui({ ...hold, ...next })) };
}
afterEach(() => { vi.resetAllMocks(); });

it("AC62 names the BA, the item, the lot, and the held quantity, and sends one request per file with the next lot version", async () => {
  uploadMock.mockResolvedValueOnce(stored(4)).mockResolvedValueOnce(stored(5));
  const { onClose, store } = open();
  expect(screen.getByRole("dialog", { name: "Unggah BA BAH-202612-00001" })).toBeTruthy();
  expect(screen.getByText("Box Parfum 50 ml · LOT-0012 · HOLD 1.000 Pcs")).toBeTruthy();
  pick(pdf("hal-1.pdf"), pdf("hal-2.pdf"));
  expect(screen.getByText("2 dari 5 file")).toBeTruthy();
  send();
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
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

it.each([[400, "Isi file tidak cocok dengan formatnya"], [413, "File terlalu besar"]])("a %i shows at its file, and the stored files leave the list", async (status, message) => {
  uploadMock.mockResolvedValueOnce(stored(4)).mockRejectedValueOnce(new ApiClientError(status, message));
  const { onClose } = open();
  pick(pdf("baik.pdf"), pdf("rusak.pdf"));
  send();
  const files = within(await screen.findByRole("list", { name: "File BA" }));
  expect((await files.findByRole("alert")).textContent).toBe(message);
  expect(files.queryByText("baik.pdf")).toBeNull();
  expect(screen.getByText("2 dari 5 file")).toBeTruthy();
  expect(onClose).not.toHaveBeenCalled();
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

it("FS10 a lost answer repeats the same request, also after the detail has a newer version", async () => {
  uploadMock.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce(stored(4));
  const { onClose, update } = open();
  pick(pdf());
  send();
  expect((await screen.findByRole("alert")).textContent).toContain("Status unggahan belum pasti");
  update({ lot_version: 4, file_count: 1 });
  send();
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(sent(1)).toEqual(sent(0));
});

it("a refused version takes the fresh one with a new key", async () => {
  uploadMock.mockRejectedValueOnce(new ApiClientError(409, "Data berubah", { code: "STALE_VERSION" })).mockResolvedValueOnce(stored(8));
  const { onClose, update } = open();
  pick(pdf());
  send();
  await screen.findByRole("alert");
  update({ lot_version: 7 });
  send();
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(sent(1).expected_version).toBe(7);
  expect(sent(1).idempotency_key).not.toBe(sent(0).idempotency_key);
});

it("FF06 a double click sends one request, and the dialog stays open while it runs", async () => {
  let finish: (value: unknown) => void = () => undefined;
  uploadMock.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  const { onClose } = open();
  pick(pdf());
  send();
  const busy = await screen.findByRole("button", { name: "Mengunggah…" });
  fireEvent.click(busy);
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  expect(onClose).not.toHaveBeenCalled();
  finish(stored(4));
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(uploadMock).toHaveBeenCalledTimes(1);
});
