import { describe, expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
    type Attribution,
    argValue,
    attributeByApi,
    checkCommits,
    checkIntegration,
    checkPr,
    checkTeamFile,
    commitsToAttribute,
    mergeResolutionFiles,
    policyAt,
    resolvePusher,
    getAllPages,
    toListAnswer,
    githubGet,
    nextLink,
    whoami,
} from "../check-positions.ts";
import { type TeamConfig, ownersOf, parseMode, parseTeam, policyFromBase, positionsOf, splitNul } from "../team-config.ts";

const team = (mode: "solo" | "team") => `# Team

\`\`\`
Mode: ${mode}
\`\`\`

## Positions

| Code | Position | Holder | Git email | GitHub login |
|---|---|---|---|---|
| \`SA\` | System Analyst | Ana | ana@example.test | ana-sa |
| \`ARC\` | System Architect | Budi | budi@example.test | budi-dev |
| \`BE\` | Backend developer | Budi | budi@example.test | budi-dev |
| \`FE\` | Frontend developer | Citra | citra@example.test, citra@home.test | @citra-fe |
| \`QA\` | QA Security | - | - | - |

### Path ownership

| Path | Positions |
|---|---|
| \`docs/plans/**\` | all |
| \`docs/qa/**\` | QA |
| \`docs/team.md\` | ARC |
| \`docs/modules/README.md\` | ARC |
| \`docs/modules/**/README.md\` | SA, ARC |
| \`docs/modules/**/ui.md\` | SA |
| \`docs/modules/**\` | ARC |
| \`apps/api/prisma/**\` | ARC |
| \`apps/api/**\` | BE |
| \`apps/web/**\` | FE |
`;

const config = parseTeam(team("team"));

/** Errors of a PR check; the actor defaults to the PR author. */
/** A track-PR attribution map from plain logins (`undefined` = not attributed). */
const viaTrack = (m: Map<string, string | undefined>): Attribution =>
    new Map([...m].map(([sha, login]) => [sha, login ? { login, via: "track PR" as const } : undefined]));

/** Errors of a PR check; the actor (the pusher) defaults to the PR author. */
const pr = (c: TeamConfig, prAuthor: string, files: string[], extra: { actor?: string; commits?: Parameters<typeof checkPr>[1]["commits"]; attribution?: Map<string, string | undefined> | Attribution } = {}) => {
    const a = extra.attribution;
    const attribution = a && [...a.values()].some((v) => typeof v === "string") ? viaTrack(a as Map<string, string | undefined>) : (a as Attribution | undefined);
    return checkPr(c, { prAuthor, actor: extra.actor ?? prAuthor, files, commits: extra.commits ?? [], attribution }).errors;
};

describe("team config", () => {
    test("reads the mode, the holders, and several emails per holder", () => {
        expect(config.mode).toBe("team");
        expect(positionsOf(config, "BUDI@example.test")).toEqual(["ARC", "BE"]);
        expect(positionsOf(config, "citra@home.test")).toEqual(["FE"]);
        expect(positionsOf(config, "nobody@example.test")).toEqual([]);
    });

    test("the first matching ownership row wins; unmatched paths belong to ARC", () => {
        expect(ownersOf(config, "docs/modules/README.md")).toEqual(["ARC"]);
        expect(ownersOf(config, "docs/modules/forecast/anchor-group/README.md")).toEqual(["SA", "ARC"]);
        expect(ownersOf(config, "docs/modules/forecast/anchor-group/api.md")).toEqual(["ARC"]);
        expect(ownersOf(config, "apps/api/prisma/schema.prisma")).toEqual(["ARC"]);
        expect(ownersOf(config, "apps/api/src/app.ts")).toEqual(["BE"]);
        expect(ownersOf(config, "docs/plans/2026-11-15-x.md")).toBe("all");
        expect(ownersOf(config, "scripts/check-positions.ts")).toEqual(["ARC"]);
    });

    test("the repo docs/team.md parses: every position and an ownership table", () => {
        const repo = parseTeam(readFileSync("docs/team.md", "utf8"));
        expect(repo.positions.map((p) => p.code)).toEqual(["SA", "ARC", "BE", "FE", "QA"]);
        expect(repo.ownership.length).toBeGreaterThan(5);
        expect(ownersOf(repo, "apps/web/src/router.tsx")).toEqual(["FE"]);
        expect(ownersOf(repo, "docs/team.md")).toEqual(["ARC"]);
    });
});

describe("check-positions", () => {
    test("solo mode passes every commit", () => {
        const solo = parseTeam(team("solo"));
        expect(checkCommits(solo, [{ sha: "a".repeat(40), email: "x@y.test", files: ["apps/web/a.ts"] }])).toEqual([]);
    });

    test("a commit inside the author's positions passes", () => {
        expect(
            checkCommits(config, [
                { sha: "b".repeat(40), email: "budi@example.test", files: ["apps/api/prisma/schema.prisma", "apps/api/src/a.ts", "docs/plans/p.md"] },
            ]),
        ).toEqual([]);
    });

    test("a commit that touches another position's path fails and names the owner", () => {
        const errors = checkCommits(config, [
            { sha: "c".repeat(40), email: "budi@example.test", files: ["apps/web/src/a.tsx", "docs/qa/r.md"] },
        ]);
        expect(errors).toHaveLength(2);
        expect(errors[0]).toContain("FE (Citra)");
        expect(errors[1]).toContain("QA (-)");
    });

    test("SA cannot change the contract or the API docs", () => {
        const errors = checkCommits(config, [
            { sha: "d".repeat(40), email: "ana@example.test", files: ["docs/modules/x/README.md", "docs/modules/x/api.md"] },
        ]);
        expect(errors).toHaveLength(1);
        expect(errors[0]).toContain("docs/modules/x/api.md");
    });

    test("an author email outside the Positions table fails", () => {
        const errors = checkCommits(config, [{ sha: "e".repeat(40), email: "intruder@example.test", files: ["docs/plans/p.md"] }]);
        expect(errors).toHaveLength(1);
        expect(errors[0]).toContain("holds no position");
    });
});

