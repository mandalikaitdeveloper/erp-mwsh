/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";

const { printMock, uploadMock, incomingDetail } = vi.hoisted(() => ({ printMock: vi.fn(), uploadMock: vi.fn(), incomingDetail: vi.fn() }));
vi.mock("@/lib/utils/print-host", () => ({ printHtmlInHost: printMock }));
vi.mock("@/features/qc/attachment/attachment.service", () => ({ upload: uploadMock, download: vi.fn(async () => ({ url: "https://files.example.com/ba.pdf", expires_at: new Date() })), remove: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming.service", () => ({ detail: incomingDetail }));
vi.mock("@/features/qc/incoming/incoming-decision.service", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/incoming-decision.service")>(), defectPhotoLink: vi.fn(async (_slug: string, photo: string) => ({ url: `https://files.example.com/${photo}.jpg`, expires_at: new Date() })),
  // The BA print reads every link of its decision in one call (final-decision BR52).
  // The link of the one photo of wireHold: the BA prints exactly the photos of its decision (final-decision BR52).
  decisionPhotoLinks: vi.fn(async () => ({ photos: [{ slug: "photo-1", url: "https://files.example.com/photo-1.jpg", expires_at: new Date() }] })),
}));
vi.mock("@/features/qc/penyerahan/penyerahan.service", () => ({ listLots: vi.fn(), list: vi.fn(), detail: vi.fn(), create: vi.fn(), reverse: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useBlocker: () => ({ status: "idle" }),
  Link: ({ children, to, params, search, ...rest }: { children: ReactNode; to: string; params?: Record<string, string>; search?: Record<string, string> }) =>
    <a {...rest} href={to.replace("$slug", params?.slug ?? "") + (search ? `?${new URLSearchParams(search)}` : "")}>{children}</a>,
}));

import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import * as penyerahanService from "@/features/qc/penyerahan/penyerahan.service";
import { incomingWith, wireBaFile, wireCount, wireHold, wireLot } from "../incoming/decision.fixtures";
import { lotPage, wireHoldLot, wireReadyLot } from "./penyerahan.fixtures";
import { QC_STAFF, READER, block, onSearch, openPage, tableRow } from "./penyerahan.render";

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal("ResizeObserver", ResizeObserverMock);
Element.prototype.scrollIntoView = vi.fn();

const listLots = vi.mocked(penyerahanService.listLots);
const heldIncoming = (files: Record<string, unknown>[] = []) => incomingWith([wireLot("lot-0013", { quality_status: "HOLD", decisions: [wireHold(files)] })]);
afterEach(() => { vi.resetAllMocks(); });

const RELEASE_VALUES = {
  "PO / Supplier": "PO-0012PT Pemasok", Status: "RELEASE", "Gudang tujuan": "Kandangan", "Hasil hitung": "1.000 Pcs", Issue: "3 Pcs", "Sampel & pengeluaran": "15 Pcs",
  "Sudah diserahkan": "0 Pcs", "Dapat diserahkan": "982 Pcs", Aksi: "Laporan Serahkan",
};
const HOLD_VALUES = {
  "PO / Supplier": "PO-0012PT Pemasok", Status: "Menunggu keputusan rilisHold kualitas · BAH-202612-00001 · 1.000 Pcs", "Gudang tujuan": "Kandangan", "Hasil hitung": "1.000 Pcs", Issue: "–", "Sampel & pengeluaran": "–",
  "Sudah diserahkan": "–", "Dapat diserahkan": "–", Aksi: "Laporan Unduh BA Unggah BAMenunggu Kepala QC. Cek lagi di Incoming",
};

it("AC11 AC12 AC22 shows a held and a RELEASE lot, and ISSUE 3 is not in Dapat diserahkan", async () => {
  listLots.mockResolvedValue(lotPage([wireReadyLot(), wireHoldLot()]));
  openPage(QC_STAFF);
  expect((await tableRow(/LOT-0012/)).values).toEqual({ "": "", "Lot / Item": "LOT-0012BOX PARFUM", ...RELEASE_VALUES });
  expect((await tableRow(/LOT-0013/)).values).toEqual({ "": "", "Lot / Item": "LOT-0013TUTUP BOTOL", ...HOLD_VALUES });
  expect(screen.getByText("2 lot")).toBeTruthy();
  expect(listLots.mock.calls).toEqual([[{ page: 1, take: 25 }]]);
});

it("L533 the narrow blocks show every value of the table", async () => {
  listLots.mockResolvedValue(lotPage([wireReadyLot(), wireHoldLot()]));
  openPage(QC_STAFF);
  await tableRow(/LOT-0012/);
  expect(block("Lot", /LOT-0012/).values).toEqual(RELEASE_VALUES);
  expect(block("Lot", /LOT-0013/).values).toEqual(HOLD_VALUES);
});

it("AC12 the filter Menunggu keputusan rilis asks the server for page 1, and Reset filter takes it away", async () => {
  listLots.mockResolvedValue(lotPage([wireReadyLot()]));
  openPage(QC_STAFF, { page: 3 });
  await tableRow(/LOT-0012/);
  fireEvent.click(screen.getByRole("combobox", { name: "Filter status" }));
  fireEvent.click(await screen.findByRole("option", { name: "Menunggu keputusan rilis" }));
  await waitFor(() => expect(listLots).toHaveBeenLastCalledWith({ page: 1, take: 25, status: "WAITING" }));
  fireEvent.click(screen.getByRole("button", { name: /Reset filter/ }));
  expect(onSearch).toHaveBeenLastCalledWith({ tab: "ready", page: 1, take: 25, search: undefined, status: undefined });
});

it("DS-G06 no lot, no match, a failed read, and an empty last page have their own text", async () => {
  listLots.mockResolvedValue(lotPage([]));
  openPage(READER);
  expect(await screen.findByText("Belum ada lot untuk diserahkan.")).toBeTruthy();
  fireEvent.click(screen.getByRole("combobox", { name: "Filter status" }));
  fireEvent.click(await screen.findByRole("option", { name: "RELEASE" }));
  expect(await screen.findByText("Tidak ada lot yang cocok.")).toBeTruthy();

  listLots.mockRejectedValue(new ApiClientError(500, "x"));
  fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
  expect(await screen.findByText("Gagal memuat daftar lot.")).toBeTruthy();

  listLots.mockResolvedValue(lotPage([], 25));
  fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
  fireEvent.click(await screen.findByRole("button", { name: "Ke Halaman Pertama" }));
  expect(onSearch).toHaveBeenLastCalledWith(expect.objectContaining({ tab: "ready", page: 1 }));
});

it("AC13 Unduh BA prints the BA of the HOLD from its Incoming", async () => {
  listLots.mockResolvedValue(lotPage([wireHoldLot()]));
  incomingDetail.mockResolvedValue(heldIncoming());
  openPage(READER);
  fireEvent.click(within((await tableRow(/LOT-0013/)).row).getByRole("button", { name: "Unduh BA LOT-0013" }));
  await waitFor(() => expect(printMock).toHaveBeenCalledTimes(1));
  const html = await printMock.mock.calls[0]![0]();
  expect(incomingDetail.mock.calls[0]![0]).toBe("inc-1");
  expect(html).toContain("BAH-202612-00001");
  expect(html).toContain("Tutup bocor");
  expect(html).toContain('<img src="https://files.example.com/photo-1.jpg"');
});

// form-templates BR3, AC29: this page prints the same BA as the Incoming page, with its texts and the mark of a corrected receipt.
it.each([
  ["DECISION", "BAH-202612-00001", (hold_action: object) => ({ decisions: [{ ...wireHold(), hold_action }] })],
  ["COUNT", "BAK-202612-00001", (hold_action: object) => ({ counts: [wireCount("c-1", { outcome: "HOLD", ba_number: "BAK-202612-00001", hold_action })] })],
] as const)("Unduh BA of a %s Hold prints its texts and DIBATALKAN of a corrected receipt", async (owner, ba_number, checks) => {
  listLots.mockResolvedValue(lotPage([wireHoldLot(0, { holds: [{ owner, slug: owner === "COUNT" ? "c-1" : "qcd-hold", ba_number, held_qty: 1000, ba_file_count: 0 }] })]));
  const texts = { root_cause: "Segel box rusak", corrective_action: null, preventive_action: null, conclusion: "Barang diretur" };
  const corrections = [{ slug: "k-1", kind: "RECEIVE", source_event_slug: "lot-0013", reason: "Salah", occurred_on: "2026-12-16", created_by: "qc@example.com", created_at: "2026-12-16T03:00:00.000Z" }];
  incomingDetail.mockResolvedValue(incomingWith([wireLot("lot-0013", { ...checks(texts), corrections })]));
  openPage(READER);
  fireEvent.click(within((await tableRow(/LOT-0013/)).row).getByRole("button", { name: /^Unduh BA/ }));
  await waitFor(() => expect(printMock).toHaveBeenCalledTimes(1));
  const html = await printMock.mock.calls[0]![0]();
  for (const text of [ba_number, "Segel box rusak", "Barang diretur", 'aria-hidden="true">DIBATALKAN<']) expect(html).toContain(text);
});

// CODE review F2: the row can be older than the correction, and the print reads the Incoming again.
it("BR8 Unduh BA of a Hold that was corrected after the list loaded prints DIBATALKAN", async () => {
  listLots.mockResolvedValue(lotPage([wireHoldLot()]));
  incomingDetail.mockResolvedValue(incomingWith([wireLot("lot-0013", { decisions: [{ ...wireHold(), reversed: true }] })]));
  openPage(READER);
  fireEvent.click(within((await tableRow(/LOT-0013/)).row).getByRole("button", { name: "Unduh BA LOT-0013" }));
  await waitFor(() => expect(printMock).toHaveBeenCalledTimes(1));
  expect(await printMock.mock.calls[0]![0]()).toContain('aria-hidden="true">DIBATALKAN<');
});

// CODE review R3-1: a refused read of the Incoming can mean that the row is no longer for this account.
it.each([[403, 2], [404, 2], [503, 1]])("R3-1 a %i of the read of Unduh BA prints nothing, and the list is read %i time(s)", async (status, reads) => {
  listLots.mockResolvedValue(lotPage([wireHoldLot()]));
  incomingDetail.mockRejectedValue(new ApiClientError(status, "Ditolak"));
  printMock.mockImplementation(async (render: () => Promise<string>) => { await render(); });
  const store = openPage(READER);
  fireEvent.click(within((await tableRow(/LOT-0013/)).row).getByRole("button", { name: "Unduh BA LOT-0013" }));
  await waitFor(() => expect(store.get(errorAtom)?.message).toBe("Ditolak"));
  await waitFor(() => expect(listLots).toHaveBeenCalledTimes(reads));
  expect(incomingDetail).toHaveBeenCalledTimes(1);
});

const chooseReport = async (name: string) => {
  fireEvent.keyDown(within((await tableRow(/LOT-0013/)).row).getByRole("button", { name: "Laporan LOT-0013" }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name }));
};

