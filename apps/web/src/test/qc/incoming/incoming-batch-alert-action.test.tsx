/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { Provider } from "jotai";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";

// jsdom has no IndexedDB, so a map stands in for the browser storage.
const drafts = new Map<string, object>();
const storage = { on: true };
vi.mock("@/lib/draft-store", () => ({
  readDraft: async (key: string, parse: (value: unknown) => object | null) =>
    storage.on ? { available: true, value: drafts.has(key) ? parse(structuredClone(drafts.get(key))) : null } : { available: false, value: null },
  writeDraft: async (key: string, value: object) => { if (storage.on) drafts.set(key, structuredClone(value)); return storage.on; },
  removeDraft: async (key: string) => { drafts.delete(key); return storage.on; },
}));
vi.mock("@tanstack/react-router", async (original) => ({ ...await original<typeof import("@tanstack/react-router")>(),
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>, useNavigate: () => vi.fn(), useBlocker: () => ({ status: "idle" }),
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));

import * as service from "@/features/qc/incoming/incoming.service";
import { IncomingDetailPage } from "@/features/qc/incoming/components/incoming-detail";
import { SupplierBatchAlert } from "@/features/qc/incoming/components/supplier-batch-alert";
import type { IncomingWorkSearch } from "@/features/qc/incoming/incoming-work-search";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { draftRead } from "../draft-read";
import { setupQueryClient } from "../qc.render";
import { incomingWith, planFields, wireBaFile, wireDecision, wireHold, wireLot } from "./decision.fixtures";

const RELEASE = ["qc:incoming:read", "qc:incoming:decide", "qc:incoming:release", "qc:issue:write", "qc:category:local:read"];
const RECEIVE = ["qc:incoming:receive", "purchase:po:local:receive"];
const EDIT = "Ubah Terima Fisik";
const releasedLot = () => incomingWith([wireLot("lot-0012", { supplier_batch: null, sampling_plan: planFields,
  decisions: [wireDecision("qcd-1", { result: "RELEASED", good_qty: 0, reject_qty: 0, sample_defect_qty: 0 })] })]);
const heldLot = () => incomingWith([wireLot("lot-0012", { supplier_batch: null, version: 3, quality_status: "HOLD",
  decisions: [wireHold([wireBaFile()])], sampling_plan: planFields })]);

async function openPage(incoming: ResponseQCIncomingDTO, grants: string[], work?: IncomingWorkSearch) {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.spyOn(service, "detail").mockResolvedValue(incoming);
  const { wrapper } = setupQueryClient();
  render(<Provider store={signInWith(grants)}><IncomingDetailPage slug={incoming.slug} work={work} /></Provider>, { wrapper });
}
async function openFinalPage(grants: string[]) {
  await openPage(releasedLot(), grants, { lot: "lot-0012", step: "final" });
  await screen.findByRole("dialog", { name: "Keputusan Akhir" });
  await draftRead();
}
const batchAlert = () => within(screen.getAllByRole("alert").find((shown) => shown.textContent?.includes("Batch supplier belum diisi"))!);
const sampleQty = () => within(screen.getByRole("group", { name: "Sampel QC" })).getByRole<HTMLInputElement>("textbox", { name: "Jumlah" });

beforeEach(() => { storage.on = true; drafts.clear(); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("the batch Alert opens Ubah Terima Fisik (final-decision BR43, BR46, ui.md → Batch gate)", () => {
  it("Keputusan Akhir: the button closes the dialog and opens Ubah Terima Fisik; the entries are there at the next open", async () => {
    await openFinalPage([...RELEASE, ...RECEIVE]);
    expect(batchAlert().queryByRole("button", { name: "Muat Ulang" })).toBeNull();
    fireEvent.change(sampleQty(), { target: { value: "8" } });
    fireEvent.click(batchAlert().getByRole("button", { name: EDIT }));

    const dialog = await screen.findByRole("dialog", { name: EDIT });
    expect(within(dialog).getAllByText(/LOT-0012/).length).toBeGreaterThan(0);
    expect(screen.queryByRole("dialog", { name: "Keputusan Akhir" })).toBeNull();
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));

    fireEvent.click(within(dialog).getAllByRole("button", { name: /^(Batal|Tutup)$/ })[0]!);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getAllByRole("button", { name: "Keputusan Akhir" })[0]!);
    await waitFor(() => expect(sampleQty().value).toBe("8"));
  });

  it("BR21 entries that the device does not keep ask first; Buang then opens Ubah Terima Fisik", async () => {
    storage.on = false;
    await openFinalPage([...RELEASE, ...RECEIVE]);
    fireEvent.change(sampleQty(), { target: { value: "8" } });
    fireEvent.click(batchAlert().getByRole("button", { name: EDIT }));
    fireEvent.click(await screen.findByRole("button", { name: "Buang" }));
    expect(await screen.findByRole("dialog", { name: EDIT })).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "Keputusan Akhir" })).toBeNull();
  });

  it("Tindak Lanjut Hold: the button closes the dialog and opens Ubah Terima Fisik", async () => {
    await openPage(heldLot(), [...RELEASE, ...RECEIVE], { lot: "lot-0012", step: "quality" });
    await screen.findByRole("dialog", { name: "Tindak Lanjut Hold" });
    await draftRead();
    fireEvent.click(batchAlert().getByRole("button", { name: EDIT }));
    expect(await screen.findByRole("dialog", { name: EDIT })).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "Tindak Lanjut Hold" })).toBeNull();
  });

  it("BR46 without the receive keys the Alert keeps Muat Ulang only", async () => {
    await openFinalPage(RELEASE);
    expect(batchAlert().queryByRole("button", { name: EDIT })).toBeNull();
    const reads = vi.mocked(service.detail).mock.calls.length;
    fireEvent.click(batchAlert().getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect(service.detail).toHaveBeenCalledTimes(reads + 1));
  });

  it("a failed read shows Muat Ulang beside the button", () => {
    const buttons = () => within(screen.getByRole("alert")).getAllByRole("button").map((button) => button.textContent);
    const alert = (readFailed: boolean) => <SupplierBatchAlert alertRef={null} lotCode="LOT-0012" onReload={async () => true} onEditBatch={() => {}} readFailed={readFailed} />;
    const { rerender } = render(alert(false));
    expect(buttons()).toEqual([EDIT]);
    rerender(alert(true));
    expect(buttons()).toEqual(["Muat Ulang", EDIT]);
  });
});
