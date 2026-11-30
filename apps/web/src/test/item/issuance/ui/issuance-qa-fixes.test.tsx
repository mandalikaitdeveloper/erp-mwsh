// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { IssuanceListPage } from "@/features/item/issuance/components/issuance-list-page";
import { IssuanceRekapPage } from "@/features/item/issuance/components/issuance-rekap-page";
import {
  useActionItemIssuance, useActionItemIssuanceReport, useActionItemIssuanceRekapReport,
  useItemIssuanceList, useItemIssuanceRekap,
} from "@/features/item/issuance/use.issuance";
import { PERMISSIONS } from "@/shared/permissions";
import {
  env, mutation, periodResult, periodRow, rekapResult, rekapRow, setRmIssuanceFlag,
} from "./issuance-fixtures";

// QA fixes QF1 (channel sentinel) and QF3 (RM quantity decimals). The channel master holds a real channel coded ALL.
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
  useActionItemIssuance: vi.fn(),
  useActionItemIssuanceReport: vi.fn(),
  useActionItemIssuanceRekapReport: vi.fn(),
  useItemIssuanceActiveChannels: () => ({
    options: [
      { value: "ALL", label: "Semua Channel" }, { value: "__all__", label: "Kode Sentinel" }, { value: "SHOPEE", label: "Shopee" },
    ],
  }),
  useItemIssuanceAllChannels: () => ({
    channels: [
      { code: "ALL", name: "Semua Channel" }, { code: "__all__", name: "Kode Sentinel" }, { code: "SHOPEE", name: "Shopee" },
    ],
  }),
}));

const lockMutation = mutation({ affected: 1 });
const report = { exportCsv: vi.fn(async () => undefined), printPdf: vi.fn(async () => undefined), isPending: false };
const lockBody = () => (lockMutation.mutateAsync.mock.calls as unknown as Array<[object]>)[0]?.[0];
const rowOf = (sku: string) => screen.getByText(sku).closest("tr") as HTMLElement;

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(),
    addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= vi.fn();
});

