// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ResponseItemIssuanceEntryFgSchema, ResponseItemIssuanceEntryRmSchema, ResponseSaveItemIssuanceFgSchema,
} from "@erp/shared/item/issuance/issuance.schema";
import { CatatPage } from "@/features/item/issuance/catat/catat-page";
import { useFormItemIssuance, useItemIssuanceEligibleItems, useItemIssuanceEntry } from "@/features/item/issuance/use.issuance";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { queryStub } from "../../fixtures";
import { GOR_ID, env } from "../ui/issuance-fixtures";

// T15: the Catat page (ui.md → Catat page). The mutation hook and the entry query are mocked; the form is real.
vi.mock("@tanstack/react-router", async () => (await import("../ui/issuance-fixtures")).routerMock(() => ({})));
vi.mock("@/features/item/issuance/use.issuance", () => ({
  useItemIssuanceEntry: vi.fn(),
  useFormItemIssuance: vi.fn(),
  useItemIssuanceEligibleItems: vi.fn(),
}));

const LOCKED_AT = "2026-11-01T00:00:00.000Z";
const save = vi.fn();
const entryResult = queryStub<unknown>(undefined);

function entryOf(type: "fg" | "rm", channels: Array<Record<string, unknown>>) {
  const schema = type === "fg" ? ResponseItemIssuanceEntryFgSchema : ResponseItemIssuanceEntryRmSchema;
  return schema.parse({ item_id: GOR_ID, sku: "GOR-30", name: "GORGEOUS TUBEROSE 30ML", year: 2026, month: 10, channels });
}
const live = (code: string, qty: number | null, extra: Record<string, unknown> = {}) => ({
  channel_code: code, channel_name: `Nama ${code}`, is_active: true, qty, locked_at: null, ...extra,
});
const BASE = [live("SHOPEE", 12), live("TOKOPEDIA", 5)];
const savedBody = () => ResponseSaveItemIssuanceFgSchema.parse({ ...entryOf("fg", BASE), updated: 1 });

function load(type: "fg" | "rm", channels: Array<Record<string, unknown>> = BASE) {
  vi.mocked(useItemIssuanceEntry).mockReturnValue({ ...entryResult, ...queryStub(entryOf(type, channels)) } as never);
}
const open = (type: "fg" | "rm" = "fg", search: Record<string, unknown> = { item_id: GOR_ID, year: 2026, month: 10 }) =>
  render(<CatatPage type={type} search={search} />);
const qtyInput = (code: string) => screen.getByRole("textbox", { name: `Qty ${code}` }) as HTMLInputElement;
const type = (code: string, value: string) => fireEvent.change(qtyInput(code), { target: { value } });
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
const savedCalls = () => save.mock.calls as unknown as Array<[{ channels: unknown[] }]>;

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(),
    addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= vi.fn();
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-27T05:00:00+07:00"));
  env.canGoBack = true;
  env.back.mockReset();
  env.navigate.mockReset();
  save.mockReset();
  save.mockImplementation(async () => savedBody());
  vi.mocked(useFormItemIssuance).mockReturnValue({ save: { mutateAsync: save, isPending: false } } as never);
  vi.mocked(useItemIssuanceEligibleItems).mockReturnValue(queryStub([]) as never);
  load("fg");
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("Catat page: load and save", () => {
  it("AC1: shows one row per channel with its quantity and a total, and saves only the changed channel", async () => {
    open();

    expect(qtyInput("SHOPEE").value).toBe("12");
    expect(qtyInput("TOKOPEDIA").value).toBe("5");
    expect(screen.getByText("17")).toBeTruthy();
    type("SHOPEE", "20");
    expect(screen.getByText("25")).toBeTruthy();
    submit();

    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(savedCalls()[0]?.[0]).toEqual({ item_id: GOR_ID, year: 2026, month: 10, channels: [{ channel_code: "SHOPEE", qty: 20 }] });
    await waitFor(() => expect(env.back).toHaveBeenCalledTimes(1));
  });

  it("shows the read-only item from a row and asks the entry of the period of the URL", () => {
    open();

    expect(screen.getByText("GOR-30 — GORGEOUS TUBEROSE 30ML")).toBeTruthy();
    expect(vi.mocked(useItemIssuanceEntry).mock.calls.at(-1)).toEqual(["fg", { item_id: GOR_ID, year: 2026, month: 10 }]);
  });

  it("with no change, shows 'Tidak ada perubahan' and sends nothing", async () => {
    open();
    submit();

    expect(await screen.findByText("Tidak ada perubahan")).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
  });

  it("without an item it shows the item combobox and asks no entry", () => {
    vi.mocked(useItemIssuanceEntry).mockReturnValue(queryStub(undefined) as never);
    open("fg", {});

    expect(screen.getByRole("combobox", { name: "Item" })).toBeTruthy();
    expect(vi.mocked(useItemIssuanceEntry).mock.calls.at(-1)?.[1]).toBeUndefined();
    expect(screen.queryByRole("textbox", { name: /^Qty / })).toBeNull();
  });

  it("shows a load error with a reload action", () => {
    const refetch = vi.fn();
    vi.mocked(useItemIssuanceEntry).mockReturnValue({ ...queryStub(undefined, { isError: true }), refetch } as never);
    open();

    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
    expect(refetch).toHaveBeenCalled();
  });
});

