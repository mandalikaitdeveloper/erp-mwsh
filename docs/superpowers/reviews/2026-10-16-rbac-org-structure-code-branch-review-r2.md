# RBAC org structure — whole-branch code review round 2

Reviewed commit: 3ee1d567 (diff 787097ed..3ee1d567)
Reviewer CLI: codex exec -s read-only (codex-cli 0.162.1)
Model: gpt-6-luna, model_reasoning_effort=high
Author: Claude Code (BE worker), AGY CLI (FE worker); coordinator Claude Code

## Reviewer reply

Verdict: BLOCKED  
Ringkasan: Saya menemukan satu masalah pada pilihan Jabatan di modul User. Saya belum membuka setiap file dalam diff 227 file, sehingga pemeriksaan whole-branch belum memenuhi cakupan wajib.

Findings:
- id: F1
  severity: medium
  path: apps/api/src/modules/application/user/user.service.ts:116-123; apps/web/src/features/user/user.role.ts:12-13
  evidence: `listRoleOptions` menyertakan Jabatan dengan Posisi system. FE menampilkan semua opsi tersebut. Namun `assertRoleAssignable` menolak Jabatan system melalui modul User di `apps/api/src/lib/rbac/role-assignment.ts:82-85`, sehingga pilihan itu selalu berakhir dengan 403.
  fix: Keluarkan Jabatan system dari opsi modul User, lalu uji daftar opsi dan pilihan FE.

Coverage: Spec penuh; keputusan D1–D21; kontrak Role, Account, User, Me; migrasi RBAC dan tes migrasi; jalur assign, delegasi, lock, auth, User, `me`, master/user; parser dan service FE; gating BE/FE utama; laporan review BE/FE sebelumnya dan disposisinya.  
Limitations: Saya belum membuka semua file berubah atau baru dalam diff; pemeriksaan itu wajib untuk CODE. Dump migrasi produksi dan bukti UI browser tidak tersedia. Saya tidak menjalankan test atau gate, sesuai instruksi.
## Disposition

BLOCKED → stopped to the user. User decision (2026-10-16): fix F1, rerun round 3 with an explicit integration file list (every file was already reviewed per track: code-be r1–r5, code-fe r1–r2), and skip the production dump check (accepted risk; read-only production facts from 2026-10-16: 13 Positions, 1 soft-deleted with 0 Accounts, 12 ACTIVE Accounts).

| Finding | Decision | Action |
|---|---|---|
| F1 medium — User-module Role options include system Roles that the BE always rejects | Accepted | FE fix dispatch: exclude `is_system` options from the create-user and change-Role dialogs; keep them in the user-list filter. Vitest first. |
