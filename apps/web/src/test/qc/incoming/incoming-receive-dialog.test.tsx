/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi, type MockInstance } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider } from "jotai";
import { ApiClientError } from "@/lib/api";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { ResponseQCIncomingSchema, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import { wireIncoming, wireInternalBatchSuggestion, wireItemFields, wireReceiveBatchIncoming } from "@/test/qc/qc.fixtures";
import { signInWith } from "@/test/purchase/tracking/render-with-store";
import { setupQueryClient } from "@/test/qc/qc.render";
import * as service from "@/features/qc/incoming/incoming.service";
import { useIncomingReceive, useIncomingReceiveSlot } from "@/features/qc/incoming/use.incoming";
import { formatSjDate } from "@/features/qc/qc-format";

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

/** Item fields of another item: wireItemFields with its own item id, so two rows never share one item. */
const distinctItem = (index: number, sku: string, name: string, unit: string) => {
  const fields = wireItemFields({ sku, name, unit });
  return { ...fields, item: { ...fields.item, id: `bbbbbbbb-bbbb-4bbb-8bbb-${String(index + 1).padStart(12, "0")}` } };
};
const itemB = distinctItem(1, "RM-B", "Bahan B", "Pcs");
/**
 * The accessible name of the item fieldset of each fixture item: the legend is the item identity (QCItemIdentity, AC35), so
 * SKU, name, and type chip. The box lines are groups that name the item too ("Baris box 1 Bahan B"), so a name part is not enough.
 */
const ITEM_GROUP = {
  "Bahan A": "RM-A Bahan A RM",
  "Bahan B": "RM-B Bahan B RM",
  "BOX PARFUM": "BOX01 BOX PARFUM RM",
  "BOTOL KACA": "GLS01 BOTOL KACA RM",
} as const;
type ItemName = keyof typeof ITEM_GROUP;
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
    expect(dialog().queryByRole("textbox", { name: "Catatan" })).toBeNull();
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
    expect(receiveMock.mock.calls[0]?.[1]).not.toHaveProperty("notes");
  });

  it("receive-quantity-difference AC1, AC28: 7.921 shows no field error; the total names its shipment and warns above 110%", async () => {
    receive("7921");
    const text = (dialog().getByRole("group", { name: ITEM_GROUP["Bahan A"] }).textContent ?? "").replace(/\s+/g, " ");

    expect(text).toContain("Jumlah diterima 7.921 Pcs dari 7.200 Pcs");
    expect(text).toContain("Lebih 721 Pcs dari jumlah dikirim");
    expect(text).toContain("Di atas 110% jumlah dikirim. Konfirmasi saat simpan.");
    fireEvent.change(dialog().getByRole("textbox", { name: REASON }), { target: { value: "Kirim lebih" } });
    submit();
    await screen.findByRole("dialog", { name: CONFIRM });
    expect(screen.queryByText(/Paling banyak/)).toBeNull();
  });
});

const CONFIRM = "Simpan jumlah di atas 110%?";
const confirmDialog = () => within(screen.getByRole("dialog", { name: CONFIRM }));
// An open question hides the form dialog from the accessibility tree (Radix), so the form is found with hidden elements.
const receiveDialog = () => within(screen.getByRole("dialog", { name: "Terima Fisik ke Gudang QC", hidden: true }));
const question = async () => within(await screen.findByRole("dialog", { name: CONFIRM }));

