/** @vitest-environment jsdom */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Provider } from "jotai";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResponseQCIncomingSchema, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { ApiClientError } from "@/lib/api";
import * as service from "@/features/qc/incoming/incoming.service";
import { qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";
import { useIncomingSupplierBatch } from "@/features/qc/incoming/use.incoming-supplier-batch";
import { useQCSession } from "@/features/qc/use.qc-session";
import { IncomingBatchDialog } from "@/features/qc/incoming/components/incoming-batch-dialog";
import { formatSjDate } from "@/features/qc/qc-format";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { wireBatchIncoming, wireBatchLot, wireDecidedLot } from "../qc.fixtures";
import { setupQueryClient } from "../qc.render";
import { UUID } from "./render-incoming-hook";

vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }),
}));

// "Ubah Terima Fisik" with the page state around it: the real attempt hook; only the service is spied (FQ03).
const RECEIVE_GRANTS = ["qc:incoming:read", "qc:incoming:receive", "purchase:po:local:read", "purchase:po:local:receive"];
const LOT_A = "LOT-202612-00019";
const LOT_B = "LOT-202612-00020";
const LOT_C = "LOT-202612-00021";
const LOT_D = "LOT-202612-00022";

const incomingWith = (lots: readonly Record<string, unknown>[]): ResponseQCIncomingDTO => ResponseQCIncomingSchema.parse(wireBatchIncoming(lots));
const reload = vi.fn(async () => true);

function Page({ incoming }: { incoming: ResponseQCIncomingDTO }) {
  const recovery = useIncomingSupplierBatch(incoming.slug);
  useQuery({ queryKey: qcIncomingKeys.scopedDetail(incoming.slug, useQCSession().scope), queryFn: () => incoming });
  const [open, setOpen] = useState(true);
  return open
    ? <IncomingBatchDialog incoming={incoming} recovery={recovery} reload={reload} canPreview onClose={() => setOpen(false)} />
    : <p>Dialog tertutup</p>;
}

function openDialog(incoming: ResponseQCIncomingDTO) {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const { wrapper } = setupQueryClient();
  const store = signInWith(RECEIVE_GRANTS);
  render(<Provider store={store}><Page incoming={incoming} /></Provider>, { wrapper });
  return within(screen.getByRole("dialog", { name: "Ubah Terima Fisik" }));
}

const save = vi.spyOn(service, "updateSupplierBatches");
const dialog = () => within(screen.getByRole("dialog", { name: "Ubah Terima Fisik" }));
const batchField = (lotCode: string) => dialog().getByRole<HTMLInputElement>("textbox", { name: `Batch supplier ${lotCode}` });
const typeBatch = (lotCode: string, value: string) => fireEvent.change(batchField(lotCode), { target: { value } });
const saveButton = () => dialog().getByRole<HTMLButtonElement>("button", { name: "Simpan" });
const lotGroup = (lotCode: string) => within(dialog().getByRole("group", { name: `Lot ${lotCode}` }));
const sentBodies = () => save.mock.calls.map(([, body]) => body);
const fieldError = (lotCode: string) => {
  const id = batchField(lotCode).getAttribute("aria-describedby");
  return id ? document.getElementById(id)?.textContent : undefined;
};

