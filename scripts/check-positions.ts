#!/usr/bin/env bun
// Position guard for team mode (docs/team.md → Position guard).
//   bun scripts/check-positions.ts --base <sha> --head <sha> --pr-author <login>   CI: the authority
//   bun scripts/check-positions.ts --base <sha> [--head <sha>]                     local advisory per commit email
//   bun scripts/check-positions.ts --whoami                                        positions of this session
// The policy (Mode, holders, path ownership) never comes from the working tree. With --base it is
// docs/team.md at the BASE revision, so a change cannot grant itself a position in the same change.
// --whoami reads docs/team.md at origin/main. Solo mode at that revision passes.
import {
    type MainPolicy,
    type Position,
    type TeamConfig,
    currentEmail,
    git,
    holderOf,
    ownersOf,
    parseTeam,
    policyFromMain,
    positionsOf,
    positionsOfLogin,
    splitNul,
} from "./team-config.ts";

export interface CommitChange {
    sha: string;
    email: string;
    files: string[];
    /** A merge commit: `files` is its diff against the first parent. */
    merge?: boolean;
}

function notOwned(config: TeamConfig, file: string, held: Position[]): string | undefined {
    const owners = ownersOf(config, file);
    if (owners === "all" || owners.some((o) => held.includes(o))) return undefined;
    return owners.map((o) => `${o} (${holderOf(config, o)})`).join(", ");
}

/**
 * CI authority. A single-position PR passes when every changed path belongs to a position the
 * authenticated PR author login holds. An integration PR (paths of several positions) passes only
 * when the PR author holds QA and every commit passes the per-commit check by author email
 * (docs/team.md → Position guard → Integration PR).
 */
export function checkPrAuthor(config: TeamConfig, login: string, files: string[], commits: CommitChange[] = []): string[] {
    if (config.mode === "solo") return [];
    const held = positionsOfLogin(config, login);
    if (held.length === 0) return [`PR author ${login || "(none)"} holds no position in docs/team.md → Positions (GitHub login)`];
    const errors: string[] = [];
    for (const file of files) {
        const owner = notOwned(config, file, held);
        if (owner) errors.push(`${file} belongs to ${owner}; PR author ${login} holds ${held.join(", ")}`);
    }
    if (errors.length === 0) return [];
    if (!held.includes("QA")) return errors;
    return checkIntegration(config, files, commits).map((e) => `integration PR: ${e}`);
}

/**
 * Integration PR opened by QA. Every changed path of the PR must be attributable: a non-merge
 * commit whose author holds an owning position changed it, or else the merge commit that brought
 * it in has such an author. A path that only a merge commit changes, by an author who does not
 * own it (an evil merge), fails. A path that no inspected commit changes fails.
 */
export function checkIntegration(config: TeamConfig, files: string[], commits: CommitChange[]): string[] {
    const errors = checkCommits(config, commits.filter((c) => !c.merge));
    const covered = new Set<string>();
    for (const commit of commits.filter((c) => !c.merge)) {
        const held = positionsOf(config, commit.email);
        for (const file of commit.files) if (!notOwned(config, file, held)) covered.add(file);
    }
    for (const merge of commits.filter((c) => c.merge)) {
        const held = positionsOf(config, merge.email);
        for (const file of merge.files) {
            if (covered.has(file)) continue;
            const owner = notOwned(config, file, held);
            if (owner) {
                errors.push(
                    `${merge.sha.slice(0, 9)}: merge commit changes ${file} (owned by ${owner}); no commit of an owner changed it`,
                );
            } else {
                covered.add(file);
            }
        }
    }
    for (const file of files) {
        if (ownersOf(config, file) === "all") continue;
        if (!covered.has(file) && !errors.some((e) => e.includes(` ${file} `))) {
            errors.push(`${file}: not attributable to any commit of an owning position`);
        }
    }
    return errors;
}

/** Local advisory: the commit author email is not proof (git commit --author can set it). */
export function checkCommits(config: TeamConfig, commits: CommitChange[]): string[] {
    if (config.mode === "solo") return [];
    const errors: string[] = [];
    for (const commit of commits.filter((c) => !c.merge)) {
        const held = positionsOf(config, commit.email);
        const short = commit.sha.slice(0, 9);
        if (held.length === 0) {
            errors.push(`${short}: author ${commit.email || "(no email)"} holds no position in docs/team.md → Positions`);
            continue;
        }
        for (const file of commit.files) {
            const owner = notOwned(config, file, held);
            if (owner) errors.push(`${short}: ${file} belongs to ${owner}; author ${commit.email} holds ${held.join(", ")}`);
        }
    }
    return errors;
}

/** The policy at the base revision. A base without docs/team.md fails closed. */
export function policyAt(base: string, show: (spec: string) => string = (spec) => git(["show", spec])): TeamConfig {
    let text: string;
    try {
        text = show(`${base}:docs/team.md`);
    } catch {
        throw new Error(`cannot read docs/team.md at ${base}; the check fails closed`);
    }
    return parseTeam(text);
}

