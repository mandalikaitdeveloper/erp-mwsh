import { describe, expect, it } from "vitest";
import {
  catatFormSchema, catatTotal, mapCatatServerPath, toCatatFormValues, toCatatSaveRequest,
  type CatatEntryChannel,
} from "@/features/item/issuance/catat/catat.schema";

// T15: the form schema and the converter of the Catat page (AC1, AC7, AC8, AC10; BR5, BR6, BR7).
const ITEM_ID = "5f3c1a2e-9b7d-4c1e-8a2b-0d9e8f7a6b51";
const target = { item_id: ITEM_ID, year: 2026, month: 10 };
const LOCKED_AT = new Date("2026-11-01T00:00:00.000Z");

const channel = (code: string, overrides: Partial<CatatEntryChannel> = {}): CatatEntryChannel => ({
  channel_code: code, channel_name: code, is_active: true, qty: null, locked_at: null, ...overrides,
});
const values = (...qty: string[]) => ({ channels: qty.map((text, index) => ({ channel_code: `C${index}`, qty: text })) });

describe("toCatatFormValues", () => {
  it("shows a channel without a record as 0 and keeps the stored value as text", () => {
    const form = toCatatFormValues({ channels: [channel("SHOPEE", { qty: 12 }), channel("TOKOPEDIA")] });

    expect(form).toEqual({ channels: [{ channel_code: "SHOPEE", qty: "12" }, { channel_code: "TOKOPEDIA", qty: "0" }] });
  });
});

describe("toCatatSaveRequest", () => {
  it("AC1: sends only the channels whose value differs from the loaded value", () => {
    const loaded = [channel("SHOPEE", { qty: 12 }), channel("TOKOPEDIA", { qty: 5 })];
    const form = { channels: [{ channel_code: "SHOPEE", qty: "20" }, { channel_code: "TOKOPEDIA", qty: "5" }] };

    const { body, formIndexes } = toCatatSaveRequest(target, loaded, form);

    expect(body).toEqual({ ...target, channels: [{ channel_code: "SHOPEE", qty: 20 }] });
    expect(formIndexes).toEqual([0]);
  });

  it("sends no channel when nothing differs, and treats a 0 without a record as unchanged", () => {
    const loaded = [channel("SHOPEE", { qty: 12 }), channel("TOKOPEDIA")];
    const form = { channels: [{ channel_code: "SHOPEE", qty: "12" }, { channel_code: "TOKOPEDIA", qty: "0" }] };

    expect(toCatatSaveRequest(target, loaded, form).body.channels).toEqual([]);
  });

  it("AC8, AC10: never sends an inactive channel or a locked record, even when its text differs", () => {
    const loaded = [
      channel("OFFLINE", { is_active: false, qty: 3 }),
      channel("ONLINE", { qty: 7, locked_at: LOCKED_AT }),
      channel("SHOPEE", { qty: 1 }),
    ];
    const form = { channels: [
      { channel_code: "OFFLINE", qty: "9" }, { channel_code: "ONLINE", qty: "9" }, { channel_code: "SHOPEE", qty: "2" },
    ] };

    const { body, formIndexes } = toCatatSaveRequest(target, loaded, form);

    expect(body.channels).toEqual([{ channel_code: "SHOPEE", qty: 2 }]);
    expect(formIndexes).toEqual([2]);
  });

  it("reads a decimal comma and keeps the form index of each sent channel", () => {
    const loaded = [channel("A"), channel("B", { qty: 1 }), channel("C")];
    const form = { channels: [
      { channel_code: "A", qty: "0" }, { channel_code: "B", qty: "1,25" }, { channel_code: "C", qty: "4" },
    ] };

    const { body, formIndexes } = toCatatSaveRequest(target, loaded, form);

    expect(body.channels).toEqual([{ channel_code: "B", qty: 1.25 }, { channel_code: "C", qty: 4 }]);
    expect(formIndexes).toEqual([1, 2]);
  });
});

describe("catatFormSchema", () => {
  const issues = (type: "fg" | "rm", ...qty: string[]) => {
    const result = catatFormSchema(type).safeParse(values(...qty));
    return result.success ? [] : result.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message }));
  };

  it("AC7: an FG quantity of 1.5 is a field error and 12 passes", () => {
    expect(issues("fg", "12")).toEqual([]);
    expect(issues("fg", "12", "1.5")).toEqual([{ path: "channels.1.qty", message: "Qty harus bilangan bulat" }]);
  });

  it("AC7: an RM quantity of 1.25 passes and 1.255 is a field error", () => {
    expect(issues("rm", "1.25", "1,25")).toEqual([]);
    expect(issues("rm", "1.255")).toEqual([{ path: "channels.0.qty", message: "QTY maksimal dua angka desimal" }]);
  });

  it("refuses an empty text, a negative number, and text that is not a number", () => {
    expect(issues("fg", "", "-1", "abc")).toEqual([
      { path: "channels.0.qty", message: "Qty wajib diisi" },
      { path: "channels.1.qty", message: "Qty harus berupa angka 0 atau lebih" },
      { path: "channels.2.qty", message: "Qty harus berupa angka 0 atau lebih" },
    ]);
  });
});

describe("catatTotal", () => {
  it("sums the valid quantities and ignores invalid text", () => {
    expect(catatTotal("fg", values("12", "5", "x"))).toBe(17);
  });

  it("does not show a float error for RM decimals", () => {
    expect(catatTotal("rm", values("0.1", "0.2"))).toBe(0.3);
  });
});

describe("mapCatatServerPath", () => {
  it("maps the index of the sent channels back to the form index", () => {
    expect(mapCatatServerPath(["channels", 1, "qty"], [0, 3])).toBe("channels.3.qty");
    expect(mapCatatServerPath("channels.0.qty", [2])).toBe("channels.2.qty");
  });

  it("returns null for a path that is not a channel quantity", () => {
    expect(mapCatatServerPath(["year"], [0])).toBeNull();
    expect(mapCatatServerPath(["channels", 5, "qty"], [0])).toBeNull();
  });
});
