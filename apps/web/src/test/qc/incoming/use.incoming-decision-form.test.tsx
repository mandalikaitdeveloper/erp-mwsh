/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";

const { decideMock, samplingPlansMock, readDraftMock } = vi.hoisted(() => ({ decideMock: vi.fn(), samplingPlansMock: vi.fn(), readDraftMock: vi.fn() }));
// jsdom has no IndexedDB. Only the cases of a restored draft keep entries; incoming-lot-drafts.test.tsx covers the rest.
vi.mock("@/lib/draft-store", () => ({
  readDraft: async (_key: string, parse: (value: unknown) => object | null) => {
    // A promise of the mock is a read that ends later.
    const stored: unknown = await readDraftMock();
    return { available: true, value: stored ? parse(stored) : null };
  },
  writeDraft: async () => true,
  removeDraft: async () => true,
}));
vi.mock("@/features/qc/incoming/incoming.service", () => ({ detail: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming-decision.service", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/incoming-decision.service")>(), decide: decideMock, samplingPlans: samplingPlansMock,
}));

import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { useIncomingDecide } from "@/features/qc/incoming/use.incoming-decide";
import { useIncomingDecisionForm } from "@/features/qc/incoming/use.incoming-decision-form";
import type { DecisionRecovery } from "@/features/qc/incoming/use.incoming-decision-recovery";
import { blankSpecialTest, type SpecialTestLine } from "@/features/qc/incoming/incoming-decision-forms";
import { draftRead } from "../draft-read";
import { incomingWith, livePlan, planFields, wireBaFile, wireDecision, wireHold, wireLot } from "./decision.fixtures";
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
async function mount(incoming: ResponseQCIncomingDTO) {
  const { wrapper } = signedIn(RELEASE_GRANTS);
  const view = renderHook(({ shown, readAt }: { shown: ResponseQCIncomingDTO; readAt: number }) => useHoldFollowUp(shown, readAt), { wrapper, initialProps: { shown: incoming, readAt: 1 } });
  await draftRead();
  return view;
}
type Mounted = Awaited<ReturnType<typeof mount>>["result"];
const choose = (result: Mounted, choice: "RELEASED" | "REJECT_LOT", reason?: string) => act(() => {
  result.current.form.setValue("result", choice);
  if (reason) result.current.form.setValue("deviation_reason", reason);
});
const save = (result: Mounted) => act(async () => { await result.current.save(); });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("the batch gate of Tolak seluruh lot (final-decision BR43, ui.md → Batch gate)", () => {
  it("AC59 a held lot without a batch sends no REJECT_LOT, and its Release is still sent", async () => {
    decideMock.mockResolvedValue({ ...held({ hold_qty: 0 }), version: 4 });
    const { result } = await mount(held({ supplier_batch: null }));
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
    const { result } = await mount(held({ supplier_batch: "B-2412" }));
    expect(result.current.batchMissing).toBe(false);

    choose(result, "REJECT_LOT");
    await save(result);

    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(1));
    expect(item()).toEqual({ lot_slug: "lot-0012", expected_lot_version: 3, result: "REJECT_LOT" });
  });

  it("a held rest that cannot be rejected whole has no batch gate (lot-inspection AC66)", async () => {
    const { result } = await mount(held({ supplier_batch: null, good_qty: 600, hold_qty: 400 }));
    expect(result.current.batchMissing).toBe(false);
  });

  it("a server 422 QC_SUPPLIER_BATCH_REQUIRED keeps the entries, reloads the detail, and gates the refused lot version", async () => {
    decideMock.mockRejectedValueOnce(new ApiClientError(422, BATCH_REFUSAL, { code: "QC_SUPPLIER_BATCH_REQUIRED" }));
    const { result, rerender } = await mount(held({ supplier_batch: "B-2411" }));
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
    const { result, rerender } = await mount(held({ supplier_batch: "B-2411" }));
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

// ─── Full inspection (docs/modules/qc/full-inspection) ───────────────────────────────────────────────────────────────
const order = { at_check: true, reason: null, created_by: "qc@example.com", created_at: "2026-12-16T03:00:00.000Z" };
const ordered = (lot: Record<string, unknown> = {}, fields: Record<string, unknown> = {}) =>
  held({ decisions: [{ ...wireHold([wireBaFile()]), full_inspection: order }], ...lot }, fields);

describe("full-inspection: the result of Sortir 100%", () => {
  const type = (result: Mounted, values: { checked_qty?: string; total_reject_qty?: string; deviation_reason?: string }) => act(() => {
    for (const [field, value] of Object.entries(values)) result.current.form.setValue(field as "checked_qty", value);
  });

  it("AC7, AC9 sends the sort result once with checked_qty, no plan, and no reason", async () => {
    decideMock.mockResolvedValue({ ...held({ hold_qty: 0 }), version: 4 });
    const { result } = await mount(ordered());
    expect(result.current.context?.full_sort.order).toMatchObject({ at_check: true });
    expect(result.current.values).toMatchObject({ checked_qty: "", total_reject_qty: "" });

    type(result, { checked_qty: "990", total_reject_qty: "0" });
    await save(result);
    expect(decideMock).not.toHaveBeenCalled();
    expect(result.current.form.formState.errors.checked_qty?.message).toBe("Jumlah diperiksa harus 991");

    type(result, { checked_qty: "991" });
    await save(result);
    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(1));
    expect(item()).toEqual({ lot_slug: "lot-0012", expected_lot_version: 3, result: "RELEASED", checked_qty: 991, total_reject_qty: 0 });
  });

  it("BR10 Putuskan tanpa hasil opens the Release of today, and Mulai dari awal goes back to the result", async () => {
    decideMock.mockResolvedValue({ ...held({ hold_qty: 0 }), version: 4 });
    const { result } = await mount(ordered());
    act(() => result.current.decideWithoutResult());
    expect(result.current.values).toMatchObject({ without_result: true, total_reject_qty: "0", result: "" });
    act(() => result.current.restart());
    expect(result.current.values).toMatchObject({ without_result: false, total_reject_qty: "" });

    act(() => result.current.decideWithoutResult());
    choose(result, "RELEASED", "Dipakai segera");
    await save(result);
    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(1));
    expect(item()).toEqual({ lot_slug: "lot-0012", expected_lot_version: 3, result: "RELEASED", total_reject_qty: 0, deviation_reason: "Dipakai segera" });
  });

  it("the batch gate of Tolak seluruh lot shows only while Kepala QC decides without the result", async () => {
    const { result } = await mount(ordered({ supplier_batch: null }));
    expect(result.current.batchMissing).toBe(false);
    act(() => result.current.decideWithoutResult());
    expect(result.current.batchMissing).toBe(true);
  });

  it("a move while the dialog is open turns the follow-up into the result: the 0 of the Release is not an entry of QC", async () => {
    const { result, rerender } = await mount(held());
    expect(result.current.values.total_reject_qty).toBe("0");
    rerender({ shown: ordered({ version: 4 }, { version: 5 }), readAt: 2 });
    expect(result.current.context?.full_sort.order).not.toBeNull();
    expect(result.current.values.total_reject_qty).toBe("");
    expect(result.current.warning).toBe(false);
  });

  it("FS12 a move behind an unknown Release: the sent 0 stays while the save is uncertain, and goes away when a refusal unlocks the form", async () => {
    decideMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch")))
      .mockRejectedValueOnce(new ApiClientError(409, "Data berubah", { code: "STALE_VERSION" }));
    const { result, rerender } = await mount(held());
    choose(result, "RELEASED", "Disetujui pembeli");
    await save(result);
    await waitFor(() => expect(result.current.uncertain).toBe(true));
    rerender({ shown: ordered({ version: 4 }, { version: 5 }), readAt: 2 });
    expect(result.current.values.total_reject_qty).toBe("0");

    await act(async () => { await result.current.resend(); });
    await waitFor(() => expect(result.current.uncertain).toBe(false));
    expect(decideMock).toHaveBeenCalledTimes(2);
    expect(item(1)).toEqual(item(0));
    expect(result.current.values.total_reject_qty).toBe("");
    // QC typed only the checked quantity: no sort result with an issue of 0 goes out.
    type(result, { checked_qty: "991" });
    await save(result);
    expect(decideMock).toHaveBeenCalledTimes(2);
  });

  it("entries of the HOLD from before the move restore without that 0; typed numbers of a result stay", async () => {
    const { values: before } = (await mount(held())).result.current;
    cleanup();
    readDraftMock.mockReturnValueOnce({ ...before, result: "RELEASED", deviation_reason: "Dipakai segera" });
    const { result } = await mount(ordered());
    await waitFor(() => expect(result.current.kept).toBe(true));
    // FE-r2 F4: nothing of the Release is an entry of the result, so nothing says that it came back.
    expect(result.current.restored).toBe(false);
    expect(result.current.values).toMatchObject({ total_reject_qty: "", checked_qty: "", result: "", deviation_reason: "" });
    cleanup();
    const { values: ofResult } = (await mount(ordered())).result.current;
    cleanup();
    readDraftMock.mockReturnValueOnce({ ...ofResult, checked_qty: "991", total_reject_qty: "0" });
    const typed = (await mount(ordered())).result;
    await waitFor(() => expect(typed.current.restored).toBe(true));
    expect(typed.current.values).toMatchObject({ total_reject_qty: "0", checked_qty: "991" });
  });

  it("AC13 a restored Cek 2 of the HOLD is the sort result after the move, and it follows the lot", async () => {
    const { result: earlier } = await mount(held());
    act(() => earlier.current.startRecheck());
    const kept = { ...earlier.current.values, recheck_reason: "Diganti supplier" };
    expect(kept.recheck).toBe(true);
    cleanup();
    readDraftMock.mockReturnValueOnce(kept);
    const { result, rerender } = await mount(ordered());
    await waitFor(() => expect(result.current.kept).toBe(true));
    // FE-r2 F4: a sort takes nothing of the sample of Cek 2, so nothing says that it came back.
    expect(result.current.restored).toBe(false);
    expect(result.current.values).toMatchObject({ recheck: false, recheck_reason: "", total_reject_qty: "" });
    expect(result.current.context).toMatchObject({ stage: "HOLD", replaces_hold: false });
    // A new BA file raises the lot version: the result keeps its entries without a question.
    rerender({ shown: ordered({ version: 4 }, { version: 5 }), readAt: 2 });
    expect(result.current.warning).toBe(false);
  });
});

// ─── Special test (Uji Khusus): the plans of the cards, the draft, and the save (docs/modules/qc/special-test) ────────
const SPECIAL_KEY = "b".repeat(64);
const specialPlan = {
  ...livePlan, standard: { slug: "uji-khusus", version_number: 3, document_code: "STD", revision: "01", name: "Uji Khusus AQL 1,0", is_special_default: true },
  level: "S2", cell_sample_size: 13, cell_ac: 0, sample_size: 13, ac: 0, re: 1, plan_key: SPECIAL_KEY,
};
/** The plan of the version `slug` for lot-0012, as one purpose reads it: the SPECIAL key differs from the VISUAL key. */
const planOf = (slug: string, purpose: "VISUAL" | "SPECIAL") => ({
  ...specialPlan, standard: { ...specialPlan.standard, slug, name: slug, is_special_default: false },
  sample_size: purpose === "SPECIAL" ? 20 : 125, plan_key: (purpose === "SPECIAL" ? "5" : "6").repeat(64),
});
const readOf = (slug: string, purpose: "VISUAL" | "SPECIAL" = "VISUAL") =>
  ({ standard: { slug, version_number: 4, name: slug }, lots: [{ lot_slug: "lot-0012", sampling_plan: planOf(slug, purpose) }] });
const card = (fields: Partial<SpecialTestLine> = {}): SpecialTestLine => ({ ...blankSpecialTest(), name: "Uji Bocor", total_issue_qty: "0", ...fields });
/** A counted lot in Gudang QC that waits for its first check. */
const waiting = (lot: Record<string, unknown> = {}) =>
  incomingWith([wireLot("lot-0012", { special_plan: specialPlan, special_test_blockers: [], special_sample_qty: 0, ...lot })]);

const onDraft = vi.fn();
function useFirstCheck(incoming: ResponseQCIncomingDTO) {
  const { command, saved } = useIncomingDecide(incoming.slug);
  const recovery: DecisionRecovery = {
    command, saved, planChanged: false, detailRead: "ready", readAt: 1, onPlanChanged: reload, onRefused: reload, onAccept: () => {}, reload,
  };
  return useIncomingDecisionForm({ incoming, recovery, canChoose: true, draft: null, onDraft, initialLot: undefined, onClose: () => {}, onFinal: () => {} });
}
async function mountFirst(incoming: ResponseQCIncomingDTO) {
  const { wrapper } = signedIn([...RELEASE_GRANTS, "qc:incoming:sampling-choose"]);
  const view = renderHook(() => useFirstCheck(incoming), { wrapper });
  await draftRead();
  return view;
}
type First = Awaited<ReturnType<typeof mountFirst>>["result"];
const enter = (result: First, values: { has_special_tests?: boolean; special_tests?: SpecialTestLine[]; total_reject_qty?: string }) => act(() => {
  for (const [field, value] of Object.entries(values)) result.current.form.setValue(field as "special_tests", value as SpecialTestLine[]);
});
const pick = (result: First, index: number, slug: string) => act(async () => { await result.current.special.choose(index, slug); });

// The entries belong to one stage (check, follow-up, or result) and to one HOLD (lot-entry-origin.ts).
describe("full-inspection FE-r1: the entries follow the stage and the HOLD of the lot", () => {
  const CHOOSER = [...RELEASE_GRANTS, "qc:incoming:sampling-choose"];
  /** The dialog of a user who can choose the sampling version. */
  function useChooser(incoming: ResponseQCIncomingDTO, readAt: number) {
    const { command, saved } = useIncomingDecide(incoming.slug);
    const recovery: DecisionRecovery = {
      command, saved, planChanged: false, detailRead: "ready", readAt, onPlanChanged: reload, onRefused: reload, onAccept: () => {}, reload,
    };
    return useIncomingDecisionForm({ incoming, recovery, canChoose: true, draft: null, onDraft, initialLot: undefined, onClose: () => {}, onFinal: () => {} });
  }
  const mountChooser = (incoming: ResponseQCIncomingDTO) => renderHook(({ shown, readAt }: { shown: ResponseQCIncomingDTO; readAt: number }) => useChooser(shown, readAt),
    { wrapper: signedIn(CHOOSER).wrapper, initialProps: { shown: incoming, readAt: 1 } });
  const set = (result: Mounted, values: Partial<Mounted["current"]["values"]>) => act(() => {
    for (const [name, value] of Object.entries(values)) result.current.form.setValue(name as "notes", value as string);
  });
  const recheckable = () => held({ sampling_plan: livePlan });
  const moved = () => ordered({ sampling_plan: livePlan, version: 4 }, { version: 5 });
  const RESULT_START = { checked_qty: "", total_reject_qty: "", defects: [], standard: "", standard_reason: "" };
  const sortedGood = { lot_slug: "lot-0012", expected_lot_version: 4, result: "RELEASED", checked_qty: 991, total_reject_qty: 0 };
  /** The entries of an earlier visit on `incoming`. */
  const visit = async (incoming: ResponseQCIncomingDTO, enterValues: (result: Mounted) => void) => {
    const { result } = await mount(incoming);
    enterValues(result);
    const { values } = result.current;
    cleanup();
    return values;
  };
  const restore = async (values: object, incoming: ResponseQCIncomingDTO) => {
    readDraftMock.mockReturnValueOnce(values);
    const view = await mount(incoming);
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    return view;
  };

  it.each(["in the open dialog", "in a draft"])("F3 Cek 2 with 9 copied issues %s gives an empty sort result: 991 alone is refused, 991 with 0 is 991 GOOD", async (where) => {
    decideMock.mockResolvedValue({ ...held({ hold_qty: 0 }), version: 6 });
    const started = (result: Mounted) => act(() => result.current.startRecheck());
    let result: Mounted;
    if (where === "in a draft") {
      const kept = await visit(recheckable(), started);
      expect(kept).toMatchObject({ recheck: true, total_reject_qty: "9", defects: [{ defect_qty: "9" }] });
      ({ result } = await restore(kept, moved()));
    } else {
      const view = await mount(recheckable());
      ({ result } = view);
      started(result);
      expect(result.current.values).toMatchObject({ total_reject_qty: "9", defects: [{ defect_qty: "9" }] });
      view.rerender({ shown: moved(), readAt: 2 });
    }
    expect(result.current.values).toMatchObject(RESULT_START);

    set(result, { checked_qty: "991" });
    await save(result);
    expect(decideMock).not.toHaveBeenCalled();
    expect(result.current.form.formState.errors.total_reject_qty?.message).toBe("Total issue wajib diisi");
    set(result, { total_reject_qty: "0" });
    await save(result);
    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(1));
    expect(item()).toEqual(sortedGood);
  });

  it("F13 a typed 0 of a sort result returns, also before the checked quantity is typed", async () => {
    const kept = await visit(ordered(), (result) => set(result, { total_reject_qty: "0" }));
    const { result } = await restore(kept, ordered());
    expect(result.current.restored).toBe(true);
    expect(result.current.values).toMatchObject({ total_reject_qty: "0", checked_qty: "" });
  });

  it("F2 a draft of a first check never fills the follow-up of a HOLD", async () => {
    const kept = await visit(waiting(), (result) => set(result, { total_reject_qty: "3", result: "HOLD", deviation_reason: "Lecet", notes: "Cek pagi" }));
    const { result } = await restore(kept, held());
    expect(result.current.context?.stage).toBe("HOLD");
    expect(result.current.restored).toBe(false);
    expect(result.current.values).toMatchObject({ total_reject_qty: "0", result: "", deviation_reason: "", notes: "" });
  });

  const otherHold = () => held({ version: 4, decisions: [{ ...wireHold([]), reversed: true }, { ...wireHold([]), slug: "qcd-9", ba_number: "BAH-9" }] }, { version: 5 });
  it("F2 another HOLD in the open dialog takes no reason of the HOLD before it", async () => {
    decideMock.mockResolvedValue({ ...held({ hold_qty: 0 }), version: 6 });
    const { result, rerender } = await mount(held());
    choose(result, "RELEASED", "Untuk Hold lama");
    rerender({ shown: otherHold(), readAt: 2 });
    // The dialog keeps the HOLD that QC saw until QC takes the new data.
    expect(result.current.warning).toBe(true);
    expect(result.current.context?.hold?.slug).toBe("qcd-hold");
    act(() => result.current.acceptPlans());
    expect(result.current.context?.hold?.slug).toBe("qcd-9");
    expect(result.current.values).toMatchObject({ result: "", deviation_reason: "" });
    await save(result);
    expect(decideMock).not.toHaveBeenCalled();
  });

  it("F2 a draft of a follow-up returns for its own HOLD only", async () => {
    const kept = await visit(held(), (result) => choose(result, "RELEASED", "Disetujui pembeli"));
    const same = await restore(kept, held());
    expect(same.result.current.values).toMatchObject({ result: "RELEASED", deviation_reason: "Disetujui pembeli" });
    cleanup();
    const other = await restore(kept, otherHold());
    expect(other.result.current.restored).toBe(false);
    expect(other.result.current.values).toMatchObject({ result: "", deviation_reason: "" });
  });

  it("a draft from before the origin was kept fills a first check only", async () => {
    const { origin: _origin, base: _base, ...before } = await visit(waiting(), (result) => set(result, { total_reject_qty: "3", notes: "Cek pagi" }));
    const first = await restore(before, waiting());
    expect(first.result.current.restored).toBe(true);
    expect(first.result.current.values).toMatchObject({ total_reject_qty: "3", notes: "Cek pagi" });
    cleanup();
    for (const later of [held(), ordered()]) {
      const { result } = await restore(before, later);
      expect(result.current.restored).toBe(false);
      expect(result.current.values.notes).toBe("");
      cleanup();
    }
  });

  describe("F6 the sampling version counts only for a new sample", () => {
    it.each(["chosen", "still loading"])("a version that is %s at the move does not stop the sort result", async (state) => {
      decideMock.mockResolvedValue({ ...held({ hold_qty: 0 }), version: 6 });
      let answer: (value: unknown) => void = () => {};
      samplingPlansMock.mockImplementation((_slug: string, standard: string) => (state === "chosen" ? Promise.resolve(readOf(standard)) : new Promise((resolve) => { answer = () => resolve(readOf(standard)); })));
      const { result, rerender } = mountChooser(recheckable());
      await draftRead();
      act(() => result.current.startRecheck());
      act(() => result.current.standard.choose("kritis"));
      if (state === "chosen") await waitFor(() => expect(result.current.values.standard).toBe("kritis"));
      rerender({ shown: moved(), readAt: 2 });
      await act(async () => { answer(null); });
      expect(result.current.values).toMatchObject(RESULT_START);

      set(result, { checked_qty: "991", total_reject_qty: "0" });
      await save(result);
      await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(1));
      expect(item()).toEqual(sortedGood);
    });

    it("a draft with a chosen version reads no plans for the sort result", async () => {
      decideMock.mockResolvedValue({ ...held({ hold_qty: 0 }), version: 6 });
      const kept = { ...await visit(recheckable(), (result) => act(() => result.current.startRecheck())), standard: "kritis", standard_reason: "" };
      readDraftMock.mockReturnValueOnce(kept);
      const { result } = mountChooser(moved());
      await waitFor(() => expect(result.current.kept).toBe(true));
      expect(result.current.restored).toBe(false);
      set(result, { checked_qty: "991", total_reject_qty: "0" });
      await save(result);
      await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(1));
      expect(item()).toEqual(sortedGood);
      expect(samplingPlansMock).not.toHaveBeenCalled();
    });
  });

  it("F7 an unknown Release keeps its stage, its choice, and its reason until the answer is sure", async () => {
    decideMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch")))
      .mockRejectedValueOnce(new ApiClientError(409, "Data berubah", { code: "STALE_VERSION" }));
    const { result, rerender } = await mount(held());
    choose(result, "RELEASED", "Disetujui pembeli");
    await save(result);
    await waitFor(() => expect(result.current.uncertain).toBe(true));
    rerender({ shown: ordered({ version: 4 }, { version: 5 }), readAt: 2 });
    expect(result.current.context?.full_sort.order).toBeNull();
    expect(result.current.row?.lot.version).toBe(3);
    expect(result.current.values).toMatchObject({ result: "RELEASED", deviation_reason: "Disetujui pembeli" });

    await act(async () => { await result.current.resend(); });
    await waitFor(() => expect(result.current.uncertain).toBe(false));
    expect(result.current.context?.full_sort.order).not.toBeNull();
    expect(result.current.values).toMatchObject({ ...RESULT_START, result: "", deviation_reason: "" });
    expect(result.current.warning).toBe(false);
  });

  describe("FE-r2 F2 a draft that names no stage returns without its result", () => {
    const old = (values: Mounted["current"]["values"]) => { const { origin: _origin, base: _base, ...before } = values; return before; };

    it("the follow-up of a reversed HOLD brings no Release and no Total Issue of 0, and sends nothing", async () => {
      const kept = old(await visit(held(), (result) => set(result, { result: "RELEASED", deviation_reason: "Disetujui pembeli", notes: "Cek pagi" })));
      expect(kept).toMatchObject({ recheck: false, total_reject_qty: "0", defects: [] });
      const { result } = await restore(kept, waiting());
      expect(result.current.context?.stage).toBe("FIRST");
      expect(result.current.restored).toBe(true);
      expect(result.current.values).toMatchObject({ result: "", total_reject_qty: "", notes: "Cek pagi" });
      await save(result);
      expect(decideMock).not.toHaveBeenCalled();
      expect(result.current.form.formState.errors.total_reject_qty).toBeDefined();
    });

    it("the lines and the total of a first check stay, and QC chooses again", async () => {
      const defects = [{ defect_qty: "3", reason: "Bocor", photos: [{ slug: "photo-1", original_name: "foto-1.jpg" }] }];
      const kept = old(await visit(waiting(), (result) => {
        set(result, { total_reject_qty: "3", result: "HOLD", full_inspection: true, deviation_reason: "Lecet" });
        act(() => result.current.form.setValue("defects", defects));
        enter(result, { has_special_tests: true, special_tests: [card()] });
      }));
      const { result } = await restore(kept, waiting());
      expect(result.current.values).toMatchObject({
        total_reject_qty: "3", defects, result: "", full_inspection: false, deviation_reason: "Lecet", has_special_tests: true, special_tests: [{ name: "Uji Bocor", total_issue_qty: "0" }],
      });
    });

    it("an old Cek lagi returns on no HOLD: it names no check, so it fits only a lot without any check (full-inspection BR20)", async () => {
      const kept = old(await visit(recheckable(), (result) => {
        act(() => result.current.startRecheck());
        set(result, { total_reject_qty: "5", result: "RELEASED" });
      }));
      const plain = await restore(kept, recheckable());
      expect(plain.result.current).toMatchObject({ restored: false, unused: true, context: { stage: "HOLD" } });
      expect(plain.result.current.values).toMatchObject({ recheck: false, result: "" });
      cleanup();
      const later = await restore(kept, moved());
      expect(later.result.current.restored).toBe(false);
      expect(later.result.current.values).toMatchObject(RESULT_START);
    });
  });

  it("FE-r2 F4 a stored Release that is refused after the move: a late read of the draft keeps the message", async () => {
    decideMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch")))
      .mockRejectedValueOnce(new ApiClientError(409, "Data berubah", { code: "STALE_VERSION" }));
    const kept = await visit(held(), (result) => choose(result, "RELEASED", "Disetujui pembeli"));
    const { result, rerender } = await restore(kept, held());
    expect(result.current.restored).toBe(true);
    await save(result);
    await waitFor(() => expect(result.current.uncertain).toBe(true));
    rerender({ shown: ordered({ version: 4 }, { version: 5 }), readAt: 2 });
    let answer: () => void = () => {};
    readDraftMock.mockReturnValueOnce(new Promise((resolve) => { answer = () => resolve(kept); }));
    await act(async () => { await result.current.resend(); });
    await waitFor(() => expect(result.current.form.formState.errors.root?.message).toBe("Data berubah"));
    await act(async () => { answer(); await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(result.current.form.formState.errors.root?.message).toBe("Data berubah");
    expect(result.current.restored).toBe(false);
    expect(result.current.values).toMatchObject(RESULT_START);
  });

  it("FE-r2 F1 a lot that another user decides during the send stays until the answer, and the next lot starts empty", async () => {
    let refuse: (error: unknown) => void = () => {};
    decideMock.mockReturnValueOnce(new Promise((_resolve, reject) => { refuse = reject; }));
    const lots = (first: Record<string, unknown>, version: number) => incomingWith([wireLot("lot-0012", first), wireLot("lot-0013")], { version });
    const { result, rerender } = await mount(lots({}, 3));
    set(result, { total_reject_qty: "0", notes: "Lot 12" });
    let sending: Promise<void> = Promise.resolve();
    act(() => { sending = result.current.save(); });
    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(1));
    rerender({ shown: lots({ version: 3, decisions: [wireDecision("qcd-1", { result: "RELEASED", sample_defect_qty: 0, sampling_plan: planFields })] }, 4), readAt: 2 });
    expect(result.current.row?.lot.slug).toBe("lot-0012");
    await act(async () => { refuse(new ApiClientError(409, "Data berubah", { code: "STALE_VERSION" })); await sending; });
    expect(result.current.row?.lot.slug).toBe("lot-0012");
    expect(result.current.warning).toBe(true);
    act(() => result.current.acceptPlans());
    expect(result.current.row?.lot.slug).toBe("lot-0013");
    expect(result.current.values).toMatchObject({ total_reject_qty: "", notes: "", origin: { lot: "lot-0013", stage: "CHECK", hold: null } });
    await save(result);
    expect(decideMock).toHaveBeenCalledTimes(1);
  });
});

