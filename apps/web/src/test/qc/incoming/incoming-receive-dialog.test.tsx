/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ApiClientError } from "@/lib/api";
import { ResponseQCIncomingSchema, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import { wireIncoming, wireItemFields } from "@/test/qc/qc.fixtures";
import { setupQueryClient } from "@/test/qc/qc.render";
import * as service from "@/features/qc/incoming/incoming.service";
import { useIncomingReceive, useIncomingReceiveSlot } from "@/features/qc/incoming/use.incoming";

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);

vi.mock("@/components/ui/form/date-picker", () => import("@/test/purchase/tracking/date-picker.stub"));
vi.mock("@/components/ui/form/select", () => import("@/test/purchase/tracking/select.stub"));
let receiveMock: MockInstance<typeof service.receive>;
// The Tujuan choices come from the QC destination lookup (BR14, FS01-B1): RM warehouses and one FG warehouse.
const DESTINATIONS = [
  { slug: "gudang-rm-a", name: "Gudang RM A", kind: "RM" as const },
  { slug: "gudang-rm-b", name: "Gudang RM B", kind: "RM" as const },
  { slug: "gudang-fg-a", name: "Gudang FG A", kind: "FG" as const },
];

import { IncomingReceiveDialog } from "@/features/qc/incoming/components/incoming-receive-dialog";
import type { ComponentProps, ReactNode } from "react";

// The page owns the receive attempt (FS12-1): the host holds the slot and the real hook, as the incoming page does.
function ReceiveHost({ incoming, onOpenChange }: { incoming: ResponseQCIncomingDTO; onOpenChange: (open: boolean) => void }): ReactNode {
  const slot = useIncomingReceiveSlot();
  const receive = useIncomingReceive(incoming.slug, slot);
  return <IncomingReceiveDialog open onOpenChange={onOpenChange} incoming={incoming} receive={receive} reload={async () => true} />;
}

const PACKING_LIST_REQUIRED = "File Packing List wajib diunggah";

const attachmentOf = (slug: string, title: string, document_type: ResponseQCAttachmentDTO["document_type"]): ResponseQCAttachmentDTO => ({
  slug,
  owner_type: "INCOMING",
  document_type,
  title,
  original_name: `${slug}.pdf`,
  mime_type: "application/pdf",
  size_bytes: 2048,
  uploaded_by: "purchase@example.com",
  created_at: new Date("2026-12-08T03:00:00.000Z"),
  deleted_at: null,
});

const packingList = attachmentOf("att-pl", "Packing List SJ-02", "PACKING_LIST");
const storedSj = attachmentOf("sj-0123", "Surat Jalan SJ-01", "DELIVERY_NOTE");

const item = {
  slug: "item-a",
  po_item_slug: "po-item-a",
  ...wireItemFields({ sku: "RM-A", name: "Bahan A", unit: "KG" }),
  item_unit_qty: 100,
  delivery_note_qty: 100,
  allocated_qty: 100,
  received_qty: 0,
  accepted_qty: 0,
  difference_qty: 0,
  lots: [],
};

// The AC1 arrival: Packing List only, no SJ number, no SJ date.
const plOnlyIncoming = (): ResponseQCIncomingDTO => ResponseQCIncomingSchema.parse({
  ...wireIncoming,
  status: "AWAITING_RECEIPT",
  delivery_note_number: null,
  delivery_note_date: null,
  received_on: null,
  items: [item],
  timeline: [],
  attachments: [packingList],
});

// An arrival with both documents, SJ-01, and 2026-12-08.
const storedSjIncoming = (): ResponseQCIncomingDTO => ResponseQCIncomingSchema.parse({
  ...wireIncoming,
  status: "AWAITING_RECEIPT",
  delivery_note_number: "SJ-01",
  delivery_note_date: "2026-12-08",
  received_on: null,
  items: [item],
  timeline: [],
  attachments: [storedSj, packingList],
});

// An arrival from before the Packing List rule: a Surat Jalan only (final-decision BR24).
const sjOnlyIncoming = (): ResponseQCIncomingDTO => ResponseQCIncomingSchema.parse({ ...storedSjIncoming(), attachments: [storedSj] });

const dialog = () => within(screen.getByRole("dialog"));
/** "N box @ X" of the item, as the Packing List states it (final-decision BR22). */
const enterBoxes = (boxes: string, content: string, line = "") => {
  fireEvent.change(dialog().getByRole("spinbutton", { name: `Jumlah Box Bahan A${line}` }), { target: { value: boxes } });
  fireEvent.change(dialog().getByRole("spinbutton", { name: `Isi per Box Bahan A${line}` }), { target: { value: content } });
};
const submit = () => fireEvent.click(dialog().getByRole("button", { name: "Terima ke Gudang QC" }));
const chooseFile = (name: string, area: "Surat Jalan" | "Packing List" = "Surat Jalan") => {
  const input = document.querySelector<HTMLInputElement>(`input[type="file"][aria-label="File Tambah file ${area}"]`);
  if (!input) throw new Error("file input not rendered");
  fireEvent.change(input, { target: { files: [new File(["%PDF-1.7"], name, { type: "application/pdf" })] } });
};

/** The Surat Jalan of an arrival that has none (final-decision BR24). */
const enterSj = () => {
  fireEvent.change(dialog().getByLabelText(/Nomor SJ/), { target: { value: "SJ-01" } });
  fireEvent.change(dialog().getByLabelText(/Tanggal SJ/), { target: { value: "2026-12-08" } });
  chooseFile("SJ-01.pdf");
};