beforeEach(() => {
  // The RM pages render only while FG Forecast is inactive (BR4).
  setRmIssuanceFlag(true);
  env.search = {};
  env.permissions = [PERMISSIONS.item.fgIssuanceRead, PERMISSIONS.item.fgIssuanceWrite, PERMISSIONS.item.fgIssuanceLock,
    PERMISSIONS.item.rmIssuanceRead, PERMISSIONS.item.rmIssuanceWrite, PERMISSIONS.item.rmIssuanceLock];
  env.navigate.mockReset();
  lockMutation.mutateAsync.mockClear();
  vi.mocked(useActionItemIssuance).mockReturnValue({ lock: lockMutation } as never);
  vi.mocked(useActionItemIssuanceReport).mockReturnValue(report as never);
  vi.mocked(useActionItemIssuanceRekapReport).mockReturnValue(report as never);
  vi.mocked(useItemIssuanceList).mockReturnValue(periodResult([periodRow()]) as never);
  vi.mocked(useItemIssuanceRekap).mockReturnValue(rekapResult([rekapRow("GOR-30")]) as never);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

async function openLockPanel() {
  fireEvent.pointerDown(screen.getByRole("button", { name: "Pilih aksi untuk GOR-30" }), { button: 0, ctrlKey: false });
  fireEvent.click(await screen.findByRole("menuitem", { name: /Kunci atau Buka Kunci/ }));
  return screen.findByRole("dialog", { name: "Kunci atau Buka Kunci" });
}

describe("QF1 and QF1b: option values carry a prefix and labels are '<code> — <name>'", () => {
  const optionNames = () => screen.getAllByRole("option").map((option) => option.textContent);
  const EXPECTED = ["Semua Channel", "ALL — Semua Channel", "__all__ — Kode Sentinel", "SHOPEE — Shopee"];

  it("lock panel: the options read 'Semua Channel' first, then one labeled option per real channel", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(<IssuanceListPage type="fg" />);

    const panel = await openLockPanel();
    fireEvent.click(within(panel).getByRole("combobox", { name: "Channel" }));
    await screen.findAllByRole("option");

    expect(optionNames()).toEqual(EXPECTED);
    expect(consoleError.mock.calls.some((call) => String(call[0]).includes("same key"))).toBe(false);
  });

  it.each([["ALL — Semua Channel", "ALL"], ["__all__ — Kode Sentinel", "__all__"]])(
    "lock panel: the option '%s' sends channel_code %s", async (label, code) => {
      render(<IssuanceListPage type="fg" />);
      const panel = await openLockPanel();
      fireEvent.click(within(panel).getByRole("combobox", { name: "Channel" }));
      fireEvent.click(await screen.findByRole("option", { name: label }));
      fireEvent.click(within(panel).getByRole("button", { name: "Kunci" }));

      await vi.waitFor(() => expect(lockMutation.mutateAsync).toHaveBeenCalledTimes(1));
      expect(lockBody()).toMatchObject({ channel_code: code });
    },
  );

  it("lock panel: 'Semua Channel' sends no channel_code", async () => {
    render(<IssuanceListPage type="fg" />);
    const panel = await openLockPanel();
    fireEvent.click(within(panel).getByRole("button", { name: "Kunci" }));

    await vi.waitFor(() => expect(lockMutation.mutateAsync).toHaveBeenCalledTimes(1));
    expect(lockBody()).not.toHaveProperty("channel_code");
  });

  it("filter row: the options read 'Semua Channel' first, then one labeled option per real channel", async () => {
    render(<IssuanceListPage type="fg" />);
    fireEvent.click(screen.getByRole("combobox", { name: "Channel" }));
    await screen.findAllByRole("option");

    expect(optionNames()).toEqual(EXPECTED);
  });

  it.each([["ALL — Semua Channel", "ALL"], ["__all__ — Kode Sentinel", "__all__"]])(
    "filter row: the option '%s' goes to the URL as %s", async (label, code) => {
      env.search = { channel_code: "SHOPEE" };
      render(<IssuanceListPage type="fg" />);
      fireEvent.click(screen.getByRole("combobox", { name: "Channel" }));
      fireEvent.click(await screen.findByRole("option", { name: label }));

      const patch = (env.navigate.mock.calls.at(-1) as unknown as [{ search: (prev: object) => unknown }])[0].search;
      expect(patch({})).toMatchObject({ channel_code: code, page: 1 });
    },
  );

  it("filter row: 'Semua Channel' clears the channel filter", async () => {
    env.search = { channel_code: "SHOPEE" };
    render(<IssuanceListPage type="fg" />);
    fireEvent.click(screen.getByRole("combobox", { name: "Channel" }));
    fireEvent.click(await screen.findByRole("option", { name: "Semua Channel" }));

    const clear = (env.navigate.mock.calls.at(-1) as unknown as [{ search: (prev: object) => unknown }])[0].search;
    expect(clear({ channel_code: "SHOPEE" })).toMatchObject({ channel_code: undefined, page: 1 });
  });

  it("filter row: a URL channel coded __all__ shows its own option as the value", () => {
    env.search = { channel_code: "__all__" };
    render(<IssuanceListPage type="fg" />);

    expect(within(screen.getByRole("combobox", { name: "Channel" })).getByText("__all__ — Kode Sentinel")).toBeTruthy();
  });
});

describe("QF3: quantities follow the BR5 format of the type", () => {
  it("RM: shows 1,25 in a period column and in the total", () => {
    vi.mocked(useItemIssuanceList).mockReturnValue(periodResult([
      periodRow({ size: null, period_qtys: [{ year: 2026, month: 10, qty: 1.25 }], total_qty: 1.25 }),
    ]) as never);
    render(<IssuanceListPage type="rm" />);

    expect(within(rowOf("GOR-30")).getAllByText("1,25")).toHaveLength(2);
  });

  it("RM: shows 1,25 in a channel column of the rekap", () => {
    env.search = { year: 2026, month: 10 };
    vi.mocked(useItemIssuanceRekap).mockReturnValue(rekapResult([rekapRow("GOR-30", {
      channels: [{ channel_code: "SHOPEE", channel_name: "Shopee", qty: 1.25 }], total_qty: 1.25,
    })]) as never);
    render(<IssuanceRekapPage type="rm" />);

    expect(within(rowOf("GOR-30")).getAllByText("1,25")).toHaveLength(2);
  });

  it("FG: shows 1.200 for 1200", () => {
    vi.mocked(useItemIssuanceList).mockReturnValue(periodResult([
      periodRow({ period_qtys: [{ year: 2026, month: 10, qty: 1200 }], total_qty: 1200 }),
    ]) as never);
    render(<IssuanceListPage type="fg" />);

    expect(within(rowOf("GOR-30")).getAllByText("1.200")).toHaveLength(2);
  });
});
