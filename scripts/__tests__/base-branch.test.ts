import { describe, expect, test } from "bun:test";

import { baseRef, policyRef, prBase } from "../base-branch";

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

describe("policyRef (team policy ref of a session)", () => {
    test("a hotfix branch reads the policy at origin/main", () => {
        expect(policyRef("hotfix/auth-token-null", () => true)).toBe("origin/main");
    });

    test("every other job branch reads the policy at origin/staging", () => {
        for (const branch of ["feature/x", "bugfix/x", "refactor/a", "chore/b", "docs/c"]) {
            expect(policyRef(branch, () => true)).toBe("origin/staging");
        }
    });

    test("the staging, the main, and a detached HEAD read the policy at origin/staging", () => {
        for (const branch of ["staging", "main", ""]) {
            expect(policyRef(branch, () => true)).toBe("origin/staging");
        }
    });

    test("falls back to origin/main when origin/staging does not exist", () => {
        const noStaging = (ref: string) => ref !== "origin/staging";
        expect(policyRef("feature/x", noStaging)).toBe("origin/main");
        expect(policyRef("staging", noStaging)).toBe("origin/main");
    });
});
