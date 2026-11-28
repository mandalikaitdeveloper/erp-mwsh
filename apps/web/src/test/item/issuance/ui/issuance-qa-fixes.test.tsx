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
  env, mutation, periodResult, periodRow, rekapResult, rekapRow,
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
    options: [{ value: "ALL", label: "Semua Channel" }, { value: "SHOPEE", label: "Shopee" }],
  }),
  useItemIssuanceAllChannels: () => ({
    channels: [{ code: "ALL", name: "Semua Channel" }, { code: "SHOPEE", name: "Shopee" }],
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

describe("QF1: the sentinel of 'Semua Channel' never equals a channel code", () => {
  it("lock panel: lists 'Semua Channel' once and the real channel ALL once, without a duplicate key", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(<IssuanceListPage type="fg" />);

    const panel = await openLockPanel();
    fireEvent.click(within(panel).getByRole("combobox", { name: "Channel" }));

    expect(await screen.findAllByRole("option", { name: "Semua Channel" })).toHaveLength(2);
    expect(screen.getAllByRole("option", { name: "Shopee" })).toHaveLength(1);
    const duplicateKey = consoleError.mock.calls.some((call) => String(call[0]).includes("same key"));
    expect(duplicateKey).toBe(false);
  });

  it("lock panel: the real channel ALL sends channel_code ALL, 'Semua Channel' sends none", async () => {
    render(<IssuanceListPage type="fg" />);
    let panel = await openLockPanel();
    fireEvent.click(within(panel).getByRole("combobox", { name: "Channel" }));
    fireEvent.click((await screen.findAllByRole("option", { name: "Semua Channel" }))[1]!);
    fireEvent.click(within(panel).getByRole("button", { name: "Kunci" }));
    await vi.waitFor(() => expect(lockMutation.mutateAsync).toHaveBeenCalledTimes(1));
    expect(lockBody()).toMatchObject({ channel_code: "ALL" });
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    lockMutation.mutateAsync.mockClear();
    panel = await openLockPanel();
    fireEvent.click(within(panel).getByRole("button", { name: "Kunci" }));
    await vi.waitFor(() => expect(lockMutation.mutateAsync).toHaveBeenCalledTimes(1));
    expect(lockBody()).not.toHaveProperty("channel_code");
  });

  it("filter row: the real channel ALL goes to the URL as ALL, 'Semua Channel' clears the param", async () => {
    env.search = { channel_code: "SHOPEE" };
    render(<IssuanceListPage type="fg" />);

    fireEvent.click(screen.getByRole("combobox", { name: "Channel" }));
    const options = await screen.findAllByRole("option", { name: "Semua Channel" });
    expect(options).toHaveLength(2);
    fireEvent.click(options[1]!);
    const patch = (env.navigate.mock.calls.at(-1) as unknown as [{ search: (prev: object) => unknown }])[0].search;
    expect(patch({})).toMatchObject({ channel_code: "ALL", page: 1 });

    fireEvent.click(screen.getByRole("combobox", { name: "Channel" }));
    fireEvent.click((await screen.findAllByRole("option", { name: "Semua Channel" }))[0]!);
    const clear = (env.navigate.mock.calls.at(-1) as unknown as [{ search: (prev: object) => unknown }])[0].search;
    expect(clear({ channel_code: "SHOPEE" })).toMatchObject({ channel_code: undefined, page: 1 });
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
