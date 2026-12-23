/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "jotai";
import { buildInspectionForm } from "@erp/shared/qc/incoming/inspection-form-calculation";
import { ApiClientError } from "@/lib/api";

const { printMock, uploadMock } = vi.hoisted(() => ({ printMock: vi.fn(), uploadMock: vi.fn() }));
vi.mock("@/lib/utils/print-host", () => ({ printHtmlInHost: printMock }));
vi.mock("@/features/qc/attachment/attachment.service", () => ({ upload: uploadMock, download: vi.fn(), remove: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming-decision.service", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/incoming-decision.service")>(), defectPhotoLink: vi.fn(async (_slug: string, photo: string) => ({ url: `https://files.example.com/${photo}.jpg`, expires_at: new Date() })),
  // The BA print reads every link of its decision in one call (final-decision BR52).
  // The link of the one photo of wireHold: the BA prints exactly the photos of its decision (final-decision BR52).
  decisionPhotoLinks: vi.fn(async () => ({ photos: [{ slug: "photo-1", url: "https://files.example.com/photo-1.jpg", expires_at: new Date() }] })),
}));

import { LotDocumentsMenu } from "@/features/qc/incoming/components/lot-documents-menu";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import { errorAtom } from "@/shared/store";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { setupQueryClient } from "../qc.render";
import { incomingWith, planFields, wireBaFile, wireCount, wireDecision, wireHold, wireLot } from "./decision.fixtures";
import { WithBaUpload } from "./ba-upload.render";
import { DECIDE_GRANTS, RELEASE_GRANTS } from "./decision.render";

function show(decisions: Record<string, unknown>[], { grants = DECIDE_GRANTS, locked = false, lot = {} }: { grants?: string[]; locked?: boolean; lot?: Record<string, unknown> } = {}) {
  const store = signInWith(grants);
  const ui = (next: Record<string, unknown>[], changed: Record<string, unknown> = {}) => {
    const incoming = incomingWith([wireLot("lot-0012", { decisions: next, ...lot, ...changed })]);
    const item = incoming.items![0]!;
    return <Provider store={store}><WithBaUpload><LotDocumentsMenu incoming={incoming} item={item} lot={item.lots[0]!} locked={locked} /></WithBaUpload></Provider>;
  };
  const { rerender } = render(ui(decisions), { wrapper: setupQueryClient().wrapper });
  return { store, update: (next: Record<string, unknown>[], changed?: Record<string, unknown>) => rerender(ui(next, changed)) };
}
const openMenu = () => fireEvent.keyDown(screen.getByRole("button", { name: "Dokumen LOT-0012" }), { key: "Enter" });
const items = () => screen.getAllByRole("menuitem").map((entry) => entry.textContent?.trim());
afterEach(() => { vi.resetAllMocks(); });

it("AC61 D14 a HOLD offers its BA and the upload, and the BA goes to the print tab", async () => {
  vi.spyOn(incomingService, "detail").mockResolvedValue(incomingWith([wireLot("lot-0012", { decisions: [wireHold()] })]));
  show([wireHold()]);
  openMenu();
  expect(items()).toEqual(["Unduh BA BAH-202612-00001", "Isi BAH-202612-00001", "Unggah BA", "Unduh Laporan Kualitas"]);
  fireEvent.click(screen.getByRole("menuitem", { name: /^Unduh BA/ }));
  await waitFor(() => expect(printMock).toHaveBeenCalledTimes(1));
  const html = await printMock.mock.calls[0]![0]();
  expect(html).toContain("BAH-202612-00001");
  expect(html).toContain("Tutup bocor");
  expect(html).toContain('<img src="https://files.example.com/photo-1.jpg" alt="Foto 1. Tutup bocor"');
});

it("BR51 an ended and a corrected HOLD keep their BA, without an upload", () => {
  show([{ ...wireHold([wireBaFile()]), reversed: true }]);
  openMenu();
  expect(items()).toEqual(["Unduh BA BAH-202612-00001 (Dibatalkan)"]);
});

it("after a sort the BA has no upload", () => {
  show([wireHold([wireBaFile()]), wireDecision("qcd-2", { good_qty: 900, reject_qty: 100 })]);
  openMenu();
  expect(items()).toEqual(["Unduh BA BAH-202612-00001"]);
});

