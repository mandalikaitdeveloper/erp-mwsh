import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { checkCommits, checkPrAuthor, policyAt, whoami } from "../check-positions.ts";
import { ownersOf, parseTeam, positionsOf } from "../team-config.ts";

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
        expect(checkPrAuthor(config, "budi-dev", ["apps/api/src/a.ts", "packages/x.ts", "docs/plans/p.md"])).toEqual([]);
        expect(checkPrAuthor(config, "Citra-FE", ["apps/web/src/a.tsx"])).toEqual([]);
    });

    test("a PR that touches another position's path fails and names the owner", () => {
        const errors = checkPrAuthor(config, "citra-fe", ["apps/web/src/a.tsx", "apps/api/src/b.ts"]);
        expect(errors).toHaveLength(1);
        expect(errors[0]).toContain("BE (Budi)");
    });

    test("an unknown PR author login fails", () => {
        const errors = checkPrAuthor(config, "stranger", ["docs/plans/p.md"]);
        expect(errors).toHaveLength(1);
        expect(errors[0]).toContain("holds no position");
    });

    test("only ARC may change docs/team.md", () => {
        expect(checkPrAuthor(config, "ana-sa", ["docs/team.md"])).toHaveLength(1);
        expect(checkPrAuthor(config, "budi-dev", ["docs/team.md"])).toEqual([]);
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
        expect(checkPrAuthor(policy, "citra-fe", ["docs/team.md", "apps/api/src/a.ts"])).toHaveLength(2);
    });

    test("a head that adds its own login is still unknown at the base", () => {
        const policy = policyAt("base1", show({ "base1:docs/team.md": base }));
        expect(checkPrAuthor(policy, "newcomer", ["docs/team.md"])).toHaveLength(1);
    });

    test("a base without docs/team.md fails closed", () => {
        expect(() => policyAt("base2", show({}))).toThrow("fails closed");
    });
});

describe("whoami", () => {
    test("no user.email asks to set it first", () => {
        const result = whoami(config, "");
        expect(result.ok).toBe(false);
        expect(result.message).toContain("git config user.email");
    });

    test("solo mode holds every position", () => {
        expect(whoami(parseTeam(team("solo")), "x@y.test")).toMatchObject({ ok: true });
    });

    test("team mode with a registered email lists its positions", () => {
        expect(whoami(config, "budi@example.test")).toMatchObject({ ok: true, positions: ["ARC", "BE"] });
    });

    test("team mode with an unregistered email says the position is not registered", () => {
        const result = whoami(config, "new@example.test");
        expect(result.ok).toBe(false);
        expect(result.message).toContain("posisi belum terdaftar — jalankan start-feature");
    });

    test("team mode with empty holders says the position is not registered", () => {
        const empty = parseTeam(team("team").replace(/\| [a-z.@, ]+example\.test[^|]*\|/g, "| - |"));
        expect(whoami(empty, "budi@example.test").message).toContain("posisi belum terdaftar");
    });
});
