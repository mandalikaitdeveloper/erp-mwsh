import { describe, expect, test } from "bun:test";
import {
  ParamFGIssuanceSchema,
  QueryFGIssuanceSchema,
  QueryFGIssuanceRekapSchema,
  RequestFGIssuanceSchema,
  RequestFGIssuanceLockSchema,
  ResponseFGIssuanceSchema,
  ResponseFGIssuanceRekapSchema,
  type ParamFGIssuanceDTO,
  type QueryFGIssuanceDTO,
  type RequestFGIssuanceDTO,
  type ResponseFGIssuanceDTO,
} from "./fg/issuance.schema.ts";
import {
  FG_ISSUANCE_IMPORT_HEADERS,
  FGIssuanceImportRowSchema,
  ResponseFGIssuanceImportStatusSchema,
} from "./fg/import/import.schema.ts";
import {
  ParamIssuanceChannelSchema,
  QueryIssuanceChannelSchema,
  RequestIssuanceChannelSchema,
  ResponseIssuanceChannelSchema,
  type ParamIssuanceChannelDTO,
  type QueryIssuanceChannelDTO,
  type RequestIssuanceChannelDTO,
  type ResponseIssuanceChannelDTO,
} from "./channel/channel.schema.ts";
import {
  ParamRMIssuanceSchema,
  QueryRMIssuanceSchema,
  RequestRMIssuanceSchema,
  ResponseRMIssuanceSchema,
  type ParamRMIssuanceDTO,
  type QueryRMIssuanceDTO,
  type RequestRMIssuanceDTO,
  type ResponseRMIssuanceDTO,
} from "./rm/issuance.schema.ts";
import {
  RM_ISSUANCE_IMPORT_HEADERS,
  RMIssuanceImportRowSchema,
} from "./rm/import/import.schema.ts";
import {
  RM_IMPORT_HEADERS,
  RMImportRowSchema,
} from "../rm/import/import.schema.ts";
import {
  QueryRMSchema,
  RequestRMBulkForecastSchema,
  RequestRMSchema,
} from "../rm/rm.schema.ts";

const expectSchemaPair = <Schema, DTO>(schema: Schema, _dto?: DTO): void => {
  expect(schema).toBeDefined();
};

describe("issuance contract exports", () => {
  test("exports four schema and DTO pairs for FG issuance", () => {
    expectSchemaPair<typeof RequestFGIssuanceSchema, RequestFGIssuanceDTO>(RequestFGIssuanceSchema);
    expectSchemaPair<typeof ResponseFGIssuanceSchema, ResponseFGIssuanceDTO>(ResponseFGIssuanceSchema);
    expectSchemaPair<typeof QueryFGIssuanceSchema, QueryFGIssuanceDTO>(QueryFGIssuanceSchema);
    expectSchemaPair<typeof ParamFGIssuanceSchema, ParamFGIssuanceDTO>(ParamFGIssuanceSchema);
  });

  test("exports four schema and DTO pairs for RM issuance", () => {
    expectSchemaPair<typeof RequestRMIssuanceSchema, RequestRMIssuanceDTO>(RequestRMIssuanceSchema);
    expectSchemaPair<typeof ResponseRMIssuanceSchema, ResponseRMIssuanceDTO>(ResponseRMIssuanceSchema);
    expectSchemaPair<typeof QueryRMIssuanceSchema, QueryRMIssuanceDTO>(QueryRMIssuanceSchema);
    expectSchemaPair<typeof ParamRMIssuanceSchema, ParamRMIssuanceDTO>(ParamRMIssuanceSchema);
  });

  test("exports four schema and DTO pairs for issuance channels", () => {
    expectSchemaPair<typeof RequestIssuanceChannelSchema, RequestIssuanceChannelDTO>(RequestIssuanceChannelSchema);
    expectSchemaPair<typeof ResponseIssuanceChannelSchema, ResponseIssuanceChannelDTO>(ResponseIssuanceChannelSchema);
    expectSchemaPair<typeof QueryIssuanceChannelSchema, QueryIssuanceChannelDTO>(QueryIssuanceChannelSchema);
    expectSchemaPair<typeof ParamIssuanceChannelSchema, ParamIssuanceChannelDTO>(ParamIssuanceChannelSchema);
  });
});

