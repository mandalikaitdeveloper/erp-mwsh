import { describe, expect, test } from "bun:test";

import { findByTitle, headerComment, prCreateBase } from "./gh";

test("findByTitle returns the number of an item with the same title", () => {
    const items = [
        { number: 3, title: "T: be" },
        { number: 7, title: "T: fe" },
    ];
    expect(findByTitle(items, "T: fe")).toBe(7);
    expect(findByTitle(items, "T: docs")).toBeNull();
});

test("findByTitle skips pull requests in the issues list", () => {
    const items = [{ number: 9, title: "T: be", pull_request: {} }];
    expect(findByTitle(items, "T: be")).toBeNull();
});

test("headerComment stops at the first line that is not a comment", () => {
    const source = "#!/usr/bin/env bun\n// usage line\n// second\n\nimport x from 'y';\n// internal note\n";
    expect(headerComment(source)).toBe("usage line\nsecond");
});

describe("prCreateBase (flow §2.0.1)", () => {
    test("defaults to the PR base of the head branch", () => {
        expect(prCreateBase("feature/item-issuance")).toBe("staging");
        expect(prCreateBase("hotfix/auth-token-null")).toBe("main");
        expect(prCreateBase("staging")).toBe("main");
    });

    test("keeps an explicit base for a track PR into a job branch", () => {
        expect(prCreateBase("feature/x-be", "feature/x")).toBe("feature/x");
    });

    test("refuses a job branch into main", () => {
        expect(() => prCreateBase("feature/item-issuance", "main")).toThrow("staging");
    });
});
