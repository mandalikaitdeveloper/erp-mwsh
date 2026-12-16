import { describe, expect, test } from "bun:test";
import { ResponseProdevFinishSchema } from "./finish.schema.ts";
import { PRODEV_PROJECTION_STATUS, ProdevProjectionStatusEnumSchema } from "../enums.ts";
import * as prodev from "./index.ts";

const response = {
  id: "0b8c3f0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b",
  status: "FINISHED",
  version: 3,
  member_count: 3,
  finished_at: "2026-11-05T00:00:00.000Z",
  finished_by: "lead@b.c",
};

describe("Selesai Proyeksi response (BR13)", () => {
  test("returns the finished Projection", () => {
    const parsed = ResponseProdevFinishSchema.parse(response);
    expect(parsed.status).toBe("FINISHED");
    expect(parsed.finished_at).toBeInstanceOf(Date);
  });

  test("only FINISHED is a valid result", () => {
    expect(ResponseProdevFinishSchema.safeParse({ ...response, status: "OPEN" }).success).toBe(false);
    expect(ResponseProdevFinishSchema.safeParse({ ...response, finished_at: null }).success).toBe(false);
    expect(ResponseProdevFinishSchema.safeParse({ ...response, member_count: "3" }).success).toBe(false);
  });
});

describe("Projection status enum", () => {
  test("matches the Prisma enum ProdevProjectionStatus", () => {
    expect([...PRODEV_PROJECTION_STATUS]).toEqual(["OPEN", "FINISHED"]);
    expect(ProdevProjectionStatusEnumSchema.safeParse("FINISHED").success).toBe(true);
    expect(ProdevProjectionStatusEnumSchema.safeParse("DONE").success).toBe(false);
  });
});

describe("prodev index", () => {
  test("re-exports every endpoint schema", () => {
    for (const name of [
      "RequestProdevProjectionSchema", "RequestUpdateProdevProjectionSchema", "QueryProdevProjectionSchema",
      "QueryProdevFgOptionSchema", "QueryProdevComponentOptionSchema", "RequestProdevRunSchema", "RequestProdevForecastAdjustSchema",
      "QueryProdevRecommendationSchema", "RequestProdevCorrectionsSchema", "RequestProdevWorkOrderUpsertSchema",
      "RequestProdevWorkOrderDiscardSchema", "ResponseProdevFinishSchema",
    ]) {
      expect(Object.keys(prodev)).toContain(name);
    }
  });
});
