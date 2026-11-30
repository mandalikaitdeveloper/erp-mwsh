// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ResponseItemIssuanceEntryFgSchema } from "@erp/shared/item/issuance/issuance.schema";
import { IssuanceListPage } from "@/features/item/issuance/components/issuance-list-page";
import { IssuanceRekapPage } from "@/features/item/issuance/components/issuance-rekap-page";
import { periodShortLabel } from "@/features/item/issuance/components/issuance-labels";
import {
  useActionItemIssuance, useActionItemIssuanceReport, useActionItemIssuanceRekapReport,
  useFormItemIssuance, useItemIssuanceEligibleItems, useItemIssuanceEntry, useItemIssuanceList, useItemIssuanceRekap,
} from "@/features/item/issuance/use.issuance";
import { ApiOutcomeUnknownError } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { queryStub } from "../../fixtures";
import {
  GOR_ID, MYS_ID, env, mutation, periodResult, periodRow, rekapResult, rekapRow,
} from "./issuance-fixtures";

// T14: the item issuance list screens (tab "Per Periode" and tab "Rekap Bulanan"), ui.md.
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
  useItemIssuanceActiveChannels: () => ({ options: [{ value: "SHOPEE", label: "Shopee" }, { value: "TOKOPEDIA", label: "Tokopedia" }] }),
  useItemIssuanceAllChannels: () => ({
    channels: [{ code: "SHOPEE", name: "Shopee" }, { code: "TOKOPEDIA", name: "Tokopedia" }],
  }),
}));

const ALL_FG = [
  PERMISSIONS.item.fgIssuanceRead, PERMISSIONS.item.fgIssuanceWrite, PERMISSIONS.item.fgIssuanceLock,
  PERMISSIONS.item.fgIssuanceExport, PERMISSIONS.item.fgIssuanceImport,
];
const lockMutation = mutation({ affected: 4 });
// The hook takes one request body; the CSV body has no column list, so the server keeps the import format.
const report = {
  exportCsv: vi.fn(async (_body: { scope: string; columns?: string[] }) => undefined),
  printPdf: vi.fn(async (_body: { scope: string; columns?: string[] }) => undefined),
  isPending: false,
};

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(),
    addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= vi.fn();
});

beforeEach(() => {
  env.search = {};
  env.permissions = [...ALL_FG];
  env.navigate.mockReset();
  lockMutation.mutateAsync.mockClear();
  vi.mocked(useActionItemIssuance).mockReturnValue({ lock: lockMutation } as never);
  vi.mocked(useActionItemIssuanceReport).mockReturnValue(report as never);
  vi.mocked(useActionItemIssuanceRekapReport).mockReturnValue(report as never);
  vi.mocked(useItemIssuanceList).mockReturnValue(periodResult([periodRow()]) as never);
  vi.mocked(useItemIssuanceRekap).mockReturnValue(rekapResult([rekapRow("GOR-30")]) as never);
  vi.mocked(useFormItemIssuance).mockReturnValue({ save: mutation({ affected: 1 }) } as never);
  vi.mocked(useItemIssuanceEligibleItems).mockReturnValue(queryStub([]) as never);
  vi.mocked(useItemIssuanceEntry).mockReturnValue(queryStub(undefined) as never);
});
afterEach(cleanup);

const firstLockBody = (call: number) => (lockMutation.mutateAsync.mock.calls as unknown as Array<[object]>)[call]?.[0];
const rowOf = (sku: string) => screen.getByText(sku).closest("tr") as HTMLElement;
/** The search updater of the last navigate call: the list reads it as `prev` (L163). */
const lastSearchUpdate = () => (env.navigate.mock.calls.at(-1) as unknown as [{ search: unknown }])[0].search as (prev: object) => Record<string, unknown>;
const CATAT_PANEL = "Catat Issuance Finish Goods";
const openMenu = (name: string | RegExp) => fireEvent.click(screen.getAllByRole("button", { name })[0]!);
const openRowMenu = (sku: string) => fireEvent.pointerDown(
  screen.getByRole("button", { name: `Pilih aksi untuk ${sku}` }), { button: 0, ctrlKey: false },
);

