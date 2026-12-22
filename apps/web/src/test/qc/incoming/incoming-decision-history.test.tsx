/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { Provider } from "jotai";

const { linkMock, downloadMock } = vi.hoisted(() => ({ linkMock: vi.fn(), downloadMock: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming-decision.service", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/incoming-decision.service")>(), defectPhotoLink: linkMock,
}));
vi.mock("@/features/qc/attachment/attachment.service", () => ({ upload: vi.fn(), remove: vi.fn(), download: downloadMock }));

import { IncomingDecisionHistory } from "@/features/qc/incoming/components/incoming-decision-history";
import { qualityChecks } from "@/features/qc/incoming/components/lot-check-view";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { setupQueryClient } from "../qc.render";
import { incomingWith, planFields, wireBaFile, wireDecision, wireDefect, wireHold, wireLot } from "./decision.fixtures";

const READ = ["qc:incoming:read", "purchase:po:local:read", "qc:incoming:correct"];
function show(decisions: Record<string, unknown>[], { grants = READ, uom = "Pcs" } = {}) {
  const incoming = incomingWith([wireLot("lot-0012", { decisions })], { uom });
  const onCorrect = vi.fn();
  render(
    <Provider store={signInWith(grants)}>
      <ul>
        <IncomingDecisionHistory lot={incoming.items![0]!.lots[0]!} uom={uom} incoming={incoming} correctable={() => true} correctionPermissions={() => ["qc:incoming:correct"]} onCorrect={onCorrect} />
      </ul>
    </Provider>, { wrapper: setupQueryClient().wrapper });
  return { rows: screen.getAllByRole("listitem"), onCorrect };
}
afterEach(() => { vi.resetAllMocks(); });

it("AC47 a reader sees 9 of 80, HOLD, the BA number and file, the issue with its photo, and the reason of the sort", async () => {
  linkMock.mockResolvedValue({ url: "https://files.example.com/a.jpg", expires_at: new Date() });
  const sorted = wireDecision("qcd-2", {
    good_qty: 940, reject_qty: 60, deviation_reason: "Sudah disortir", sample_decision_slug: "qcd-hold", sampling_plan: planFields, defects: [wireDefect(2, 51, "Tutup retak", "SORTING")],
  });
  const { rows: [hold, sort] } = show([wireHold([wireBaFile()]), sorted]);
  expect(hold!.textContent).toContain("HOLD 16 Des 2026: 1.000 Pcs · BAH-202612-00001 · 9 issue dari 80 unit · Rekomendasi HOLD");
  expect(hold!.textContent).toContain("Issue sampel 9 · Tutup bocor");
  expect(within(hold!).getByRole("button", { name: "Lihat ba-1.pdf" })).toBeTruthy();
  expect(sort!.textContent).toContain("GOOD 940 Pcs · ISSUE 60 Pcs · Alasan: Sudah disortir");
  expect(sort!.textContent).toContain("Issue sortir 51 · Tutup retak");

  fireEvent.click(within(hold!).getByRole("button", { name: "Lihat Foto 1: Tutup bocor" }));

  expect(await screen.findByRole("img", { name: "Foto 1: Tutup bocor" })).toBeTruthy();
  expect(linkMock.mock.calls[0]!.slice(0, 2)).toEqual(["inc-1", "photo-1"]);
});

it("AC61 a BA file opens through its HOLD", async () => {
  downloadMock.mockReturnValue(new Promise(() => undefined));
  const { rows: [hold] } = show([wireHold([wireBaFile()])]);
  fireEvent.click(within(hold!).getByRole("button", { name: "Lihat ba-1.pdf" }));
  await vi.waitFor(() => expect(downloadMock.mock.calls[0]!.slice(0, 3)).toEqual(["DECISION", "qcd-hold", "ba-1"]));
});

it("AC65 a corrected HOLD shows Dibatalkan with its 1.000 and no second Koreksi", () => {
  const { rows: [hold] } = show([{ ...wireHold(), reversed: true }]);
  expect(within(hold!).getByText("Dibatalkan")).toBeTruthy();
  expect(hold!.textContent).toContain("1.000 Pcs · BAH-202612-00001");
  expect(within(hold!).queryByRole("button", { name: /^Koreksi/ })).toBeNull();
});

it("BR57 an active HOLD offers Koreksi", () => {
  const { rows: [hold], onCorrect } = show([wireHold()]);
  fireEvent.click(within(hold!).getByRole("button", { name: /^Koreksi keputusan lot LOT-0012/ }));
  expect(onCorrect).toHaveBeenCalledWith(expect.objectContaining({ kind: "DECISION", sourceSlug: "qcd-hold" }));
});

