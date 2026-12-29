# CODE review r4 — purchase transaction control, live QA round 1 fixes

- Reviewed commit: `c1a06ab30d` (diff `43bef6b62b..c1a06ab30d`)
- Reviewer: codex `gpt-6-luna`, effort high, read-only; read audit: every diff line read (255, 731, and 170 lines)
- Verdict: REVISE (q1-s3-F1 medium); closed in r5

## q1-s1

Verdict: APPROVED
Summary: [Certain] Diff ini memenuhi fokus BB25: field timeline bersifat opsional, nama dokumen diambil dalam batch dengan cakupan PO, dan perubahan kontrak bersifat aditif.

Findings:

Coverage: AGENTS.md (skim); `.agents/prompt-review.md`; diff `/tmp/purchase-revision/PU3/review/q1-s1.diff` seluruhnya, rentang 1–200 dan 201–400; task T83 pada `docs/plans/2026-12-29-purchase-transaction-control.md`; bagian History row shape dan teks Riwayat di `docs/modules/purchase/transaction-control/data.md` dan `ui.md`; bagian History rows di `docs/modules/purchase/transaction-control/api.md`; bagian pemetaan timeline di `apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts`; implementasi history dan helper dokumen; perubahan skema bersama serta tes yang ditambahkan; katalog aturan backend dan checklist code/security review.
Limitations: Tes, gate, dan verifikasi runtime tidak dijalankan sesuai instruksi. Tidak memeriksa kode frontend karena tidak disentuh diff slice ini.
## q1-s2

Verdict: APPROVED
Summary: [Certain] Perubahan slice q1-s2 memenuhi fokus QA yang ditetapkan dan sesuai dengan ketentuan UI yang saya periksa. Tidak ada temuan high atau medium yang terbuka.

Findings:
- Tidak ada.

Coverage: AGENTS.md (skim); `.agents/prompt-review.md` bagian CODE dan format laporan; diff lengkap `/tmp/purchase-revision/PU3/review/q1-s2.diff`, rentang 1–200, 201–400, 401–600, 601–731; plan T83; `docs/modules/purchase/transaction-control/ui.md` untuk BB74, BB18, BB13, BB41, BB34, BB43, BB50, BB56, dan BB25; rule catalog frontend dan backend; helper `po-incomplete.ts` dan `revision-compare-format.ts`; perubahan serta tes yang tersaji dalam diff. Saya juga meninjau bukti backend yang dirujuk untuk pembulatan payable.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya tidak memeriksa hasil eksekusi tes dari worker karena tidak disertakan dalam bahan review.
## q1-s3

Verdict: REVISE
Summary: [Certain] Bell tampil untuk pemegang kunci `:order`, tetapi tidak dijamin tampil untuk kreator draft yang tidak memegang kunci tersebut. Ini tidak memenuhi BR18 dan matriks izin.

Findings:
- id: q1-s3-F1
  severity: medium
  rule: FU10
  path: apps/web/src/features/me/notification/components/notification-bell.tsx:29
  evidence: BR18 menyebut kreator PO sebagai penerima notifikasi, dan ui.md:398 mengizinkan kreator tanpa syarat `:order`. Komponen hanya menampilkan bell jika akun memegang salah satu permission di baris 29; kreator tanpa permission tersebut tidak dapat membuka notifikasi. Test BB76 hanya mencakup tiga kunci `:order`.
  fix: Pastikan kreator draft yang menerima notifikasi dapat melihat bell, termasuk saat tidak memegang kunci `:order`. Tambahkan test untuk kreator tanpa kunci tersebut.

Coverage: Membaca `AGENTS.md` (skim), `.agents/prompt-review.md`, diff `/tmp/purchase-revision/PU3/review/q1-s3.diff` rentang 1–200 (seluruh 170 baris), task T83 lewat `grep -n '^| T83 |'`, modul README dan ui.md pada bagian BR18, bell popover, serta permission matrix, `docs/DESIGN.md`, frontend rule catalog, dan checklist skill frontend/backend code-review serta security-review. Memeriksa perubahan komponen forecast history, notification bell/list, dan test yang tercantum dalam diff; memeriksa schema notifikasi shared dan permission gate bell.

Limitations: Tidak menjalankan test atau gate sesuai instruksi. Tidak memeriksa perilaku backend atau test runtime; slice ini tidak mengubah berkas backend.
## Dispositions

- q1-s3-F1 (medium): accepted. The bell guard now also accepts `purchase:po:<fragrance|import|local>:write` (f514138074). `forecast:rm:approve` is not a recipient key: the system account creates Recommendation drafts.
