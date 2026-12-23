/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { ApiClientError } from "@/lib/api";

const { decideFinalMock, storage } = vi.hoisted(() => ({ decideFinalMock: vi.fn(), storage: { on: false, drafts: new Map<string, object>() } }));
// jsdom has no IndexedDB. The batch gate cases keep entries on the device (BR21), so a map stands in there; the others use the real module.
vi.mock("@/lib/draft-store", async (original) => {
  const real = await original<typeof import("@/lib/draft-store")>();
  return {
    ...real,
    readDraft: async <T,>(key: string, parse: (value: unknown) => T | null) => storage.on ? { available: true, value: storage.drafts.has(key) ? parse(structuredClone(storage.drafts.get(key))) : null } : real.readDraft(key, parse),
    writeDraft: async (key: string, value: object) => { if (!storage.on) return real.writeDraft(key, value); storage.drafts.set(key, structuredClone(value)); return true; },
    removeDraft: async (key: string) => { if (!storage.on) return real.removeDraft(key); storage.drafts.delete(key); return true; },
  };
});
vi.mock("@/features/qc/incoming/incoming-decision.service", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/incoming-decision.service")>(), decideFinal: decideFinalMock,
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...await original<typeof import("@tanstack/react-router")>(), useBlocker: () => ({ status: "idle" }),
}));

import { incomingWith, planFields, wireDecision, wireDefect, wireHold, wireLot } from "./decision.fixtures";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import { click, DECIDE_GRANTS, field, openFinal, reload, type } from "./decision.render";
import { clickWithFocus, RENDER_ORDERS, rendersAfterTimers } from "../render-order";

const SAVE = "Simpan";
/** The example of the requirement: 1.000 received, 5 short at the count, 10 issue at the quality check. */
const finalLot = (slug = "lot-0012", fields = {}) => wireLot(slug, {
  version: 3, accepted_qty: 995, hold_qty: 995, sampling_plan: planFields, quality_status: null,
  decisions: [wireDecision(`qcd-${slug}`, { result: "RELEASED", sample_defect_qty: 10, recommendation: "HOLD", deviation_reason: "Disetujui", sampling_plan: planFields, defects: [wireDefect(1, 10, "Bocor")] })],
  ...fields,
});
const one = (fields = {}) => incomingWith([finalLot("lot-0012", fields)]);
const group = (name: string) => within(screen.getByRole("group", { name }));
const fill = (name: string, qty: string, detail: string, recipient?: string) => {
  type("Jumlah", qty, group(name));
  type("Keterangan", detail, group(name));
  if (recipient) type("Penerima", recipient, group(name));
};
const card = () => Object.fromEntries(within(screen.getByRole("region", { name: "Hasil pemeriksaan" })).getAllByRole("term").map((term) => [term.textContent, term.nextElementSibling?.textContent]));
const sent = (call = 0) => decideFinalMock.mock.calls[call]![1];

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.spyOn(incomingService, "destinationWarehouses").mockResolvedValue([{ slug: "wh-rm", name: "Gudang RM", kind: "RM" }, { slug: "wh-b", name: "Gudang RM B", kind: "RM" }, { slug: "wh-fg", name: "Gudang FG", kind: "FG" }]);
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  decideFinalMock.mockResolvedValue({ ...one({ hold_qty: 0, good_qty: 985, reject_qty: 10 }), version: 4 });
});
afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals(); });