it("shows the samples with their Goods Issue number", () => {
  const sample = { issue_slug: "i-1", issue_number: "QCO-202612-00001", purpose: "PRODEV", recipient_name: "Tim Prodev", purpose_detail: "Uji aroma", qty: 10, reversed: false };
  const { rows: [row] } = show([wireDecision("qcd-1", { good_qty: 997, reject_qty: 3, samples: [sample, { ...sample, issue_slug: "i-2", issue_number: "QCO-202612-00002", purpose: "SAMPLING", qty: 5, reversed: true }] })]);
  expect(within(row!).getByText(/^Sampel Prodev 10 Pcs · QCO-202612-00001 · Tim Prodev · Uji aroma$/)).toBeTruthy();
  expect(within(row!).getByText(/^Sampel QC 5 Pcs · QCO-202612-00002 .*\(dibalik\)$/)).toBeTruthy();
});

it("a KG lot without a plan names its issue with the unit", () => {
  const { rows: [row] } = show([wireDecision("qcd-1", { good_qty: 95, reject_qty: 5, sample_defect_qty: 5, defects: [wireDefect(1, 5, "Bau")] })], { uom: "KG" });
  expect(row!.textContent).toContain("5 KG issue");
  expect(row!.textContent).toContain("Issue 5 KG · Bau");
});

it("FS01 without the PO category key no photo or file opens, and the facts stay", () => {
  const { rows: [hold] } = show([wireHold([wireBaFile()])], { grants: ["qc:incoming:read"] });
  expect(within(hold!).queryByRole("button", { name: /^Lihat/ })).toBeNull();
  expect(hold!.textContent).toContain("Tutup bocor · 1 foto");
  expect(hold!.textContent).toContain("ba-1.pdf");
});

it.each([["RECHECK", "Cek kualitas 16 Des 2026: Cek ulang"], ["RELEASED", "Cek kualitas 16 Des 2026: Release"]])("final-decision a %s check shows no GOOD and no ISSUE", (result, text) => {
  const { rows: [row] } = show([wireDecision("qcd-1", { result, good_qty: 0, reject_qty: 0 })]);
  expect(row!.textContent).toContain(text);
  expect(row!.textContent).not.toMatch(/GOOD|ISSUE/);
});

