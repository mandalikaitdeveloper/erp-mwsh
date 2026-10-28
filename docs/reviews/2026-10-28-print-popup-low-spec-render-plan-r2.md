# PLAN review r2: print popup on low-spec PCs

Reviewed commit: `8bf30699e7acc8434d617ae61c40897f1d25fed0`
Reviewer: Codex CLI 0.164.0, `gpt-6.1-sol`, effort high (`codex exec -s read-only`), new session
Scope: verification of the r1 fix diff (`af2df2b5..8bf30699`, plan only) and of the changed text
Earlier record: `docs/reviews/2026-10-28-print-popup-low-spec-render-plan-r1.md`

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Perubahan pada `8bf30699e7acc8434d617ae61c40897f1d25fed0` menutup F1–F6. Namun, timeout baru belum memiliki transisi terminal yang konsisten.

Findings:
- id: F7
  severity: medium
  rule: FU04, FD03, FQ01
  path: docs/plans/2026-10-28-print-popup-low-spec-render.md:108
  evidence: [Certain] Host menampilkan kegagalan pada detik 90, tetapi aturan baris 105–107 masih mengizinkan laporan valid pertama sesudahnya. Laporan pada detik 95 dapat mengganti kegagalan dengan dialog cetak ketika pengguna sudah mencoba ulang. Batas API 60 detik tidak membatasi seluruh proses: `apps/web/src/lib/api.ts:141–169` mencakup refresh, retry, dan pembacaan body. Plan juga belum menentukan penyelesaian promise ERP dan pelepasan busy ketika host timeout.
  fix: Tetapkan timeout sebagai status terminal bersama. Selaraskan tenggat atau kirim pemberitahuan timeout kepada ERP. Abaikan hasil terlambat, tutup kanal, lepaskan busy, dan tampilkan error. Tambahkan tes laporan setelah 90 detik serta `ready` setelah tenggat 10 detik.

Closure of r1: F1: closed — baris 101–110 dan 130–132 menambahkan handshake untuk kegagalan, batas tunggu host, dan tes terkait. F2: closed — baris 97–99 dan 127 menetapkan kanal acak per pekerjaan serta tes isolasi. F3: closed — baris 32–36 dan 71 membatasi trigger baru pada RM serta mempertahankan FG/Others. F4: closed — baris 140–148 menetapkan fixture, kolom, waktu tetap, input identik, serta perbandingan HTML dan jumlah halaman. F5: closed — baris 117–121 dan 133 menetapkan browser, pemeriksaan kemampuan, fallback, serta tes fallback. F6: closed — baris 61–62, 156–157, dan 169–171 menandai asumsi produksi serta menambahkan pemeriksaan HTTP dan UIT.

Coverage: Record r1, seluruh diff r2, dan plan lengkap pada commit target. Checklist `frontend-code-review`, `frontend-security-review`, `print-report`, serta testing policy diterapkan. Kanal per pekerjaan, fallback, pembatasan RM, timeout, pesan terlambat, dan verifikasi parity diperiksa. Kode dibuka hanya untuk memeriksa klaim perubahan.

Limitations: Implementasi belum dinilai pada tahap PLAN. Tes, gate, dan browser tidak dijalankan. Header produksi dan artefak probe N1 tidak diverifikasi.
## Dispositions

| Finding | Severity | Disposition | Change |
|---|---|---|---|
| F7 | medium | Accepted. The 90 s host timeout was not terminal, and the ERP side had no end state for it | N2: host states with three terminal states and a closed channel; `ack` with a 5 s host deadline; `expired` sent to the ERP tab, which rejects and ignores the late report; tests for a report at 95 s, a `ready` at 11 s, and a free busy ref after a timeout |
