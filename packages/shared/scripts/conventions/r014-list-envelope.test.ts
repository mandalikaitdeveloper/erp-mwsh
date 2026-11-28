import { expect, test } from "bun:test";
import { Project } from "ts-morph";
import { R014_BASELINE, type R014BaselineEntry } from "./r014-baseline.js";
import { makeR014, r014 } from "./r014-list-envelope.js";

const check = (files: Record<string, string>, baseline: R014BaselineEntry[] = []): string[] => {
  const project = new Project({ useInMemoryFileSystem: true });
  for (const [path, code] of Object.entries(files)) project.createSourceFile(path, code);
  return makeR014(baseline)
    .check(project)
    .map((item) => item.message);
};

const SCHEMA = "/repo/packages/shared/src/example/example.schema.ts";
const FILE = "packages/shared/src/example/example.schema.ts";

test("R014 flags a hand-written list envelope (z.object with items and total)", () => {
  const messages = check({
    [SCHEMA]: `
      export const ResponseExampleListSchema = z.object({
        items: z.array(ResponseExampleSchema),
        total: z.number(),
        page: z.number(),
      });`,
  });
  expect(messages).toHaveLength(1);
  expect(messages[0]).toContain("ResponseExampleListSchema");
  expect(messages[0]).toContain("zPaginated");
});

test("R014 flags z.strictObject and a nested envelope under its top-level symbol", () => {
  const messages = check({
    [SCHEMA]: `
      export const ResponseExampleSchema = z.strictObject({ items: z.array(A), total: z.number() });
      export const ResponseUploadSchema = z.object({
        invalid: z.object({ items: z.array(A), total: z.number(), page: z.number() }),
      });`,
  });
  expect(messages).toHaveLength(2);
  expect(messages[0]).toContain("ResponseExampleSchema");
  expect(messages[1]).toContain("ResponseUploadSchema");
});

test("R014 flags a local helper that returns the envelope shape", () => {
  const messages = check({
    [SCHEMA]: `
      export const listShape = (item: unknown, query: unknown) => ({
        items: z.array(item),
        total: z.number(),
        page: z.number(),
        take: z.number(),
        query,
      });
      export const ResponseAListSchema = z.object(listShape(A, QA));`,
  });
  expect(messages).toHaveLength(2);
  expect(messages.some((message) => message.includes("'listShape' builds a local list envelope"))).toBe(true);
  expect(messages.some((message) => message.includes("'ResponseAListSchema'") && message.includes("listShape(…)"))).toBe(true);
});

test("R014 flags a list that calls a helper declared in another file", () => {
  const messages = check({
    "/repo/packages/shared/src/example/example.fields.ts":
      "export const listShape = (item: unknown) => ({ items: [item], total: 0, page: 1, take: 1 });",
    [SCHEMA]: "export const ResponseAListSchema = z.object(listShape(A));",
  });
  expect(messages).toHaveLength(2);
});

test("R014 flags an exported function that returns an object literal with the envelope keys", () => {
  const messages = check({
    [SCHEMA]: `
      export function makeShape() {
        return { items: [], total: 0, page: 1 };
      }`,
  });
  expect(messages).toHaveLength(1);
  expect(messages[0]).toContain("makeShape");
});

test("R014 flags a spread helper next to items, on the list and on the helper", () => {
  const messages = check({
    [SCHEMA]: `
      const pagingFields = { total: z.number(), page: z.number(), take: z.number() };
      export const ResponseAListSchema = z.object({ items: z.array(A), ...pagingFields }).strict();`,
  });
  expect(messages).toHaveLength(2);
  expect(messages.some((message) => message.includes("ResponseAListSchema"))).toBe(true);
  expect(messages.some((message) => message.includes("'pagingFields' is a local paging helper"))).toBe(true);
});

test("R014 flags a spread helper that holds the echoed query too", () => {
  const messages = check({
    [SCHEMA]: `
      const pagingWithQuery = { total: z.number(), page: z.number(), take: z.number(), query: Q };
      export const ResponseAListSchema = z.object({ ...pagingWithQuery, items: z.array(A) });
      export const ResponseBListSchema = z.object({ ...pagingWithQuery, items: z.array(B) });`,
  });
  expect(messages).toHaveLength(3);
});

