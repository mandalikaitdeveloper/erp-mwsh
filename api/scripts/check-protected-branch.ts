#!/usr/bin/env bun
// Block direct push to protected branches — enforce PR-only merges.
// Emergency bypass: git push --no-verify

const PROTECTED = ["main", "staging", "dev"] as const;

const result = Bun.spawnSync(["git", "symbolic-ref", "HEAD", "--short"]);
const branch = result.stdout.toString().trim();

if (!branch) process.exit(0);

if ((PROTECTED as readonly string[]).includes(branch)) {
    console.error(`\n✗ protect-branch: direct push ke '${branch}' dilarang.`);
    console.error(`  Workflow yang benar:`);
    console.error(`    feature/* atau bugfix/* atau hotfix/*  →  PR ke dev`);
    console.error(`    dev  →  PR ke staging`);
    console.error(`    staging  →  PR ke main`);
    console.error(`\n  Emergency bypass: git push --no-verify\n`);
    process.exit(1);
}

process.exit(0);
