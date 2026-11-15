#!/usr/bin/env bun
// Position guard (docs/team.md → Position guard).
//   bun scripts/check-positions.ts --base <sha> --head <sha> --pr-author <login> --actor <login>
//       CI, the authority. CI runs this file from the BASE checkout, never from the PR.
//   bun scripts/check-positions.ts --base <sha> [--head <sha>]   local advisory per commit email
//   bun scripts/check-positions.ts --whoami                      positions of this session
// The policy (Mode, holders, path ownership) never comes from the working tree. With --base it is
// docs/team.md at the BASE revision, so a change cannot grant itself a position in the same change.
// --whoami reads docs/team.md at origin/main. The docs/team.md guard runs in both modes.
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

/**
 * The GitHub login that brought each commit in: the author of the merged track PR that GitHub
 * associates with the commit. `undefined` means no merged PR brought it in (a direct push or a
 * local merge). CI builds it from the GitHub API (`attributeByApi`); tests pass a map.
 */
export type Attribution = Map<string, string | undefined>;

export interface PrCheck {
    /** The authenticated PR author login (`github.event.pull_request.user.login`). */
    prAuthor: string;
    /** The login that started this run, the pusher on `synchronize` (`github.actor`). */
    actor: string;
    /** Changed paths of the PR, `base...head`. */
    files: string[];
    commits: CommitChange[];
    /** Commit attribution by authenticated login. Without it the integration check is advisory. */
    attribution?: Attribution;
}

const TEAM_FILE = "docs/team.md";

function notOwned(config: TeamConfig, file: string, held: Position[]): string | undefined {
    const owners = ownersOf(config, file);
    if (owners === "all" || owners.some((o) => held.includes(o))) return undefined;
    return owners.map((o) => `${o} (${holderOf(config, o)})`).join(", ");
}

/** Logins registered for ARC at the base. They alone may change docs/team.md, in both modes. */
function arcLogins(config: TeamConfig): string[] {
    return config.positions.find((p) => p.code === "ARC")?.logins ?? [];
}

/**
 * docs/team.md guard, in both modes. A PR that changes docs/team.md passes only when the PR
 * author and the actor are a login registered for ARC at the base. Bootstrap: when the base
 * has no ARC login and the base mode is solo, the change passes with a note. In team mode a
 * base without an ARC login fails closed.
 */
export function checkTeamFile(config: TeamConfig, check: Pick<PrCheck, "prAuthor" | "actor" | "files">): {
    errors: string[];
    notes: string[];
} {
    if (!check.files.includes(TEAM_FILE)) return { errors: [], notes: [] };
    const logins = arcLogins(config);
    if (logins.length === 0) {
        if (config.mode === "solo") {
            return { errors: [], notes: [`bootstrap: no ARC login at the base; ${TEAM_FILE} change accepted once`] };
        }
        return { errors: [`${TEAM_FILE}: no ARC login at the base; the check fails closed`], notes: [] };
    }
    const errors: string[] = [];
    const roles: [string, string][] = [["PR author", check.prAuthor]];
    if (check.actor.trim().toLowerCase() !== check.prAuthor.trim().toLowerCase()) roles.push(["actor", check.actor]);
    for (const [role, login] of roles) {
        const key = login.trim().replace(/^@/, "").toLowerCase();
        if (!logins.includes(key)) {
            errors.push(`${TEAM_FILE} belongs to ARC (${logins.join(", ")}); ${role} ${login || "(none)"} is not ARC at the base`);
        }
    }
    return { errors, notes: [] };
}

/**
 * CI authority. The docs/team.md guard runs in both modes. In team mode:
 * - A single-position PR passes when every changed path belongs to a position that the PR
 *   author holds, and the actor holds it too.
 * - Otherwise, a PR author who holds QA opens an integration PR (checkIntegration).
 */
export function checkPr(config: TeamConfig, check: PrCheck): { errors: string[]; notes: string[] } {
    const team = checkTeamFile(config, check);
    if (config.mode === "solo") return team;
    const errors = [...team.errors];
    const author = positionsOfLogin(config, check.prAuthor);
    const actor = positionsOfLogin(config, check.actor);
    if (author.length === 0) {
        errors.push(`PR author ${check.prAuthor || "(none)"} holds no position in docs/team.md → Positions (GitHub login)`);
        return { errors, notes: team.notes };
    }
    if (actor.length === 0) {
        errors.push(`actor ${check.actor || "(none)"} holds no position in docs/team.md → Positions (GitHub login)`);
        return { errors, notes: team.notes };
    }
    const single: string[] = [];
    for (const file of check.files) {
        if (file === TEAM_FILE) continue;
        const ownerForAuthor = notOwned(config, file, author);
        if (ownerForAuthor) single.push(`${file} belongs to ${ownerForAuthor}; PR author ${check.prAuthor} holds ${author.join(", ")}`);
        const sameLogin = check.actor.trim().toLowerCase() === check.prAuthor.trim().toLowerCase();
        const ownerForActor = sameLogin ? undefined : notOwned(config, file, actor);
        if (ownerForActor) single.push(`${file} belongs to ${ownerForActor}; actor ${check.actor} holds ${actor.join(", ")}`);
    }
    if (single.length === 0) return { errors, notes: team.notes };
    if (!author.includes("QA")) return { errors: [...errors, ...single], notes: team.notes };
    const integration = checkIntegration(config, check);
    return {
        errors: [...errors, ...integration.errors.map((e) => `integration PR: ${e}`)],
        notes: [...team.notes, ...integration.notes],
    };
}

