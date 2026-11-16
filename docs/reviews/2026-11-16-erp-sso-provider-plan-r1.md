# PLAN review r1 — erp-sso-provider

- Reviewed commit: 1885f75885a8f5dd996212cae62f21d6f10da93a
- Reviewer: Codex CLI 0.169.0, model gpt-6-luna, effort high, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Ada tiga celah medium pada kontrak shared, cakupan tes permission, dan verifikasi rate limit. Saya juga menemukan satu ketidaksesuaian low pada nama layer T7.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/plans/2026-11-16-erp-sso-provider.md:50
  evidence: T4 menempatkan schema SSO di `packages/shared/src/me/sso/`. Module docs menetapkan `packages/shared/src/sso/` di README.md:6 dan api.md:3.
  fix: Selaraskan path schema di plan dan module docs sebelum contract lock.
- id: F2
  severity: medium
  rule: feature-plan Ownership rules
  path: docs/plans/2026-11-16-erp-sso-provider.md:50
  evidence: T4 mengubah `PERMISSION_LEVELS` dan `PERMISSION_PREREQUISITES`, tetapi tidak mencantumkan test terkait. `permission-levels.test.ts:7` dan `permission-dependencies.test.ts:8` masing-masing membandingkan seluruh key registry dengan map.
  fix: Cantumkan kedua test file dalam Files T4 dan verifikasi baris untuk key baru.
- id: F3
  severity: medium
  rule: S15
  path: docs/plans/2026-11-16-erp-sso-provider.md:58
  evidence: flow.md:37 menjanjikan rate limit per client dan global IP untuk autentikasi gagal; api.md:28 mencantumkan respons 429. T12 tidak mencantumkan S15 atau tes yang membuktikan respons 429.
  fix: Tambahkan S15 ke Rules T12 dan tes batas rate per client serta limiter IP.
- id: F4
  severity: low
  rule: feature-plan Task rules
  path: docs/plans/2026-11-16-erp-sso-provider.md:53
  evidence: Layer T7 bernilai `config, lib`, sedangkan feature-plan/SKILL.md:114 membatasi Layer pada nama dari dev-flow map.
  fix: Gunakan satu nama layer yang didukung dev-flow map untuk T7.

Coverage: AGENTS.md, CLAUDE.md, ai-development-flow.md §§5–7, product-context.md, module docs SSO, ADR 0006, plan lengkap, review DESIGN r1–r2, delta desain; feature-plan skill, rule catalogs, security/auth checklists; seluruh source yang diminta dan package test scripts.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan ini menilai plan dan bukti source pada commit `1885f75885a8f5dd996212cae62f21d6f10da93a`; perilaku implementasi belum tersedia untuk diuji.

## Dispositions (fix commit 1546d10d)

- F1: accepted. The shared path is `packages/shared/src/me/sso/` (mirrors the backend `me/sso` and the existing `packages/shared/src/me/`); README.md and api.md fixed.
- F2: accepted. T4 lists `permission-levels.test.ts`, `permission-dependencies.test.ts`, and `permissions.test.ts` with the expected rows.
- F3: accepted. T11 and T12 cite S15; T12 Verification adds the 429 per-client test and the failed-client-auth IP limiter test.
- F4: accepted. T7 layer is `auth`; `backend-dev-flow` references `bootstrap.md` and `dependencies.md` cover `env.ts` and the `jose` dependency.

## Candidate lessons

- A path written in two docs (module docs and plan) drifts; the plan must copy the path from the module docs or fix both (F1).