it("final-decision AC34 a lot without a document has no menu, also before the count", () => {
  show([], { lot: { counted_at: null, hold_qty: 0 } });
  expect(screen.queryByRole("button", { name: /^Dokumen/ })).toBeNull();
});

it("AC9 AC10 a RELEASE lot has its report and its labels", async () => {
  show([wireDecision("qcd-1", { good_qty: 997, reject_qty: 3 })], { lot: { hold_qty: 0, quality_status: "RELEASE", total_box_count: 40 } });
  openMenu();
  expect(items()).toEqual(["Unduh Laporan Kualitas", "Cetak Label QC"]);
  fireEvent.click(screen.getByRole("menuitem", { name: "Cetak Label QC" }));
  expect(await screen.findByRole("dialog", { name: "Cetak Label QC" })).toBeTruthy();
});

it("final-decision BR6 a released count has its Laporan Kuantitas, and a corrected one has none", async () => {
  show([], { lot: { counts: [wireCount("c-1", { reversed: true }), wireCount("c-2")] } });
  openMenu();
  expect(items()).toEqual(["Unduh Laporan Kuantitas"]);
  fireEvent.click(screen.getByRole("menuitem", { name: "Unduh Laporan Kuantitas" }));
  await waitFor(() => expect(printMock).toHaveBeenCalledTimes(1));
  expect(await printMock.mock.calls[0]![0]()).toContain("Laporan Kuantitas");
});

const COUNT_GRANTS = ["qc:incoming:read", "qc:incoming:count", "qc:category:local:read", "purchase:po:local:receive"];
it.each([["with the count keys", COUNT_GRANTS, true], ["without qc:incoming:count", DECIDE_GRANTS, false]])("final-decision BR7 a count on HOLD has its BA, and the upload %s: %s", (_case, grants, uploads) => {
  show([], { grants, lot: { counted_at: null, hold_qty: 0, counts: [wireCount("c-1", { outcome: "HOLD", ba_number: "BAK-202612-00001" })] } });
  openMenu();
  expect(items()).toEqual(["Unduh BA Kuantitas BAK-202612-00001", ...(uploads ? ["Isi BAK-202612-00001", "Unggah BA Kuantitas"] : [])]);
});

it("BR10 the label dialog ends when the lot is no longer RELEASE", async () => {
  const released = wireDecision("qcd-1", { good_qty: 997, reject_qty: 3 });
  const { update } = show([released], { lot: { hold_qty: 0, quality_status: "RELEASE" } });
  openMenu();
  fireEvent.click(screen.getByRole("menuitem", { name: "Cetak Label QC" }));
  await screen.findByRole("dialog", { name: "Cetak Label QC" });
  update([released, wireHold()], { quality_status: "HOLD" });
  expect(screen.queryByRole("dialog")).toBeNull();
});

it.each(["HOLD", "REJECT", null])("AC9 AC10 status %s without a quality check has no Laporan Kualitas and no label", (quality_status) => {
  show([], { lot: { quality_status, counts: [wireCount("c-1")] } });
  openMenu();
  expect(items()).toEqual(["Unduh Laporan Kuantitas"]);
});

it("a reader without the PO category key, and a corrected receive, have no menu", () => {
  show([wireHold()], { grants: ["qc:incoming:read", "qc:incoming:decide"] });
  show([], { lot: { counted_at: null, hold_qty: 0, corrections: receiveCorrected } });
  expect(screen.queryByRole("button", { name: /^Dokumen/ })).toBeNull();
});

it.each([["without qc:incoming:decide", { grants: ["qc:incoming:read", "qc:category:local:read"] }], ["while a save is uncertain", { locked: true }]])("FS01 %s only the BA and the report show", (_case, options) => {
  show([wireHold()], options);
  openMenu();
  expect(items()).toEqual(["Unduh BA BAH-202612-00001", "Unduh Laporan Kualitas"]);
});

const receiveCorrected = [{ slug: "c-1", kind: "RECEIVE", source_event_slug: "lot-0012", reason: "Salah", occurred_on: "2026-12-16", created_by: "qc@example.com", created_at: "2026-12-16T03:00:00.000Z" }];
const countHold = (fields: Record<string, unknown> = {}) => wireCount("c-1", { outcome: "HOLD", ba_number: "BAK-202612-00001", ...fields });
const released = wireDecision("qcd-2", { good_qty: 1000 });
const ENDED = { lot: { hold_qty: 0, quality_status: "RELEASE" } };
const deleted = (slug: string) => ({ ...wireBaFile(slug), deleted_at: "2026-12-16T04:00:00.000Z" });

