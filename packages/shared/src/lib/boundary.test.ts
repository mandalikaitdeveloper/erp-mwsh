import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { zDate, zQueryBool, zQueryNumber } from "./boundary.js";

describe("explicit boundary schemas", () => {
  test("query number accepts numeric URL strings and native numbers", () => {
    expect(zQueryNumber.parse("25")).toBe(25);
    expect(zQueryNumber.parse(25)).toBe(25);
  });

  test("query number rejects blank, non-numeric, and boolean input", () => {
    expect(zQueryNumber.safeParse("").success).toBe(false);
    expect(zQueryNumber.safeParse("abc").success).toBe(false);
    expect(zQueryNumber.safeParse(true).success).toBe(false);
    expect(zQueryNumber.safeParse("0x10").success).toBe(false);
    expect(zQueryNumber.safeParse("1e2").success).toBe(false);
    expect(zQueryNumber.safeParse(Number.NaN).success).toBe(false);
    expect(zQueryNumber.safeParse(Number.POSITIVE_INFINITY).success).toBe(false);
  });

  test("query number accepts signed decimal values and surrounding whitespace", () => {
    expect(zQueryNumber.parse(" -1.25 ")).toBe(-1.25);
    expect(zQueryNumber.parse("+.5")).toBe(0.5);
  });

  test("optional query number accepts an omitted value", () => {
    const schema = z.object({ page: zQueryNumber.optional() });
    expect(schema.parse({})).toEqual({});
  });

  test("query boolean accepts only booleans and true/false URL strings", () => {
    expect(zQueryBool.parse("true")).toBe(true);
    expect(zQueryBool.parse("false")).toBe(false);
    expect(zQueryBool.parse(true)).toBe(true);
    expect(zQueryBool.safeParse("1").success).toBe(false);
  });

  test("date boundary accepts native and wire dates and rejects invalid strings", () => {
    const native = new Date("2026-08-21T00:00:00.000Z");
    expect(zDate.parse(native)).toEqual(native);
    expect(zDate.parse("2026-08-21T00:00:00.000Z")).toEqual(native);
    expect(zDate.safeParse("not-a-date").success).toBe(false);
    expect(zDate.safeParse(new Date("invalid")).success).toBe(false);
    expect(zDate.safeParse("2026-02-29").success).toBe(false);
    expect(zDate.safeParse("2026-02-30").success).toBe(false);
    expect(zDate.safeParse("2026-02-30T00:00:00Z").success).toBe(false);
    expect(zDate.parse("2028-02-29")).toEqual(new Date("2028-02-29"));
    expect(zDate.safeParse("08/21/2026").success).toBe(false);
    expect(zDate.safeParse("2026-08-21T10:00:00").success).toBe(false);
  });
});
