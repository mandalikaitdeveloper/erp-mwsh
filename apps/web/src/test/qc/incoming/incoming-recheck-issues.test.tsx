/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "jotai";

// The issues of a "Cek ulang" stay in REJECT (docs/modules/qc/full-inspection/README.md → BR19, ui.md → Cek Kualitas, Riwayat). The lot: 1.000 Pcs,
// counted, with 5 issues in Cek 1. The plan of Cek 2 comes from the API with the lot quantity 995.

const { decideMock, copyMock } = vi.hoisted(() => ({ decideMock: vi.fn(), copyMock: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming-decision.service", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/incoming-decision.service")>(), decide: decideMock,
}));
vi.mock("@/features/qc/incoming/defect-photo-copy", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/defect-photo-copy")>(), copyDefectPhoto: copyMock,
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...await original<typeof import("@tanstack/react-router")>(), useBlocker: () => ({ status: "idle" }),
}));

import { IncomingDecisionHistory } from "@/features/qc/incoming/components/incoming-decision-history";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { setupQueryClient } from "../qc.render";
import { incomingWith, livePlan, noPlan, planFields, wireDecision, wireDefect, wireHold, wireLot } from "./decision.fixtures";
import { click, DECIDE_GRANTS, field, fillDefect, openDecision, openFinal, pick, type, typeTotal } from "./decision.render";

type Wire = Record<string, unknown>;
const EARLIER = "5 issue dari cek sebelumnya tetap dihitung";
const SORT = "Sortir 100%";
const order = { at_check: true, reason: null, created_by: "qc@example.com", created_at: "2026-12-16T03:00:00.000Z" };

const recheck = (qty: number, slug = "qcd-1", fields: Wire = {}) => wireDecision(slug, {
  result: "RECHECK", sample_defect_qty: qty, recommendation: "ACCEPT", deviation_reason: "Salah ambil sampel", sampling_plan: planFields,
  defects: [wireDefect(1, qty, "Tutup retak")], ...fields,
});
/** A check of a lot without a plan stores no plan. */
const WITHOUT_PLAN = { sampling_plan: undefined, recommendation: null };
const released = (qty: number, fields: Wire = {}) => wireDecision("qcd-9", {
  result: "RELEASED", sample_defect_qty: qty, recommendation: "ACCEPT", sampling_plan: { ...planFields, lot_qty: 995 },
  defects: qty > 0 ? [wireDefect(1, qty, "Penyok")] : [], ...fields,
});
const lot = (decisions: Wire[], fields: Wire = {}) => incomingWith([wireLot("lot-0012", { version: 4, sampling_plan: { ...livePlan, lot_qty: 995 }, decisions, ...fields })]);

const radios = () => screen.queryAllByRole("radio").map((option) => option.parentElement?.textContent);
const term = (name: string) => screen.getAllByRole("term").find((entry) => entry.textContent === name)?.nextElementSibling?.textContent;
const card = () => Object.fromEntries(within(screen.getByRole("region", { name: "Hasil pemeriksaan" })).getAllByRole("term").map((entry) => [entry.textContent, entry.nextElementSibling?.textContent]));
const item = () => decideMock.mock.calls[0]![1].decision_items[0];

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  copyMock.mockImplementation(async (file: File) => file);
  decideMock.mockResolvedValue({ ...lot([]), version: 5 });
  vi.spyOn(incomingService, "destinationWarehouses").mockResolvedValue([{ slug: "wh-rm", name: "Gudang RM", kind: "RM" }]);
});
afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals(); });

describe("Keputusan Akhir after a Cek ulang (BR19)", () => {
  it.each([
    ["AC36 Cek 2 finds 0", [recheck(5), released(0)], "995 Pcs", "5 Pcs"],
    ["the issues of all checks add up", [recheck(5), recheck(3, "qcd-2"), released(2)], "990 Pcs", "10 Pcs"],
    ["AC38 a sort of 986 finds 6", [
      recheck(5), { ...wireHold(), full_inspection: order },
      wireDecision("qcd-3", { result: "RELEASED", checked_qty: 986, sample_decision_slug: "qcd-hold", sampling_plan: planFields, defects: [wireDefect(1, 6, "Penyok", "SORTING")] }),
    ], "980 Pcs", "20 Pcs"],
    ["AC39 Cek lagi replaces the Hold of 9 and the Cek ulang before it", [recheck(5), wireHold(), released(2, { recheck_reason: "Diganti supplier" })], "998 Pcs", "2 Pcs"],
    ["AC40 a reversed Cek ulang does not count", [recheck(5), recheck(3, "qcd-2", { reversed: true }), released(0)], "995 Pcs", "5 Pcs"],
    ["AC41 a Cek ulang of 20 without a reason does not count", [recheck(20, "qcd-1", { deviation_reason: null }), released(0)], "1.000 Pcs", "0 Pcs"],
  ])("%s", async (_name, decisions, good, issue) => {
    await openFinal(lot(decisions));
    expect(card()).toEqual({ Good: good, "Issue kuantitas": "0 Pcs", "Issue kualitas": issue });
    expect(screen.getByText(`Total Good ${good} · Total Issue ${issue}`)).toBeTruthy();
  });
});

