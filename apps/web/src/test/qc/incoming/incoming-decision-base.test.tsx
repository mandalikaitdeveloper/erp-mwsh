/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, screen, waitFor } from "@testing-library/react";

// The entries of Cek Kualitas belong to one check (docs/modules/qc/full-inspection, BR20), and the next check of a "Cek ulang" starts without
// issue lines (BR19). jsdom has no IndexedDB, so a map stands in for the entries that stay on the device.
const drafts = new Map<string, Record<string, unknown>>();
vi.mock("@/lib/draft-store", () => ({
  readDraft: async (key: string, parse: (value: unknown) => object | null) => ({ available: true, value: drafts.has(key) ? parse(structuredClone(drafts.get(key))) : null }),
  writeDraft: async (key: string, value: Record<string, unknown>) => { drafts.set(key, structuredClone(value)); return true; },
  removeDraft: async (key: string) => { drafts.delete(key); return true; },
}));
const { decideMock } = vi.hoisted(() => ({ decideMock: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming-decision.service", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/incoming-decision.service")>(), decide: decideMock,
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...await original<typeof import("@tanstack/react-router")>(), useBlocker: () => ({ status: "idle" }),
}));

import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { incomingWith, livePlan, planFields, wireDecision, wireDefect, wireHold, wireLot } from "./decision.fixtures";
import { click, field, fillDefect, openDecision, pick, total, type, typeTotal } from "./decision.render";

type Wire = Record<string, unknown>;
const NOT_USED = "Isian dari cek sebelumnya tidak dipakai.";
const RESTORED = "Isian terakhir dipulihkan.";
const recheck = (slug: string, qty: number, fields: Wire = {}) => wireDecision(slug, {
  result: "RECHECK", sample_defect_qty: qty, recommendation: "ACCEPT", deviation_reason: "Salah ambil sampel", sampling_plan: planFields, defects: [wireDefect(1, qty, "Bocor")], ...fields,
});
const lotWith = (decisions: Wire[], version = 2) => incomingWith([wireLot("lot-0012", {
  version, decisions, ...(decisions.at(-1)?.result === "HOLD" && !decisions.at(-1)?.reversed && { quality_status: "HOLD" }),
})], { version: version + 1 });

const settled = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const pause = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 350)); });
async function open(incoming: ReturnType<typeof incomingWith>) {
  const view = await openDecision(incoming);
  await settled();
  return view;
}
/** The entries of AC47 on device A. */
async function enterFive() {
  typeTotal("5");
  await fillDefect(1, "5", "Bocor");
  pick("Cek ulang");
  type(/^Alasan cek ulang/, "Salah ambil sampel");
}
/** Device A closes the form with the entries of a first check. */
async function leaveFive() {
  await open(lotWith([]));
  await enterFive();
  cleanup();
  expect(drafts.size).toBe(1);
}
const stored = () => [...drafts.values()][0];
const isEmpty = () => {
  expect(total().value).toBe("");
  expect(screen.queryByRole("group", { name: "Issue 1" })).toBeNull();
  expect(screen.queryByText(RESTORED)).toBeNull();
};
const startsEmpty = () => {
  expect(screen.getByText(NOT_USED).getAttribute("role")).toBe("status");
  isEmpty();
};

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  drafts.clear();
});
afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals(); });

describe("the next check of a Cek ulang starts without issue lines (BR19)", () => {
  it.each([
    ["AC37 after a Cek ulang", () => lotWith([recheck("qcd-1", 5)])],
    ["AC40 after a corrected Cek ulang", () => lotWith([recheck("qcd-1", 5, { reversed: true })])],
    ["AC40 after 5 and a corrected 3", () => lotWith([recheck("qcd-1", 5), recheck("qcd-2", 3, { reversed: true })])],
    ["after a corrected Release and a Cek ulang", () => lotWith([
      wireDecision("qcd-1", { result: "RELEASED", reversed: true, sample_defect_qty: 3, recommendation: "ACCEPT", defects: [wireDefect(1, 3, "Lecet")] }), recheck("qcd-2", 5),
    ])],
  ])("%s", async (_name, incoming) => {
    await open(incoming());
    isEmpty();
    typeTotal("1");
    expect(screen.queryByText(/^Diisi dari/)).toBeNull();
    expect(screen.queryByText(NOT_USED)).toBeNull();
  });
});

