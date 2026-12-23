/** @vitest-environment jsdom */
// "Tanggal SJ asli" of "Ubah Terima Fisik" with the real shared date picker and its calendar (no date picker stub): the clear
// control (C4, AC97) and the error description of the trigger (C6, DS-O04) belong to the real control.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Provider } from "jotai";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResponseQCIncomingSchema, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import * as service from "@/features/qc/incoming/incoming.service";
import { qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";
import { useIncomingSupplierBatch } from "@/features/qc/incoming/use.incoming-supplier-batch";
import { useQCSession } from "@/features/qc/use.qc-session";
import { IncomingBatchDialog } from "@/features/qc/incoming/components/incoming-batch-dialog";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { wireBatchIncoming, wireBatchLot, wireInternalBatchSuggestion } from "../qc.fixtures";
import { setupQueryClient } from "../qc.render";
import { UUID } from "./render-incoming-hook";

vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }),
}));

const RECEIVE_GRANTS = ["qc:incoming:read", "qc:incoming:receive", "purchase:po:local:read", "purchase:po:local:receive"];
const LOT_A = "LOT-202612-00019";
const INTERNAL_SJ = "SJ-2612-IMP-005";
const REAL_SJ = "SJ/XII/778";
/** The Incoming of AC89: the SJ number is the internal number, with Tanggal terima 22/12/2026. */
const internalSj = (lots: readonly Record<string, unknown>[]): ResponseQCIncomingDTO => ResponseQCIncomingSchema.parse({
  ...wireBatchIncoming(lots), delivery_note_number: INTERNAL_SJ, delivery_note_date: "2026-12-22", delivery_note_number_internal: true, received_on: "2026-12-22",
  internal_batch_number: INTERNAL_SJ,
});

const save = vi.spyOn(service, "updateSupplierBatches");
const reload = vi.fn(async () => true);

function Page({ incoming }: { incoming: ResponseQCIncomingDTO }) {
  const recovery = useIncomingSupplierBatch(incoming.slug);
  useQuery({ queryKey: qcIncomingKeys.scopedDetail(incoming.slug, useQCSession().scope), queryFn: () => incoming });
  const [open, setOpen] = useState(true);
  return open
    ? <IncomingBatchDialog incoming={incoming} recovery={recovery} onReload={reload} canPreview onClose={() => setOpen(false)} />
    : <p>Dialog tertutup</p>;
}

function openDialog(incoming: ResponseQCIncomingDTO) {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const { wrapper } = setupQueryClient();
  const store = signInWith(RECEIVE_GRANTS);
  render(<Provider store={store}><Page incoming={incoming} /></Provider>, { wrapper });
}

const dialog = () => within(screen.getByRole("dialog", { name: "Ubah Terima Fisik" }));
const dateTrigger = () => dialog().getByRole<HTMLButtonElement>("button", { name: "Tanggal SJ asli" });
/** Picks a day in the real calendar, which opens on the pinned month (December 2026). */
const pickDay = (iso: string) => {
  fireEvent.click(dateTrigger());
  const day = document.querySelector<HTMLButtonElement>(`td[data-day="${iso}"] button`);
  if (!day) throw new Error(`day ${iso} is not in the calendar`);
  fireEvent.click(day);
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-22T03:00:00Z"));
  save.mockReset();
  vi.spyOn(service, "internalBatchSuggestion").mockResolvedValue(wireInternalBatchSuggestion("SJ-2612-IMP-002"));
  reload.mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Ubah Terima Fisik: Tanggal SJ asli with the real date picker (AC97)", () => {
  // C4: a date that was picked by mistake can be cleared; an empty pair is no replacement, so the batch alone is saved.
  it("AC97 a picked Tanggal SJ asli clears with Hapus tanggal, and the batch alone is saved", async () => {
    const incoming = internalSj([wireBatchLot("lot-a", LOT_A)]);
    save.mockResolvedValue(incoming);
    openDialog(incoming);
    fireEvent.change(dialog().getByRole("textbox", { name: `Batch supplier ${LOT_A}` }), { target: { value: "B-2411" } });
    pickDay("2026-12-21");
    await waitFor(() => expect(dateTrigger().textContent).toContain("21 Desember 2026"));

    fireEvent.click(dialog().getByRole("button", { name: "Hapus tanggal" }));

    await waitFor(() => expect(dateTrigger().textContent).toContain("Pilih tanggal"));
    fireEvent.click(dialog().getByRole("button", { name: "Simpan" }));
    await screen.findByText("Dialog tertutup");
    expect(save.mock.calls).toEqual([
      ["inc-1", { lots: [{ lot_slug: "lot-a", expected_supplier_batch: null, supplier_batch: "B-2411" }] }, expect.stringMatching(UUID), expect.any(Function)],
    ]);
  });

  // C6: the message of the real trigger is its accessible description, and the trigger takes the focus (DS-O04).
  it("AC97 a number without a date describes the date trigger with Tanggal SJ wajib diisi and focuses it", async () => {
    openDialog(internalSj([wireBatchLot("lot-a", LOT_A)]));
    fireEvent.change(dialog().getByRole("textbox", { name: /^Nomor SJ asli/ }), { target: { value: REAL_SJ } });

    fireEvent.click(dialog().getByRole("button", { name: "Simpan" }));

    const trigger = await dialog().findByRole("button", { name: "Tanggal SJ asli", description: "Tanggal SJ wajib diisi" });
    expect(trigger.getAttribute("aria-invalid")).toBe("true");
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    expect(save).not.toHaveBeenCalled();
  });
});
