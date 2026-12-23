/** @vitest-environment jsdom */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Provider } from "jotai";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResponseQCIncomingSchema, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import * as service from "@/features/qc/incoming/incoming.service";
import * as attachmentService from "@/features/qc/attachment/attachment.service";
import { qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";
import { useIncomingSupplierBatch } from "@/features/qc/incoming/use.incoming-supplier-batch";
import { useQCSession } from "@/features/qc/use.qc-session";
import { IncomingBatchDialog } from "@/features/qc/incoming/components/incoming-batch-dialog";
import { IncomingBatchOpener, IncomingBatchPart, useIncomingBatchPart } from "@/features/qc/incoming/components/incoming-batch-part";
import { errorAtom } from "@/shared/store";
import { formatSjDate } from "@/features/qc/qc-format";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { wireBatchIncoming, wireBatchLot, wireDecidedLot, wireInternalBatchSuggestion } from "../qc.fixtures";
import { leaveUnknown, setupQueryClient } from "../qc.render";
import { clickWithFocus, RENDER_ORDERS } from "../render-order";
import { UUID } from "./render-incoming-hook";

vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }),
}));
vi.mock("@/components/ui/form/date-picker", () => import("@/test/purchase/tracking/date-picker.stub"));

// "Ubah Terima Fisik" with the page state around it: the real attempt hook; only the service is spied (FQ03).
const RECEIVE_GRANTS = ["qc:incoming:read", "qc:incoming:receive", "purchase:po:local:read", "qc:category:local:read", "purchase:po:local:receive"];
const LOT_A = "LOT-202612-00019";
const LOT_B = "LOT-202612-00020";
const LOT_C = "LOT-202612-00021";
const LOT_D = "LOT-202612-00022";

const incomingWith = (lots: readonly Record<string, unknown>[]): ResponseQCIncomingDTO => ResponseQCIncomingSchema.parse(wireBatchIncoming(lots));
const reload = vi.fn(async () => true);

type PageProps = { incoming: ResponseQCIncomingDTO; opener: boolean };

/** The page around the dialog: its title, the opener, and the attempt of the page (FS12, L472). */
function Page({ incoming, opener }: PageProps) {
  const recovery = useIncomingSupplierBatch(incoming.slug);
  useQuery({ queryKey: qcIncomingKeys.scopedDetail(incoming.slug, useQCSession().scope), queryFn: () => incoming });
  const [open, setOpen] = useState(true);
  return (
    <>
      <h1>QCI-2026-0001</h1>
      {opener && <Button type="button" onClick={() => setOpen(true)}>Buka</Button>}
      {open
        ? <IncomingBatchDialog incoming={incoming} recovery={recovery} onReload={reload} canPreview onClose={() => setOpen(false)} />
        : <p>Dialog tertutup</p>}
    </>
  );
}

function openDialog(incoming: ResponseQCIncomingDTO, grants = RECEIVE_GRANTS) {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const { wrapper } = setupQueryClient();
  const store = signInWith(grants);
  currentStore = store;
  const ui = (next: ResponseQCIncomingDTO, opener = true) => <Provider store={store}><Page incoming={next} opener={opener} /></Provider>;
  const { rerender } = render(ui(incoming), { wrapper });
  update = (next, opener) => rerender(ui(next, opener));
  return within(screen.getByRole("dialog", { name: "Ubah Terima Fisik" }));
}
/** The jotai store of the last open: its toasts. */
let currentStore: ReturnType<typeof signInWith> | undefined;
/** A new read of the page; `opener: false` removes the opener. */
let update: (next: ResponseQCIncomingDTO, opener?: boolean) => void = () => undefined;
const lost = () => new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch"));
/** Reopens the dialog from the opener, which has the focus first. */
const reopen = async () => {
  const opener = screen.getByRole("button", { name: "Buka" });
  opener.focus();
  fireEvent.click(opener);
  await screen.findByRole("dialog", { name: "Ubah Terima Fisik" });
};

const save = vi.spyOn(service, "updateSupplierBatches");
// "Nomor internal" reads its suggestion after the receipt without a date (final-decision api.md → Suggestion read).
const suggest = vi.spyOn(service, "internalBatchSuggestion");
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
  suggest.mockReset();
  suggest.mockResolvedValue(wireInternalBatchSuggestion("SJ-2612-IMP-002"));
  // L517: mockReset also drops the Once queue of a failed test; the read answers true again.
  reload.mockReset();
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

  // F6 (r2): the stored documents sit outside the locked fields (final-decision ui.md:116).
  it("AC51 Lihat opens the preview while the batch input is locked by an uncertain save", async () => {
    vi.spyOn(attachmentService, "download").mockResolvedValue({ url: "https://files.example.com/preview", expires_at: new Date() });
    const view = openDialog(incomingWith([wireBatchLot("lot-a", LOT_A)]));
    save.mockRejectedValueOnce(lost());
    typeBatch(LOT_A, "B-2412");
    fireEvent.click(saveButton());
    await dialog().findByText("Status penyimpanan belum pasti");
    expect(batchField(LOT_A).matches(":disabled")).toBe(true);

    const lihat = view.getByRole<HTMLButtonElement>("button", { name: /^Lihat ?surat-jalan\.pdf$/ });
    expect(lihat.matches(":disabled")).toBe(false);
    fireEvent.click(lihat);

    expect(await screen.findByRole("dialog", { name: "Pratinjau Lampiran" })).toBeDefined();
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

  // README → Rules that this change replaces: an open lot without a batch also has "Tidak ada batch" (BR61).
  it("AC51 only Batch supplier and Tidak ada batch are fields: no upload area and no Item ini tidak datang", () => {
    const view = openDialog(incomingWith([wireBatchLot("lot-a", LOT_A)]));

    expect(view.getAllByRole("textbox").map((input) => input.getAttribute("aria-label"))).toEqual([`Batch supplier ${LOT_A}`]);
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(view.getAllByRole("checkbox").map((box) => box.getAttribute("aria-label"))).toEqual([`Tidak ada batch ${LOT_A}`]);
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

  // README → Rules that this change replaces: the dialog has "Tidak ada batch" for a lot without a batch (BR61).
  it("AC52 has Tidak ada batch for a lot without a batch, and an empty unchecked field of such a lot is not sent", async () => {
    const incoming = incomingWith([wireBatchLot("lot-a", LOT_A), wireBatchLot("lot-d", LOT_D)]);
    save.mockResolvedValue(incoming);
    const view = openDialog(incoming);

    expect(lotGroup(LOT_A).getByRole("checkbox", { name: `Tidak ada batch ${LOT_A}` }).getAttribute("aria-checked")).toBe("false");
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

  it("a 409 STALE_VERSION shows the Alert Data sudah diubah with Muat Ulang, which reloads the Incoming", async () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A)]));
    save.mockRejectedValueOnce(new ApiClientError(409, "Data berubah", { code: "STALE_VERSION" }));

    typeBatch(LOT_A, "B-2412");
    fireEvent.click(saveButton());

    const alert = within(await dialog().findByRole("alert"));
    expect(alert.getByText("Data sudah diubah. Muat ulang untuk melihat data terbaru.")).toBeDefined();
    fireEvent.click(alert.getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  });

  it("AC57 a refusal at lots.0.supplier_batch lands on the second field when the first lot is unchanged (FE1-07)", async () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B-2410" }), wireBatchLot("lot-d", LOT_D)]));
    save.mockRejectedValueOnce(new ApiClientError(400, "Item PO dan batch supplier tidak boleh duplikat", {
      code: "QC_SUPPLIER_BATCH_DUPLICATE", details: [{ path: "lots.0.supplier_batch", message: "Item PO dan batch supplier tidak boleh duplikat" }],
    }));

    typeBatch(LOT_D, "B-2410");
    fireEvent.click(saveButton());

    await waitFor(() => expect(fieldError(LOT_D)).toBe("Item PO dan batch supplier tidak boleh duplikat"));
    expect(fieldError(LOT_A)).toBeUndefined();
    expect(sentBodies()).toEqual([{ lots: [{ lot_slug: "lot-d", expected_supplier_batch: null, supplier_batch: "B-2410" }] }]);
  });
});

