// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ResponseItemIssuanceEntryFgSchema, ResponseItemIssuanceEntryRmSchema, ResponseSaveItemIssuanceFgSchema,
} from "@erp/shared/item/issuance/issuance.schema";
import { CatatPanel } from "@/features/item/issuance/catat/catat-panel";
import { useFormItemIssuance, useItemIssuanceEligibleItems, useItemIssuanceEntry } from "@/features/item/issuance/use.issuance";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { queryStub } from "../../fixtures";
import { GOR_ID, MYS_ID } from "../ui/issuance-fixtures";

// T16: the Catat side panel (ui.md → Catat side panel). It keeps the T15 cases of the former Catat page (N7).
// The mutation hook and the entry query are mocked; the form is real.
vi.mock("@tanstack/react-router", async () => (await import("../ui/issuance-fixtures")).routerMock(() => ({})));
vi.mock("@/features/item/issuance/use.issuance", () => ({
  useItemIssuanceEntry: vi.fn(),
  useFormItemIssuance: vi.fn(),
  useItemIssuanceEligibleItems: vi.fn(),
}));

const LOCKED_AT = "2026-11-01T00:00:00.000Z";
const save = vi.fn();
const onClose = vi.fn();
const entryResult = queryStub<unknown>(undefined);
const PANEL = "Catat Issuance Finish Goods";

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
const open = (type: "fg" | "rm" = "fg", target: Record<string, unknown> = { item_id: GOR_ID, year: 2026, month: 10 }) =>
  render(<CatatPanel type={type} target={target} onClose={onClose} />);
