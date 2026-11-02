# Design review r5 — wo-single-approval

Reviewed commit: a18d1aab · Reviewer: codex-cli 0.163.0 · Model: gpt-6-luna · Effort: high · Mode: read-only

Verdict: REVISE  
Summary: [Certain] Lima temuan medium dan satu low masih terbuka. Perbaikan r1–r4 umumnya tertutup; risiko submit tanpa pemisahan tugas tetap tercatat sebagai keputusan pengguna.

Findings:
- id: F1
  severity: medium
  rule: H01
  path: docs/modules/purchase/wo-single-approval/README.md:99,117
  evidence: AC3 dan kontrak API menetapkan hasil gagal per baris dengan HTTP 200. AB1 masih meminta HTTP 403 untuk baris luar kategori, tanpa kontrak status HTTP per baris.
  fix: Samakan AB1 dengan kontrak bulk: `FAILED` dan kode hasil per baris. Gunakan 403 hanya untuk izin route.

- id: F2
  severity: medium
  rule: S05
  path: docs/modules/purchase/wo-single-approval/flow.md:131-138; docs/modules/purchase/wo-single-approval/api.md:29-30
  evidence: WO di kategori lain mendapat `NOT_IN_SCOPE`, sedangkan ID hilang mendapat `NOT_FOUND`. Endpoint tetap mengembalikan 200, sehingga pemanggil dapat mengetahui ID WO luar-scope memang ada. S05 menetapkan akses luar-scope sebagai 404.
  fix: Samakan kode dan pesan untuk ID hilang dan luar-scope. Pertahankan kegagalan per baris agar partial success tetap berlaku.

- id: F3
  severity: medium
  rule: S11
  path: docs/modules/purchase/wo-single-approval/flow.md:49-56; docs/modules/purchase/wo-single-approval/api.md:10-11
  evidence: Submit saat flag mati menerbitkan nomor PO dan mengubah status menjadi `ORDERED`, tetapi kontrak hanya menyebut `expected_version`. Jika respons hilang setelah commit lalu klien mengulang, klien menerima konflik versi, bukan hasil pertama. S11 mewajibkan replay idempoten untuk posting dokumen.
  fix: Tetapkan `idempotency_key`, scope, hash payload, penyimpanan dalam transaksi, dan replay hasil pertama untuk operasi yang menerbitkan PO. Tambahkan kriteria replay, konflik, dan request paralel.

- id: F4
  severity: medium
  rule: D14, T07
  path: docs/modules/purchase/wo-single-approval/README.md:88,106
  evidence: BR12 mewajibkan lock untuk enam writer alokasi: create, replace, delete, cancel, submit, dan approve. AC15 hanya menguji cancel, replace, dan delete. Race saat writer lain mengubah reservasi belum punya kriteria verifikasi.
  fix: Perluas kriteria race ke semua writer BR12 yang mengubah reservasi, termasuk create dan jalur publish; atau rujuk tes yang sudah membuktikan tiap lock.

- id: F5
  severity: medium
  rule: D13
  path: docs/modules/purchase/wo-single-approval/README.md:87; docs/modules/purchase/wo-single-approval/flow.md:98-101; docs/modules/purchase/wo-single-approval/data.md:9-12
  evidence: BR11 melarang flag biaya/PPN bersamaan dengan charge terkait, tetapi hanya menetapkan penolakan service. Desain tidak menetapkan constraint database, padahal D13 mewajibkan constraint untuk setiap invariant.
  fix: Tetapkan enforcement database untuk kombinasi flag dan charge, misalnya trigger transaksi bila constraint biasa tidak dapat memeriksa tabel terkait. Pertahankan validasi service.

- id: F6
  severity: low
  rule: -
  path: docs/modules/purchase/wo-single-approval/README.md:87,105
  evidence: BR11 mencakup draft save dan charges-terms edit. AC14 hanya menguji draft save.
  fix: Tambahkan AC untuk charges-terms edit dan kedua kombinasi flag-charge.

Coverage: AGENTS.md, CLAUDE.md, product context; lima dokumen target; approval hierarchy purchase README; legacy business-flow §§2, 4, 5, 6; review r1–r4 dan disposisinya; semua path kode yang diminta, termasuk klaim Codebase findings; backend dan frontend rule catalogs. Integrity: temuan idempotency F3, race F4, N+1 tidak ditemukan pada alur bulk set-based. OWASP: A01/API1/API5 temuan F2; A02/A03/A04/A05/A07/A08/A09/A10/API3/API4/API9/API10 tidak menemukan masalah desain tambahan atau tidak relevan dengan perubahan; A06 tercakup F5 dan risiko S14 yang sudah diterima pengguna; SSRF, dependensi, kriptografi, autentikasi, dan outbound API tidak berubah.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. CodeGraph MCP tidak tersedia; klaim kode diperiksa langsung pada path yang disebut. Review terikat pada commit `a18d1aab`; implementasi perubahan belum ditinjau.

## Dispositions

- F1 accepted: AB1 expects `FAILED` with a row code; 403 only without the route key.
- F2 accepted (S05): out-of-scope rows return `NOT_FOUND` with the missing-id message; `NOT_IN_SCOPE` removed from api.md and flow.md.
- F3 accepted (S11): BR13 adds `idempotency_key` to submit and approve, stored in new `PurchaseOrderDecisionRequest` in the same transaction; AC16 covers replay, conflict, and parallel calls. Contract change: old web builds get 400 (api.md).
- F4 accepted: AC15 lists one held-lock race test per BR12 writer; create and commitment check already lock (`po.service.ts:1108`, `:1152`).
- F5 accepted (D13): deferred constraint trigger `purchase_order_charge_choice_check` (data.md).
- F6 accepted: AC14 covers create, replace, and charges-terms edit, plus a DB test of the trigger.
