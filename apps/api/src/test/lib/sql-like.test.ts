import { describe, expect, test } from "bun:test";
import { escapeLike } from "../../lib/sql-like.js";

describe("escapeLike", () => {
    test("escapes the percent wildcard", () => {
        expect(escapeLike("50%")).toBe("50\\%");
    });

    test("escapes the underscore wildcard", () => {
        expect(escapeLike("a_b")).toBe("a\\_b");
    });

    test("escapes the backslash escape character itself", () => {
        expect(escapeLike("a\\b")).toBe("a\\\\b");
    });

    test("escapes every special character in one value", () => {
        expect(escapeLike("%_\\")).toBe("\\%\\_\\\\");
    });

    test("leaves a value without a special character unchanged", () => {
        expect(escapeLike("Rose Absolute 100")).toBe("Rose Absolute 100");
        expect(escapeLike("")).toBe("");
    });
});
