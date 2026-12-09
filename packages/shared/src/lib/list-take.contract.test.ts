import { describe, expect, test } from "bun:test";
import type { z } from "zod";
import { QueryItemStockSchema } from "../warehouse/stock/stock/stock.schema.ts";
import { QueryOutletStockSchema, QueryOutletStockDetailSchema } from "../outlet/stock/stock.schema.ts";
import { QueryStockOpnameSchema } from "../warehouse/stock-opname/stock-opname.schema.ts";
import { QueryQCIncomingSchema } from "../qc/incoming/incoming.schema.ts";
import { QueryQCIssueSchema } from "../qc/issue/issue.schema.ts";
import { QueryQCHandoverSchema } from "../qc/handover/handover.schema.ts";
import { QueryForecastHistorySchema } from "../forecast/settings/history.schema.ts";
import { QueryRmAnchorGroupSchema } from "../forecast/rm/anchor-group.schema.ts";
import { QueryRmForecastBufferSchema } from "../forecast/rm/buffer.schema.ts";
import { QueryIntegrationClientSchema, QueryIntegrationStockLocationOptionSchema } from "../integration/client/client.schema.ts";
import { QueryActAsTargetSchema } from "../me/act-as/act-as.schema.ts";
import { QueryProdevProjectionSchema } from "../prodev/projection.schema.ts";
import { QueryProdevRecommendationSchema } from "../prodev/recommendation.schema.ts";
import { QueryProdevFgOptionSchema } from "../prodev/options.schema.ts";
import { QueryUserSchema } from "../user/user.schema.ts";

// ADR 0026: every paged list takes 1-500 with default 25.
const lists: Array<[string, z.ZodType<{ take?: number }>]> = [
  ["warehouse item stock", QueryItemStockSchema],
  ["outlet stock summary", QueryOutletStockSchema],
  ["outlet stock detail", QueryOutletStockDetailSchema],
  ["stock opname list", QueryStockOpnameSchema],
  ["qc incoming", QueryQCIncomingSchema],
  ["qc issue", QueryQCIssueSchema],
  ["qc handover", QueryQCHandoverSchema],
  ["forecast history", QueryForecastHistorySchema],
  ["anchor group", QueryRmAnchorGroupSchema],
  ["forecast buffer", QueryRmForecastBufferSchema],
  ["integration client", QueryIntegrationClientSchema],
  ["act-as targets", QueryActAsTargetSchema],
  ["prodev projection", QueryProdevProjectionSchema],
  ["prodev recommendation", QueryProdevRecommendationSchema],
  ["user", QueryUserSchema],
];

describe("paged list take (ADR 0026)", () => {
  for (const [name, schema] of lists) {
    test(`${name}: take 500 passes, 501 and 0 fail, default 25`, () => {
      expect(schema.parse({ take: "500" }).take).toBe(500);
      expect(schema.parse({ take: 500 }).take).toBe(500);
      expect(schema.safeParse({ take: "501" }).success).toBe(false);
      expect(schema.safeParse({ take: "0" }).success).toBe(false);
      expect(schema.parse({}).take).toBe(25);
    });
  }

  test("out-of-scope option lookups keep 1-100", () => {
    expect(QueryProdevFgOptionSchema.safeParse({ take: "101" }).success).toBe(false);
    expect(QueryIntegrationStockLocationOptionSchema.safeParse({ take: "101" }).success).toBe(false);
  });
});