describe("Catat page: pending save (DS-O05, FU04)", () => {
  it("makes the quantity fields read-only while the save runs, so a late edit cannot be lost", async () => {
    vi.mocked(useFormItemIssuance).mockReturnValue({ save: { mutateAsync: save, isPending: true } } as never);
    open();

    expect(screen.getByRole("button", { name: "Menyimpan..." })).toBeTruthy();
    expect(qtyInput("SHOPEE").readOnly).toBe(true);
    expect(qtyInput("TOKOPEDIA").readOnly).toBe(true);
  });
});

describe("Catat page: period limit (AC6)", () => {
  it("opens a period after the latest closed period as the latest closed period", () => {
    open("fg", { item_id: GOR_ID, year: 2026, month: 11 });

    expect(vi.mocked(useItemIssuanceEntry).mock.calls.at(-1)?.[1]).toEqual({ item_id: GOR_ID, year: 2026, month: 10 });
  });

  it("offers no month after the latest closed period", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: /Oktober 2026/ }));

    expect((screen.getByRole("button", { name: "Okt" }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole("button", { name: "Nov" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("Catat page: quantity rules (AC7)", () => {
  it("FG 1.5 is a field error and sends nothing", async () => {
    open();
    type("SHOPEE", "1.5");
    submit();

    expect(await screen.findByText("Qty harus bilangan bulat")).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
  });

  it("RM 1.255 is a field error and 1.25 is sent", async () => {
    load("rm", [live("SHOPEE", 1)]);
    open("rm");
    type("SHOPEE", "1.255");
    submit();
    expect(await screen.findByText("QTY maksimal dua angka desimal")).toBeTruthy();
    expect(save).not.toHaveBeenCalled();

    type("SHOPEE", "1.25");
    submit();
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(savedCalls()[0]?.[0].channels).toEqual([{ channel_code: "SHOPEE", qty: 1.25 }]);
  });
});

describe("Catat page: total format (BR5, FQ02)", () => {
  const totalCell = () => screen.getByText("Total").closest("tr") as HTMLElement;

  it("RM: an entry of 1.25 renders the total 1,25", () => {
    load("rm", [live("SHOPEE", 1.25)]);
    open("rm");
    expect(within(totalCell()).getByText("1,25")).toBeTruthy();
  });

  it("RM: the total follows a typed quantity with two decimals", () => {
    load("rm", [live("SHOPEE", 1), live("TOKOPEDIA", 0.5)]);
    open("rm");
    type("TOKOPEDIA", "0.75");
    expect(within(totalCell()).getByText("1,75")).toBeTruthy();
  });

  it("FG: the total stays a whole number", () => {
    open("fg");
    expect(within(totalCell()).getByText("17")).toBeTruthy();
    expect(within(totalCell()).queryByText(/,/)).toBeNull();
  });
});

describe("Catat page: read-only rows (AC8, AC10)", () => {
  it("AC8: an inactive channel with a value is read-only with the note Nonaktif", () => {
    load("fg", [live("SHOPEE", 1), live("OFFLINE", 3, { is_active: false })]);
    open();

    expect(qtyInput("OFFLINE").readOnly).toBe(true);
    expect(within(screen.getByText("OFFLINE").closest("tr") as HTMLElement).getByText("Nonaktif")).toBeTruthy();
    expect(qtyInput("SHOPEE").readOnly).toBe(false);
  });

  it("AC10: a locked record is read-only with the pill Terkunci and is not sent", async () => {
    load("fg", [live("SHOPEE", 1), live("ONLINE", 7, { locked_at: LOCKED_AT })]);
    open();

    expect(qtyInput("ONLINE").readOnly).toBe(true);
    expect(within(screen.getByText("ONLINE").closest("tr") as HTMLElement).getByText("Terkunci")).toBeTruthy();
    type("SHOPEE", "2");
    submit();
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(savedCalls()[0]?.[0].channels).toEqual([{ channel_code: "SHOPEE", qty: 2 }]);
  });

  it("AC10: a 409 ISSUANCE_LOCKED shows its message, keeps the typed value, and stays on the page", async () => {
    save.mockRejectedValueOnce(new ApiClientError(409, "Data terkunci", { success: false, code: "ISSUANCE_LOCKED", message: "Data terkunci" }));
    open();
    type("SHOPEE", "20");
    submit();

    expect(await screen.findByText(/terkunci/i)).toBeTruthy();
    expect(qtyInput("SHOPEE").value).toBe("20");
    expect(env.back).not.toHaveBeenCalled();
  });
});

describe("Catat page: server field errors (FF06)", () => {
  it("maps the path of a sent channel to the form row of that channel", async () => {
    save.mockRejectedValueOnce(new ApiClientError(422, "Validasi gagal", {
      success: false, code: "VALIDATION_ERROR", message: "Validasi gagal",
      details: [{ path: ["channels", 0, "qty"], message: "Qty melebihi batas maksimum" }],
    }));
    open();
    type("TOKOPEDIA", "9");
    submit();

    const row = (await screen.findByText("Qty melebihi batas maksimum")).closest("tr") as HTMLElement;
    expect(within(row).getByText("TOKOPEDIA")).toBeTruthy();
  });
});

describe("Catat page: unsaved changes (DS-O05)", () => {
  it("Batal with no change leaves at once", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));

    expect(env.back).toHaveBeenCalledTimes(1);
  });

  it("Batal with a change asks 'Buang perubahan?'; Batal keeps the page, Buang leaves", async () => {
    open();
    type("SHOPEE", "20");
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Buang perubahan?")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(env.back).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Buang" }));
    await waitFor(() => expect(env.back).toHaveBeenCalledTimes(1));
  });

  it("a change of period with typed quantities asks first and keeps the period until Buang", async () => {
    open();
    type("SHOPEE", "20");
    fireEvent.click(screen.getByRole("button", { name: /Oktober 2026/ }));
    fireEvent.click(screen.getByRole("button", { name: "Sep" }));

    const dialog = await screen.findByRole("dialog");
    expect(vi.mocked(useItemIssuanceEntry).mock.calls.at(-1)?.[1]).toMatchObject({ month: 10 });
    fireEvent.click(within(dialog).getByRole("button", { name: "Buang" }));
    await waitFor(() => expect(vi.mocked(useItemIssuanceEntry).mock.calls.at(-1)?.[1]).toMatchObject({ month: 9 }));
  });

  it("a save leaves without asking", async () => {
    open();
    type("SHOPEE", "20");
    submit();

    await waitFor(() => expect(env.back).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opened by a link without history, a leave goes to the list of its type", async () => {
    env.canGoBack = false;
    open("rm");
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));

    expect(env.navigate).toHaveBeenCalledWith({
      to: "/item/issuance/rm", search: { page: 1, take: 25, sortBy: "total_qty", sortOrder: "desc" },
    });
  });
});