it("BR14 Laporan prints the result of the quality check of a lot on HOLD, and says when the count has none", async () => {
  listLots.mockResolvedValue(lotPage([wireHoldLot()]));
  incomingDetail.mockResolvedValue(heldIncoming());
  printMock.mockImplementation(async (render: () => Promise<string>) => render());
  const store = openPage(READER);
  await chooseReport("Unduh Laporan Kualitas");
  await waitFor(() => expect(printMock).toHaveBeenCalledTimes(1));
  const html = await printMock.mock.results[0]!.value;
  for (const text of ["Laporan Kualitas", "HOLD", "9 dari 80 unit", "Tutup bocor"]) expect(html).toContain(text);
  expect(html).not.toContain("Total Good");
  await chooseReport("Unduh Laporan Kuantitas");
  await waitFor(() => expect(store.get(errorAtom)?.message).toContain("Laporan Kuantitas belum ada"));
});

// CODE review R5-1: the refused BA read stops the waiting read of the report, and the cache still has the Incoming of an earlier report.
it.each([403, 404])("R5-1 a %i of Unduh BA while Laporan waits prints neither, and a later read prints again", async (status) => {
  const late = Promise.withResolvers<ReturnType<typeof heldIncoming>>();
  const prints: string[] = [];
  const messages: (string | undefined)[] = [];
  listLots.mockResolvedValue(lotPage([wireHoldLot()]));
  printMock.mockImplementation(async (render: () => Promise<string>) => { prints.push(await render()); });
  incomingDetail.mockResolvedValueOnce(heldIncoming()).mockReturnValueOnce(late.promise).mockRejectedValueOnce(new ApiClientError(status, "Ditolak"));
  const store = openPage(READER);
  store.sub(errorAtom, () => messages.push(store.get(errorAtom)?.message));
  await chooseReport("Unduh Laporan Kualitas");
  await waitFor(() => expect(prints).toHaveLength(1));

  await waitFor(async () => expect(within((await tableRow(/LOT-0013/)).row).getByRole<HTMLButtonElement>("button", { name: "Laporan LOT-0013" }).disabled).toBe(false));
  await chooseReport("Unduh Laporan Kualitas");
  await waitFor(() => expect(incomingDetail).toHaveBeenCalledTimes(2));
  fireEvent.click(within((await tableRow(/LOT-0013/)).row).getByRole("button", { name: "Unduh BA LOT-0013" }));
  await waitFor(() => expect(messages).toContain("Ditolak"));
  await act(async () => late.resolve(heldIncoming()));
  expect(printMock).toHaveBeenCalledTimes(3);
  expect(prints).toHaveLength(1);
  expect([...messages].sort()).toEqual(["Ditolak", "Gagal menyiapkan cetak. Coba lagi."]);

  incomingDetail.mockResolvedValue(heldIncoming());
  await chooseReport("Unduh Laporan Kualitas");
  await waitFor(() => expect(prints).toHaveLength(2));
  expect(prints[1]).toContain("Laporan Kualitas");
  expect(incomingDetail).toHaveBeenCalledTimes(4);
});