test("R014 flags a spread helper through a second helper (nested spread)", () => {
  const messages = check({
    [SCHEMA]: `
      const base = { total: z.number(), page: z.number() };
      const withTake = { ...base, take: z.number() };
      export const ResponseAListSchema = z.object({ items: z.array(A), ...withTake });`,
  });
  expect(messages.some((message) => message.includes("ResponseAListSchema"))).toBe(true);
});

test("R014 passes a request body with items and no total", () => {
  expect(
    check({
      [SCHEMA]: `
        export const RequestExampleSchema = z.object({ items: z.array(RequestLineSchema).min(1), note: z.string() });
        const lines = { items: z.array(A), page: z.number() };
        export const RequestOtherSchema = z.object({ ...lines });`,
    }),
  ).toEqual([]);
});

test("R014 passes zPaginated and its derivations", () => {
  expect(
    check({
      [SCHEMA]: `
        export const A1Schema = zPaginated(A, QA);
        export const A2Schema = zPaginated(A).strict();
        export const A3Schema = zPaginated(A, QA).extend({ period_finalized: z.boolean(), take: z.number().max(100) });`,
    }),
  ).toEqual([]);
});

test("R014 passes a cursor envelope without total", () => {
  expect(
    check({
      [SCHEMA]: "export const Cursor = z.object({ items: z.array(A), next_cursor: z.string().nullable() }).strict();",
    }),
  ).toEqual([]);
});

test("R014 does not read tests, frozen files, lib/paginated.ts, or files outside src", () => {
  const code = "export const X = z.object({ items: z.array(A), total: z.number(), page: z.number() });";
  expect(
    check({
      "/repo/packages/shared/src/example/example.test.ts": code,
      "/repo/packages/shared/src/example/example.schema.frozen.ts": code,
      "/repo/packages/shared/src/lib/paginated.ts": code,
      "/repo/packages/shared/scripts/example.ts": code,
    }),
  ).toEqual([]);
});

test("R014 baseline allows a listed symbol and nothing else", () => {
  const baseline: R014BaselineEntry[] = [{ file: FILE, symbol: "ResponseAListSchema", reason: "test entry" }];
  const messages = check(
    {
      [SCHEMA]: `
        export const ResponseAListSchema = z.object({ items: z.array(A), total: z.number() });
        export const ResponseBListSchema = z.object({ items: z.array(B), total: z.number() });`,
    },
    baseline,
  );
  expect(messages).toHaveLength(1);
  expect(messages[0]).toContain("ResponseBListSchema");
});

test("R014 baseline matches by repo-relative path, whatever the checkout root", () => {
  const baseline: R014BaselineEntry[] = [{ file: FILE, symbol: "ResponseAListSchema", reason: "test entry" }];
  const code = "export const ResponseAListSchema = z.object({ items: z.array(A), total: z.number() });";
  expect(check({ "/Users/dev/checkout/packages/shared/src/example/example.schema.ts": code }, baseline)).toEqual([]);
  expect(check({ "/repo/packages/shared/src/other/other.schema.ts": code }, baseline)).toHaveLength(2);
});

test("R014 flags a baseline entry that no longer matches a hit (stale entry)", () => {
  const baseline: R014BaselineEntry[] = [{ file: FILE, symbol: "ResponseAListSchema", reason: "test entry" }];
  const messages = check({ [SCHEMA]: "export const ResponseAListSchema = zPaginated(A, QA);" }, baseline);
  expect(messages).toHaveLength(1);
  expect(messages[0]).toContain("ResponseAListSchema");
  expect(messages[0]).toContain("r014-baseline.ts");
});

test("R014 baseline holds only the 4 integration page envelopes, each with a reason (AC1, AC8)", () => {
  expect(R014_BASELINE).toHaveLength(4);
  for (const entry of R014_BASELINE) {
    expect(entry.file.startsWith("packages/shared/src/integration/")).toBe(true);
    expect(entry.reason).toContain("Permanent exception");
  }
});

test("R014 exports the rule with the default baseline", () => {
  expect(r014.id).toBe("R014");
  expect(r014.severity).toBe("error");
});
