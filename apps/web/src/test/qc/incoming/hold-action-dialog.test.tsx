/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "jotai";
import { useQuery } from "@tanstack/react-query";

const { countSend, decisionSend } = vi.hoisted(() => ({ countSend: vi.fn(), decisionSend: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming-hold-action.service", () => ({ updateCountTexts: countSend, updateDecisionTexts: decisionSend }));

import type { ResponseQCHoldActionDTO, ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { authScopeFromStore } from "@/features/auth/auth-scope";
import { baCountHoldOf, baHoldOf } from "@/features/qc/incoming/incoming-decision-forms";
import { qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";
import { ApiClientError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { leaveUnknown, setupQueryClient, stayUnknown } from "../qc.render";
import { HoldActionOpener, WithBaUpload } from "./ba-upload.render";
import { incomingWith, wireBaFile, wireCount, wireHold, wireLot } from "./decision.fixtures";
import { DECIDE_GRANTS } from "./decision.render";

const LABELS = ["Akar Permasalahan", "Tindakan Perbaikan", "Tindakan Pencegahan", "Kesimpulan"] as const;
const none: ResponseQCHoldActionDTO = { root_cause: null, corrective_action: null, preventive_action: null, conclusion: null };
const qualityHold = (version: number, hold_action: ResponseQCHoldActionDTO | null = null) => incomingWith([wireLot("lot-0012", { version, decisions: [{ ...wireHold(), hold_action }] })]);
const countHold = (version: number, hold_action: ResponseQCHoldActionDTO | null = null) => incomingWith([wireLot("lot-0012", {
  version, received_qty: 1200, counts: [wireCount("qcc-hold", { outcome: "HOLD", ba_number: "BAK-202612-00001", hold_action })],
})]);
const readPage = vi.fn<() => Promise<ResponseQCIncomingDTO>>();
const refusal = (status: number, code: string, message = code, details?: object[]) => new ApiClientError(status, message, { code, details });
const lost = () => new TypeError("Failed to fetch");

function Page({ queryKey }: { queryKey: readonly unknown[] }) {
  const { data } = useQuery({ queryKey, queryFn: readPage, retry: false });
  if (!data) return null;
  const item = data.items![0]!;
  const lot = item.lots[0]!;
  const count = lot.counts[0];
  const decision = lot.decisions[0];
  if (count) return <HoldActionOpener hold={baCountHoldOf({ item, lot }, count)} texts={count.hold_action ?? null} />;
  return <HoldActionOpener hold={baHoldOf({ item, lot }, decision!)} texts={decision!.hold_action ?? null} />;
}

/** The Incoming page part: its read, an opener, the notice, and the dialog. */
async function open(incoming = qualityHold(7)) {
  readPage.mockResolvedValue(incoming);
  const { wrapper } = setupQueryClient();
  const store = signInWith(DECIDE_GRANTS);
  render(<Provider store={store}><WithBaUpload><Page queryKey={qcIncomingKeys.scopedDetail("inc-1", authScopeFromStore(store))} /></WithBaUpload></Provider>, { wrapper });
  const opener = await screen.findByRole("button", { name: /^Isi BA/ });
  opener.focus();
  fireEvent.click(opener);
  return { store, opener };
}
const dialog = () => within(screen.getByRole("dialog", { name: /^Isi Berita Acara/ }));
const field = (label: (typeof LABELS)[number]) => dialog().getByLabelText<HTMLTextAreaElement>(label);
const type = (label: (typeof LABELS)[number], value: string) => fireEvent.change(field(label), { target: { value } });
const press = (name: string) => fireEvent.click(dialog().getByRole("button", { name }));
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
const readOnly = () => LABELS.map((label) => field(label).readOnly);
const describedBy = (label: (typeof LABELS)[number]) => (field(label).getAttribute("aria-describedby") ?? "").split(" ").map((id) => document.getElementById(id)?.textContent);
const UNKNOWN = "Status penyimpanan belum pasti";
/** The message of the server for a corrected HOLD and for a corrected receipt (incoming.hold-action.service.ts). */
const SERVER_CORRECTED = "HOLD atau penerimaan lot sudah dikoreksi. Isi Berita Acara tidak dapat diubah.";

beforeEach(() => {
  vi.resetAllMocks();
  decisionSend.mockImplementation(async () => qualityHold(8));
  countSend.mockImplementation(async () => countHold(8));
});

it("AC2 BR1 a quantity Hold: names the BA, the item, the lot, and the received quantity, and saves the four texts", async () => {
  const { store } = await open(countHold(7));
  expect(screen.getByRole("dialog", { name: "Isi Berita Acara BAK-202612-00001" })).toBeTruthy();
  expect(dialog().getByText("Box Parfum 50 ml · LOT-0012 · HOLD 1.200 Pcs")).toBeTruthy();
  type("Akar Permasalahan", " Segel box rusak ");
  type("Tindakan Perbaikan", "Ganti box");
  type("Tindakan Pencegahan", "Cek segel\nsebelum muat");
  type("Kesimpulan", "Lot dirilis");
  press("Simpan");
  await closed();
  expect(countSend.mock.calls).toEqual([["inc-1", "qcc-hold", {
    idempotency_key: expect.any(String), expected_lot_version: 7,
    root_cause: "Segel box rusak", corrective_action: "Ganti box", preventive_action: "Cek segel\nsebelum muat", conclusion: "Lot dirilis",
  }, expect.any(Function)]]);
  expect(decisionSend).not.toHaveBeenCalled();
  expect(store.get(notificationAtom)).toEqual({ title: "Isi BA BAK-202612-00001 tersimpan", message: "" });
});

it("BR5 a quality Hold: shows the stored texts, and a cleared text goes as null", async () => {
  await open(qualityHold(7, { ...none, root_cause: "Segel rusak", conclusion: "Selesai" }));
  expect(LABELS.map((label) => field(label).value)).toEqual(["Segel rusak", "", "", "Selesai"]);
  expect(describedBy("Kesimpulan")).toContain("Bila kosong, BA mencetak catatan pemeriksaan.");
  type("Kesimpulan", "  ");
  press("Simpan");
  await closed();
  expect(decisionSend.mock.calls[0]!.slice(0, 2)).toEqual(["inc-1", "qcd-hold"]);
  expect(decisionSend.mock.calls[0]![2]).toMatchObject({ ...none, root_cause: "Segel rusak" });
});

it("AC14 saves 2.000 characters", async () => {
  await open();
  type("Akar Permasalahan", "x".repeat(2000));
  expect(dialog().getByText("2.000/2.000")).toBeTruthy();
  press("Simpan");
  await closed();
  expect(decisionSend.mock.calls[0]![2].root_cause).toHaveLength(2000);
});

it("AC14 does not cut a pasted text of 2.001 characters: the save shows its message at the field", async () => {
  await open();
  // The attribute makes a browser cut a paste without a word (U5).
  for (const label of LABELS) expect(field(label).hasAttribute("maxlength")).toBe(false);
  type("Tindakan Perbaikan", "x".repeat(2001));
  expect(field("Tindakan Perbaikan").value).toHaveLength(2001);
  expect(dialog().getByText("2.001/2.000")).toBeTruthy();
  press("Simpan");
  await waitFor(() => expect(describedBy("Tindakan Perbaikan")).toContain("Maksimal 2.000 karakter"));
  expect(field("Tindakan Perbaikan").getAttribute("aria-invalid")).toBe("true");
  await waitFor(() => expect(document.activeElement).toBe(field("Tindakan Perbaikan")));
  expect(field("Akar Permasalahan").getAttribute("aria-invalid")).not.toBe("true");
  expect(decisionSend).not.toHaveBeenCalled();
  type("Tindakan Perbaikan", "x".repeat(2000));
  await waitFor(() => expect(dialog().queryByText("Maksimal 2.000 karakter")).toBeNull());
});

it("AC14 a 422 of the server lands at its field, and the corrected text saves", async () => {
  await open();
  decisionSend.mockRejectedValueOnce(refusal(422, "VALIDATION_ERROR", "Data tidak valid", [{ path: ["preventive_action"], message: "Teks tidak boleh berisi karakter NUL" }]));
  type("Tindakan Pencegahan", "Cek segel");
  press("Simpan");
  await waitFor(() => expect(describedBy("Tindakan Pencegahan")).toContain("Teks tidak boleh berisi karakter NUL"));
  await waitFor(() => expect(document.activeElement).toBe(field("Tindakan Pencegahan")));
  expect(readOnly()).toEqual([false, false, false, false]);
  type("Tindakan Pencegahan", "Cek segel box");
  press("Simpan");
  await closed();
  expect(decisionSend.mock.calls[1]![2].preventive_action).toBe("Cek segel box");
});

it("a refusal without a field shows above the actions, and the texts stay", async () => {
  await open();
  decisionSend.mockRejectedValueOnce(refusal(403, "FORBIDDEN", "Anda tidak memiliki akses"));
  type("Kesimpulan", "Selesai");
  press("Simpan");
  expect((await dialog().findByRole("alert")).textContent).toBe("Anda tidak memiliki akses");
  expect(field("Kesimpulan").value).toBe("Selesai");
});

it("DS-O04 nothing changed: Simpan stays on, sends nothing, and says so", async () => {
  await open(qualityHold(7, { ...none, root_cause: "Segel rusak" }));
  type("Akar Permasalahan", " Segel rusak ");
  expect(dialog().getByRole("button", { name: "Simpan" }).hasAttribute("disabled")).toBe(false);
  press("Simpan");
  expect((await dialog().findByRole("alert")).textContent).toBe("Belum ada perubahan");
  expect(decisionSend).not.toHaveBeenCalled();
  type("Akar Permasalahan", "Segel box rusak");
  expect(dialog().queryByText("Belum ada perubahan")).toBeNull();
});

it("DS-M04 while it saves, the fields wait and the dialog stays", async () => {
  let finish: (value: unknown) => void = () => undefined;
  await open();
  decisionSend.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  type("Kesimpulan", "Selesai");
  press("Simpan");
  const busy = await dialog().findByRole("button", { name: "Menyimpan…" });
  expect(busy.hasAttribute("disabled")).toBe(true);
  expect(readOnly()).toEqual([true, true, true, true]);
  fireEvent.submit(busy.closest("form")!);
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  expect(screen.getByRole("dialog")).toBeTruthy();
  await act(async () => { finish(qualityHold(8)); });
  await closed();
  expect(decisionSend).toHaveBeenCalledTimes(1);
});

it("AB3 a stale version keeps the typed texts, shows the stored text of a changed field, and waits for Simpan", async () => {
  await open(qualityHold(7, { ...none, conclusion: "Selesai" }));
  decisionSend.mockRejectedValueOnce(refusal(409, "STALE_VERSION"));
  readPage.mockResolvedValue(qualityHold(9, { ...none, root_cause: "Box basah\nSegel lepas" }));
  type("Akar Permasalahan", "Segel rusak");
  press("Simpan");
  await waitFor(() => expect(describedBy("Akar Permasalahan")).toContain("Tersimpan: Box basah\nSegel lepas"));
  expect(dialog().getByRole("alert").textContent).toBe("Data lot berubah. Periksa isi terbaru, lalu simpan lagi.");
  // The stored text of this field was cleared; the two others did not change.
  expect(describedBy("Kesimpulan")).toContain("Tersimpan: Belum diisi");
  expect(dialog().getAllByText(/^Tersimpan:/)).toHaveLength(2);
  expect(LABELS.map((label) => field(label).value)).toEqual(["Segel rusak", "", "", "Selesai"]);
  expect(readOnly()).toEqual([false, false, false, false]);
  expect(decisionSend).toHaveBeenCalledTimes(1);
  press("Simpan");
  await closed();
  expect(decisionSend.mock.calls[1]![2]).toMatchObject({ expected_lot_version: 9, root_cause: "Segel rusak", conclusion: "Selesai" });
});

it("AB3 a stale version whose read fails holds Simpan until Muat Ulang works", async () => {
  await open();
  decisionSend.mockRejectedValueOnce(refusal(409, "STALE_VERSION"));
  readPage.mockRejectedValueOnce(new ApiClientError(503, "x"));
  type("Kesimpulan", "Selesai");
  press("Simpan");
  await dialog().findByRole("button", { name: "Muat Ulang" });
  expect(dialog().getAllByRole("alert")).toHaveLength(1);
  expect(dialog().getByRole("button", { name: "Simpan" }).hasAttribute("disabled")).toBe(true);
  readPage.mockResolvedValue(qualityHold(8));
  press("Muat Ulang");
  await waitFor(() => expect(dialog().getByRole("button", { name: "Simpan" }).hasAttribute("disabled")).toBe(false));
  expect(dialog().getByRole("alert").textContent).toBe("Data lot berubah. Periksa isi terbaru, lalu simpan lagi.");
  expect(field("Kesimpulan").value).toBe("Selesai");
});

it.each([
  ["locked", 409, "QC_HOLD_ACTION_LOCKED", "BA bertanda tangan sudah diunggah"],
  ["corrected", 400, "QC_STATE_INVALID", "HOLD sudah dikoreksi"],
])("BR6 BR8 a Hold that was %s meanwhile: the message, texts to copy, and only Tutup", async (_case, status, code, message) => {
  await open();
  decisionSend.mockRejectedValueOnce(refusal(status, code, message));
  type("Akar Permasalahan", "Segel rusak");
  press("Simpan");
  expect((await dialog().findByRole("alert")).textContent).toBe(message);
  expect(readOnly()).toEqual([true, true, true, true]);
  // A disabled field cannot be selected in each browser, so the text stays enabled to copy it.
  expect(field("Akar Permasalahan").disabled).toBe(false);
  expect(field("Akar Permasalahan").value).toBe("Segel rusak");
  expect(dialog().queryByRole("button", { name: /Simpan|Batal|Kirim Ulang/ })).toBeNull();
  await waitFor(() => expect(readPage).toHaveBeenCalledTimes(2));
  press("Tutup");
  await closed();
});

async function lose() {
  const page = await open();
  decisionSend.mockRejectedValueOnce(lost());
  type("Akar Permasalahan", "Segel rusak");
  press("Simpan");
  expect(await dialog().findByText(UNKNOWN)).toBeTruthy();
  return page;
}

it("DS-M07 FS12 a lost answer locks the fields, and Kirim Ulang sends the same request", async () => {
  const { store } = await lose();
  expect(readOnly()).toEqual([true, true, true, true]);
  expect(dialog().queryByRole("button", { name: "Simpan" })).toBeNull();
  press("Kirim Ulang");
  await closed();
  expect(decisionSend.mock.calls[1]![2]).toEqual(decisionSend.mock.calls[0]![2]);
  expect(store.get(notificationAtom).title).toBe("Isi BA BAH-202612-00001 tersimpan");
  expect(screen.queryByText(UNKNOWN)).toBeNull();
});

it("DS-M07 closing a lost answer asks first; the page keeps it, and Lihat Isi Berita Acara shows the sent texts", async () => {
  await lose();
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  await stayUnknown();
  press("Tutup");
  await leaveUnknown();
  await closed();
  expect(screen.getByText(UNKNOWN)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
  await waitFor(() => expect(readPage).toHaveBeenCalledTimes(2));
  expect(screen.getByText(UNKNOWN)).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Lihat Isi Berita Acara" }));
  expect(field("Akar Permasalahan").value).toBe("Segel rusak");
  expect(readOnly()).toEqual([true, true, true, true]);
  press("Kirim Ulang");
  await closed();
  expect(decisionSend.mock.calls[1]![2]).toEqual(decisionSend.mock.calls[0]![2]);
  expect(screen.queryByText(UNKNOWN)).toBeNull();
});

it("FS12 a 429 on Kirim Ulang keeps the attempt with its message, and a stale refusal opens the fields again", async () => {
  await lose();
  decisionSend.mockRejectedValueOnce(refusal(429, "RATE_LIMITED", "Terlalu banyak permintaan"));
  press("Kirim Ulang");
  expect(await dialog().findByText(/Terlalu banyak permintaan/)).toBeTruthy();
  expect(readOnly()).toEqual([true, true, true, true]);
  decisionSend.mockRejectedValueOnce(refusal(409, "STALE_VERSION"));
  press("Kirim Ulang");
  expect(await dialog().findByText("Data lot berubah. Periksa isi terbaru, lalu simpan lagi.")).toBeTruthy();
  expect(dialog().queryByText(UNKNOWN)).toBeNull();
  expect(readOnly()).toEqual([false, false, false, false]);
  expect(field("Akar Permasalahan").value).toBe("Segel rusak");
});

it("FQ08 a save whose page read fails stays saved, and Muat Ulang reads the page again", async () => {
  const { store } = await open();
  readPage.mockRejectedValueOnce(new ApiClientError(503, "x"));
  type("Kesimpulan", "Selesai");
  press("Simpan");
  await closed();
  expect(await screen.findByText("Isi BA tersimpan. Data terbaru gagal dimuat.")).toBeTruthy();
  expect(store.get(notificationAtom).title).toBe("Isi BA BAH-202612-00001 tersimpan");
  fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
  await waitFor(() => expect(screen.queryByText(/Data terbaru gagal dimuat/)).toBeNull());
  expect(readPage).toHaveBeenCalledTimes(3);
  expect(decisionSend).toHaveBeenCalledTimes(1);
});

it.each(["Batal", "Escape", "Close"])("U4 %s closes without a question, drops the texts, and gives the focus back", async (how) => {
  const { opener } = await open();
  type("Kesimpulan", "Selesai");
  if (how === "Escape") fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  else press(how);
  await closed();
  await waitFor(() => expect(document.activeElement).toBe(opener));
  fireEvent.click(opener);
  expect(field("Kesimpulan").value).toBe("");
  expect(decisionSend).not.toHaveBeenCalled();
});

it("U4 a click outside keeps the dialog and its texts", async () => {
  await open();
  type("Kesimpulan", "Selesai");
  // Radix listens for the outside click one tick after the dialog opens.
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  fireEvent.pointerDown(document.body);
  fireEvent.click(document.body);
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  expect(field("Kesimpulan").value).toBe("Selesai");
});

// CODE review F5: the lot changes again between the refusal of the version and the read after it.
const CORRECTED_RECEIPT = { corrections: [{ slug: "k-1", kind: "RECEIVE", source_event_slug: "lot-0012", reason: "Salah", occurred_on: "2026-12-16", created_by: "qc@example.com", created_at: "2026-12-16T03:00:00.000Z" }] };
const LOCKED = "Isi Berita Acara terkunci karena BA bertanda tangan sudah diunggah.";
const qualityWith = (hold: object, lot: object = {}) => incomingWith([wireLot("lot-0012", { version: 9, decisions: [{ ...wireHold(), ...hold }], ...lot })]);
const countWith = (hold: object, lot: object = {}) => incomingWith([wireLot("lot-0012", {
  version: 9, received_qty: 1200, counts: [wireCount("qcc-hold", { outcome: "HOLD", ba_number: "BAK-202612-00001", ...hold })], ...lot,
})]);

it.each([
  ["a signed file of a quality Hold", qualityHold(7), qualityWith({ ba_files: [wireBaFile()] }), LOCKED],
  ["a signed file of a quantity Hold", countHold(7), countWith({ ba_files: [wireBaFile()] }), LOCKED],
  ["a corrected quality Hold", qualityHold(7), qualityWith({ reversed: true }), "Hold ini sudah dikoreksi, jadi isi Berita Acara tidak bisa diubah."],
  ["a corrected quantity Hold", countHold(7), countWith({ reversed: true }), "Hold ini sudah dikoreksi, jadi isi Berita Acara tidak bisa diubah."],
  ["a corrected receipt", qualityHold(7), qualityWith({}, CORRECTED_RECEIPT), "Terima fisik lot ini sudah dikoreksi, jadi isi Berita Acara tidak bisa diubah."],
])("BR6 BR8 the read after a stale version sees %s: the texts stay to copy, and only Tutup stays", async (_case, before, after, message) => {
  const send = before.items![0]!.lots[0]!.counts.length > 0 ? countSend : decisionSend;
  await open(before);
  type("Akar Permasalahan", "Segel box rusak");
  send.mockRejectedValueOnce(refusal(409, "STALE_VERSION"));
  readPage.mockResolvedValue(after);
  press("Simpan");
  await waitFor(() => expect(readOnly()).toEqual([true, true, true, true]));
  expect(field("Akar Permasalahan").value).toBe("Segel box rusak");
  expect(dialog().getByText(message)).toBeTruthy();
  expect(dialog().queryByRole("button", { name: "Simpan" })).toBeNull();
  press("Tutup");
  await closed();
  expect(send).toHaveBeenCalledTimes(1);
});

it("BR6 a deleted signed file does not lock the texts after a stale version", async () => {
  await open();
  type("Akar Permasalahan", "Segel box rusak");
  decisionSend.mockRejectedValueOnce(refusal(409, "STALE_VERSION"));
  readPage.mockResolvedValue(qualityWith({ ba_files: [{ ...wireBaFile(), deleted_at: "2026-12-16T04:00:00.000Z" }] }));
  press("Simpan");
  expect(await dialog().findByText(/^Data lot berubah\. Periksa isi terbaru/)).toBeTruthy();
  await waitFor(() => expect(dialog().getByRole("button", { name: "Simpan" })).toHaveProperty("disabled", false));
  press("Simpan");
  await closed();
  expect(decisionSend.mock.calls[1]![2]).toMatchObject({ expected_lot_version: 9, root_cause: "Segel box rusak" });
});

it("BR8 a failed read, then Muat Ulang on a corrected Hold: the dialog goes read-only", async () => {
  await open();
  type("Akar Permasalahan", "Segel box rusak");
  decisionSend.mockRejectedValueOnce(refusal(409, "STALE_VERSION"));
  readPage.mockRejectedValueOnce(new ApiClientError(503, "x"));
  press("Simpan");
  await dialog().findByRole("button", { name: "Muat Ulang" });
  readPage.mockResolvedValue(qualityWith({ reversed: true }));
  press("Muat Ulang");
  await waitFor(() => expect(readOnly()).toEqual([true, true, true, true]));
  expect(field("Akar Permasalahan").value).toBe("Segel box rusak");
  expect(dialog().queryByRole("button", { name: "Simpan" })).toBeNull();
});

// CODE review of the branch B4: the button that had the focus goes away or turns off, so the focus needs a new place (DS-O04).
describe("B4 the focus after a refused save", () => {
  /** A keyboard user: the pressed button has the focus. */
  const pressFocused = (name: string) => {
    const button = dialog().getByRole("button", { name });
    button.focus();
    fireEvent.click(button);
  };
  const focusOn = (text: string) => waitFor(() => {
    expect(document.activeElement?.textContent).toBe(text);
    expect(document.activeElement?.hasAttribute("data-form-error")).toBe(true);
  });
  const STALE = "Data lot berubah. Periksa isi terbaru, lalu simpan lagi.";
  const CORRECTED = "Hold ini sudah dikoreksi, jadi isi Berita Acara tidak bisa diubah.";

  it("an unchanged save puts it on the message", async () => {
    await open(qualityHold(7, { ...none, root_cause: "Segel rusak" }));
    pressFocused("Simpan");
    await focusOn("Belum ada perubahan");
  });

  it("a refusal without a field puts it on the message", async () => {
    await open();
    decisionSend.mockRejectedValueOnce(refusal(403, "FORBIDDEN", "Anda tidak memiliki akses"));
    type("Kesimpulan", "Selesai");
    pressFocused("Simpan");
    await focusOn("Anda tidak memiliki akses");
  });

  it("two invalid fields: the first one in reading order gets it", async () => {
    await open();
    type("Kesimpulan", "x".repeat(2001));
    type("Tindakan Perbaikan", "x".repeat(2001));
    pressFocused("Simpan");
    await waitFor(() => expect(document.activeElement).toBe(field("Tindakan Perbaikan")));
  });

  it("a corrected Hold: it is on the message while only Tutup stays", async () => {
    await open();
    decisionSend.mockRejectedValueOnce(refusal(400, "QC_STATE_INVALID", SERVER_CORRECTED));
    readPage.mockResolvedValue(qualityWith({ reversed: true }));
    type("Akar Permasalahan", "Segel rusak");
    pressFocused("Simpan");
    await waitFor(() => expect(readPage).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(document.activeElement).toBe(dialog().getByRole("alert")));
    expect(dialog().queryByRole("button", { name: "Simpan" })).toBeNull();
  });

  it("a corrected Hold on Kirim Ulang puts it on the message", async () => {
    await lose();
    decisionSend.mockRejectedValueOnce(refusal(400, "QC_STATE_INVALID", SERVER_CORRECTED));
    pressFocused("Kirim Ulang");
    await focusOn(SERVER_CORRECTED);
  });

  it("a stale version whose read fails, then Muat Ulang on a corrected Hold: it follows each message", async () => {
    await open();
    type("Akar Permasalahan", "Segel box rusak");
    decisionSend.mockRejectedValueOnce(refusal(409, "STALE_VERSION"));
    const read = Promise.withResolvers<ResponseQCIncomingDTO>();
    readPage.mockReturnValueOnce(read.promise);
    pressFocused("Simpan");
    await focusOn(STALE);
    await act(async () => read.reject(new ApiClientError(503, "x")));
    const reload = await dialog().findByRole("button", { name: "Muat Ulang" });
    await waitFor(() => expect(document.activeElement?.contains(reload) && document.activeElement.hasAttribute("data-form-error")).toBe(true));
    readPage.mockResolvedValue(qualityWith({ reversed: true }));
    pressFocused("Muat Ulang");
    await focusOn(CORRECTED);
  });

  it("the read after a stale version ends the Hold while Batal has it: it goes to the message", async () => {
    await open();
    type("Akar Permasalahan", "Segel box rusak");
    decisionSend.mockRejectedValueOnce(refusal(409, "STALE_VERSION"));
    const read = Promise.withResolvers<ResponseQCIncomingDTO>();
    readPage.mockReturnValueOnce(read.promise);
    pressFocused("Simpan");
    await focusOn(STALE);
    act(() => dialog().getByRole("button", { name: "Batal" }).focus());
    await act(async () => read.resolve(qualityWith({ reversed: true })));
    await focusOn(CORRECTED);
  });

  it("the read after a stale version leaves it in the field where the user went on", async () => {
    await open();
    type("Akar Permasalahan", "Segel box rusak");
    decisionSend.mockRejectedValueOnce(refusal(409, "STALE_VERSION"));
    const read = Promise.withResolvers<ResponseQCIncomingDTO>();
    readPage.mockReturnValueOnce(read.promise);
    pressFocused("Simpan");
    await focusOn(STALE);
    act(() => field("Kesimpulan").focus());
    await act(async () => read.reject(new ApiClientError(503, "x")));
    await dialog().findByRole("button", { name: "Muat Ulang" });
    await waitFor(() => expect(document.activeElement).toBe(field("Kesimpulan")));
  });
});

// CODE review of the branch B5: the server has one message for both corrections, and the fresh detail knows which one it is.
describe("B5 the message of a corrected Hold or receipt", () => {
  const HOLD_CORRECTED = "Hold ini sudah dikoreksi, jadi isi Berita Acara tidak bisa diubah.";
  const RECEIPT_CORRECTED = "Terima fisik lot ini sudah dikoreksi, jadi isi Berita Acara tidak bisa diubah.";
  /** A save that the server refuses. The read after it waits for the test. */
  const refuse = async (before: ResponseQCIncomingDTO) => {
    const send = before.items![0]!.lots[0]!.counts.length > 0 ? countSend : decisionSend;
    await open(before);
    type("Akar Permasalahan", "Segel rusak");
    send.mockRejectedValueOnce(refusal(400, "QC_STATE_INVALID", SERVER_CORRECTED));
    const read = Promise.withResolvers<ResponseQCIncomingDTO>();
    readPage.mockReturnValueOnce(read.promise);
    press("Simpan");
    expect((await dialog().findByRole("alert")).textContent).toBe(SERVER_CORRECTED);
    await waitFor(() => expect(readPage).toHaveBeenCalledTimes(2));
    return read;
  };
  const expectEnded = async () => {
    expect(readOnly()).toEqual([true, true, true, true]);
    expect(field("Akar Permasalahan").value).toBe("Segel rusak");
    expect(dialog().queryByRole("button", { name: "Simpan" })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(dialog().getByRole("alert")));
  };

  it.each([
    ["quality Hold", qualityHold(7), qualityWith({ reversed: true }), HOLD_CORRECTED],
    ["quantity Hold", countHold(7), countWith({ reversed: true }), HOLD_CORRECTED],
    ["receipt of a quality Hold", qualityHold(7), qualityWith({}, CORRECTED_RECEIPT), RECEIPT_CORRECTED],
    ["receipt of a quantity Hold", countHold(7), countWith({}, CORRECTED_RECEIPT), RECEIPT_CORRECTED],
  ])("a corrected %s: the message of the server, then the specific one of the fresh read", async (_case, before, after, message) => {
    const read = await refuse(before);
    await act(async () => read.resolve(after));
    await waitFor(() => expect(dialog().getByRole("alert").textContent).toBe(message));
    await expectEnded();
  });

  it("a failed read keeps the message of the server", async () => {
    const read = await refuse(qualityHold(7));
    await act(async () => read.reject(new ApiClientError(503, "x")));
    expect(dialog().getByRole("alert").textContent).toBe(SERVER_CORRECTED);
    await expectEnded();
  });
});