describe("Isi Berita Acara (form-templates BR5 to BR8)", () => {
  it("AC6 one signed file of two hides the change, and the last delete brings it back", () => {
    const { update } = show([wireHold([wireBaFile("ba-1"), wireBaFile("ba-2")])]);
    update([wireHold([deleted("ba-1"), wireBaFile("ba-2")])]);
    openMenu();
    expect(items()).not.toContain("Isi BAH-202612-00001");
    update([wireHold([deleted("ba-1"), deleted("ba-2")])]);
    expect(items()).toContain("Isi BAH-202612-00001");
  });

  it("AC8 BR7 an ended Hold without a signed file opens its stored texts", async () => {
    show([{ ...wireHold(), hold_action: { root_cause: "Segel rusak", corrective_action: null, preventive_action: null, conclusion: null } }, released], ENDED);
    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Isi BAH-202612-00001" }));
    expect(await screen.findByRole("dialog", { name: "Isi Berita Acara BAH-202612-00001" })).toBeTruthy();
    expect(screen.getByLabelText("Akar Permasalahan")).toHaveProperty("value", "Segel rusak");
  });

  it("AC9 an ended Hold with a signed file offers no change and no hint to delete", () => {
    show([wireHold([wireBaFile()]), released], ENDED);
    openMenu();
    expect(items().filter((name) => name?.startsWith("Isi"))).toEqual([]);
    expect(document.body.textContent).not.toContain("Hapus semua file");
  });

  it("AC10 a corrected Hold offers no change, and an ended quantity Hold does", () => {
    show([{ ...wireHold(), reversed: true }], { grants: COUNT_GRANTS.concat("qc:incoming:decide"), lot: { counts: [countHold(), wireCount("c-2")] } });
    openMenu();
    expect(items().filter((name) => name?.startsWith("Isi"))).toEqual(["Isi BAK-202612-00001"]);
  });

  it("AC29 BR8 a corrected receipt leaves only the BA of each Hold, marked", () => {
    show([wireHold()], { grants: COUNT_GRANTS.concat("qc:incoming:decide"), lot: { counted_at: null, hold_qty: 0, quality_status: "HOLD", counts: [countHold()], corrections: receiveCorrected } });
    openMenu();
    expect(items()).toEqual(["Unduh BA Kuantitas BAK-202612-00001 (Dibatalkan)", "Unduh BA BAH-202612-00001 (Dibatalkan)"]);
  });

  const READER = ["qc:incoming:read", "purchase:po:local:read"];
  it.each([
    ["a reader with PO category receive", [...READER, "purchase:po:local:receive"], []],
    ["QC staff", [...COUNT_GRANTS, "qc:incoming:decide"], ["Isi BAK-202612-00001", "Isi BAH-202612-00001"]],
    ["Kepala QC", [...COUNT_GRANTS, ...RELEASE_GRANTS], ["Isi BAK-202612-00001", "Isi BAH-202612-00001"]],
    ["a QC reader", READER, []],
    ["qc:incoming:count without PO category receive", [...READER, "qc:incoming:count"], []],
  ])("FS01 the permission matrix: %s", (_who, grants, changes) => {
    show([wireHold()], { grants, lot: { counted_at: null, hold_qty: 0, counts: [countHold()] } });
    openMenu();
    expect(items().filter((name) => name?.startsWith("Isi"))).toEqual(changes);
    expect(items()).toEqual(expect.arrayContaining(["Unduh BA Kuantitas BAK-202612-00001", "Unduh BA BAH-202612-00001"]));
  });
});

/** The lot as the detail read sends it: the server adds the inspection form of its checks (form-templates BR13). */
const inspected = (lot: Record<string, unknown>) => ({ ...lot, inspection_form: buildInspectionForm(incomingWith([wireLot("lot-0012", lot)]).items![0]!.lots[0]!) });
const FORM = "Unduh Pemeriksaan Barang Datang";