describe("the form of the next check (BR19)", () => {
  it("AC36 the choice Cek ulang tells QC to set the issues apart", async () => {
    await openDecision(lot([]), DECIDE_GRANTS);
    typeTotal("5");
    await fillDefect(1, "5", "Tutup retak");
    pick("Cek ulang");
    expect(screen.getByText("Pisahkan barang issue. Issue cek ini tetap dihitung.")).toBeTruthy();
    expect(screen.queryByText(/issue dari cek sebelumnya/)).toBeNull();
  });

  it("AC37 Cek 2 names the 5 issues above a form without an issue line, on the plan of 995", async () => {
    await openDecision(lot([recheck(5)]), DECIDE_GRANTS);
    const notice = screen.getByText(EARLIER);
    const plan = screen.getByRole("group", { name: "Rumus pengecekan" });
    expect(notice.compareDocumentPosition(plan) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(term("Jumlah lot")).toMatch(/^995 Pcs/);
    expect(field(/^Total Issue/).value).toBe("");
    expect(screen.queryByRole("group", { name: "Issue 1" })).toBeNull();
  });

  it("AC37 a lot without a plan checks the rest of 995", async () => {
    await openDecision(lot([recheck(5, "qcd-1", WITHOUT_PLAN)], { sampling_plan: noPlan }));
    expect(screen.getByText(EARLIER)).toBeTruthy();
    expect(screen.getByRole("status", { name: "Diperiksa" }).textContent).toBe("995 Pcs");
  });

  it.each([
    ["AC40 a reversed Cek ulang", recheck(5, "qcd-1", { reversed: true })],
    ["AC41 a Cek ulang without a reason", recheck(20, "qcd-1", { deviation_reason: null })],
    ["a Cek ulang without an issue", recheck(0, "qcd-1", { defects: [] })],
  ])("%s has no text of earlier issues", async (_name, check) => {
    await openDecision(lot([check]));
    expect(screen.queryByText(/issue dari cek sebelumnya/)).toBeNull();
  });

  it("AC38 the rest to sort is 986, and 991 is refused", async () => {
    await openDecision(lot([recheck(5), { ...wireHold(), full_inspection: order }], { quality_status: "HOLD" }), DECIDE_GRANTS);
    expect(screen.getByText(EARLIER)).toBeTruthy();
    expect(screen.getByText("Sampel: 9 issue dari 80 unit. Sisa yang disortir: 986 Pcs")).toBeTruthy();
    type(/^Jumlah diperiksa/, "991");
    typeTotal("0");
    click("Simpan");
    expect(await screen.findByText("Jumlah diperiksa harus 986")).toBeTruthy();
    expect(decideMock).not.toHaveBeenCalled();
    type(/^Jumlah diperiksa/, "986");
    click("Simpan");
    await waitFor(() => expect(item()).toMatchObject({ result: "RELEASED", checked_qty: 986, total_reject_qty: 0 }));
  });

  it("AC38 a sort of the rest of 986 with 6 issues: the footer adds the 14 issues of the checks before it", async () => {
    await openDecision(lot([recheck(5), { ...wireHold(), full_inspection: order }], { quality_status: "HOLD" }), DECIDE_GRANTS);
    expect(screen.getByText("Sampel: 9 issue dari 80 unit. Sisa yang disortir: 986 Pcs")).toBeTruthy();
    type(/^Jumlah diperiksa/, "986");
    typeTotal("6");
    await fillDefect(1, "6", "Penyok");
    expect(screen.getByText("Good 980 · Issue 20 Pcs (14 sebelum sortir + 6 sortir)")).toBeTruthy();
  });

  it("AC39 Cek lagi drops the text, because the goods are new", async () => {
    await openDecision(lot([recheck(5), wireHold()], { quality_status: "HOLD", sampling_plan: livePlan }));
    expect(screen.getByText(EARLIER)).toBeTruthy();
    click("Mulai Cek 3");
    await waitFor(() => expect(field(/^Alasan cek lagi/)).toBeTruthy());
    expect(screen.queryByText(/issue dari cek sebelumnya/)).toBeNull();
  });

  it.each([["10 of 10", [], "10"], ["7 of the 7 that an earlier Cek ulang of 3 left", [recheck(3, "qcd-1", WITHOUT_PLAN)], "7"]])(
    "AC43 Cek ulang with %s is refused, because nothing is left to check", async (_name, decisions, qty) => {
      await openDecision(lot(decisions, { received_qty: 10, accepted_qty: 10, hold_qty: 10, sampling_plan: noPlan }));
      typeTotal(qty);
      await fillDefect(1, qty, "Penyok");
      expect(screen.getByRole<HTMLButtonElement>("radio", { name: "Cek ulang" }).disabled).toBe(true);
      expect(screen.getByText("Semua sisa lot sudah menjadi issue, jadi tidak ada yang bisa dicek ulang.")).toBeTruthy();
      typeTotal(String(Number(qty) - 1));
      expect(screen.getByRole<HTMLButtonElement>("radio", { name: "Cek ulang" }).disabled).toBe(false);
    });

  it.each([[995, false], [994, true]])("AC48 Cek 2 with a sample of %i of the 995 units offers the choice: %s", async (sample_size, offered) => {
    await openDecision(lot([recheck(5)], { sampling_plan: { ...livePlan, lot_qty: 995, sample_size, cell_sample_size: sample_size } }), DECIDE_GRANTS);
    typeTotal("9");
    await fillDefect(1, "9", "Penyok");
    expect(radios()).toEqual(["Cek ulang", ...(offered ? [SORT] : []), "Hold", "Release"]);
  });
});

describe("Riwayat of a Cek ulang (BR19)", () => {
  function history(decisions: Wire[]) {
    const incoming = lot(decisions);
    render(
      <Provider store={signInWith(["qc:incoming:read", "qc:category:local:read"])}>
        <ul>
          <IncomingDecisionHistory lot={incoming.items![0]!.lots[0]!} uom="Pcs" incoming={incoming} correctable={() => false} correctionPermissions={() => []} onCorrect={vi.fn()} />
        </ul>
      </Provider>, { wrapper: setupQueryClient().wrapper });
    return screen.getAllByRole("listitem").map((row) => row.textContent ?? "");
  }
  const COUNTS = /\d+ issue tetap dihitung/;
  /** "Uji Bocor" destroys its sample, so its issue stays out (special-test BR13). */
  const bocor = {
    position: 1, name: "Uji Bocor", destructive: true, sampling_plan: { ...planFields, sample_size: 13, ac: 1, re: 2, was_default: true, chosen_reason: null },
    defect_qty: 1, recommendation: "ACCEPT", issue: { slug: "iss-13", issue_number: "QCG-202612-00013", qty: 13, status: "POSTED" },
  };

  it("AC36 the line says that its 5 issues still count, and the next check has no such text", () => {
    const [first, second] = history([recheck(5), released(2)]);
    expect(first).toContain("Cek kualitas 16 Des 2026: Cek ulang · 5 issue tetap dihitung");
    expect(second).not.toMatch(COUNTS);
  });

  it("the issue of a destructive test stays out of the number", () => {
    const [row] = history([recheck(5, "qcd-1", { special_tests: [bocor], defects: [wireDefect(1, 5, "Tutup retak"), { ...wireDefect(2, 1, "Bocor di segel"), special_test_position: 1 }] })]);
    expect(row).toContain("5 issue tetap dihitung");
  });

  it.each([
    ["AC41 without a reason", [recheck(20, "qcd-1", { deviation_reason: null })]],
    ["AC40 that a corrector reversed", [recheck(5, "qcd-1", { reversed: true })]],
    ["AC39 before a Hold that Cek lagi replaced", [recheck(5), wireHold(), released(2, { recheck_reason: "Diganti supplier" })]],
    ["without an issue", [recheck(0, "qcd-1", { defects: [] })]],
  ])("a Cek ulang %s has no such text", (_name, decisions) => {
    expect(history(decisions).join()).not.toMatch(COUNTS);
  });
});
