/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor } from "@testing-library/react";
import { ApiClientError } from "@/lib/api";

// "Cek Kualitas" for an item "Wajib uji khusus" (docs/modules/qc/special-test-required/ui.md → Cek Kualitas dialog).
// The lot is L1 of the special-test examples: 1.000 Pcs, counted, with a plan and a Default Uji Khusus. The actor holds the read key
// of the PO category and, as plan d (#1026) needs, the read key of the QC category (plan note N5).

const { decideMock, samplingPlansMock, listMock } = vi.hoisted(() => ({ decideMock: vi.fn(), samplingPlansMock: vi.fn(), listMock: vi.fn() }));
// jsdom has no IndexedDB, so a map stands in for the browser storage of the entries (final-decision BR21).
const drafts = new Map<string, object>();
vi.mock("@/lib/draft-store", () => ({
  readDraft: async (key: string, parse: (value: unknown) => object | null) => ({ available: true, value: drafts.has(key) ? parse(structuredClone(drafts.get(key))) : null }),
  writeDraft: async (key: string, value: object) => { drafts.set(key, structuredClone(value)); return true; },
  removeDraft: async (key: string) => { drafts.delete(key); return true; },
}));
vi.mock("@/features/qc/incoming/incoming-decision.service", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/incoming-decision.service")>(), decide: decideMock, samplingPlans: samplingPlansMock,
}));
vi.mock("@/features/qc/sampling-standard/sampling-standard.service", async (original) => ({
  ...await original<typeof import("@/features/qc/sampling-standard/sampling-standard.service")>(), list: listMock,
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...await original<typeof import("@tanstack/react-router")>(), useBlocker: () => ({ status: "idle" }),
}));

import { incomingWith, livePlan, wireLot } from "./decision.fixtures";
import { click, openDecision, RELEASE_GRANTS, reload, typeTotal } from "./decision.render";

const SAVE = "Simpan";
const HINT = "Item ini wajib uji khusus";
const REFUSAL = "Item ini wajib uji khusus. Tambahkan minimal satu uji khusus.";
const GRANTS = [...RELEASE_GRANTS, "purchase:po:local:read", "qc:category:local:read"];
const SPECIAL_KEY = "c".repeat(64);
const ujiKhusus = { slug: "uji-khusus", version_number: 3, document_code: "STD", revision: "01", name: "Uji Khusus AQL 1,0", is_special_default: true };
const specialPlan = {
  ...livePlan, standard: ujiKhusus, level: "S2", cell_sample_size: 13, cell_ac: 0, sample_size: 13, ac: 0, re: 1, plan_key: SPECIAL_KEY,
};
const lot = (fields: Record<string, unknown> = {}) =>
  incomingWith([wireLot("lot-0012", { special_plan: specialPlan, special_test_blockers: [], special_sample_qty: 0, ...fields })]);

const tick = () => screen.getByRole("checkbox", { name: "Ada uji khusus" });

beforeEach(() => {
  drafts.clear();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
  reload.mockResolvedValue(true);
  listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: { status: "PUBLISHED", page: 1, take: 25 } });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

describe("a lot of a flagged item (BR5, AC6)", () => {
  it("AC6 shows Ada uji khusus on and locked, with the hint, and the first card open", async () => {
    await openDecision(lot({ special_test_required: true }), GRANTS);

    expect(tick().getAttribute("aria-checked")).toBe("true");
    expect(tick().hasAttribute("disabled")).toBe(true);
    expect(screen.getByText(HINT)).toBeTruthy();
    expect(screen.getByRole("group", { name: "Uji Khusus 1" })).toBeTruthy();
  });

  it("AC6 hides Keluarkan on the last card, and shows it on both cards once a second card is added", async () => {
    await openDecision(lot({ special_test_required: true }), GRANTS);
    expect(screen.queryByRole("button", { name: "Keluarkan uji khusus 1" })).toBeNull();

    click("Tambah Uji Khusus");

    expect(screen.getByRole("button", { name: "Keluarkan uji khusus 1" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Keluarkan uji khusus 2" })).toBeTruthy();
  });

  it("BR7 a flagged lot without a plan offers no special test and no lock", async () => {
    await openDecision(lot({ special_test_required: true, sampling_plan: { state: "NOT_APPLICABLE", reason: "UNIT_NOT_PCS", unit: "KG", plan_key: SPECIAL_KEY } }), GRANTS);

    expect(screen.queryByRole("checkbox", { name: "Ada uji khusus" })).toBeNull();
    expect(screen.queryByText(HINT)).toBeNull();
  });
});

describe("a lot of an unflagged item (BR10, AC13)", () => {
  it("AC13 keeps the tick off and free, with no hint and no card", async () => {
    await openDecision(lot(), GRANTS);

    expect(tick().getAttribute("aria-checked")).toBe("false");
    expect(tick().hasAttribute("disabled")).toBe(false);
    expect(screen.queryByText(HINT)).toBeNull();
    expect(screen.queryByRole("group", { name: "Uji Khusus 1" })).toBeNull();
  });
});

describe("the flag changes after the dialog opened (BR9, AC7, AC12)", () => {
  it("AC12 a 422 QC_SPECIAL_TEST_REQUIRED shows the server message above Simpan and reloads the detail", async () => {
    await openDecision(lot(), GRANTS);
    typeTotal("0");
    decideMock.mockRejectedValueOnce(new ApiClientError(422, REFUSAL, {
      code: "QC_SPECIAL_TEST_REQUIRED", details: [{ path: ["decision_items", 0, "special_tests"], message: REFUSAL }],
    }));

    click(SAVE);

    expect(await screen.findByText(REFUSAL)).toBeTruthy();
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: SAVE })).toBeTruthy();
  });
});
