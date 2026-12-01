// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { rmIssuanceDisabledAtom } from "@/features/auth/auth.store";
import { IssuanceListPage } from "@/features/item/issuance/components/issuance-list-page";
import { IssuanceRekapPage } from "@/features/item/issuance/components/issuance-rekap-page";
import { IssuanceImportPage } from "@/features/item/issuance/import/components/issuance-import-page";
import {
  useActionItemIssuance, useActionItemIssuanceReport, useActionItemIssuanceRekapReport, useFormItemIssuance,
  useItemIssuanceActiveChannels, useItemIssuanceAllChannels, useItemIssuanceEligibleItems, useItemIssuanceEntry,
  useItemIssuanceList, useItemIssuanceRekap,
} from "@/features/item/issuance/use.issuance";
import {
  useActionItemIssuanceImport, useItemIssuanceImportPreview, useItemIssuanceImportStatus,
} from "@/features/item/issuance/import/use.import";
import { useIssuanceImportSearch } from "@/features/item/issuance/import/use.import-search";
import { PERMISSIONS } from "@/shared/permissions";
import { seedRmIssuance } from "../../../inventory/issuance/rm/rm-issuance-flag";
import { mutationStub, queryStub } from "../../fixtures";
import { IMPORT_ID, previewOf, statusOf } from "../import/fixtures";
import { env, mutation, periodResult, periodRow, rekapResult, rekapRow } from "./issuance-fixtures";

// T15: BR4, AC12. While FG Forecast is active the RM pages are the info page; the FG pages do not change.
vi.mock("@tanstack/react-router", async () => {
  const search = await import("@/features/item/issuance/issuance-search");
  const fixtures = await import("./issuance-fixtures");
  return fixtures.routerMock((raw) => (
    "year" in raw ? search.validateIssuanceRekapSearch(raw) : search.validateIssuanceListSearch(raw)
  ));
});
vi.mock("@/features/auth/use.permissions", async () => (await import("./issuance-fixtures")).permissionsMock());
vi.mock("@/features/item/issuance/use.issuance", () => ({
  useItemIssuanceList: vi.fn(),
  useItemIssuanceRekap: vi.fn(),
  useItemIssuanceEligibleItems: vi.fn(),
  useItemIssuanceEntry: vi.fn(),
  useFormItemIssuance: vi.fn(),
  useActionItemIssuance: vi.fn(),
  useActionItemIssuanceReport: vi.fn(),
  useActionItemIssuanceRekapReport: vi.fn(),
  useItemIssuanceActiveChannels: vi.fn(),
  useItemIssuanceAllChannels: vi.fn(),
}));
vi.mock("@/features/item/issuance/import/use.import", () => ({
  INVALID_CSV_FORMAT: "INVALID_CSV_FORMAT",
  useActionItemIssuanceImport: vi.fn(),
  useItemIssuanceImportPreview: vi.fn(),
  useItemIssuanceImportStatus: vi.fn(),
}));
vi.mock("@/features/item/issuance/import/use.import-search", () => ({ useIssuanceImportSearch: vi.fn() }));

const INFO = "RM Issuance nonaktif karena FG Forecast aktif.";
const CANCELLED = "Import dibatalkan: RM Issuance nonaktif karena FG Forecast aktif.";
const previewMutate = vi.fn();
const executeMutate = vi.fn();

const guarded = [
  useItemIssuanceList, useItemIssuanceRekap, useItemIssuanceActiveChannels, useItemIssuanceAllChannels,
  useItemIssuanceEligibleItems, useItemIssuanceEntry, useItemIssuanceImportStatus, useItemIssuanceImportPreview,
];

function renderWith(ui: ReactNode, enabled: boolean | undefined) {
  const store = createStore();
  seedRmIssuance(store, enabled);
  const view = render(<Provider store={store}>{ui}</Provider>);
  return { store, ...view };
}

function expectInfoPageOnly(title: string) {
  expect(screen.getByRole("heading", { name: title })).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toContain(INFO);
  expect(screen.queryAllByRole("button")).toHaveLength(0);
  expect(screen.queryAllByRole("link")).toHaveLength(0);
  expect(screen.queryByRole("table")).toBeNull();
}

