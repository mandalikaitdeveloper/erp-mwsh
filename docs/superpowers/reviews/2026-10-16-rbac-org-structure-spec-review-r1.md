# RBAC org structure — spec review round 1

Reviewed commit: 33a2aba9
Reviewer CLI: codex exec -s read-only (codex-cli 0.162.1)
Model: gpt-6-luna, model_reasoning_effort=high
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Ringkasan: Spec menetapkan model dan cakupan fitur, tetapi masih memiliki risiko siklus akibat mutasi serentak dan jeda akses bagi sesi aktif. Aturan `role:manage` juga memungkinkan pemegangnya memberi hak istimewa kepada dirinya sendiri.

Findings:
- id: F1
  severity: medium
  path: docs/superpowers/specs/2026-10-16-rbac-org-structure-design.md:262
  evidence: Pengecekan siklus mengunci hanya Divisi yang dipindah dan induk baru. Pada pohon A→B dan C→D, dua transaksi dapat memindahkan A ke bawah D dan C ke bawah B dengan kunci berbeda; keduanya lolos, lalu membentuk siklus A→D→C→B→A. Test yang disebut hanya mencakup siklus biasa, bukan mutasi serentak.
  fix: Tetapkan cara serialisasi mutasi pohon, seperti kunci global untuk perubahan induk atau isolasi Serializable dengan penanganan retry. Tambahkan uji integrasi untuk dua pemindahan serentak.
- id: F2
  severity: medium
  path: docs/superpowers/specs/2026-10-16-rbac-org-structure-design.md:160
  evidence: Migrasi memberi `system:role:manage` pada data Jabatan, lalu endpoint Jabatan mewajibkan key itu (§8, baris 251–252). Token aktif tetap membawa `perms` lama (§2, baris 57–58), sehingga pemegang `system:position:manage` dapat kehilangan akses ke mutasi Jabatan sampai token diperbarui.
  fix: Definisikan transisi sesi secara eksplisit: perbarui atau cabut sesi, paksa autentikasi ulang, atau sediakan kompatibilitas sementara. Tambahkan kriteria uji untuk sesi yang aktif saat deploy.
- id: F3
  severity: medium
  path: docs/superpowers/specs/2026-10-16-rbac-org-structure-design.md:252
  evidence: Pemegang `role:manage` dapat mengubah daftar permission Jabatan (§8, baris 252). Spec menyebut bahwa pemegang key ini dapat menambahkan key ke Jabatan sendiri (§11, baris 354), sehingga pengguna dapat memberi dirinya `system:account:assign` atau permission sensitif lain.
  fix: Batasi key yang dapat diberikan, atau cegah pemegang `role:manage` mengubah Jabatan yang memberinya key tersebut. Nyatakan aturan ini pada kontrak endpoint dan pengujian otorisasi.

Coverage: AGENTS.md, CLAUDE.md, .claude/CLAUDE.md, docs/ai-development-flow.md, docs/product-context.md, spec penuh pada commit `33a2aba9`, aturan SOP backend/frontend, testing policy, DESIGN.md, checklist skill review/security/type-safety/RBAC, serta kode RBAC terkait permission dan layanan Posisi.
Limitations: Tidak ada plan pada tahap SPEC. Saya tidak menjalankan test atau gate sesuai instruksi. Saya tidak memeriksa dump production atau isi issue GitHub; saya memakai ringkasan dalam spec dan konteks yang diberikan.
## Disposition (receiving-code-review, coordinator)

| Finding | Decision | Evidence and change |
|---|---|---|
| F1 medium — concurrent Division moves can form a cycle | Accepted | Two transactions that lock different row pairs can both pass the cycle check. Spec §8 now takes a global `pg_advisory_xact_lock` for every Division structure mutation; §10 adds a concurrent-move test. Commit 82cf0018. |
| F2 medium — active sessions after migration | Accepted | Verified: refresh reads permissions from DB (`apps/api/src/modules/auth/auth.service.ts:190-209`); access TTL default 900 s (`apps/api/src/config/env.ts:28`). Spec §4.1 defines the transition (bounded gap, no forced logout, deploy note); §10 adds a refresh test. Commit 82cf0018. |
| F3 medium — `role:manage` self-grant | Accepted | Spec §8 adds delegation rules: a non-system actor can add only keys it holds, and can assign an Account only to a Jabatan whose keys it holds. §10/§14 add tests. This is a new business rule; flagged for user confirmation at spec approval. Commit 82cf0018. |
