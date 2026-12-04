# DESIGN+PLAN review r1 — Q1 QC count scope filter (#694)

Reviewed commit: bacef3250
Reviewer: Codex CLI 0.172.0, gpt-6-luna, effort high, `codex exec -s read-only`

Verdict: REVISE
Summary: [Certain] Klaim tautologi benar: supplier yang valid selalu cocok dengan salah satu dari tiga kategori, dan rantai relasi item hingga supplier wajib. Namun, T17 tidak masuk ke jalur security review, CODE review, atau hand-off akhir.

Findings:
- id: F1
  severity: medium
  rule: S05
  path: docs/plans/2026-12-04-datatable-page-size-cap.md:45
  evidence: T8a dan T8 menyelesaikan self-review/security evidence serta CODE review sebelum T17, karena T17 bergantung pada T8 (baris 47). T12 juga bergantung pada T8 dan T11, bukan T17 (baris 52). Jadi perubahan cakupan akses ini dapat melewati review tersebut dan tidak menghalangi hand-off ke QA.
  fix: Jalankan T17 sebelum T8a dan jadikan T8a serta T8 bergantung pada T17; pastikan T12 bergantung pada hand-off BE yang mencakup T17.

Coverage: Membaca delta, aturan S01/S05/D09, skill backend-auth, helper kategori QC, filter issue dan handover beserta filter lain, enum kategori, relasi Prisma, dan migrasi terkait nullable. `every` pada relasi kosong tetap benar sebelum dan sesudah penghilangan filter; kategori kosong tetap mendapat hasil kosong lebih awal. Rencana tes mencakup hasil untuk semua kategori serta penolakan lot FRAGRANCE dan dokumen campuran bagi akses terbatas.
Limitations: Tidak memeriksa implementasi setelah rencana, tidak menjalankan tes, dan tidak menjalankan Git sesuai instruksi.

## Dispositions

- F1: accepted. T17 depends on T7; T8a depends on T17; N6 says the BE security evidence and CODE review rerun on the T17 commit, and T12 waits for that T8.