/**
 * Integration PR opened by QA. Only paths of the PR diff count: a merge from main brings paths
 * that are already in the base, and those are not in the diff. Every commit is checked on its
 * own; a path is never skipped because another commit covered it.
 * - A commit that a merged track PR brought in is attributed to that PR author login.
 * - A commit without such a PR (a direct push, a local merge) is attributed to the PR author
 *   and to the actor. Both must own each of its paths, so an evil merge fails.
 * - A changed path that no commit changed fails.
 * Without an attribution map the check falls back to the commit email, as an advisory.
 */
export function checkIntegration(config: TeamConfig, check: PrCheck): { errors: string[]; notes: string[] } {
    const inDiff = new Set(check.files);
    const errors: string[] = [];
    const notes: string[] = [];
    const touched = new Set<string>();
    if (!check.attribution) notes.push("advisory: no GitHub attribution; commit emails used (git commit --author can set them)");
    for (const commit of check.commits) {
        const short = commit.sha.slice(0, 9);
        const files = commit.files.filter((f) => inDiff.has(f) && f !== TEAM_FILE);
        for (const f of files) touched.add(f);
        const owners: { who: string; held: Position[] }[] = [];
        if (check.attribution) {
            const login = check.attribution.get(commit.sha);
            if (login) {
                owners.push({ who: `track PR author ${login}`, held: positionsOfLogin(config, login) });
            } else {
                owners.push({ who: `PR author ${check.prAuthor}`, held: positionsOfLogin(config, check.prAuthor) });
                if (check.actor.trim().toLowerCase() !== check.prAuthor.trim().toLowerCase()) {
                    owners.push({ who: `actor ${check.actor}`, held: positionsOfLogin(config, check.actor) });
                }
            }
        } else {
            owners.push({ who: `author ${commit.email || "(no email)"}`, held: positionsOf(config, commit.email) });
        }
        const kind = commit.merge ? "merge commit" : "commit";
        for (const file of files) {
            for (const { who, held } of owners) {
                const owner = notOwned(config, file, held);
                if (owner) errors.push(`${short}: ${kind} changes ${file} (owned by ${owner}); ${who} holds ${held.join(", ") || "nothing"}`);
            }
        }
    }
    for (const file of check.files) {
        if (file === TEAM_FILE || ownersOf(config, file) === "all") continue;
        if (!touched.has(file)) errors.push(`${file}: not attributable to any commit`);
    }
    return { errors, notes };
}

/** Repository API lookup: the author of the first merged PR that GitHub associates with `sha`. */
export async function attributeByApi(
    commits: CommitChange[],
    repo: string,
    token: string,
    get: (url: string, token: string) => Promise<unknown> = githubGet,
): Promise<Attribution> {
    const attribution: Attribution = new Map();
    for (const commit of commits) {
        const pulls = await get(`https://api.github.com/repos/${repo}/commits/${commit.sha}/pulls`, token);
        if (!Array.isArray(pulls)) throw new Error(`GitHub API: no PR list for ${commit.sha}`);
        const merged = pulls
            .filter((p): p is { merged_at: string; user: { login: string } } =>
                typeof p === "object" && p !== null && typeof p.merged_at === "string" && typeof p.user?.login === "string",
            )
            .sort((a, b) => a.merged_at.localeCompare(b.merged_at));
        attribution.set(commit.sha, merged[0]?.user.login.toLowerCase());
    }
    return attribution;
}

async function githubGet(url: string, token: string): Promise<unknown> {
    const response = await fetch(url, {
        headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28" },
    });
    if (!response.ok) throw new Error(`GitHub API ${response.status} for ${url}`);
    return response.json();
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

const USAGE = "usage: check-positions.ts --base <sha> [--head <sha>] [--pr-author <login> [--actor <login>]] | --whoami";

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
    const actor = arg("--actor") ?? prAuthor;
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
    const files = changedFiles(base, head);
    if (prAuthor !== undefined) {
        const commits = commitsInRange(base, head);
        const token = process.env.GITHUB_TOKEN;
        const repo = process.env.GITHUB_REPOSITORY;
        let attribution: Attribution | undefined;
        if (token && repo && config.mode === "team") {
            try {
                attribution = await attributeByApi(commits, repo, token);
            } catch (error) {
                console.error(`✗ cannot attribute commits: ${(error as Error).message}; the check fails closed`);
                process.exit(1);
            }
        }
        const result = checkPr(config, { prAuthor, actor: actor ?? prAuthor, files, commits, attribution });
        for (const note of result.notes) console.log(`note: ${note}`);
        for (const error of result.errors) console.error(`✗ ${error}`);
        console.log(
            `check-positions: Mode: ${config.mode} at ${base}; PR author ${prAuthor}, actor ${actor}; ` +
                `${files.length} file(s), ${result.errors.length} error(s)`,
        );
        process.exit(result.errors.length === 0 ? 0 : 1);
    }
    if (config.mode === "solo") {
        console.log(`check-positions: Mode: solo at ${base} — no position check (CI still guards docs/team.md)`);
        process.exit(0);
    }
    const inDiff = new Set(files);
    const commits = commitsInRange(base, head).map((c) => ({ ...c, files: c.files.filter((f) => inDiff.has(f)) }));
    const errors = checkCommits(config, commits);
    for (const error of errors) console.error(`✗ ${error}`);
    console.log(
        `check-positions (advisory, by commit email): ${commits.length} commit(s), ${errors.length} error(s). ` +
            "CI decides with --pr-author and --actor.",
    );
    process.exit(errors.length === 0 ? 0 : 1);
}
