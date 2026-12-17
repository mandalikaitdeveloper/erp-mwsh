/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { Provider } from "jotai";

const { linkMock, downloadMock } = vi.hoisted(() => ({ linkMock: vi.fn(), downloadMock: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming-decision.service", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/incoming-decision.service")>(), defectPhotoLink: linkMock,
}));
vi.mock("@/features/qc/attachment/attachment.service", () => ({ upload: vi.fn(), remove: vi.fn(), download: downloadMock }));

import { IncomingDecisionHistory } from "@/features/qc/incoming/components/incoming-decision-history";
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

it("AC47 a reader sees 9 of 80, HOLD, the BA number and file, the reject with its photo, and the reason of the sort", async () => {
  linkMock.mockResolvedValue({ url: "https://files.example.com/a.jpg", expires_at: new Date() });
  const sorted = wireDecision("qcd-2", {
    good_qty: 940, reject_qty: 60, deviation_reason: "Sudah disortir", sample_decision_slug: "qcd-hold", sampling_plan: planFields, defects: [wireDefect(2, 51, "Tutup retak", "SORTING")],
  });
  const { rows: [hold, sort] } = show([wireHold([wireBaFile()]), sorted]);
  expect(hold!.textContent).toContain("HOLD 16 Des 2026: 1.000 Pcs · BAH-202612-00001 · 9 reject dari 80 unit · Rekomendasi HOLD");
  expect(hold!.textContent).toContain("Reject sampel 9 · Tutup bocor");
  expect(within(hold!).getByRole("button", { name: "Lihat ba-1.pdf" })).toBeTruthy();
  expect(sort!.textContent).toContain("GOOD 940 Pcs · REJECT 60 Pcs · Alasan: Sudah disortir");
  expect(sort!.textContent).toContain("Reject sortir 51 · Tutup retak");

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

it("a KG lot without a plan names its reject with the unit", () => {
  const { rows: [row] } = show([wireDecision("qcd-1", { good_qty: 95, reject_qty: 5, sample_defect_qty: 5, defects: [wireDefect(1, 5, "Bau")] })], { uom: "KG" });
  expect(row!.textContent).toContain("5 KG reject");
  expect(row!.textContent).toContain("Reject 5 KG · Bau");
});

it("FS01 without the PO category key no photo or file opens, and the facts stay", () => {
  const { rows: [hold] } = show([wireHold([wireBaFile()])], { grants: ["qc:incoming:read"] });
  expect(within(hold!).queryByRole("button", { name: /^Lihat/ })).toBeNull();
  expect(hold!.textContent).toContain("Tutup bocor · 1 foto");
  expect(hold!.textContent).toContain("ba-1.pdf");
});

it.each([["RECHECK", "Cek kualitas 16 Des 2026: Cek ulang"], ["RELEASED", "Cek kualitas 16 Des 2026: Release"]])("final-decision a %s check shows no GOOD and no REJECT", (result, text) => {
  const { rows: [row] } = show([wireDecision("qcd-1", { result, good_qty: 0, reject_qty: 0 })]);
  expect(row!.textContent).toContain(text);
  expect(row!.textContent).not.toMatch(/GOOD|REJECT/);
});
