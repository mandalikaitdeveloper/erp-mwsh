# DESIGN review r1 — CI on GitHub-hosted runners in parallel shards

Reviewed commit: `8d7bc7acb2` (diff `17a7e611a0..8d7bc7acb2`)
Reviewer: Codex CLI through Orca workers, model gpt-6-luna, effort high, 2 parallel slices (user, 2026-12-23)
Result: APPROVED (C1, C2); one low finding C2-F1, fixed in round 2

| Slice | Files | Verdict |
|---|---|---|
| C1 | `.github/workflows/sop-gate.yml` | APPROVED |
| C2 | `docs/testing/ci.md`, the plan | APPROVED, C2-F1 low |

### Slice C1 — .github/workflows/sop-gate.yml (ctx_9d2f4f3e5f5d)

Verdict: APPROVED
Summary: [Certain] Saya tidak menemukan temuan pada `sop-gate.yml`; job matrix, runner, shard, dan kontrol `ci-ok` sesuai perubahan yang dimaksud.

Findings: none

Coverage: `.github/workflows/sop-gate.yml` penuh dan diff; `origin/main` workflow; root `turbo.json`; API, web, shared package scripts; `vitest.ui.config.ts`; `bunfig.toml`; 60 baris pertama preload; `scripts/ci-changes.ts`; referensi job dan timeout di `docs/testing/ci.md` serta plan; grep job/runner/test/timeout di docs, scripts, agents, `AGENTS.md`, `POLICY.md`.
Limitations: Tidak menjalankan test atau gate sesuai instruksi; actionlint tidak diverifikasi.

### Slice C2 — docs/testing/ci.md + plan (ctx_b45b98b280bf)

Verdict: APPROVED
Summary: The workflow and documentation agree on hosted runners, matrix shards, job aggregation, gate coverage, timeouts, and once-only parity and greps. One low finding notes redundant Prisma generation across matrix legs.

Findings:
- id: C2-F1
  severity: low
  path: docs/testing/ci.md:89; .github/workflows/sop-gate.yml:196-203; apps/api/package.json:33
  evidence: Every sop-gate matrix leg runs bunx prisma generate, including web and shared; each API shard also runs test:setup, which generates Prisma again.
  fix: Run Prisma generation only in the API package leg and consider changing test:setup to avoid generating it again.

Disposition C2-F1: accepted for the sop-gate legs, rejected for test:setup. Fix c4c6b6b6db: the Prisma generate step skips the @erp/shared leg (parity reads schema.prisma as text, scripts/check-parity.ts:18); the web leg keeps it. Each backend-integration shard is a fresh runner and needs its own Prisma client, so test:setup keeps its generate.

Coverage: Full docs/testing/ci.md and the plan; relevant workflow jobs and ci-ok; turbo.json; all package gate scripts; writing standard; grep in docs, scripts, .agents, AGENTS.md, and POLICY.md.
Limitations: Did not run tests or gates, as instructed.

## Candidate lessons

None. No mistake, blocked command, or accepted medium finding.