// FE1-04: the 409 reload keeps the dialog and the entries until a read succeeds (L472).
describe("Ubah Terima Fisik: Muat Ulang after 409 STALE_VERSION", () => {
  const stale = () => new ApiClientError(409, "Data berubah", { code: "STALE_VERSION" });
  const refuseStale = async () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B-2411" })]));
    save.mockRejectedValueOnce(stale());
    typeBatch(LOT_A, "B-2412");
    fireEvent.click(saveButton());
    return within(await dialog().findByRole("alert"));
  };

  it("a slow read keeps the field and Simpan off; its success shows the new batch", async () => {
    let answer: (fresh: boolean) => void = () => undefined;
    reload.mockImplementationOnce(() => new Promise<boolean>((resolve) => { answer = resolve; }));
    const alert = await refuseStale();

    fireEvent.click(alert.getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect(batchField(LOT_A).matches(":disabled")).toBe(true));
    expect(saveButton().disabled).toBe(true);
    expect(batchField(LOT_A).value).toBe("B-2412");

    update(incomingWith([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B-2413" })]));
    await act(async () => answer(true));
    await waitFor(() => expect(batchField(LOT_A).value).toBe("B-2413"));
    expect(batchField(LOT_A).matches(":disabled")).toBe(false);
    expect(dialog().queryByText("Data sudah diubah. Muat ulang untuk melihat data terbaru.")).toBeNull();
  });

  it("a failed read keeps the dialog, the Alert, and the typed batch", async () => {
    reload.mockResolvedValueOnce(false);
    const alert = await refuseStale();

    fireEvent.click(alert.getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(batchField(LOT_A).matches(":disabled")).toBe(false));
    expect(batchField(LOT_A).value).toBe("B-2412");
    expect(dialog().getByText("Data sudah diubah. Muat ulang untuk melihat data terbaru.")).toBeDefined();
  });
});

// FE1-03: the view of an attempt is not the editable rows (DS-M07).
describe("Ubah Terima Fisik: an attempt whose lot closed", () => {
  it("a reopen while uncertain shows the sent batch of a lot that closed since, not the stored one", async () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B1" })]));
    save.mockRejectedValueOnce(lost());
    typeBatch(LOT_A, "B2");
    fireEvent.click(saveButton());
    await dialog().findByText("Status penyimpanan belum pasti");
    fireEvent.click(dialog().getByRole("button", { name: "Tutup" }));
    await leaveUnknown();
    await screen.findByText("Dialog tertutup");

    update(incomingWith([wireDecidedLot("lot-a", LOT_A, { supplier_batch: "B3" })]));
    await reopen();

    expect(batchField(LOT_A).value).toBe("B2");
    expect(batchField(LOT_A).matches(":disabled")).toBe(true);
  });

  it("after a sure refusal of Kirim Ulang the closed lot is text again, and the next save sends only the open lot", async () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B1" }), wireBatchLot("lot-d", LOT_D)]));
    save.mockRejectedValueOnce(lost()).mockRejectedValueOnce(new ApiClientError(400, "Lot sudah diputuskan", { code: "QC_STATE_INVALID" }));
    typeBatch(LOT_A, "B2");
    fireEvent.click(saveButton());
    await dialog().findByText("Status penyimpanan belum pasti");

    update(incomingWith([wireDecidedLot("lot-a", LOT_A, { supplier_batch: "B3" }), wireBatchLot("lot-d", LOT_D)]));
    fireEvent.click(dialog().getByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(lotGroup(LOT_A).queryByRole("textbox")).toBeNull());
    expect(lotGroup(LOT_A).getByText("Batch supplier: B3")).toBeDefined();

    save.mockResolvedValueOnce(incomingWith([wireDecidedLot("lot-a", LOT_A, { supplier_batch: "B3" }), wireBatchLot("lot-d", LOT_D)]));
    typeBatch(LOT_D, "B-2412");
    fireEvent.click(saveButton());
    await screen.findByText("Dialog tertutup");
    expect(sentBodies().at(-1)).toEqual({ lots: [{ lot_slug: "lot-d", expected_supplier_batch: null, supplier_batch: "B-2412" }] });
  });

  // F1 (r2): Periksa Data, then Kirim Ulang before its read ends; the refusal comes first, the read after it.
  it("a read that ends after the refusal of Kirim Ulang turns the closed lot into text, keeps the message, and the next save sends only the open lot", async () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B1" }), wireBatchLot("lot-d", LOT_D)]));
    save.mockRejectedValueOnce(lost()).mockRejectedValueOnce(new ApiClientError(400, "Lot sudah diputuskan", { code: "QC_STATE_INVALID" }));
    typeBatch(LOT_A, "B2");
    fireEvent.click(saveButton());
    await dialog().findByText("Status penyimpanan belum pasti");
    fireEvent.click(dialog().getByRole("button", { name: "Kirim Ulang" }));
    await dialog().findByText("Lot sudah diputuskan");
    expect(batchField(LOT_A).value).toBe("B2");

    update(incomingWith([wireDecidedLot("lot-a", LOT_A, { supplier_batch: "B3" }), wireBatchLot("lot-d", LOT_D)]));
    await waitFor(() => expect(lotGroup(LOT_A).queryByRole("textbox")).toBeNull());
    expect(lotGroup(LOT_A).getByText("Batch supplier: B3")).toBeDefined();
    expect(dialog().getByText("Lot sudah diputuskan")).toBeDefined();

    save.mockResolvedValueOnce(incomingWith([wireDecidedLot("lot-a", LOT_A, { supplier_batch: "B3" }), wireBatchLot("lot-d", LOT_D)]));
    typeBatch(LOT_D, "B-2412");
    fireEvent.click(saveButton());
    await screen.findByText("Dialog tertutup");
    expect(sentBodies().at(-1)).toEqual({ lots: [{ lot_slug: "lot-d", expected_supplier_batch: null, supplier_batch: "B-2412" }] });
  });

  it("a 409 of Kirim Ulang after the read closed another lot turns that lot into text and keeps the entry of the open lot", async () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B1" }), wireBatchLot("lot-d", LOT_D)]));
    save.mockRejectedValueOnce(lost()).mockRejectedValueOnce(new ApiClientError(409, "Data berubah", { code: "STALE_VERSION" }));
    typeBatch(LOT_A, "B2");
    typeBatch(LOT_D, "B-2412");
    fireEvent.click(saveButton());
    await dialog().findByText("Status penyimpanan belum pasti");

    update(incomingWith([wireDecidedLot("lot-a", LOT_A, { supplier_batch: "B3" }), wireBatchLot("lot-d", LOT_D)]));
    fireEvent.click(dialog().getByRole("button", { name: "Kirim Ulang" }));
    await dialog().findByText("Data sudah diubah. Muat ulang untuk melihat data terbaru.");

    await waitFor(() => expect(lotGroup(LOT_A).queryByRole("textbox")).toBeNull());
    expect(lotGroup(LOT_A).getByText("Batch supplier: B3")).toBeDefined();
    expect(batchField(LOT_D).value).toBe("B-2412");

    save.mockResolvedValueOnce(incomingWith([wireDecidedLot("lot-a", LOT_A, { supplier_batch: "B3" }), wireBatchLot("lot-d", LOT_D)]));
    fireEvent.click(saveButton());
    await screen.findByText("Dialog tertutup");
    expect(sentBodies().at(-1)).toEqual({ lots: [{ lot_slug: "lot-d", expected_supplier_batch: null, supplier_batch: "B-2412" }] });
  });

  // BR1-S2-03: QC decides lot A between the read and "Simpan". The old read still shows A open, so the refusal reads again.
  const refusedState = () => new ApiClientError(400, "Lot sudah diputuskan", { code: "QC_STATE_INVALID" });
  const twoOpen = () => incomingWith([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B1" }), wireBatchLot("lot-d", LOT_D)]);
  const aDecided = () => incomingWith([wireDecidedLot("lot-a", LOT_A, { supplier_batch: "B1" }), wireBatchLot("lot-d", LOT_D)]);
  const slowRead = () => {
    let answer: (fresh: boolean) => void = () => undefined;
    reload.mockImplementationOnce(() => new Promise<boolean>((resolve) => { answer = resolve; }));
    return (fresh: boolean) => answer(fresh);
  };

  it("a first QC_STATE_INVALID refusal reads the Incoming again: the decided lot is text, and the other change stays and is sent alone", async () => {
    openDialog(twoOpen());
    save.mockRejectedValueOnce(refusedState());
    const answer = slowRead();
    typeBatch(LOT_A, "B2");
    typeBatch(LOT_D, "B-2412");
    fireEvent.click(saveButton());
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));

    update(aDecided());
    await act(async () => answer(true));
    await waitFor(() => expect(lotGroup(LOT_A).queryByRole("textbox")).toBeNull());
    expect(lotGroup(LOT_A).getByText("Batch supplier: B1")).toBeDefined();
    expect(batchField(LOT_D).value).toBe("B-2412");
    expect(dialog().getByText("Lot sudah diputuskan")).toBeDefined();

    save.mockResolvedValueOnce(aDecided());
    fireEvent.click(saveButton());
    await screen.findByText("Dialog tertutup");
    expect(sentBodies().at(-1)).toEqual({ lots: [{ lot_slug: "lot-d", expected_supplier_batch: null, supplier_batch: "B-2412" }] });
  });

  it("a failed read after QC_STATE_INVALID keeps the entries and offers Muat Ulang, whose read turns the decided lot into text", async () => {
    openDialog(twoOpen());
    save.mockRejectedValueOnce(refusedState());
    reload.mockResolvedValueOnce(false);
    typeBatch(LOT_A, "B2");
    typeBatch(LOT_D, "B-2412");
    fireEvent.click(saveButton());

    const notice = within((await dialog().findByText("Data terbaru gagal dimuat. Coba lagi.")).closest<HTMLElement>("[role=alert]")!);
    expect(batchField(LOT_A).value).toBe("B2");
    expect(batchField(LOT_D).value).toBe("B-2412");

    const answer = slowRead();
    fireEvent.click(notice.getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(2));
    update(aDecided());
    await act(async () => answer(true));
    await waitFor(() => expect(lotGroup(LOT_A).queryByRole("textbox")).toBeNull());
    expect(batchField(LOT_D).value).toBe("B-2412");
    expect(dialog().queryByText("Data terbaru gagal dimuat. Coba lagi.")).toBeNull();
  });

  // CODE review fe r3 F1 (DS-M06, FU10): the rematch keeps the submitted state, so a corrected field is checked again at once.
  it("a read that closes another lot after a refused save keeps the live field check: the corrected batch clears its message", async () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B1" }), wireBatchLot("lot-d", LOT_D)]));
    typeBatch(LOT_D, "B".repeat(101));
    fireEvent.click(saveButton());
    await waitFor(() => expect(fieldError(LOT_D)).toBe("Batch supplier maksimal 100 karakter"));

    update(incomingWith([wireDecidedLot("lot-a", LOT_A, { supplier_batch: "B1" }), wireBatchLot("lot-d", LOT_D)]));
    await waitFor(() => expect(lotGroup(LOT_A).queryByRole("textbox")).toBeNull());
    expect(fieldError(LOT_D)).toBe("Batch supplier maksimal 100 karakter");

    typeBatch(LOT_D, "B".repeat(100));
    await waitFor(() => expect(batchField(LOT_D).getAttribute("aria-invalid")).not.toBe("true"));
    expect(fieldError(LOT_D) ?? "").not.toContain("maksimal 100 karakter");
    expect(saveButton().disabled).toBe(false);
    expect(save).not.toHaveBeenCalled();
  });
});

