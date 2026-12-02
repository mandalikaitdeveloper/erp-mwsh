import { describe, expect, test } from "bun:test";
import {
  FGIssuanceImportRowSchema,
  ResponseFGIssuanceImportPreviewSchema,
  ResponseFGIssuanceImportResultSchema,
} from "./import.schema.ts";

const preview = {
  import_id: "019d3300-0000-7000-8000-000000000001",
  total: 2, valid: 2, invalid: 0, created_at: 1,
  mode: "multi",
  source_rows: 1,
  empty_cells: 0,
  channels: [{ code: "OFFLINE", name: "Offline" }, { code: "ONLINE", name: "Online" }],
  rows: [
    { code: "FG-001", channel_code: "OFFLINE", qty: 0, source_row: 2, errors: [] },
    { code: "FG-001", channel_code: "ONLINE", qty: 12, source_row: 2, errors: [] },
  ],
};

describe("FG multi-channel import contract", () => {
  test("retains channel identity and explicit zero", () => {
    const result = ResponseFGIssuanceImportPreviewSchema.parse(preview);
    expect(result).toMatchObject({ mode: "multi", source_rows: 1, empty_cells: 0 });
    expect(result.rows[0]).toMatchObject({ channel_code: "OFFLINE", qty: 0, source_row: 2 });
  });

  test("requires complete multi metadata and channel membership", () => {
    for (const patch of [
      { channels: undefined }, { source_rows: undefined }, { empty_cells: undefined },
      { channels: [{ code: "ALL", name: "All" }] },
      { channels: [preview.channels[0], preview.channels[0]] },
      { rows: [{ ...preview.rows[0], channel_code: undefined }, preview.rows[1]] },
      { rows: [{ ...preview.rows[0], channel_code: "MISSING" }, preview.rows[1]] },
      { rows: [{ ...preview.rows[0], source_row: undefined }, preview.rows[1]] },
      { rows: [preview.rows[0], preview.rows[0]] },
      { source_rows: 0 }, { empty_cells: 1 },
    ]) {
      expect(ResponseFGIssuanceImportPreviewSchema.safeParse({ ...preview, ...patch }).success).toBe(false);
    }
  });

  test("rejects inconsistent counts and missing mode with multi metadata", () => {
    for (const patch of [{ total: 3 }, { valid: 1 }, { invalid: 1 }, { mode: undefined }]) {
      expect(ResponseFGIssuanceImportPreviewSchema.safeParse({ ...preview, ...patch }).success).toBe(false);
    }
  });

  test("accepts legacy preview without metadata", () => {
    expect(ResponseFGIssuanceImportPreviewSchema.safeParse({
      import_id: preview.import_id, total: 1, valid: 1, invalid: 0, created_at: 1,
      rows: [{ code: "FG-001", qty: 1, errors: [] }],
    }).success).toBe(true);
  });

  test("enforces int32 quantity at CSV and response boundaries", () => {
    for (const qty of ["-1", "1.5", "2147483648", "Infinity", "NaN"]) {
      expect(FGIssuanceImportRowSchema.safeParse({ CODE: "FG-001", QTY: qty }).success).toBe(false);
    }
    expect(FGIssuanceImportRowSchema.parse({ CODE: "FG-001", QTY: "2147483647" }).QTY).toBe(2_147_483_647);
  });

  describe("QTY number cell", () => {
    const messages = (qty: string): string[] => {
      const result = FGIssuanceImportRowSchema.safeParse({ CODE: "FG-001", QTY: qty });
      return result.success ? [] : result.error.issues.map((issue) => issue.message);
    };

    test("reads an integer with spaces around it (BR4)", () => {
      expect(FGIssuanceImportRowSchema.parse({ CODE: "FG-001", QTY: " 12 " }).QTY).toBe(12);
    });

    test("QTY 10000 stays 10000 (BR4)", () => {
      expect(FGIssuanceImportRowSchema.parse({ CODE: "FG-001", QTY: "10000" }).QTY).toBe(10000);
    });

    test("QTY 1 000 is refused with a message that states BR4 (BR5)", () => {
      expect(messages("1 000")).toEqual([
        "Angka '1 000' tidak valid. Pakai koma atau titik untuk desimal, tanpa pemisah ribuan (contoh: 10000 atau 1,5).",
      ]);
    });

    test("QTY 10.000 is ambiguous and names both readings (BR8)", () => {
      expect(messages("10.000")).toEqual(["Angka '10.000' ambigu. Tulis 10000 atau 10."]);
    });

    test("QTY 1,5 stays refused because QTY is an integer", () => {
      expect(messages("1,5")).toEqual(["QTY harus integer"]);
    });
  });

  test("multi results do not fabricate a single ALL channel", () => {
    const result = {
      import_id: preview.import_id, year: 2026, month: 10,
      total: 2, applied: 2, skipped: 0, warnings: [], mode: "multi",
      channel_codes: ["OFFLINE", "ONLINE"], source_rows: 1, empty_cells: 0,
    };
    expect(ResponseFGIssuanceImportResultSchema.safeParse(result).success).toBe(true);
    expect(ResponseFGIssuanceImportResultSchema.safeParse({ ...result, channel_code: "ALL" }).success).toBe(false);
    expect(ResponseFGIssuanceImportResultSchema.safeParse({ ...result, channel_codes: ["ALL"] }).success).toBe(false);
    expect(ResponseFGIssuanceImportResultSchema.safeParse({ ...result, channel_codes: undefined }).success).toBe(false);
    expect(ResponseFGIssuanceImportResultSchema.safeParse({
      import_id: preview.import_id, year: 2026, month: 10,
      total: 1, applied: 1, skipped: 0, warnings: [], channel_code: "ALL",
    }).success).toBe(true);
  });
});