describe("special-test: the plan of each card", () => {
  it("BR5 caches the plans per purpose and version: a card reads SPECIAL, the visual choice of the same version reads VISUAL", async () => {
    samplingPlansMock.mockImplementation(async (_slug: string, standard: string, _isCurrent: unknown, purpose?: "SPECIAL") => readOf(standard, purpose ?? "VISUAL"));
    const { result } = await mountFirst(waiting());
    enter(result, { has_special_tests: true, special_tests: [card()] });
    expect(result.current.special.plans).toEqual([{ plan: specialPlan, chosen: false }]);

    await pick(result, 0, "kritis");
    await waitFor(() => expect(result.current.special.plans[0]).toEqual({ plan: planOf("kritis", "SPECIAL"), chosen: true }));
    expect(result.current.form.getValues("special_tests.0.sampling_standard_slug")).toBe("kritis");

    act(() => result.current.standard.choose("kritis"));
    await waitFor(() => expect(result.current.plan).toEqual(planOf("kritis", "VISUAL")));
    // The card keeps the plan of its SPECIAL read.
    expect(result.current.special.plans[0]).toEqual({ plan: planOf("kritis", "SPECIAL"), chosen: true });
    // One version, two purposes: two reads of the Incoming.
    expect(new Set(samplingPlansMock.mock.calls.map(([slug, standard, , purpose]) => `${slug} ${purpose ?? "VISUAL"}:${standard}`)))
      .toEqual(new Set(["inc-1 SPECIAL:kritis", "inc-1 VISUAL:kritis"]));
  });

  it("ui.md → States: a gone version clears the choice and the reason of its card only; a passing failure keeps the card", async () => {
    samplingPlansMock.mockImplementation(async (_slug: string, standard: string, _isCurrent: unknown, purpose?: "SPECIAL") => {
      if (standard === "ketat") throw new ApiClientError(409, "Versi tidak terbit", { code: "SAMPLING_STANDARD_NOT_PUBLISHED" });
      if (standard === "padat") throw new ApiClientError(503, "Unavailable");
      return readOf(standard, purpose ?? "VISUAL");
    });
    const { result } = await mountFirst(waiting());
    enter(result, { has_special_tests: true, special_tests: [card(), card({ name: "Uji Tekan" })] });
    await pick(result, 0, "kritis");
    await pick(result, 1, "kritis");
    act(() => {
      result.current.form.setValue("special_tests.0.sampling_reason", "Botol kaca baru");
      result.current.form.setValue("special_tests.1.sampling_reason", "Supplier baru");
    });

    await pick(result, 1, "padat");
    expect(result.current.special.readFailed(1)).toBe(true);
    expect(result.current.form.getValues("special_tests.1")).toMatchObject({ sampling_standard_slug: "kritis", sampling_reason: "Supplier baru" });

    await pick(result, 1, "ketat");
    expect(result.current.special.readFailed(1)).toBe(false);
    expect(result.current.form.getValues("special_tests")).toEqual([
      card({ sampling_standard_slug: "kritis", sampling_reason: "Botol kaca baru" }),
      card({ name: "Uji Tekan", sampling_standard_slug: "", sampling_reason: "" }),
    ]);
    // The card returns to the Default Uji Khusus.
    expect(result.current.special.plans[1]).toEqual({ plan: specialPlan, chosen: false });
  });
});

