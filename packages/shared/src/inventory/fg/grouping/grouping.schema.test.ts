import { describe, expect, test } from "bun:test";
import { RequestFGGroupingChangeSchema } from "./grouping.schema.js";

const current = { id: "11111111-1111-4111-8111-111111111111", version: 2 };
const next = { ...current, role: "MAIN_BOTTLE", mirror_source_fg_slug: null };

describe("RequestFGGroupingChangeSchema", () => {
  test.each([
    { current: null, next: null },
    { current: null, next },
    { current, next: null },
    { current, next },
    { current, next: { ...next, id: "22222222-2222-4222-8222-222222222222", version: 3 } },
    { current, next: { ...next, role: "VIAL", mirror_source_fg_slug: " fg-source " } },
    { current, next: { ...next, role: null } },
  ])("accepts explicit current/next boundaries: %j", (value) => {
    expect(RequestFGGroupingChangeSchema.safeParse(value).success).toBe(true);
  });

  test.each([
    {}, { current }, { next }, null,
    { current, next, extra: true },
    { current: { ...current, extra: true }, next },
    { current, next: { ...next, extra: true } },
    { current: { ...current, id: "invalid" }, next },
    { current: { ...current, version: "2" }, next },
    { current: { ...current, version: 0 }, next },
    { current: { ...current, version: 1.5 }, next },
    { current, next: { ...next, version: "2" } },
    { current, next: { ...next, role: "INVALID" } },
    { current, next: { ...next, mirror_source_fg_slug: "fg-source" } },
    { current, next: { ...next, version: 3 } },
  ])("rejects malformed or inconsistent change: %j", (value) => {
    expect(RequestFGGroupingChangeSchema.safeParse(value).success).toBe(false);
  });

  test("reports same-group version mismatch at next.version", () => {
    const result = RequestFGGroupingChangeSchema.safeParse({ current, next: { ...next, version: 3 } });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path).toEqual(["next", "version"]);
  });

  test.each([{}, { current, next, extra: true }, { current: { ...current, extra: true }, next },
    { current, next: { ...next, version: 0 } }, { current, next: { ...next, role: "INVALID" } },
    { current, next: { ...next, mirror_source_fg_slug: 1 } }])("uses Indonesian messages: %j", (value) => {
    const result = RequestFGGroupingChangeSchema.safeParse(value);
    expect(result.success).toBe(false);
    if (!result.success) for (const issue of result.error.issues) {
      expect(issue.message).not.toMatch(/Invalid|Too small|Too big|Unrecognized|expected|received/);
    }
  });
});
