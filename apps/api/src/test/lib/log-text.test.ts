import { describe, expect, test } from "bun:test";
import { withoutControlChars } from "../../lib/log-text.js";

// bun run --cwd apps/api test src/test/lib/log-text.test.ts
// S26: user text in an activity log line keeps no control character (C0 range and DEL).

describe("withoutControlChars (S26)", () => {
    test("removes line breaks, tabs, NUL, and DEL from the value", () => {
        expect(withoutControlChars("SJ-1\nFORGED\r\tX\u0000Y\u007f")).toBe("SJ-1FORGEDXY");
    });

    test("keeps ordinary and multibyte text as it is", () => {
        expect(withoutControlChars("SJ 001/Ö-é 2026")).toBe("SJ 001/Ö-é 2026");
    });
});