describe("check-positions --pr-author (CI authority)", () => {
    test("a PR inside the author's positions passes", () => {
        expect(pr(config, "budi-dev", ["apps/api/src/a.ts", "packages/x.ts", "docs/plans/p.md"])).toEqual([]);
        expect(pr(config, "Citra-FE", ["apps/web/src/a.tsx"])).toEqual([]);
    });

    test("a PR that touches another position's path fails and names the owner", () => {
        const errors = pr(config, "citra-fe", ["apps/web/src/a.tsx", "apps/api/src/b.ts"]);
        expect(errors).toHaveLength(1);
        expect(errors[0]).toContain("BE (Budi)");
    });

    test("an unknown PR author login fails", () => {
        const errors = pr(config, "stranger", ["docs/plans/p.md"]);
        expect(errors).toHaveLength(1);
        expect(errors[0]).toContain("holds no position");
    });

    test("the actor (the pusher) must also own every path", () => {
        const errors = pr(config, "budi-dev", ["apps/api/src/a.ts"], { actor: "citra-fe" });
        expect(errors.some((e) => e.includes("actor citra-fe"))).toBe(true);
        expect(pr(config, "budi-dev", ["apps/api/src/a.ts"], { actor: "stranger" })[0]).toContain("actor stranger holds no position");
    });

    test("only ARC may change docs/team.md", () => {
        expect(pr(config, "ana-sa", ["docs/team.md"])[0]).toContain("not ARC at the base");
        expect(pr(config, "budi-dev", ["docs/team.md"])).toEqual([]);
    });
});

describe("docs/team.md guard in both modes", () => {
    const owner = (mode: "solo" | "team") =>
        parseTeam(
            team(mode)
                .replace("| \`ARC\` | System Architect | Budi | budi@example.test | budi-dev |", "| \`ARC\` | System Architect | Mikael | mikael@example.test | mikael-arc |"),
        );

    test("solo mode: another login that replaces the ARC row fails", () => {
        const errors = pr(owner("solo"), "intruder", ["docs/team.md"]);
        expect(errors).toHaveLength(1);
        expect(errors[0]).toContain("not ARC at the base");
    });

    test("solo mode: another login that flips Mode to team fails, also as the pusher", () => {
        expect(pr(owner("solo"), "intruder", ["docs/team.md", "apps/web/a.tsx"]).length).toBeGreaterThan(0);
        expect(pr(owner("solo"), "mikael-arc", ["docs/team.md"], { actor: "intruder" })).toHaveLength(1);
    });

    test("the registered ARC login passes in both modes", () => {
        expect(pr(owner("solo"), "mikael-arc", ["docs/team.md"])).toEqual([]);
        expect(pr(owner("team"), "mikael-arc", ["docs/team.md"])).toEqual([]);
    });

    test("solo mode leaves every other path unchecked", () => {
        expect(pr(owner("solo"), "anyone", ["apps/web/a.tsx", "apps/api/b.ts"])).toEqual([]);
    });

    test("bootstrap: a solo base without an ARC login accepts the change once, with a note", () => {
        const empty = parseTeam(team("solo").replace("| \`ARC\` | System Architect | Budi | budi@example.test | budi-dev |", "| \`ARC\` | System Architect | - | - | - |"));
        const result = checkTeamFile(empty, { prAuthor: "anyone", actor: "anyone", files: ["docs/team.md"] });
        expect(result.errors).toEqual([]);
        expect(result.notes[0]).toContain("bootstrap");
    });

    test("a team base without an ARC login fails closed", () => {
        const empty = parseTeam(team("team").replace("| \`ARC\` | System Architect | Budi | budi@example.test | budi-dev |", "| \`ARC\` | System Architect | - | - | - |"));
        expect(checkTeamFile(empty, { prAuthor: "budi-dev", actor: "budi-dev", files: ["docs/team.md"] }).errors[0]).toContain("fails closed");
    });
});

describe("policy from the base revision", () => {
    const base = team("team");
    const show = (heads: Record<string, string>) => (spec: string) => {
        const text = heads[spec];
        if (text === undefined) throw new Error("missing");
        return text;
    };

    test("a head that flips Mode to solo is still checked against the team-mode base", () => {
        const policy = policyAt("base1", show({ "base1:docs/team.md": base }));
        expect(policy.mode).toBe("team");
        expect(pr(policy, "citra-fe", ["docs/team.md", "apps/api/src/a.ts"]).length).toBeGreaterThanOrEqual(2);
    });

    test("a head that adds its own login is still unknown at the base", () => {
        const policy = policyAt("base1", show({ "base1:docs/team.md": base }));
        expect(pr(policy, "newcomer", ["docs/team.md"]).length).toBeGreaterThan(0);
    });

    test("a base without docs/team.md fails closed", () => {
        expect(() => policyAt("base2", show({}))).toThrow("fails closed");
    });
});

