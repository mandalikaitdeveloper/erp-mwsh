/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";

const { decideMock, samplingPlansMock, readDraftMock } = vi.hoisted(() => ({ decideMock: vi.fn(), samplingPlansMock: vi.fn(), readDraftMock: vi.fn() }));
// jsdom has no IndexedDB. Only the cases of a restored draft keep entries; incoming-lot-drafts.test.tsx covers the rest.
vi.mock("@/lib/draft-store", () => ({
  readDraft: async () => ({ available: true, value: readDraftMock() ?? null }),
  writeDraft: async () => true,
  removeDraft: async () => true,
}));
vi.mock("@/features/qc/incoming/incoming.service", () => ({ detail: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming-decision.service", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/incoming-decision.service")>(), decide: decideMock, samplingPlans: samplingPlansMock,
}));

import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { ApiClientError } from "@/lib/api";
import { useIncomingDecide } from "@/features/qc/incoming/use.incoming-decide";
import { useIncomingDecisionForm } from "@/features/qc/incoming/use.incoming-decision-form";
import type { DecisionRecovery } from "@/features/qc/incoming/use.incoming-decision-recovery";
import { blankSpecialTest, type SpecialTestLine } from "@/features/qc/incoming/incoming-decision-forms";
import { incomingWith, livePlan, planFields, wireBaFile, wireHold, wireLot } from "./decision.fixtures";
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
const save = (result: Mounted) => act(async () => { await result.current.save(); });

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
    const { result } = mount(ordered());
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
    const { result } = mount(ordered());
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

  it("the batch gate of Tolak seluruh lot shows only while Kepala QC decides without the result", () => {
    const { result } = mount(ordered({ supplier_batch: null }));
    expect(result.current.batchMissing).toBe(false);
    act(() => result.current.decideWithoutResult());
    expect(result.current.batchMissing).toBe(true);
  });

  it("a move while the dialog is open turns the follow-up into the result: the 0 of the Release is not an entry of QC", () => {
    const { result, rerender } = mount(held());
    expect(result.current.values.total_reject_qty).toBe("0");
    rerender({ shown: ordered({ version: 4 }, { version: 5 }), readAt: 2 });
    expect(result.current.context?.full_sort.order).not.toBeNull();
    expect(result.current.values.total_reject_qty).toBe("");
    expect(result.current.warning).toBe(false);
  });

  it("entries of the HOLD from before the move restore without that 0; typed numbers of a result stay", async () => {
    const { values: before } = mount(held()).result.current;
    cleanup();
    readDraftMock.mockReturnValueOnce({ ...before, result: "RELEASED", deviation_reason: "Dipakai segera" });
    const { result } = mount(ordered());
    await waitFor(() => expect(result.current.restored).toBe(true));
    expect(result.current.values).toMatchObject({ total_reject_qty: "", checked_qty: "" });
    cleanup();
    readDraftMock.mockReturnValueOnce({ ...before, checked_qty: "991", total_reject_qty: "0" });
    const typed = mount(ordered()).result;
    await waitFor(() => expect(typed.current.restored).toBe(true));
    expect(typed.current.values).toMatchObject({ total_reject_qty: "0", checked_qty: "991" });
  });

  it("AC13 a restored Cek 2 of the HOLD is the sort result after the move, and it follows the lot", async () => {
    const { result: earlier } = mount(held());
    act(() => earlier.current.startRecheck());
    const kept = { ...earlier.current.values, recheck_reason: "Diganti supplier" };
    expect(kept.recheck).toBe(true);
    cleanup();
    readDraftMock.mockReturnValueOnce(kept);
    const { result, rerender } = mount(ordered());
    await waitFor(() => expect(result.current.restored).toBe(true));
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
function mountFirst(incoming: ResponseQCIncomingDTO) {
  const { wrapper } = signedIn([...RELEASE_GRANTS, "qc:incoming:sampling-choose"]);
  return renderHook(() => useFirstCheck(incoming), { wrapper });
}
type First = ReturnType<typeof mountFirst>["result"];
const enter = (result: First, values: { has_special_tests?: boolean; special_tests?: SpecialTestLine[]; total_reject_qty?: string }) => act(() => {
  for (const [field, value] of Object.entries(values)) result.current.form.setValue(field as "special_tests", value as SpecialTestLine[]);
});
const pick = (result: First, index: number, slug: string) => act(async () => { await result.current.special.choose(index, slug); });

describe("special-test: the plan of each card", () => {
  it("BR5 caches the plans per purpose and version: a card reads SPECIAL, the visual choice of the same version reads VISUAL", async () => {
    samplingPlansMock.mockImplementation(async (_slug: string, standard: string, _isCurrent: unknown, purpose?: "SPECIAL") => readOf(standard, purpose ?? "VISUAL"));
    const { result } = mountFirst(waiting());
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
    const { result } = mountFirst(waiting());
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
    const { result } = mountFirst(waiting());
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
    const { result } = mountFirst(waiting());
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
    const { result } = mountFirst(waiting(big));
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
    const { result } = mountFirst(thirty);
    enter(result, { total_reject_qty: "0", has_special_tests: true, special_tests: [card(), card({ name: "Uji Tekan" })] });

    await act(async () => { await result.current.save(); });
    expect(decideMock).not.toHaveBeenCalled();
    expect(result.current.form.formState.errors.special_tests).toMatchObject({ message: "Jumlah sampel semua uji melebihi sisa lot" });
    expect(result.current.refusals).toBe(1);
    expect({ waiting: result.current.waiting, busy: result.current.busy, uncertain: result.current.uncertain }).toEqual({ waiting: false, busy: false, uncertain: false });
  });
});