export interface Whoami {
    ok: boolean;
    message: string;
    positions: Position[];
}

/** Positions of this session, from the origin/main policy (never the working tree). */
export function whoami(policy: MainPolicy, email: string): Whoami {
    const config = policy.config;
    if (!config) {
        return {
            ok: false,
            positions: [],
            message: `docs/team.md di origin/main tidak bisa dibaca (${policy.error ?? "unknown"}) — hanya membaca`,
        };
    }
    if (config.mode === "team" && !policy.fetched) {
        return {
            ok: false,
            positions: [],
            message: "origin/main tidak terjangkau — Mode: team tidak bisa dicek; hanya membaca sampai git fetch berhasil",
        };
    }
    const stale = policy.fetched ? "" : " (origin/main tidak terjangkau; salinan terakhir)";
    if (config.mode === "solo") {
        return { ok: true, positions: [], message: `Mode: solo di origin/main${stale} — semua posisi` };
    }
    if (!email) {
        return {
            ok: false,
            positions: [],
            message: "user.email belum diatur — jalankan: git config user.email <email-anda>",
        };
    }
    const held = positionsOf(config, email);
    if (held.length === 0) {
        return {
            ok: false,
            positions: [],
            message: `Mode: team — ${email}: posisi belum terdaftar — jalankan start-feature`,
        };
    }
    return { ok: true, positions: held, message: `Mode: team — ${email} memegang: ${held.join(", ")}` };
}

// -z everywhere: raw paths, never quoted (a quoted path would match no ownership row).
// Merge commits are included: their diff against the first parent shows what the merge brought
// or changed, so an evil merge cannot hide a path (checkIntegration).
function commitsInRange(base: string, head: string): CommitChange[] {
    const log = git(["log", "--format=%H%x00%ae%x00%P", `${base}..${head}`]).trim();
    if (!log) return [];
    return log.split("\n").map((line) => {
        const [sha = "", email = "", parents = ""] = line.split("\0");
        const merge = parents.trim().split(" ").length > 1;
        const files = merge
            ? splitNul(git(["diff-tree", "-m", "--first-parent", "--no-commit-id", "--name-only", "-z", "-r", "--no-renames", sha]))
            : splitNul(git(["diff-tree", "--no-commit-id", "--name-only", "-z", "-r", "--no-renames", "--root", sha]));
        return { sha, email: email.toLowerCase(), files, merge };
    });
}

function changedFiles(base: string, head: string): string[] {
    return splitNul(git(["diff", "--name-only", "-z", "--no-renames", `${base}...${head}`]));
}

/** The value after `name`. A flag without a value is a usage error, never "not given". */
export function argValue(argv: string[], name: string): string | undefined | Error {
    const i = argv.indexOf(name);
    if (i < 0) return undefined;
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("--") || value.trim() === "") return new Error(`${name} needs a value`);
    return value;
}

const USAGE = "usage: check-positions.ts --base <sha> [--head <sha>] [--pr-author <login>] | --whoami";

function arg(name: string): string | undefined {
    const value = argValue(process.argv, name);
    if (value instanceof Error) {
        console.error(`${value.message}\n${USAGE}`);
        process.exit(2);
    }
    return value;
}

if (import.meta.main) {
    if (process.argv.includes("--whoami")) {
        const result = whoami(policyFromMain(), currentEmail());
        console.log(result.message);
        process.exit(result.ok ? 0 : 1);
    }
    const base = arg("--base");
    const head = arg("--head") ?? "HEAD";
    const prAuthor = arg("--pr-author");
    if (!base) {
        console.error(USAGE);
        process.exit(2);
    }
    let config: TeamConfig;
    try {
        config = policyAt(base);
    } catch (error) {
        console.error(`✗ ${(error as Error).message}`);
        process.exit(1);
    }
    if (config.mode === "solo") {
        console.log(`check-positions: Mode: solo at ${base} — no position check`);
        process.exit(0);
    }
    if (prAuthor !== undefined) {
        const files = changedFiles(base, head);
        const errors = checkPrAuthor(config, prAuthor, files, commitsInRange(base, head));
        for (const error of errors) console.error(`✗ ${error}`);
        console.log(`check-positions: PR author ${prAuthor}, ${files.length} file(s), ${errors.length} error(s)`);
        process.exit(errors.length === 0 ? 0 : 1);
    }
    const commits = commitsInRange(base, head);
    const errors = checkCommits(config, commits);
    for (const error of errors) console.error(`✗ ${error}`);
    console.log(
        `check-positions (advisory, by commit email): ${commits.length} commit(s), ${errors.length} error(s). ` +
            "CI decides with --pr-author.",
    );
    process.exit(errors.length === 0 ? 0 : 1);
}