describe("whoami (policy from the job base ref)", () => {
    const fromBase = (c: TeamConfig, fetched = true, ref = "origin/staging") => ({ config: c, fetched, ref });

    test("no user.email asks to set it first in team mode", () => {
        const result = whoami(fromBase(config), "");
        expect(result.ok).toBe(false);
        expect(result.message).toContain("git config user.email");
    });

    test("solo mode at the policy ref holds every position, also without an email", () => {
        expect(whoami(fromBase(parseTeam(team("solo"))), "x@y.test")).toMatchObject({ ok: true });
        expect(whoami(fromBase(parseTeam(team("solo"))), "")).toMatchObject({ ok: true });
    });

    test("solo mode names the policy ref", () => {
        expect(whoami(fromBase(parseTeam(team("solo")), true, "origin/main"), "").message).toBe(
            "Mode: solo di origin/main — semua posisi",
        );
    });

    test("team mode with a registered email lists its positions and names the ref", () => {
        const result = whoami(fromBase(config), "budi@example.test");
        expect(result).toMatchObject({ ok: true, positions: ["ARC", "BE"] });
        expect(result.message).toBe("Mode: team di origin/staging — budi@example.test memegang: ARC, BE");
    });

    test("team mode with an unregistered email says the position is not registered", () => {
        const result = whoami(fromBase(config), "new@example.test");
        expect(result.ok).toBe(false);
        expect(result.message).toContain("posisi belum terdaftar — jalankan start-feature");
    });

    test("team mode with empty holders says the position is not registered", () => {
        const empty = parseTeam(team("team").replace(/\| [a-z.@, ]+example\.test[^|]*\|/g, "| - |"));
        expect(whoami(fromBase(empty), "budi@example.test").message).toContain("posisi belum terdaftar");
    });

    test("team mode when the policy ref is unreachable stays read-only and names the ref", () => {
        const result = whoami(fromBase(config, false), "budi@example.test");
        expect(result.ok).toBe(false);
        expect(result.message).toContain("origin/staging tidak terjangkau");
        expect(result.message).not.toContain("origin/main");
    });

    test("solo mode at the last fetched policy ref proceeds with a note", () => {
        const result = whoami(fromBase(parseTeam(team("solo")), false), "x@y.test");
        expect(result.ok).toBe(true);
        expect(result.message).toContain("salinan terakhir");
        expect(result.message).toContain("origin/staging");
    });

    test("an unreadable policy names the ref and stays read-only", () => {
        const result = whoami({ fetched: true, ref: "origin/staging", error: "missing" }, "budi@example.test");
        expect(result.ok).toBe(false);
        expect(result.message).toContain("docs/team.md di origin/staging tidak bisa dibaca");
    });

    test("policyFromBase reads the given ref, never the working tree", () => {
        const calls: string[] = [];
        const run = (args: string[]) => {
            calls.push(args.join(" "));
            if (args[0] === "show") return team("team");
            return "";
        };
        const policy = policyFromBase(run, "origin/staging");
        expect(policy.fetched).toBe(true);
        expect(policy.ref).toBe("origin/staging");
        expect(policy.config?.mode).toBe("team");
        expect(calls).toEqual(["fetch --quiet origin staging", "show origin/staging:docs/team.md"]);
    });

    test("policyFromBase fetches and reads origin/main for a main ref", () => {
        const calls: string[] = [];
        const policy = policyFromBase((args) => {
            calls.push(args.join(" "));
            return args[0] === "show" ? team("solo") : "";
        }, "origin/main");
        expect(policy.ref).toBe("origin/main");
        expect(calls).toEqual(["fetch --quiet origin main", "show origin/main:docs/team.md"]);
    });

    test("policyFromBase marks a failed fetch and keeps the cached ref", () => {
        const policy = policyFromBase((args) => {
            if (args[0] === "fetch") throw new Error("offline");
            return team("solo");
        }, "origin/staging");
        expect(policy).toMatchObject({ fetched: false, ref: "origin/staging" });
        expect(policy.config?.mode).toBe("solo");
    });
});

describe("mode parsing fails closed", () => {
    test("exact solo and team parse", () => {
        expect(parseMode("Mode: solo")).toBe("solo");
        expect(parseMode("x\nMode: team\ny")).toBe("team");
    });

    test("a missing, repeated, padded, or unknown mode throws", () => {
        expect(() => parseMode("no mode here")).toThrow("exactly one");
        expect(() => parseMode("Mode: team\nMode: solo")).toThrow("exactly one");
        expect(() => parseMode("Mode: team ")).toThrow("invalid");
        expect(() => parseMode("Mode: split")).toThrow("invalid");
        expect(() => parseMode("")).toThrow("exactly one");
    });
});

describe("paths and arguments", () => {
    test("NUL-separated output keeps unicode, tab, and newline paths raw", () => {
        expect(splitNul("apps/web/caf\u00e9.tsx\0apps/web/a\tb.ts\0apps/web/a\nb.ts\0")).toEqual([
            "apps/web/caf\u00e9.tsx",
            "apps/web/a\tb.ts",
            "apps/web/a\nb.ts",
        ]);
        expect(ownersOf(config, "apps/web/caf\u00e9.tsx")).toEqual(["FE"]);
    });

    test("a flag without a value is a usage error", () => {
        expect(argValue(["--pr-author"], "--pr-author")).toBeInstanceOf(Error);
        expect(argValue(["--pr-author", "--base", "x"], "--pr-author")).toBeInstanceOf(Error);
        expect(argValue(["--base", "x"], "--pr-author")).toBeUndefined();
        expect(argValue(["--pr-author", "budi-dev"], "--pr-author")).toBe("budi-dev");
    });
});

