# CODE review branch r3 — issuance-mode (BR15 delta after QA)

- Reviewed commit: 57de4f4b4 (delta e412c5e51..57de4f4b4: T29, T30), 3 parallel slices
- Reviewer: Codex CLI 0.172.0 `codex exec -s read-only`, `gpt-6-luna`, effort `medium`
- Review worktree `git status --short` before and after: empty

| Slice | Verdict |
|---|---|
| br15-contract-run | REVISE |
| br15-tests | APPROVED |
| br15-web | APPROVED |

## Findings and dispositions

### Slice br15-contract-run

- id: BR3-CONTRA-1
  severity: medium
  rule: T01
  path: packages/shared/src/forecast/rm/rm-forecast.schema.test.ts
  evidence: Tes BR15 di file ini hanya memvalidasi field `is_others` pada schema. Tidak ada tes run yang membuktikan global run melewati Others RM tanpa menambahkannya ke `skipped_rms`, atau targeted run berakhir seperti RM yang tidak ditemukan, sesuai AC43.
  fix: Tambahkan tes service untuk kedua jalur run tersebut dan pastikan hasilnya sesuai AC43.

  - Disposition BR3-CONTRA-1: **rejected with evidence** — the AC43 run tests exist in slice br15-tests (APPROVED): `apps/api/src/test/forecast/rm/rm-forecast.run.shared.test.ts:740` (active targeted → 404), `:750` (active global: no row, not skipped), `:776` (inactive global: no row, not skipped), `:794` (inactive targeted → 404); route path `rm-forecast.routes.test.ts:510` (job failed, no row, manual edit 200). The reviewer saw only the schema test of its slice.

Verdict after disposition: APPROVED (0 open high or medium).