beforeEach(() => {
  save.mockReset();
  reload.mockClear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Ubah Terima Fisik: the receipt as text (AC51)", () => {
  it("AC51 shows the Surat Jalan number and date, the two files with Lihat, 40 boxes of 25, and 1.000 Pcs as text", () => {
    const view = openDialog(incomingWith([wireBatchLot("lot-a", LOT_A)]));

    expect(view.getByText("Hanya batch supplier yang dapat diubah.")).toBeDefined();
    expect(view.getByText(new RegExp(`SJ-0912 · ${formatSjDate("2026-12-18")}`))).toBeDefined();
    expect(view.getByRole("button", { name: /^Lihat ?packing-list\.pdf$/ })).toBeDefined();
    expect(view.getByRole("button", { name: /^Lihat ?surat-jalan\.pdf$/ })).toBeDefined();
    expect(lotGroup(LOT_A).getByText(/40 box @ 25/)).toBeDefined();
    expect(lotGroup(LOT_A).getByText(/1\.000 Pcs/)).toBeDefined();
  });

  it("AC51 names the place of each lot, and an item that did not come shows its name and Tidak datang without a warehouse", () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A), wireDecidedLot("lot-b", LOT_B, { supplier_batch: "B-2411" })]));

    expect(lotGroup(LOT_A).getByText("Stok di")).toBeDefined();
    expect(lotGroup(LOT_A).getByText("Gudang QC")).toBeDefined();
    expect(lotGroup(LOT_A).getByText(/Tujuan/)).toBeDefined();
    expect(lotGroup(LOT_A).getByText("Gudang RM")).toBeDefined();
    expect(lotGroup(LOT_B).getByText(/Stok di/)).toBeDefined();
    expect(lotGroup(LOT_B).getByText("Gudang RM")).toBeDefined();
    const absent = within(dialog().getByRole("group", { name: "Item BOTOL KACA" }));
    expect(absent.getByText("Tidak datang")).toBeDefined();
    expect(absent.queryByText(/Gudang/)).toBeNull();
  });

  it("AC51 an item that did not come shows only its name and Tidak datang, without its quantity (ui.md:117)", () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A)]));

    const absent = dialog().getByRole("group", { name: "Item BOTOL KACA" });
    expect(absent.textContent).toBe("BOTOL KACATidak datang");
  });

  it("AC51 only Batch supplier is a field: no upload area and no Item ini tidak datang", () => {
    const view = openDialog(incomingWith([wireBatchLot("lot-a", LOT_A)]));

    expect(view.getAllByRole("textbox").map((input) => input.getAttribute("aria-label"))).toEqual([`Batch supplier ${LOT_A}`]);
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(view.queryByRole("checkbox")).toBeNull();
    expect(view.queryByText("Item ini tidak datang")).toBeNull();
    expect(view.queryByText(/Tambah file/)).toBeNull();
  });
});

describe("Ubah Terima Fisik: the batch field (AC52, AC55, AC56)", () => {
  it("AC52 refuses 101 characters at the field with Batch supplier maksimal 100 karakter, and sends nothing", async () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A)]));

    typeBatch(LOT_A, "B".repeat(101));
    fireEvent.click(saveButton());

    await waitFor(() => expect(fieldError(LOT_A)).toBe("Batch supplier maksimal 100 karakter"));
    expect(save).not.toHaveBeenCalled();
  });

  it("AC52 saves B-2412 with the shown expected_supplier_batch, one key, and closes", async () => {
    const incoming = incomingWith([wireBatchLot("lot-a", LOT_A)]);
    save.mockResolvedValue(incoming);
    openDialog(incoming);

    typeBatch(LOT_A, " B-2412 ");
    fireEvent.click(saveButton());

    await screen.findByText("Dialog tertutup");
    expect(save.mock.calls).toEqual([["inc-1", { lots: [{ lot_slug: "lot-a", expected_supplier_batch: null, supplier_batch: "B-2412" }] }, expect.stringMatching(UUID), expect.any(Function)]]);
  });

  it("AC52 has no choice for a lot without a batch, and an empty field of such a lot is not sent", async () => {
    const incoming = incomingWith([wireBatchLot("lot-a", LOT_A), wireBatchLot("lot-d", LOT_D)]);
    save.mockResolvedValue(incoming);
    const view = openDialog(incoming);

    expect(view.queryByRole("checkbox")).toBeNull();
    expect(view.queryByRole("radio")).toBeNull();
    typeBatch(LOT_D, "B-2412");
    fireEvent.click(saveButton());

    await screen.findByText("Dialog tertutup");
    expect(sentBodies()).toEqual([{ lots: [{ lot_slug: "lot-d", expected_supplier_batch: null, supplier_batch: "B-2412" }] }]);
  });

  it("AC52 refuses an emptied B-2412 at the field with Batch supplier wajib diisi, and sends nothing", async () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B-2412" })]));

    typeBatch(LOT_A, "  ");
    fireEvent.click(saveButton());

    await waitFor(() => expect(fieldError(LOT_A)).toBe("Batch supplier wajib diisi"));
    expect(save).not.toHaveBeenCalled();
  });

  it("AC55 asks no reason: a change of B-2411 to B-2412 saves with the batch field only", async () => {
    const incoming = incomingWith([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B-2411" })]);
    save.mockResolvedValue(incoming);
    const view = openDialog(incoming);

    typeBatch(LOT_A, "B-2412");

    expect(view.queryByRole("textbox", { name: /Alasan/ })).toBeNull();
    fireEvent.click(saveButton());
    await screen.findByText("Dialog tertutup");
    expect(sentBodies()).toEqual([{ lots: [{ lot_slug: "lot-a", expected_supplier_batch: "B-2411", supplier_batch: "B-2412" }] }]);
  });

  it("AC56 shows the batch of a decided lot as text beside RELEASE, and of a lot rejected whole beside ISSUE", () => {
    openDialog(incomingWith([
      wireBatchLot("lot-a", LOT_A),
      wireDecidedLot("lot-b", LOT_B, { supplier_batch: "B-2411" }),
      wireDecidedLot("lot-c", LOT_C, { supplier_batch: null, good_qty: 0, reject_qty: 1000, quality_status: "REJECT" }),
    ]));

    expect(lotGroup(LOT_B).getByText("RELEASE")).toBeDefined();
    expect(lotGroup(LOT_B).getByText("Batch supplier: B-2411")).toBeDefined();
    expect(lotGroup(LOT_B).queryByRole("textbox")).toBeNull();
    expect(lotGroup(LOT_C).getByText("ISSUE")).toBeDefined();
    expect(lotGroup(LOT_C).getByText("Batch supplier: -")).toBeDefined();
    expect(lotGroup(LOT_C).queryByRole("textbox")).toBeNull();
  });
});