describe("receive-quantity-difference: the confirmation above 110% (BR3, AC16, AC19, AC27)", () => {
  const shipped = (items = [{ ...item, ...wireItemFields({ sku: "RM-A", name: "Bahan A", unit: "Pcs" }), delivery_note_qty: 100, allocated_qty: 100 }]): ResponseQCIncomingDTO => ResponseQCIncomingSchema.parse({
    ...storedSjIncoming(), shipment: { slug: "ship-1", reference: "SH-01", po_slug: "po-1" }, items,
  });
  const twoItems = () => shipped([
    { ...item, ...wireItemFields({ sku: "RM-A", name: "Bahan A", unit: "Pcs" }), delivery_note_qty: 100, allocated_qty: 100 },
    { ...item, slug: "item-b", po_item_slug: "po-item-b", ...itemB, delivery_note_qty: 50, allocated_qty: 50 },
  ]);
  const show = (incoming: ResponseQCIncomingDTO) => {
    const { wrapper } = setupQueryClient();
    const onOpenChange = vi.fn();
    render(<ReceiveHost incoming={incoming} onOpenChange={onOpenChange} />, { wrapper });
    return onOpenChange;
  };
  const enter = (name: ItemName, quantity: string) => {
    fireEvent.change(receiveDialog().getByRole("spinbutton", { name: `Jumlah Box ${name}` }), { target: { value: "1" } });
    fireEvent.change(receiveDialog().getByRole("spinbutton", { name: `Isi per Box ${name}` }), { target: { value: quantity } });
    const reason = within(receiveDialog().getByRole("group", { name: ITEM_GROUP[name] })).queryByRole("textbox", { name: /^Alasan kelebihan terima/ });
    if (reason && (reason as HTMLInputElement).value === "") fireEvent.change(reason, { target: { value: "Kirim lebih" } });
  };
  const save = () => fireEvent.click(receiveDialog().getByRole("button", { name: "Terima ke Gudang QC" }));

  it("AC16: no request before \"Simpan\"; \"Batal\" keeps the entries; \"Simpan\" sends the flag", async () => {
    receiveMock.mockResolvedValue(shipped());
    show(shipped());
    enter("Bahan A", "125");
    save();

    expect((await question()).getByText("Bahan A")).toBeDefined();
    // ui.md → Screen design decisions: the focus starts on "Batal", as the count confirmation.
    await waitFor(() => expect(document.activeElement?.textContent).toBe("Batal"));
    expect(confirmDialog().getByText("100 Pcs")).toBeDefined();
    expect(confirmDialog().getByText("125 Pcs")).toBeDefined();
    expect(receiveMock).not.toHaveBeenCalled();
    fireEvent.click(confirmDialog().getByRole("button", { name: "Batal" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: CONFIRM })).toBeNull());
    expect((receiveDialog().getByRole("spinbutton", { name: "Isi per Box Bahan A" }) as HTMLInputElement).value).toBe("125");
    expect(receiveMock).not.toHaveBeenCalled();

    save();
    fireEvent.click(await screen.findByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    expect(receiveMock.mock.calls[0]?.[1].items).toEqual([
      { po_item_slug: "po-item-a", received_qty: 125, packing_lines: [{ box_count: 1, box_content_qty: 125 }], over_receipt_reason: "Kirim lebih", confirm_over_tolerance: true },
    ]);
  });

  it("AC27: two items above 110% are listed in one question, and both get the flag", async () => {
    receiveMock.mockResolvedValue(twoItems());
    show(twoItems());
    enter("Bahan A", "111");
    enter("Bahan B", "56");
    save();

    expect((await question()).getByText("Bahan A")).toBeDefined();
    expect(confirmDialog().getByText("Bahan B")).toBeDefined();
    fireEvent.click(confirmDialog().getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    expect(receiveMock.mock.calls[0]?.[1].items.map((row) => [row.po_item_slug, row.confirm_over_tolerance])).toEqual([["po-item-a", true], ["po-item-b", true]]);
  });

  it("exactly 110% sends without a question and without the flag", async () => {
    receiveMock.mockResolvedValue(shipped());
    show(shipped());
    enter("Bahan A", "110");
    save();

    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("dialog", { name: CONFIRM })).toBeNull();
    expect(receiveMock.mock.calls[0]?.[1].items[0]).not.toHaveProperty("confirm_over_tolerance");
  });

  // AC28: the SJ states 150 kg; the allocation of 100 kg is the reference (BR1).
  const allocated = () => ResponseQCIncomingSchema.parse({ ...storedSjIncoming(), shipment: null, items: [{ ...item, ...wireItemFields({ sku: "RM-A", name: "Bahan A", unit: "kg" }), delivery_note_qty: 150, allocated_qty: 100 }] });
  const textOfA = () => (receiveDialog().getByRole("group", { name: ITEM_GROUP["Bahan A"] }).textContent ?? "").replace(/\s+/g, " ");

  it("AC28: 5 box of 25 kg against an allocation of 100 kg (SJ 150 kg): the total, the difference, the warning, and the question name the allocation", async () => {
    show(allocated());
    fireEvent.change(receiveDialog().getByRole("spinbutton", { name: "Jumlah Box Bahan A" }), { target: { value: "5" } });
    fireEvent.change(receiveDialog().getByRole("spinbutton", { name: "Isi per Box Bahan A" }), { target: { value: "25" } });
    fireEvent.change(receiveDialog().getByRole("textbox", { name: /^Alasan kelebihan terima/ }), { target: { value: "Kirim lebih" } });

    expect(textOfA()).toContain("Jumlah diterima 125 kg dari 100 kg");
    expect(textOfA()).toContain("Lebih 25 kg dari jumlah dialokasikan");
    expect(textOfA()).toContain("Di atas 110% jumlah dialokasikan. Konfirmasi saat simpan.");
    save();
    expect((await question()).getByText("Dialokasikan")).toBeDefined();
    expect(confirmDialog().getByText("100 kg")).toBeDefined();
    expect(confirmDialog().getByText("125 kg")).toBeDefined();
    expect(confirmDialog().getByText(/lebih dari 110% jumlah dialokasikan/)).toBeDefined();
  });

  it("AC28: Isi per Box 25 kg alone fills 4 box from the allocation, and the hint names the allocation", () => {
    show(allocated());
    fireEvent.change(receiveDialog().getByRole("spinbutton", { name: "Isi per Box Bahan A" }), { target: { value: "25" } });

    expect((receiveDialog().getByRole("spinbutton", { name: "Jumlah Box Bahan A" }) as HTMLInputElement).value).toBe("4");
    expect(textOfA()).toContain("Jumlah Box dihitung dari jumlah dialokasikan");
    expect(textOfA()).toContain("Jumlah diterima 100 kg dari 100 kg");
  });

  it("AC28: the box suggestion follows the allocation, not the SJ quantity, so 1 box of 125 kg adds no rest line", () => {
    show(allocated());
    fireEvent.change(receiveDialog().getByRole("spinbutton", { name: "Jumlah Box Bahan A" }), { target: { value: "1" } });
    fireEvent.change(receiveDialog().getByRole("spinbutton", { name: "Isi per Box Bahan A" }), { target: { value: "125" } });

    expect(receiveDialog().queryByRole("spinbutton", { name: "Isi per Box Bahan A baris 2" })).toBeNull();
    expect(textOfA()).toContain("Jumlah diterima 125 kg dari 100 kg");
  });

  it("a reload that changes the version closes the open question, and nothing is sent; a refetch of the same version keeps it", async () => {
    const { wrapper } = setupQueryClient();
    const view = render(<ReceiveHost incoming={shipped()} onOpenChange={vi.fn()} />, { wrapper });
    enter("Bahan A", "125");
    save();
    await question();

    view.rerender(<ReceiveHost incoming={shipped()} onOpenChange={vi.fn()} />);
    expect(screen.getByRole("dialog", { name: CONFIRM })).toBeDefined();
    // Another arrival lowered the shipment quantity to 80 and moved the version: the user has not seen that reference.
    const changed = shipped([{ ...item, ...wireItemFields({ sku: "RM-A", name: "Bahan A", unit: "Pcs" }), delivery_note_qty: 80, allocated_qty: 100 }]);
    view.rerender(<ReceiveHost incoming={{ ...changed, version: changed.version + 1 }} onOpenChange={vi.fn()} />);

    await waitFor(() => expect(screen.queryByRole("dialog", { name: CONFIRM })).toBeNull());
    expect(receiveMock).not.toHaveBeenCalled();
  });

  it("the question cannot be closed with Escape or the close button while the confirmed request runs", async () => {
    let finish: (value: ResponseQCIncomingDTO) => void = () => undefined;
    receiveMock.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    show(shipped());
    enter("Bahan A", "125");
    save();
    fireEvent.click((await question()).getByRole("button", { name: "Simpan" }));
    await confirmDialog().findByRole("button", { name: "Memproses..." });

    fireEvent.keyDown(screen.getByRole("dialog", { name: CONFIRM }), { key: "Escape" });
    fireEvent.click(confirmDialog().getByRole("button", { name: "Close" }));

    expect(screen.getByRole("dialog", { name: CONFIRM })).toBeDefined();
    expect(confirmDialog().getByRole("button", { name: "Memproses..." })).toBeDefined();
    finish(shipped());
    await waitFor(() => expect(screen.queryByRole("dialog", { name: CONFIRM })).toBeNull());
  });

  it("DS-B01: \"Simpan\" of the question is the success action", async () => {
    show(shipped());
    enter("Bahan A", "125");
    save();

    expect((await question()).getByRole("button", { name: "Simpan" }).className).toContain("bg-success");
  });

  it("the question stays open and busy while the confirmed request runs, then closes with the form", async () => {
    let finish: (value: ResponseQCIncomingDTO) => void = () => undefined;
    receiveMock.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    show(shipped());
    enter("Bahan A", "125");
    save();
    fireEvent.click((await question()).getByRole("button", { name: "Simpan" }));

    expect(await confirmDialog().findByRole("button", { name: "Memproses..." })).toBeDefined();
    expect(receiveMock).toHaveBeenCalledTimes(1);
    finish(shipped());
    await waitFor(() => expect(screen.queryByRole("dialog", { name: CONFIRM })).toBeNull());
  });

  it("AC4: a server 422 QC_RECEIVE_CONFIRMATION_REQUIRED opens the question with its items; \"Simpan\" sends the flag", async () => {
    // The form saw 110 (within 110%); another arrival changed the reference on the server.
    receiveMock.mockRejectedValueOnce(new ApiClientError(422, "Jumlah diterima lebih dari 110% jumlah dikirim. Konfirmasi dulu, lalu simpan lagi.", {
      code: "QC_RECEIVE_CONFIRMATION_REQUIRED", details: { items: [{ po_item_slug: "po-item-a", reference_qty: 90, received_qty: 110 }] },
    }));
    receiveMock.mockResolvedValueOnce(shipped());
    show(shipped());
    enter("Bahan A", "110");
    save();

    expect((await screen.findByRole("dialog", { name: CONFIRM })).textContent).toContain("90 Pcs");
    fireEvent.click(confirmDialog().getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(2));
    expect(receiveMock.mock.calls[1]?.[1].items[0]).toMatchObject({ confirm_over_tolerance: true });
    expect(receiveMock.mock.calls[1]?.[1].idempotency_key).not.toBe(receiveMock.mock.calls[0]?.[1].idempotency_key);
  });

  it("AC19: a resend of an uncertain save answered with the confirmation code unlocks the form and asks", async () => {
    receiveMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    receiveMock.mockRejectedValueOnce(new ApiClientError(422, "Konfirmasi", {
      code: "QC_RECEIVE_CONFIRMATION_REQUIRED", details: { items: [{ po_item_slug: "po-item-a", reference_qty: 90, received_qty: 110 }] },
    }));
    show(shipped());
    enter("Bahan A", "110");
    save();
    fireEvent.click(await receiveDialog().findByRole("button", { name: "Kirim Ulang" }));

    fireEvent.click((await question()).getByRole("button", { name: "Batal" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: CONFIRM })).toBeNull());
    expect(receiveDialog().queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
    expect((receiveDialog().getByRole("button", { name: "Terima ke Gudang QC" }) as HTMLButtonElement).disabled).toBe(false);
  });

  // A 422 that answers a request of an older version names a reference the dialog no longer shows (BR1, BR3).
  const lateConfirmation = () => new ApiClientError(422, "Jumlah diterima lebih dari 110% jumlah dikirim. Konfirmasi dulu, lalu simpan lagi.", {
    code: "QC_RECEIVE_CONFIRMATION_REQUIRED", details: { items: [{ po_item_slug: "po-item-a", reference_qty: 90, received_qty: 110 }] },
  });
  const newerVersion = () => {
    const changed = shipped([{ ...item, ...wireItemFields({ sku: "RM-A", name: "Bahan A", unit: "Pcs" }), delivery_note_qty: 80, allocated_qty: 100 }]);
    return { ...changed, version: changed.version + 1 };
  };
  // Only the PO moved (another receive of the same PO); the Incoming version stays.
  const newerPoVersion = () => {
    const current = shipped();
    return { ...current, po: { ...current.po, version: current.po.version + 1 } };
  };

  it("a late 422 of an older PO version opens no question either", async () => {
    let refuse: (error: unknown) => void = () => undefined;
    receiveMock.mockReturnValueOnce(new Promise((_, reject) => { refuse = reject; }));
    const { wrapper } = setupQueryClient();
    const view = render(<ReceiveHost incoming={shipped()} onOpenChange={vi.fn()} />, { wrapper });
    enter("Bahan A", "110");
    save();
    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));

    view.rerender(<ReceiveHost incoming={newerPoVersion()} onOpenChange={vi.fn()} />);
    refuse(lateConfirmation());

    expect(await receiveDialog().findByText("Data penerimaan berubah. Periksa lagi jumlah diterima, lalu simpan lagi.")).toBeDefined();
    expect(screen.queryByRole("dialog", { name: CONFIRM })).toBeNull();
  });

  it("an open question closes when only the PO version moves", async () => {
    const { wrapper } = setupQueryClient();
    const view = render(<ReceiveHost incoming={shipped()} onOpenChange={vi.fn()} />, { wrapper });
    enter("Bahan A", "125");
    save();
    await question();

    view.rerender(<ReceiveHost incoming={newerPoVersion()} onOpenChange={vi.fn()} />);

    await waitFor(() => expect(screen.queryByRole("dialog", { name: CONFIRM })).toBeNull());
  });

  it("a stale hidden question does not come back while the next save runs", async () => {
    let finish: (value: ResponseQCIncomingDTO) => void = () => undefined;
    receiveMock.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const { wrapper } = setupQueryClient();
    const view = render(<ReceiveHost incoming={shipped()} onOpenChange={vi.fn()} />, { wrapper });
    enter("Bahan A", "125");
    save();
    await question();
    view.rerender(<ReceiveHost incoming={newerPoVersion()} onOpenChange={vi.fn()} />);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: CONFIRM })).toBeNull());

    fireEvent.change(receiveDialog().getByRole("spinbutton", { name: "Isi per Box Bahan A" }), { target: { value: "110" } });
    save();
    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));

    expect(screen.queryByRole("dialog", { name: CONFIRM })).toBeNull();
    finish(newerPoVersion());
  });

  it("a reload during the confirmed request keeps the busy question until the answer", async () => {
    let finish: (value: ResponseQCIncomingDTO) => void = () => undefined;
    receiveMock.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const { wrapper } = setupQueryClient();
    const view = render(<ReceiveHost incoming={shipped()} onOpenChange={vi.fn()} />, { wrapper });
    enter("Bahan A", "125");
    save();
    fireEvent.click((await question()).getByRole("button", { name: "Simpan" }));
    await confirmDialog().findByRole("button", { name: "Memproses..." });

    view.rerender(<ReceiveHost incoming={newerVersion()} onOpenChange={vi.fn()} />);

    expect(confirmDialog().getByRole("button", { name: "Memproses..." })).toBeDefined();
    finish(shipped());
    await waitFor(() => expect(screen.queryByRole("dialog", { name: CONFIRM })).toBeNull());
  });

  it("a late 422 of an older version opens no question; the form shows the message, so the next save checks again", async () => {
    let refuse: (error: unknown) => void = () => undefined;
    receiveMock.mockReturnValueOnce(new Promise((_, reject) => { refuse = reject; }));
    const { wrapper } = setupQueryClient();
    const view = render(<ReceiveHost incoming={shipped()} onOpenChange={vi.fn()} />, { wrapper });
    enter("Bahan A", "110");
    save();
    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));

    view.rerender(<ReceiveHost incoming={newerVersion()} onOpenChange={vi.fn()} />);
    refuse(lateConfirmation());

    expect(await receiveDialog().findByText("Data penerimaan berubah. Periksa lagi jumlah diterima, lalu simpan lagi.")).toBeDefined();
    expect(screen.queryByRole("dialog", { name: CONFIRM })).toBeNull();
    expect(receiveMock).toHaveBeenCalledTimes(1);

    // The next save checks the newest reference: 110 against the shipment of 80 asks again.
    save();
    expect((await question()).getByText("80 Pcs")).toBeDefined();
    expect(confirmDialog().getByText("110 Pcs")).toBeDefined();
  });

  it("AC19: a resend of an older version answered with the confirmation code opens no question", async () => {
    receiveMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    receiveMock.mockRejectedValueOnce(lateConfirmation());
    const { wrapper } = setupQueryClient();
    const view = render(<ReceiveHost incoming={shipped()} onOpenChange={vi.fn()} />, { wrapper });
    enter("Bahan A", "110");
    save();
    const resend = await receiveDialog().findByRole("button", { name: "Kirim Ulang" });

    view.rerender(<ReceiveHost incoming={newerVersion()} onOpenChange={vi.fn()} />);
    fireEvent.click(resend);

    expect(await receiveDialog().findByText("Data penerimaan berubah. Periksa lagi jumlah diterima, lalu simpan lagi.")).toBeDefined();
    expect(screen.queryByRole("dialog", { name: CONFIRM })).toBeNull();
    expect(receiveMock).toHaveBeenCalledTimes(2);
  });

  it("a refusal other than the confirmation shows its message and opens no question", async () => {
    receiveMock.mockRejectedValueOnce(new ApiClientError(409, "Data sudah berubah. Muat ulang.", { code: "STALE_VERSION" }));
    show(shipped());
    enter("Bahan A", "125");
    save();
    fireEvent.click((await question()).getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: CONFIRM })).toBeNull());
    expect(await receiveDialog().findByText("Data sudah berubah. Muat ulang.")).toBeDefined();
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
  // The legend is the item identity (SKU, name, type chip): ITEM_GROUP holds the full name of each item group.
  const itemOf = (name: ItemName) => within(dialog().getByRole("group", { name: ITEM_GROUP[name] }));
  const textOf = (name: ItemName) => (dialog().getByRole("group", { name: ITEM_GROUP[name] }).textContent ?? "").replace(/\s+/g, " ");
  const absent = (name: ItemName) => fireEvent.click(itemOf(name).getByRole("checkbox", { name: "Item ini tidak datang" }));
  const sentItems = () => receiveMock.mock.calls[0]?.[1].items;

  it("AC26: 10 box @ 200 and 11 box @ 100 of one batch give 3.100 in one lot that keeps both lines", async () => {
    show();
    expect(dialog().queryByRole("spinbutton", { name: /Jumlah diterima/ })).toBeNull();
    enterBoxes("10", "200");
    // Without a shipment the reference is the allocation (receive-quantity-difference AC28).
    expect(textOf("Bahan A")).toContain("Kurang 1.100 Pcs dari jumlah dialokasikan");
    fireEvent.click(itemOf("Bahan A").getByRole("button", { name: "Tambah Isi Lain" }));
    enterBoxes("11", "100", " baris 2");
    expect(textOf("Bahan A")).toContain("21 box · 1 lot · Jumlah diterima 3.100 Pcs");
    // No difference line at the reference; the box hint names the allocation too, so the check reads the difference only.
    expect(textOf("Bahan A")).not.toMatch(/(Lebih|Kurang) [\d.,]+ Pcs dari jumlah dialokasikan/);
    expect(textOf("Bahan A")).not.toContain("dari jumlah dikirim");
    absent("Bahan B");
    submit();

    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    expect(sentItems()).toEqual([{ po_item_slug: "po-item-a", received_qty: 3100, packing_lines: [{ box_count: 10, box_content_qty: 200 }, { box_count: 11, box_content_qty: 100 }] }]);
  });

  it("AC26: 10 box @ 200 and 11 box @ 100 with the same batch B-1 form one lot of 3.100 that keeps both lines (BR54)", async () => {
    show();
    enterBoxes("10", "200");
    fireEvent.change(itemOf("Bahan A").getByRole("textbox", { name: "Batch supplier Bahan A" }), { target: { value: "B-1" } });
    fireEvent.click(itemOf("Bahan A").getByRole("button", { name: "Tambah Isi Lain" }));
    enterBoxes("11", "100", " baris 2");
    fireEvent.change(itemOf("Bahan A").getByRole("textbox", { name: "Batch supplier Bahan A baris 2" }), { target: { value: "B-1" } });
    expect(textOf("Bahan A")).toContain("21 box · 1 lot · Jumlah diterima 3.100 Pcs");
    absent("Bahan B");
    submit();

    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    expect(sentItems()).toEqual([
      { po_item_slug: "po-item-a", received_qty: 3100, supplier_batch: "B-1", packing_lines: [{ box_count: 10, box_content_qty: 200 }, { box_count: 11, box_content_qty: 100 }] },
    ]);
  });

  it("AC26: the same lines with two batches form two lots; the total stays 3.100 (BR54)", async () => {
    show();
    enterBoxes("10", "200");
    fireEvent.change(itemOf("Bahan A").getByRole("textbox", { name: "Batch supplier Bahan A" }), { target: { value: "B-1" } });
    fireEvent.click(itemOf("Bahan A").getByRole("button", { name: "Tambah Isi Lain" }));
    enterBoxes("11", "100", " baris 2");
    fireEvent.change(itemOf("Bahan A").getByRole("textbox", { name: "Batch supplier Bahan A baris 2" }), { target: { value: "B-2" } });
    expect(textOf("Bahan A")).toContain("21 box · 2 lot · Jumlah diterima 3.100 Pcs");
    absent("Bahan B");
    submit();

    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    expect(sentItems()).toEqual([
      { po_item_slug: "po-item-a", received_qty: 2000, supplier_batch: "B-1", packing_lines: [{ box_count: 10, box_content_qty: 200 }] },
      { po_item_slug: "po-item-a", received_qty: 1100, supplier_batch: "B-2", packing_lines: [{ box_count: 11, box_content_qty: 100 }] },
    ]);
  });

  it("AC27: an item without boxes stops the save at its box line until QC marks that it did not arrive", async () => {
    show();
    enterBoxes("31", "100");
    submit();
    const line = within(itemOf("Bahan B").getByRole("group", { name: "Baris box 1 Bahan B" }));
    expect(await line.findByText("Jumlah box wajib diisi")).toBeDefined();
    expect(receiveMock).not.toHaveBeenCalled();

    absent("Bahan B");
    expect(itemOf("Bahan B").queryByRole("spinbutton")).toBeNull();
    expect(itemOf("Bahan B").queryByRole("checkbox", { name: /Tidak ada batch/ })).toBeNull();
    submit();
    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    expect(sentItems()).toEqual([{ po_item_slug: "po-item-a", received_qty: 3100, packing_lines: [{ box_count: 31, box_content_qty: 100 }] }]);
  });

  it("a removed line takes its batch with it", async () => {
    show();
    absent("Bahan B");
    enterBoxes("10", "200");
    fireEvent.change(itemOf("Bahan A").getByRole("textbox", { name: "Batch supplier Bahan A" }), { target: { value: "B-1" } });
    fireEvent.click(itemOf("Bahan A").getByRole("button", { name: "Tambah Isi Lain" }));
    enterBoxes("11", "100", " baris 2");
    fireEvent.change(itemOf("Bahan A").getByRole("textbox", { name: "Batch supplier Bahan A baris 2" }), { target: { value: "B-2" } });
    fireEvent.click(itemOf("Bahan A").getByRole("button", { name: "Hapus baris box 1 Bahan A" }));
    expect(textOf("Bahan A")).toContain("11 box · 1 lot");
    submit();
    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    expect(sentItems()).toEqual([{ po_item_slug: "po-item-a", received_qty: 1100, supplier_batch: "B-2", packing_lines: [{ box_count: 11, box_content_qty: 100 }] }]);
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

// ─── Batch per box line and the internal batch number (final-decision BR54–BR59, change 2026-12-21) ───────
const BATCH_GRANTS = ["qc:incoming:receive", poPermission("LOCAL", "read"), poPermission("LOCAL", "receive")];
// The one field of "Tidak ada batch" and "Tidak ada nomor SJ" (BR64): its label is "Nomor internal" since 2026-12-22.
const NUMBER = /^Nomor internal/;
const taken = (number: string) => new ApiClientError(400, `Nomor ${number} sudah dipakai`, {
  code: "QC_INTERNAL_BATCH_TAKEN", details: [{ path: ["internal_batch_number"], message: `Nomor ${number} sudah dipakai` }],
});

// The host of the page: the real slot and receive hook, an `open` the test can toggle, and a signed-in session (the suggestion reads per scope).
function BatchHost({ incoming, open = true, reload = async () => true }: { incoming: ResponseQCIncomingDTO; open?: boolean; reload?: () => Promise<boolean> }) {
  const slot = useIncomingReceiveSlot();
  const receive = useIncomingReceive(incoming.slug, slot);
  return <IncomingReceiveDialog open={open} onOpenChange={vi.fn()} incoming={incoming} receive={receive} reload={reload} />;
}

describe("Terima Fisik batch per box line (BR54–BR59)", () => {
  let suggestMock: MockInstance<typeof service.internalBatchSuggestion>;
  const receiveIncoming = (overrides: Record<string, unknown> = {}) => ResponseQCIncomingSchema.parse(wireReceiveBatchIncoming(overrides));
  const signedInWrapper = () => {
    const store = signInWith(BATCH_GRANTS);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    return ({ children }: { children: ReactNode }) => <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
  };
  const mount = (incoming = receiveIncoming()) => render(<BatchHost incoming={incoming} />, { wrapper: signedInWrapper() });

  const item = (name: ItemName) => within(dialog().getByRole("group", { name: ITEM_GROUP[name] }));
  const lineOf = (name: string, line: number) => within(dialog().getByRole("group", { name: `Baris box ${line} ${name}` }));
  const place = (line: number) => (line > 1 ? ` baris ${line}` : "");
  const fillLine = (name: ItemName, line: number, boxes: string, content: string, batch?: string) => {
    if (line > 1) fireEvent.click(item(name).getByRole("button", { name: "Tambah Isi Lain" }));
    fireEvent.change(dialog().getByRole("spinbutton", { name: `Jumlah Box ${name}${place(line)}` }), { target: { value: boxes } });
    fireEvent.change(dialog().getByRole("spinbutton", { name: `Isi per Box ${name}${place(line)}` }), { target: { value: content } });
    if (batch !== undefined) fireEvent.change(dialog().getByRole("textbox", { name: `Batch supplier ${name}${place(line)}` }), { target: { value: batch } });
  };
  const markAbsentBatch = (name: string, line: number) => fireEvent.click(dialog().getByRole("checkbox", { name: `Tidak ada batch ${name}${place(line)}` }));
  const itemNotArrived = (name: ItemName) => fireEvent.click(item(name).getByRole("checkbox", { name: "Item ini tidak datang" }));
  const summaryOf = (name: ItemName) => (item(name).getByRole("status").textContent ?? "").replace(/\s+/g, " ");
  const numberField = () => dialog().getByRole("textbox", { name: NUMBER }) as HTMLInputElement;
  const sentBody = (call = 0) => receiveMock.mock.calls[call]?.[1];

  beforeEach(() => {
    vi.setSystemTime(new Date("2026-12-21T03:00:00.000Z"));
    suggestMock = vi.spyOn(service, "internalBatchSuggestion").mockResolvedValue(wireInternalBatchSuggestion("SJ-2612-IMP-001"));
  });

  it("AC75: each line has a batch field and 'Tidak ada batch', there is no 'Tambah batch', and two batches render two lots", async () => {
    receiveMock.mockResolvedValueOnce(receiveIncoming());
    mount();
    itemNotArrived("BOTOL KACA");
    fillLine("BOX PARFUM", 1, "20", "25", "B-2411");
    fillLine("BOX PARFUM", 2, "20", "25", "B-2412");

    for (const line of [1, 2]) {
      expect(lineOf("BOX PARFUM", line).getByRole("textbox", { name: /^Batch supplier BOX PARFUM/ })).toBeDefined();
      expect(lineOf("BOX PARFUM", line).getByRole("checkbox", { name: /^Tidak ada batch BOX PARFUM/ })).toBeDefined();
    }
    expect(dialog().queryByRole("button", { name: "Tambah batch" })).toBeNull();
    expect(summaryOf("BOX PARFUM")).toContain("40 box · 2 lot · Jumlah diterima 1.000 Pcs dari 1.000 Pcs");
    submit();

    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    expect(sentBody().items).toEqual([
      { po_item_slug: "po-item-box", received_qty: 500, supplier_batch: "B-2411", packing_lines: [{ box_count: 20, box_content_qty: 25 }] },
      { po_item_slug: "po-item-box", received_qty: 500, supplier_batch: "B-2412", packing_lines: [{ box_count: 20, box_content_qty: 25 }] },
    ]);
    expect(sentBody()).not.toHaveProperty("internal_batch_number");
  });

  it("AC76: 10 box B-2411, 10 box B-2412, and 20 box B-2411 show 1.000 Pcs in 2 lot, and B-2411 keeps both of its lines", async () => {
    receiveMock.mockResolvedValueOnce(receiveIncoming());
    mount();
    itemNotArrived("BOTOL KACA");
    fillLine("BOX PARFUM", 1, "10", "25", "B-2411");
    fillLine("BOX PARFUM", 2, "10", "25", "B-2412");
    fillLine("BOX PARFUM", 3, "20", "25", "B-2411");

    expect(summaryOf("BOX PARFUM")).toContain("40 box · 2 lot · Jumlah diterima 1.000 Pcs");
    submit();

    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    expect(sentBody().items).toEqual([
      { po_item_slug: "po-item-box", received_qty: 750, supplier_batch: "B-2411", packing_lines: [{ box_count: 10, box_content_qty: 25 }, { box_count: 20, box_content_qty: 25 }] },
      { po_item_slug: "po-item-box", received_qty: 250, supplier_batch: "B-2412", packing_lines: [{ box_count: 10, box_content_qty: 25 }] },
    ]);
  });

  it("AC77: two lines without a batch and without 'Tidak ada batch' show 1 lot and save one lot without a batch", async () => {
    receiveMock.mockResolvedValueOnce(receiveIncoming());
    mount();
    itemNotArrived("BOTOL KACA");
    fillLine("BOX PARFUM", 1, "20", "25");
    fillLine("BOX PARFUM", 2, "20", "25");

    expect(summaryOf("BOX PARFUM")).toContain("40 box · 1 lot · Jumlah diterima 1.000 Pcs");
    expect(dialog().queryByRole("textbox", { name: NUMBER })).toBeNull();
    submit();

    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    expect(sentBody().items).toEqual([
      { po_item_slug: "po-item-box", received_qty: 1000, packing_lines: [{ box_count: 20, box_content_qty: 25 }, { box_count: 20, box_content_qty: 25 }] },
    ]);
  });

  it("AC78: 'Nomor tanpa batch' shows once with SJ-2612-IMP-001, and the checked lines of both items show it with 'Tanpa batch supplier'", async () => {
    receiveMock.mockResolvedValueOnce(receiveIncoming());
    mount();
    fillLine("BOX PARFUM", 1, "20", "25");
    fillLine("BOX PARFUM", 2, "20", "25", "B-2411");
    fillLine("BOTOL KACA", 1, "20", "25");
    expect(dialog().queryByRole("textbox", { name: NUMBER })).toBeNull();

    markAbsentBatch("BOX PARFUM", 1);
    markAbsentBatch("BOTOL KACA", 1);

    await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-001"));
    expect(dialog().getAllByRole("textbox", { name: NUMBER })).toHaveLength(1);
    expect(dialog().getByText("Saran dari sistem; boleh diubah. Nomor tidak boleh sama dengan Incoming lain.")).toBeDefined();
    for (const [name, line] of [["BOX PARFUM", 1], ["BOTOL KACA", 1]] as const) {
      expect(lineOf(name, line).queryByRole("textbox", { name: /^Batch supplier/ })).toBeNull();
      expect(lineOf(name, line).getByText("SJ-2612-IMP-001")).toBeDefined();
      expect(lineOf(name, line).getByText("Tanpa batch supplier")).toBeDefined();
    }
    expect(suggestMock.mock.calls).toEqual([["inc-1", "2026-12-21", expect.any(Function)]]);
    submit();

    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    expect(sentBody().internal_batch_number).toBe("SJ-2612-IMP-001");
    expect(sentBody().items).toEqual([
      { po_item_slug: "po-item-box", received_qty: 500, supplier_batch_absent: true, packing_lines: [{ box_count: 20, box_content_qty: 25 }] },
      { po_item_slug: "po-item-box", received_qty: 500, supplier_batch: "B-2411", packing_lines: [{ box_count: 20, box_content_qty: 25 }] },
      { po_item_slug: "po-item-glass", received_qty: 500, supplier_batch_absent: true, packing_lines: [{ box_count: 20, box_content_qty: 25 }] },
    ]);
  });

  it("'Tidak ada batch' unchecked brings the batch field back empty; an empty number shows 'Nomor internal belum diisi'", async () => {
    suggestMock.mockResolvedValue(wireInternalBatchSuggestion(null));
    mount();
    fillLine("BOX PARFUM", 1, "20", "25", "B-2411");
    markAbsentBatch("BOX PARFUM", 1);
    expect(await lineOf("BOX PARFUM", 1).findByText("Nomor internal belum diisi")).toBeDefined();

    markAbsentBatch("BOX PARFUM", 1);

    expect((lineOf("BOX PARFUM", 1).getByRole("textbox", { name: "Batch supplier BOX PARFUM" }) as HTMLInputElement).value).toBe("");
  });

  it("AC79: a new Tanggal terima on a LOCAL PO reads again and shows SJ-2701-LCL-001; an edited value stays", async () => {
    suggestMock.mockImplementation(async (_slug, receivedOn) =>
      wireInternalBatchSuggestion(receivedOn === "2027-01-02" ? "SJ-2701-LCL-001" : "SJ-2612-LCL-005"));
    mount();
    fillLine("BOX PARFUM", 1, "20", "25");
    markAbsentBatch("BOX PARFUM", 1);
    await waitFor(() => expect(numberField().value).toBe("SJ-2612-LCL-005"));

    fireEvent.change(dialog().getByLabelText(/Tanggal terima fisik/), { target: { value: "2027-01-02" } });

    await waitFor(() => expect(numberField().value).toBe("SJ-2701-LCL-001"));
    expect(suggestMock.mock.calls.map(([slug, date]) => [slug, date])).toEqual([["inc-1", "2026-12-21"], ["inc-1", "2027-01-02"]]);

    fireEvent.change(numberField(), { target: { value: "SJ-LCL-GUDANG" } });
    fireEvent.change(dialog().getByLabelText(/Tanggal terima fisik/), { target: { value: "2026-12-21" } });

    await waitFor(() => expect(suggestMock).toHaveBeenCalledTimes(3));
    await act(async () => { await Promise.resolve(); });
    expect(numberField().value).toBe("SJ-LCL-GUDANG");
  });

  it("a failed suggestion read shows 'Saran nomor gagal dimuat.' with 'Coba Lagi'; the warehouse may still type", async () => {
    suggestMock.mockRejectedValueOnce(new ApiClientError(503, "Layanan tidak tersedia", { code: "SERVICE_UNAVAILABLE" }));
    mount();
    fillLine("BOX PARFUM", 1, "20", "25");
    markAbsentBatch("BOX PARFUM", 1);

    expect(await dialog().findByText("Saran nomor gagal dimuat.")).toBeDefined();
    expect(numberField().value).toBe("");
    expect(numberField().matches(":disabled")).toBe(false);

    fireEvent.click(dialog().getByRole("button", { name: "Coba Lagi" }));

    await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-001"));
    expect(dialog().queryByText("Saran nomor gagal dimuat.")).toBeNull();
  });

  it("a null suggestion leaves the field empty with 'Ketik nomor internal.'", async () => {
    suggestMock.mockResolvedValue(wireInternalBatchSuggestion(null));
    mount();
    fillLine("BOX PARFUM", 1, "20", "25");
    markAbsentBatch("BOX PARFUM", 1);

    expect(await dialog().findByText("Ketik nomor internal.")).toBeDefined();
    expect(numberField().value).toBe("");
  });

  it("AC80 and AC81: QC_INTERNAL_BATCH_TAKEN shows 'Nomor SJ-2612-IMP-001 sudah dipakai', puts SJ-2612-IMP-002 in the field, and focuses it", async () => {
    suggestMock.mockReset();
    suggestMock.mockResolvedValueOnce(wireInternalBatchSuggestion("SJ-2612-IMP-001")).mockResolvedValueOnce(wireInternalBatchSuggestion("SJ-2612-IMP-002"));
    receiveMock.mockRejectedValueOnce(taken("SJ-2612-IMP-001"));
    mount();
    itemNotArrived("BOTOL KACA");
    fillLine("BOX PARFUM", 1, "40", "25");
    markAbsentBatch("BOX PARFUM", 1);
    await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-001"));

    submit();

    expect(await dialog().findByText("Nomor SJ-2612-IMP-001 sudah dipakai")).toBeDefined();
    await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-002"));
    expect(numberField().getAttribute("aria-describedby")).toBe("internal_batch_number-error");
    expect(document.getElementById("internal_batch_number-error")?.textContent).toBe("Nomor SJ-2612-IMP-001 sudah dipakai");
    await waitFor(() => expect(document.activeElement).toBe(numberField()));
    expect(receiveMock).toHaveBeenCalledTimes(1);
    expect(suggestMock).toHaveBeenCalledTimes(2);
    expect((dialog().getByRole("button", { name: "Terima ke Gudang QC" }) as HTMLButtonElement).disabled).toBe(false);
  });

  // A browser removes the 110% question only after its exit animation, and Radix gives the focus back after that removal
  // (react-presence, react-focus-scope). jsdom runs no animation: the stub names one, and `endExitAnimation` ends it.
  const withExitAnimation = () => {
    // Radix matches the ended animation through CSS.escape, which jsdom does not have.
    if (typeof globalThis.CSS?.escape !== "function") {
      const before = Object.getOwnPropertyDescriptor(globalThis, "CSS");
      Object.defineProperty(globalThis, "CSS", { configurable: true, writable: true, value: { escape: (value: string) => value } });
      onTestFinished(() => { if (before) Object.defineProperty(globalThis, "CSS", before); else Reflect.deleteProperty(globalThis, "CSS"); });
    }
    const computed = globalThis.getComputedStyle;
    vi.spyOn(globalThis, "getComputedStyle").mockImplementation((element, pseudo) => {
      const style = computed(element, pseudo);
      if (element.getAttribute("role") !== "dialog") return style;
      const animation = () => (element.getAttribute("data-state") === "closed" ? "exit" : "enter");
      return new Proxy(style, { get: (target, key) => (key === "animationName" ? animation() : Reflect.get(target, key, target)) });
    });
  };
  const endExitAnimation = () => {
    // jsdom has no AnimationEvent: the event carries the name that Radix compares.
    for (const node of document.querySelectorAll('[role="dialog"][data-state="closed"]')) {
      fireEvent(node, Object.assign(new Event("animationend", { bubbles: true }), { animationName: "exit" }));
    }
  };
  // 1.250 Pcs is above 110% of 1.000 Pcs. The focus is on "Terima ke Gudang QC" when the question opens.
  const askAboveTolerance = async () => {
    itemNotArrived("BOTOL KACA");
    fillLine("BOX PARFUM", 1, "50", "25");
    fireEvent.change(item("BOX PARFUM").getByRole("textbox", { name: /^Alasan kelebihan terima/ }), { target: { value: "Kirim lebih" } });
    markAbsentBatch("BOX PARFUM", 1);
    await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-001"));
    const save = dialog().getByRole("button", { name: "Terima ke Gudang QC" });
    save.focus();
    fireEvent.click(save);
    return { save, asked: await question() };
  };
  // The form does its work during the exit animation; then the question leaves and Radix gives the focus back.
  const closeQuestion = async () => {
    await waitFor(() => expect(document.querySelector('[role="dialog"][data-state="closed"]')).not.toBeNull());
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    act(endExitAnimation);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: CONFIRM })).toBeNull());
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  };

  it("AC80 and AC81 after the 110% question: a confirmed excess refused with QC_INTERNAL_BATCH_TAKEN focuses the new number", async () => {
    withExitAnimation();
    suggestMock.mockReset();
    suggestMock.mockResolvedValueOnce(wireInternalBatchSuggestion("SJ-2612-IMP-001")).mockResolvedValueOnce(wireInternalBatchSuggestion("SJ-2612-IMP-002"));
    receiveMock.mockRejectedValueOnce(taken("SJ-2612-IMP-001"));
    mount();
    const { asked } = await askAboveTolerance();

    fireEvent.click(asked.getByRole("button", { name: "Simpan" }));
    await closeQuestion();

    expect(receiveMock).toHaveBeenCalledTimes(1);
    expect(sentBody().items).toEqual([expect.objectContaining({ supplier_batch_absent: true, confirm_over_tolerance: true })]);
    expect(dialog().getByText("Nomor SJ-2612-IMP-001 sudah dipakai")).toBeDefined();
    await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-002"));
    await waitFor(() => expect(document.activeElement).toBe(numberField()));
  });

  it("\"Batal\" of the 110% question gives the focus back to \"Terima ke Gudang QC\"", async () => {
    withExitAnimation();
    mount();
    const { save, asked } = await askAboveTolerance();

    fireEvent.click(asked.getByRole("button", { name: "Batal" }));
    await closeQuestion();

    expect(document.activeElement).toBe(save);
    expect(receiveMock).not.toHaveBeenCalled();
  });

  it("AC82: a number of 101 characters is refused at the field; SJ-2612-IMP-GDG1 is sent with the marked row", async () => {
    receiveMock.mockResolvedValueOnce(receiveIncoming());
    mount();
    itemNotArrived("BOTOL KACA");
    fillLine("BOX PARFUM", 1, "40", "25");
    markAbsentBatch("BOX PARFUM", 1);
    await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-001"));

    fireEvent.change(numberField(), { target: { value: "S".repeat(101) } });
    submit();

    expect(await dialog().findByText("Batch supplier maksimal 100 karakter")).toBeDefined();
    expect(numberField().getAttribute("aria-invalid")).toBe("true");
    expect(receiveMock).not.toHaveBeenCalled();

    fireEvent.change(numberField(), { target: { value: "SJ-2612-IMP-GDG1" } });
    submit();

    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    expect(sentBody()).toMatchObject({ internal_batch_number: "SJ-2612-IMP-GDG1", items: [{ po_item_slug: "po-item-box", supplier_batch_absent: true }] });
  });

  it("a supplier batch equal to the number is refused at its line with 'Batch sama dengan nomor internal'", async () => {
    mount();
    itemNotArrived("BOTOL KACA");
    fillLine("BOX PARFUM", 1, "20", "25");
    markAbsentBatch("BOX PARFUM", 1);
    fillLine("BOX PARFUM", 2, "20", "25", "SJ-2612-IMP-001");
    await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-001"));

    submit();

    expect(await lineOf("BOX PARFUM", 2).findByText("Batch sama dengan nomor internal")).toBeDefined();
    expect(receiveMock).not.toHaveBeenCalled();
  });

  it("a server error on the second packing line of a grouped row shows at the third visible line", async () => {
    const message = "Jumlah box terlalu besar";
    receiveMock.mockRejectedValueOnce(new ApiClientError(422, "Validasi gagal", { details: [{ path: ["items", 0, "packing_lines", 1, "box_count"], message }] }));
    mount();
    itemNotArrived("BOTOL KACA");
    fillLine("BOX PARFUM", 1, "10", "25", "B-1");
    fillLine("BOX PARFUM", 2, "10", "25", "B-2");
    fillLine("BOX PARFUM", 3, "20", "25", "B-1");

    submit();

    expect(await lineOf("BOX PARFUM", 3).findByText(message)).toBeDefined();
    expect(lineOf("BOX PARFUM", 1).queryByText(message)).toBeNull();
    expect(lineOf("BOX PARFUM", 2).queryByText(message)).toBeNull();
  });

  it("a lost reply resends the identical grouped body (same key, versions, files) after a detail refresh, and reopens with the visible lines", async () => {
    receiveMock.mockRejectedValueOnce(new TypeError("Lost")).mockResolvedValueOnce(receiveIncoming({ status: "QUANTITY_CHECK" }));
    const reload = vi.fn(async () => true);
    const view = render(<BatchHost incoming={receiveIncoming()} reload={reload} />, { wrapper: signedInWrapper() });
    itemNotArrived("BOTOL KACA");
    fillLine("BOX PARFUM", 1, "10", "25", "B-1");
    fillLine("BOX PARFUM", 2, "10", "25");
    markAbsentBatch("BOX PARFUM", 2);
    fillLine("BOX PARFUM", 3, "20", "25", "B-1");
    await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-001"));
    fireEvent.click(dialog().getByRole("button", { name: "Tambah file Surat Jalan" }));
    chooseFile("sj-baru.pdf");

    submit();
    expect(await dialog().findByText("Status penyimpanan belum pasti")).toBeDefined();
    fireEvent.click(dialog().getByRole("button", { name: "Periksa Data" }));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    // The refreshed detail has new versions; the kept attempt does not take them.
    const refreshed = receiveIncoming({ version: 4, po: { ...wireReceiveBatchIncoming().po, version: 6 } });
    view.rerender(<BatchHost incoming={refreshed} reload={reload} open={false} />);
    view.rerender(<BatchHost incoming={refreshed} reload={reload} />);

    expect((dialog().getByRole("textbox", { name: "Batch supplier BOX PARFUM" }) as HTMLInputElement).value).toBe("B-1");
    expect(lineOf("BOX PARFUM", 2).getByText("SJ-2612-IMP-001")).toBeDefined();
    expect(lineOf("BOX PARFUM", 2).getByText("Tanpa batch supplier")).toBeDefined();
    expect((dialog().getByRole("textbox", { name: "Batch supplier BOX PARFUM baris 3" }) as HTMLInputElement).value).toBe("B-1");
    expect(item("BOTOL KACA").getByRole("checkbox", { name: "Item ini tidak datang" }).getAttribute("aria-checked")).toBe("true");
    expect(numberField().value).toBe("SJ-2612-IMP-001");
    expect(numberField().matches(":disabled")).toBe(true);

    fireEvent.click(dialog().getByRole("button", { name: "Kirim Ulang" }));

    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(2));
    const [first, second] = receiveMock.mock.calls;
    expect(second?.[1]).toEqual(first?.[1]);
    expect(second?.[1].idempotency_key).toBe(first?.[1].idempotency_key);
    expect(second?.[1].sj_files?.[0]?.file).toBe(first?.[1].sj_files?.[0]?.file);
    expect(second?.[1]).toMatchObject({ expected_version: 3, expected_po_version: 5, internal_batch_number: "SJ-2612-IMP-001" });
    expect(second?.[1].items).toEqual([
      { po_item_slug: "po-item-box", received_qty: 750, supplier_batch: "B-1", packing_lines: [{ box_count: 10, box_content_qty: 25 }, { box_count: 20, box_content_qty: 25 }] },
      { po_item_slug: "po-item-box", received_qty: 250, supplier_batch_absent: true, packing_lines: [{ box_count: 10, box_content_qty: 25 }] },
    ]);
  });

  // User-approved layout (2026-12-22-qc-receive-form-layout, CountBoxLines pattern, ui.md:118-120):
  // compact 2-column grid on mobile and one horizontal row from md, preserving DOM and keyboard order.
  // CODE review r1 F1 and F2: below 640px the mark and the total have their own rows, the batch keeps 10rem from md, and a long
  // total wraps. jsdom has no layout, so the classes are the check.
  it("a marked and an unmarked line with a delete button use the responsive row grid, in the order of the form", async () => {
    mount();
    fillLine("BOX PARFUM", 1, "10", "25", "B-1");
    fillLine("BOX PARFUM", 2, "10", "25");
    markAbsentBatch("BOX PARFUM", 2);
    expect(await lineOf("BOX PARFUM", 2).findByText("Tanpa batch supplier")).toBeDefined();

    for (const line of [1, 2]) {
      const group = dialog().getByRole("group", { name: `Baris box ${line} BOX PARFUM` });
      const remove = lineOf("BOX PARFUM", line).getByRole("button", { name: `Hapus baris box ${line} BOX PARFUM` });
      expect(group.className.split(" ")).toEqual(expect.arrayContaining([
        "grid",
        "grid-cols-2",
        "md:grid-cols-[5.5rem_8rem_minmax(10rem,1fr)_auto_auto]",
      ]));
      const mark = lineOf("BOX PARFUM", line).getByRole("checkbox", { name: `Tidak ada batch BOX PARFUM${place(line)}` });
      expect(mark.parentElement?.className.split(" ")).toEqual(expect.arrayContaining(["col-span-2", "sm:col-span-1"]));
      expect(remove.parentElement?.className.split(" ")).toEqual(expect.arrayContaining(["col-span-2", "sm:col-span-1"]));
      // A unit without spaces breaks too (CODE review r2 F6).
      expect(lineOf("BOX PARFUM", line).getByText(/^= /).className.split(" ")).toContain("wrap-anywhere");
      const order = [
        lineOf("BOX PARFUM", line).getByRole("spinbutton", { name: `Jumlah Box BOX PARFUM${place(line)}` }),
        lineOf("BOX PARFUM", line).getByRole("spinbutton", { name: `Isi per Box BOX PARFUM${place(line)}` }),
        line === 1
          ? lineOf("BOX PARFUM", line).getByRole("textbox", { name: "Batch supplier BOX PARFUM" })
          : lineOf("BOX PARFUM", line).getByText("Tanpa batch supplier"),
        mark,
        lineOf("BOX PARFUM", line).getByText(/^= /),
        remove,
      ];
      for (const [before, after] of order.slice(0, -1).map((element, index) => [element, order[index + 1]!] as const)) {
        expect(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      }
    }
  });

  // CODE review fe r1 F7 (FS10, FQ07): a sure refusal ends the attempt, so a new open starts with a new key, also for identical input.
  it("a sure refusal, Batal, a reopen, and identical input send the identical body with a new key", async () => {
    receiveMock.mockRejectedValueOnce(new ApiClientError(400, "Status berubah", { code: "QC_STATE_INVALID" })).mockResolvedValueOnce(receiveIncoming({ status: "QUANTITY_CHECK" }));
    const view = render(<BatchHost incoming={receiveIncoming()} />, { wrapper: signedInWrapper() });
    const fill = () => {
      itemNotArrived("BOTOL KACA");
      fillLine("BOX PARFUM", 1, "40", "25", "B-1");
    };
    fill();
    submit();
    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect((dialog().getByRole("button", { name: "Terima ke Gudang QC" }) as HTMLButtonElement).disabled).toBe(false));

    view.rerender(<BatchHost incoming={receiveIncoming()} open={false} />);
    view.rerender(<BatchHost incoming={receiveIncoming()} />);
    fill();
    submit();

    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(2));
    const [first, second] = receiveMock.mock.calls;
    const { idempotency_key: firstKey, ...firstBody } = first?.[1] ?? {};
    const { idempotency_key: secondKey, ...secondBody } = second?.[1] ?? {};
    expect(secondBody).toEqual(firstBody);
    expect(firstKey).toEqual(expect.any(String));
    expect(secondKey).toEqual(expect.any(String));
    expect(secondKey).not.toBe(firstKey);
  });

  // Review fe r1 F2 (BR57, BR58, FU04): the number of an old date never stays, the first read shows, and a reopen fills again.
  it("a new Tanggal terima empties the number of the old date while its read is pending, with 'Memuat saran nomor...'", async () => {
    let answerJanuary: (number: string) => void = () => undefined;
    const january = new Promise<ReturnType<typeof wireInternalBatchSuggestion>>((resolve) => { answerJanuary = (number) => resolve(wireInternalBatchSuggestion(number)); });
    suggestMock.mockImplementation(async (_slug, receivedOn) => (receivedOn === "2027-01-02" ? january : wireInternalBatchSuggestion("SJ-2612-IMP-001")));
    mount();
    fillLine("BOX PARFUM", 1, "20", "25");
    markAbsentBatch("BOX PARFUM", 1);
    await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-001"));

    fireEvent.change(dialog().getByLabelText(/Tanggal terima fisik/), { target: { value: "2027-01-02" } });

    await waitFor(() => expect(numberField().value).toBe(""));
    expect(dialog().getByText("Memuat saran nomor...")).toBeDefined();
    await act(async () => { answerJanuary("SJ-2701-IMP-001"); });
    await waitFor(() => expect(numberField().value).toBe("SJ-2701-IMP-001"));
    expect(dialog().queryByText("Memuat saran nomor...")).toBeNull();
  });

  it("a reopen fills the field again with the unchanged suggestion", async () => {
    const view = render(<BatchHost incoming={receiveIncoming()} />, { wrapper: signedInWrapper() });
    fillLine("BOX PARFUM", 1, "20", "25");
    markAbsentBatch("BOX PARFUM", 1);
    await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-001"));

    view.rerender(<BatchHost incoming={receiveIncoming()} open={false} />);
    view.rerender(<BatchHost incoming={receiveIncoming()} />);
    fillLine("BOX PARFUM", 1, "20", "25");
    markAbsentBatch("BOX PARFUM", 1);

    await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-001"));
  });

  // Review fe r5 F1 (FT05): only an event starts a read. The open render still has the old mark; the reset of the open removes it.
  it("a close with a marked line and a reopen read nothing until a new mark, then once", async () => {
    const view = render(<BatchHost incoming={receiveIncoming()} />, { wrapper: signedInWrapper() });
    fillLine("BOX PARFUM", 1, "20", "25");
    markAbsentBatch("BOX PARFUM", 1);
    await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-001"));
    expect(suggestMock).toHaveBeenCalledTimes(1);

    view.rerender(<BatchHost incoming={receiveIncoming()} open={false} />);
    view.rerender(<BatchHost incoming={receiveIncoming()} />);
    await act(async () => { await Promise.resolve(); });

    expect(suggestMock).toHaveBeenCalledTimes(1);
    expect(dialog().queryByRole("textbox", { name: NUMBER })).toBeNull();
    fillLine("BOX PARFUM", 1, "20", "25");
    await act(async () => { await Promise.resolve(); });
    expect(suggestMock).toHaveBeenCalledTimes(1);

    markAbsentBatch("BOX PARFUM", 1);

    await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-001"));
    expect(suggestMock).toHaveBeenCalledTimes(2);
  });

  // Review fe r1 F4 (FS12, BR59, AC80, AC81): the attempt keeps its number through Kirim Ulang; the replacement waits for the release.
  it("a typed number, a lost reply, and QC_INTERNAL_BATCH_TAKEN on Kirim Ulang: no read during the resend, then the next suggestion replaces the typed number", async () => {
    let answerNext: (number: string) => void = () => undefined;
    const next = new Promise<ReturnType<typeof wireInternalBatchSuggestion>>((resolve) => { answerNext = (number) => resolve(wireInternalBatchSuggestion(number)); });
    let refuseResend: (error: unknown) => void = () => undefined;
    const resend = new Promise<never>((_resolve, reject) => { refuseResend = reject; });
    suggestMock.mockReset();
    // Review fe r6 F1 (FT05): the replacement read starts in the refusal handler, before the render that unlocks the form.
    let lockedAtRead: boolean | undefined;
    suggestMock.mockResolvedValueOnce(wireInternalBatchSuggestion("SJ-2612-IMP-001")).mockImplementationOnce(() => {
      lockedAtRead = numberField().closest("fieldset")?.disabled;
      return next;
    });
    receiveMock.mockRejectedValueOnce(new TypeError("Lost")).mockReturnValueOnce(resend);
    mount();
    itemNotArrived("BOTOL KACA");
    fillLine("BOX PARFUM", 1, "40", "25");
    markAbsentBatch("BOX PARFUM", 1);
    await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-001"));
    fireEvent.change(numberField(), { target: { value: "SJ-2612-IMP-GDG1" } });
    submit();
    expect(await dialog().findByText("Status penyimpanan belum pasti")).toBeDefined();

    fireEvent.click(dialog().getByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(2));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

    expect(suggestMock).toHaveBeenCalledTimes(1);
    expect(numberField().value).toBe("SJ-2612-IMP-GDG1");
    await act(async () => { refuseResend(taken("SJ-2612-IMP-GDG1")); });
    expect(await dialog().findByText("Nomor SJ-2612-IMP-GDG1 sudah dipakai")).toBeDefined();
    await waitFor(() => expect(suggestMock).toHaveBeenCalledTimes(2));
    expect(lockedAtRead).toBe(true);
    expect(numberField().value).toBe("SJ-2612-IMP-GDG1");
    await act(async () => { answerNext("SJ-2612-IMP-002"); });
    expect(suggestMock).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-002"));
    expect(sentBody(1)).toEqual(sentBody(0));
    expect(sentBody(1).internal_batch_number).toBe("SJ-2612-IMP-GDG1");
  });

  // Review fe r2 F4 (BR59, AC80, AC81): a failed replacement read stays pending until a success, an edit, or a new key.
  it.each([
    ["without an edit, Coba Lagi puts SJ-2612-IMP-002 over the refused number", null, "SJ-2612-IMP-002"],
    ["after an edit, Coba Lagi keeps the typed number", "SJ-2612-IMP-GDG2", "SJ-2612-IMP-GDG2"],
  ] as const)("a typed number refused with QC_INTERNAL_BATCH_TAKEN and a failed replacement read: %s", async (_case, edit, shown) => {
    suggestMock.mockReset();
    suggestMock.mockResolvedValueOnce(wireInternalBatchSuggestion("SJ-2612-IMP-001"))
      .mockRejectedValueOnce(new ApiClientError(429, "Terlalu banyak permintaan", { code: "RATE_LIMITED" }))
      .mockResolvedValueOnce(wireInternalBatchSuggestion("SJ-2612-IMP-002"));
    receiveMock.mockRejectedValueOnce(taken("SJ-2612-IMP-GDG1"));
    mount();
    itemNotArrived("BOTOL KACA");
    fillLine("BOX PARFUM", 1, "40", "25");
    markAbsentBatch("BOX PARFUM", 1);
    await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-001"));
    fireEvent.change(numberField(), { target: { value: "SJ-2612-IMP-GDG1" } });
    submit();
    expect(await dialog().findByText("Nomor SJ-2612-IMP-GDG1 sudah dipakai")).toBeDefined();
    expect(await dialog().findByText("Saran nomor gagal dimuat.")).toBeDefined();
    expect(numberField().value).toBe("SJ-2612-IMP-GDG1");
    if (edit) fireEvent.change(numberField(), { target: { value: edit } });

    fireEvent.click(dialog().getByRole("button", { name: "Coba Lagi" }));

    await waitFor(() => expect(suggestMock).toHaveBeenCalledTimes(3));
    // The retry shows "Memuat saran nomor..." in place of the error until its read ends.
    await waitFor(() => expect(dialog().queryByText("Memuat saran nomor...")).toBeNull());
    expect(dialog().queryByText("Saran nomor gagal dimuat.")).toBeNull();
    await waitFor(() => expect(numberField().value).toBe(shown));
    expect(receiveMock).toHaveBeenCalledTimes(1);
  });

  // Review fe r3 F2 (BR57, BR59, AC82): a paste of the first suggestion is an edit; a later suggestion never replaces it.
  it("a paste of the first suggestion after a failed replacement read: Coba Lagi keeps it, and the receive sends it", async () => {
    suggestMock.mockReset();
    suggestMock.mockResolvedValueOnce(wireInternalBatchSuggestion("SJ-2612-IMP-001"))
      .mockRejectedValueOnce(new ApiClientError(429, "Terlalu banyak permintaan", { code: "RATE_LIMITED" }))
      .mockResolvedValueOnce(wireInternalBatchSuggestion("SJ-2612-IMP-003"));
    receiveMock.mockRejectedValueOnce(taken("SJ-2612-IMP-GDG1")).mockResolvedValueOnce(receiveIncoming());
    mount();
    itemNotArrived("BOTOL KACA");
    fillLine("BOX PARFUM", 1, "40", "25");
    markAbsentBatch("BOX PARFUM", 1);
    await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-001"));
    fireEvent.change(numberField(), { target: { value: "SJ-2612-IMP-GDG1" } });
    submit();
    expect(await dialog().findByText("Saran nomor gagal dimuat.")).toBeDefined();
    fireEvent.change(numberField(), { target: { value: "SJ-2612-IMP-001" } });

    fireEvent.click(dialog().getByRole("button", { name: "Coba Lagi" }));
    await waitFor(() => expect(suggestMock).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(dialog().queryByText("Saran nomor gagal dimuat.")).toBeNull());
    expect(numberField().value).toBe("SJ-2612-IMP-001");
    submit();

    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(2));
    expect(sentBody(1).internal_batch_number).toBe("SJ-2612-IMP-001");
  });

  // Review fe r4 F1 (BR59, AC80, AC81): the refusal stays pending across an uncheck and a recheck on the same date.
  it.each([
    ["without an edit, the recheck read replaces the refused number", null, "SJ-2612-IMP-003"],
    ["after an edit, the recheck keeps the typed number", "SJ-2612-IMP-GDG2", "SJ-2612-IMP-GDG2"],
  ] as const)("QC_INTERNAL_BATCH_TAKEN, a failed replacement read, an uncheck and a recheck: %s, and the receive sends it", async (_case, edit, sent) => {
    suggestMock.mockReset();
    suggestMock.mockResolvedValueOnce(wireInternalBatchSuggestion("SJ-2612-IMP-001"))
      .mockRejectedValueOnce(new ApiClientError(429, "Terlalu banyak permintaan", { code: "RATE_LIMITED" }))
      .mockResolvedValueOnce(wireInternalBatchSuggestion("SJ-2612-IMP-003"));
    receiveMock.mockRejectedValueOnce(taken("SJ-2612-IMP-GDG1")).mockResolvedValueOnce(receiveIncoming());
    mount();
    itemNotArrived("BOTOL KACA");
    fillLine("BOX PARFUM", 1, "40", "25");
    markAbsentBatch("BOX PARFUM", 1);
    await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-001"));
    fireEvent.change(numberField(), { target: { value: "SJ-2612-IMP-GDG1" } });
    submit();
    expect(await dialog().findByText("Saran nomor gagal dimuat.")).toBeDefined();
    if (edit) fireEvent.change(numberField(), { target: { value: edit } });

    markAbsentBatch("BOX PARFUM", 1);
    markAbsentBatch("BOX PARFUM", 1);
    await waitFor(() => expect(suggestMock).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(dialog().queryByText("Memuat saran nomor...")).toBeNull());
    await waitFor(() => expect(numberField().value).toBe(sent));
    submit();

    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(2));
    expect(sentBody(1).internal_batch_number).toBe(sent);
    expect(suggestMock).toHaveBeenCalledTimes(3);
  });

  // BR29, BR54, BR56 (review fe r1 F1): the automatic rest line follows the line whose edit made it, with its batch and its mark.
  describe("the rest line of a second source line", () => {
    const typeContent = (line: number, content: string) =>
      fireEvent.change(dialog().getByRole("spinbutton", { name: `Isi per Box BOX PARFUM${place(line)}` }), { target: { value: content } });
    const typeBatch = (line: number, batch: string) =>
      fireEvent.change(dialog().getByRole("textbox", { name: `Batch supplier BOX PARFUM${place(line)}` }), { target: { value: batch } });
    const restLine = () => lineOf("BOX PARFUM", 2);
    const restMark = () => restLine().getByRole("checkbox", { name: "Tidak ada batch BOX PARFUM baris 2" }).getAttribute("aria-checked");
    /** 1.000 Pcs: line 1 takes 33 box @ 30 and its rest line 1 box @ 10; line 3 takes 4 per box, so the rest becomes 1 box @ 2. */
    const fillTwoSources = (first: () => void, third: () => void) => {
      itemNotArrived("BOTOL KACA");
      first();
      typeContent(1, "30");
      fireEvent.click(item("BOX PARFUM").getByRole("button", { name: "Tambah Isi Lain" }));
      third();
      typeContent(3, "4");
    };

    it("takes the batch B-2 of the third line, so B-1 keeps 990 Pcs and B-2 gets 10 Pcs", async () => {
      receiveMock.mockResolvedValueOnce(receiveIncoming());
      mount();
      fillTwoSources(() => typeBatch(1, "B-1"), () => typeBatch(3, "B-2"));

      expect((restLine().getByRole("textbox", { name: "Batch supplier BOX PARFUM baris 2" }) as HTMLInputElement).value).toBe("B-2");
      submit();

      await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
      expect(sentBody().items).toEqual([
        { po_item_slug: "po-item-box", received_qty: 990, supplier_batch: "B-1", packing_lines: [{ box_count: 33, box_content_qty: 30 }] },
        { po_item_slug: "po-item-box", received_qty: 10, supplier_batch: "B-2", packing_lines: [{ box_count: 1, box_content_qty: 2 }, { box_count: 2, box_content_qty: 4 }] },
      ]);
    });

    it("drops the mark of the first line when the third line has the batch B-2", async () => {
      receiveMock.mockResolvedValueOnce(receiveIncoming());
      mount();
      fillTwoSources(() => markAbsentBatch("BOX PARFUM", 1), () => typeBatch(3, "B-2"));

      expect(restMark()).toBe("false");
      await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-001"));
      submit();

      await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
      expect(sentBody().items).toEqual([
        { po_item_slug: "po-item-box", received_qty: 990, supplier_batch_absent: true, packing_lines: [{ box_count: 33, box_content_qty: 30 }] },
        { po_item_slug: "po-item-box", received_qty: 10, supplier_batch: "B-2", packing_lines: [{ box_count: 1, box_content_qty: 2 }, { box_count: 2, box_content_qty: 4 }] },
      ]);
    });

    it("takes the mark of the third line, so the rest goes with the internal batch number", async () => {
      receiveMock.mockResolvedValueOnce(receiveIncoming());
      mount();
      fillTwoSources(() => typeBatch(1, "B-1"), () => markAbsentBatch("BOX PARFUM", 3));

      expect(restMark()).toBe("true");
      await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-001"));
      submit();

      await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
      expect(sentBody().items).toEqual([
        { po_item_slug: "po-item-box", received_qty: 990, supplier_batch: "B-1", packing_lines: [{ box_count: 33, box_content_qty: 30 }] },
        { po_item_slug: "po-item-box", received_qty: 10, supplier_batch_absent: true, packing_lines: [{ box_count: 1, box_content_qty: 2 }, { box_count: 2, box_content_qty: 4 }] },
      ]);
    });

    it("keeps a batch that QC typed on the rest line", () => {
      mount();
      itemNotArrived("BOTOL KACA");
      typeBatch(1, "B-1");
      typeContent(1, "30");
      typeBatch(2, "B-9");
      fireEvent.click(item("BOX PARFUM").getByRole("button", { name: "Tambah Isi Lain" }));
      typeBatch(3, "B-2");
      typeContent(3, "4");

      expect((restLine().getByRole("textbox", { name: "Batch supplier BOX PARFUM baris 2" }) as HTMLInputElement).value).toBe("B-9");
      expect(restMark()).toBe("false");
      expect(dialog().queryByRole("group", { name: "Baris box 4 BOX PARFUM" })).toBeNull();
    });
  });

  // ─── Tidak ada nomor SJ (final-decision BR63–BR66, change 2026-12-22) ───────
  describe("Tidak ada nomor SJ (BR63–BR66)", () => {
    const INTERNAL = "SJ-2612-IMP-005";
    // No SJ number and no SJ date stored. The Packing List and the Surat Jalan file are stored.
    const withoutSj = (overrides: Record<string, unknown> = {}) => receiveIncoming({ delivery_note_number: null, delivery_note_date: null, ...overrides });
    // The Incoming of AC89: the Packing List stored, no Surat Jalan file.
    const withoutSjFile = () => withoutSj({ attachments: [receiveIncoming().attachments!.find((file) => file.document_type === "PACKING_LIST")] });
    const sjMark = () => dialog().queryByRole("checkbox", { name: "Tidak ada nomor SJ" });
    const checkSjMark = () => fireEvent.click(sjMark()!);
    const sjPart = () => within(dialog().getByRole("group", { name: "Surat Jalan" }));

    beforeEach(() => {
      vi.setSystemTime(new Date("2026-12-22T03:00:00.000Z"));
      suggestMock.mockResolvedValue(wireInternalBatchSuggestion(INTERNAL));
    });

    it("AC89: the mark hides Nomor SJ and Tanggal SJ, shows the internal number with Nomor internal and Tanggal terima, and saves with the uploaded SJ file", async () => {
      receiveMock.mockResolvedValueOnce(receiveIncoming());
      mount(withoutSjFile());
      itemNotArrived("BOTOL KACA");
      fillLine("BOX PARFUM", 1, "40", "25", "B-2411");

      checkSjMark();

      await waitFor(() => expect(numberField().value).toBe(INTERNAL));
      expect(dialog().queryByLabelText(/Nomor SJ/)).toBeNull();
      expect(dialog().queryByLabelText(/Tanggal SJ/)).toBeNull();
      expect(sjPart().getByText(INTERNAL)).toBeDefined();
      expect(sjPart().getByText("Nomor internal")).toBeDefined();
      expect(sjPart().getByText(formatSjDate("2026-12-22"))).toBeDefined();
      expect(dialog().getByRole("group", { name: "Tambah file Surat Jalan" }).textContent).toContain("Wajib: PDF atau foto Surat Jalan");
      expect(suggestMock.mock.calls).toEqual([["inc-1", "2026-12-22", expect.any(Function)]]);
      chooseFile("foto-sj.pdf");
      submit();

      await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
      expect(sentBody()).toMatchObject({ delivery_note_number_absent: true, internal_batch_number: INTERNAL });
      expect(sentBody()?.sj_files?.map((selection: { file: File }) => selection.file.name)).toEqual(["foto-sj.pdf"]);
      expect(sentBody()).not.toHaveProperty("delivery_note_number");
      expect(sentBody()).not.toHaveProperty("delivery_note_date");
      expect(sentBody().items).toEqual([
        { po_item_slug: "po-item-box", received_qty: 1000, supplier_batch: "B-2411", packing_lines: [{ box_count: 40, box_content_qty: 25 }] },
      ]);
    });

    it("BR66: the mark without a Surat Jalan file is refused at the file, and nothing is sent", async () => {
      mount(withoutSjFile());
      itemNotArrived("BOTOL KACA");
      fillLine("BOX PARFUM", 1, "40", "25", "B-2411");
      checkSjMark();
      await waitFor(() => expect(numberField().value).toBe(INTERNAL));

      submit();

      expect(await dialog().findByText("File Surat Jalan wajib diunggah")).toBeDefined();
      expect(dialog().queryByText("Nomor SJ wajib diisi")).toBeNull();
      expect(receiveMock).not.toHaveBeenCalled();
    });

    it("AC90: with a Tidak ada batch line one Nomor internal field shows, and the line shows the same number", async () => {
      receiveMock.mockResolvedValueOnce(receiveIncoming());
      mount(withoutSj());
      itemNotArrived("BOTOL KACA");
      fillLine("BOX PARFUM", 1, "40", "25");
      checkSjMark();
      markAbsentBatch("BOX PARFUM", 1);

      await waitFor(() => expect(numberField().value).toBe(INTERNAL));
      expect(dialog().getAllByRole("textbox", { name: NUMBER })).toHaveLength(1);
      expect(lineOf("BOX PARFUM", 1).getByText(INTERNAL)).toBeDefined();
      expect(sjPart().getByText(INTERNAL)).toBeDefined();
      submit();

      await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
      expect(sentBody()).toMatchObject({ delivery_note_number_absent: true, internal_batch_number: INTERNAL, items: [{ po_item_slug: "po-item-box", supplier_batch_absent: true }] });
    });

    it("AC91: the mark without a Packing List file is refused with File Packing List wajib diunggah, and nothing is sent", async () => {
      mount(withoutSj({ attachments: [receiveIncoming().attachments!.find((file) => file.document_type === "DELIVERY_NOTE")] }));
      itemNotArrived("BOTOL KACA");
      fillLine("BOX PARFUM", 1, "40", "25", "B-2411");
      checkSjMark();
      await waitFor(() => expect(numberField().value).toBe(INTERNAL));

      submit();

      expect(await dialog().findByText(PACKING_LIST_REQUIRED)).toBeDefined();
      expect(dialog().queryByText("File Surat Jalan wajib diunggah")).toBeNull();
      expect(receiveMock).not.toHaveBeenCalled();
    });

    // C12: the whole 44 px row is the target on a phone (lot-inspection ui.md:365), not only the small box and its text.
    it("AC89: a tap on the row of Tidak ada nomor SJ, beside the box and its text, checks and unchecks the mark", async () => {
      mount(withoutSj());
      const row = sjMark()!.parentElement!;
      expect(row.className).toContain("max-sm:min-h-11");

      fireEvent.click(row);
      await waitFor(() => expect(sjMark()!.getAttribute("aria-checked")).toBe("true"));
      fireEvent.click(sjMark()!.parentElement!);
      await waitFor(() => expect(sjMark()!.getAttribute("aria-checked")).toBe("false"));
    });

    it("AC92: an Incoming that stores SJ-01 has no Tidak ada nomor SJ", () => {
      mount(withoutSj({ delivery_note_number: "SJ-01", delivery_note_date: "2026-12-20" }));

      expect(sjMark()).toBeNull();
      expect((dialog().getByLabelText(/Nomor SJ/) as HTMLInputElement).value).toBe("SJ-01");
    });

    it("AC93: QC_INTERNAL_BATCH_TAKEN with the mark is shown at Nomor internal, and the field gets SJ-2612-IMP-005", async () => {
      suggestMock.mockResolvedValueOnce(wireInternalBatchSuggestion("SJ-2612-IMP-004")).mockResolvedValue(wireInternalBatchSuggestion(INTERNAL));
      receiveMock.mockRejectedValueOnce(taken("SJ-2612-IMP-004"));
      mount(withoutSj());
      itemNotArrived("BOTOL KACA");
      fillLine("BOX PARFUM", 1, "40", "25", "B-2411");
      checkSjMark();
      await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-004"));

      submit();

      expect(await dialog().findByText("Nomor SJ-2612-IMP-004 sudah dipakai")).toBeDefined();
      await waitFor(() => expect(numberField().value).toBe(INTERNAL));
      expect(sentBody()).toMatchObject({ delivery_note_number_absent: true, internal_batch_number: "SJ-2612-IMP-004" });
    });

    // C9: each date has its own suggestion, so a kept old suggestion or a missing second read fails (BR64, AC79).
    it("AC94: a stored SJ date of 20/12/2026 stays: the text shows it, a new Tanggal terima reads and shows its own number, and the request sends no date", async () => {
      const NEXT = "SJ-2612-IMP-003";
      suggestMock.mockImplementation(async (_slug, receivedOn) => wireInternalBatchSuggestion(receivedOn === "2026-12-21" ? NEXT : INTERNAL));
      receiveMock.mockResolvedValueOnce(receiveIncoming());
      mount(withoutSj({ delivery_note_date: "2026-12-20" }));
      itemNotArrived("BOTOL KACA");
      fillLine("BOX PARFUM", 1, "40", "25", "B-2411");
      checkSjMark();
      await waitFor(() => expect(numberField().value).toBe(INTERNAL));

      expect(sjPart().getByText(formatSjDate("2026-12-20"))).toBeDefined();
      fireEvent.change(dialog().getByLabelText(/Tanggal terima fisik/), { target: { value: "2026-12-21" } });
      expect(sjPart().getByText(formatSjDate("2026-12-20"))).toBeDefined();
      // A new Tanggal terima reads the suggestion of that date, and the SJ text shows it with its mark (AC79, BR64).
      await waitFor(() => expect(numberField().value).toBe(NEXT));
      expect(suggestMock.mock.calls).toEqual([["inc-1", "2026-12-22", expect.any(Function)], ["inc-1", "2026-12-21", expect.any(Function)]]);
      expect(sjPart().getByText(NEXT)).toBeDefined();
      expect(sjPart().queryByText(INTERNAL)).toBeNull();
      expect(sjPart().getByText("Nomor internal")).toBeDefined();
      submit();

      await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
      expect(sentBody()).toMatchObject({ received_on: "2026-12-21", delivery_note_number_absent: true, internal_batch_number: NEXT });
      expect(sentBody()).not.toHaveProperty("delivery_note_number");
      expect(sentBody()).not.toHaveProperty("delivery_note_date");
    });

    it("without a stored SJ date the text follows a changed Tanggal terima; unchecked, the SJ inputs come back empty", async () => {
      mount(withoutSj());
      // C9: typed SJ values go at the check, so an uncheck that kept them fails.
      fireEvent.change(dialog().getByLabelText(/Nomor SJ/), { target: { value: "SJ-99" } });
      fireEvent.change(dialog().getByLabelText(/Tanggal SJ/), { target: { value: "2026-12-19" } });
      checkSjMark();
      await waitFor(() => expect(numberField().value).toBe(INTERNAL));
      fireEvent.change(dialog().getByLabelText(/Tanggal terima fisik/), { target: { value: "2026-12-21" } });
      expect(sjPart().getByText(formatSjDate("2026-12-21"))).toBeDefined();

      checkSjMark();

      expect((dialog().getByLabelText(/Nomor SJ/) as HTMLInputElement).value).toBe("");
      expect((dialog().getByLabelText(/Tanggal SJ/) as HTMLInputElement).value).toBe("");
      expect(dialog().queryByRole("textbox", { name: NUMBER })).toBeNull();
    });

    it("an empty Nomor internal shows Nomor internal belum diisi in the Surat Jalan part", async () => {
      suggestMock.mockResolvedValue(wireInternalBatchSuggestion(null));
      mount(withoutSj());
      checkSjMark();

      expect(await sjPart().findByText("Nomor internal belum diisi")).toBeDefined();
    });

    it("a refusal at delivery_note_number_absent reads the Incoming again; the stored number removes the mark and shows in Nomor SJ", async () => {
      const reload = vi.fn(async () => true);
      const refused = new ApiClientError(400, "Nomor SJ sudah tersimpan (SJ-01)", {
        code: "QC_STATE_INVALID", details: [{ path: ["delivery_note_number_absent"], message: "Nomor SJ sudah tersimpan (SJ-01)" }],
      });
      receiveMock.mockRejectedValueOnce(refused);
      const view = render(<BatchHost incoming={withoutSj()} reload={reload} />, { wrapper: signedInWrapper() });
      itemNotArrived("BOTOL KACA");
      fillLine("BOX PARFUM", 1, "40", "25", "B-2411");
      checkSjMark();
      await waitFor(() => expect(numberField().value).toBe(INTERNAL));

      submit();

      expect(await dialog().findByText("Nomor SJ sudah tersimpan (SJ-01)")).toBeDefined();
      await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
      view.rerender(<BatchHost incoming={withoutSj({ delivery_note_number: "SJ-01", delivery_note_date: "2026-12-20", version: 4 })} reload={reload} />);
      await waitFor(() => expect(sjMark()).toBeNull());
      expect((dialog().getByLabelText(/Nomor SJ/) as HTMLInputElement).value).toBe("SJ-01");
      expect(dialog().queryByRole("textbox", { name: NUMBER })).toBeNull();
    });

    // CODE review branch r1 C1 (DS-M06, FF06): the message of "Nomor internal" goes with its field. When the last mark goes, the
    // field goes, and a later mark shows it again with the suggestion and without the old message.
    describe("the message of Nomor internal when its last mark goes (CODE r1 C1)", () => {
      const EMPTY_NUMBER = "Nomor internal wajib diisi";
      const numberError = () => document.getElementById("internal_batch_number-error");
      // The first read has no number, so the untouched field stays empty and the save is refused at it; later reads suggest INTERNAL.
      const refuseEmptyNumber = async (mark: () => void) => {
        suggestMock.mockReset();
        suggestMock.mockResolvedValueOnce(wireInternalBatchSuggestion(null)).mockResolvedValue(wireInternalBatchSuggestion(INTERNAL));
        mount(withoutSj());
        itemNotArrived("BOTOL KACA");
        fillLine("BOX PARFUM", 1, "40", "25", "B-2411");
        mark();
        expect(await dialog().findByText("Ketik nomor internal.")).toBeDefined();
        submit();
        expect(await dialog().findByText(EMPTY_NUMBER)).toBeDefined();
        expect(numberField().getAttribute("aria-invalid")).toBe("true");
      };
      const expectSuggestedWithoutError = async () => {
        await waitFor(() => expect(numberField().value).toBe(INTERNAL));
        expect(numberField().getAttribute("aria-invalid")).not.toBe("true");
        expect(numberError()).toBeNull();
        expect(dialog().queryByText(EMPTY_NUMBER)).toBeNull();
      };

      it("(a) a save refused with an empty Nomor internal, then the mark unchecked and checked: the suggestion shows without the message", async () => {
        await refuseEmptyNumber(checkSjMark);

        checkSjMark();
        expect(dialog().queryByRole("textbox", { name: NUMBER })).toBeNull();
        checkSjMark();

        await expectSuggestedWithoutError();
        expect(receiveMock).not.toHaveBeenCalled();
      });

      it("(b) after QC_INTERNAL_BATCH_TAKEN, the mark unchecked and checked shows the suggestion without the taken message", async () => {
        suggestMock.mockResolvedValueOnce(wireInternalBatchSuggestion("SJ-2612-IMP-004")).mockResolvedValue(wireInternalBatchSuggestion(INTERNAL));
        receiveMock.mockRejectedValueOnce(taken("SJ-2612-IMP-004"));
        mount(withoutSj());
        itemNotArrived("BOTOL KACA");
        fillLine("BOX PARFUM", 1, "40", "25", "B-2411");
        checkSjMark();
        await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-004"));
        submit();
        expect(await dialog().findByText("Nomor SJ-2612-IMP-004 sudah dipakai")).toBeDefined();
        await waitFor(() => expect(numberField().value).toBe(INTERNAL));

        checkSjMark();
        expect(dialog().queryByRole("textbox", { name: NUMBER })).toBeNull();
        checkSjMark();

        await expectSuggestedWithoutError();
        expect(dialog().queryByText("Nomor SJ-2612-IMP-004 sudah dipakai")).toBeNull();
      });

      it("(c) a Tidak ada batch line keeps the field, so the uncheck of Tidak ada nomor SJ keeps its message", async () => {
        await refuseEmptyNumber(() => {
          checkSjMark();
          markAbsentBatch("BOX PARFUM", 1);
        });

        checkSjMark();

        expect(numberField().value).toBe("");
        expect(numberField().getAttribute("aria-invalid")).toBe("true");
        expect(numberError()?.textContent).toBe(EMPTY_NUMBER);
      });

      it("Tidak ada batch alone: its last mark unchecked and checked shows the suggestion without the message", async () => {
        await refuseEmptyNumber(() => markAbsentBatch("BOX PARFUM", 1));

        markAbsentBatch("BOX PARFUM", 1);
        expect(dialog().queryByRole("textbox", { name: NUMBER })).toBeNull();
        markAbsentBatch("BOX PARFUM", 1);

        await expectSuggestedWithoutError();
      });

      it("(d) a stored SJ number that arrives from the server removes the mark and its message; a later Tidak ada batch shows the suggestion clean", async () => {
        const reload = vi.fn(async () => true);
        suggestMock.mockReset();
        suggestMock.mockResolvedValueOnce(wireInternalBatchSuggestion(null)).mockResolvedValue(wireInternalBatchSuggestion(INTERNAL));
        const view = render(<BatchHost incoming={withoutSj()} reload={reload} />, { wrapper: signedInWrapper() });
        itemNotArrived("BOTOL KACA");
        fillLine("BOX PARFUM", 1, "40", "25", "B-2411");
        checkSjMark();
        expect(await dialog().findByText("Ketik nomor internal.")).toBeDefined();
        submit();
        expect(await dialog().findByText(EMPTY_NUMBER)).toBeDefined();

        view.rerender(<BatchHost incoming={withoutSj({ delivery_note_number: "SJ-B", delivery_note_date: "2026-12-20" })} reload={reload} />);
        await waitFor(() => expect(sjMark()).toBeNull());
        expect(dialog().queryByRole("textbox", { name: NUMBER })).toBeNull();
        markAbsentBatch("BOX PARFUM", 1);

        await expectSuggestedWithoutError();
      });
    });
  });
});