// BR1-S2-06 (DS-M06, FU10): a server message at a field is checked again when the user corrects that field.
describe("Ubah Terima Fisik: a corrected field after a server refusal", () => {
  const DUPLICATE = "Item PO dan batch supplier tidak boleh duplikat";
  const duplicateAtFirstLine = () => new ApiClientError(400, DUPLICATE, {
    code: "QC_SUPPLIER_BATCH_DUPLICATE", details: [{ path: ["lots", 0, "supplier_batch"], message: DUPLICATE }],
  });
  const twoOpen = () => incomingWith([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B-2411" }), wireBatchLot("lot-d", LOT_D)]);
  const expectNeutral = async (lotCode: string) => {
    await waitFor(() => expect(batchField(lotCode).getAttribute("aria-invalid")).not.toBe("true"));
    expect(fieldError(lotCode) ?? "").not.toContain(DUPLICATE);
  };

  it("a refused Simpan: the corrected batch clears its message without a new save", async () => {
    openDialog(twoOpen());
    save.mockRejectedValueOnce(duplicateAtFirstLine());
    typeBatch(LOT_D, "B-2411");
    fireEvent.click(saveButton());
    await waitFor(() => expect(fieldError(LOT_D)).toBe(DUPLICATE));

    typeBatch(LOT_D, "B-2412");

    await expectNeutral(LOT_D);
    expect(saveButton().disabled).toBe(false);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("a reopen and a refused Kirim Ulang: the corrected batch clears its message, and a too long one shows its own", async () => {
    openDialog(twoOpen());
    save.mockRejectedValueOnce(lost()).mockRejectedValueOnce(duplicateAtFirstLine());
    typeBatch(LOT_D, "B-2411");
    fireEvent.click(saveButton());
    await dialog().findByText("Status penyimpanan belum pasti");
    fireEvent.click(dialog().getByRole("button", { name: "Tutup" }));
    await leaveUnknown();
    await screen.findByText("Dialog tertutup");

    await reopen();
    fireEvent.click(dialog().getByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(fieldError(LOT_D)).toBe(DUPLICATE));
    expect(batchField(LOT_D).matches(":disabled")).toBe(false);

    typeBatch(LOT_D, "B".repeat(101));
    await waitFor(() => expect(fieldError(LOT_D)).toBe("Batch supplier maksimal 100 karakter"));
    typeBatch(LOT_D, "B-2412");
    await expectNeutral(LOT_D);
    expect(save).toHaveBeenCalledTimes(2);
  });
});

// FE1-05 (FU05, DS-O04): the focus on open, on a refusal, and on close.
describe("Ubah Terima Fisik: focus", () => {
  it("opens on the first batch field", async () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A), wireBatchLot("lot-d", LOT_D)]));
    await waitFor(() => expect(document.activeElement).toBe(batchField(LOT_A)));
  });

  it("a local refusal moves the focus to the first invalid field", async () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A), wireBatchLot("lot-d", LOT_D)]));
    typeBatch(LOT_D, "B".repeat(101));
    fireEvent.click(saveButton());
    await waitFor(() => expect(document.activeElement).toBe(batchField(LOT_D)));
  });

  it.each(RENDER_ORDERS)("%s: a local refusal moves the focus to the first invalid field", async (_name, order) => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A), wireBatchLot("lot-d", LOT_D)]));
    typeBatch(LOT_D, "B".repeat(101));
    order();
    clickWithFocus(saveButton());
    await waitFor(() => expect(document.activeElement).toBe(batchField(LOT_D)));
  });

  it("a server refusal moves the focus to its field", async () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A), wireBatchLot("lot-d", LOT_D)]));
    save.mockRejectedValueOnce(new ApiClientError(400, "Item PO dan batch supplier tidak boleh duplikat", {
      code: "QC_SUPPLIER_BATCH_DUPLICATE", details: [{ path: "lots.1.supplier_batch", message: "Item PO dan batch supplier tidak boleh duplikat" }],
    }));
    typeBatch(LOT_A, "B-2411");
    typeBatch(LOT_D, "B-2411");
    fireEvent.click(saveButton());
    await waitFor(() => expect(document.activeElement).toBe(batchField(LOT_D)));
  });

  // F5 (r2): the batch field is locked at a reopen of an uncertain save, so the focus goes to an enabled control.
  it("a reopen of an uncertain save puts the focus on an enabled control of the dialog", async () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A)]));
    save.mockRejectedValueOnce(lost());
    typeBatch(LOT_A, "B-2412");
    fireEvent.click(saveButton());
    await dialog().findByText("Status penyimpanan belum pasti");
    fireEvent.click(dialog().getByRole("button", { name: "Tutup" }));
    await leaveUnknown();
    await screen.findByText("Dialog tertutup");

    await reopen();

    expect(batchField(LOT_A).matches(":disabled")).toBe(true);
    await waitFor(() => {
      const active = document.activeElement as HTMLElement;
      expect(screen.getByRole("dialog", { name: "Ubah Terima Fisik" }).contains(active)).toBe(true);
      expect(active.matches(":disabled")).toBe(false);
    });
  });

  it("a close gives the focus back to the opener, or to the page title when the opener is gone", async () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A)]));
    fireEvent.click(dialog().getByRole("button", { name: "Batal" }));
    await screen.findByText("Dialog tertutup");
    await reopen();
    fireEvent.click(dialog().getByRole("button", { name: "Batal" }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Buka" })));

    await reopen();
    update(incomingWith([wireBatchLot("lot-a", LOT_A)]), false);
    fireEvent.click(dialog().getByRole("button", { name: "Batal" }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { name: "QCI-2026-0001" })));
  });
});

// FE1-08 (DS-L07, FU10): the title and the buttons stay; only the body scrolls. Phones get 44 px targets and 16 px text.
describe("Ubah Terima Fisik: layout", () => {
  it("keeps Simpan out of the scrolling body, and the field and Lihat have the touch size", () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A)]));
    const body = batchField(LOT_A).closest(".overflow-y-auto");
    expect(body).not.toBeNull();
    expect(body!.contains(saveButton())).toBe(false);
    expect(body!.contains(dialog().getByRole("heading", { name: "Ubah Terima Fisik" }))).toBe(false);
    expect(batchField(LOT_A).className).toContain("max-sm:h-11");
    expect(batchField(LOT_A).className).toContain("max-sm:text-base");
    expect(dialog().getByRole("button", { name: /^Lihat ?packing-list\.pdf$/ }).className).toContain("max-sm:h-11");
  });

  // Review fe r2 F5 (DS-O01, DS-L07, DS-F03): one column in the dialog, as in Terima Fisik. jsdom has no layout: classes and order.
  it("a lot keeps its batch field and Tidak ada batch in one column at every width", () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A)]));
    const lot = dialog().getByRole("group", { name: `Lot ${LOT_A}` });
    const classes = [lot, ...lot.querySelectorAll("*")].map((element) => element.getAttribute("class") ?? "").join(" ");

    expect(classes).not.toMatch(/(?:^|\s)(?:sm|md|lg|xl):(?:flex-row|grid|grid-cols-\S+)(?=\s|$)|grid-cols/);
    const mark = lotGroup(LOT_A).getByRole("checkbox", { name: `Tidak ada batch ${LOT_A}` });
    expect(batchField(LOT_A).compareDocumentPosition(mark) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("FE1-06 keeps the inner spaces of a batch shown as text (I17)", () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A), wireDecidedLot("lot-b", LOT_B, { supplier_batch: "B  1" })]));
    const shown = lotGroup(LOT_B).getByText("Batch supplier: B  1", { normalizer: (text) => text });
    expect(shown.className).toContain("whitespace-pre-wrap");
  });
});

// FE1-09 (FS10): a new dialog open without an attempt gets a new key; an uncertain attempt keeps its key.
describe("Ubah Terima Fisik: the key per open", () => {
  it("a sure refusal, Buang, and a reopen send the same body with a new key", async () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A)]));
    save.mockRejectedValueOnce(new ApiClientError(400, "Item PO dan batch supplier tidak boleh duplikat", { code: "QC_SUPPLIER_BATCH_DUPLICATE" }));
    typeBatch(LOT_A, "B-2412");
    fireEvent.click(saveButton());
    await waitFor(() => expect(saveButton().disabled).toBe(false));
    fireEvent.click(dialog().getByRole("button", { name: "Batal" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Buang perubahan?" })).getByRole("button", { name: "Buang" }));
    await screen.findByText("Dialog tertutup");

    await reopen();
    save.mockResolvedValueOnce(incomingWith([wireBatchLot("lot-a", LOT_A)]));
    typeBatch(LOT_A, "B-2412");
    fireEvent.click(saveButton());
    await screen.findByText("Dialog tertutup");

    const [first, second] = save.mock.calls;
    expect(second?.[1]).toEqual(first?.[1]);
    expect(second?.[2]).toMatch(UUID);
    expect(second?.[2]).not.toBe(first?.[2]);
  });

  it("Tutup on an uncertain save and a reopen resend the same key", async () => {
    openDialog(incomingWith([wireBatchLot("lot-a", LOT_A)]));
    save.mockRejectedValueOnce(lost()).mockResolvedValueOnce(incomingWith([wireBatchLot("lot-a", LOT_A)]));
    typeBatch(LOT_A, "B-2412");
    fireEvent.click(saveButton());
    await dialog().findByText("Status penyimpanan belum pasti");
    fireEvent.click(dialog().getByRole("button", { name: "Tutup" }));
    await leaveUnknown();
    await screen.findByText("Dialog tertutup");

    await reopen();
    fireEvent.click(dialog().getByRole("button", { name: "Kirim Ulang" }));
    await screen.findByText("Dialog tertutup");
    expect(save.mock.calls[1]?.[2]).toBe(save.mock.calls[0]?.[2]);
  });
});