describe("integration PR opened by QA", () => {
    const withQa = parseTeam(team("team").replace("| \`QA\` | QA Security | - | - | - |", "| \`QA\` | QA Security | Dewi | dewi@example.test | dewi-qa |"));
    const sha = (c: string) => c.repeat(40);
    const files = ["apps/api/src/a.ts", "apps/web/src/a.tsx", "docs/qa/r.md"];
    const commits = [
        { sha: sha("1"), email: "budi@example.test", files: ["apps/api/src/a.ts"] },
        { sha: sha("2"), email: "citra@example.test", files: ["apps/web/src/a.tsx"] },
        { sha: sha("3"), email: "dewi@example.test", files: ["docs/qa/r.md"] },
        { sha: sha("4"), email: "budi@example.test", files: ["apps/web/src/a.tsx"], merge: true },
    ];
    // sha 4 is the GitHub merge of the FE track PR into the feature branch.
    const byApi = new Map<string, string | undefined>([
        [sha("1"), "budi-dev"],
        [sha("2"), "citra-fe"],
        [sha("3"), undefined],
        [sha("4"), "citra-fe"],
    ]);

    test("each commit attributed to the login of its merged track PR passes", () => {
        expect(pr(withQa, "dewi-qa", files, { commits, attribution: byApi })).toEqual([]);
    });

    test("a spoofed author email does not help: attribution comes from the track PR login", () => {
        const spoofed = [{ sha: sha("9"), email: "budi@example.test", files: ["apps/api/src/a.ts"] }];
        const attribution = new Map([[sha("9"), "citra-fe"]]);
        const errors = pr(withQa, "dewi-qa", ["apps/api/src/a.ts"], { commits: spoofed, attribution });
        expect(errors.some((e) => e.includes("track PR author citra-fe"))).toBe(true);
    });

    test("a direct push by QA into another position's path fails", () => {
        const pushed = [{ sha: sha("8"), email: "budi@example.test", files: ["apps/api/src/a.ts"] }];
        const errors = pr(withQa, "dewi-qa", ["apps/api/src/a.ts"], { commits: pushed, attribution: new Map([[sha("8"), undefined]]) });
        expect(errors.some((e) => e.includes("PR author dewi-qa"))).toBe(true);
    });

    test("an evil local merge fails, even when an owner commit changed the same path", () => {
        const evil = [
            { sha: sha("5"), email: "budi@example.test", files: ["apps/api/src/a.ts"] },
            { sha: sha("6"), email: "budi@example.test", files: ["apps/api/src/a.ts", "apps/web/src/evil.tsx"], merge: true },
        ];
        const attribution = new Map<string, string | undefined>([[sha("5"), "budi-dev"], [sha("6"), undefined]]);
        const errors = pr(withQa, "dewi-qa", ["apps/api/src/a.ts", "apps/web/src/evil.tsx"], { commits: evil, attribution });
        expect(errors.some((e) => e.includes("merge commit changes apps/api/src/a.ts"))).toBe(true);
        expect(errors.some((e) => e.includes("merge commit changes apps/web/src/evil.tsx"))).toBe(true);
    });

    test("paths a merge from main brings, outside the PR diff, are not checked", () => {
        const fromMain = [{ sha: sha("7"), email: "dewi@example.test", files: ["apps/web/src/main-only.tsx", "docs/qa/r.md"], merge: true }];
        const attribution = new Map<string, string | undefined>([[sha("7"), undefined]]);
        expect(pr(withQa, "dewi-qa", ["docs/qa/r.md"], { commits: fromMain, attribution })).toEqual([]);
    });

    test("a changed path that no commit changed fails", () => {
        const result = checkIntegration(withQa, {
            prAuthor: "dewi-qa",
            actor: "dewi-qa",
            files: ["apps/api/src/a.ts", "apps/web/src/ghost.tsx"],
            commits: [{ sha: sha("1"), email: "budi@example.test", files: ["apps/api/src/a.ts"] }],
            attribution: viaTrack(byApi),
        });
        expect(result.errors).toEqual(["apps/web/src/ghost.tsx: not attributable to any commit"]);
    });

    test("a non-QA author of a multi-position PR fails without the integration path", () => {
        expect(pr(withQa, "budi-dev", ["apps/api/src/a.ts", "apps/web/src/a.tsx"])).toHaveLength(1);
    });

    test("an ARC commit on the integration branch with a verified signature passes", () => {
        const arc = [{ sha: sha("a"), email: "budi@example.test", files: ["packages/shared/x.ts"] }];
        const attribution: Attribution = new Map([[sha("a"), { login: "budi-dev", via: "signed commit" as const }]]);
        expect(pr(withQa, "dewi-qa", ["packages/shared/x.ts"], { commits: arc, attribution })).toEqual([]);
    });

    test("an unsigned ARC commit without a track PR falls back to the QA author and fails", () => {
        const arc = [{ sha: sha("b"), email: "budi@example.test", files: ["packages/shared/x.ts"] }];
        const errors = pr(withQa, "dewi-qa", ["packages/shared/x.ts"], { commits: arc, attribution: new Map([[sha("b"), undefined]]) });
        expect(errors.some((e) => e.includes("PR author dewi-qa"))).toBe(true);
    });

    test("a clean merge from main on a shared path adds no resolution path, so it passes", () => {
        // The feature and main both changed apps/api/src/a.ts; the merge commit's resolution paths
        // (mergeResolutionFiles) are empty for a clean merge.
        const commitsShared = [
            { sha: sha("c"), email: "budi@example.test", files: ["apps/api/src/a.ts"] },
            { sha: sha("d"), email: "dewi@example.test", files: [], merge: true },
        ];
        const attribution = new Map<string, string | undefined>([[sha("c"), "budi-dev"], [sha("d"), undefined]]);
        expect(pr(withQa, "dewi-qa", ["apps/api/src/a.ts", "apps/web/src/a.tsx"], {
            commits: [...commitsShared, { sha: sha("e"), email: "citra@example.test", files: ["apps/web/src/a.tsx"] }],
            attribution: new Map([...attribution, [sha("e"), "citra-fe"]]),
        })).toEqual([]);
    });

    test("without attribution the integration check is labelled advisory", () => {
        const result = checkIntegration(withQa, { prAuthor: "dewi-qa", actor: "dewi-qa", files, commits });
        expect(result.notes[0]).toContain("advisory");
    });
});