describe("issuance quantity contracts", () => {
  test("accepts representative FG integer request", () => {
    expect(RequestFGIssuanceSchema.parse({
      fg_slug: "fg-a",
      year: 2026,
      month: 7,
      channels: [{ channel_code: "WEB", qty: 2 }],
    }).channels[0]?.qty).toBe(2);
  });

  test("rejects decimal FG issuance quantities", () => {
    expect(RequestFGIssuanceSchema.safeParse({
      fg_slug: "fg-a", year: 2026, month: 7,
      channels: [{ channel_code: "WEB", qty: 1.5 }],
    }).success).toBe(false);
  });

  test("accepts finite nonnegative RM quantities with at most two decimals", () => {
    for (const qty of [0, 1, 1.1, 1.15, 2.51, 10.01]) {
      expect(RequestRMIssuanceSchema.safeParse({
        rm_slug: "rm-a", year: 2026, month: 7,
        channels: [{ channel_code: "WEB", qty }],
      }).success).toBe(true);
    }
  });

  test("rejects invalid RM JSON quantities", () => {
    for (const qty of [-0.01, 1.001, 1.234, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(RequestRMIssuanceSchema.safeParse({
        rm_slug: "rm-a", year: 2026, month: 7,
        channels: [{ channel_code: "WEB", qty }],
      }).success).toBe(false);
    }
  });

  test("rejects non-number RM JSON quantities", () => {
    for (const qty of ["", null, true, false, "1", "1.15"]) {
      expect(RequestRMIssuanceSchema.safeParse({
        rm_slug: "rm-a", year: 2026, month: 7,
        channels: [{ channel_code: "WEB", qty }],
      }).success).toBe(false);
    }
  });

  test("validates normalized RM CSV quantities with the same precision rules", () => {
    for (const qty of ["0", "1", "1.1", "1.15", "2.51", "10.01"]) {
      const result = RMIssuanceImportRowSchema.safeParse({ BARCODE: "RM-001", QTY: qty });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data.QTY).toBe(Number(qty));
    }
    for (const qty of ["-0.01", "1.001", "1.234", Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(RMIssuanceImportRowSchema.safeParse({ BARCODE: "RM-001", QTY: qty }).success).toBe(false);
    }
  });
});

describe("FG contract behavior", () => {
  test("parses representative list, rekap, and lock contracts", () => {
    expect(QueryFGIssuanceSchema.parse({ start_year: "2026", start_month: "7" })).toMatchObject({ start_year: 2026, start_month: 7 });
    expect(QueryFGIssuanceRekapSchema.parse({ year: "2026", month: "7" })).toMatchObject({ year: 2026, month: 7 });
    expect(RequestFGIssuanceLockSchema.parse({ fg_slug: "fg-a", year: 2026, month: 7, action: "lock" })).not.toHaveProperty("channel_code");

    const common = {
      fg_slug: "fg-a", fg_code: "FG-001", fg_name: "Parfum", fg_size: 50,
      total_qty: 2, locked_at: null, locked_by: null,
    };
    expect(ResponseFGIssuanceSchema.safeParse({
      ...common, period_qtys: [{ year: 2026, month: 7, qty: 2 }],
      channels: [{ code: "WEB", name: "Web" }], updated_at: "2026-07-23T00:00:00.000Z",
    }).success).toBe(true);
    expect(ResponseFGIssuanceRekapSchema.safeParse({
      ...common, channels: [{ channel_code: "WEB", channel_name: "Web", qty: 2 }],
    }).success).toBe(true);
  });

  test("preserves CODE,QTY import behavior and status result semantics", () => {
    expect(Object.values(FG_ISSUANCE_IMPORT_HEADERS)).toEqual(["CODE", "QTY"]);
    expect(FGIssuanceImportRowSchema.parse({ CODE: "FG-001", QTY: "2" })).toEqual({ CODE: "FG-001", QTY: 2 });
    expect(ResponseFGIssuanceImportStatusSchema.parse({
      import_id: "550e8400-e29b-41d4-a716-446655440000", state: "completed", progress: 100,
    }).result).toBeUndefined();
  });
});

describe("RM contract behavior", () => {
  test("requires stable RM identity and representative response fields", () => {
    const response = {
      rm_slug: "rm-a", rm_barcode: "RM-001", rm_name: "Alcohol", rm_unit: "L",
      period_qtys: [{ year: 2026, month: 7, qty: 1.15 }],
      channels: [{ code: "WEB", name: "Web" }], total_qty: 1.15,
      locked_at: null, locked_by: null, updated_at: "2026-07-23T00:00:00.000Z",
    };
    expect(ResponseRMIssuanceSchema.safeParse(response).success).toBe(true);
    expect(ResponseRMIssuanceSchema.safeParse({ ...response, rm_slug: undefined }).success).toBe(false);
  });

  test("parses eligibility query booleans", () => {
    expect(QueryRMSchema.parse({ is_others: "true" }).is_others).toBe(true);
    expect(QueryRMSchema.parse({ is_others: "false" }).is_others).toBe(false);
    expect(QueryRMSchema.safeParse({ is_others: "invalid" }).success).toBe(false);
  });

  test("bounds bulk eligibility actions to 1 through 500 slugs", () => {
    const slugs = Array.from({ length: 500 }, (_, index) => `rm-${index}`);
    expect(RequestRMBulkForecastSchema.safeParse({ slugs: [], is_others: true }).success).toBe(false);
    expect(RequestRMBulkForecastSchema.safeParse({ slugs: ["rm-a"], is_others: true }).success).toBe(true);
    expect(RequestRMBulkForecastSchema.safeParse({ slugs, is_others: false }).success).toBe(true);
    expect(RequestRMBulkForecastSchema.safeParse({ slugs: [...slugs, "rm-500"], is_others: false }).success).toBe(false);
  });

  test("defaults create eligibility without injecting it into partial updates", () => {
    const required = { name: "Alcohol", unit: "L" };
    expect(RequestRMSchema.parse(required).is_others).toBe(false);
    expect(RequestRMSchema.partial().parse({ name: "Updated" })).not.toHaveProperty("is_others");
    expect(RequestRMSchema.partial().parse({ is_others: true }).is_others).toBe(true);
    expect(RequestRMSchema.partial().parse({ is_others: false }).is_others).toBe(false);
  });
});

describe("boolean query filters", () => {
  test("parses issuance channel active true and false exactly", () => {
    expect(QueryIssuanceChannelSchema.parse({ is_active: "true" }).is_active).toBe(true);
    expect(QueryIssuanceChannelSchema.parse({ is_active: "false" }).is_active).toBe(false);
    expect(QueryIssuanceChannelSchema.safeParse({ is_active: "invalid" }).success).toBe(false);
  });

  test("retains native booleans for channel and RM filters", () => {
    expect(QueryIssuanceChannelSchema.parse({ is_active: false }).is_active).toBe(false);
    expect(QueryRMSchema.parse({ is_others: true }).is_others).toBe(true);
  });
});

describe("issuance import contracts", () => {
  test("uses exactly BARCODE,QTY for RM issuance imports", () => {
    expect(Object.values(RM_ISSUANCE_IMPORT_HEADERS)).toEqual(["BARCODE", "QTY"]);
    expect(Object.keys(RMIssuanceImportRowSchema.shape)).toEqual(["BARCODE", "QTY"]);
  });

  test("rejects formula-like RM barcodes but accepts ordinary barcodes", () => {
    expect(RMIssuanceImportRowSchema.safeParse({ BARCODE: "RM-001", QTY: "1.15" }).success).toBe(true);
    for (const barcode of ["'RM", "=RM", "+RM", "-RM", "@RM", "\tRM", "\rRM"]) {
      expect(RMIssuanceImportRowSchema.safeParse({ BARCODE: barcode, QTY: "1.15" }).success).toBe(false);
    }
  });

  test("normalizes barcode whitespace before formula validation", () => {
    const parsed = RMIssuanceImportRowSchema.parse({ BARCODE: "  RM-001  ", QTY: "1.15" });
    expect(parsed.BARCODE).toBe("RM-001");

    for (const whitespace of [" ", "   ", "\n", "\u00a0", "\t", "\r"]) {
      for (const prefix of ["'", "=", "+", "-", "@"]) {
        expect(RMIssuanceImportRowSchema.safeParse({
          BARCODE: `${whitespace}${prefix}RM`,
          QTY: "1.15",
        }).success).toBe(false);
      }
    }
  });

  test("parses trimmed case-insensitive OTHERS values", () => {
    const row = RMImportRowSchema.parse({
      SLUG: "",
      BARCODE: "RM-001",
      "MATERIAL NAME": "Alcohol",
      CATEGORY: "Solvent",
      UOM: "L",
      MOQ: 0,
      "MIN STOCK": 0,
      "LEAD TIME": 0,
      SUPPLIER: "",
      PRICE: 0,
      "OTHERS": " true ",
    });

    expect(row[RM_IMPORT_HEADERS.others]).toBe(true);
  });

  test("preserves blank OTHERS as undefined", () => {
    const row = RMImportRowSchema.parse({
      SLUG: "",
      BARCODE: "RM-001",
      "MATERIAL NAME": "Alcohol",
      CATEGORY: "Solvent",
      UOM: "L",
      MOQ: 0,
      "MIN STOCK": 0,
      "LEAD TIME": 0,
      SUPPLIER: "",
      PRICE: 0,
      "OTHERS": "   ",
    });

    expect(row[RM_IMPORT_HEADERS.others]).toBeUndefined();
  });

  test("preserves RM CSV blank numeric defaults and optional z value", () => {
    const row = RMImportRowSchema.parse({
      SLUG: "",
      BARCODE: "RM-001",
      "MATERIAL NAME": "Alcohol",
      CATEGORY: "Solvent",
      UOM: "L",
      MOQ: "",
      "MIN STOCK": "",
      "LEAD TIME": "",
      SUPPLIER: "",
      PRICE: "",
      Z_VALUE: "",
    });

    expect(row.MOQ).toBe(0);
    expect(row["MIN STOCK"]).toBe(0);
    expect(row["LEAD TIME"]).toBe(0);
    expect(row.PRICE).toBe(0);
    expect(row.Z_VALUE).toBeUndefined();
  });

  test("parses FALSE and rejects invalid OTHERS values", () => {
    const base = {
      SLUG: "", BARCODE: "RM-001", "MATERIAL NAME": "Alcohol", CATEGORY: "Solvent",
      UOM: "L", MOQ: 0, "MIN STOCK": 0, "LEAD TIME": 0, SUPPLIER: "", PRICE: 0,
    };
    expect(RMImportRowSchema.parse({ ...base, "OTHERS": " false " })[RM_IMPORT_HEADERS.others]).toBe(false);
    expect(RMImportRowSchema.safeParse({ ...base, "OTHERS": "YES" }).success).toBe(false);
  });
});