describe("full-inspection: the save of the first check", () => {
  it("AC1 Sortir 100% sends the HOLD with full_inspection and closes the dialog, as a Hold does", async () => {
    decideMock.mockResolvedValue({ ...ordered(), version: 4 });
    const { result } = await mountFirst(waiting());
    act(() => {
      result.current.form.setValue("total_reject_qty", "9");
      result.current.form.setValue("defects", [{ defect_qty: "9", reason: "Tutup bocor", photos: [{ id: "photo-1", file: new File(["x"], "tutup.jpg", { type: "image/jpeg" }) }] }]);
      result.current.form.setValue("result", "HOLD");
      result.current.form.setValue("full_inspection", true);
    });
    await act(async () => { await result.current.save(); });
    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(1));
    expect(item()).toMatchObject({ result: "HOLD", full_inspection: true, total_reject_qty: 9 });
    expect(onDraft.mock.calls.at(-1)![0]).toMatchObject({ after: "close" });
  });
});

describe("special-test: the save", () => {
  it("sends the cards, and the draft of the sent save keeps the special tests and their reads", async () => {
    samplingPlansMock.mockImplementation(async (_slug: string, standard: string, _isCurrent: unknown, purpose?: "SPECIAL") => readOf(standard, purpose ?? "VISUAL"));
    decideMock.mockResolvedValue({ ...waiting({ hold_qty: 987, special_sample_qty: 13 }), version: 4 });
    const { result } = await mountFirst(waiting());
    enter(result, { total_reject_qty: "0", has_special_tests: true, special_tests: [card({ destructive: true }), card({ name: "Uji Tekan" })] });
    await pick(result, 1, "kritis");
    act(() => result.current.form.setValue("special_tests.1.sampling_reason", "Botol kaca baru"));
    await waitFor(() => expect(result.current.waiting).toBe(false));

    await act(async () => { await result.current.save(); });
    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(1));
    expect(item().special_tests).toEqual([
      { name: "Uji Bocor", destructive: true, sampling_plan_key: SPECIAL_KEY, total_issue_qty: 0 },
      { name: "Uji Tekan", destructive: false, sampling_plan_key: planOf("kritis", "SPECIAL").plan_key, sampling_standard_slug: "kritis", sampling_reason: "Botol kaca baru", total_issue_qty: 0 },
    ]);
    const [{ values, specialReads }] = onDraft.mock.calls[0]!;
    expect(values).toMatchObject({ has_special_tests: true, special_tests: result.current.form.getValues("special_tests") });
    expect(specialReads).toEqual({ kritis: readOf("kritis", "SPECIAL") });
  });

  // C5 (CODE review branch r1 C5, BR4, API4): a large lot with four plans of n 80, 50 lines per test, and reasons of 500 characters
  // of 3 bytes each. The JSON text passes 262.144 bytes, which the API refuses with 422.
  it("C5 entries above the payload limit of 256 KiB send nothing, keep every entry, and show the limit; Simpan stays on (DS-O04)", async () => {
    decideMock.mockResolvedValue({ ...waiting({ hold_qty: 900 }), version: 4 });
    const big = { special_plan: { ...specialPlan, cell_sample_size: 80, sample_size: 80, cell_ac: 7, ac: 7, re: 8 } };
    const { result } = await mountFirst(waiting(big));
    const lines = (reason: string) => Array.from({ length: 50 }, () => ({ defect_qty: "1", reason, photos: [] }));
    const fill = (reason: string) => act(() => {
      result.current.form.setValue("total_reject_qty", "50");
      result.current.form.setValue("defects", lines(reason));
      result.current.form.setValue("has_special_tests", true);
      result.current.form.setValue("special_tests", ["Uji Bocor", "Uji Tekan", "Uji Jatuh"].map((name) => card({ name, total_issue_qty: "50", defects: lines(reason) })));
      // 50 issues are above Re, so a Cek ulang is refused (full-inspection BR15). A Release with a reason sends the same lines.
      result.current.form.setValue("result", "RELEASED");
      result.current.form.setValue("deviation_reason", "Disetujui Kepala QC");
    });
    await fill("€".repeat(500));

    await act(async () => { await result.current.save(); });
    expect(decideMock).not.toHaveBeenCalled();
    expect(result.current.form.formState.errors.root).toMatchObject({ message: "Isian terlalu panjang untuk satu simpan (maksimal 256 KiB). Pendekkan keterangan atau alasan, lalu simpan lagi." });
    expect(result.current.refusals).toBe(1);
    expect(result.current.form.getValues("defects")).toHaveLength(50);
    expect(result.current.form.getValues("special_tests").map((test) => test.defects.length)).toEqual([50, 50, 50]);
    expect({ waiting: result.current.waiting, busy: result.current.busy, uncertain: result.current.uncertain }).toEqual({ waiting: false, busy: false, uncertain: false });

    // The same lines with a short reason fit, so the save sends them.
    await fill("Bocor");
    await act(async () => { await result.current.save(); });
    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(1));
    expect(item().defects).toHaveLength(50);
  });

  it("AC29 the samples 13 + 13 + 13 of a lot of 30 send nothing and show the message; Simpan stays on (DS-O04)", async () => {
    const thirty = waiting({ accepted_qty: 30, received_qty: 30, hold_qty: 30, sampling_plan: { ...livePlan, lot_qty: 30, lot_min: 26, lot_max: 50, cell_sample_size: 13, sample_size: 13, ac: 1, re: 2 } });
    const { result } = await mountFirst(thirty);
    enter(result, { total_reject_qty: "0", has_special_tests: true, special_tests: [card(), card({ name: "Uji Tekan" })] });

    await act(async () => { await result.current.save(); });
    expect(decideMock).not.toHaveBeenCalled();
    expect(result.current.form.formState.errors.special_tests).toMatchObject({ message: "Jumlah sampel semua uji melebihi sisa lot" });
    expect(result.current.refusals).toBe(1);
    expect({ waiting: result.current.waiting, busy: result.current.busy, uncertain: result.current.uncertain }).toEqual({ waiting: false, busy: false, uncertain: false });
  });
});

