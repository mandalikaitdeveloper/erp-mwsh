import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

// Security F3 (S15): the rate limiter is not observable through app.request() in tests,
// so this structure test reads the route file and checks each report chain.
const ROUTE_FILE = new URL("../../../modules/application/forecast/sales-analytics/sales-analytics.route.ts", import.meta.url);
const source = readFileSync(ROUTE_FILE, "utf8");

const chainOf = (path: string): string => {
  const start = source.indexOf(`.post("${path}"`);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = source.indexOf(");", start);
  return source.slice(start, end);
};

describe("report route guards (S06, S15)", () => {
  test("limitReports is a rateLimiter", () => {
    expect(source).toMatch(/const limitReports = rateLimiter\(/);
  });

  test("limitReports allows 30 requests per 60 seconds", () => {
    const start = source.indexOf("const limitReports = rateLimiter(");
    const definition = source.slice(start, source.indexOf(");", start));

    expect(definition).toMatch(/maxRequests: 30\b/);
    expect(definition).toMatch(/interval: 60\b/);
  });

  for (const path of ["/report/csv", "/report/print"]) {
    test(`POST ${path} names limitReports and requirePerm("forecast:read")`, () => {
      const chain = chainOf(path);

      expect(chain).toContain("limitReports");
      expect(chain).toContain('requirePerm("forecast:read")');
    });
  }
});
