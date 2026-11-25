# Review r2 — mutation-outcome-states (DESIGN+PLAN, Standard, delta)

- Reviewed SHA: 06e15f2ea (delta 54cef0612..06e15f2ea)
- Reviewer: Codex CLI 0.172.0, model `gpt-6.1-sol`, effort `high`, `codex exec -s read-only`
- Author: Claude Code (`claude-opus-5-5`)

## Reply

Verdict: REVISE
Summary: [Certain] F1 dan F3 belum sepenuhnya tertutup. Perbaikan F2 dan F4–F8 sudah tercakup pada tingkat desain dan plan.

Findings:
- id: F1
  severity: high
  rule: S11, FS10, BR7
  path: docs/plans/2026-11-25-mutation-outcome-states.md:151
  evidence: BR7 dan ADR keputusan 7 memakai kode error untuk membuktikan penolakan terjadi sesudah replay. Namun, pemeriksaan kuantitas memakai `VALIDATION_ERROR` (`apps/api/src/modules/application/purchase/tracking/tracking.service.ts:600`; default pada `apps/api/src/lib/errors.ts:39`). Validator sebelum handler memakai kode yang sama (`apps/api/src/lib/validator.ts:15`; `tracking.route.ts:105`). UI juga menjanjikan pemeriksaan kuantitas membuka form (`docs/modules/purchase/tracking/ui.md:154`). Skenario: command commit, respons hilang, validasi diperketat saat deployment, lalu resend ditolak sebelum replay dengan kode tersebut. Form dapat terbuka dan mengirim payload berubah dengan key baru.
  fix: Tetapkan allowlist eksplisit berisi kode yang eksklusif muncul sesudah replay. Pertahankan uncertain untuk `VALIDATION_ERROR` generik. Selaraskan AC11, T10, ADR, dan UI. Tambahkan skenario penolakan validasi sebelum replay yang melarang pengiriman dengan key baru.

- id: F3
  severity: medium
  rule: BR15
  path: docs/plans/2026-11-25-mutation-outcome-states.md:185
  evidence: AC21 mensyaratkan reload memulihkan akses tanpa kehilangan pending attempt. Namun, layar terminal hanya menyediakan “Kembali ke daftar”; tombol retry disembunyikan saat terminal (`apps/web/src/features/purchase/tracking/components/tracking-detail.tsx:153`). Refetch saat fokus juga dinonaktifkan (`apps/web/src/lib/query.ts:7`). Delta belum menentukan aksi pemulihan tersebut. Navigasi keluar atau reload halaman justru membuang pending attempt menurut BR15.
  fix: Tentukan aksi pemeriksaan ulang akses yang mempertahankan `TrackingDetail` dan pending attempt. Tambahkan verifikasi T12 yang menjalankan aksi tersebut sampai sheet dipulihkan, tanpa navigasi atau reload halaman.

- id: F9
  severity: medium
  rule: BR15, AC21
  path: docs/modules/purchase/tracking/ui.md:158
  evidence: Pemulihan draft baru bergantung pada tombol “Tambah Pengiriman”. Tombol existing hanya muncul ketika masih ada `shippable_qty > 0` (`apps/web/src/features/purchase/tracking/components/tracking-detail.tsx:86`). Jika command pertama menghabiskan sisa kuantitas, respons hilang, lalu terminal read menyembunyikan sheet, tombol tersebut hilang setelah akses pulih. Pending attempt tersimpan, tetapi pengguna tidak dapat membukanya untuk replay atau konfirmasi tutup.
  fix: Tentukan akses untuk membuka pending attempt yang tetap tersedia ketika penambahan shipment baru tidak tersedia. Pertahankan pemeriksaan identitas dan izin. Tambahkan varian AC21 pada T12 ketika seluruh sisa kuantitas sudah terpakai.

Coverage: Review r1 beserta disposisi F1–F8 dan seluruh delta dibaca dalam potongan maksimal 150 baris. Diperiksa: BR1–BR15, AC1–AC22, Verification T9/T10/T12, N4/N5, ADR keputusan 5–9 dan diagram, serta delta UI. Keenam sumber wajib diperiksa. Sumber pendukung mencakup transport autentikasi, validator, error, route tracking, pemilik sheet, kontrol pembukaan sheet, dan konfigurasi query.

Limitations: Review statis terhadap commit `06e15f2ea`. Implementasi baru dan perilaku runtime belum diverifikasi. Tidak ada file diubah, tes dijalankan, atau gate dijalankan.
## Dispositions (author)

Round 2 is the Standard cap. The open high and medium findings went to the user (flow §5); the user decided each one
and allowed one fix-only round r3.

| Finding | Disposition | Evidence and fix |
|---|---|---|
| F1 (high) | Accepted; rule change approved by the user | `tracking.service.ts:600` and `lib/validator.ts:15` both raise `VALIDATION_ERROR`. BR7 now lists only codes that `command.run` alone raises; the generic 422 keeps the uncertain state. AC11 narrowed, AC23 added, T10 greps the exclusive codes, ADR item 7, ui.md |
| F3 (medium) | Accepted; design approved by the user | `tracking-detail.tsx:153` has no retry on the denial screen. BR15: "Periksa Akses" on the denial screen; AC21 runs without navigation or reload |
| F9 (medium) | Accepted; design approved by the user | `tracking-detail.tsx:86` hides "Tambah Pengiriman" at zero `shippable_qty`. BR15: a page `Alert` with "Buka Form"; AC24 |

Fix commit: 5f4ee9e42. Candidate lesson: a generic error code shared by a pre-replay validator and a post-replay
domain check cannot prove a resend outcome.