function expectNoQueryRan() {
  for (const hook of guarded) expect(hook).not.toHaveBeenCalled();
  expect(useActionItemIssuanceImport).not.toHaveBeenCalled();
}

const upload = (text: string) =>
  fireEvent.change(screen.getByLabelText("File CSV"), { target: { files: [new File([text], "issuance.csv", { type: "text/csv" })] } });

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(),
    addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-30T05:00:00+07:00"));
  env.search = {};
  env.permissions = [
    PERMISSIONS.item.fgIssuanceRead, PERMISSIONS.item.fgIssuanceWrite, PERMISSIONS.item.fgIssuanceLock,
    PERMISSIONS.item.fgIssuanceExport, PERMISSIONS.item.fgIssuanceImport,
    PERMISSIONS.item.rmIssuanceRead, PERMISSIONS.item.rmIssuanceWrite, PERMISSIONS.item.rmIssuanceLock,
    PERMISSIONS.item.rmIssuanceExport, PERMISSIONS.item.rmIssuanceImport,
  ];
  const report = { exportCsv: vi.fn(), printPdf: vi.fn(), isPending: false };
  vi.mocked(useActionItemIssuance).mockReturnValue({ lock: mutation({ affected: 1 }) } as never);
  vi.mocked(useActionItemIssuanceReport).mockReturnValue(report as never);
  vi.mocked(useActionItemIssuanceRekapReport).mockReturnValue(report as never);
  vi.mocked(useItemIssuanceList).mockReturnValue(periodResult([periodRow()]) as never);
  vi.mocked(useItemIssuanceRekap).mockReturnValue(rekapResult([rekapRow("GOR-30")]) as never);
  vi.mocked(useFormItemIssuance).mockReturnValue({ save: mutation({ affected: 1 }) } as never);
  vi.mocked(useItemIssuanceEligibleItems).mockReturnValue(queryStub([]) as never);
  vi.mocked(useItemIssuanceEntry).mockReturnValue(queryStub(undefined) as never);
  vi.mocked(useItemIssuanceActiveChannels).mockReturnValue({ options: [{ value: "SHOPEE", label: "Shopee" }] } as never);
  vi.mocked(useItemIssuanceAllChannels).mockReturnValue({ channels: [{ code: "SHOPEE", name: "Shopee" }] } as never);
  vi.mocked(useActionItemIssuanceImport).mockReturnValue({
    preview: mutationStub(previewMutate),
    execute: mutationStub(executeMutate),
    template: { mutate: vi.fn(), isPending: false },
  } as never);
  vi.mocked(useItemIssuanceImportStatus).mockReturnValue({ data: undefined } as never);
  vi.mocked(useItemIssuanceImportPreview).mockReturnValue({ data: undefined } as never);
  vi.mocked(useIssuanceImportSearch).mockReturnValue({ importId: "", setImportId: vi.fn() });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("AC12: the three RM URLs while FG Forecast is active", () => {
  it.each([false, undefined])("/item/issuance/rm shows the info text only and runs no query (flag %s)", (flag) => {
    renderWith(<IssuanceListPage type="rm" />, flag);

    expectInfoPageOnly("Issuance Raw Material");
    expectNoQueryRan();
  });

  it("/item/issuance/rm/rekap shows the info text only and runs no query", () => {
    env.search = { year: 2026, month: 10 };
    renderWith(<IssuanceRekapPage type="rm" />, false);

    expectInfoPageOnly("Rekap Issuance Raw Material");
    expectNoQueryRan();
  });

  it("/item/issuance/rm/import shows the info text only and runs no query", () => {
    renderWith(<IssuanceImportPage type="rm" />, false);

    expectInfoPageOnly("Import Issuance Raw Material");
    expectNoQueryRan();
  });

  it("a list that is open turns into the info page when the flag turns false", () => {
    const { store } = renderWith(<IssuanceListPage type="rm" />, true);
    expect(screen.getByRole("table")).toBeTruthy();

    act(() => store.set(rmIssuanceDisabledAtom));

    expectInfoPageOnly("Issuance Raw Material");
  });

  it("flag true: the RM list and the RM rekap render their own screens", () => {
    const list = renderWith(<IssuanceListPage type="rm" />, true);
    expect(screen.queryByText(INFO)).toBeNull();
    expect(useItemIssuanceList).toHaveBeenCalledWith("rm", expect.anything());
    list.unmount();

    env.search = { year: 2026, month: 10 };
    renderWith(<IssuanceRekapPage type="rm" />, true);
    expect(screen.queryByText(INFO)).toBeNull();
    expect(useItemIssuanceRekap).toHaveBeenCalledWith("rm", expect.anything());
  });
});