it("a HOLD that a correction removed gives a message and no print", async () => {
  listLots.mockResolvedValue(lotPage([wireHoldLot()]));
  incomingDetail.mockResolvedValue(incomingWith([wireLot("lot-0013")]));
  printMock.mockImplementation(async (render: () => Promise<string>) => { await render(); });
  const store = openPage(READER);
  fireEvent.click(within((await tableRow(/LOT-0013/)).row).getByRole("button", { name: "Unduh BA LOT-0013" }));
  await waitFor(() => expect(store.get(errorAtom)).toMatchObject({ message: "BA tidak ditemukan. Muat ulang halaman." }));
});

it("AC13 Unggah BA sends the file with the version of the lot, and the list reads again", async () => {
  listLots.mockResolvedValueOnce(lotPage([wireHoldLot()])).mockResolvedValue(lotPage([wireHoldLot(1)]));
  uploadMock.mockResolvedValue({ slug: "ba-1", owner_version: 3 });
  openPage(QC_STAFF);
  fireEvent.click(within((await tableRow(/LOT-0013/)).row).getByRole("button", { name: "Unggah BA LOT-0013" }));
  const dialog = screen.getByRole("dialog", { name: "Unggah BA BAH-202612-00001" });
  fireEvent.change(within(dialog).getByLabelText("File BA bertanda tangan"), { target: { files: [new File(["%PDF"], "ba.pdf", { type: "application/pdf" })] } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Unggah" }));
  await waitFor(() => expect(uploadMock).toHaveBeenCalledWith("DECISION", "qcd-hold", expect.objectContaining({ document_type: "BERITA_ACARA", expected_version: 2 }), expect.any(Function)));
  // The row stays on HOLD and leads to the decision.
  const { row, values } = await waitFor(async () => {
    const found = await tableRow(/LOT-0013/);
    expect(found.values.Aksi).toBe("Laporan Unduh BA Lihat BAMenunggu Kepala QC. Cek lagi di Incoming");
    return found;
  });
  expect(values.Status).toContain("Menunggu keputusan rilis");
  expect(within(row).getByRole("link", { name: "Cek lagi di Incoming" }).getAttribute("href")).toBe("/qc/incoming/inc-1");
  expect(within(row).queryByRole("button", { name: /Unggah BA/ })).toBeNull();
});

const openUpload = async () => {
  fireEvent.click(within((await tableRow(/LOT-0013/)).row).getByRole("button", { name: "Unggah BA LOT-0013" }));
  return within(screen.getByRole("dialog", { name: "Unggah BA BAH-202612-00001" }));
};
const sendFiles = (dialog: Awaited<ReturnType<typeof openUpload>>, ...names: string[]) => {
  fireEvent.change(dialog.getByLabelText("File BA bertanda tangan"), { target: { files: names.map((name) => new File(["%PDF"], name, { type: "application/pdf" })) } });
  fireEvent.click(dialog.getByRole("button", { name: "Unggah" }));
};
const stale = () => new ApiClientError(409, "Data berubah", { code: "STALE_VERSION" });
const NONE_STORED = "Data lot berubah. Tidak ada file dari pilihan ini yang terunggah untuk BA BAH-202612-00001. Periksa file yang sudah tersimpan dan cocokkan BA terbaru dengan BA yang ditandatangani, lalu unggah file yang belum ada.";
const SOME_STORED = "Data lot berubah. 1 dari 2 file pilihan ini terunggah untuk BA BAH-202612-00001. Periksa file yang tersimpan, lalu unggah sisanya dari halaman Incoming.";

it("AC7 Unggah BA says before the upload that it locks the texts", async () => {
  listLots.mockResolvedValue(lotPage([wireHoldLot()]));
  openPage(QC_STAFF);
  expect((await openUpload()).getByText("Sesudah BA diunggah, isi Berita Acara (akar permasalahan, tindakan, kesimpulan) terkunci.")).toBeTruthy();
});

it("AB7 another account stored a file first: the first file is refused, and the notice does not say that the BA has no file", async () => {
  listLots.mockResolvedValueOnce(lotPage([wireHoldLot()])).mockResolvedValue(lotPage([wireHoldLot(1, { version: 3 })]));
  uploadMock.mockRejectedValueOnce(stale());
  openPage(QC_STAFF);
  sendFiles(await openUpload(), "ba.pdf");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByRole("alert").textContent).toBe(NONE_STORED);
  // The list loads again and offers the stored file, and no second upload.
  await waitFor(async () => expect((await tableRow(/LOT-0013/)).values.Aksi).toContain("Lihat BA"));
  expect(screen.queryByRole("button", { name: /^Unggah BA/ })).toBeNull();
  expect(screen.getByRole("alert").textContent).toBe(NONE_STORED);
});

it("AB7 the notice stays when the lot left the list, and it counts the stored files of this choice", async () => {
  listLots.mockResolvedValueOnce(lotPage([wireHoldLot()])).mockResolvedValue(lotPage([]));
  uploadMock.mockResolvedValueOnce({ slug: "ba-1", owner_version: 3 }).mockRejectedValueOnce(stale());
  openPage(QC_STAFF);
  sendFiles(await openUpload(), "hal-1.pdf", "hal-2.pdf");
  expect(await screen.findByText("Belum ada lot untuk diserahkan.")).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(SOME_STORED));
  expect(uploadMock.mock.calls.map((call) => call[2].expected_version)).toEqual([2, 3]);
});