describe("Ubah Terima Fisik: save and close", () => {
  it("Simpan is off while nothing changed, on after a change, and off again when the change is undone", () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B-2411" })]));

    expect(saveButton().disabled).toBe(true);
    typeBatch(LOT_A, "B-2412");
    expect(saveButton().disabled).toBe(false);
    typeBatch(LOT_A, "B-2411 ");
    expect(saveButton().disabled).toBe(true);
  });

  it("Batal with a changed field asks Buang perubahan? with Buang and Batal; Buang closes without a request", async () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A)]));

    typeBatch(LOT_A, "B-2412");
    fireEvent.click(dialog().getByRole("button", { name: "Batal" }));
    const question = within(await screen.findByRole("dialog", { name: "Buang perubahan?" }));
    expect(question.getByRole("button", { name: "Batal" })).toBeDefined();
    fireEvent.click(question.getByRole("button", { name: "Buang" }));

    await screen.findByText("Dialog tertutup");
    expect(save).not.toHaveBeenCalled();
  });

  it("Batal without a change closes at once", async () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A)]));

    fireEvent.click(dialog().getByRole("button", { name: "Batal" }));

    await screen.findByText("Dialog tertutup");
    expect(screen.queryByRole("dialog", { name: "Buang perubahan?" })).toBeNull();
  });

  it("sends only the changed lots, each with the batch that the dialog showed", async () => {
    const incoming = incomingWith([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B-2410" }), wireBatchLot("lot-d", LOT_D, { supplier_batch: "B-2411" })]);
    save.mockResolvedValue(incoming);
    openDialog(incoming);

    typeBatch(LOT_D, "B-2412");
    fireEvent.click(saveButton());

    await screen.findByText("Dialog tertutup");
    expect(sentBodies()).toEqual([{ lots: [{ lot_slug: "lot-d", expected_supplier_batch: "B-2411", supplier_batch: "B-2412" }] }]);
  });

  it("AC57 a duplicate refused on the second line lands on the field of that lot", async () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A), wireBatchLot("lot-d", LOT_D)]));
    save.mockRejectedValueOnce(new ApiClientError(400, "Item PO dan batch supplier tidak boleh duplikat", {
      code: "QC_SUPPLIER_BATCH_DUPLICATE", details: [{ path: "lots.1.supplier_batch", message: "Item PO dan batch supplier tidak boleh duplikat" }],
    }));

    typeBatch(LOT_A, "B-2411");
    typeBatch(LOT_D, "B-2412");
    fireEvent.click(saveButton());

    await waitFor(() => expect(fieldError(LOT_D)).toBe("Item PO dan batch supplier tidak boleh duplikat"));
    expect(fieldError(LOT_A)).toBeUndefined();
    expect(batchField(LOT_D).disabled).toBe(false);
  });

  it("a 409 STALE_VERSION shows the Alert Batch sudah diubah with Muat Ulang, which reloads the Incoming", async () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A)]));
    save.mockRejectedValueOnce(new ApiClientError(409, "Data berubah", { code: "STALE_VERSION" }));

    typeBatch(LOT_A, "B-2412");
    fireEvent.click(saveButton());

    const alert = within(await dialog().findByRole("alert"));
    expect(alert.getByText("Batch sudah diubah. Muat ulang untuk melihat batch terbaru.")).toBeDefined();
    fireEvent.click(alert.getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  });
});