// ─── Special test required per item (docs/modules/qc/special-test-required) ────────────────────────────────────────────
describe("special-test-required: the flag of the lot item", () => {
  const REFUSAL = "Item ini wajib uji khusus. Tambahkan minimal satu uji khusus.";

  it("AC6 starts a flagged lot with the tick on and one blank card", async () => {
    const { result } = await mountFirst(waiting({ special_test_required: true }));

    expect(result.current.context?.special.required).toBe(true);
    expect(result.current.form.getValues("has_special_tests")).toBe(true);
    expect(result.current.form.getValues("special_tests")).toEqual([blankSpecialTest()]);
  });

  it("BR10 starts an unflagged lot, and a flagged lot without a plan, with the tick off and no card", async () => {
    const plain = await mountFirst(waiting());
    expect(plain.result.current.form.getValues("has_special_tests")).toBe(false);
    expect(plain.result.current.form.getValues("special_tests")).toEqual([]);

    const unplanned = await mountFirst(waiting({ special_test_required: true, sampling_plan: { state: "NOT_APPLICABLE", reason: "UNIT_NOT_PCS", unit: "KG", plan_key: "a".repeat(64) } }));
    expect(unplanned.result.current.form.getValues("has_special_tests")).toBe(false);
    expect(unplanned.result.current.form.getValues("special_tests")).toEqual([]);
  });

  it("AC12 a 422 QC_SPECIAL_TEST_REQUIRED shows the message above Simpan, keeps the entries, and reloads the detail", async () => {
    decideMock.mockRejectedValueOnce(new ApiClientError(422, REFUSAL, {
      code: "QC_SPECIAL_TEST_REQUIRED", details: [{ path: ["decision_items", 0, "special_tests"], message: REFUSAL }],
    }));
    const { result } = await mountFirst(waiting());
    enter(result, { total_reject_qty: "0" });

    await act(async () => { await result.current.save(); });

    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(result.current.form.formState.errors.special_tests).toMatchObject({ message: REFUSAL });
    expect(result.current.form.getValues("total_reject_qty")).toBe("0");
    expect(result.current.uncertain).toBe(false);
  });
});
