#!/usr/bin/env bun
// Position guard for team mode (docs/team.md → Position guard).
//   bun scripts/check-positions.ts --base <sha> --head <sha> --pr-author <login>   CI: the authority
//   bun scripts/check-positions.ts --base <sha> [--head <sha>]                     local advisory per commit email
//   bun scripts/check-positions.ts --whoami                                        positions of this checkout
// With --base, the policy (Mode, holders, path ownership) comes from docs/team.md at the BASE
// revision, never from the checkout: a change cannot grant itself a position and pass in the
// same change. In solo mode (at the base) the check passes.
import { readFile } from "node:fs/promises";
import {
    type Position,
    type TeamConfig,
    currentEmail,
    git,
    holderOf,
    ownersOf,
    parseTeam,
    positionsOf,
    positionsOfLogin,
} from "./team-config.ts";

export interface CommitChange {
    sha: string;
    email: string;
    files: string[];
}

function notOwned(config: TeamConfig, file: string, held: Position[]): string | undefined {
    const owners = ownersOf(config, file);
    if (owners === "all" || owners.some((o) => held.includes(o))) return undefined;
    return owners.map((o) => `${o} (${holderOf(config, o)})`).join(", ");
}

/** CI authority: every changed path of the PR must belong to a position the PR author login holds. */
export function checkPrAuthor(config: TeamConfig, login: string, files: string[]): string[] {
    if (config.mode === "solo") return [];
    const held = positionsOfLogin(config, login);
    if (held.length === 0) return [`PR author ${login || "(none)"} holds no position in docs/team.md → Positions (GitHub login)`];
    const errors: string[] = [];
    for (const file of files) {
        const owner = notOwned(config, file, held);
        if (owner) errors.push(`${file} belongs to ${owner}; PR author ${login} holds ${held.join(", ")}`);
    }
    return errors;
}

/** Local advisory: the commit author email is not proof (git commit --author can set it). */
export function checkCommits(config: TeamConfig, commits: CommitChange[]): string[] {
    if (config.mode === "solo") return [];
    const errors: string[] = [];
    for (const commit of commits) {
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

export function whoami(config: TeamConfig, email: string): Whoami {
    if (!email) {
        return {
            ok: false,
            positions: [],
            message: "user.email belum diatur — jalankan: git config user.email <email-anda>",
        };
    }
    if (config.mode === "solo") {
        return { ok: true, positions: [], message: `Mode: solo — ${email} memegang semua posisi` };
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

function commitsInRange(base: string, head: string): CommitChange[] {
    const log = git(["log", "--no-merges", "--format=%H%x00%ae", `${base}..${head}`]).trim();
    if (!log) return [];
    return log.split("\n").map((line) => {
        const [sha = "", email = ""] = line.split("\0");
        const files = git(["diff-tree", "--no-commit-id", "--name-only", "-r", "--no-renames", "--root", sha])
            .split("\n")
            .filter(Boolean);
        return { sha, email: email.toLowerCase(), files };
    });
}

function changedFiles(base: string, head: string): string[] {
    return git(["diff", "--name-only", "--no-renames", `${base}...${head}`]).split("\n").filter(Boolean);
}

function arg(name: string): string | undefined {
    const i = process.argv.indexOf(name);
    return i >= 0 ? process.argv[i + 1] : undefined;
}

if (import.meta.main) {
    if (process.argv.includes("--whoami")) {
        const result = whoami(parseTeam(await readFile("docs/team.md", "utf8")), currentEmail());
        console.log(result.message);
        process.exit(result.ok ? 0 : 1);
    }
    const base = arg("--base");
    const head = arg("--head") ?? "HEAD";
    const prAuthor = arg("--pr-author");
    if (!base) {
        console.error("usage: check-positions.ts --base <sha> [--head <sha>] [--pr-author <login>] | --whoami");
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
        const errors = checkPrAuthor(config, prAuthor, files);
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