beforeEach(() => {
  receiveMock = vi.spyOn(service, "receive");
  vi.spyOn(service, "destinationWarehouses").mockResolvedValue(DESTINATIONS);
  // The form starts with today in Asia/Jakarta: pin the clock so the date defaults are fixed (rule L183).
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-10T03:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("IncomingReceiveDialog documents before the receive (final-decision BR24)", () => {
  it("AC7: receives a Packing List only arrival with SJ-01, 2026-12-08, and one SJ file, and sends them", async () => {
    const { wrapper } = setupQueryClient();
    const onOpenChange = vi.fn();
    receiveMock.mockResolvedValueOnce(storedSjIncoming());
    render(<ReceiveHost onOpenChange={onOpenChange} incoming={plOnlyIncoming()} />, { wrapper });
    enterBoxes("10", "10");

    fireEvent.change(dialog().getByLabelText(/Nomor SJ/), { target: { value: "SJ-01" } });
    fireEvent.change(dialog().getByLabelText(/Tanggal SJ/), { target: { value: "2026-12-08" } });
    chooseFile("SJ-01.pdf");
    submit();

    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    const body = receiveMock.mock.calls[0]?.[1];
    expect(body.delivery_note_number).toBe("SJ-01");
    expect(body.delivery_note_date).toBe("2026-12-08");
    expect(body?.sj_files?.map((selection: { file: File }) => selection.file.name)).toEqual(["SJ-01.pdf"]);
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it("AC32: the SJ number, date, and file are required, and each error is on its field", async () => {
    const { wrapper } = setupQueryClient();
    render(<ReceiveHost onOpenChange={vi.fn()} incoming={plOnlyIncoming()} />, { wrapper });
    enterBoxes("10", "10");
    submit();

    expect(await dialog().findByText("Nomor SJ wajib diisi")).toBeDefined();
    expect(dialog().getByText("Tanggal SJ wajib diisi")).toBeDefined();
    expect(dialog().getByRole("group", { name: "Tambah file Surat Jalan" }).textContent).toContain("File Surat Jalan wajib diunggah");
    expect(receiveMock).not.toHaveBeenCalled();
  });

  it("AC32: shows a QC_SJ_REQUIRED of the server on its fields", async () => {
    const details = [{ path: ["sj_files"], message: "File Surat Jalan wajib dilampirkan" }];
    receiveMock.mockRejectedValueOnce(new ApiClientError(400, "File Surat Jalan wajib dilampirkan", { code: "QC_SJ_REQUIRED", details }));
    const { wrapper } = setupQueryClient();
    render(<ReceiveHost onOpenChange={vi.fn()} incoming={plOnlyIncoming()} />, { wrapper });
    enterBoxes("10", "10");
    enterSj();
    submit();
    const message = await screen.findByText("File Surat Jalan wajib dilampirkan");
    expect(dialog().getByRole("group", { name: "Tambah file Surat Jalan" }).contains(message)).toBe(true);
  });

  it("AC33: refuses an arrival without a Packing List, and sends the new file after it is chosen", async () => {
    const { wrapper } = setupQueryClient();
    receiveMock.mockResolvedValueOnce(storedSjIncoming());
    render(<ReceiveHost onOpenChange={vi.fn()} incoming={sjOnlyIncoming()} />, { wrapper });
    enterBoxes("10", "10");
    submit();
    expect((await screen.findByRole("alert")).textContent).toBe(PACKING_LIST_REQUIRED);
    expect(receiveMock).not.toHaveBeenCalled();

    chooseFile("PL-01.pdf", "Packing List");
    expect(screen.queryByText(PACKING_LIST_REQUIRED)).toBeNull();
    submit();
    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    const body = receiveMock.mock.calls[0]?.[1];
    expect(body.packing_list_files?.map((selection: { file: File }) => selection.file.name)).toEqual(["PL-01.pdf"]);
    expect(body).toMatchObject({ delivery_note_number: "SJ-01", delivery_note_date: "2026-12-08", sj_files: [] });
  });

  it("AC33: maps a server QC_PACKING_LIST_REQUIRED to the Packing List area and keeps the dialog open", async () => {
    receiveMock.mockRejectedValueOnce(new ApiClientError(400, "File Packing List wajib dilampirkan", { code: "QC_PACKING_LIST_REQUIRED" }));
    const { wrapper } = setupQueryClient();
    const onOpenChange = vi.fn();
    render(<ReceiveHost onOpenChange={onOpenChange} incoming={plOnlyIncoming()} />, { wrapper });
    enterBoxes("10", "10");
    enterSj();
    submit();

    const message = await screen.findByText(PACKING_LIST_REQUIRED);
    expect(dialog().getByRole("group", { name: "Tambah file Packing List" }).contains(message)).toBe(true);
    expect(receiveMock).toHaveBeenCalledTimes(1);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("a stored SJ number and SJ date cannot be emptied, because the receive keeps them", async () => {
    const { wrapper } = setupQueryClient();
    render(<ReceiveHost onOpenChange={vi.fn()} incoming={storedSjIncoming()} />, { wrapper });
    enterBoxes("10", "10");
    fireEvent.change(dialog().getByLabelText(/Nomor SJ/), { target: { value: " " } });
    fireEvent.change(dialog().getByLabelText(/Tanggal SJ/), { target: { value: "" } });
    submit();

    expect(await dialog().findByText("Nomor SJ sudah tersimpan (SJ-01) dan tidak bisa dikosongkan")).toBeDefined();
    expect(dialog().getByText("Tanggal SJ wajib diisi")).toBeDefined();
    expect(receiveMock).not.toHaveBeenCalled();
  });

  it("AC10: shows the server SJ date message on the receive date when the receive is on 2026-12-10 and the SJ date is 2026-12-11", async () => {
    receiveMock.mockRejectedValueOnce(new ApiClientError(400, "Tanggal terima tidak boleh sebelum tanggal SJ", { code: "STOCK_DATE_INVALID" }));
    const { wrapper } = setupQueryClient();
    render(<ReceiveHost onOpenChange={vi.fn()} incoming={plOnlyIncoming()} />, { wrapper });
    enterBoxes("10", "10");

    fireEvent.change(dialog().getByLabelText(/Tanggal terima fisik/), { target: { value: "2026-12-10" } });
    fireEvent.change(dialog().getByLabelText(/Nomor SJ/), { target: { value: "SJ-01" } });
    fireEvent.change(dialog().getByLabelText(/Tanggal SJ/), { target: { value: "2026-12-11" } });
    chooseFile("SJ-01.pdf");
    submit();

    const message = await dialog().findByText("Tanggal terima tidak boleh sebelum tanggal SJ");
    expect(screen.getByLabelText(/Tanggal terima fisik/).closest("div")?.contains(message)).toBe(true);
  });
});

describe("IncomingReceiveDialog stored documents (AC18, AC19, AC20)", () => {
  it("AC18: lists the stored Packing List in its section, and the Surat Jalan is empty", () => {
    const { wrapper } = setupQueryClient();
    render(<ReceiveHost onOpenChange={vi.fn()} incoming={plOnlyIncoming()} />, { wrapper });

    expect(dialog().getByText("Packing List tersimpan")).toBeDefined();
    expect(within(dialog().getByRole("group", { name: "Packing List" })).getByText("att-pl.pdf")).toBeDefined();
    // The file is there, so its upload area opens only on request.
    expect(dialog().queryByRole("group", { name: "Tambah file Packing List" })).toBeNull();
    fireEvent.click(dialog().getByRole("button", { name: "Tambah file Packing List" }));
    expect(dialog().getByRole("group", { name: "Tambah file Packing List" })).toBeDefined();
    const sj = within(dialog().getByRole("group", { name: "Surat Jalan" }));
    expect((sj.getByLabelText(/Nomor SJ/) as HTMLInputElement).value).toBe("");
    expect((sj.getByLabelText(/Tanggal SJ/) as HTMLInputElement).value).toBe("");
    expect(sj.queryByText("Dokumen tersimpan")).toBeNull();
  });

  it("AC19: lists every stored document, the SJ and the Packing List, with the SJ data prefilled", () => {
    const { wrapper } = setupQueryClient();
    const both = ResponseQCIncomingSchema.parse({ ...storedSjIncoming(), attachments: [storedSj, packingList] });
    render(<ReceiveHost onOpenChange={vi.fn()} incoming={both} />, { wrapper });
    enterBoxes("10", "10");

    expect(dialog().getByText("sj-0123.pdf")).toBeDefined();
    expect(dialog().getByText("att-pl.pdf")).toBeDefined();
    expect(dialog().getByText("sj-0123.pdf").closest("li")?.textContent).toContain("Surat Jalan");
    expect(dialog().getByText("att-pl.pdf").closest("li")?.textContent).toContain("Packing List");
    expect((dialog().getByLabelText(/Nomor SJ/) as HTMLInputElement).value).toBe("SJ-01");
    expect((dialog().getByLabelText(/Tanggal SJ/) as HTMLInputElement).value).toBe("2026-12-08");
  });

  it("does not list a deleted document", () => {
    const { wrapper } = setupQueryClient();
    const deleted = { ...packingList, deleted_at: new Date("2026-12-09T03:00:00.000Z") };
    render(<ReceiveHost onOpenChange={vi.fn()} incoming={ResponseQCIncomingSchema.parse({ ...storedSjIncoming(), attachments: [storedSj, deleted] })} />, { wrapper });
    enterBoxes("10", "10");
    expect(dialog().queryByText("att-pl.pdf")).toBeNull();
  });

  it("AC20: shows a 422 detail at received_on on the receive date field", async () => {
    const message = "Tanggal terima tidak boleh sebelum tanggal kirim 12 Des 2026.";
    receiveMock.mockRejectedValueOnce(new ApiClientError(422, "Validasi gagal", { success: false, details: [{ path: ["received_on"], message }] }));
    const { wrapper } = setupQueryClient();
    const onOpenChange = vi.fn();
    render(<ReceiveHost onOpenChange={onOpenChange} incoming={storedSjIncoming()} />, { wrapper });
    enterBoxes("10", "10");

    fireEvent.change(dialog().getByLabelText(/Tanggal terima fisik/), { target: { value: "2026-12-11" } });
    submit();

    const shown = await dialog().findByText(message);
    expect(screen.getByLabelText(/Tanggal terima fisik/).closest("div")?.contains(shown)).toBe(true);
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});

describe("IncomingReceiveDialog stored Surat Jalan (AC11)", () => {
  it("AC11: shows SJ-01 and 2026-12-08, lists the stored SJ file, and receives without a new file", async () => {
    receiveMock.mockResolvedValueOnce(storedSjIncoming());
    const { wrapper } = setupQueryClient();
    render(<ReceiveHost onOpenChange={vi.fn()} incoming={storedSjIncoming()} />, { wrapper });
    enterBoxes("10", "10");

    expect((dialog().getByLabelText(/Nomor SJ/) as HTMLInputElement).value).toBe("SJ-01");
    expect((dialog().getByLabelText(/Tanggal SJ/) as HTMLInputElement).value).toBe("2026-12-08");
    expect(dialog().getByText("Dokumen tersimpan")).toBeDefined();
    expect(dialog().getByText("sj-0123.pdf")).toBeDefined();
    expect(dialog().queryByRole("group", { name: /^Tambah file/ })).toBeNull();

    submit();

    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    const body = receiveMock.mock.calls[0]?.[1];
    expect(body.delivery_note_number).toBe("SJ-01");
    expect(body.delivery_note_date).toBe("2026-12-08");
    expect(body.sj_files).toEqual([]);
    expect(screen.queryByText(PACKING_LIST_REQUIRED)).toBeNull();
  });
});

// Part B: the destination of each item (BR14). A DIRECT arrival stores the destination per item.
const directItem = { ...item, destination_warehouse: { slug: "gudang-rm-a", name: "Gudang RM A", kind: "RM" as const } };
// The Tujuan options load from the lookup: wait until the select lists them, then read or change it.
const destinationSelect = async (label: string): Promise<HTMLSelectElement> => {
  const select = (await dialog().findByLabelText(label)) as HTMLSelectElement;
  await waitFor(() => expect(select.options.length).toBeGreaterThan(1));
  return select;
};

const directIncoming = (coverage_rule: "DIRECT" | "LEGACY" = "DIRECT"): ResponseQCIncomingDTO => ResponseQCIncomingSchema.parse({
  ...storedSjIncoming(),
  coverage_rule,
  items: [directItem],
});

// Without a stored destination the form asks for one.
const homelessIncoming = (extra: object = {}): ResponseQCIncomingDTO => ResponseQCIncomingSchema.parse({
  ...storedSjIncoming(), coverage_rule: "DIRECT", items: [{ ...directItem, destination_warehouse: null, ...extra }],
});

describe("IncomingReceiveDialog destination per item (AC32)", () => {
  it("AC32: every item goes into Gudang QC, and a stored destination shows no select", async () => {
    const { wrapper } = setupQueryClient();
    render(<ReceiveHost onOpenChange={vi.fn()} incoming={directIncoming()} />, { wrapper });
    enterBoxes("10", "10");

    expect(dialog().getByText(wireIncoming.qc_warehouse.name).parentElement?.textContent).toBe(`Masuk ke ${wireIncoming.qc_warehouse.name}`);
    expect(dialog().queryByLabelText("Gudang sesudah QC Bahan A")).toBeNull();
    expect(dialog().getByText(`Barang masuk stok ${wireIncoming.qc_warehouse.name} dan belum diputuskan. Barang pindah ke gudang tujuan sesudah Keputusan Akhir.`)).toBeTruthy();
  });

  it("AC32: QC chooses Gudang RM B for an item without a destination, and the receive sends that destination for the item", async () => {
    receiveMock.mockResolvedValueOnce(directIncoming());
    const { wrapper } = setupQueryClient();
    const onOpenChange = vi.fn();
    render(<ReceiveHost onOpenChange={onOpenChange} incoming={homelessIncoming()} />, { wrapper });
    enterBoxes("10", "10");

    fireEvent.change(await destinationSelect("Gudang sesudah QC Bahan A"), { target: { value: "gudang-rm-b" } });
    submit();

    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    expect(receiveMock.mock.calls[0]?.[1].items).toEqual([expect.objectContaining({ po_item_slug: "po-item-a", destination_warehouse_slug: "gudang-rm-b" })]);
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it("AC32: an unchanged destination is not sent in the receive row", async () => {
    receiveMock.mockResolvedValueOnce(directIncoming());
    const { wrapper } = setupQueryClient();
    render(<ReceiveHost onOpenChange={vi.fn()} incoming={directIncoming()} />, { wrapper });
    enterBoxes("10", "10");

    submit();

    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    expect(receiveMock.mock.calls[0]?.[1].items[0]).not.toHaveProperty("destination_warehouse_slug");
  });

  it("AC32: an old-flow incoming has no destination note and no select", async () => {
    const { wrapper } = setupQueryClient();
    render(<ReceiveHost onOpenChange={vi.fn()} incoming={directIncoming("LEGACY")} />, { wrapper });
    enterBoxes("10", "10");

    expect(dialog().getByText(`Barang masuk stok ${wireIncoming.qc_warehouse.name} dan belum diputuskan. Item yang tidak datang tetap menjadi sisa PO.`)).toBeTruthy();
    expect(dialog().queryByLabelText("Gudang sesudah QC Bahan A")).toBeNull();
  });
});

describe("IncomingReceiveDialog FG item destinations (AC31, AC32)", () => {
  // An FG item may move to an FG warehouse; the item type decides, there is no FG pair (BR13).
  const pairedIncoming = (): ResponseQCIncomingDTO => ResponseQCIncomingSchema.parse({
    ...storedSjIncoming(),
    coverage_rule: "DIRECT",
    items: [{ ...directItem, ...wireItemFields({ sku: "FG-A", name: "Bahan A", type: "FG", unit: "KG" }), destination_warehouse: null }],
  });

  it("AC31: an RM item offers no FG warehouse in its Tujuan select", async () => {
    const { wrapper } = setupQueryClient();
    render(<ReceiveHost onOpenChange={vi.fn()} incoming={homelessIncoming()} />, { wrapper });
    enterBoxes("10", "10");

    const select = await destinationSelect("Gudang sesudah QC Bahan A");
    expect(within(select).queryByRole("option", { name: "Gudang FG A" })).toBeNull();
  });

  it("AC31: an FG item offers the FG warehouse in its Tujuan select", async () => {
    const { wrapper } = setupQueryClient();
    render(<ReceiveHost onOpenChange={vi.fn()} incoming={pairedIncoming()} />, { wrapper });
    enterBoxes("10", "10");

    const select = await destinationSelect("Gudang sesudah QC Bahan A");
    expect(within(select).getByRole("option", { name: "Gudang FG A" })).toBeTruthy();
  });

  it("AC32: an FG item can move to an FG warehouse at Terima Fisik", async () => {
    receiveMock.mockResolvedValueOnce(pairedIncoming());
    const { wrapper } = setupQueryClient();
    const onOpenChange = vi.fn();
    render(<ReceiveHost onOpenChange={onOpenChange} incoming={pairedIncoming()} />, { wrapper });
    enterBoxes("10", "10");

    fireEvent.change(await destinationSelect("Gudang sesudah QC Bahan A"), { target: { value: "gudang-fg-a" } });
    submit();

    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    expect(receiveMock.mock.calls[0]?.[1].items).toEqual([expect.objectContaining({ po_item_slug: "po-item-a", destination_warehouse_slug: "gudang-fg-a" })]);
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });
});

describe("IncomingReceiveDialog destination lookup (FS01-B1)", () => {
  it("FS01-B1: a user with qc:incoming:receive only loads the destination options in Terima Fisik", async () => {
    // The QC route reads the options; the tracking lookup needs the Tandai Tiba keys and is not called here.
    const lookup = vi.mocked(service.destinationWarehouses);
    const { wrapper } = setupQueryClient();
    render(<ReceiveHost onOpenChange={vi.fn()} incoming={homelessIncoming()} />, { wrapper });
    enterBoxes("10", "10");

    const select = await destinationSelect("Gudang sesudah QC Bahan A");
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(Array.from(select.options).map((option) => option.textContent)).toContain("Gudang RM B");
  });
});

describe("BRB-F1: a destination rejection of a resend", () => {
  it("BRB-F1: QC_DESTINATION_NOT_ALLOWED on items.0.destination_warehouse_slug shows on the item Tujuan and unlocks the receive", async () => {
    const message = "Gudang FG hanya untuk RM Kertas Tester dengan FG pasangan aktif";
    receiveMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    receiveMock.mockRejectedValueOnce(new ApiClientError(422, "Data tidak valid", {
      code: "QC_DESTINATION_NOT_ALLOWED",
      details: [{ path: ["items", 0, "destination_warehouse_slug"], message }],
    }));
    const { wrapper } = setupQueryClient();
    const onOpenChange = vi.fn();
    render(<ReceiveHost onOpenChange={onOpenChange} incoming={homelessIncoming()} />, { wrapper });
    enterBoxes("10", "10");

    fireEvent.change(await destinationSelect("Gudang sesudah QC Bahan A"), { target: { value: "gudang-rm-b" } });
    submit();
    fireEvent.click(await dialog().findByRole("button", { name: "Kirim Ulang" }));

    expect(await dialog().findByText(message)).toBeTruthy();
    expect(dialog().queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
    expect((dialog().getByRole("button", { name: "Terima ke Gudang QC" }) as HTMLButtonElement).disabled).toBe(false);
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});

describe("lot-release AC1: the receive goes to Gudang QC", () => {
  it.each([["a DIRECT", directIncoming], ["a COUNT", storedSjIncoming]])("%s receive submits as Terima ke Gudang QC", (_case, incoming) => {
    const { wrapper } = setupQueryClient();
    render(<ReceiveHost onOpenChange={vi.fn()} incoming={incoming()} />, { wrapper });
    expect(dialog().getByRole("button", { name: "Terima ke Gudang QC" })).toBeTruthy();
    expect(screen.getByRole("dialog").textContent).not.toMatch(/HOLD|langsung masuk/);
  });
});

describe("IncomingReceiveDialog quantity of its own shipment (AC28, AC29)", () => {
  // The PO remainder went down to 6.000 because another shipment had a surplus. This shipment holds 7.200.
  const shipped = (): ResponseQCIncomingDTO => ResponseQCIncomingSchema.parse({
    ...storedSjIncoming(),
    shipment: { slug: "ship-1", reference: "Laut", po_slug: "po-1" },
    items: [{ ...item, ...wireItemFields({ sku: "RM-A", name: "Bahan A", unit: "Pcs" }), delivery_note_qty: 7200, allocated_qty: 6000 }],
  });
  const REASON = /^Alasan kelebihan terima/;
  const receive = (quantity: string) => {
    const { wrapper } = setupQueryClient();
    receiveMock.mockResolvedValue(shipped());
    render(<ReceiveHost incoming={shipped()} onOpenChange={vi.fn()} />, { wrapper });
    enterBoxes("1", quantity);
  };

  it("receives 7.200 without a reason field, although the PO remainder is 6.000 (AC28)", async () => {
    receive("7200");
    expect(dialog().queryByRole("textbox", { name: REASON })).toBeNull();
    submit();
    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    expect(receiveMock.mock.calls[0]?.[1]).toMatchObject({ items: [{ po_item_slug: "po-item-a", received_qty: 7200 }] });
  });

  it("asks for the reason at 7.300, then sends it (AC29)", async () => {
    receive("7300");
    submit();
    expect(await dialog().findByText("Alasan kelebihan terima wajib diisi")).toBeDefined();
    expect(receiveMock).not.toHaveBeenCalled();

    fireEvent.change(dialog().getByRole("textbox", { name: REASON }), { target: { value: "Kirim lebih" } });
    submit();
    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    expect(receiveMock.mock.calls[0]?.[1]).toMatchObject({ items: [{ received_qty: 7300, over_receipt_reason: "Kirim lebih" }] });
  });

  it("refuses 7.921 at its field, also with a reason (AC29)", async () => {
    receive("7921");
    fireEvent.change(dialog().getByRole("textbox", { name: REASON }), { target: { value: "Kirim lebih" } });
    submit();
    expect(await dialog().findByText("Paling banyak 7.920 Pcs (110% dari jumlah kiriman)")).toBeDefined();
    expect(receiveMock).not.toHaveBeenCalled();
  });
});

describe("IncomingReceiveDialog boxes of the Packing List (final-decision BR22)", () => {
  const boxed = (): ResponseQCIncomingDTO => ResponseQCIncomingSchema.parse({
    ...storedSjIncoming(),
    items: [
      { ...item, ...wireItemFields({ sku: "RM-A", name: "Bahan A", unit: "Pcs" }), delivery_note_qty: 3100, allocated_qty: 3100 },
      { ...item, slug: "item-b", po_item_slug: "po-item-b", ...wireItemFields({ sku: "RM-B", name: "Bahan B", unit: "Pcs" }), delivery_note_qty: 50, allocated_qty: 50 },
    ],
  });
  const show = () => {
    const { wrapper } = setupQueryClient();
    receiveMock.mockResolvedValue(boxed());
    render(<ReceiveHost incoming={boxed()} onOpenChange={vi.fn()} />, { wrapper });
  };
  // The legend is the item identity (SKU, name, type chip), so the group is found by the item name inside it.
  const itemOf = (name: string) => within(dialog().getByRole("group", { name: new RegExp(name) }));
  const textOf = (name: string) => (dialog().getByRole("group", { name: new RegExp(name) }).textContent ?? "").replace(/\s+/g, " ");
  const absent = (name: string) => fireEvent.click(itemOf(name).getByRole("checkbox", { name: "Item ini tidak datang" }));
  const sentItems = () => receiveMock.mock.calls[0]?.[1].items;

  it("AC26: 10 box @ 200 and 11 box @ 100 give 3.100, and the receive sends the lines", async () => {
    show();
    expect(dialog().queryByRole("spinbutton", { name: /Jumlah diterima/ })).toBeNull();
    enterBoxes("10", "200");
    expect(textOf("Bahan A")).toContain("Kurang 1.100 Pcs dari jumlah dikirim");
    fireEvent.click(itemOf("Bahan A").getByRole("button", { name: "Tambah Isi Lain" }));
    enterBoxes("11", "100", " baris 2");
    expect(textOf("Bahan A")).toContain("21 box · Jumlah diterima 3.100 Pcs");
    expect(textOf("Bahan A")).not.toContain("dari jumlah dikirim");
    absent("Bahan B");
    submit();

    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    expect(sentItems()).toEqual([{ po_item_slug: "po-item-a", received_qty: 3100, packing_lines: [{ box_count: 10, box_content_qty: 200 }, { box_count: 11, box_content_qty: 100 }] }]);
  });

  it("AC27: an item without boxes stops the save until QC marks that it did not arrive", async () => {
    show();
    enterBoxes("31", "100");
    submit();
    expect(await itemOf("Bahan B").findByText("Jumlah box wajib diisi")).toBeDefined();
    expect(receiveMock).not.toHaveBeenCalled();

    absent("Bahan B");
    expect(itemOf("Bahan B").queryByRole("spinbutton")).toBeNull();
    submit();
    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    expect(sentItems()).toHaveLength(1);
  });

  it("a removed batch takes its own boxes with it", async () => {
    show();
    absent("Bahan B");
    enterBoxes("10", "200");
    fireEvent.click(itemOf("Bahan A").getByRole("button", { name: "Tambah batch" }));
    fireEvent.change(dialog().getByRole("spinbutton", { name: "Jumlah Box Bahan A batch 2" }), { target: { value: "11" } });
    fireEvent.change(dialog().getByRole("spinbutton", { name: "Isi per Box Bahan A batch 2" }), { target: { value: "100" } });
    fireEvent.click(itemOf("Bahan A").getByRole("button", { name: "Hapus batch 1 Bahan A" }));
    submit();
    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    expect(sentItems()).toEqual([{ po_item_slug: "po-item-a", received_qty: 1100, packing_lines: [{ box_count: 11, box_content_qty: 100 }] }]);
  });

  it("a removed line leaves the others", async () => {
    show();
    absent("Bahan B");
    enterBoxes("10", "200");
    fireEvent.click(itemOf("Bahan A").getByRole("button", { name: "Tambah Isi Lain" }));
    enterBoxes("11", "100", " baris 2");
    fireEvent.click(itemOf("Bahan A").getByRole("button", { name: "Hapus baris box 1 Bahan A" }));
    submit();
    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    expect(sentItems()).toEqual([{ po_item_slug: "po-item-a", received_qty: 1100, packing_lines: [{ box_count: 11, box_content_qty: 100 }] }]);
  });

  it("an item that another user adds while the dialog is open must be filled or marked too", async () => {
    const { wrapper } = setupQueryClient();
    receiveMock.mockResolvedValue(boxed());
    const one = ResponseQCIncomingSchema.parse({ ...boxed(), items: boxed().items!.slice(0, 1) });
    const view = render(<ReceiveHost incoming={one} onOpenChange={vi.fn()} />, { wrapper });
    enterBoxes("31", "100");
    view.rerender(<ReceiveHost incoming={{ ...boxed(), version: one.version + 1 }} onOpenChange={vi.fn()} />);
    submit();
    expect(await itemOf("Bahan B").findByText("Jumlah box wajib diisi")).toBeDefined();
    expect(receiveMock).not.toHaveBeenCalled();
    expect((dialog().getByRole("spinbutton", { name: "Jumlah Box Bahan A" }) as HTMLInputElement).value).toBe("31");
  });

  it("a total above the limit of the request shows its message at the boxes", async () => {
    const { wrapper } = setupQueryClient();
    const large = ResponseQCIncomingSchema.parse({ ...boxed(), items: [{ ...boxed().items![0]!, delivery_note_qty: 1_000_000_000, allocated_qty: 1_000_000_000 }] });
    render(<ReceiveHost incoming={large} onOpenChange={vi.fn()} />, { wrapper });
    enterBoxes("100000", "10500");
    fireEvent.change(dialog().getByRole("textbox", { name: /Alasan kelebihan terima/ }), { target: { value: "Kirim lebih" } });
    submit();
    await waitFor(() => expect(dialog().getByRole("spinbutton", { name: "Jumlah Box Bahan A" }).getAttribute("aria-invalid")).toBe("true"));
    expect(receiveMock).not.toHaveBeenCalled();
  });

  it("an item that arrived during an uncertain attempt is not marked as absent by itself", () => {
    const { wrapper } = setupQueryClient();
    const payload = { expected_version: 1, expected_po_version: 1, received_on: "2026-12-10", delivery_note_number: "SJ-01", delivery_note_date: "2026-12-08", sj_files: [],
      items: [{ po_item_slug: "po-item-a", received_qty: 3100, packing_lines: [{ box_count: 31, box_content_qty: 100 }] }] };
    const idle = { isSaving: false, canResend: true, firstSendFailure: null, postReplayRejection: null, acknowledge: () => true, submit: vi.fn(), resend: vi.fn() };
    const show = (state: object) => <IncomingReceiveDialog open onOpenChange={vi.fn()} incoming={boxed()} reload={async () => true}
      receive={{ ...idle, ...state } as unknown as ComponentProps<typeof IncomingReceiveDialog>["receive"]} />;
    const view = render(show({ status: "uncertain", attempt: { key: "k", payload } }), { wrapper });
    view.rerender(show({ status: "idle", attempt: null }));
    expect((dialog().getByRole("spinbutton", { name: "Jumlah Box Bahan A" }) as HTMLInputElement).value).toBe("31");
    expect(itemOf("Bahan B").getByRole("checkbox", { name: "Item ini tidak datang" }).getAttribute("aria-checked")).toBe("false");
    expect(itemOf("Bahan B").getByRole("spinbutton", { name: /Jumlah Box/ })).toBeDefined();
  });

  it("a removed item takes its errors with it", async () => {
    const { wrapper } = setupQueryClient();
    const view = render(<ReceiveHost incoming={boxed()} onOpenChange={vi.fn()} />, { wrapper });
    fireEvent.change(itemOf("Bahan B").getByRole("spinbutton", { name: /Jumlah Box/ }), { target: { value: "5" } });
    fireEvent.change(itemOf("Bahan B").getByRole("spinbutton", { name: /Isi per Box/ }), { target: { value: "10" } });
    submit();
    await itemOf("Bahan A").findByText("Jumlah box wajib diisi");
    view.rerender(<ReceiveHost incoming={{ ...boxed(), items: boxed().items!.slice(1) }} onOpenChange={vi.fn()} />);
    expect(dialog().queryByText("Jumlah box wajib diisi")).toBeNull();
    expect((itemOf("Bahan B").getByRole("spinbutton", { name: /Jumlah Box/ }) as HTMLInputElement).value).toBe("5");
  });

  it("an item that comes back starts with its present destination", async () => {
    const { wrapper } = setupQueryClient();
    receiveMock.mockResolvedValue(boxed());
    const direct = (warehouse: string | null) => ResponseQCIncomingSchema.parse({ ...storedSjIncoming(), coverage_rule: "DIRECT", items: [directItem,
      ...(warehouse ? [{ ...directItem, slug: "item-b", po_item_slug: "po-item-b", ...wireItemFields({ sku: "RM-B", name: "Bahan B", unit: "KG" }), destination_warehouse: { slug: warehouse, name: warehouse, kind: "RM" } }] : [])] });
    const view = render(<ReceiveHost incoming={direct("gudang-rm-a")} onOpenChange={vi.fn()} />, { wrapper });
    view.rerender(<ReceiveHost incoming={direct(null)} onOpenChange={vi.fn()} />);
    view.rerender(<ReceiveHost incoming={direct("gudang-rm-b")} onOpenChange={vi.fn()} />);
    // A value that differs from the stored one would show the select.
    expect(itemOf("Bahan B").queryByLabelText("Gudang sesudah QC Bahan B")).toBeNull();
  });

  const directTo = (a: string) => ResponseQCIncomingSchema.parse({ ...storedSjIncoming(), coverage_rule: "DIRECT", items: [{ ...directItem, destination_warehouse: { slug: a, name: a, kind: "RM" } }] });

  it("a destination that another user changes during an uncertain attempt shows after the refusal", async () => {
    const { wrapper } = setupQueryClient();
    const payload = { expected_version: 1, expected_po_version: 1, received_on: "2026-12-10", delivery_note_number: "SJ-01", delivery_note_date: "2026-12-08", sj_files: [], items: [{ po_item_slug: "po-item-a", received_qty: 100, packing_lines: [{ box_count: 1, box_content_qty: 100 }] }] };
    const idle = { isSaving: false, canResend: true, firstSendFailure: null, postReplayRejection: null, acknowledge: () => true, submit: vi.fn(), resend: vi.fn() };
    const show = (warehouse: string, state: object) => <IncomingReceiveDialog open onOpenChange={vi.fn()} incoming={directTo(warehouse)} reload={async () => true}
      receive={{ ...idle, ...state } as unknown as ComponentProps<typeof IncomingReceiveDialog>["receive"]} />;
    const pending = { status: "uncertain", attempt: { key: "k", payload } };
    const view = render(show("gudang-rm-a", pending), { wrapper });
    view.rerender(show("gudang-rm-b", pending));
    expect((await destinationSelect("Gudang sesudah QC Bahan A")).value).toBe("gudang-rm-a");
    view.rerender(show("gudang-rm-b", { status: "idle", attempt: null }));
    await waitFor(() => expect(dialog().queryByLabelText("Gudang sesudah QC Bahan A")).toBeNull());
  });

  it("a destination that QC chose stays when the stored one changes", async () => {
    const { wrapper } = setupQueryClient();
    const view = render(<ReceiveHost incoming={homelessIncoming()} onOpenChange={vi.fn()} />, { wrapper });
    fireEvent.change(await destinationSelect("Gudang sesudah QC Bahan A"), { target: { value: "gudang-rm-b" } });
    view.rerender(<ReceiveHost incoming={directTo("gudang-rm-c")} onOpenChange={vi.fn()} />);
    expect((await destinationSelect("Gudang sesudah QC Bahan A")).value).toBe("gudang-rm-b");
  });

  it("a refused destination loses its message when the stored destination replaces it", async () => {
    const { wrapper } = setupQueryClient();
    receiveMock.mockRejectedValue(new ApiClientError(400, "Gudang tujuan tidak diizinkan", { code: "QC_DESTINATION_NOT_ALLOWED", details: [{ path: ["items", 0, "destination_warehouse_slug"], message: "Gudang tujuan tidak diizinkan" }] }));
    const view = render(<ReceiveHost incoming={directTo("gudang-rm-a")} onOpenChange={vi.fn()} />, { wrapper });
    enterBoxes("1", "100");
    submit();
    await dialog().findByText("Gudang tujuan tidak diizinkan");
    view.rerender(<ReceiveHost incoming={directTo("gudang-rm-b")} onOpenChange={vi.fn()} />);
    await waitFor(() => expect(dialog().queryByText("Gudang tujuan tidak diizinkan")).toBeNull());
  });
});

describe("IncomingReceiveDialog suggested boxes (final-decision BR29)", () => {
  const value = (name: string) => (dialog().getByRole("spinbutton", { name }) as HTMLInputElement).value;
  const type = (name: string, text: string) => fireEvent.change(dialog().getByRole("spinbutton", { name }), { target: { value: text } });

  it("AC39: Isi per Box fills Jumlah Box and a new line takes the rest; a typed Jumlah Box stays", async () => {
    const { wrapper } = setupQueryClient();
    receiveMock.mockResolvedValueOnce(storedSjIncoming());
    render(<ReceiveHost onOpenChange={vi.fn()} incoming={storedSjIncoming()} />, { wrapper });

    type("Isi per Box Bahan A", "40");
    expect(value("Jumlah Box Bahan A")).toBe("2");
    expect([value("Jumlah Box Bahan A baris 2"), value("Isi per Box Bahan A baris 2")]).toEqual(["1", "20"]);

    type("Isi per Box Bahan A", "30");
    expect(value("Jumlah Box Bahan A")).toBe("3");
    expect([value("Jumlah Box Bahan A baris 2"), value("Isi per Box Bahan A baris 2")]).toEqual(["1", "10"]);

    type("Jumlah Box Bahan A", "2");
    expect(dialog().queryByRole("spinbutton", { name: "Jumlah Box Bahan A baris 2" })).toBeNull();
    type("Isi per Box Bahan A", "35");
    expect([value("Jumlah Box Bahan A"), value("Isi per Box Bahan A baris 2")]).toEqual(["2", "30"]);

    submit();
    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    expect(receiveMock.mock.calls[0]?.[1]?.items).toEqual([expect.objectContaining({
      received_qty: 100, packing_lines: [{ box_count: 2, box_content_qty: 35 }, { box_count: 1, box_content_qty: 30 }],
    })]);
  });
});