describe("a form that starts again after another check takes no copy of a corrected check (BR20, AB11)", () => {
  /** Device B saved a Release with 3 issues, a reason, and a photo. A corrector reversed it. */
  const corrected = () => lotWith([wireDecision("qcd-1", {
    result: "RELEASED", reversed: true, sample_defect_qty: 3, recommendation: "ACCEPT", deviation_reason: "Disetujui", sampling_plan: planFields, defects: [wireDefect(1, 3, "Lecet")],
  })], 4);
  const COPIED = "Diisi dari pemeriksaan yang dikoreksi. Periksa lagi.";
  const hasNoCopy = () => {
    startsEmpty();
    expect(screen.queryByRole("button", { name: /^Lihat Foto/ })).toBeNull();
    // The lines that QC types now are no copy.
    typeTotal("1");
    expect(field(/^Keterangan/).value).toBe("");
    expect(screen.queryByText(COPIED)).toBeNull();
    typeTotal("");
  };

  it("the first open after the change, and a new open after that, start empty", async () => {
    await leaveFive();
    await open(corrected());
    startsEmpty();
    await pause();
    expect(stored()).toMatchObject({ total_reject_qty: "5" });
    cleanup();
    await open(corrected());
    hasNoCopy();
  });

  // "Lecet" is also the reason of the corrected check, and QC typed it here.
  it.each(["Penyok", "Lecet"])("the entries after that empty start stay as QC typed them, without the note of a copy: %s", async (reason) => {
    await leaveFive();
    await open(corrected());
    typeTotal("1");
    await fillDefect(1, "1", reason);
    expect(screen.queryByText(COPIED)).toBeNull();
    cleanup();
    await open(corrected());
    expect(screen.getByText(RESTORED)).toBeTruthy();
    expect(total().value).toBe("1");
    expect(field(/^Keterangan/).value).toBe(reason);
    expect(screen.queryByText(COPIED)).toBeNull();
  });

  it("the new version arrives in the open dialog", async () => {
    const { update } = await open(lotWith([]));
    await enterFive();
    update(corrected());
    expect(total().value).toBe("5");
    click("Tampilkan Rencana Terbaru");
    await settled();
    hasNoCopy();
    typeTotal("1");
    await fillDefect(1, "1", "Lecet");
    expect(screen.queryByText(COPIED)).toBeNull();
  });

  it("AB11 the note of a plain correction comes back with its draft, and goes away with the last copied line", async () => {
    await open(corrected());
    typeTotal("4");
    expect(screen.getByText(COPIED)).toBeTruthy();
    cleanup();
    await open(corrected());
    expect(screen.getByText(RESTORED)).toBeTruthy();
    expect(total().value).toBe("4");
    expect(screen.getByText(COPIED)).toBeTruthy();
    click("Hapus issue 1");
    expect(screen.queryByText(COPIED)).toBeNull();
    // A new line with the reason of the removed one is no copy.
    await fillDefect(1, "4", "Lecet");
    expect(screen.queryByText(COPIED)).toBeNull();
  });

  it("Cek lagi starts with the lines of its HOLD and names that check", async () => {
    const held = { ...wireHold([]), sampling_plan: planFields, defects: [wireDefect(1, 3, "Lecet")] };
    await open(incomingWith([wireLot("lot-0012", { version: 3, quality_status: "HOLD", decisions: [held], sampling_plan: livePlan })]));
    click("Mulai Cek 2");
    expect(field(/^Keterangan/).value).toBe("Lecet");
    expect(screen.getByText("Diisi dari Cek 1. Periksa lagi.")).toBeTruthy();
  });

  it("AB11 a plain correction without a refused draft starts with the lines and the photos of the corrected check", async () => {
    await open(corrected());
    expect(total().value).toBe("3");
    expect(field(/^Keterangan/).value).toBe("Lecet");
    expect(screen.getAllByRole("button", { name: /^Lihat Foto 1/ }).length).toBeGreaterThan(0);
    expect(screen.getByText(COPIED)).toBeTruthy();
    expect(screen.queryByText(NOT_USED)).toBeNull();
  });
});

