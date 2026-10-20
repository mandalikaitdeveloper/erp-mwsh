import { expect, test } from "bun:test";

import { validateBranch, validatePush } from "../check-protected-branch";

const SHA = "a".repeat(40);
const ZERO = "0".repeat(40);
const push = (remoteRef: string) => `refs/heads/x ${SHA} ${remoteRef} ${ZERO}\n`;

test("push to main is refused", () => {
    expect(validatePush(push("refs/heads/main"))).toHaveLength(1);
});

test("every job-type prefix is accepted", () => {
    for (const prefix of ["feature", "bugfix", "hotfix", "refactor", "chore", "docs"]) {
        expect(validatePush(push(`refs/heads/${prefix}/short-name`))).toEqual([]);
    }
});

test("a branch without a job-type prefix is refused with the list of prefixes", () => {
    const errors = validatePush(push("refs/heads/my-change"));
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("feature/");
});

test("a prefix without a kebab-case name is refused", () => {
    expect(validatePush(push("refs/heads/feature/"))).toHaveLength(1);
    expect(validatePush(push("refs/heads/feature/Stock_Transfer"))).toHaveLength(1);
});

test("tags and branch deletions skip the prefix check", () => {
    expect(validatePush(push("refs/tags/v1.0.0"))).toEqual([]);
    expect(validatePush(`(delete) ${ZERO} refs/heads/old-name ${SHA}\n`)).toEqual([]);
});

test("validateBranch checks a branch name without push input", () => {
    expect(validateBranch("main")).toHaveLength(1);
    expect(validateBranch("docs/skill-review-fixes")).toEqual([]);
    expect(validateBranch("my-change")).toHaveLength(1);
});