describe("attributeByApi", () => {
    const API = "https://api.github.com/repos/o/r";
    const COMPARE = `${API}/compare/b0...h0?per_page=100`;
    const POOL = 8;
    const pull = (number: number, base: string, login: string, mergedAt: string | null = "2026-11-15T01:00:00Z") => ({
        number,
        merged_at: mergedAt,
        user: { login },
        base: { ref: base },
    });
    const unsigned = (sha: string) => ({ sha, author: null, committer: null, commit: { verification: { verified: false } } });
    const signed = (sha: string, author: string, committer: string, verified = true) => ({
        sha,
        author: { login: author },
        committer: { login: committer },
        commit: { verification: { verified } },
    });
    const shas = (...list: string[]) => list.map((sha) => ({ sha, email: "x", files: [] }));
    const run = (commits: { sha: string }[], get: (url: string) => Promise<unknown>) =>
        attributeByApi(shas(...commits.map((c) => c.sha)), "o/r", "t", "feature/x", "b0", "h0", get);
    const pullsUrl = (sha: string) => `${API}/commits/${sha}/pulls?per_page=100`;

    /** A fake GitHub: the answer of /commits/{sha}/pulls per commit, and the compare list. */
    const fakeApi = (world: { pulls?: Record<string, unknown[]>; compare: unknown[] }) => {
        const calls: string[] = [];
        const get = async (url: string) => {
            calls.push(url);
            const lookup = /\/commits\/([^/]+)\/pulls\?per_page=100$/.exec(url);
            if (lookup) return world.pulls?.[lookup[1] ?? ""] ?? [];
            if (url === COMPARE) return world.compare;
            throw new Error(`unexpected call ${url}`);
        };
        return { calls, get };
    };

    test("counts only a merged PR into the integration branch, lower case, earliest first", async () => {
        const api = fakeApi({
            pulls: {
                aaa: [
                    pull(1, "feature/x", "Open", null),
                    pull(2, "main", "MainAuthor", "2026-11-14T00:00:00Z"),
                    pull(3, "feature/x", "Later", "2026-11-15T02:00:00Z"),
                    pull(4, "feature/x", "Citra-FE", "2026-11-15T01:00:00Z"),
                ],
                bbb: [pull(2, "main", "MainAuthor", "2026-11-14T00:00:00Z")],
            },
            compare: [unsigned("aaa"), unsigned("bbb")],
        });
        const map = await run([{ sha: "aaa" }, { sha: "bbb" }], api.get);
        expect(map.get("aaa")).toEqual({ login: "citra-fe", via: "track PR" });
        expect(map.get("bbb")).toBeUndefined();
    });

    test("a PR merged into another branch does not attribute the commit", async () => {
        const api = fakeApi({ pulls: { c1: [pull(7, "feature/other", "budi-dev")] }, compare: [unsigned("c1")] });
        expect((await run([{ sha: "c1" }], api.get)).get("c1")).toBeUndefined();
    });

    test("a verified signature with matching author and committer attributes the signer", async () => {
        const api = fakeApi({ compare: [signed("c2", "Budi-Dev", "budi-dev")] });
        expect((await run([{ sha: "c2" }], api.get)).get("c2")).toEqual({ login: "budi-dev", via: "signed commit" });
    });

    test("an unverified commit, a web-flow signer, or mismatched logins attribute nobody", async () => {
        const api = fakeApi({
            compare: [signed("u1", "budi-dev", "budi-dev", false), signed("u2", "web-flow", "web-flow"), signed("u3", "budi-dev", "citra-fe")],
        });
        const map = await run([{ sha: "u1" }, { sha: "u2" }, { sha: "u3" }], api.get);
        expect([...map.values()]).toEqual([undefined, undefined, undefined]);
    });

    test("a compare entry that holds only a SHA fails closed for a commit that needs it (CP2-F1)", async () => {
        const bad: unknown[] = [
            { sha: "c" },
            { sha: "c", author: null, committer: null },
            { sha: "c", author: null, committer: null, commit: {} },
            { sha: "c", author: null, committer: null, commit: { verification: {} } },
            { sha: "c", author: null, committer: null, commit: { verification: { verified: "true" } } },
            { sha: "c", author: "x", committer: null, commit: { verification: { verified: false } } },
            { sha: "c", author: null, commit: { verification: { verified: false } } },
        ];
        for (const entry of bad) {
            const api = fakeApi({ compare: [entry] });
            await expect(run([{ sha: "c" }], api.get)).rejects.toThrow("incomplete compare entry");
        }
    });

    test("an author or committer that is not null or an object with a non-empty login fails closed (CP3-F1)", async () => {
        const verification = { verified: true };
        const goodUser = { login: "budi-dev" };
        const badUsers: unknown[] = [{}, { login: "" }, { login: "   " }, { login: 5 }, { login: null }, [], "budi-dev", 7, true];
        for (const bad of badUsers) {
            for (const entry of [
                { sha: "c", author: bad, committer: bad, commit: { verification } },
                { sha: "c", author: goodUser, committer: bad, commit: { verification } },
                { sha: "c", author: bad, committer: goodUser, commit: { verification } },
            ]) {
                const api = fakeApi({ compare: [entry] });
                await expect(run([{ sha: "c" }], api.get)).rejects.toThrow("incomplete compare entry");
            }
        }
    });

    test("an incomplete compare entry of a commit with a track PR does not matter", async () => {
        const api = fakeApi({ pulls: { c: [pull(1, "feature/x", "Citra-FE")] }, compare: [] });
        expect((await run([{ sha: "c" }], api.get)).get("c")).toEqual({ login: "citra-fe", via: "track PR" });
    });

    test("an API answer that is not a list fails closed", async () => {
        await expect(run([{ sha: "c" }], async () => ({ message: "Not Found" }))).rejects.toThrow("no list for");
    });

    test("follows pagination: the integration-branch PR on page 2 of a commit lookup still attributes the commit", async () => {
        const page1 = Array.from({ length: 100 }, (_, i) => pull(100 + i, "feature/other", `other${i}`));
        const get = async (url: string) => {
            if (url === pullsUrl("p2")) return { items: page1, next: "https://api.github.com/next-page-2" };
            if (url === "https://api.github.com/next-page-2") return [pull(5, "feature/x", "Citra-FE")];
            if (url === COMPARE) return [unsigned("p2")];
            throw new Error(`unexpected call ${url}`);
        };
        expect((await run([{ sha: "p2" }], get)).get("p2")).toEqual({ login: "citra-fe", via: "track PR" });
    });

    // Literal answers of the old endpoint /commits/{sha}/pulls (CP1-F3): the same filter and the
    // same order as the rule before the batch change, so the same login comes out.
    test("parity with the per-commit rule: two candidate track PRs, a commit on the default branch, and a signature", async () => {
        const api = fakeApi({
            pulls: {
                // Two candidate track PRs: the earliest merged_at wins, whatever the list order.
                "two-tracks": [pull(12, "feature/x", "Later-Dev", "2026-11-15T03:00:00Z"), pull(11, "feature/x", "Citra-FE", "2026-11-15T01:00:00Z")],
                // A commit that already sits on the default branch: the old endpoint lists the PR
                // that brought it into the default branch (base `staging`) and the track PR. Only
                // the PR into the integration branch counts.
                "on-default": [pull(20, "staging", "Release-Dev", "2026-11-10T00:00:00Z"), pull(21, "feature/x", "Dewi-BE", "2026-11-15T02:00:00Z")],
                // Only a PR into the default branch: no track PR; the signature decides.
                "default-only": [pull(22, "staging", "Release-Dev", "2026-11-10T00:00:00Z")],
                "other-base": [pull(14, "feature/other", "Other-Dev")],
                "open-pr": [pull(15, "feature/x", "Open-Dev", null)],
            },
            compare: [
                signed("two-tracks", "someone", "someone"),
                signed("on-default", "someone", "someone"),
                signed("default-only", "Budi-Dev", "budi-dev"),
                unsigned("other-base"),
                unsigned("open-pr"),
                signed("signed-same", "Budi-Dev", "budi-dev"),
                signed("signed-web", "web-flow", "web-flow"),
                unsigned("unsigned"),
                signed("signed-diff", "budi-dev", "citra-fe"),
            ],
        });
        const map = await run(
            ["two-tracks", "on-default", "default-only", "other-base", "open-pr", "signed-same", "signed-web", "unsigned", "signed-diff"].map((sha) => ({ sha })),
            api.get,
        );
        expect(Object.fromEntries(map)).toEqual({
            "two-tracks": { login: "citra-fe", via: "track PR" },
            "on-default": { login: "dewi-be", via: "track PR" },
            "default-only": { login: "budi-dev", via: "signed commit" },
            "other-base": undefined,
            "open-pr": undefined,
            "signed-same": { login: "budi-dev", via: "signed commit" },
            "signed-web": undefined,
            unsigned: undefined,
            "signed-diff": undefined,
        });
    });

    test("no commit needs the compare list when every commit has a track PR", async () => {
        const api = fakeApi({ pulls: { t1: [pull(1, "feature/x", "Citra-FE")] }, compare: [] });
        await run([{ sha: "t1" }], api.get);
        expect(api.calls).toEqual([pullsUrl("t1")]);
    });

    test("no commits make no call", async () => {
        const calls: string[] = [];
        const map = await run([], async (url) => {
            calls.push(url);
            return [];
        });
        expect(map.size).toBe(0);
        expect(calls).toEqual([]);
    });

    test("the lookups never run more than the pool size at once, and the result keeps the commit order", async () => {
        const all = Array.from({ length: 40 }, (_, i) => `q${String(i).padStart(2, "0")}`);
        let inFlight = 0;
        let peak = 0;
        const get = async (url: string) => {
            const lookup = /\/commits\/(q\d+)\/pulls\?per_page=100$/.exec(url);
            if (lookup) {
                inFlight++;
                peak = Math.max(peak, inFlight);
                // The later commits answer first, so a result in completion order would be reversed.
                await Bun.sleep(40 - Number((lookup[1] ?? "q0").slice(1)));
                inFlight--;
                return [pull(1, "feature/x", "Citra-FE")];
            }
            throw new Error(`unexpected call ${url}`);
        };
        const map = await run(all.map((sha) => ({ sha })), get);
        expect(peak).toBe(POOL);
        expect([...map.keys()]).toEqual(all);
    });

    test("fails closed: a commit that the compare list does not return", async () => {
        const api = fakeApi({ pulls: { known: [pull(3, "feature/x", "Citra-FE")] }, compare: [unsigned("known")] });
        await expect(run([{ sha: "known" }, { sha: "missing" }], api.get)).rejects.toThrow("missing");
    });

    test("fails closed: a GitHub API error on one lookup, and no new lookup starts after it", async () => {
        const started: string[] = [];
        const get = async (url: string) => {
            started.push(url);
            if (url === pullsUrl("c00")) throw new Error("GitHub API 502 for lookup");
            await Bun.sleep(5);
            return [pull(1, "feature/x", "Citra-FE")];
        };
        const all = Array.from({ length: 100 }, (_, i) => ({ sha: `c${String(i).padStart(2, "0")}` }));
        await expect(run(all, get)).rejects.toThrow("GitHub API 502");
        expect(started.length).toBeLessThan(100);
    });

    test("fails closed: a GitHub API error on the compare list", async () => {
        const get = async (url: string) => {
            if (url === pullsUrl("c")) return [];
            throw new Error("GitHub API 502 for compare");
        };
        await expect(run([{ sha: "c" }], get)).rejects.toThrow("GitHub API 502");
    });

    test("fails closed: more pages than the page limit", async () => {
        const endless = async () => ({ items: [pull(1, "feature/other", "x")], next: "https://api.github.com/again" });
        await expect(run([{ sha: "c" }], endless)).rejects.toThrow("more than 20 pages");
        const compareEndless = async (url: string) =>
            url === pullsUrl("c") ? [] : { items: [unsigned("c")], next: "https://api.github.com/again" };
        await expect(run([{ sha: "c" }], compareEndless)).rejects.toThrow("more than 20 pages");
    });
});

