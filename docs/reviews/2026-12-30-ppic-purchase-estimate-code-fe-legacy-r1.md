# CODE review r1 — fe-legacy track (legacy take-down, web)

- Reviewed commit: 561db84d7d (diff 4fd23bfb7f..561db84d7d, apps/web and scripts/parity; deleted files listed, not diffed)
- Reviewer: Codex CLI 0.179.0, model gpt-6-luna, effort high, read-only, parallel slices
- Author: Claude Code (claude-sonnet-5-5 workers T21, T29–T31, orchestrated by claude-opus-5-5)
- Slices: c1fl-s1, c1fl-s2, c1fl-s3a, c1fl-s3b
- Result: REVISE: c1fl-s3a-F1 medium (FQ04 real legacy panel test) and c1fl-s3b-F1 low (stale comment) accepted → c1fl-fix1; c1fl-s1-F1 low (plan row) fixed by the orchestrator in the plan

## Slice c1fl-s1

Verdict: APPROVED  
Summary: [Certain] Perilaku take-down legacy dan scope key sesuai fokus slice; alur aksi unit baru tetap terpisah. Ada satu catatan rendah: dua file yang dihapus tidak tercantum di baris T29.

Findings:
- id: c1fl-s1-F1
  severity: low
  rule: Coding guideline 6
  path: docs/plans/2026-12-29-ppic-purchase-estimate.md:121
  evidence: Baris T29 merinci penghapusan dan perubahan terkait, tetapi tidak menyebut `sign-off-dialogs.tsx` atau `recommendation-work-order-dialog.tsx`. Keduanya dihapus pada slice ini.
  fix: Tambahkan kedua file tersebut ke cakupan T29 agar catatan rencana mencakup setiap penghapusan.

Coverage: Diff dibaca seluruhnya: baris 1–200, 201–400, 401–600, 601–800, 801–1000, 1001–1200, 1201–1400, dan 1401–1478. Dibaca penuh baris plan T21 dan T29, serta catatan N12 dan referensi plan L234/L406. Diperiksa README, ui, api, data, dan flow purchase-estimate; aturan frontend, checklist code/security review, bagian Screen Patterns DESIGN.md; komponen sign-off, RM, Discontinue, Prodev, Recommendation, dan permission scope yang disentuh; enum dan permission contract terkait di `packages/shared`. Pencarian repo-wide tidak menemukan import atau rute tersisa ke enam file yang disebutkan untuk pemeriksaan. BR12, BR14, BR17, BR10, D13, D15, AC10, AC17, AC18, dan AC20 diperiksa.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Belum memverifikasi bukti tes atau security review dari laporan worker.

## Slice c1fl-s2

Verdict: APPROVED  
Summary: [Certain] Penghapusan route, menu, guard PO, cache key, dan allowlist parity konsisten dengan T30. Tidak ada temuan high atau medium yang terbuka.

Findings:
- none

Coverage: Diff dibaca seluruhnya pada rentang 1–200, 201–400, dan 401–492. Membaca baris plan T30 lengkap serta catatan N8–N10; memeriksa BR14–BR15, SOP decisions, matriks permission dan sidebar di `README.md`/`ui.md`, bagian removed endpoints dan permission di `api.md`, serta peta take-down di `flow.md`. Memeriksa file yang diubah: `f002-baseline.ts`, `sidebar.config.ts`, `auth.cross-tab.ts`, `po-permissions.ts`, `use.revision.ts`, `use.po-bulk-submit.ts`, `use.po-command.ts`, `use.po.ts`, `use.incoming.ts`, `routeTree.gen.ts`, dan `allowlist.ts`. Pencarian repo menunjukkan tidak ada import runtime web tersisa ke file kandidat yang dihapus, tidak ada route atau guard runtime untuk enam key lama, dan route test mencakup path lama termasuk variasi slash. Memeriksa kontrak permission dan enum terkait; key kandidat masih ada di shared sesuai batas track T37.  
Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Reproduksibilitas `routeTree.gen.ts` serta perilaku endpoint backend di track paralel tidak diverifikasi.

