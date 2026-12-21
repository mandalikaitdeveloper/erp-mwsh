/** @vitest-environment jsdom */
import { afterEach, describe, expect, test, vi } from "vitest";
import { isSafeFileUrl } from "@/lib/file-url";

afterEach(() => vi.unstubAllGlobals());

describe("isSafeFileUrl", () => {
  test.each([
    ["https:", "https://files.example.com/a?sig=1", true], ["http:", "https://files.example.com/a", true], ["http:", "http://localhost:9000/a", true],
    ["https:", "http://files.example.com/a", false], ["http:", "javascript:alert(1)", false], ["http:", "data:text/html,x", false], ["http:", "/a", false], ["http:", "", false],
  ])("on an %s page %j is %s", (protocol, url, safe) => {
    vi.stubGlobal("location", { protocol });
    expect(isSafeFileUrl(url)).toBe(safe);
  });
});
