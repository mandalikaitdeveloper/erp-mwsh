/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";

const { decideMock } = vi.hoisted(() => ({ decideMock: vi.fn() }));
// jsdom has no IndexedDB. These cases keep no entries on the device; incoming-lot-drafts.test.tsx covers a restored draft.
vi.mock("@/lib/draft-store", () => ({
  readDraft: async () => ({ available: true, value: null }),
  writeDraft: async () => true,
  removeDraft: async () => true,
}));
vi.mock("@/features/qc/incoming/incoming.service", () => ({ detail: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming-decision.service", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/incoming-decision.service")>(), decide: decideMock,
}));

import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { ApiClientError } from "@/lib/api";
import { useIncomingDecide } from "@/features/qc/incoming/use.incoming-decide";
import { useIncomingDecisionForm } from "@/features/qc/incoming/use.incoming-decision-form";
import type { DecisionRecovery } from "@/features/qc/incoming/use.incoming-decision-recovery";
import { incomingWith, planFields, wireBaFile, wireHold, wireLot } from "./decision.fixtures";
import { RELEASE_GRANTS } from "./decision.render";
import { signedIn } from "./render-incoming-hook";

/** The page reload of the recovery: `onRefused` and `reload`. */
const reload = vi.fn(async () => true);
/** A lot counted and held by the quality check, with its signed BA (final-decision AC59). */
const held = (lot: Record<string, unknown> = {}, fields: Record<string, unknown> = {}) => incomingWith([wireLot("lot-0012", {
  version: 3, quality_status: "HOLD", decisions: [wireHold([wireBaFile()])], sampling_plan: planFields, ...lot,
})], fields);
const item = (call = 0) => decideMock.mock.calls[call]![1].decision_items[0];
const BATCH_REFUSAL = "Batch supplier belum diisi: isi batch supplier LOT-0012 lewat Ubah Terima Fisik sebelum keputusan akhir.";

