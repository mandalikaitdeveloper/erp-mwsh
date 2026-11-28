#!/usr/bin/env bun
// The PR base of a branch (docs/ai-development-flow.md §2.0.1). `hotfix/*` and the `staging`
// release PR target `main`; every other branch targets `staging`. Scripts use the printed ref
// as the default diff base: `git merge-base "$(bun scripts/base-branch.ts)" HEAD`.
// Team policy and the released state still come from `origin/main` (docs/team.md).

import { spawnSync } from "node:child_process";

export const RELEASE_BRANCH = "main";
export const INTEGRATION_BRANCH = "staging";

/** The branch a PR from `branch` targets. */
export function prBase(branch: string): typeof RELEASE_BRANCH | typeof INTEGRATION_BRANCH {
    if (branch === RELEASE_BRANCH || branch === INTEGRATION_BRANCH || branch.startsWith("hotfix/")) {
        return RELEASE_BRANCH;
    }
    return INTEGRATION_BRANCH;
}

/** The remote ref of the PR base; `origin/main` when `origin/staging` does not exist. */
export function baseRef(branch: string, hasRef: (ref: string) => boolean): string {
    const ref = `origin/${prBase(branch)}`;
    return hasRef(ref) ? ref : `origin/${RELEASE_BRANCH}`;
}

function git(args: string[], cwd: string): { ok: boolean; out: string } {
    const result = spawnSync("git", args, { cwd, encoding: "utf8" });
    return { ok: result.status === 0, out: result.stdout.trim() };
}

/** The base ref of `branch` (default: the checked-out branch). A detached HEAD targets `staging`. */
export function currentBaseRef(cwd: string, branch?: string): string {
    const head = git(["symbolic-ref", "--short", "-q", "HEAD"], cwd);
    const name = branch ?? (head.ok ? head.out : "");
    return baseRef(name, (ref) => git(["rev-parse", "--verify", "-q", `${ref}^{commit}`], cwd).ok);
}

/** The merge base of the current base ref and `head`, or undefined when git cannot find it. */
export function defaultDiffBase(head: string, cwd: string): string | undefined {
    const ref = currentBaseRef(cwd);
    const base = git(["merge-base", ref, head], cwd);
    return base.ok && base.out ? base.out : undefined;
}

if (import.meta.main) {
    const index = process.argv.indexOf("--branch");
    const branch = index === -1 ? undefined : process.argv[index + 1];
    if (index !== -1 && !branch) {
        console.error("--branch needs a value");
        process.exit(1);
    }
    console.log(currentBaseRef(process.cwd(), branch));
}
