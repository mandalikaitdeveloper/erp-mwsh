import { expect, test } from "bun:test";

import { securityBaseRef } from "./backend-verify";

// fetchOk stands in for `git fetch origin <branch>`; the set holds the branches that fail.
const fetchFails = (...failing: string[]) => (branch: string) => !failing.includes(branch);

test("a staging-based branch scans from origin/staging", () => {
    expect(securityBaseRef("feature/x", fetchFails())).toEqual({ ref: "origin/staging" });
});

test("a staging-based branch stops when the staging fetch fails (flow §2.0.1)", () => {
    const result = securityBaseRef("feature/x", fetchFails("staging"));
    expect(result).toEqual({ error: "could not fetch origin/staging" });
});

test("a hotfix branch scans from origin/main and needs no staging fetch", () => {
    expect(securityBaseRef("hotfix/x", fetchFails("staging"))).toEqual({ ref: "origin/main" });
});

test("every branch stops when the main fetch fails", () => {
    expect(securityBaseRef("feature/x", fetchFails("main"))).toEqual({ error: "could not fetch origin/main" });
});