/** "Tindak Lanjut Hold" with the attempt slot of the page around it. `readAt`: the time of the successful detail read. */
function useHoldFollowUp(incoming: ResponseQCIncomingDTO, readAt: number) {
  const { command, saved } = useIncomingDecide(incoming.slug);
  const recovery: DecisionRecovery = {
    command, saved, planChanged: false, detailRead: "ready", readAt, onPlanChanged: reload, onRefused: reload, onAccept: () => {}, reload,
  };
  return useIncomingDecisionForm({ incoming, recovery, canChoose: false, draft: null, onDraft: () => {}, initialLot: undefined, onClose: () => {}, onFinal: () => {} });
}
function mount(incoming: ResponseQCIncomingDTO) {
  const { wrapper } = signedIn(RELEASE_GRANTS);
  return renderHook(({ shown, readAt }: { shown: ResponseQCIncomingDTO; readAt: number }) => useHoldFollowUp(shown, readAt), { wrapper, initialProps: { shown: incoming, readAt: 1 } });
}
type Mounted = ReturnType<typeof mount>["result"];
const choose = (result: Mounted, choice: "RELEASED" | "REJECT_LOT", reason?: string) => act(() => {
  result.current.form.setValue("result", choice);
  if (reason) result.current.form.setValue("deviation_reason", reason);
});
const save = (result: Mounted) => act(async () => { await result.current.save("close"); });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("the batch gate of Tolak seluruh lot (final-decision BR43, ui.md → Batch gate)", () => {
  it("AC59 a held lot without a batch sends no REJECT_LOT, and its Release is still sent", async () => {
    decideMock.mockResolvedValue({ ...held({ hold_qty: 0 }), version: 4 });
    const { result } = mount(held({ supplier_batch: null }));
    expect(result.current.batchMissing).toBe(true);

    choose(result, "REJECT_LOT");
    expect(result.current.rejectBlocked).toBe(true);
    await save(result);
    expect(decideMock).not.toHaveBeenCalled();

    choose(result, "RELEASED", "Disetujui pembeli");
    expect(result.current.rejectBlocked).toBe(false);
    await save(result);
    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(1));
    expect(item()).toMatchObject({ lot_slug: "lot-0012", expected_lot_version: 3, result: "RELEASED", deviation_reason: "Disetujui pembeli" });
  });

  it("AC59 with the batch B-2412 the same REJECT_LOT is sent", async () => {
    decideMock.mockResolvedValue({ ...held({ hold_qty: 0 }), version: 4 });
    const { result } = mount(held({ supplier_batch: "B-2412" }));
    expect(result.current.batchMissing).toBe(false);

    choose(result, "REJECT_LOT");
    await save(result);

    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(1));
    expect(item()).toEqual({ lot_slug: "lot-0012", expected_lot_version: 3, result: "REJECT_LOT" });
  });

  it("a held rest that cannot be rejected whole has no batch gate (lot-inspection AC66)", () => {
    const { result } = mount(held({ supplier_batch: null, good_qty: 600, hold_qty: 400 }));
    expect(result.current.batchMissing).toBe(false);
  });

  it("a server 422 QC_SUPPLIER_BATCH_REQUIRED keeps the entries, reloads the detail, and gates the refused lot version", async () => {
    decideMock.mockRejectedValueOnce(new ApiClientError(422, BATCH_REFUSAL, { code: "QC_SUPPLIER_BATCH_REQUIRED" }));
    const { result, rerender } = mount(held({ supplier_batch: "B-2411" }));
    choose(result, "REJECT_LOT", "Supplier ganti barang");
    await save(result);

    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(result.current.batchMissing).toBe(true);
    expect(result.current.rejectBlocked).toBe(true);
    // A sure refusal (N11): nothing is uncertain, and no message replaces the Alert.
    expect(result.current.uncertain).toBe(false);
    expect(result.current.form.formState.errors.root).toBeUndefined();
    expect(result.current.form.getValues()).toMatchObject({ result: "REJECT_LOT", deviation_reason: "Supplier ganti barang" });
    await save(result);
    expect(decideMock).toHaveBeenCalledTimes(1);

    // The reload shows the batch on a new lot version: the gate opens, and the same entries are sent.
    decideMock.mockResolvedValue({ ...held({ hold_qty: 0 }), version: 6 });
    rerender({ shown: held({ supplier_batch: "B-2412", version: 4 }, { version: 5 }), readAt: 2 });
    expect(result.current.batchMissing).toBe(false);
    await save(result);
    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(2));
    expect(item(1)).toMatchObject({ lot_slug: "lot-0012", expected_lot_version: 4, result: "REJECT_LOT" });
  });

  // FE1-02: the batch write raises no lot version (api.md), so the refusal holds only for the read that it refused.
  it("after a 422 the reads decide at the same lot version: a failed read keeps the gate, no batch keeps it, B-2412 opens it", async () => {
    decideMock.mockRejectedValueOnce(new ApiClientError(422, BATCH_REFUSAL, { code: "QC_SUPPLIER_BATCH_REQUIRED" }));
    const { result, rerender } = mount(held({ supplier_batch: "B-2411" }));
    choose(result, "REJECT_LOT", "Supplier ganti barang");
    await save(result);
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));

    // The reload failed: the page shows the read that was refused.
    rerender({ shown: held({ supplier_batch: "B-2411" }), readAt: 1 });
    expect(result.current.rejectBlocked).toBe(true);
    rerender({ shown: held({ supplier_batch: null }), readAt: 2 });
    expect(result.current.rejectBlocked).toBe(true);
    rerender({ shown: held({ supplier_batch: "B-2412" }), readAt: 3 });
    expect(result.current.batchMissing).toBe(false);
    expect(result.current.rejectBlocked).toBe(false);
    expect(result.current.form.getValues()).toMatchObject({ result: "REJECT_LOT", deviation_reason: "Supplier ganti barang" });

    decideMock.mockResolvedValue({ ...held({ hold_qty: 0 }), version: 4 });
    await save(result);
    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(2));
    expect(item(1)).toMatchObject({ lot_slug: "lot-0012", expected_lot_version: 3, result: "REJECT_LOT" });
  });
});