describe("Terima Fisik lot limit (AC88)", () => {
  // The kept lines of an attempt fill the form at the open; the released attempt leaves them editable.
  const items = (itemCount: number, lotsPerItem: number) => Array.from({ length: itemCount }, (_, itemIndex) => ({
    slug: `item-${itemIndex}`, po_item_slug: `po-item-${itemIndex}`, ...distinctItem(itemIndex, `RM-${itemIndex}`, `Bahan ${itemIndex}`, "Pcs"),
    item_unit_qty: 0, delivery_note_qty: lotsPerItem * 10, allocated_qty: lotsPerItem * 10, received_qty: 0, accepted_qty: 0, difference_qty: 0, lots: [],
  }));
  const display = (itemCount: number, lotsPerItem: number) => ({
    items: Array.from({ length: itemCount }, (_, itemIndex) => ({
      po_item_slug: `po-item-${itemIndex}`, over_receipt_reason: "",
      lines: Array.from({ length: lotsPerItem }, (_, lot) => ({ box_count: 1, box_content_qty: 10, supplier_batch: `B-${itemIndex}-${lot}`, supplier_batch_absent: false })),
    })),
    absent: {}, internal_batch_number: "", rows: [],
  });
  const show = (itemCount: number, lotsPerItem: number) => {
    const { wrapper } = setupQueryClient();
    const incoming = ResponseQCIncomingSchema.parse({ ...storedSjIncoming(), items: items(itemCount, lotsPerItem) });
    const submitMock = vi.fn(async (_payload: { items: readonly unknown[] }) => ({ sent: true as const, response: incoming }));
    const idle = { isSaving: false, canResend: true, firstSendFailure: null, postReplayRejection: null, acknowledge: () => true, submit: submitMock, resend: vi.fn() };
    const payload = { expected_version: 1, expected_po_version: 1, received_on: "2026-12-10", items: [], display: display(itemCount, lotsPerItem) };
    const dialogOf = (state: object) => <IncomingReceiveDialog open onOpenChange={vi.fn()} incoming={incoming} reload={async () => true}
      // reason: a stub of the page attempt; the real hook cannot hold 102 lots, because the form refuses them.
      receive={{ ...idle, ...state } as unknown as ComponentProps<typeof IncomingReceiveDialog>["receive"]} />;
    const view = render(dialogOf({ status: "uncertain", attempt: { key: "k", payload } }), { wrapper });
    view.rerender(dialogOf({ status: "idle", attempt: null }));
    return submitMock;
  };

  it("AC88: 102 lots show the Alert 'Maksimal 100 lot per Terima Fisik' and send no request", async () => {
    const submitMock = show(6, 17);

    submit();

    const alert = await dialog().findByText("Maksimal 100 lot per Terima Fisik");
    expect(alert.closest("[role='alert']")).not.toBeNull();
    await act(async () => { await Promise.resolve(); });
    expect(submitMock).not.toHaveBeenCalled();
  });

  it("AC88: 100 lots send one request with 100 rows", async () => {
    const submitMock = show(5, 20);

    submit();

    await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1));
    expect(dialog().queryByText("Maksimal 100 lot per Terima Fisik")).toBeNull();
    expect(submitMock.mock.calls[0]?.[0].items).toHaveLength(100);
  });
});
