# DESIGN review c2b, round 1

Reviewed commit: 9826d9023678392a87af502f8c237de577b16a38 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

Slice files:

- .agents/skills/backend-auth/SKILL.md
- .agents/skills/backend-auth/references/implementation.md
- .agents/skills/backend-auth/references/rbac.md
- .agents/skills/backend-module/SKILL.md
- .agents/skills/backend-module/templates/03-repository.md
- .agents/skills/backend-module/templates/06-tests.md

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Rujukan baru menunjuk ke tes RBAC yang keliru, dan contoh D05 masih menerima kolom di luar kontrak. Rujukan S15 juga mempersempit cakupan bypass rate limiter dalam pengujian.

Findings:

- id: F1
  severity: medium
  rule: C1
  path: .agents/skills/backend-auth/SKILL.md:49
  evidence: Tes yang dikutip hanya memeriksa empat fixture tetap (`apps/web/src/test/rbac/permission-scopes.test.ts:55–66`). Key baru yang masuk `unknown` terdeteksi oleh `covers the static registry without falling back to unknown` pada baris 152–158.
  fix: Kutip tes cakupan registry statis. Selaraskan rujukan yang sama di `.agents/skills/frontend-auth/SKILL.md:103`.

- id: F2
  severity: medium
  rule: D05
  path: .agents/skills/backend-module/templates/03-repository.md:16
  evidence: Komentar baru mensyaratkan daftar yang sama dengan enum bersama, tetapi `Set` pada baris 17 memuat `code`. Enum di `templates/02-error-dto.md:60` dan `packages/shared/src/suppliers/supplier.schema.ts:45` tidak memuat `code`.
  fix: Bentuk `Set` dari `SUPPLIER_SORT_KEYS` yang diekspor kontrak. Selaraskan contoh D05 di `rules/data.md:88`.

- id: F3
  severity: medium
  rule: S15
  path: .agents/skills/backend-auth/references/implementation.md:119
  evidence: Ringkasan lama menyebut bypass di `NODE_ENV=test`. Pemilik baru hanya menyebutnya pada butir limiter global (`rules/security.md:233–234`). Bypass pada `apps/api/src/middleware/rate.limit.ts:111` berlaku untuk semua pemanggil `rateLimiter`, termasuk refresh dan integrasi. Batas percobaan login tetap berjalan di `auth.service.ts:90–93`.
  fix: Nyatakan cakupan bypass `rateLimiter` di S15. Jelaskan secara terpisah bahwa batas percobaan login tetap berjalan.

- id: F4
  severity: low
  rule: T02
  path: .agents/skills/backend-auth/SKILL.md:30
  evidence: Path `rules/testing.md` tidak ada relatif terhadap skill ini. Bagian T02 yang memuat kedua pengecualian ada di `../backend-dev-flow/references/rules/testing.md:15`.
  fix: Tulis path relatif lengkap dan sebut bagian T02.

- id: F5
  severity: low
  rule: "-"
  path: .agents/skills/backend-auth/SKILL.md:48
  evidence: Kalimat deskriptif pada baris 48–50 berisi 29 kata jika judul tes dan perintah dihitung. Batasnya 25 kata menurut `AGENTS.md:66`.
  fix: Pisahkan dampak key yang masuk `unknown` dari rujukan tes dan perintah gate.

- id: F6
  severity: low
  rule: C12
  path: .agents/skills/backend-module/templates/06-tests.md:149
  evidence: Baris pengganti masih mengulang ketentuan tanpa tes 403. T02 sudah memuat ketentuan itu beserta tes penggantinya di `rules/testing.md:21–25`.
  fix: Jadikan baris itu rujukan langsung ke T02 untuk tes kedua pengecualian S01.

Coverage: Seluruh diff c2b untuk enam file `backend-auth` dan `backend-module`. Diff cocok dengan rentang `0387f9325..9826d9023678392a87af502f8c237de577b16a38`. Saya memeriksa Brief, Design, Decisions, dan Ledger pada plan mini, audit §B, standar penulisan, dan aturan terkait di `AGENTS.md` serta `docs/ai-development-flow.md`. Saya menelusuri S01, S05, S15, T02, D05, D11, checklist RBAC, dan rujukan terkait ke kode, template, atau tes. Tidak ada sitasi ID lesson yang hilang dalam irisan ini.

Limitations: Review terbatas pada bukti statis sesuai permintaan. `origin/main` tidak terjangkau untuk `team:whoami`. Bukti untuk commit target tersedia secara lokal.

## Dispositions

F1: accepted — `backend-auth/SKILL.md` item 7 cites "covers the static registry without falling back to unknown". Not edited: the same stale name in `frontend-auth/SKILL.md` (fork D ownership); recorded for the parent.
F2: accepted — `templates/03-repository.md` and `rules/data.md` D05 build the whitelist from the shared `SUPPLIER_SORT_KEYS` (`new Set<string>(SUPPLIER_SORT_KEYS)`), with no local list and no `code`.
F3: accepted — S15 (owner of `implementation.md`'s pointer) states that every `rateLimiter` use is off under `NODE_ENV=test` and that the login attempt counter still runs.
F4: accepted — `backend-auth/SKILL.md` S01 pointer uses `../backend-dev-flow/references/rules/testing.md` → T02.
F5: accepted — item 7 sentence split: the `unknown` scope, the test name, and the file and gate.
F6: accepted — `templates/06-tests.md` line is a direct pointer to `../../backend-dev-flow/references/rules/testing.md` → T02.