const panel = () => screen.getByRole("dialog", { name: PANEL });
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
  save.mockReset();
  onClose.mockReset();
  save.mockImplementation(async () => savedBody());
  vi.mocked(useFormItemIssuance).mockReturnValue({ save: { mutateAsync: save, isPending: false } } as never);
  vi.mocked(useItemIssuanceEligibleItems).mockReturnValue(queryStub([]) as never);
  load("fg");
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("Catat panel: side panel shell (AC29, AC31)", () => {
  it("AC29: opens as a side panel with Item, Periode, and one quantity per channel", () => {
    open();

    expect(panel()).toBeTruthy();
    expect(within(panel()).queryByText("Item *")).toBeNull();
    expect(within(panel()).queryByText("Periode *")).toBeNull();
    for (const text of ["Item", "Periode"]) {
      const label = within(panel()).getByText(text, { selector: "label" });
      expect(label.querySelector("span")?.textContent).toBe("*");
    }
    expect(qtyInput("SHOPEE").value).toBe("12");
    expect(qtyInput("TOKOPEDIA").value).toBe("5");
  });

  it("AC31: Esc with a changed quantity asks 'Buang perubahan?' and keeps the panel", async () => {
    open();
    type("SHOPEE", "20");
    fireEvent.keyDown(panel(), { key: "Escape" });

    const ask = await screen.findByRole("dialog", { name: "Buang perubahan?" });
    expect(within(ask).getByText("Qty yang belum disimpan akan hilang.")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("Catat panel: load and save", () => {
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
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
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

describe("Catat panel: pending save (DS-O05, FU04)", () => {
  it("makes the quantity fields read-only while the save runs, so a late edit cannot be lost", async () => {
    vi.mocked(useFormItemIssuance).mockReturnValue({ save: { mutateAsync: save, isPending: true } } as never);
    open();

    expect(screen.getByRole("button", { name: "Menyimpan..." })).toBeTruthy();
    expect(qtyInput("SHOPEE").readOnly).toBe(true);
    expect(qtyInput("TOKOPEDIA").readOnly).toBe(true);
  });
});

describe("Catat panel: period limit (AC6)", () => {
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

describe("Catat panel: quantity rules (AC7)", () => {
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

describe("Catat panel: total format (BR5, FQ02)", () => {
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

describe("Catat panel: read-only rows (AC8, AC10, AC32)", () => {
  it("AC8: an inactive channel with a value is read-only with the note Nonaktif", () => {
    load("fg", [live("SHOPEE", 1), live("OFFLINE", 3, { is_active: false })]);
    open();

    expect(qtyInput("OFFLINE").readOnly).toBe(true);
    expect(within(screen.getByText("OFFLINE").closest("tr") as HTMLElement).getByText("Nonaktif")).toBeTruthy();
    expect(qtyInput("SHOPEE").readOnly).toBe(false);
  });

  it("AC32: October 2026 locked for channel ONLINE is read-only with Terkunci and is not sent", async () => {
    load("fg", [live("SHOPEE", 1), live("ONLINE", 7, { locked_at: LOCKED_AT })]);
    open();

    expect(qtyInput("ONLINE").readOnly).toBe(true);
    expect(within(screen.getByText("ONLINE").closest("tr") as HTMLElement).getByText("Terkunci")).toBeTruthy();
    type("SHOPEE", "2");
    submit();
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(savedCalls()[0]?.[0].channels).toEqual([{ channel_code: "SHOPEE", qty: 2 }]);
  });

  it("AC10: a 409 ISSUANCE_LOCKED shows its message, keeps the typed value, and stays in the panel", async () => {
    save.mockRejectedValueOnce(new ApiClientError(409, "Data terkunci", { success: false, code: "ISSUANCE_LOCKED", message: "Data terkunci" }));
    open();
    type("SHOPEE", "20");
    submit();

    expect(await screen.findByText(/terkunci/i)).toBeTruthy();
    expect(qtyInput("SHOPEE").value).toBe("20");
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("Catat panel: server field errors (FF06)", () => {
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

describe("Catat panel: unsaved changes (DS-O05)", () => {
  it("Batal with no change closes the panel at once", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Batal with a change asks 'Buang perubahan?'; Batal keeps the panel, Buang closes it", async () => {
    open();
    type("SHOPEE", "20");
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));

    const dialog = await screen.findByRole("dialog", { name: "Buang perubahan?" });
    expect(within(dialog).getByText("Buang perubahan?")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Buang perubahan?" })).toBeNull());
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Buang perubahan?" })).getByRole("button", { name: "Buang" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("a change of period with typed quantities asks first and keeps the period until Buang", async () => {
    open();
    type("SHOPEE", "20");
    fireEvent.click(screen.getByRole("button", { name: /Oktober 2026/ }));
    fireEvent.click(screen.getByRole("button", { name: "Sep" }));

    const dialog = await screen.findByRole("dialog", { name: "Buang perubahan?" });
    expect(vi.mocked(useItemIssuanceEntry).mock.calls.at(-1)?.[1]).toMatchObject({ month: 10 });
    fireEvent.click(within(dialog).getByRole("button", { name: "Buang" }));
    await waitFor(() => expect(vi.mocked(useItemIssuanceEntry).mock.calls.at(-1)?.[1]).toMatchObject({ month: 9 }));
  });

  it("a save closes the panel without asking", async () => {
    open();
    type("SHOPEE", "20");
    submit();

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("dialog", { name: "Buang perubahan?" })).toBeNull();
  });
});

describe("Catat panel: URL target change while mounted (DS-O05)", () => {
  const entryFor = (itemId: string, sku: string, name: string) =>
    ResponseItemIssuanceEntryFgSchema.parse({ item_id: itemId, sku, name, year: 2026, month: 10, channels: BASE });

  it("follows a new URL target: the entry query and the shown item move to the new target", () => {
    vi.mocked(useItemIssuanceEntry).mockImplementation(((_type: "fg" | "rm", params?: { item_id: string }) => ({
      ...entryResult,
      ...queryStub(params?.item_id === MYS_ID
        ? entryFor(MYS_ID, "MYS-30", "MYSTIQUE 30ML")
        : entryFor(GOR_ID, "GOR-30", "GORGEOUS TUBEROSE 30ML")),
    })) as never);
    const { rerender } = render(<CatatPanel type="fg" target={{ item_id: GOR_ID, year: 2026, month: 10 }} onClose={onClose} />);
    expect(screen.getByText("GOR-30 — GORGEOUS TUBEROSE 30ML")).toBeTruthy();

    rerender(<CatatPanel type="fg" target={{ item_id: MYS_ID, year: 2026, month: 10 }} onClose={onClose} />);

    expect(screen.getByText("MYS-30 — MYSTIQUE 30ML")).toBeTruthy();
    expect(vi.mocked(useItemIssuanceEntry).mock.calls.at(-1)).toEqual(["fg", { item_id: MYS_ID, year: 2026, month: 10 }]);
  });
});

describe("Catat panel: uncertain outcome (DS-M07)", () => {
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

  it("Kirim Ulang sends the same body again and closes the panel after the answer", async () => {
    lose();
    open();
    type("SHOPEE", "20");
    submit();
    fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));

    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(savedCalls()[1]?.[0]).toEqual(savedCalls()[0]?.[0]);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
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

  it("a close asks 'Tutup tanpa memastikan status?' and closes only after Tutup", async () => {
    lose();
    open();
    type("SHOPEE", "20");
    submit();
    await screen.findByText("Status penyimpanan belum pasti");
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));

    const dialog = await screen.findByRole("dialog", { name: "Tutup tanpa memastikan status?" });
    expect(within(dialog).getByText("Tutup tanpa memastikan status?")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: "Tutup" })); });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});