describe("commitsToAttribute (only a commit that can produce an error is looked up)", () => {
    const sha = (c: string) => c.repeat(40);
    const files = ["apps/api/src/a.ts", "apps/web/src/a.tsx", "docs/plans/p.md", "docs/team.md"];
    const commit = (id: string, changed: string[], merge = false) => ({ sha: sha(id), email: "x@example.test", files: changed, merge });
    const commits = [
        commit("1", ["apps/api/src/a.ts"]), // owned path in the diff: looked up
        commit("2", ["docs/plans/p.md"]), // owner "all": no error possible
        commit("3", ["apps/web/src/outside-the-diff.tsx"]), // not in the PR diff
        commit("4", ["docs/team.md"]), // TEAM_FILE: checkTeamFile owns it
        commit("5", []), // clean merge: no resolution path
        commit("6", ["docs/plans/p.md", "apps/web/src/a.tsx"], true), // evil merge: owned path
    ];

    test("selects the commits with an owned path of the diff, in commit order", () => {
        expect(commitsToAttribute(config, { files, commits }).map((c) => c.sha)).toEqual([sha("1"), sha("6")]);
    });

    test("a skipped commit cannot change the result of checkIntegration, whatever its attribution", () => {
        const reduced = commitsToAttribute(config, { files, commits });
        const attributedAs = (login: string | undefined, only: { sha: string }[]) =>
            new Map(only.map((c) => [c.sha, login ? { login, via: "track PR" as const } : undefined]));
        const check = (attribution: Attribution) => checkIntegration(config, { prAuthor: "budi-dev", actor: "budi-dev", files, commits, attribution });
        // Looked-up commits: sha 1 by BE, sha 6 (an evil merge on an FE path) by BE too, so the result holds an error.
        const looked = attributedAs("budi-dev", reduced.filter((c) => c.sha === sha("1")));
        looked.set(sha("6"), { login: "budi-dev", via: "track PR" });
        const skipped = commits.filter((c) => !reduced.includes(c));
        const baseline = check(looked);
        expect(baseline.errors.some((e) => e.startsWith(sha("6").slice(0, 9)))).toBe(true);
        for (const login of [undefined, "budi-dev", "citra-fe", "nobody-at-all"]) {
            const full = new Map([...attributedAs(login, skipped), ...looked]);
            expect(check(full)).toEqual(baseline);
        }
        // The reduced map (skipped commits absent) gives the same result as a full map.
        expect(check(looked)).toEqual(check(new Map([...attributedAs("budi-dev", skipped), ...looked])));
    });

    test("300 commits where only some touch owned paths: the lookups follow the owned commits, not the PR size", async () => {
        const many = Array.from({ length: 300 }, (_, i) => {
            const id = `m${String(i).padStart(3, "0")}`;
            // 60 commits change an owned path of the diff; the other 240 change a plan file.
            return { sha: id, email: "x@example.test", files: [i < 60 ? "apps/api/src/a.ts" : "docs/plans/p.md"] };
        });
        const looked = commitsToAttribute(config, { files, commits: many });
        expect(looked).toHaveLength(60);
        const calls: string[] = [];
        const get = async (url: string) => {
            calls.push(url);
            const lookup = /\/commits\/(m\d+)\/pulls\?per_page=100$/.exec(url);
            // 20 of the 60 looked-up commits have a track PR.
            if (lookup) return Number((lookup[1] ?? "m0").slice(1)) < 20 ? [{ number: 1, merged_at: "2026-11-15T01:00:00Z", user: { login: "Citra-FE" }, base: { ref: "feature/x" } }] : [];
            const page = (from: number, to: number) => many.slice(from, to).map((c) => ({ sha: c.sha, author: null, committer: null, commit: { verification: { verified: false } } }));
            if (url === "https://api.github.com/repos/o/r/compare/b0...h0?per_page=100") return { items: page(0, 100), next: "https://api.github.com/cmp-2" };
            if (url === "https://api.github.com/cmp-2") return { items: page(100, 200), next: "https://api.github.com/cmp-3" };
            if (url === "https://api.github.com/cmp-3") return page(200, 300);
            throw new Error(`unexpected call ${url}`);
        };
        const map = await attributeByApi(looked, "o/r", "t", "feature/x", "b0", "h0", get);
        // 60 lookups + 3 compare pages. The old per-commit code made 300 lookups and 280 detail
        // calls (the 20 commits with a track PR need none) = 580 for this PR.
        expect(calls).toHaveLength(63);
        expect(map.size).toBe(60);
    });
});

