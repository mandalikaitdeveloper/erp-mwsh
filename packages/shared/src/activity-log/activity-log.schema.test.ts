import { describe, expect, test } from "bun:test";
import { RequestActivityLogSchema, ResponseActivityLogListSchema } from "./activity-log.schema.js";

const parse = (value: unknown) => RequestActivityLogSchema.safeParse(value);

describe("RequestActivityLogSchema (BR5: only olderThan with days >= 365)", () => {
  test("accepts olderThan with 365 days", () => {
    expect(parse({ mode: "olderThan", days: 365 }).success).toBe(true);
  });

  test("refuses olderThan with 364 days and names the minimum", () => {
    const result = parse({ mode: "olderThan", days: 364 });

    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toBe("days minimal 365");
  });

  test("refuses olderThan with 0 days", () => {
    expect(parse({ mode: "olderThan", days: 0 }).success).toBe(false);
  });

  test("accepts olderThan with the maximum of 36500 days", () => {
    expect(parse({ mode: "olderThan", days: 36500 }).success).toBe(true);
  });

  test("refuses olderThan with 36501 days and names the maximum", () => {
    const result = parse({ mode: "olderThan", days: 36501 });

    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toBe("days maksimal 36500");
  });

  test("refuses mode all", () => {
    expect(parse({ mode: "all" }).success).toBe(false);
  });

  test("refuses a non-integer days", () => {
    expect(parse({ mode: "olderThan", days: 365.5 }).success).toBe(false);
  });

  test("refuses olderThan without days", () => {
    expect(parse({ mode: "olderThan" }).success).toBe(false);
  });
});

const listResponse = (overrides: Record<string, unknown> = {}) => ({
  items: [],
  total: 0,
  page: 1,
  take: 20,
  query: { page: 1, take: 20 },
  ...overrides,
});

describe("ResponseActivityLogListSchema (BR9: total_capped marks a bounded total)", () => {
  test("keeps total_capped true", () => {
    const result = ResponseActivityLogListSchema.safeParse(listResponse({ total: 10000, total_capped: true }));

    expect(result.success).toBe(true);
    if (result.success) expect(result.data.total_capped).toBe(true);
  });

  test("accepts a list without total_capped (additive optional field)", () => {
    const result = ResponseActivityLogListSchema.safeParse(listResponse());

    expect(result.success).toBe(true);
    if (result.success) expect(result.data.total_capped).toBeUndefined();
  });

  test("refuses a non-boolean total_capped", () => {
    expect(ResponseActivityLogListSchema.safeParse(listResponse({ total_capped: "true" })).success).toBe(false);
  });
});
