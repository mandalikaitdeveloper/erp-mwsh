# CODE review branch r1 — issuance-mode (whole branch, integration seams)

- Reviewed commit: 0e8714260 (diff 248b98294..0e8714260), 4 parallel seam slices
- Reviewer: Codex CLI 0.172.0 `codex exec -s read-only`, `gpt-6-luna`, effort `medium`
- Review worktree `git status --short` before and after: empty

| Slice | Verdict |
|---|---|
| seam-contract-auth | APPROVED |
| seam-issuance | APPROVED |
| seam-forecast | APPROVED |
| seam-rbac | REVISE |

## Findings and dispositions

### Slice seam-rbac

- id: BR-RBAC-1
  severity: medium
  rule: D14, T07
  path: apps/api/src/modules/application/rbac/role/role.service.ts:222
  evidence: `SELECT ... FOR SHARE` tidak mengunci baris jika hasilnya kosong. Jika pembaruan role membaca hasil kosong, lalu penyimpanan pengaturan membuat baris dengan `fg_forecast_active = false` dan selesai sebelum pembaruan role commit, role tetap menyimpan izin RM Issuance berdasarkan asumsi mode aktif (`settings[0]?.fg_forecast_active ?? true`). Baris pengaturan dapat dibuat oleh `loadSetting` di layanan pengaturan.
  fix: Pastikan baris singleton terkunci sebelum membaca mode, termasuk saat belum ada, atau gunakan mekanisme lock bersama yang juga dipakai saat baris dibuat.

  - Disposition BR-RBAC-1: **rejected as an accepted risk, with evidence** — (1) the race needs a database where the `forecast_settings` singleton does not exist yet; every settings read or save upserts it (`apps/api/src/modules/application/forecast/settings/settings.service.ts:151`), so a deployment that has used Forecast has the row and the `FOR SHARE` lock applies; (2) the outcome of the race is the conservative branch: the role keeps its current `inventory:rm-issuance:*` keys and ignores the submitted ones, so no permission is gained or silently removed; only the admin's RM-key edit is ignored, and the web hides those keys while the flag is false (a missing row also gives `false`). No code change.

Verdict after dispositions: APPROVED (0 open high or medium).