// "Tidak ada batch" in Ubah Terima Fisik (final-decision BR59–BR62, ui.md → Ubah Terima Fisik dialog, change 2026-12-21).
describe("Ubah Terima Fisik: Tidak ada batch and the internal batch number (BR61, BR62)", () => {
  const LOT_G = "LOT-202612-00023";
  const STORED = "SJ-2612-IMP-001";
  const NUMBER = /^Nomor internal/;
  /** BOX PARFUM in `boxLots`, BOTOL KACA in `glassLots`, and the Incoming fields of `overrides`. */
  const incomingOf = (boxLots: readonly Record<string, unknown>[], overrides: Record<string, unknown> = {}, glassLots: readonly Record<string, unknown>[] = []) => {
    const wire = wireBatchIncoming(boxLots);
    const [box, glass] = wire.items;
    const glassItem = glassLots.length > 0 ? { ...glass, received_qty: 1000, accepted_qty: 1000, difference_qty: 500, lots: glassLots } : glass;
    return ResponseQCIncomingSchema.parse({ ...wire, ...overrides, items: [box, glassItem] });
  };
  const internalLot = (slug: string, lotCode: string) => wireBatchLot(slug, lotCode, { supplier_batch: STORED, supplier_batch_internal: true });
  const absentBox = (lotCode: string) => dialog().getByRole("checkbox", { name: `Tidak ada batch ${lotCode}` });
  const checkAbsent = (lotCode: string) => fireEvent.click(absentBox(lotCode));
  const numberField = () => dialog().getByRole<HTMLInputElement>("textbox", { name: NUMBER });
  const refusal = (code: string, path: string, message: string) => new ApiClientError(400, message, { code, details: [{ path, message }] });
  const taken = (number: string) => refusal("QC_INTERNAL_BATCH_TAKEN", "internal_batch_number", `Nomor ${number} sudah dipakai`);
  const fixed = (number: string) => refusal("QC_INTERNAL_BATCH_FIXED", "internal_batch_number", `Nomor internal Incoming ini sudah ${number}`);
  const errorOf = (element: HTMLElement) => {
    const id = element.getAttribute("aria-describedby");
    return id ? document.getElementById(id)?.textContent : undefined;
  };
  const markWithSuggestion = async (lotCode: string) => {
    checkAbsent(lotCode);
    await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-002"));
  };

  it("AC84 the checkbox is only on an open lot without a batch; checked, the field takes SJ-2612-IMP-002 and Simpan sends the mark and the number", async () => {
    const incoming = incomingOf([wireBatchLot("lot-a", LOT_A), wireBatchLot("lot-d", LOT_D, { supplier_batch: "B-2411" })]);
    save.mockResolvedValue(incoming);
    openDialog(incoming);
    expect(lotGroup(LOT_D).queryByRole("checkbox")).toBeNull();
    expect(dialog().queryByRole("textbox", { name: NUMBER })).toBeNull();

    await markWithSuggestion(LOT_A);

    expect(lotGroup(LOT_A).queryByRole("textbox")).toBeNull();
    expect(lotGroup(LOT_A).getByText("SJ-2612-IMP-002")).toBeDefined();
    expect(lotGroup(LOT_A).getByText("Tanpa batch supplier")).toBeDefined();
    expect(suggest.mock.calls.map(([slug, receivedOn]) => [slug, receivedOn])).toEqual([["inc-1", undefined]]);
    fireEvent.click(saveButton());
    await screen.findByText("Dialog tertutup");
    expect(sentBodies()).toEqual([{ internal_batch_number: "SJ-2612-IMP-002", lots: [{ lot_slug: "lot-a", expected_supplier_batch: null, supplier_batch_absent: true }] }]);
  });

  it("AC85 a stored number shows as text on the checked lot of another item, without a field, and Simpan sends no root number", async () => {
    const incoming = incomingOf([wireDecidedLot("lot-a", LOT_A, { supplier_batch: STORED, supplier_batch_internal: true })], { internal_batch_number: STORED }, [wireBatchLot("lot-g", LOT_G)]);
    save.mockResolvedValue(incoming);
    openDialog(incoming);
    expect(lotGroup(LOT_A).getByText(`Batch supplier: ${STORED}`)).toBeDefined();
    expect(lotGroup(LOT_A).getByText("Tanpa batch supplier")).toBeDefined();

    checkAbsent(LOT_G);

    expect(lotGroup(LOT_G).getByText(STORED)).toBeDefined();
    expect(lotGroup(LOT_G).getByText("Tanpa batch supplier")).toBeDefined();
    expect(dialog().queryByRole("textbox", { name: NUMBER })).toBeNull();
    fireEvent.click(saveButton());
    await screen.findByText("Dialog tertutup");
    expect(sentBodies()).toEqual([{ lots: [{ lot_slug: "lot-g", expected_supplier_batch: null, supplier_batch_absent: true }] }]);
    expect(sentBodies()[0]).not.toHaveProperty("internal_batch_number");
    expect(suggest).not.toHaveBeenCalled();
  });

  it("AC86 a lot with the number starts checked; unchecked, an empty batch asks Batch supplier wajib diisi, and B-2413 is sent", async () => {
    const incoming = incomingOf([internalLot("lot-a", LOT_A)], { internal_batch_number: STORED });
    save.mockResolvedValue(incoming);
    openDialog(incoming);
    expect(absentBox(LOT_A).getAttribute("aria-checked")).toBe("true");
    expect(lotGroup(LOT_A).getByText(STORED)).toBeDefined();
    expect(lotGroup(LOT_A).getByText("Tanpa batch supplier")).toBeDefined();
    expect(saveButton().disabled).toBe(true);

    checkAbsent(LOT_A);
    expect(batchField(LOT_A).value).toBe("");
    fireEvent.click(saveButton());

    await waitFor(() => expect(fieldError(LOT_A)).toBe("Batch supplier wajib diisi"));
    expect(save).not.toHaveBeenCalled();
    typeBatch(LOT_A, "B-2413");
    fireEvent.click(saveButton());
    await screen.findByText("Dialog tertutup");
    expect(sentBodies()).toEqual([{ lots: [{ lot_slug: "lot-a", expected_supplier_batch: STORED, supplier_batch: "B-2413" }] }]);
  });

  it("AC81 QC_INTERNAL_BATCH_TAKEN shows Nomor SJ-2612-IMP-001 sudah dipakai, puts SJ-2612-IMP-002 in the field, and focuses it", async () => {
    suggest.mockReset();
    suggest.mockResolvedValueOnce(wireInternalBatchSuggestion(STORED)).mockResolvedValueOnce(wireInternalBatchSuggestion("SJ-2612-IMP-002"));
    save.mockRejectedValueOnce(taken(STORED));
    openDialog(incomingOf([wireBatchLot("lot-a", LOT_A)]));
    checkAbsent(LOT_A);
    await waitFor(() => expect(numberField().value).toBe(STORED));

    fireEvent.click(saveButton());

    expect(await dialog().findByText(`Nomor ${STORED} sudah dipakai`)).toBeDefined();
    await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-002"));
    expect(errorOf(numberField())).toBe(`Nomor ${STORED} sudah dipakai`);
    await waitFor(() => expect(document.activeElement).toBe(numberField()));
    expect(save).toHaveBeenCalledTimes(1);
    expect(suggest).toHaveBeenCalledTimes(2);
  });

  it("QC_INTERNAL_BATCH_FIXED reads the Incoming again: the stored number shows as text, the field goes, the other entry stays, and the next save has no root number", async () => {
    openDialog(incomingOf([wireBatchLot("lot-a", LOT_A), wireBatchLot("lot-d", LOT_D)]));
    save.mockRejectedValueOnce(fixed("SJ-2612-IMP-003"));
    await markWithSuggestion(LOT_A);
    typeBatch(LOT_D, "B-2412");
    fireEvent.click(saveButton());
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));

    update(incomingOf([wireBatchLot("lot-a", LOT_A), wireBatchLot("lot-d", LOT_D)], { internal_batch_number: "SJ-2612-IMP-003" }));

    await waitFor(() => expect(dialog().queryByRole("textbox", { name: NUMBER })).toBeNull());
    expect(lotGroup(LOT_A).getByText("SJ-2612-IMP-003")).toBeDefined();
    expect(absentBox(LOT_A).getAttribute("aria-checked")).toBe("true");
    expect(batchField(LOT_D).value).toBe("B-2412");
    expect(dialog().getByText("Nomor internal Incoming ini sudah SJ-2612-IMP-003")).toBeDefined();
    save.mockResolvedValueOnce(incomingOf([wireBatchLot("lot-a", LOT_A), wireBatchLot("lot-d", LOT_D)]));
    fireEvent.click(saveButton());
    await screen.findByText("Dialog tertutup");
    expect(sentBodies().at(-1)).toEqual({ lots: [
      { lot_slug: "lot-a", expected_supplier_batch: null, supplier_batch_absent: true },
      { lot_slug: "lot-d", expected_supplier_batch: null, supplier_batch: "B-2412" },
    ] });
    expect(sentBodies().at(-1)).not.toHaveProperty("internal_batch_number");
  });

  it("a suggestion read with stored: true shows that number as text, hides the field, reads the Incoming again, and keeps the other entry", async () => {
    suggest.mockResolvedValue(wireInternalBatchSuggestion("SJ-2612-IMP-004", true));
    const incoming = incomingOf([wireBatchLot("lot-a", LOT_A), wireBatchLot("lot-d", LOT_D)]);
    save.mockResolvedValue(incoming);
    openDialog(incoming);
    typeBatch(LOT_D, "B-2412");

    checkAbsent(LOT_A);

    await waitFor(() => expect(lotGroup(LOT_A).getByText("SJ-2612-IMP-004")).toBeDefined());
    expect(dialog().queryByRole("textbox", { name: NUMBER })).toBeNull();
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(batchField(LOT_D).value).toBe("B-2412");
    fireEvent.click(saveButton());
    await screen.findByText("Dialog tertutup");
    expect(sentBodies()[0]).not.toHaveProperty("internal_batch_number");
  });

  it("QC_SUPPLIER_BATCH_DUPLICATE at lots.N.supplier_batch shows Batch sama dengan nomor internal at the batch field of that lot", async () => {
    openDialog(incomingOf([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B-2410" }), wireBatchLot("lot-d", LOT_D)]));
    save.mockRejectedValueOnce(refusal("QC_SUPPLIER_BATCH_DUPLICATE", "lots.0.supplier_batch", "Batch sama dengan nomor internal"));
    typeBatch(LOT_D, "SJ-2612-IMP-009");

    fireEvent.click(saveButton());

    await waitFor(() => expect(fieldError(LOT_D)).toBe("Batch sama dengan nomor internal"));
    expect(fieldError(LOT_A)).toBeUndefined();
  });

  it("QC_SUPPLIER_BATCH_DUPLICATE at lots.N.supplier_batch_absent shows at the Tidak ada batch checkbox of that lot", async () => {
    openDialog(incomingOf([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B-2410" }), wireBatchLot("lot-d", LOT_D)]));
    save.mockRejectedValueOnce(refusal("QC_SUPPLIER_BATCH_DUPLICATE", "lots.0.supplier_batch_absent", "Item PO ini sudah punya lot dengan nomor internal"));
    await markWithSuggestion(LOT_D);

    fireEvent.click(saveButton());

    await waitFor(() => expect(errorOf(absentBox(LOT_D))).toBe("Item PO ini sudah punya lot dengan nomor internal"));
    expect(absentBox(LOT_D).getAttribute("aria-invalid")).toBe("true");
    expect(dialog().queryByText("Item PO ini sudah punya lot dengan nomor internal", { selector: "[role=alert] *" })).toBeNull();
  });

  it("QC_SUPPLIER_BATCH_DUPLICATE at internal_batch_number shows Nomor sama dengan batch supplier with the lot code at the number field", async () => {
    openDialog(incomingOf([wireBatchLot("lot-a", LOT_A), wireDecidedLot("lot-b", LOT_B, { supplier_batch: "SJ-2612-IMP-002" })]));
    save.mockRejectedValueOnce(refusal("QC_SUPPLIER_BATCH_DUPLICATE", "internal_batch_number", `Nomor sama dengan batch supplier ${LOT_B}`));
    await markWithSuggestion(LOT_A);

    fireEvent.click(saveButton());

    await waitFor(() => expect(errorOf(numberField())).toBe(`Nomor sama dengan batch supplier ${LOT_B}`));
    expect(numberField().getAttribute("aria-invalid")).toBe("true");
  });

  // CODE review fe r1 F6 (DS-M06, FF06): the refusal resets the form, so the number is checked again at each edit of the user.
  it("a lost reply, then QC_SUPPLIER_BATCH_DUPLICATE at internal_batch_number on Kirim Ulang: a corrected number clears its message without a new save", async () => {
    const duplicate = `Nomor sama dengan batch supplier ${LOT_B}`;
    openDialog(incomingOf([wireBatchLot("lot-a", LOT_A), wireDecidedLot("lot-b", LOT_B, { supplier_batch: "SJ-2612-IMP-002" })]));
    save.mockRejectedValueOnce(lost()).mockRejectedValueOnce(refusal("QC_SUPPLIER_BATCH_DUPLICATE", "internal_batch_number", duplicate));
    await markWithSuggestion(LOT_A);
    fireEvent.click(saveButton());
    await dialog().findByText("Status penyimpanan belum pasti");

    fireEvent.click(dialog().getByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(errorOf(numberField())).toBe(duplicate));
    expect(numberField().matches(":disabled")).toBe(false);
    fireEvent.change(numberField(), { target: { value: "SJ-2612-IMP-GDG1" } });

    await waitFor(() => expect(numberField().getAttribute("aria-invalid")).not.toBe("true"));
    expect(errorOf(numberField()) ?? "").not.toContain(duplicate);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it.each(["QC_INTERNAL_BATCH_TAKEN", "QC_INTERNAL_BATCH_FIXED"])("a lost reply, then %s on Kirim Ulang, unlocks the form with the entries", async (code) => {
    openDialog(incomingOf([wireBatchLot("lot-a", LOT_A), wireBatchLot("lot-d", LOT_D)]));
    save.mockRejectedValueOnce(lost()).mockRejectedValueOnce(code === "QC_INTERNAL_BATCH_TAKEN" ? taken("SJ-2612-IMP-002") : fixed("SJ-2612-IMP-003"));
    await markWithSuggestion(LOT_A);
    typeBatch(LOT_D, "B-2412");
    fireEvent.click(saveButton());
    await dialog().findByText("Status penyimpanan belum pasti");
    expect(batchField(LOT_D).matches(":disabled")).toBe(true);

    fireEvent.click(dialog().getByRole("button", { name: "Kirim Ulang" }));

    await waitFor(() => expect(batchField(LOT_D).matches(":disabled")).toBe(false));
    expect(dialog().queryByText("Status penyimpanan belum pasti")).toBeNull();
    expect(batchField(LOT_D).value).toBe("B-2412");
    expect(absentBox(LOT_A).getAttribute("aria-checked")).toBe("true");
    expect(save.mock.calls[1]?.[2]).toBe(save.mock.calls[0]?.[2]);
  });

  // Review fe r6 F1 (FT05): the refusal handler starts the one replacement read, before the render that unlocks the form.
  it("a lost reply, then QC_INTERNAL_BATCH_TAKEN on Kirim Ulang: exactly one replacement read, started while the field is still locked", async () => {
    let lockedAtRead: boolean | undefined;
    suggest.mockReset();
    suggest.mockResolvedValueOnce(wireInternalBatchSuggestion("SJ-2612-IMP-002")).mockImplementationOnce(async () => {
      lockedAtRead = numberField().matches(":disabled");
      return wireInternalBatchSuggestion("SJ-2612-IMP-003");
    });
    openDialog(incomingOf([wireBatchLot("lot-a", LOT_A)]));
    save.mockRejectedValueOnce(lost()).mockRejectedValueOnce(taken("SJ-2612-IMP-002"));
    await markWithSuggestion(LOT_A);
    fireEvent.click(saveButton());
    await dialog().findByText("Status penyimpanan belum pasti");
    expect(suggest).toHaveBeenCalledTimes(1);

    fireEvent.click(dialog().getByRole("button", { name: "Kirim Ulang" }));

    expect(await dialog().findByText("Nomor SJ-2612-IMP-002 sudah dipakai")).toBeDefined();
    await waitFor(() => expect(numberField().value).toBe("SJ-2612-IMP-003"));
    await waitFor(() => expect(document.activeElement).toBe(numberField()));
    expect(lockedAtRead).toBe(true);
    expect(suggest).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenCalledTimes(2);
  });

  // Review fe r1 F5 (FS12, DS-M07): the number of the held PATCH goes first on its checked lots, whatever a read shows since.
  const OTHER = "SJ-2612-IMP-003";
  const otherStored = () => incomingOf([wireBatchLot("lot-a", LOT_A), wireBatchLot("lot-d", LOT_D, { supplier_batch: OTHER, supplier_batch_internal: true })], { internal_batch_number: OTHER });
  // Review fe r2 F1 (BR60, DS-M07): the sent number goes only on the lots that the attempt marked; D keeps its stored batch.
  const expectSentNumber = () => {
    expect(lotGroup(LOT_A).getByText("SJ-2612-IMP-002")).toBeDefined();
    expect(lotGroup(LOT_A).queryByText(OTHER)).toBeNull();
    expect(lotGroup(LOT_D).getByText(OTHER)).toBeDefined();
    expect(lotGroup(LOT_D).queryByText("SJ-2612-IMP-002")).toBeNull();
    expect(numberField().value).toBe("SJ-2612-IMP-002");
    expect(numberField().matches(":disabled")).toBe(true);
  };
  const loseFirstSave = async () => {
    openDialog(incomingOf([wireBatchLot("lot-a", LOT_A), wireBatchLot("lot-d", LOT_D)]));
    save.mockRejectedValueOnce(lost());
    await markWithSuggestion(LOT_A);
    fireEvent.click(saveButton());
    await dialog().findByText("Status penyimpanan belum pasti");
  };

  it("Periksa Data that reads another stored number keeps the sent number on the checked lot and in the field; Kirim Ulang sends it", async () => {
    await loseFirstSave();

    fireEvent.click(dialog().getByRole("button", { name: "Periksa Data" }));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    update(otherStored());

    expectSentNumber();
    save.mockResolvedValueOnce(otherStored());
    fireEvent.click(dialog().getByRole("button", { name: "Kirim Ulang" }));
    await screen.findByText("Dialog tertutup");
    expect(sentBodies()).toHaveLength(2);
    expect(sentBodies()[1]).toEqual(sentBodies()[0]);
    expect(sentBodies()[1]).toMatchObject({ internal_batch_number: "SJ-2612-IMP-002" });
  });

  it("a reopen after a read with another stored number shows the sent number", async () => {
    await loseFirstSave();
    fireEvent.click(dialog().getByRole("button", { name: "Tutup" }));
    await leaveUnknown();
    await screen.findByText("Dialog tertutup");
    update(otherStored());

    await reopen();

    expectSentNumber();
  });

  it("an answer with stored: true that arrives while the save is held reads nothing again and shows nothing", async () => {
    let answerRead: (number: string) => void = () => undefined;
    suggest.mockReturnValueOnce(new Promise((resolve) => { answerRead = (number) => resolve(wireInternalBatchSuggestion(number, true)); }));
    openDialog(incomingOf([wireBatchLot("lot-a", LOT_A)]));
    save.mockRejectedValueOnce(lost());
    checkAbsent(LOT_A);
    await waitFor(() => expect(suggest).toHaveBeenCalledTimes(1));
    fireEvent.change(numberField(), { target: { value: "SJ-2612-IMP-GDG1" } });
    fireEvent.click(saveButton());
    await dialog().findByText("Status penyimpanan belum pasti");

    await act(async () => { answerRead("SJ-2612-IMP-004"); });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

    expect(reload).not.toHaveBeenCalled();
    expect(lotGroup(LOT_A).getByText("SJ-2612-IMP-GDG1")).toBeDefined();
    expect(lotGroup(LOT_A).queryByText("SJ-2612-IMP-004")).toBeNull();
    expect(numberField().value).toBe("SJ-2612-IMP-GDG1");
  });

  // FE-S1 (FS12): an uncertain save shows what it sent, so the suggestion stays unread until the outcome is known.
  it("a reopen of an uncertain save with Tidak ada batch reads no suggestion and shows the sent number", async () => {
    openDialog(incomingOf([wireBatchLot("lot-a", LOT_A)]));
    save.mockRejectedValueOnce(lost());
    await markWithSuggestion(LOT_A);
    fireEvent.click(saveButton());
    await dialog().findByText("Status penyimpanan belum pasti");
    fireEvent.click(dialog().getByRole("button", { name: "Tutup" }));
    await leaveUnknown();
    await screen.findByText("Dialog tertutup");
    suggest.mockClear();
    suggest.mockResolvedValue(wireInternalBatchSuggestion("SJ-2612-IMP-005"));

    await reopen();
    await act(async () => { await Promise.resolve(); });

    expect(suggest).not.toHaveBeenCalled();
    expect(numberField().value).toBe("SJ-2612-IMP-002");
    expect(numberField().matches(":disabled")).toBe(true);
  });
});

// "Nomor SJ asli" of an internal SJ number (final-decision BR68–BR71, ui.md → Ubah Terima Fisik dialog, change 2026-12-22).
describe("Ubah Terima Fisik: the real SJ number of an internal one (AC96–AC101)", () => {
  const INTERNAL_SJ = "SJ-2612-IMP-005";
  const REAL_SJ = "SJ/XII/778";
  const STALE = "Data sudah diubah. Muat ulang untuk melihat data terbaru.";
  const SJ_HINT = "Hanya nomor SJ internal dan batch supplier yang dapat diubah.";
  const UPLOAD_HINT = "Tambah file lewat Tambah Lampiran.";
  /** The Incoming of AC89: the SJ number is the internal number, with the date of Tanggal terima 22/12/2026. */
  const internalSj = (lots: readonly Record<string, unknown>[], overrides: Record<string, unknown> = {}) => ResponseQCIncomingSchema.parse({
    ...wireBatchIncoming(lots), delivery_note_number: INTERNAL_SJ, delivery_note_date: "2026-12-22", delivery_note_number_internal: true, received_on: "2026-12-22",
    internal_batch_number: INTERNAL_SJ, ...overrides,
  });
  /** After the replacement of AC96: the real number without the mark. */
  const replaced = (lots: readonly Record<string, unknown>[]) => internalSj(lots, { delivery_note_number: REAL_SJ, delivery_note_date: "2026-12-21", delivery_note_number_internal: false });
  const sjNumberField = () => dialog().getByRole<HTMLInputElement>("textbox", { name: /^Nomor SJ asli/ });
  // Anchored: the clearable picker also has "Hapus Tanggal SJ asli" while a date is set (C4).
  const sjDateField = () => dialog().getByLabelText<HTMLInputElement>(/^Tanggal SJ asli/);
  const typeSj = (number: string, date: string) => {
    fireEvent.change(sjNumberField(), { target: { value: number } });
    fireEvent.change(sjDateField(), { target: { value: date } });
  };
  const numberError = () => {
    const id = sjNumberField().getAttribute("aria-describedby");
    return id ? document.getElementById(id)?.textContent : undefined;
  };
  const dateBox = () => within(sjDateField().parentElement!);
  const sjBody = (number = REAL_SJ, date = "2026-12-21") => ({ expected_delivery_note_number: INTERNAL_SJ, delivery_note_number: number, delivery_note_date: date });
  const internalLot = (slug: string, lotCode: string) => wireBatchLot(slug, lotCode, { supplier_batch: INTERNAL_SJ, supplier_batch_internal: true });

  it("AC96 shows the internal number with Nomor internal, saves SJ/XII/778 of 21/12/2026 alone, and closes", async () => {
    const incoming = internalSj([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B-2411" })]);
    save.mockResolvedValue(replaced([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B-2411" })]));
    const view = openDialog(incoming);

    expect(view.getByText(SJ_HINT)).toBeDefined();
    const reference = within(view.getByRole("region", { name: "Dokumen" }));
    expect(reference.getByText(new RegExp(`${INTERNAL_SJ} · ${formatSjDate("2026-12-22")}`))).toBeDefined();
    expect(reference.getByText("Nomor internal")).toBeDefined();
    expect(view.getByText("Setelah disimpan, nomor SJ asli tidak dapat diubah lagi.")).toBeDefined();
    expect(saveButton().disabled).toBe(true);
    typeSj(` ${REAL_SJ} `, "2026-12-21");
    fireEvent.click(saveButton());

    await screen.findByText("Dialog tertutup");
    expect(save.mock.calls).toEqual([["inc-1", { sj: sjBody() }, expect.stringMatching(UUID), expect.any(Function)]]);
  });

  it("AC100 a replacement of only the SJ number sends no lots, and the lot keeps SJ-2612-IMP-005 with Tanpa batch supplier", async () => {
    const incoming = internalSj([internalLot("lot-a", LOT_A)]);
    save.mockResolvedValue(replaced([internalLot("lot-a", LOT_A)]));
    openDialog(incoming);

    expect(lotGroup(LOT_A).getByText(INTERNAL_SJ)).toBeDefined();
    expect(lotGroup(LOT_A).getByText("Tanpa batch supplier")).toBeDefined();
    typeSj(REAL_SJ, "2026-12-21");
    fireEvent.click(saveButton());

    await screen.findByText("Dialog tertutup");
    expect(sentBodies()).toEqual([{ sj: sjBody() }]);

    // C8: the refreshed data of AC100 keeps the batch and its badge, and the SJ part is the real number as text.
    update(replaced([internalLot("lot-a", LOT_A)]));
    await reopen();
    const box = lotGroup(LOT_A).getByRole("checkbox", { name: `Tidak ada batch ${LOT_A}` });
    expect(box.getAttribute("aria-checked")).toBe("true");
    expect(lotGroup(LOT_A).getByText(INTERNAL_SJ)).toBeDefined();
    expect(lotGroup(LOT_A).getByText("Tanpa batch supplier")).toBeDefined();
    const reference = within(dialog().getByRole("region", { name: "Dokumen" }));
    expect(reference.getByText(new RegExp(`${REAL_SJ} · ${formatSjDate("2026-12-21")}`))).toBeDefined();
    expect(reference.queryByText("Nomor internal")).toBeNull();
    expect(dialog().queryByRole("textbox", { name: /^Nomor SJ asli/ })).toBeNull();
  });

  it("AC97 a number without a date, a date without a number, the internal number, and 23/12/2026 are each refused at the field, and nothing is sent", async () => {
    openDialog(internalSj([wireBatchLot("lot-a", LOT_A)]));

    fireEvent.change(sjNumberField(), { target: { value: REAL_SJ } });
    expect(saveButton().disabled).toBe(false);
    fireEvent.click(saveButton());
    await waitFor(() => expect(dateBox().getByText("Tanggal SJ wajib diisi")).toBeDefined());

    fireEvent.change(sjNumberField(), { target: { value: "" } });
    fireEvent.change(sjDateField(), { target: { value: "2026-12-21" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(numberError()).toBe("Nomor SJ wajib diisi"));

    typeSj(INTERNAL_SJ, "2026-12-23");
    fireEvent.click(saveButton());
    await waitFor(() => expect(numberError()).toBe("Nomor sama dengan nomor internal"));
    expect(dateBox().getByText("Tanggal SJ tidak boleh setelah tanggal terima")).toBeDefined();
    expect(save).not.toHaveBeenCalled();
  });

  it("AC97 a corrected SJ field clears its message without a new save", async () => {
    openDialog(internalSj([wireBatchLot("lot-a", LOT_A)]));
    typeSj(INTERNAL_SJ, "2026-12-21");
    fireEvent.click(saveButton());
    await waitFor(() => expect(numberError()).toBe("Nomor sama dengan nomor internal"));

    fireEvent.change(sjNumberField(), { target: { value: REAL_SJ } });

    await waitFor(() => expect(numberError() ?? "").toBe(""));
    expect(save).not.toHaveBeenCalled();
  });

  it("QC_SJ_NUMBER_INTERNAL and STOCK_DATE_INVALID of the server land at their fields", async () => {
    openDialog(internalSj([wireBatchLot("lot-a", LOT_A)]));
    save.mockRejectedValueOnce(new ApiClientError(400, "Nomor sama dengan nomor internal", {
      code: "QC_SJ_NUMBER_INTERNAL", details: [{ path: "sj.delivery_note_number", message: "Nomor sama dengan nomor internal" }],
    })).mockRejectedValueOnce(new ApiClientError(400, "Tanggal SJ tidak boleh setelah tanggal terima", {
      code: "STOCK_DATE_INVALID", details: [{ path: ["sj", "delivery_note_date"], message: "Tanggal SJ tidak boleh setelah tanggal terima" }],
    }));
    typeSj(REAL_SJ, "2026-12-21");

    fireEvent.click(saveButton());
    await waitFor(() => expect(numberError()).toBe("Nomor sama dengan nomor internal"));
    fireEvent.click(saveButton());
    await waitFor(() => expect(dateBox().getByText("Tanggal SJ tidak boleh setelah tanggal terima")).toBeDefined());
    expect(save).toHaveBeenCalledTimes(2);
  });

  // DS-O04 after the merge of the full inspection: the focus on the first error reaches the SJ inputs, which come first on the screen.
  it("an empty Nomor SJ asli with a date puts the focus on the number, before a refused batch below it", async () => {
    openDialog(internalSj([wireBatchLot("lot-a", LOT_A)]));
    fireEvent.change(sjDateField(), { target: { value: "2026-12-21" } });
    typeBatch(LOT_A, "B".repeat(101));
    batchField(LOT_A).focus();

    fireEvent.click(saveButton());

    await waitFor(() => expect(numberError()).toBe("Nomor SJ wajib diisi"));
    expect(batchField(LOT_A).getAttribute("aria-invalid")).toBe("true");
    await waitFor(() => expect(document.activeElement).toBe(sjNumberField()));
    expect(save).not.toHaveBeenCalled();
  });

  it("the refusal QC_SJ_NUMBER_INTERNAL of the server puts the focus on Nomor SJ asli", async () => {
    openDialog(internalSj([wireBatchLot("lot-a", LOT_A)]));
    save.mockRejectedValueOnce(new ApiClientError(400, "Nomor sama dengan nomor internal", {
      code: "QC_SJ_NUMBER_INTERNAL", details: [{ path: "sj.delivery_note_number", message: "Nomor sama dengan nomor internal" }],
    }));
    typeSj(REAL_SJ, "2026-12-21");
    batchField(LOT_A).focus();

    fireEvent.click(saveButton());

    await waitFor(() => expect(numberError()).toBe("Nomor sama dengan nomor internal"));
    await waitFor(() => expect(document.activeElement).toBe(sjNumberField()));
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("AC98 a real SJ number shows as text without the mark and without SJ inputs, with the hint of the batch", () => {
    const view = openDialog(replaced([wireBatchLot("lot-a", LOT_A)]));

    expect(view.getByText("Hanya batch supplier yang dapat diubah.")).toBeDefined();
    expect(view.queryByText(SJ_HINT)).toBeNull();
    expect(view.getByText(new RegExp(`${REAL_SJ} · ${formatSjDate("2026-12-21")}`))).toBeDefined();
    expect(view.queryByText("Nomor internal")).toBeNull();
    expect(view.queryByRole("textbox", { name: /^Nomor SJ asli/ })).toBeNull();
    expect(view.queryByLabelText(/Tanggal SJ asli/)).toBeNull();
  });

  it("AC99 with every lot decided the batches are text, and the real SJ number and date are the only fields and are saved", async () => {
    const decided = [wireDecidedLot("lot-a", LOT_A, { supplier_batch: "B-2411" }), wireDecidedLot("lot-b", LOT_B, { supplier_batch: "B-2412" })];
    save.mockResolvedValue(replaced(decided));
    const view = openDialog(internalSj(decided));

    expect(lotGroup(LOT_A).getByText("Batch supplier: B-2411")).toBeDefined();
    expect(lotGroup(LOT_B).getByText("Batch supplier: B-2412")).toBeDefined();
    expect(view.getAllByRole("textbox").map((input) => input.getAttribute("aria-label") ?? input.getAttribute("name"))).toEqual(["sj.delivery_note_number"]);
    typeSj(REAL_SJ, "2026-12-21");
    fireEvent.click(saveButton());

    await screen.findByText("Dialog tertutup");
    expect(sentBodies()).toEqual([{ sj: sjBody() }]);
  });

  // C8: from the checked lot of AC90, which holds the internal number; the uncheck sends that number as the expected batch.
  it("AC101 the real SJ number, its date, and the batch B-2411 of the unchecked AC90 lot go in one request", async () => {
    save.mockResolvedValue(replaced([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B-2411" })]));
    openDialog(internalSj([internalLot("lot-a", LOT_A)]));

    typeSj(REAL_SJ, "2026-12-21");
    fireEvent.click(lotGroup(LOT_A).getByRole("checkbox", { name: `Tidak ada batch ${LOT_A}` }));
    typeBatch(LOT_A, "B-2411");
    fireEvent.click(saveButton());

    await screen.findByText("Dialog tertutup");
    expect(sentBodies()).toEqual([{ sj: sjBody(), lots: [{ lot_slug: "lot-a", expected_supplier_batch: INTERNAL_SJ, supplier_batch: "B-2411" }] }]);
  });

  it("Batal with only a typed SJ number asks Buang perubahan?", async () => {
    openDialog(internalSj([wireDecidedLot("lot-a", LOT_A, { supplier_batch: "B-2411" })]));

    fireEvent.change(sjNumberField(), { target: { value: REAL_SJ } });
    fireEvent.click(dialog().getByRole("button", { name: "Batal" }));

    expect(await screen.findByRole("dialog", { name: "Buang perubahan?" })).toBeDefined();
  });

  it("a combined save that gets 409 after another user changed the batch: Muat Ulang shows the stored batch with its message, keeps the SJ entry, and the next save sends only sj", async () => {
    openDialog(internalSj([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B-2410" }), wireBatchLot("lot-d", LOT_D)]));
    save.mockRejectedValueOnce(new ApiClientError(409, "Data berubah", { code: "STALE_VERSION" }));
    typeSj(REAL_SJ, "2026-12-21");
    typeBatch(LOT_A, "B-2411");
    typeBatch(LOT_D, "B-2413");
    fireEvent.click(saveButton());
    const alert = within(await dialog().findByRole("alert"));
    expect(alert.getByText(STALE)).toBeDefined();

    update(internalSj([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B-2499" }), wireBatchLot("lot-d", LOT_D)]));
    fireEvent.click(alert.getByRole("button", { name: "Muat Ulang" }));

    await waitFor(() => expect(batchField(LOT_A).value).toBe("B-2499"));
    expect(fieldError(LOT_A)).toBe("Batch diubah pengguna lain menjadi B-2499. Isi lagi bila perlu.");
    expect(batchField(LOT_D).value).toBe("B-2413");
    expect(sjNumberField().value).toBe(REAL_SJ);
    expect(sjDateField().value).toBe("2026-12-21");
    expect(dialog().queryByText(STALE)).toBeNull();

    save.mockResolvedValueOnce(replaced([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B-2499" }), wireBatchLot("lot-d", LOT_D, { supplier_batch: "B-2413" })]));
    fireEvent.click(saveButton());
    await screen.findByText("Dialog tertutup");
    expect(sentBodies().at(-1)).toEqual({ sj: sjBody(), lots: [{ lot_slug: "lot-d", expected_supplier_batch: null, supplier_batch: "B-2413" }] });
  });

  // C5: the refreshed lot holds the internal number, so its batch input hides: the message stands at the visible checkbox (DS-O04).
  it("AC101 a 409 after another user saved Tidak ada batch: Muat Ulang checks the lot with the message at its box, and the next save sends the internal batch as expected", async () => {
    openDialog(internalSj([wireBatchLot("lot-a", LOT_A)]));
    save.mockRejectedValueOnce(new ApiClientError(409, "Data berubah", { code: "STALE_VERSION" }));
    typeSj(REAL_SJ, "2026-12-21");
    typeBatch(LOT_A, "B-2413");
    fireEvent.click(saveButton());
    const alert = within(await dialog().findByRole("alert"));

    update(internalSj([internalLot("lot-a", LOT_A)]));
    fireEvent.click(alert.getByRole("button", { name: "Muat Ulang" }));

    const changed = "Batch diubah pengguna lain menjadi SJ-2612-IMP-005. Isi lagi bila perlu.";
    const box = await lotGroup(LOT_A).findByRole("checkbox", { name: `Tidak ada batch ${LOT_A}`, description: changed });
    expect(box.getAttribute("aria-checked")).toBe("true");
    expect(lotGroup(LOT_A).getByText(INTERNAL_SJ)).toBeDefined();
    expect(sjNumberField().value).toBe(REAL_SJ);

    fireEvent.click(box);
    typeBatch(LOT_A, "B-2413");
    save.mockResolvedValueOnce(replaced([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B-2413" })]));
    fireEvent.click(saveButton());
    await screen.findByText("Dialog tertutup");
    expect(sentBodies().at(-1)).toEqual({ sj: sjBody(), lots: [{ lot_slug: "lot-a", expected_supplier_batch: INTERNAL_SJ, supplier_batch: "B-2413" }] });
  });

  it("a lot that closed during a combined save turns into text after QC_STATE_INVALID; the SJ entry stays, and the next save sends only sj", async () => {
    openDialog(internalSj([wireBatchLot("lot-a", LOT_A)]));
    save.mockRejectedValueOnce(new ApiClientError(400, "Lot sudah diputuskan", { code: "QC_STATE_INVALID" }));
    let answer: (fresh: boolean) => void = () => undefined;
    reload.mockImplementationOnce(() => new Promise<boolean>((resolve) => { answer = resolve; }));
    typeSj(REAL_SJ, "2026-12-21");
    typeBatch(LOT_A, "B-2411");
    fireEvent.click(saveButton());
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));

    update(internalSj([wireDecidedLot("lot-a", LOT_A, { supplier_batch: "B-2410" })]));
    await act(async () => answer(true));

    await waitFor(() => expect(lotGroup(LOT_A).queryByRole("textbox")).toBeNull());
    expect(lotGroup(LOT_A).getByText("Batch supplier: B-2410")).toBeDefined();
    expect(sjNumberField().value).toBe(REAL_SJ);
    save.mockResolvedValueOnce(replaced([wireDecidedLot("lot-a", LOT_A, { supplier_batch: "B-2410" })]));
    fireEvent.click(saveButton());
    await screen.findByText("Dialog tertutup");
    expect(sentBodies().at(-1)).toEqual({ sj: sjBody() });
  });

  it("a read that shows the real number of another session turns the SJ part into text and drops the SJ entry", async () => {
    openDialog(internalSj([wireBatchLot("lot-a", LOT_A)]));
    typeSj(REAL_SJ, "2026-12-21");

    update(replaced([wireBatchLot("lot-a", LOT_A)]));

    await waitFor(() => expect(dialog().queryByRole("textbox", { name: /^Nomor SJ asli/ })).toBeNull());
    expect(dialog().getByText("Hanya batch supplier yang dapat diubah.")).toBeDefined();
  });

  it("a cancel during the edit closes the dialog with Incoming sudah dibatalkan, and sends nothing", async () => {
    openDialog(internalSj([wireBatchLot("lot-a", LOT_A)]));
    typeSj(REAL_SJ, "2026-12-21");

    update(internalSj([wireBatchLot("lot-a", LOT_A)], { status: "CANCELLED" }));

    await screen.findByText("Dialog tertutup");
    expect(currentStore?.get(errorAtom).message).toBe("Incoming sudah dibatalkan");
    expect(save).not.toHaveBeenCalled();
  });

  it("the hint Tambah file lewat Tambah Lampiran shows only for a receiver who may add attachments", () => {
    openDialog(internalSj([wireBatchLot("lot-a", LOT_A)]));
    expect(dialog().queryByText(UPLOAD_HINT)).toBeNull();
    cleanup();

    openDialog(internalSj([wireBatchLot("lot-a", LOT_A)]), [...RECEIVE_GRANTS, "qc:incoming:create"]);
    expect(dialog().getByText(UPLOAD_HINT)).toBeDefined();
  });

  /** The page part around the opener: its attempt, notice, and dialog (N12). */
  function PartPage({ incoming }: { incoming: ResponseQCIncomingDTO }) {
    const batch = useIncomingBatchPart(incoming.slug);
    useQuery({ queryKey: qcIncomingKeys.scopedDetail(incoming.slug, useQCSession().scope), queryFn: () => incoming });
    return (
      <>
        <IncomingBatchPart batch={batch} incoming={incoming} readAt={0} onReload={reload} />
        <IncomingBatchOpener batch={batch} incoming={incoming} locked={false} />
      </>
    );
  }
  const renderPart = (incoming: ResponseQCIncomingDTO) => {
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    const { wrapper } = setupQueryClient();
    const store = signInWith(RECEIVE_GRANTS);
    currentStore = store;
    const ui = (next: ResponseQCIncomingDTO) => <Provider store={store}><PartPage incoming={next} /></Provider>;
    const { rerender } = render(ui(incoming), { wrapper });
    return (next: ResponseQCIncomingDTO) => rerender(ui(next));
  };
  const opener = () => screen.queryByRole("button", { name: "Ubah Terima Fisik" });

  it.each([
    ["AWAITING_RECEIPT", false],
    ["QUANTITY_CHECK", true],
    ["QUALITY_CHECK", true],
    ["INSPECTION_COMPLETED", true],
    ["CANCELLED", false],
  ] as const)("BR68 with every lot decided and an internal SJ number, status %s shows Ubah Terima Fisik: %s", (status, shown) => {
    renderPart(internalSj([wireDecidedLot("lot-a", LOT_A, { supplier_batch: "B-2411" })], { status }));
    expect(opener() !== null).toBe(shown);
  });

  it("AC99 with every lot decided and the real number the page has no Ubah Terima Fisik", () => {
    renderPart(replaced([wireDecidedLot("lot-a", LOT_A, { supplier_batch: "B-2411" })]));
    expect(opener()).toBeNull();
  });

  it("an unknown SJ-only result survives a close and a refresh with the real number and no open lot: the notice resends the same key and body", async () => {
    const decided = [wireDecidedLot("lot-a", LOT_A, { supplier_batch: "B-2411" })];
    const refresh = renderPart(internalSj(decided));
    save.mockRejectedValueOnce(lost()).mockResolvedValueOnce(replaced(decided));
    fireEvent.click(opener()!);
    typeSj(REAL_SJ, "2026-12-21");
    fireEvent.click(saveButton());
    await dialog().findByText("Status penyimpanan belum pasti");
    fireEvent.click(dialog().getByRole("button", { name: "Tutup" }));
    await leaveUnknown();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Ubah Terima Fisik" })).toBeNull());

    refresh(replaced(decided));

    expect(opener()).toBeNull();
    expect(screen.getByText("Kirim ulang data yang sama untuk memastikan statusnya.")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
    expect((await screen.findByRole<HTMLInputElement>("textbox", { name: /^Nomor SJ asli/ })).value).toBe(REAL_SJ);
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(save.mock.calls[1]?.[1]).toEqual({ sj: sjBody() });
    expect(save.mock.calls[1]?.[2]).toBe(save.mock.calls[0]?.[2]);
  });

  /** An unknown SJ-only result, closed, then a read that shows the Incoming cancelled; "Kirim Ulang" of the page waits on `answer`. */
  const resendOnCancelled = async () => {
    const lots = [wireBatchLot("lot-a", LOT_A)];
    const refresh = renderPart(internalSj(lots));
    let answer: (error: unknown) => void = () => undefined;
    save.mockRejectedValueOnce(lost()).mockImplementationOnce(() => new Promise((_resolve, reject) => { answer = reject; }));
    fireEvent.click(opener()!);
    typeSj(REAL_SJ, "2026-12-21");
    fireEvent.click(saveButton());
    await dialog().findByText("Status penyimpanan belum pasti");
    fireEvent.click(dialog().getByRole("button", { name: "Tutup" }));
    await leaveUnknown();
    refresh(internalSj(lots, { status: "CANCELLED" }));

    fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
    // The cancelled Incoming closes the dialog at once (AC99); the resend still waits for its answer.
    await waitFor(() => expect(currentStore?.get(errorAtom).message).toBe("Incoming sudah dibatalkan"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Ubah Terima Fisik" })).toBeNull());
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    return (error: unknown) => act(async () => answer(error));
  };

  // C2: a sure refusal that arrives after the cancellation closed the dialog is shown by the page, and ends the attempt (FS12).
  it("AC99 a QC_STATE_INVALID that answers the page resend after the dialog closed ends the attempt with its message", async () => {
    const reject = await resendOnCancelled();

    await reject(new ApiClientError(400, "Status Incoming tidak dapat diubah", { code: "QC_STATE_INVALID" }));

    await waitFor(() => expect(currentStore?.get(errorAtom).message).toBe("Status Incoming tidak dapat diubah"));
    expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull();
    expect(screen.queryByRole("button", { name: "Periksa Akses" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
  });

  // C2: a generic 422 comes before the replay check, so the result stays unknown and the same attempt can go again (ui.md → Unknown result).
  it("AC99 a generic 422 after the dialog closed keeps the same attempt with Kirim Ulang and its key", async () => {
    const reject = await resendOnCancelled();

    await reject(new ApiClientError(422, "Data tidak valid", { code: "VALIDATION_ERROR" }));

    expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
    expect(screen.getByRole("button", { name: "Periksa Data" })).toBeDefined();
    save.mockRejectedValueOnce(lost());
    fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(3));
    expect(save.mock.calls[2]?.[1]).toEqual({ sj: sjBody() });
    expect(save.mock.calls[2]?.[2]).toBe(save.mock.calls[0]?.[2]);
  });
});
