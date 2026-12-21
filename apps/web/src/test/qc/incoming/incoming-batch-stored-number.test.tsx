/** @vitest-environment jsdom */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Provider } from "jotai";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResponseQCIncomingSchema, type ResponseQCIncomingDTO, type ResponseQCInternalBatchSuggestionDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { ApiOutcomeUnknownError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import * as service from "@/features/qc/incoming/incoming.service";
import { qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";
import { useIncomingSupplierBatch } from "@/features/qc/incoming/use.incoming-supplier-batch";
import { useQCSession } from "@/features/qc/use.qc-session";
import { IncomingBatchDialog } from "@/features/qc/incoming/components/incoming-batch-dialog";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { wireBatchIncoming, wireBatchLot, wireInternalBatchSuggestion } from "../qc.fixtures";
import { leaveUnknown, setupQueryClient } from "../qc.render";
import { deferred } from "./internal-batch.render";

vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }),
}));

// CODE review branch r1 F2 (FS12, DS-M07, BR61): a suggestion with `stored: true` names the number of the Incoming before the
// read of the dialog shows it. Simpan waits while the typed number differs and that read failed; a held save shows the stored
// number on its checked lot, also after a reopen, and its replay body stays the same.
const GRANTS = ["qc:incoming:read", "qc:incoming:receive", "purchase:po:local:read", "purchase:po:local:receive"];
const LOT_A = "LOT-202612-00019";
const STORED = "SJ-2612-IMP-004";
const TYPED = "SJ-2612-IMP-GDG1";
const READ_FAILED = "Data terbaru gagal dimuat. Coba lagi.";
const reload = vi.fn(async () => true);
const save = vi.spyOn(service, "updateSupplierBatches");
const suggest = vi.spyOn(service, "internalBatchSuggestion");

const emptyLot = () => ResponseQCIncomingSchema.parse(wireBatchIncoming([wireBatchLot("lot-a", LOT_A)]));
const storedLot = () => ResponseQCIncomingSchema.parse({
  ...wireBatchIncoming([wireBatchLot("lot-a", LOT_A, { supplier_batch: STORED, supplier_batch_internal: true })]), internal_batch_number: STORED,
});

function Page({ incoming }: { incoming: ResponseQCIncomingDTO }) {
  const recovery = useIncomingSupplierBatch(incoming.slug);
  useQuery({ queryKey: qcIncomingKeys.scopedDetail(incoming.slug, useQCSession().scope), queryFn: () => incoming });
  const [open, setOpen] = useState(true);
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>Buka</Button>
      {open
        ? <IncomingBatchDialog incoming={incoming} recovery={recovery} onReload={reload} canPreview={false} onClose={() => setOpen(false)} />
        : <p>Dialog tertutup</p>}
    </>
  );
}

let update: (next: ResponseQCIncomingDTO) => void = () => undefined;
function openDialog(incoming: ResponseQCIncomingDTO) {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const { wrapper } = setupQueryClient();
  const store = signInWith(GRANTS);
  const ui = (next: ResponseQCIncomingDTO) => <Provider store={store}><Page incoming={next} /></Provider>;
  const { rerender } = render(ui(incoming), { wrapper });
  update = (next) => rerender(ui(next));
}

const dialog = () => within(screen.getByRole("dialog", { name: "Ubah Terima Fisik" }));
const lotGroup = () => within(dialog().getByRole("group", { name: `Lot ${LOT_A}` }));
const saveButton = () => dialog().getByRole<HTMLButtonElement>("button", { name: "Simpan" });
const numberField = () => dialog().queryByRole<HTMLInputElement>("textbox", { name: /^Nomor tanpa batch/ });
const checkAbsent = () => fireEvent.click(dialog().getByRole("checkbox", { name: `Tidak ada batch ${LOT_A}` }));
const lost = () => new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch"));

beforeEach(() => {
  save.mockReset();
  suggest.mockReset();
  reload.mockReset();
  reload.mockResolvedValue(true);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Ubah Terima Fisik: a suggestion with stored: true before the read shows it (CR branch r1 F2)", () => {
  it("a number typed while the read runs, a stored answer, and a failed read: Simpan waits until a read shows the stored number", async () => {
    const answer = deferred<ResponseQCInternalBatchSuggestionDTO>();
    suggest.mockReturnValueOnce(answer.promise);
    reload.mockResolvedValueOnce(false);
    save.mockResolvedValue(storedLot());
    openDialog(emptyLot());
    checkAbsent();
    await waitFor(() => expect(suggest).toHaveBeenCalledTimes(1));
    fireEvent.change(numberField()!, { target: { value: TYPED } });

    await act(async () => { answer.resolve(wireInternalBatchSuggestion(STORED, true)); });

    expect(await dialog().findByText(READ_FAILED)).toBeDefined();
    expect(lotGroup().getByText(STORED)).toBeDefined();
    expect(saveButton().disabled).toBe(true);
    fireEvent.click(saveButton());
    expect(save).not.toHaveBeenCalled();

    fireEvent.click(dialog().getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(2));
    update(storedLot());

    await waitFor(() => expect(dialog().queryByText(READ_FAILED)).toBeNull());
    expect(lotGroup().getByText(STORED)).toBeDefined();
    expect(saveButton().disabled).toBe(false);
  });

  it("an untouched field, a stored answer, a failed read, and a lost reply: the lot keeps the stored number, also after a reopen; Kirim Ulang sends the same body", async () => {
    suggest.mockResolvedValue(wireInternalBatchSuggestion(STORED, true));
    reload.mockResolvedValueOnce(false);
    openDialog(emptyLot());
    checkAbsent();
    expect(await dialog().findByText(READ_FAILED)).toBeDefined();
    expect(saveButton().disabled).toBe(false);
    save.mockRejectedValueOnce(lost());

    fireEvent.click(saveButton());

    await dialog().findByText("Status penyimpanan belum pasti");
    expect(save.mock.calls[0]?.[1]).toEqual({ lots: [{ lot_slug: "lot-a", expected_supplier_batch: null, supplier_batch_absent: true }] });
    expect(lotGroup().getByText(STORED)).toBeDefined();
    expect(numberField()).toBeNull();
    fireEvent.click(dialog().getByRole("button", { name: "Tutup" }));
    await leaveUnknown();
    await screen.findByText("Dialog tertutup");

    fireEvent.click(screen.getByRole("button", { name: "Buka" }));
    await screen.findByRole("dialog", { name: "Ubah Terima Fisik" });

    expect(lotGroup().getByText(STORED)).toBeDefined();
    expect(lotGroup().queryByText("Nomor tanpa batch belum diisi")).toBeNull();
    expect(numberField()).toBeNull();
    save.mockResolvedValueOnce(storedLot());
    fireEvent.click(dialog().getByRole("button", { name: "Kirim Ulang" }));
    await screen.findByText("Dialog tertutup");
    expect(save.mock.calls[1]?.[1]).toEqual(save.mock.calls[0]?.[1]);
  });
});