const uploadButton = async () => within((await tableRow(/LOT-0013/)).row).getByRole<HTMLButtonElement>("button", { name: "Unggah BA LOT-0013" });

// CODE review F4.
it("AB7 while the list reads again no opening starts on the refused version, and the next one sends the fresh version", async () => {
  const late = Promise.withResolvers<ReturnType<typeof lotPage>>();
  listLots.mockResolvedValueOnce(lotPage([wireHoldLot()])).mockReturnValue(late.promise);
  uploadMock.mockRejectedValueOnce(stale()).mockResolvedValue({ slug: "ba-1", owner_version: 4 });
  openPage(QC_STAFF);
  sendFiles(await openUpload(), "ba.pdf");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect((await uploadButton()).disabled).toBe(true);
  fireEvent.click(await uploadButton());
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByText(NONE_STORED)).toBeTruthy();

  late.resolve(lotPage([wireHoldLot(0, { version: 3 })]));
  await waitFor(async () => expect((await uploadButton()).disabled).toBe(false));
  sendFiles(await openUpload(), "ba.pdf");
  await waitFor(() => expect(uploadMock.mock.calls.map((call) => call[2].expected_version)).toEqual([2, 3]));
});

it("AB7 a failed read of the list keeps the notice with its own Muat Ulang", async () => {
  listLots.mockResolvedValueOnce(lotPage([wireHoldLot()])).mockRejectedValue(new ApiClientError(503, "x"));
  uploadMock.mockRejectedValueOnce(stale());
  openPage(QC_STAFF);
  sendFiles(await openUpload(), "ba.pdf");
  expect(await screen.findByText("Gagal memuat daftar lot.")).toBeTruthy();
  const notice = () => within(screen.getByText(NONE_STORED).closest<HTMLElement>('[role="alert"]')!);
  listLots.mockResolvedValue(lotPage([wireHoldLot(0, { version: 3 })]));
  fireEvent.click(await notice().findByRole("button", { name: "Muat Ulang" }));
  await waitFor(async () => expect((await uploadButton()).disabled).toBe(false));
  await waitFor(() => expect(notice().queryByRole("button", { name: "Muat Ulang" })).toBeNull());
});

