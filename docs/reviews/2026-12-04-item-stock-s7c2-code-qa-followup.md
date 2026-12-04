# CODE review of the QA follow-ups — item stock S7c2 (decision v)

Reviewer: Codex CLI gpt-6-luna, effort high, `codex exec -s read-only`, detached review worktrees (`git status` clean after). Author: Claude Code (claude:sonnet). Coordinated by: QA.

| Round | Commit | Delta | Verdict | Disposition |
|---|---|---|---|---|
| F2 r1 | `9268f606a` | `git diff 53fc38b52..9268f606a` (fe: FS12 on plan create and edit) | REVISE, 1 medium | accepted: the update hook released an uncertain keyless PUT on 409 or 422; fixed in `a91d3f8bb` |
| F2 r2 | `a91d3f8bb` | `git diff 9268f606a..a91d3f8bb` | APPROVED, 0 open | – |
| Q8 | `6b3ddb3ab` | `git diff 1eb69ca4d..6b3ddb3ab` (be: import lock released in `finally` on a terminal attempt) | APPROVED, 0 open | – |
| BR63 | `1eb69ca4d` | `git diff 90a280ec2..1eb69ca4d` (shared: permission key pin test) | APPROVED, 0 open | – |

Known and accepted: the detail page edit dialog unmounts on close, so a dialog-owned edit attempt is lost there; the edit is a keyless PUT of absolute values, so a lost attempt cannot apply twice.

## Raw replies

### F2 r1

Verdict: REVISE
Summary: **[Certain]** Delta pada `9268f606a` memperbaiki alur create, tetapi daftar kode pelepas untuk edit membuka attempt saat hasil PUT pertama masih belum pasti.

Findings:
- id: F1
  severity: medium
  rule: FS12
  path: apps/web/src/features/warehouse/stock-opname/use.stock-opname.ts:576
  evidence: `STOCK_OPNAME_STATUS_CONFLICT` dan `STOCK_OPNAME_PJ_INVALID` mengakhiri attempt edit setelah resend. Layanan update tidak memakai idempotency key atau replay check (`apps/api/src/modules/application/warehouse/stock-opname/plan/plan.service.ts:95-104`). Skenario: PUT pertama berhasil tetapi jawabannya hilang; opname lalu dimulai oleh pengguna lain; resend mendapat 409 dari pemeriksaan status, walau PUT pertama mungkin sudah tersimpan. Karena kode itu tercantum, outcome layer melepas attempt dan membuka form.
  fix: Jangan perlakukan kode tersebut sebagai bukti bahwa PUT pertama tidak tersimpan. Pertahankan status belum pasti sampai hasilnya dapat dipastikan, atau tambahkan mekanisme replay yang dapat membuktikan hasil PUT pertama.

Coverage: Memeriksa HEAD, diff F2, keputusan v pada plan, hook outcome dan attempt slot, layanan create/update, dialog, tes hook/dialog, tes `my-tasks`, serta aturan FS12.
Limitations: Tes dan gate tidak dijalankan, sesuai instruksi.

### F2 r2

Verdict: APPROVED
Summary: **[Certain]** Finding sebelumnya sudah diperbaiki. Update yang hasil resend-nya 409 atau 422 tetap uncertain dan tidak melepas attempt.

Findings:
- None.

Coverage: Memeriksa perubahan hook dan tes baru, perilaku `useCommandOutcome` saat daftar post-replay kosong, serta kebersihan diff.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. `team:whoami` tidak dapat memeriksa mode tim karena `origin/staging` tidak terjangkau.

### BR63

Verdict: APPROVED
Summary: [Certain] Commit `1eb69ca4d` matches the requested HEAD. The added test pins the exact opname and transfer keys in the registry; an added key in either namespace makes the array comparison fail.

Findings:
- none

Coverage: Reviewed the supplied delta, compared both expected arrays with `permissions.ts`, and checked README BR63’s “no new permission key” requirement.
Limitations: Tests and gates were not run, as requested.

### Q8

Verdict: APPROVED
Summary: [Certain] The terminal-attempt release preserves retries, uses compare-and-delete, and leaves the failed-handler release as an idempotent backstop.

Findings:
- None.

Coverage: Reviewed HEAD, the supplied diff, the import worker and tests, backend-jobs lock and retry guidance, and S7d/BR45 behavior.
Limitations: Did not run tests or gates, as requested.