describe("Unduh Pemeriksaan Barang Datang (form-templates BR12, BR13)", () => {
  it("AC16 a released count alone offers the form, and it goes to the print tab", async () => {
    const lot = inspected({ counts: [wireCount("c-1")] });
    vi.spyOn(incomingService, "detail").mockResolvedValue(incomingWith([wireLot("lot-0012", lot)]));
    show([], { lot });
    openMenu();
    expect(items()).toEqual(["Unduh Laporan Kuantitas", FORM]);
    fireEvent.click(screen.getByRole("menuitem", { name: FORM }));
    await waitFor(() => expect(printMock).toHaveBeenCalledTimes(1));
    const html = await printMock.mock.calls[0]![0]();
    for (const text of ["<h1>Pemeriksaan Barang Datang</h1>", "LOT-0012", "Kurang 2 Pcs", "Belum diperiksa", "BELUM SELESAI"]) expect(html).toContain(text);
  });

  it("AC17 a received lot without a check has no menu", () => {
    show([], { lot: inspected({ counted_at: null }) });
    expect(screen.queryByRole("button", { name: /^Dokumen/ })).toBeNull();
  });

  it("a released quality check alone has a menu with only the form", () => {
    const decisions = [wireDecision("qcd-1", { result: "RELEASED", sample_defect_qty: 0, sampling_plan: planFields })];
    show(decisions, { lot: inspected({ counted_at: null, decisions }) });
    openMenu();
    expect(items()).toEqual([FORM]);
  });

  it("stands between the Laporan Kualitas and the label, also while a save is uncertain", () => {
    const decisions = [wireDecision("qcd-1", { good_qty: 997, reject_qty: 3 })];
    show(decisions, { locked: true, lot: inspected({ hold_qty: 0, quality_status: "RELEASE", counts: [wireCount("c-1")], decisions }) });
    openMenu();
    expect(items()).toEqual(["Unduh Laporan Kuantitas", "Unduh Laporan Kualitas", FORM, "Cetak Label QC"]);
  });

  it("AC29 a corrected receipt has no form", () => {
    show([], { grants: COUNT_GRANTS, lot: inspected({ counted_at: null, hold_qty: 0, counts: [countHold()], corrections: receiveCorrected }) });
    openMenu();
    expect(items()).toEqual(["Unduh BA Kuantitas BAK-202612-00001 (Dibatalkan)"]);
  });

  const READER = ["qc:incoming:read", "purchase:po:local:read"];
  it.each([
    ["a reader with PO category receive", [...READER, "purchase:po:local:receive"]], ["QC staff", [...COUNT_GRANTS, "qc:incoming:decide"]],
    ["Kepala QC", [...COUNT_GRANTS, ...RELEASE_GRANTS]], ["a QC reader", READER],
  ])("FS01 the permission matrix: %s prints the BA and the form", (_who, grants) => {
    show([wireHold()], { grants, lot: inspected({ decisions: [wireHold()] }) });
    openMenu();
    expect(items()).toEqual(expect.arrayContaining(["Unduh BA BAH-202612-00001", FORM]));
  });

  it.each([["the PO category key", ["qc:incoming:read"]], ["qc:incoming:read", ["purchase:po:local:read"]]])("FS01 without %s there is no print", (_key, grants) => {
    show([wireHold()], { grants, lot: inspected({ decisions: [wireHold()] }) });
    expect(screen.queryByRole("button", { name: /^Dokumen/ })).toBeNull();
  });
});

it("a refused upload keeps its message after the refresh ended the HOLD", async () => {
  uploadMock.mockRejectedValue(new ApiClientError(409, "HOLD sudah dikoreksi", { code: "QC_ATTACHMENT_LOCKED" }));
  const { update } = show([wireHold()]);
  openMenu();
  fireEvent.click(screen.getByRole("menuitem", { name: "Unggah BA" }));
  fireEvent.change(await screen.findByLabelText("File BA bertanda tangan"), { target: { files: [new File(["%PDF"], "ba.pdf", { type: "application/pdf" })] } });
  fireEvent.click(screen.getByRole("button", { name: "Unggah" }));
  await screen.findByText("HOLD sudah dikoreksi");
  update([{ ...wireHold(), reversed: true }]);
  expect(screen.getByText("HOLD sudah dikoreksi")).toBeTruthy();
});

it("a blocked print tab shows its message", async () => {
  printMock.mockRejectedValue(new ApiClientError(0, "Pop-up diblokir browser."));
  const { store } = show([wireHold()]);
  openMenu();
  fireEvent.click(screen.getByRole("menuitem", { name: /^Unduh BA/ }));
  await waitFor(() => expect(store.get(errorAtom)?.message).toBe("Pop-up diblokir browser."));
});
