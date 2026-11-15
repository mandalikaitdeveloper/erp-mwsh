// Reads the team mode, the position holders, and the path ownership table from docs/team.md.
// check-positions.ts and team-queue.ts share this parser (docs/team.md → Positions, Path ownership).

export const POSITIONS = ["SA", "ARC", "BE", "FE", "QA"] as const;
export type Position = (typeof POSITIONS)[number];

export interface PositionRow {
    code: Position;
    name: string;
    holder: string;
    emails: string[];
    /** GitHub logins, lower case. CI trusts the authenticated PR author login, not the email. */
    logins: string[];
}

export interface OwnershipRow {
    glob: string;
    /** `all` means every position may write the path. */
    positions: Position[] | "all";
}

export interface TeamConfig {
    mode: "solo" | "team";
    positions: PositionRow[];
    ownership: OwnershipRow[];
}

/** Paths that no ownership row matches belong to this position. */
export const FALLBACK_OWNER: Position = "ARC";

function isPosition(value: string): value is Position {
    return (POSITIONS as readonly string[]).includes(value);
}

function cells(row: string): string[] {
    return row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim().replace(/^`|`$/g, ""));
}

/** Rows of the first Markdown table under the heading `title` (any level). */
export function tableUnder(markdown: string, title: string): string[][] {
    const lines = markdown.split(/\r?\n/);
    const start = lines.findIndex((l) => new RegExp(`^#{2,4} ${title}\\s*$`).test(l));
    if (start < 0) return [];
    const rows: string[][] = [];
    let inTable = false;
    for (const line of lines.slice(start + 1)) {
        if (/^#{1,4} /.test(line)) break;
        if (line.trim().startsWith("|")) {
            inTable = true;
            rows.push(cells(line));
        } else if (inTable) {
            break;
        }
    }
    // Drop the header row and the separator row.
    return rows.slice(2);
}

export function parseTeam(markdown: string): TeamConfig {
    const mode = /^Mode: team$/m.test(markdown) ? "team" : "solo";
    const positions: PositionRow[] = [];
    for (const [code, name, holder, email, login] of tableUnder(markdown, "Positions")) {
        if (!code || !isPosition(code)) continue;
        const list = (cell: string | undefined) =>
            (cell ?? "").split(",").map((e) => e.trim().replace(/^`|`$/g, "").replace(/^@/, "").toLowerCase());
        const emails = list(email).filter((e) => e.includes("@"));
        const logins = list(login).filter((l) => /^[a-z0-9-]+$/.test(l));
        positions.push({ code, name: name ?? code, holder: holder ?? "-", emails, logins });
    }
    const ownership: OwnershipRow[] = [];
    for (const [glob, owners] of tableUnder(markdown, "Path ownership")) {
        if (!glob || !owners) continue;
        if (owners.toLowerCase() === "all") {
            ownership.push({ glob, positions: "all" });
            continue;
        }
        const list = owners.split(",").map((o) => o.trim().replace(/^`|`$/g, "")).filter(isPosition);
        if (list.length > 0) ownership.push({ glob, positions: list });
    }
    return { mode, positions, ownership };
}

/** Positions that this git email holds. */
export function positionsOf(config: TeamConfig, email: string): Position[] {
    const key = email.trim().toLowerCase();
    if (!key) return [];
    return config.positions.filter((p) => p.emails.includes(key)).map((p) => p.code);
}

/** Positions that this GitHub login holds. */
export function positionsOfLogin(config: TeamConfig, login: string): Position[] {
    const key = login.trim().replace(/^@/, "").toLowerCase();
    if (!key) return [];
    return config.positions.filter((p) => p.logins.includes(key)).map((p) => p.code);
}

/** Positions that may write `path`: the first matching ownership row wins. */
export function ownersOf(config: TeamConfig, path: string): Position[] | "all" {
    for (const row of config.ownership) {
        if (new Bun.Glob(row.glob).match(path)) return row.positions;
    }
    return [FALLBACK_OWNER];
}

export function holderOf(config: TeamConfig, code: Position): string {
    return config.positions.find((p) => p.code === code)?.holder ?? "-";
}

/** Runs git and returns stdout; throws with stderr on a non-zero exit. */
export function git(args: string[], cwd?: string): string {
    const result = Bun.spawnSync(["git", ...args], { cwd });
    if (result.exitCode !== 0) {
        throw new Error(`git ${args.join(" ")} failed: ${result.stderr.toString().trim()}`);
    }
    return result.stdout.toString();
}

export function currentEmail(cwd?: string): string {
    try {
        return git(["config", "user.email"], cwd).trim();
    } catch {
        return "";
    }
}
