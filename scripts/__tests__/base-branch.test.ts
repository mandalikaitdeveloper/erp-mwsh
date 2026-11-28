import { describe, expect, test } from "bun:test";

import { baseRef, prBase } from "../base-branch";

describe("prBase (flow §2.0.1)", () => {
    test("hotfix branches and the staging release PR target main", () => {
        expect(prBase("hotfix/auth-token-null")).toBe("main");
        expect(prBase("staging")).toBe("main");
        expect(prBase("main")).toBe("main");
    });

    test("every other job branch targets staging", () => {
        for (const branch of ["feature/item-issuance", "bugfix/x", "refactor/a", "chore/b", "docs/c", "detached"]) {
            expect(prBase(branch)).toBe("staging");
        }
    });
});

describe("baseRef", () => {
    test("returns the remote ref of the PR base", () => {
        expect(baseRef("feature/x", () => true)).toBe("origin/staging");
        expect(baseRef("hotfix/x", () => true)).toBe("origin/main");
    });

    test("falls back to origin/main when origin/staging does not exist", () => {
        expect(baseRef("feature/x", (ref) => ref !== "origin/staging")).toBe("origin/main");
    });
});
