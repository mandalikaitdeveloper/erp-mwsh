import { describe, expect, test } from "bun:test";
import {
  ParamFGIssuanceSchema,
  QueryFGIssuanceSchema,
  RequestFGIssuanceSchema,
  ResponseFGIssuanceSchema,
  type ParamFGIssuanceDTO,
  type QueryFGIssuanceDTO,
  type RequestFGIssuanceDTO,
  type ResponseFGIssuanceDTO,
} from "./fg/issuance.schema.ts";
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
  test("rejects decimal FG issuance quantities", () => {
    expect(RequestFGIssuanceSchema.safeParse({
      fg_slug: "fg-a",
      year: 2026,
      month: 7,
      channels: [{ channel_code: "WEB", qty: 1.5 }],
    }).success).toBe(false);
  });

  test("accepts RM issuance quantities with two decimal places", () => {
    expect(RequestRMIssuanceSchema.safeParse({
      rm_slug: "rm-a",
      year: 2026,
      month: 7,
      channels: [{ channel_code: "WEB", qty: 1.25 }],
    }).success).toBe(true);
  });

  test("rejects RM issuance quantities with more than two decimal places", () => {
    expect(RequestRMIssuanceSchema.safeParse({
      rm_slug: "rm-a",
      year: 2026,
      month: 7,
      channels: [{ channel_code: "WEB", qty: 1.234 }],
    }).success).toBe(false);
  });
});

describe("issuance import contracts", () => {
  test("uses exactly BARCODE,QTY for RM issuance imports", () => {
    expect(Object.values(RM_ISSUANCE_IMPORT_HEADERS)).toEqual(["BARCODE", "QTY"]);
    expect(Object.keys(RMIssuanceImportRowSchema.shape)).toEqual(["BARCODE", "QTY"]);
  });

  test("parses trimmed case-insensitive CAN FORECAST values", () => {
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
      "CAN FORECAST": " true ",
    });

    expect(row[RM_IMPORT_HEADERS.canForecast]).toBe(true);
  });

  test("preserves blank CAN FORECAST as undefined", () => {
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
      "CAN FORECAST": "   ",
    });

    expect(row[RM_IMPORT_HEADERS.canForecast]).toBeUndefined();
  });
});