## Slice c1fl-s3a

Verdict: REVISE  
Summary: [Certain] Tes terpisah membuktikan beberapa kontrol hilang dan sign-off read-only, tetapi belum membuktikan kontrol lama hilang pada unit legacy selesai melalui panel yang sebenarnya. Skenario itu tercantum sebagai verifikasi T29.

Findings:
- id: c1fl-s3a-F1
  severity: medium
  rule: FQ04
  path: apps/web/src/test/forecast/recommendation/recommendation-unit-panel.test.tsx:414
  evidence: Tes unit selesai hanya memakai `renderLegacy`, mock yang merender teks `panel lama, selesai=true`; tes memeriksa argumen mock dan pesan alert, bukan absennya approve, bulk approve, correction, sign, atau revoke pada panel legacy sebenarnya. Tes `SignaturePanel` memeriksa keadaan `DIRILIS` secara terpisah, sedangkan tes RM list menguji bulk approval dan row review pada daftar, bukan panel unit selesai. Jadi rangkaian tes belum membuktikan cakupan gabungan yang diminta T29, termasuk posisi sistem.
  fix: Tambahkan tes integrasi panel untuk unit legacy selesai dengan panel lama nyata. Pastikan semua kontrol yang dihapus tidak tampil, termasuk saat posisi sistem digunakan.

Coverage: [Certain] AGENTS.md (skim), `.agents/prompt-review.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, frontend code-review dan security-review skills, `docs/DESIGN.md`; diff `/tmp/ppic-purchase-totals/review/c1fl-s3a.diff` dibaca dengan `sed` pada rentang 1–200, 201–400, 401–600, 601–800, 801–1000, 1001–1200, 1201–1400, 1401–1600, 1601–1800, 1801–2000, 2001–2200, dan 2201–2368; task plan T29 dan T30 dibaca penuh; tes panel rekomendasi, daftar RM, signature, dan Prodev diperiksa; pencarian repo-wide dilakukan untuk rujukan dan kontrol legacy yang terkait.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Tidak ada perubahan berkas atau perintah Git.

## Slice c1fl-s3b

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium. Penghapusan rute dan sidebar tercakup; satu komentar tersisa menyebut cache Kandidat WO yang sudah dihapus.

Findings:
- id: c1fl-s3b-F1
  severity: low
  rule: -
  path: apps/web/src/test/qc/qc.render.tsx:55
  evidence: Komentar menyatakan “Kandidat WO root stays in PURCHASE_KEYS”, tetapi `PURCHASE_KEYS` di baris 53 tidak lagi memuat root tersebut.
  fix: Hapus atau perbarui komentar agar sesuai dengan daftar invalidasi saat ini.

Coverage: Diff dibaca seluruhnya: baris 1–200, 201–400, 401–493. Memeriksa T30 dan catatan N8–N10 yang dirujuk, Clarifications README, kelima dokumen modul, tes rute not-found, sidebar, permission matrix, perubahan invalidasi, serta baseline F002. Penghapusan test folder sesuai cakupan T30; pencarian frontend tidak menemukan import tersisa ke file yang dihapus. Kandidat permission yang masih terdaftar di `@erp/shared` sesuai rencana: penghapusan kontraknya milik T37. OWASP: Idempotency, race, dan N+1 — n/a, perubahan tidak menambah alur produksi atau panggilan API; A01/API1/API5 — memeriksa assertion sidebar dan rute; A02–A10, API2–API4, API6–API10 — n/a, tidak ada perubahan konfigurasi, autentikasi, API, data, log, atau dependensi.

Limitations: Tes, gate, dan git tidak dijalankan sesuai instruksi. Review tidak memverifikasi hasil runtime; bukti eksekusi tetap berasal dari laporan worker.