describe("the entries belong to one check (BR20)", () => {
  it("AC47 device B saved them as a Cek ulang: Cek 2 opens empty, and the old draft goes away at the first new entry", async () => {
    await leaveFive();
    await open(lotWith([recheck("qcd-1", 5)], 3));
    startsEmpty();
    await pause();
    expect(stored()).toMatchObject({ total_reject_qty: "5" });
    typeTotal("1");
    await pause();
    expect(stored()).toMatchObject({ total_reject_qty: "1" });
    cleanup();
    // The new entries belong to Cek 2, so they come back.
    await open(lotWith([recheck("qcd-1", 5)], 3));
    expect(screen.getByText(RESTORED)).toBeTruthy();
    expect(total().value).toBe("1");
  });

  it("AC47 a corrector reversed that Cek ulang before device A reads the lot again", async () => {
    await leaveFive();
    await open(lotWith([recheck("qcd-1", 5, { reversed: true })], 4));
    startsEmpty();
  });

  it("AC47 the form stays open, its save gets 409, and it takes the new version", async () => {
    decideMock.mockRejectedValueOnce(new ApiClientError(409, "Data sudah berubah. Muat ulang.", { code: "STALE_VERSION" }));
    const { update } = await open(lotWith([]));
    await enterFive();
    click("Simpan");
    await screen.findByText("Data sudah berubah. Muat ulang.");
    // STALE_VERSION: the entries stay until QC takes the new version.
    expect(total().value).toBe("5");
    update(lotWith([recheck("qcd-1", 5)], 3));
    expect(total().value).toBe("5");
    click("Tampilkan Rencana Terbaru");
    await settled();
    startsEmpty();
    expect(screen.getByText("Cek ke-2 · Hasil hitung 1.000 Pcs")).toBeTruthy();
  });

  it("a new version without another check keeps the entries", async () => {
    const { update } = await open(lotWith([]));
    await enterFive();
    update(lotWith([], 3));
    click("Tampilkan Rencana Terbaru");
    await settled();
    expect(total().value).toBe("5");
    expect(screen.queryByText(NOT_USED)).toBeNull();
  });

  it("an uncertain save keeps its own entries, also when the lot has the new check; the form compares after the sure answer", async () => {
    decideMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch")))
      .mockRejectedValueOnce(new ApiClientError(409, "Data sudah berubah. Muat ulang.", { code: "STALE_VERSION" }));
    const { update } = await open(lotWith([]));
    await enterFive();
    click("Simpan");
    await screen.findByText("Status penyimpanan belum pasti");
    const next = lotWith([recheck("qcd-1", 5)], 3);
    const keepsSent = () => {
      expect(total().value).toBe("5");
      expect(field(/^Alasan cek ulang/).value).toBe("Salah ambil sampel");
      expect(screen.queryByText(NOT_USED)).toBeNull();
      expect(screen.queryByLabelText("Memuat data")).toBeNull();
    };
    update(next);
    keepsSent();
    update(next, false);
    update(next);
    keepsSent();
    await settled();
    keepsSent();
    click("Kirim Ulang");
    await waitFor(() => expect(decideMock).toHaveBeenCalledTimes(2));
    expect(decideMock.mock.calls[1]![1]).toEqual(decideMock.mock.calls[0]![1]);
    await screen.findByRole("button", { name: "Tampilkan Rencana Terbaru" });
    click("Tampilkan Rencana Terbaru");
    await settled();
    startsEmpty();
  });

  it("a draft of Cek lagi does not return when another Cek lagi replaced that HOLD, also without a Cek ulang", async () => {
    const held = { ...wireHold([]), sampling_plan: planFields };
    const heldLot = (decisions: Wire[], version: number) => incomingWith([wireLot("lot-0012", { version, quality_status: "HOLD", decisions, sampling_plan: livePlan })]);
    await open(heldLot([held], 3));
    click("Mulai Cek 2");
    type(/^Alasan cek lagi/, "Diganti supplier");
    cleanup();
    await open(heldLot([held, { ...held, slug: "qcd-hold-2", ba_number: "BAH-202612-00002" }], 4));
    expect(screen.getByText(NOT_USED)).toBeTruthy();
    expect(screen.queryByText(RESTORED)).toBeNull();
    expect(screen.getByRole("dialog", { name: "Tindak Lanjut Hold" })).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: /^Alasan cek lagi/ })).toBeNull();
  });

  it("a draft from before this change names no check: it returns only on a lot without any quality check", async () => {
    await leaveFive();
    const [key, { base, ...old }] = [...drafts][0]!;
    expect(base).toEqual({ newest: null, kept: null });
    drafts.set(key, old);
    await open(lotWith([]));
    expect(screen.getByText(RESTORED)).toBeTruthy();
    expect(total().value).toBe("5");
    cleanup();
    for (const decisions of [[recheck("qcd-1", 5)], [recheck("qcd-1", 5, { reversed: true })]]) {
      drafts.set(key, old);
      await open(lotWith(decisions, 3));
      startsEmpty();
      cleanup();
    }
  });
});