describe("toListAnswer (the shape of each endpoint kind)", () => {
    test("a compare answer is read as its commit list, with the next link kept", () => {
        const body = { total_commits: 150, commits: [{ sha: "a" }] };
        expect(toListAnswer(body, "https://api.github.com/p2", "compare")).toEqual({ items: [{ sha: "a" }], next: "https://api.github.com/p2" });
        expect(toListAnswer(body, undefined, "compare")).toEqual([{ sha: "a" }]);
    });

    test("a compare answer that is not an object with a commits array throws (CP3-F2)", () => {
        const bad: unknown[] = [[], [{ sha: "a" }], { items: [] }, { commits: {} }, { commits: "x" }, {}, null, "x", 7];
        for (const body of bad) expect(() => toListAnswer(body, undefined, "compare")).toThrow("unexpected answer shape");
    });

    test("a list answer is an array; any other body throws (CP2-F1, CP3-F2)", () => {
        expect(toListAnswer([1], undefined, "array")).toEqual([1]);
        expect(toListAnswer([1], "n", "array")).toEqual({ items: [1], next: "n" });
        const bad: unknown[] = [{ commits: [] }, { items: [] }, { commits: [{ sha: "a" }] }, {}, { sha: "x" }, null, "x"];
        for (const body of bad) expect(() => toListAnswer(body, undefined, "array")).toThrow("unexpected answer shape");
    });
});

describe("githubGet (each endpoint kind keeps its own answer shape)", () => {
    const answerWith = (body: unknown) => spyOn(globalThis, "fetch").mockImplementation((async () => Response.json(body)) as unknown as typeof fetch);
    const LOOKUP = "https://api.github.com/repos/o/r/commits/abc/pulls?per_page=100";
    const COMPARE = "https://api.github.com/repos/o/r/compare/b0...h0?per_page=100";
    const ACTIVITY = "https://api.github.com/repos/o/r/activity?ref=refs%2Fheads%2Ffeature%2Fx&per_page=100";

    test("a commit lookup that is not an array throws, through attributeByApi too", async () => {
        for (const body of [{ commits: [] }, { items: [] }, {}, null]) {
            const spy = answerWith(body);
            try {
                await expect(githubGet(LOOKUP, "t")).rejects.toThrow("unexpected answer shape");
                await expect(
                    attributeByApi([{ sha: "abc", email: "x", files: [] }], "o/r", "t", "feature/x", "b0", "h0", githubGet),
                ).rejects.toThrow("unexpected answer shape");
            } finally {
                spy.mockRestore();
            }
        }
    });

    test("a commit lookup array is still read", async () => {
        const spy = answerWith([{ merged_at: "2026-11-15T01:00:00Z" }]);
        try {
            expect(await githubGet(LOOKUP, "t")).toEqual([{ merged_at: "2026-11-15T01:00:00Z" }]);
        } finally {
            spy.mockRestore();
        }
    });

    test("a compare answer is still read as its commit list", async () => {
        const spy = answerWith({ commits: [{ sha: "a" }] });
        try {
            expect(await githubGet(COMPARE, "t")).toEqual([{ sha: "a" }]);
        } finally {
            spy.mockRestore();
        }
    });

    test("a compare answer without a commits array throws", async () => {
        for (const body of [[{ sha: "a" }], { items: [] }, {}, { commits: "x" }]) {
            const spy = answerWith(body);
            try {
                await expect(githubGet(COMPARE, "t")).rejects.toThrow("unexpected answer shape");
            } finally {
                spy.mockRestore();
            }
        }
    });

    test("the activity endpoint keeps its array shape and rejects any other body", async () => {
        const push = [{ after: "h1", activity_type: "push", actor: { login: "budi-dev" } }];
        let spy = answerWith(push);
        try {
            expect(await githubGet(ACTIVITY, "t")).toEqual(push);
            expect(await resolvePusher("o/r", "feature/x", "h1", "t", githubGet)).toBe("budi-dev");
        } finally {
            spy.mockRestore();
        }
        spy = answerWith({ items: push });
        try {
            await expect(githubGet(ACTIVITY, "t")).rejects.toThrow("unexpected answer shape");
        } finally {
            spy.mockRestore();
        }
    });
});