describe("the FG pages do not change while the flag is false", () => {
  it("the FG list, rekap, and import render their own screens and run their queries", () => {
    const list = renderWith(<IssuanceListPage type="fg" />, false);
    expect(screen.queryByText(INFO)).toBeNull();
    expect(screen.getByRole("table")).toBeTruthy();
    expect(useItemIssuanceList).toHaveBeenCalledWith("fg", expect.anything());
    list.unmount();

    env.search = { year: 2026, month: 10 };
    const rekap = renderWith(<IssuanceRekapPage type="fg" />, false);
    expect(screen.queryByText(INFO)).toBeNull();
    expect(useItemIssuanceRekap).toHaveBeenCalledWith("fg", expect.anything());
    rekap.unmount();

    env.search = {};
    renderWith(<IssuanceImportPage type="fg" />, false);
    expect(screen.queryByText(INFO)).toBeNull();
    expect(screen.getByLabelText("File CSV")).toBeTruthy();
    expect(useItemIssuanceActiveChannels).toHaveBeenCalledWith();
  });
});

describe("an RM import in progress when the flag turns false", () => {
  async function startImport() {
    previewMutate.mockResolvedValueOnce(previewOf(
      [{ source_row: 2, sku: "FO-AAA", channel_code: "SHOPEE", qty: 1.5, result: "write" }],
      { mode: "multi", channel_code: null, channels: [{ code: "SHOPEE", name: "Shopee" }] },
    ));
    executeMutate.mockResolvedValueOnce({ import_id: IMPORT_ID, jobId: "j", state: "queued" });
    vi.mocked(useItemIssuanceImportStatus).mockImplementation((_type, importId) => ({
      data: importId ? statusOf({ state: "running" }) : undefined,
    }) as never);
    const view = renderWith(<IssuanceImportPage type="rm" />, true);
    upload("SKU,SHOPEE\nFO-AAA,1.5\n");
    await screen.findByText("FO-AAA");
    fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));
    await screen.findByText("3 dari 5");
    return view;
  }

  it("keeps the read-only progress panel and hides the upload, the preview, and the execute button", async () => {
    const { store } = await startImport();

    act(() => store.set(rmIssuanceDisabledAtom));

    expect(screen.getByText("3 dari 5")).toBeTruthy();
    expect(screen.queryByText(INFO)).toBeNull();
    expect(screen.queryByLabelText("File CSV")).toBeNull();
    expect(screen.queryByText("FO-AAA")).toBeNull();
    expect(screen.queryByRole("button", { name: "Jalankan Import" })).toBeNull();
  });

  it("shows the cancelled message for a job the worker rejected with failed_code RM_ISSUANCE_DISABLED", async () => {
    const { store } = await startImport();
    vi.mocked(useItemIssuanceImportStatus).mockImplementation((_type, importId) => ({
      data: importId
        ? statusOf({ state: "failed", failed_code: "RM_ISSUANCE_DISABLED", failed_reason: "Import dibatalkan oleh server." })
        : undefined,
    }) as never);

    act(() => store.set(rmIssuanceDisabledAtom));

    expect(screen.getByRole("alert").textContent).toBe(CANCELLED);
    expect(screen.queryByText(INFO)).toBeNull();
  });

  it("keeps the reason of a failed job without a failed_code", async () => {
    const view = await startImport();
    vi.mocked(useItemIssuanceImportStatus).mockImplementation((_type, importId) => ({
      data: importId ? statusOf({ state: "failed", failed_reason: "Import gagal. Coba lagi." }) : undefined,
    }) as never);

    view.rerender(<Provider store={view.store}><IssuanceImportPage type="rm" /></Provider>);

    expect(screen.getByRole("alert").textContent).toBe("Import gagal. Coba lagi.");
  });
});