// full-inspection ui.md → Riwayat, BA, and reports. The lot of README → Acceptance criteria: 9 issues in a sample of 80, then a sort of 991.
describe("full-inspection Riwayat", () => {
  const order = (fields = {}) => ({ at_check: true, reason: null, created_by: "qc@example.com", created_at: "2026-12-16T03:00:00.000Z", ...fields });
  const move = (reason: string | null) => order({ at_check: false, reason, created_by: "kepala@example.com", created_at: "2026-12-16T04:00:00.000Z" });
  const sorted = (fields = {}) => wireDecision("qcd-2", {
    result: "RELEASED", checked_qty: 991, sample_decision_slug: "qcd-hold", sampling_plan: planFields, defects: [wireDefect(1, 91, "Tutup bocor", "SORTING")], ...fields,
  });

  it("AC7 names Sortir 100% on the HOLD, and the checked quantity and the issues on the result", () => {
    const { rows: [hold, result] } = show([{ ...wireHold(), full_inspection: order() }, sorted()]);
    expect(hold!.textContent).toContain("HOLD 16 Des 2026: 1.000 Pcs · BAH-202612-00001 · Sortir 100% · 9 issue dari 80 unit");
    expect(hold!.textContent).not.toContain("Dipindahkan");
    expect(result!.textContent).toContain("Cek kualitas 16 Des 2026 · Hasil sortir: 991 diperiksa · qc@example.com");
    expect(result!.textContent).toContain("Issue sortir 91 · Tutup bocor");
    expect(result!.textContent).not.toContain("Release");
  });

  it("AC16 a move names its account, its time, and its reason on the HOLD", () => {
    const { rows: [hold] } = show([{ ...wireHold(), full_inspection: move("Visual juga buruk") }]);
    expect(within(hold!).getByText("Dipindahkan ke Sortir 100% · kepala@example.com · 16 Des 2026, 11.00 WIB · Alasan: Visual juga buruk")).toBeTruthy();
    expect(hold!.textContent).toContain("BAH-202612-00001 · 9 issue dari 80 unit");
  });

  it("a move without a reason has no reason text", () => {
    const { rows: [hold] } = show([{ ...wireHold(), full_inspection: move(null) }]);
    expect(within(hold!).getByText("Dipindahkan ke Sortir 100% · kepala@example.com · 16 Des 2026, 11.00 WIB")).toBeTruthy();
  });

  it("AC20 a new check after a HOLD shows Alasan cek lagi", () => {
    const { rows: [, check] } = show([wireHold(), wireDecision("qcd-2", { result: "RELEASED", sample_defect_qty: 0, recommendation: "ACCEPT", sampling_plan: planFields, recheck_reason: "Diganti supplier" })]);
    expect(check!.textContent).toContain("Cek kualitas 16 Des 2026: Release");
    expect(check!.textContent).toContain(" · Alasan cek lagi: Diganti supplier");
  });

  it("AC31 a new check that ended in Cek ulang shows both reasons, each with its own label", () => {
    const { rows: [, check] } = show([wireHold(), wireDecision("qcd-2", {
      result: "RECHECK", sample_defect_qty: 3, recommendation: "ACCEPT", sampling_plan: planFields, recheck_reason: "Diganti supplier", deviation_reason: "Salah ambil sampel",
    })]);
    expect(check!.textContent).toContain(" · Alasan cek lagi: Diganti supplier · Alasan cek ulang: Salah ambil sampel");
    expect(check!.textContent).not.toContain("Alasan: ");
  });

  it("AC21 a check from before the change has no reason line, no order, and no result text", () => {
    const { rows } = show([wireDecision("qcd-1", { result: "RECHECK", sample_defect_qty: 20, recommendation: "HOLD", sampling_plan: planFields }), wireHold()]);
    expect(rows[0]!.textContent).toContain("Cek kualitas 16 Des 2026: Cek ulang · 20 issue dari 80 unit");
    for (const row of rows) expect(row.textContent).not.toMatch(/Alasan|100%|Hasil sortir|Dipindahkan/);
  });

  it("the earlier check in the dialog shows the order, the move, and both reasons", () => {
    const incoming = incomingWith([wireLot("lot-0012", { decisions: [
      { ...wireHold(), full_inspection: order() },
      { ...wireHold(), slug: "qcd-moved", full_inspection: move("Visual juga buruk") },
      wireDecision("qcd-2", { result: "RECHECK", sample_defect_qty: 3, sampling_plan: planFields, recheck_reason: "Diganti supplier", deviation_reason: "Salah ambil sampel" }),
      wireHold(),
    ] })]);
    const facts = qualityChecks(incoming.items![0]!.lots[0]!, "Pcs", () => undefined).map(({ content }) => {
      const { container, unmount } = render(<>{content}</>);
      const rows = Object.fromEntries([...container.querySelectorAll("dt")].map((term) => [term.textContent, term.nextElementSibling?.textContent]));
      unmount();
      return rows;
    });
    expect(facts[0]).toMatchObject({ Hasil: "Hold", Tindakan: "Sortir 100%" });
    expect(facts[1]).toMatchObject({ Tindakan: "Dipindahkan ke Sortir 100% · kepala@example.com · 16 Des 2026, 11.00 WIB · Alasan: Visual juga buruk" });
    expect(facts[2]).toMatchObject({ "Alasan cek lagi": "Diganti supplier", "Alasan cek ulang": "Salah ambil sampel" });
    expect(facts[2]).not.toHaveProperty("Alasan");
    expect(Object.keys(facts[3]!)).not.toContain("Tindakan");
  });
});