it("R2-3 AB7 a list that still has the refused version keeps Muat Ulang, and a lot that left the list needs none", async () => {
  listLots.mockResolvedValue(lotPage([wireHoldLot()]));
  uploadMock.mockRejectedValueOnce(stale());
  openPage(QC_STAFF);
  sendFiles(await openUpload(), "ba.pdf");
  const notice = () => within(screen.getByText(NONE_STORED).closest<HTMLElement>('[role="alert"]')!);
  await waitFor(() => expect(listLots).toHaveBeenCalledTimes(2));
  const again = await notice().findByRole("button", { name: "Muat Ulang" });
  expect((await uploadButton()).disabled).toBe(true);
  listLots.mockResolvedValue(lotPage([]));
  fireEvent.click(again);
  expect(await screen.findByText("Belum ada lot untuk diserahkan.")).toBeTruthy();
  await waitFor(() => expect(notice().queryByRole("button", { name: "Muat Ulang" })).toBeNull());
});

// CODE review R4-2: each filter has its own list, and an older list can still hold the refused version.
it("R4-2 AB7 a filtered list with the refused version stays blocked after the notice ended, until its read has the next version", async () => {
  const other = (version: number) => wireHoldLot(0, { slug: "lot-0014", lot_code: "LOT-0014", version });
  const late = Promise.withResolvers<ReturnType<typeof lotPage>>();
  const filter = async (name: string) => {
    fireEvent.click(screen.getByRole("combobox", { name: "Filter status" }));
    fireEvent.click(await screen.findByRole("option", { name }));
  };
  listLots.mockResolvedValue(lotPage([wireHoldLot(0, { version: 7 }), other(4)]));
  uploadMock.mockRejectedValueOnce(stale());
  openPage(QC_STAFF);
  await tableRow(/LOT-0013/);
  await filter("Menunggu keputusan rilis");
  await waitFor(() => expect(listLots).toHaveBeenCalledTimes(2));
  await tableRow(/LOT-0013/);
  fireEvent.click(screen.getByRole("button", { name: /Reset filter/ }));
  await waitFor(() => expect(listLots).toHaveBeenCalledTimes(3));

  listLots.mockResolvedValue(lotPage([wireHoldLot(0, { version: 8 }), other(4)]));
  sendFiles(await openUpload(), "ba.pdf");
  await waitFor(async () => expect((await uploadButton()).disabled).toBe(false));
  fireEvent.click(within((await tableRow(/LOT-0014/)).row).getByRole("button", { name: "Unggah BA LOT-0014" }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Batal" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.queryByText(NONE_STORED)).toBeNull();

  listLots.mockReturnValue(late.promise);
  await filter("Menunggu keputusan rilis");
  expect((await uploadButton()).disabled).toBe(true);
  fireEvent.click(await uploadButton());
  expect(screen.queryByRole("dialog")).toBeNull();
  const reads = listLots.mock.calls.length;
  fireEvent.click(within(await screen.findByRole("alert")).getByRole("button", { name: "Muat Ulang" }));
  await waitFor(() => expect(listLots).toHaveBeenCalledTimes(reads + 1));

  late.resolve(lotPage([wireHoldLot(0, { version: 8 }), other(4)]));
  await waitFor(async () => expect((await uploadButton()).disabled).toBe(false));
  expect(screen.queryByRole("alert")).toBeNull();
  expect(uploadMock.mock.calls.map((call) => call[2].expected_version)).toEqual([7]);
});

it("Lihat BA opens the signed files of the HOLD", async () => {
  listLots.mockResolvedValue(lotPage([wireHoldLot(1)]));
  incomingDetail.mockResolvedValue(heldIncoming([wireBaFile()]));
  openPage(READER);
  fireEvent.click(within((await tableRow(/LOT-0013/)).row).getByRole("button", { name: "Lihat BA LOT-0013" }));
  expect(await within(screen.getByRole("dialog", { name: "BA BAH-202612-00001" })).findByRole("button", { name: "Lihat ba-1.pdf" })).toBeTruthy();
});

it("permission matrix: a reader has no upload, no selection, and no Serahkan", async () => {
  listLots.mockResolvedValue(lotPage([wireReadyLot(), wireHoldLot()]));
  openPage(READER);
  expect((await tableRow(/LOT-0013/)).values.Aksi).toBe("Laporan Unduh BAMenunggu Kepala QC. Cek lagi di Incoming");
  expect((await tableRow(/LOT-0012/)).values.Aksi).toBe("Laporan");
  expect(screen.queryByRole("button", { name: /Serahkan/ })).toBeNull();
  expect(screen.queryByRole("checkbox")).toBeNull();
});
it("final-decision BR36: Kepala QC gets Putuskan for each open step, and nobody else does", async () => {
  const counted = { owner: "COUNT", slug: "qcc-1", ba_number: "BAK-202612-00001", held_qty: 1000, ba_file_count: 0 };
  const quality = { owner: "DECISION", slug: "qcd-hold", ba_number: "BAH-202612-00001", held_qty: 1000, ba_file_count: 0 };
  listLots.mockResolvedValue(lotPage([
    wireHoldLot(), wireHoldLot(0, { slug: "lot-0014", lot_code: "LOT-0014", holds: [counted, quality] }), wireHoldLot(0, { slug: "lot-0015", lot_code: "LOT-0015", holds: [] }),
  ]));
  openPage([...READER, "qc:incoming:count", "qc:incoming:decide", "qc:incoming:release"]);
  expect((await tableRow(/LOT-0013/)).values.Aksi).toBe("PutuskanLaporan Unduh BA Unggah BA");
  expect((await tableRow(/LOT-0014/)).values).toMatchObject({
    "Hasil hitung": "–", Aksi: "Putuskan Kuantitas Putuskan KualitasLaporan Unduh BA Kuantitas Unggah BA Kuantitas Unduh BA Kualitas Unggah BA Kualitas",
  });
  const ready = await tableRow(/LOT-0015/);
  expect(ready.values).toMatchObject({ Status: "Menunggu keputusan rilisCek kuantitas dan kualitas selesai", Aksi: "PutuskanLaporan" });
  expect(within(ready.row).getByRole("link", { name: "Putuskan LOT-0015" }).getAttribute("href")).toBe("/qc/incoming/inc-1?lot=lot-0015&step=final");
});

it("permission matrix: Penyerahan read alone shows the lot codes as text", async () => {
  listLots.mockResolvedValue(lotPage([wireReadyLot(), wireHoldLot()]));
  openPage(["qc:penyerahan:read", "purchase:po:local:read"]);
  expect((await tableRow(/LOT-0013/)).values.Aksi).toBe("");
  expect(screen.queryByRole("link")).toBeNull();
});