describe("resolvePusher (the pusher of the head SHA)", () => {
    const activity = [
        { after: "h2", activity_type: "push", actor: { login: "Citra-FE" } },
        { after: "h1", activity_type: "push", actor: { login: "budi-dev" } },
    ];

    test("returns the login that pushed the head SHA, whatever event started the run", async () => {
        const urls: string[] = [];
        const get = async (url: string) => {
            urls.push(url);
            return activity;
        };
        // An `edited` run by budi-dev on head h2 still resolves to the pusher citra-fe.
        expect(await resolvePusher("o/r", "feature/x", "h2", "t", get)).toBe("citra-fe");
        expect(urls[0]).toBe("https://api.github.com/repos/o/r/activity?ref=refs%2Fheads%2Ffeature%2Fx&per_page=100");
    });

    test("no push record for the head SHA fails closed", async () => {
        await expect(resolvePusher("o/r", "feature/x", "h9", "t", async () => activity)).rejects.toThrow("no push record");
    });

    test("an answer that is not a list fails closed", async () => {
        await expect(resolvePusher("o/r", "feature/x", "h1", "t", async () => ({}))).rejects.toThrow("no list for");
    });

    test("follows the cursor link: head on page 1 stops early, head on page 2 is found", async () => {
        const full = Array.from({ length: 100 }, (_, i) => ({ after: `x${i}`, activity_type: "push", actor: { login: "other" } }));
        const urls: string[] = [];
        const get = async (url: string) => {
            urls.push(url);
            if (url.includes("per_page=100")) return { items: [...full, ...activity], next: "https://api.github.com/cursor-2" };
            return [{ after: "h3", activity_type: "push", actor: { login: "Dewi-QA" } }];
        };
        expect(await resolvePusher("o/r", "feature/x", "h1", "t", get)).toBe("budi-dev");
        expect(urls).toHaveLength(1);
        expect(await resolvePusher("o/r", "feature/x", "h3", "t", get)).toBe("dewi-qa");
        expect(urls.slice(1)).toEqual([urls[0], "https://api.github.com/cursor-2"]);
    });
});

describe("getAllPages and nextLink", () => {
    test("fails closed after maxPages when every page links a next page", async () => {
        let calls = 0;
        const get = async () => {
            calls++;
            return { items: [1], next: "https://api.github.com/again" };
        };
        await expect(getAllPages(get, "https://api.github.com/list", "t", { maxPages: 3 })).rejects.toThrow("more than 3 pages");
        expect(calls).toBe(3);
    });

    test("reads the rel=next URL of a Link header", () => {
        expect(nextLink('<https://api.github.com/a?after=c1>; rel="next", <https://api.github.com/a?before=c0>; rel="prev"')).toBe(
            "https://api.github.com/a?after=c1",
        );
        expect(nextLink('<https://api.github.com/a?page=1>; rel="prev"')).toBeUndefined();
        expect(nextLink(null)).toBeUndefined();
    });
});

describe("mergeResolutionFiles (real git)", () => {
    // A CI runner has no git user.email, so every git call in this test passes the identity.
    const gitEnv = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t.test", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t.test" };
    const run = (cwd: string, ...args: string[]) => {
        const r = Bun.spawnSync(["git", ...args], { cwd, env: gitEnv });
        if (r.exitCode !== 0) throw new Error(r.stderr.toString());
        return r.stdout.toString().trim();
    };

    test("a clean merge on a shared file has no resolution path; an extra change in the merge has one", () => {
        const dir = mkdtempSync(join(tmpdir(), "positions-merge-"));
        try {
            run(dir, "init", "-q", "-b", "main");
            writeFileSync(join(dir, "shared.ts"), "a\nb\nc\nd\ne\nf\n");
            run(dir, "add", ".");
            run(dir, "commit", "-q", "-m", "base");
            run(dir, "switch", "-q", "-c", "feature");
            writeFileSync(join(dir, "shared.ts"), "A\nb\nc\nd\ne\nf\n");
            run(dir, "commit", "-q", "-am", "feature edit");
            run(dir, "switch", "-q", "main");
            writeFileSync(join(dir, "shared.ts"), "a\nb\nc\nd\ne\nF\n");
            run(dir, "commit", "-q", "-am", "main edit");
            run(dir, "switch", "-q", "feature");
            run(dir, "merge", "-q", "--no-edit", "main");
            const clean = run(dir, "rev-parse", "HEAD");
            expect(mergeResolutionFiles(clean, dir)).toEqual([]);

            // An evil merge: the same merge plus a change no parent has.
            run(dir, "reset", "-q", "--hard", "HEAD~1");
            run(dir, "merge", "-q", "--no-commit", "main");
            writeFileSync(join(dir, "evil.ts"), "x\n");
            run(dir, "add", "evil.ts");
            run(dir, "commit", "-q", "-m", "evil merge");
            const evil = run(dir, "rev-parse", "HEAD");
            expect(mergeResolutionFiles(evil, dir)).toEqual(["evil.ts"]);

            // A conflict: both sides edit the same line; the resolution path is reported.
            run(dir, "reset", "-q", "--hard", "HEAD~1");
            writeFileSync(join(dir, "shared.ts"), "A\nb\nc\nd\ne\nX\n");
            run(dir, "commit", "-q", "-am", "feature conflicting edit");
            // The merge stops on the conflict (non-zero exit), so it does not go through `run`.
            Bun.spawnSync(["git", "merge", "-q", "--no-edit", "main"], { cwd: dir, env: gitEnv });
            writeFileSync(join(dir, "shared.ts"), "A\nb\nc\nd\ne\nF\n");
            run(dir, "add", "shared.ts");
            run(dir, "commit", "-q", "-m", "conflict merge");
            expect(mergeResolutionFiles(run(dir, "rev-parse", "HEAD"), dir)).toEqual(["shared.ts"]);

            // An octopus merge (three parents) falls back to the first-parent diff.
            run(dir, "switch", "-q", "-c", "side1", "main");
            writeFileSync(join(dir, "one.ts"), "1\n");
            run(dir, "add", "one.ts");
            run(dir, "commit", "-q", "-m", "one");
            run(dir, "switch", "-q", "-c", "side2", "main");
            writeFileSync(join(dir, "two.ts"), "2\n");
            run(dir, "add", "two.ts");
            run(dir, "commit", "-q", "-m", "two");
            run(dir, "switch", "-q", "main");
            run(dir, "merge", "-q", "--no-ff", "--no-edit", "side1", "side2");
            expect(mergeResolutionFiles(run(dir, "rev-parse", "HEAD"), dir).sort()).toEqual(["one.ts", "two.ts"]);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