describe("Catat page: uncertain outcome (DS-M07)", () => {
  const lose = () => save.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new Error("down")));

  it("shows the warning, makes the form read-only, and offers Kirim Ulang instead of Simpan", async () => {
    lose();
    open();
    type("SHOPEE", "20");
    submit();

    expect(await screen.findByText("Status penyimpanan belum pasti")).toBeTruthy();
    expect(qtyInput("SHOPEE").readOnly).toBe(true);
    expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
    expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
  });

  it("Kirim Ulang sends the same body again and leaves after the answer", async () => {
    lose();
    open();
    type("SHOPEE", "20");
    submit();
    fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));

    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(savedCalls()[1]?.[0]).toEqual(savedCalls()[0]?.[0]);
    await waitFor(() => expect(env.back).toHaveBeenCalledTimes(1));
  });

  it("a rejected resend returns to an editable form with its message", async () => {
    lose();
    save.mockRejectedValueOnce(new ApiClientError(409, "Data terkunci", { success: false, code: "ISSUANCE_LOCKED", message: "Data terkunci" }));
    open();
    type("SHOPEE", "20");
    submit();
    fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));

    expect(await screen.findByText(/terkunci/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Simpan" })).toBeTruthy();
    expect(qtyInput("SHOPEE").readOnly).toBe(false);
  });

  it("a close asks 'Tutup tanpa memastikan status?' and leaves only after Tutup", async () => {
    lose();
    open();
    type("SHOPEE", "20");
    submit();
    await screen.findByText("Status penyimpanan belum pasti");
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Tutup tanpa memastikan status?")).toBeTruthy();
    expect(env.back).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: "Tutup" })); });
    await waitFor(() => expect(env.back).toHaveBeenCalledTimes(1));
  });
});
