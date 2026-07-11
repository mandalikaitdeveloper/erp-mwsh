#!/usr/bin/env bun
// Validate a commit message against Conventional Commits.
// Invoked by the lefthook `commit-msg` hook with the message file path as argv.
//   <type>(<scope>)?!?: <subject>
//   type ∈ feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert

const TYPES = [
    "feat",
    "fix",
    "docs",
    "style",
    "refactor",
    "perf",
    "test",
    "build",
    "ci",
    "chore",
    "revert",
] as const;

const PATTERN = new RegExp(
    `^(${TYPES.join("|")})(\\([a-z0-9.\\-_/]+\\))?!?: .+`,
);

const fail = (message: string): never => {
    console.error(`\n✗ commit-msg: ${message}\n`);
    console.error("Format: <type>(<scope>): <subject>");
    console.error(`  type   : ${TYPES.join(" | ")}`);
    console.error("  contoh : feat(auth): add refresh token rotation\n");
    process.exit(1);
};

const main = async (): Promise<void> => {
    const msgPath = process.argv[2];
    if (msgPath === undefined) {
        console.error("✗ commit-msg: path file pesan commit tidak diberikan");
        process.exit(1);
    }

    const raw = await Bun.file(msgPath).text();
    const subject =
        raw
            .split("\n")
            .find((line) => line.trim().length > 0 && !line.startsWith("#"))
            ?.trim() ?? "";

    // Skip auto-generated merge/revert messages.
    if (/^(Merge|Revert|fixup!|squash!)\b/.test(subject)) process.exit(0);

    if (!PATTERN.test(subject)) {
        fail(`tidak sesuai Conventional Commits:\n  "${subject}"`);
    }

    if (subject.length > 72) {
        console.warn(
            `⚠ commit-msg: subject ${subject.length} char (>72 disarankan): "${subject}"`,
        );
    }

    process.exit(0);
};

await main();