// special-test Riwayat (ui.md → Riwayat): lot L1 of 1.000 Pcs. "Uji Khusus AQL 1,0" gives n 13, Ac 0 / Re 1; "Kritis AQL 0,65" gives n 20, Ac 0 / Re 1.
describe("special-test Riwayat", () => {
  const standard = (slug: string, name: string, version_number: number) => ({ slug, version_number, document_code: "STD", revision: "01", name });
  const specialPlan = (fields = {}) => ({
    ...planFields, standard: standard("uji-khusus", "Uji Khusus AQL 1,0", 3), level: "S2", cell_sample_size: 13, cell_ac: 0, sample_size: 13, ac: 0, re: 1,
    was_default: true, chosen_reason: null, ...fields,
  });
  const issue = (status = "POSTED") => ({ slug: "iss-13", issue_number: "QCG-202612-00013", qty: 13, status });
  const bocor = (fields = {}) => ({ position: 1, name: "Uji Bocor", destructive: true, sampling_plan: specialPlan(), defect_qty: 1, recommendation: "HOLD", issue: issue(), ...fields });
  const specialLine = (position: number, qty: number, reason: string, test = 1) => ({ ...wireDefect(position, qty, reason), special_test_position: test });
  /** Visual baris issue 3 and the destructive "Uji Bocor" with baris issue 1. */
  const check = (slug: string, fields = {}) => wireDecision(slug, {
    sample_defect_qty: 3, recommendation: "HOLD", sampling_plan: planFields, defects: [wireDefect(1, 3, "Tutup retak"), specialLine(2, 1, "Bocor di segel")], special_tests: [bocor()], ...fields,
  });

  it("AC31 a Release with a destructive test names its test, its plan, and its Goods Issue of 13, and keeps the visual issue apart", () => {
    const { rows: [row] } = show([check("qcd-1", { result: "RELEASED", deviation_reason: "Disetujui pembeli" })]);
    expect(row!.textContent).toContain("3 issue dari 80 unit");
    expect(row!.textContent).toContain("Issue sampel 3 · Tutup retak");
    expect(row!.textContent).not.toContain("Issue sampel 1 · Bocor di segel");
    expect(within(row!).getByText(/^Uji khusus 1: Uji Bocor · Sampel 13 pcs · Ac 0 \/ Re 1 · Uji Khusus AQL 1,0/).textContent)
      .toBe("Uji khusus 1: Uji Bocor · Sampel 13 pcs · Ac 0 / Re 1 · Uji Khusus AQL 1,0 Default Uji Khusus · 1 cacat · Uji merusak sampel: QCG-202612-00013 13 Pcs (Diposting)");
    expect(row!.textContent).toContain("Issue Uji Bocor 1 · Bocor di segel");
    expect(within(row!).getByRole("button", { name: "Lihat Foto 1: Bocor di segel" })).toBeTruthy();
  });

  it("AC35 a corrected check keeps its Goods Issue: Riwayat says Goods Issue uji khusus tetap keluar: 13 Pcs", () => {
    const { rows: [row] } = show([check("qcd-1", { result: "RECHECK", reversed: true })]);
    expect(row!.textContent).toContain("Goods Issue uji khusus tetap keluar: 13 Pcs");
  });

  it("a corrected check whose Goods Issue was reversed has no such line, and the reversal shows", () => {
    const { rows: [row] } = show([check("qcd-1", { result: "RECHECK", reversed: true, special_tests: [bocor({ issue: issue("REVERSED") })] })]);
    expect(row!.textContent).not.toContain("tetap keluar");
    expect(row!.textContent).toContain("Uji merusak sampel: QCG-202612-00013 13 Pcs (Dibalik)");
  });

  it("AC36 the stored test keeps Kritis AQL 0,65, 20 pcs, Ac 0 / Re 1, and its reason, without the mark of a default", () => {
    const kritis = specialPlan({ standard: standard("kritis", "Kritis AQL 0,65", 4), cell_sample_size: 20, sample_size: 20, was_default: false, chosen_reason: "Botol kaca baru" });
    const { rows: [row] } = show([check("qcd-1", { result: "RELEASED", special_tests: [bocor({ name: "Uji Tekan", destructive: false, sampling_plan: kritis, issue: null })] })]);
    const text = within(row!).getByText(/^Uji khusus 1: Uji Tekan/).textContent;
    expect(text).toBe("Uji khusus 1: Uji Tekan · Sampel 20 pcs · Ac 0 / Re 1 · Kritis AQL 0,65 · Alasan standar: Botol kaca baru · 1 cacat");
  });

  it("AC40 a Release that reuses the sample of the HOLD shows the Goods Issue of 13 once, on the HOLD", () => {
    const hold = check("qcd-hold", { result: "HOLD", ba_number: "BA-QC-KUA-26-12-21-001", held_qty: 987 });
    // As the API sends a follow-up: it maps only its own tests, so special_tests is empty, and sample_decision_slug names the owner (C8).
    const release = wireDecision("qcd-2", { result: "RELEASED", sample_decision_slug: "qcd-hold", deviation_reason: "Disetujui", sampling_plan: planFields, special_tests: [] });
    const { rows } = show([hold, release]);
    expect(rows[0]!.textContent).toContain("HOLD 16 Des 2026: 987 Pcs");
    expect(rows[0]!.textContent).toContain("QCG-202612-00013");
    expect(rows[1]!.textContent).not.toContain("QCG-202612-00013");
    expect(document.body.textContent!.match(/QCG-202612-00013/g)).toHaveLength(1);
  });
});