describe("tab Per Periode", () => {
  it("AC1: shows the quantity of each month and the total of the saved channels", () => {
    render(<IssuanceListPage type="fg" />);

    const row = rowOf("GOR-30");
    expect(within(row).getByText("17")).toBeTruthy();
    expect(within(row).getByText("27")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Issuance Finish Goods");
    expect(screen.getByRole("link", { name: "Rekap Bulanan" })).toBeTruthy();
  });

  it("AC5: a trashed item is gone from the list after the refresh, and its quantities come back after a restore", () => {
    vi.mocked(useItemIssuanceList).mockReturnValue(periodResult([
      periodRow(), periodRow({ item_id: MYS_ID, sku: "MYS-50", name: "MYSTIC 50ML" }),
    ]) as never);
    const view = render(<IssuanceListPage type="fg" />);
    expect(screen.getByText("GOR-30")).toBeTruthy();

    vi.mocked(useItemIssuanceList).mockReturnValue(periodResult([periodRow({ item_id: MYS_ID, sku: "MYS-50" })]) as never);
    view.rerender(<IssuanceListPage type="fg" />);
    expect(screen.queryByText("GOR-30")).toBeNull();

    vi.mocked(useItemIssuanceList).mockReturnValue(periodResult([periodRow()]) as never);
    view.rerender(<IssuanceListPage type="fg" />);
    expect(within(rowOf("GOR-30")).getByText("17")).toBeTruthy();
  });

  it("AC18: a search sends the text and page 1 to the URL", async () => {
    vi.useFakeTimers();
    render(<IssuanceListPage type="fg" />);

    fireEvent.change(screen.getByLabelText("Cari SKU atau nama"), { target: { value: "GOR-3" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    vi.useRealTimers();

    const patch = (env.navigate.mock.calls.at(-1) as unknown as [{ search: unknown }])[0].search as (prev: object) => unknown;
    expect(patch({ page: 4 })).toMatchObject({ search: "GOR-3", page: 1 });
  });

  it("AC29: Catat opens a side panel over the list, and the list keeps its search and page", async () => {
    env.search = { page: 2, search: "GOR" };
    const view = render(<IssuanceListPage type="fg" />);

    fireEvent.click(screen.getByRole("button", { name: "Catat" }));
    const next = lastSearchUpdate()(env.search);
    expect(next).toMatchObject({ page: 2, search: "GOR", panel: "catat" });

    env.search = next;
    view.rerender(<IssuanceListPage type="fg" />);
    const panel = await screen.findByRole("dialog", { name: CATAT_PANEL });
    expect(within(panel).queryByText("Item *")).toBeNull();
    expect(within(panel).queryByText("Periode *")).toBeNull();
    for (const text of ["Item", "Periode"]) {
      expect(within(panel).getByText(text, { selector: "label" }).querySelector("span")?.textContent).toBe("*");
    }
    // No item yet: the user picks it, and the quantities of each channel load after that (ui.md).
    expect(within(panel).getByRole("combobox", { name: "Item" })).toBeTruthy();
    expect(within(panel).getByText("Pilih item untuk memuat qty per channel.")).toBeTruthy();
    expect(vi.mocked(useItemIssuanceList).mock.calls.at(-1)?.[1]).toMatchObject({ page: 2, search: "GOR" });
  });

  it("AC30: the row Catat opens the panel with that item as read-only text", async () => {
    const item = { item_id: MYS_ID, sku: "FG-QA-001", name: "Parfum QA" };
    vi.mocked(useItemIssuanceList).mockReturnValue(periodResult([periodRow(item)]) as never);
    vi.mocked(useItemIssuanceEntry).mockReturnValue(queryStub(ResponseItemIssuanceEntryFgSchema.parse({
      ...item, year: 2026, month: 10,
      channels: [{ channel_code: "SHOPEE", channel_name: "Shopee", is_active: true, qty: 1, locked_at: null }],
    })) as never);
    const view = render(<IssuanceListPage type="fg" />);

    openRowMenu("FG-QA-001");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Catat" }));
    await vi.waitFor(() => expect(env.navigate).toHaveBeenCalled());
    expect(lastSearchUpdate()(env.search)).toMatchObject({ panel: "catat", catat_item_id: MYS_ID });

    env.search = lastSearchUpdate()(env.search);
    view.rerender(<IssuanceListPage type="fg" />);
    const panel = await screen.findByRole("dialog", { name: CATAT_PANEL });
    expect(within(panel).getByText("FG-QA-001 — Parfum QA")).toBeTruthy();
    expect(within(panel).queryByRole("combobox", { name: "Item" })).toBeNull();
  });

  it("the Catat panel opens for a :write user only, also from a URL of a read-only user", () => {
    env.permissions = [PERMISSIONS.item.fgIssuanceRead];
    env.search = { panel: "catat" };
    render(<IssuanceListPage type="fg" />);

    expect(screen.queryByRole("dialog", { name: CATAT_PANEL })).toBeNull();
  });

  it("AC10: the row menu opens the lock panel, which sends lock and then unlock", async () => {
    render(<IssuanceListPage type="fg" />);

    openRowMenu("GOR-30");
    fireEvent.click(await screen.findByRole("menuitem", { name: /Kunci atau Buka Kunci/ }));
    const panel = await screen.findByRole("dialog", { name: "Kunci atau Buka Kunci" });
    expect(within(panel).getByText(/GOR-30/)).toBeTruthy();
    fireEvent.click(within(panel).getByRole("button", { name: "Kunci" }));
    await vi.waitFor(() => expect(lockMutation.mutateAsync).toHaveBeenCalledTimes(1));
    expect(firstLockBody(0)).toMatchObject({ item_id: GOR_ID, action: "lock" });
    expect(firstLockBody(0)).not.toHaveProperty("channel_code");
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    openRowMenu("GOR-30");
    fireEvent.click(await screen.findByRole("menuitem", { name: /Kunci atau Buka Kunci/ }));
    const second = await screen.findByRole("dialog", { name: "Kunci atau Buka Kunci" });
    fireEvent.click(within(second).getByRole("combobox", { name: "Aksi" }));
    fireEvent.click(await screen.findByRole("option", { name: "Buka Kunci" }));
    fireEvent.click(within(second).getByRole("button", { name: "Buka Kunci" }));
    await vi.waitFor(() => expect(lockMutation.mutateAsync).toHaveBeenCalledTimes(2));
    expect(firstLockBody(1)).toMatchObject({ item_id: GOR_ID, action: "unlock" });
  });

  it("F-1: a lost lock answer keeps the panel read-only with Kirim Ulang, which sends the same body", async () => {
    lockMutation.mutateAsync.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new Error("down")));
    render(<IssuanceListPage type="fg" />);

    openRowMenu("GOR-30");
    fireEvent.click(await screen.findByRole("menuitem", { name: /Kunci atau Buka Kunci/ }));
    const panel = await screen.findByRole("dialog", { name: "Kunci atau Buka Kunci" });
    fireEvent.click(within(panel).getByRole("button", { name: "Kunci" }));

    expect(await within(panel).findByText("Status penyimpanan belum pasti")).toBeTruthy();
    expect(within(panel).queryByRole("button", { name: "Kunci" })).toBeNull();
    expect(within(panel).getByRole("combobox", { name: "Aksi" }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(within(panel).getByRole("button", { name: "Kirim Ulang" }));

    await vi.waitFor(() => expect(lockMutation.mutateAsync).toHaveBeenCalledTimes(2));
    expect(firstLockBody(1)).toEqual(firstLockBody(0));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("AC23: without :lock the row menu and Lainnya hide the lock action", async () => {
    env.permissions = ALL_FG.filter((key) => key !== PERMISSIONS.item.fgIssuanceLock);
    render(<IssuanceListPage type="fg" />);

    openRowMenu("GOR-30");
    await screen.findByRole("menuitem", { name: /Catat/ });
    expect(screen.queryByRole("menuitem", { name: /Kunci atau Buka Kunci/ })).toBeNull();
  });

  it("hides each menu entry without its key", async () => {
    env.permissions = [PERMISSIONS.item.fgIssuanceRead];
    render(<IssuanceListPage type="fg" />);

    expect(screen.queryByRole("link", { name: "Catat" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Catat" })).toBeNull();
    openMenu("Lainnya");
    expect(screen.queryByRole("link", { name: "Import" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Kunci atau Buka Kunci" })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Print PDF semua hasil filter" })[0]).toBeTruthy();
    expect(screen.queryByRole("button", { name: "CSV semua hasil filter" })).toBeNull();
  });

  it("shows the Catat action and the Lainnya entries for a user with every key", async () => {
    render(<IssuanceListPage type="fg" />);

    expect(screen.getByRole("button", { name: "Catat" })).toBeTruthy();
    openMenu("Lainnya");
    expect(await screen.findByRole("link", { name: "Import" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Kunci atau Buka Kunci" })).toBeTruthy();
  });

  it("shows the empty state of each case with its own text", () => {
    vi.mocked(useItemIssuanceList).mockReturnValue(periodResult([]) as never);
    const view = render(<IssuanceListPage type="fg" />);
    expect(screen.getByText("Belum ada data issuance")).toBeTruthy();
    expect(screen.getByText("Ubah rentang bulan atau catat data baru.")).toBeTruthy();

    env.search = { search: "XYZ" };
    view.rerender(<IssuanceListPage type="fg" />);
    expect(screen.getByText("Data issuance tidak ditemukan")).toBeTruthy();
    // One reset in the filter row and one in the empty state.
    expect(screen.getAllByRole("button", { name: "Atur Ulang" })).toHaveLength(2);

    env.search = {};
    vi.mocked(useItemIssuanceList).mockReturnValue(queryStub(undefined, { isError: true }) as never);
    view.rerender(<IssuanceListPage type="fg" />);
    expect(screen.getByText("Data issuance gagal dimuat")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Muat Ulang Daftar" }).length).toBeGreaterThan(0);
  });
});

describe("tab Rekap Bulanan", () => {
  beforeEach(() => { env.search = { year: 2026, month: 10 }; });

  it("AC16: shows one column per channel code of the response, with its quantity", () => {
    render(<IssuanceRekapPage type="fg" />);

    expect(screen.getByRole("columnheader", { name: /SHOPEE/ })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: /TOKOPEDIA/ })).toBeTruthy();
    const row = rowOf("GOR-30");
    expect(within(row).getByText("12")).toBeTruthy();
    expect(within(row).getByText("5")).toBeTruthy();
    expect(within(row).getAllByText("17").length).toBeGreaterThan(0);
  });

  it("shows the columns of every channel of the lookup, also when the rows hold one channel only", () => {
    const onlyShopee = rekapRow("GOR-30", { channels: [{ channel_code: "SHOPEE", channel_name: "Shopee", qty: 12 }], total_qty: 12 });
    vi.mocked(useItemIssuanceRekap).mockReturnValue(rekapResult([onlyShopee]) as never);
    render(<IssuanceRekapPage type="fg" />);

    expect(screen.getByRole("columnheader", { name: /SHOPEE/ })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: /TOKOPEDIA/ })).toBeTruthy();
    expect(within(rowOf("GOR-30")).getAllByText("0").length).toBeGreaterThan(0);
  });

  it("AC28: page 2 of 30 rows shows the 5 rows of that page, and a bad page opens page 1", async () => {
    env.search = { year: 2026, month: 10, page: 2 };
    const rows = Array.from({ length: 5 }, (_, index) => rekapRow(`SKU-${index + 26}`));
    vi.mocked(useItemIssuanceRekap).mockReturnValue(rekapResult(rows, 30, 2) as never);
    render(<IssuanceRekapPage type="fg" />);

    expect(screen.getAllByText(/^SKU-\d+$/)).toHaveLength(5);
    expect(vi.mocked(useItemIssuanceRekap).mock.calls.at(-1)?.[1]).toMatchObject({ page: 2, take: 25 });
    cleanup();

    env.search = { year: 2026, month: 10, page: "abc" };
    render(<IssuanceRekapPage type="fg" />);
    expect(vi.mocked(useItemIssuanceRekap).mock.calls.at(-1)?.[1]).toMatchObject({ page: 1 });
  });

  it("shows the empty state of a month without data, with Catat for a writer", () => {
    vi.mocked(useItemIssuanceRekap).mockReturnValue(rekapResult([]) as never);
    render(<IssuanceRekapPage type="fg" />);

    expect(screen.getByText("Belum ada issuance di Oktober 2026")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Catat" }).length).toBeGreaterThan(0);
  });
});

describe("print and CSV follow the visible columns (BR6, AC17)", () => {
  // A hidden column is set through the Kolom settings of the table. DataTable keeps it in localStorage.
  const hideColumn = (label: string) => {
    fireEvent.click(screen.getByRole("button", { name: "Kolom" }));
    fireEvent.click(screen.getByRole("checkbox", { name: label }));
  };
  /** The direct report button of the toolbar with no selected row (BR3, BR4). */
  const ALL_REPORT_NAMES = { CSV: "CSV semua hasil filter", "Print PDF": "Print PDF semua hasil filter" } as const;
  const reportOf = (action: keyof typeof ALL_REPORT_NAMES) => screen.getAllByRole("button", { name: ALL_REPORT_NAMES[action] })[0]!;

  beforeEach(() => {
    window.localStorage.clear();
    report.printPdf.mockClear();
    report.exportCsv.mockClear();
  });

  it("AC17 Per Periode prints no hidden month column and keeps the other visible columns", () => {
    env.search = {};
    vi.mocked(useItemIssuanceList).mockReturnValue(periodResult([periodRow()]) as never);
    render(<IssuanceListPage type="fg" />);

    hideColumn(periodShortLabel({ year: 2026, month: 9 }));
    fireEvent.click(reportOf("Print PDF"));

    expect(report.printPdf).toHaveBeenCalledWith({
      scope: "ALL",
      query: expect.any(Object),
      columns: ["sku", "name", "unit", "size", "period_2026_10", "total_qty", "locked", "updated_at"],
    });
  });

  it("AC17 Rekap Bulanan prints no hidden channel column", () => {
    env.search = { year: 2026, month: 10 };
    render(<IssuanceRekapPage type="fg" />);

    hideColumn("SHOPEE");
    fireEvent.click(reportOf("Print PDF"));

    expect(report.printPdf).toHaveBeenCalledWith({
      scope: "ALL",
      query: expect.any(Object),
      columns: ["sku", "name", "unit", "channel_TOKOPEDIA", "total_qty", "locked"],
    });
  });

  it("AC17 the CSV request has no column list, so every channel stays in the import format", () => {
    env.search = { year: 2026, month: 10 };
    render(<IssuanceRekapPage type="fg" />);

    hideColumn("SHOPEE");
    fireEvent.click(reportOf("CSV"));

    expect(report.exportCsv).toHaveBeenCalledTimes(1);
    expect(report.exportCsv.mock.calls[0]?.[0]?.scope).toBe("ALL");
    expect(report.exportCsv.mock.calls[0]?.[0]?.columns).toBeUndefined();
  });

  it("AC17 a selected row shows CSV (1) and Print PDF (1) in the toolbar and no Aksi menu", () => {
    env.search = {};
    render(<IssuanceListPage type="fg" />);

    fireEvent.click(screen.getAllByRole("checkbox", { name: "Select row" })[0]!);

    expect(screen.queryByRole("button", { name: "Aksi" })).toBeNull();
    expect(screen.getByRole("button", { name: "CSV (1) baris terpilih" }).textContent?.trim()).toBe("CSV (1) baris terpilih");
    expect(screen.getByRole("button", { name: "Print PDF (1) baris terpilih" }).textContent?.trim()).toBe("Print PDF (1) baris terpilih");
  });

  it("AC17 CSV (1) sends scope SELECTED with the id of the selected item", () => {
    env.search = {};
    render(<IssuanceListPage type="fg" />);

    fireEvent.click(screen.getAllByRole("checkbox", { name: "Select row" })[0]!);
    fireEvent.click(screen.getByRole("button", { name: "CSV (1) baris terpilih" }));

    expect(report.exportCsv).toHaveBeenCalledWith(expect.objectContaining({ scope: "SELECTED", selected_ids: [GOR_ID] }));
  });
});