describe("Keputusan Akhir (final-decision BR15 to BR18)", () => {
  it("AC15 Card 1 shows Good and both rejects without an input", async () => {
    await openFinal(one());
    expect(card()).toEqual({ Good: "985 Pcs", "Issue kuantitas": "5 Pcs", "Issue kualitas": "10 Pcs" });
    expect(within(screen.getByRole("region", { name: "Hasil pemeriksaan" })).queryByRole("textbox")).toBeNull();
    expect(screen.getByText("Total Good 985 Pcs · Total Issue 15 Pcs")).toBeTruthy();
    expect(screen.getByText("985 Pcs dikirim ke Gudang RM")).toBeTruthy();
  });

  // full-inspection BR6, BR7: a sample of 80 of 1.000, then the sort of the rest.
  it.each([
    ["AC7", 9, 991, 91, "900 Pcs", "100 Pcs"], ["AC9", 9, 991, 0, "991 Pcs", "9 Pcs"], ["AC22", 20, 980, 150, "830 Pcs", "170 Pcs"],
  ])("full-inspection %s: %i issues in the sample and a sort of %i with %i propose Good %s and Issue %s", async (_name, sample, checked_qty, found, good, issue) => {
    const hold = {
      ...wireHold(), sample_defect_qty: sample, defects: [wireDefect(1, sample, "Tutup bocor")],
      full_inspection: { at_check: true, reason: null, created_by: "qc@example.com", created_at: "2026-12-16T03:00:00.000Z" },
    };
    const sorted = wireDecision("qcd-2", {
      result: "RELEASED", checked_qty, sample_decision_slug: "qcd-hold", sampling_plan: planFields, defects: found > 0 ? [wireDefect(1, found, "Penyok", "SORTING")] : [],
    });
    await openFinal(one({ accepted_qty: 1000, hold_qty: 1000, decisions: [hold, sorted] }));
    expect(card()).toEqual({ Good: good, "Issue kuantitas": "0 Pcs", "Issue kualitas": issue });
    expect(screen.getByText(`Total Good ${good} · Total Issue ${issue}`)).toBeTruthy();
  });

  it("AC16 samples for QC and two added lines lower Total Good, and only the samples and the warehouse are sent", async () => {
    const { onOpenChange } = await openFinal(one());
    fill("Sampel QC", "8", "Uji segel");
    click("Tambah Pengambilan");
    expect(document.activeElement).toBe(field("Jumlah", group("Pengambilan 2")));
    expect(group("Pengambilan 2").getAllByRole("radio").map((radio) => radio.getAttribute("value"))).toEqual(["OTHER", "SAMPLING"]);
    fill("Pengambilan 2", "5", "Uji aroma", "Prodev");
    click("Tambah Pengambilan");
    expect(document.activeElement).toBe(field("Jumlah", group("Pengambilan 3")));
    fill("Pengambilan 3", "2", "Foto katalog", "Marketing");
    expect(screen.getByText("Total Good 970 Pcs · Total Issue 30 Pcs")).toBeTruthy();
    expect(screen.getByText("970 Pcs dikirim ke Gudang RM")).toBeTruthy();

    click(SAVE);

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(sent()).toEqual({
      expected_version: 3, lot_slug: "lot-0012", expected_lot_version: 3, idempotency_key: expect.any(String), destination_warehouse_slug: "wh-rm",
      samples: [
        { purpose: "SAMPLING", recipient_name: "QC", qty: 8, purpose_detail: "Uji segel" },
        { purpose: "OTHER", recipient_name: "Prodev", qty: 5, purpose_detail: "Uji aroma" },
        { purpose: "OTHER", recipient_name: "Marketing", qty: 2, purpose_detail: "Foto katalog" },
      ],
    });
  });

  it("a sample needs its Keterangan, and samples above Good show no negative total", async () => {
    await openFinal(one());
    fill("Sampel QC", "986", "");
    expect(screen.getByText("Total Good — · Total Issue —")).toBeTruthy();
    click(SAVE);
    expect(await screen.findByText("Keterangan wajib diisi")).toBeTruthy();
    expect(screen.queryByText(/Pcs dikirim ke|Tidak ada barang/)).toBeNull();
  });

  it("AC17 a sample above Good names the most that is left, and nothing is sent", async () => {
    await openFinal(one());
    fill("Sampel QC", "986", "Uji segel");
    click(SAVE);
    await screen.findByText("Paling banyak 985 Pcs");
    await waitFor(() => expect(document.activeElement).toBe(field("Jumlah", group("Sampel QC"))));
    expect(document.getElementById(field("Jumlah", group("Sampel QC")).getAttribute("aria-describedby")!)?.textContent).toBe("Paling banyak 985 Pcs");
    expect(decideFinalMock).not.toHaveBeenCalled();
  });

  it.each(RENDER_ORDERS)("%s: the first error of a refused save gets the focus", async (_name, order) => {
    await openFinal(one());
    fill("Sampel QC", "986", "Uji segel");
    order();
    clickWithFocus(screen.getByRole("button", { name: SAVE }));
    await screen.findByText("Paling banyak 985 Pcs");
    await waitFor(() => expect(document.activeElement).toBe(field("Jumlah", group("Sampel QC"))));
    expect(decideFinalMock).not.toHaveBeenCalled();
  });

  it("a slow computer: a refusal for the missing batch gives the focus to its Alert", async () => {
    decideFinalMock.mockRejectedValueOnce(new ApiClientError(422, "Batch supplier belum diisi", { code: "QC_SUPPLIER_BATCH_REQUIRED" }));
    await openFinal(one({ supplier_batch: "B-2411" }));
    rendersAfterTimers();
    clickWithFocus(screen.getByRole("button", { name: SAVE }));
    const alert = (await screen.findByText("Batch supplier belum diisi")).closest("[role=alert]");
    await waitFor(() => expect(document.activeElement).toBe(alert));
  });

  it("the line for QC cannot go away; an added one can, and ten lines are the most", async () => {
    await openFinal(one());
    expect(screen.queryByRole("button", { name: /^Hapus/ })).toBeNull();
    click("Tambah Pengambilan");
    click("Hapus pengambilan 2");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Tambah Pengambilan" }));
    for (let index = 0; index < 9; index += 1) click("Tambah Pengambilan");
    expect(screen.getByRole("button", { name: "Tambah Pengambilan" }).hasAttribute("disabled")).toBe(true);
  });

  it("without qc:issue:write there is no Card 2, and the decision can still be saved", async () => {
    await openFinal(one(), DECIDE_GRANTS);
    expect(screen.queryByRole("region", { name: "Pengambilan barang" })).toBeNull();
    click(SAVE);
    await waitFor(() => expect(sent()).toEqual({ expected_version: 3, lot_slug: "lot-0012", expected_lot_version: 3, idempotency_key: expect.any(String), destination_warehouse_slug: "wh-rm" }));
  });

  it.each([
    ["no destination", {}, { destination_warehouse: null }, "Pilih gudang tujuan untuk barang ini."],
    ["the destination of its own lot", { destination_warehouse: { slug: "wh-fg", name: "Gudang FG", kind: "FG" } }, {}, "985 Pcs dikirim ke Gudang FG"],
    ["goods that are at their destination", { stock_place: "DESTINATION" }, {}, "Barang sudah berada di Gudang RM"],
  ])("%s: the dialog says where the goods go", async (_name, lot, fields, text) => {
    await openFinal(incomingWith([finalLot("lot-0012", lot)], fields));
    expect(screen.getByText(text)).toBeTruthy();
  });

  it("AC35 QC picks another warehouse; an FG warehouse is no choice without a paired FG (final-decision BR26)", async () => {
    await openFinal(one());
    // The select is off while its warehouses load, and a click on it is lost.
    const warehouse = await screen.findByRole<HTMLButtonElement>("combobox", { name: /Gudang tujuan/ });
    await waitFor(() => expect(warehouse.disabled).toBe(false));
    fireEvent.click(warehouse);
    expect(await screen.findByRole("option", { name: "Gudang RM B" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: "Gudang FG" })).toBeNull();
    fireEvent.click(screen.getByRole("option", { name: "Gudang RM B" }));
    expect(await screen.findByText("985 Pcs dikirim ke Gudang RM B")).toBeTruthy();
    click(SAVE);
    await waitFor(() => expect(sent()).toMatchObject({ destination_warehouse_slug: "wh-b" }));
  });

  it("AC35 a lot without a destination is not saved before QC picks a warehouse", async () => {
    await openFinal(incomingWith([finalLot()], { destination_warehouse: null }));
    click(SAVE);
    expect(await screen.findByText("Gudang tujuan wajib dipilih")).toBeTruthy();
    expect(decideFinalMock).not.toHaveBeenCalled();
  });

  it("has only 'Simpan' and 'Tutup', and 'Simpan' closes, also with another lot after it", async () => {
    const { onOpenChange } = await openFinal(incomingWith([finalLot(), finalLot("lot-0013")]));
    expect(screen.queryByRole("button", { name: "Simpan & Lanjut" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Batal" })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Tutup" }).some((button) => button.textContent === "Tutup")).toBe(true);
    fill("Sampel QC", "8", "Uji segel");
    click(SAVE);
    await waitFor(() => expect(decideFinalMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it("a page without a released lot says so", async () => {
    await openFinal(incomingWith([wireLot("lot-0012")]));
    expect(screen.getByText("Tidak ada lot yang menunggu keputusan akhir.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: SAVE })).toBeNull();
  });
});

describe("the batch gate (final-decision BR43, ui.md → Batch gate)", () => {
  const BATCH_ALERT = "Batch supplier belum diisi";
  beforeEach(() => { storage.on = true; });
  afterEach(() => { storage.on = false; storage.drafts.clear(); });
  const noBatch = (slug = "lot-0012") => finalLot(slug, { supplier_batch: null });
  const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
  const alertText = () => screen.getAllByRole("alert").map((alert) => alert.textContent).join(" ");
  const pickLot = (current: string, option: RegExp) => {
    const select = screen.getByRole("combobox", { name: current });
    fireEvent.click(select);
    if (screen.queryAllByRole("option").length === 0) fireEvent.keyDown(select, { key: "Enter" });
    fireEvent.click(screen.getByRole("option", { name: option }));
  };

  it("AC53 a lot without a batch names the lot and Ubah Terima Fisik; its save and Enter are off, and Tutup stays", async () => {
    const { onOpenChange, update } = await openFinal(incomingWith([noBatch()]));
    expect(alertText()).toContain(BATCH_ALERT);
    expect(alertText()).toContain("LOT-0012");
    expect(alertText()).toContain("Ubah Terima Fisik");
    expect(button(SAVE).disabled).toBe(true);
    fill("Sampel QC", "8", "Uji segel");
    fireEvent.submit(field("Jumlah", group("Sampel QC")).closest("form")!);
    await waitFor(() => expect(button("Tutup").disabled).toBe(false));
    expect(decideFinalMock).not.toHaveBeenCalled();

    // AC53: after the warehouse enters "B-2412", the save passes.
    update(incomingWith([finalLot("lot-0012", { supplier_batch: "B-2412" })]));
    await waitFor(() => expect(button(SAVE).disabled).toBe(false));
    expect(screen.queryByText(BATCH_ALERT)).toBeNull();
    click(SAVE);
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(sent()).toMatchObject({ lot_slug: "lot-0012", samples: [{ purpose: "SAMPLING", qty: 8 }] });
  });

  // BR1-S2-02: the detail stays fresh for minutes and has no focus read, so the Alert itself reads the Incoming again.
  it("AC53 Muat Ulang on the Alert reads the Incoming again: a batch saved in another session opens the save, and the entries stay", async () => {
    const { update } = await openFinal(incomingWith([noBatch()]));
    fill("Sampel QC", "8", "Uji segel");
    const alert = within(screen.getAllByRole("alert").find((shown) => shown.textContent?.includes(BATCH_ALERT))!);
    fireEvent.click(alert.getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));

    update(incomingWith([finalLot("lot-0012", { supplier_batch: "B-2412" })]));
    await waitFor(() => expect(button(SAVE).disabled).toBe(false));
    expect(screen.queryByText(BATCH_ALERT)).toBeNull();
    expect(field("Jumlah", group("Sampel QC")).value).toBe("8");
  });

  // BR2-F1: a failed read is no answer about the batch, so the Alert says that the read failed and keeps its retry (FU04).
  it("AC53 a failed Muat Ulang says so in the Alert and keeps the entries; the next read with B-2412 opens the save", async () => {
    const { update } = await openFinal(incomingWith([noBatch()]));
    fill("Sampel QC", "8", "Uji segel");
    const batchAlert = () => within(screen.getAllByRole("alert").find((shown) => shown.textContent?.includes(BATCH_ALERT))!);
    reload.mockResolvedValueOnce(false);
    fireEvent.click(batchAlert().getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect(batchAlert().getByText("Data terbaru gagal dimuat. Coba lagi.")).toBeTruthy());
    expect(batchAlert().getByRole<HTMLButtonElement>("button", { name: "Muat Ulang" }).disabled).toBe(false);
    expect(button(SAVE).disabled).toBe(true);
    expect(field("Jumlah", group("Sampel QC")).value).toBe("8");

    fireEvent.click(batchAlert().getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(2));
    update(incomingWith([finalLot("lot-0012", { supplier_batch: "B-2412" })]));
    await waitFor(() => expect(button(SAVE).disabled).toBe(false));
    expect(screen.queryByText(BATCH_ALERT)).toBeNull();
    expect(screen.queryByText("Data terbaru gagal dimuat. Coba lagi.")).toBeNull();
    expect(field("Jumlah", group("Sampel QC")).value).toBe("8");
  });

  it("a 422 whose read fails shows the failed read in the Alert; a successful read that still has no batch removes it", async () => {
    const { update } = await openFinal(one({ supplier_batch: "B-2411" }));
    fill("Sampel QC", "8", "Uji segel");
    reload.mockResolvedValueOnce(false);
    decideFinalMock.mockRejectedValueOnce(new ApiClientError(422, "Batch supplier belum diisi", { code: "QC_SUPPLIER_BATCH_REQUIRED" }));
    click(SAVE);
    await waitFor(() => expect(alertText()).toContain("Data terbaru gagal dimuat. Coba lagi."));
    expect(alertText()).toContain(BATCH_ALERT);
    expect(button(SAVE).disabled).toBe(true);

    update(one({ supplier_batch: null }));
    await waitFor(() => expect(alertText()).not.toContain("Data terbaru gagal dimuat. Coba lagi."));
    expect(alertText()).toContain(BATCH_ALERT);
    expect(field("Jumlah", group("Sampel QC")).value).toBe("8");
  });

  // CODE branch r3 F1: the failed read belongs to the Incoming, not to the lot, so a lot change keeps it until a read succeeds.
  it("AC53, AC54 a failed Muat Ulang stays through a lot change; the lot with a batch still saves, and a successful read removes it", async () => {
    const { update } = await openFinal(incomingWith([noBatch(), finalLot("lot-0013", { supplier_batch: "B-2411" })]));
    reload.mockResolvedValueOnce(false);
    fireEvent.click(within(screen.getAllByRole("alert").find((shown) => shown.textContent?.includes(BATCH_ALERT))!).getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect(alertText()).toContain("Data terbaru gagal dimuat. Coba lagi."));

    pickLot("Lot 1 dari 2", /^LOT-0013/);
    await waitFor(() => expect(button("Simpan").disabled).toBe(false));
    expect(screen.queryByText(BATCH_ALERT)).toBeNull();
    pickLot("Lot 2 dari 2", /^LOT-0012/);
    await waitFor(() => expect(alertText()).toContain(BATCH_ALERT));
    expect(alertText()).toContain("Data terbaru gagal dimuat. Coba lagi.");
    expect(reload).toHaveBeenCalledTimes(1);

    update(incomingWith([noBatch(), finalLot("lot-0013", { supplier_batch: "B-2411" })]));
    await waitFor(() => expect(alertText()).not.toContain("Data terbaru gagal dimuat. Coba lagi."));
    expect(alertText()).toContain(BATCH_ALERT);
  });

  // CODE branch r4 F1: a 422 refusal of a lot that still shows a batch holds through a lot change until a read succeeds.
  it("AC54 a 422 whose read fails keeps lot A refused through a lot change; lot B still saves, and A stays off until a read", async () => {
    const { update } = await openFinal(incomingWith([finalLot("lot-0012", { supplier_batch: "B-2411" }), finalLot("lot-0013", { supplier_batch: "B-2412" })]));
    fill("Sampel QC", "8", "Uji segel");
    reload.mockResolvedValueOnce(false);
    decideFinalMock.mockRejectedValueOnce(new ApiClientError(422, "Batch supplier belum diisi", { code: "QC_SUPPLIER_BATCH_REQUIRED" }));
    click(SAVE);
    await waitFor(() => expect(alertText()).toContain("Data terbaru gagal dimuat. Coba lagi."));

    pickLot("Lot 1 dari 2", /^LOT-0013/);
    await waitFor(() => expect(button(SAVE).disabled).toBe(false));
    expect(screen.queryByText(BATCH_ALERT)).toBeNull();
    pickLot("Lot 2 dari 2", /^LOT-0012/);
    await waitFor(() => expect(alertText()).toContain(BATCH_ALERT));
    expect(alertText()).toContain("Data terbaru gagal dimuat. Coba lagi.");
    expect(button(SAVE).disabled).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(decideFinalMock).toHaveBeenCalledTimes(1);

    update(incomingWith([finalLot("lot-0012", { supplier_batch: "B-2411" }), finalLot("lot-0013", { supplier_batch: "B-2412" })]));
    await waitFor(() => expect(button(SAVE).disabled).toBe(false));
    expect(screen.queryByText(BATCH_ALERT)).toBeNull();
  });

  it("AC54 'Simpan' is off for the lot without a batch; the lot select moves to the lot with a batch, whose save is on", async () => {
    await openFinal(incomingWith([noBatch(), finalLot("lot-0013", { supplier_batch: "B-2411" })]));
    expect(button("Simpan").disabled).toBe(true);
    pickLot("Lot 1 dari 2", /^LOT-0013/);
    await waitFor(() => expect(button("Simpan").disabled).toBe(false));
    expect(screen.queryByText(BATCH_ALERT)).toBeNull();
    click("Simpan");
    await waitFor(() => expect(sent()).toMatchObject({ lot_slug: "lot-0013" }));
  });

  it("a server 422 QC_SUPPLIER_BATCH_REQUIRED keeps the entries, reloads, and names the lot and Ubah Terima Fisik; nothing is uncertain", async () => {
    await openFinal(one());
    fill("Sampel QC", "8", "Uji segel");
    decideFinalMock.mockRejectedValueOnce(new ApiClientError(422, "Batch supplier belum diisi: isi batch supplier LOT-0012 lewat Ubah Terima Fisik sebelum keputusan akhir.", { code: "QC_SUPPLIER_BATCH_REQUIRED" }));
    click(SAVE);
    await waitFor(() => expect(alertText()).toContain(BATCH_ALERT));
    expect(alertText()).toContain("LOT-0012");
    expect(alertText()).toContain("Ubah Terima Fisik");
    expect(reload).toHaveBeenCalledTimes(1);
    expect(field("Jumlah", group("Sampel QC")).value).toBe("8");
    expect(field("Jumlah", group("Sampel QC")).matches(":disabled")).toBe(false);
    expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull();
    expect(button(SAVE).disabled).toBe(true);
    expect(button("Tutup").disabled).toBe(false);
    expect(decideFinalMock).toHaveBeenCalledTimes(1);
  });

  // FE1-02: the batch write raises no lot version, so the refusal holds only for the read that it refused (api.md).
  it("after a 422 the next reads decide at the same lot version: no batch keeps the Alert, B-2412 opens the save, and the entries stay", async () => {
    const { update } = await openFinal(one({ supplier_batch: "B-2411" }));
    fill("Sampel QC", "8", "Uji segel");
    decideFinalMock.mockRejectedValueOnce(new ApiClientError(422, "Batch supplier belum diisi", { code: "QC_SUPPLIER_BATCH_REQUIRED" }));
    click(SAVE);
    await waitFor(() => expect(alertText()).toContain(BATCH_ALERT));

    update(one({ supplier_batch: null }));
    await waitFor(() => expect(alertText()).toContain(BATCH_ALERT));
    expect(button(SAVE).disabled).toBe(true);

    update(one({ supplier_batch: "B-2412" }));
    await waitFor(() => expect(button(SAVE).disabled).toBe(false));
    expect(screen.queryByText(BATCH_ALERT)).toBeNull();
    expect(field("Jumlah", group("Sampel QC")).value).toBe("8");
    click(SAVE);
    await waitFor(() => expect(decideFinalMock).toHaveBeenCalledTimes(2));
    expect(sent(1)).toMatchObject({ lot_slug: "lot-0012", expected_lot_version: 3, samples: [{ purpose: "SAMPLING", qty: 8 }] });
  });

  it("FS10 a reopen after a sure refusal sends a new key with the same body", async () => {
    const { update } = await openFinal(one({ supplier_batch: "B-2411" }));
    decideFinalMock.mockRejectedValueOnce(new ApiClientError(422, "Batch supplier belum diisi", { code: "QC_SUPPLIER_BATCH_REQUIRED" }));
    click(SAVE);
    await waitFor(() => expect(alertText()).toContain(BATCH_ALERT));

    update(one({ supplier_batch: "B-2411" }), false);
    update(one({ supplier_batch: "B-2411" }), true);
    await waitFor(() => expect(button(SAVE).disabled).toBe(false));
    click(SAVE);
    await waitFor(() => expect(decideFinalMock).toHaveBeenCalledTimes(2));
    const [first, second] = decideFinalMock.mock.calls.map(([, body]) => body);
    expect({ ...second, idempotency_key: undefined }).toEqual({ ...first, idempotency_key: undefined });
    expect(second.idempotency_key).not.toBe(first.idempotency_key);
  });
});

describe("refused and lost saves", () => {
  it("an archived destination shows its message, and the entries stay", async () => {
    await openFinal(one());
    fill("Sampel QC", "8", "Uji segel");
    decideFinalMock.mockRejectedValueOnce(new ApiClientError(409, "Gudang tujuan sudah diarsipkan", { code: "WAREHOUSE_ARCHIVED" }));
    click(SAVE);
    expect(await screen.findByText("Gudang tujuan sudah diarsipkan")).toBeTruthy();
    expect(field("Jumlah", group("Sampel QC")).value).toBe("8");
  });

  it("a sample that the server refuses shows at the line that QC typed", async () => {
    await openFinal(one());
    click("Tambah Pengambilan");
    fill("Pengambilan 2", "5", "Uji aroma", "Prodev");
    decideFinalMock.mockRejectedValueOnce(new ApiClientError(422, "Invalid", { code: "VALIDATION_ERROR", details: [{ path: ["samples", 0, "qty"], message: "Jumlah tidak cocok" }] }));
    click(SAVE);
    expect(await group("Pengambilan 2").findByText("Jumlah tidak cocok")).toBeTruthy();
  });

  it("a lost answer locks the form, survives a close, and 'Kirim Ulang' sends the same body and key (DS-M07)", async () => {
    const { onOpenChange, update } = await openFinal(one());
    fill("Sampel QC", "8", "Uji segel");
    decideFinalMock.mockRejectedValueOnce(new TypeError("Lost"));
    click(SAVE);
    expect(await screen.findByText("Status penyimpanan belum pasti")).toBeTruthy();
    expect(field("Jumlah", group("Sampel QC")).matches(":disabled")).toBe(true);
    update(one(), false);
    update(one());
    await waitFor(() => expect(field("Jumlah", group("Sampel QC")).value).toBe("8"));
    fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(sent(1)).toEqual(sent(0));
  });
});

// special-test BR17, BR26, BR28 (ui.md → Keputusan Akhir dialog): lot L1 of 1.000 Pcs received and counted. "Uji Khusus AQL 1,0" gives n 13, Ac 0 / Re 1.
describe("Keputusan Akhir after special tests (special-test BR17, BR26)", () => {
  const ujiKhusus = { ...planFields, standard: { slug: "uji-khusus", version_number: 3, document_code: "STD", revision: "01", name: "Uji Khusus AQL 1,0" },
    level: "S2", cell_sample_size: 13, cell_ac: 0, sample_size: 13, ac: 0, re: 1, was_default: true, chosen_reason: null };
  // An answer that still carries the old flag and its Goods Issue (H06): the issue of the test still counts.
  const oldFlag = { destructive: true, issue: { slug: "iss-13", issue_number: "QCG-202612-00013", qty: 13, status: "POSTED" } };
  const test = (defect_qty: number, stored = {}) => ({ position: 1, name: "Uji Bocor", sampling_plan: ujiKhusus, defect_qty, recommendation: "HOLD", ...stored });
  /** A Release of visual baris issue 3 and one special test, with its own baris issue. */
  const releasedL1 = (specialIssue: number, stored = {}) => incomingWith([wireLot("lot-0012", {
    version: 3, accepted_qty: 1000, hold_qty: 1000, sampling_plan: planFields, quality_status: null,
    decisions: [wireDecision("qcd-1", {
      result: "RELEASED", sample_defect_qty: 3, recommendation: "HOLD", deviation_reason: "Disetujui pembeli", sampling_plan: planFields,
      defects: [wireDefect(1, 3, "Tutup retak"), { ...wireDefect(2, specialIssue, "Bocor di segel"), special_test_position: 1 }], special_tests: [test(specialIssue, stored)],
    })],
  })]);

  it("AC30 a special test adds its 2 issues: Issue Kualitas is 5", async () => {
    await openFinal(releasedL1(2));
    expect(card()).toEqual({ Good: "995 Pcs", "Issue kuantitas": "0 Pcs", "Issue kualitas": "5 Pcs" });
    expect(screen.getByText("Total Good 995 Pcs · Total Issue 5 Pcs")).toBeTruthy();
  });

  it.each([["a stored test", {}], ["an answer with the old flag", oldFlag]])("AC47 AC53 %s of 13 with 1 issue: Issue Kualitas 4, Good 996; the 12 units that the test destroyed are a sample, so Total Good is 984", async (_, stored) => {
    await openFinal(releasedL1(1, stored));
    expect(card()).toEqual({ Good: "996 Pcs", "Issue kuantitas": "0 Pcs", "Issue kualitas": "4 Pcs" });
    expect(screen.getByText("Total Good 996 Pcs · Total Issue 4 Pcs")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/uji khusus/i);
    const samples = within(screen.getByRole("region", { name: "Pengambilan barang" })).getAllByRole("group").map((entry) => entry.getAttribute("aria-label"));
    expect(samples).toEqual(["Sampel QC"]);
    fill("Sampel QC", "12", "Rusak saat uji bocor");
    expect(screen.getByText("Total Good 984 Pcs · Total Issue 16 Pcs")).toBeTruthy();
    expect(screen.getByText("984 Pcs dikirim ke Gudang RM")).toBeTruthy();
    click(SAVE);
    await waitFor(() => expect(sent()).toEqual({
      expected_version: 3, lot_slug: "lot-0012", expected_lot_version: 3, idempotency_key: expect.any(String), destination_warehouse_slug: "wh-rm",
      samples: [{ purpose: "SAMPLING", recipient_name: "QC", qty: 12, purpose_detail: "Rusak saat uji bocor" }],
    }));
  });
});
