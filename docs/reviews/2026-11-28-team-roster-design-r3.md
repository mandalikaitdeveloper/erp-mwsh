# Team roster design review, round 3

Commit: 11eefd027 · Claude Code · Sonnet · high

Saya membaca diff, `docs/team.md`, plan, dan parser (`scripts/team-config.ts`) tanpa menjalankan apa pun. Berikut verdict-nya.

**Verdict: APPROVED** at `11eefd027`. No high or medium finding is open. Four low findings remain.

**Identity mapping [Certain, from code reading]**
- Mikael: `mikaeladityan.99@gmail.com` and login `mikaeladityan` map to SA, ARC, BE, FE, and QA. The FE row keeps both identities (`docs/team.md:26`).
- Kujangga: `kujanggumelar@gmail.com`, `77563399+kujangga@users.noreply.github.com`, and login `kujangga` map to FE only.
- Parser: the three emails pass the `includes("@")` filter (`team-config.ts:80`). Both logins pass the regex (`team-config.ts:81`). The holder cell is a plain string, so `Kujangga, Mikael` breaks nothing.
- Table parse: the new bullet at line 29 sits after a blank line, so `tableUnder` still ends the table correctly.
- ARC guard: only `mikaeladityan` holds ARC. Kujangga cannot change `docs/team.md`. Path ownership gives Kujangga `apps/web/**` and the `all` paths.

**Wording**
- Line 29 and line 34 are accurate and within STE length limits.
- "Primary" has no machine meaning. The guard treats both FE holders equally (`team-config.ts:105-109`). Treat it as a description only.

**Low findings (non-blocking)**
- **L1: `team.md:41` is stale.** "The repo owner holds every position until other members join" no longer matches line 29. It stays literally true for Mikael. This is r2 L3, still open.
- **L2: `team.md:30-31` conflicts with the FE row.** The text says "Write the same name … on each row". The FE holder cell now reads `Kujangga, Mikael`, not `Mikael`.
- **L3: the plan contradicts itself, and Position boundary item 1 is still unclear.**
  - Plan line 50 says it "records Mikael as the executor". Plan line 30 says the main executor is Codex.
  - Item 1 requires the plan to record "the same holder". With two FE holders, a plan with `FE=Mikael` run from Kujangga's session is ambiguous.
  - Today it only changes the printed holder text (`team-queue.ts:236`, `check-positions.ts:67`). No code blocks a session.
- **L4: records.**
  - r2 is bound to `77b3224a2`, and `11eefd027` edits `team.md:29`, so r2 no longer covers it. Save this review as `docs/reviews/2026-11-28-team-roster-design-r3.md` and add a ledger row for it.
  - The r2 disposition "L3 deferred" is now only partly true. Update it.

Fixing L1–L3 edits files outside the ledger. That needs one more round, so accept them as documented limits or fix them all in one commit.

**Not verified**
- I ran no `git` or `bun`, so I did not run the parser.
- The ledger gives only a summary of `git shortlog`, so I cannot check the author emails against history.
- I cannot confirm that GitHub account `kujangga` has ID 77563399 or owns both emails.
- I did not check the contents of `origin/main` or `staging`.

## Dispositions

L1–L3 remain documentation limitations. The explicit roster identifies the primary FE developer. Task assignment policy is outside this clarification.
L4 resolved with this record and the ledger entry.
