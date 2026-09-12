import { describe, expect, test } from "bun:test";
import {
  RequestPositionSchema,
  ResponsePositionSchema,
} from "./position.schema.ts";

const DIVISION_ID = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";

describe("RequestPositionSchema", () => {
  test("keeps only writable fields and strips server-owned fields", () => {
    expect(
      RequestPositionSchema.parse({
        division_id: DIVISION_ID,
        name: "Staff",
        slug: "manual",
        is_system: true,
        permissions: [],
      }),
    ).toEqual({
      division_id: DIVISION_ID,
      name: "Staff",
      permissions: [],
    });
  });

  test.each(["   ", "!!!", "---"])(
    "rejects a name that normalizes to an empty slug: %j",
    (name) => {
      expect(
        RequestPositionSchema.safeParse({
          division_id: DIVISION_ID,
          name,
          permissions: [],
        }).success,
      ).toBe(false);
    },
  );

  test("accepts a name with slug-safe alphanumeric content", () => {
    expect(
      RequestPositionSchema.safeParse({
        division_id: DIVISION_ID,
        name: "Staff R&D",
        permissions: [],
      }).success,
    ).toBe(true);
  });
});

test("ResponsePositionSchema exposes the server-owned is_system field", () => {
  const parsed = ResponsePositionSchema.parse({
    id: "aaaaaaaa-0000-0000-0000-000000000002",
    division_id: DIVISION_ID,
    name: "Staff",
    slug: "staff",
    is_system: false,
    permissions: [],
    created_at: new Date("2026-09-11T00:00:00.000Z"),
    updated_at: new Date("2026-09-11T00:00:00.000Z"),
    deleted_at: null,
  });

  expect(parsed.is_system).toBe(false);
});
