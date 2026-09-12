import { describe, expect, test } from "bun:test";
import { RequestDivisionSchema } from "./division.schema.ts";

describe("RequestDivisionSchema", () => {
  test("trims the name and strips an unknown slug", () => {
    expect(
      RequestDivisionSchema.parse({
        name: "  Operasional  ",
        slug: "manual",
      }),
    ).toEqual({ name: "Operasional" });
  });

  test.each(["   ", "!!!", "---"])(
    "rejects a name that normalizes to an empty slug: %j",
    (name) => {
      expect(RequestDivisionSchema.safeParse({ name }).success).toBe(false);
    },
  );

  test("accepts a name with slug-safe alphanumeric content", () => {
    expect(
      RequestDivisionSchema.safeParse({ name: "Operasional & Produksi" })
        .success,
    ).toBe(true);
  });
});
