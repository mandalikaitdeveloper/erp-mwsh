# DESIGN review c4a, round 3 (delta)

Reviewed commit: 2269f8bd9c967355eab8e74a7aa7d7fc95c7aeae · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: APPROVED
Summary: [Certain] Delta putaran 3 memperbaiki contoh izin rute print dan mempertahankan aturan, perintah, serta sitasi lesson yang diperiksa. Tiga temuan low tersisa pada cakupan rujukan dan penulisan instruksi.

Findings:

- id: F1
  severity: low
  rule: "-"
  path: .agents/skills/export-csv/references/table-report-core.md:29
  evidence: Rujukan menyebut “Errors and verification” sebagai pemilik status dan pesan error. `docs/modules/table-reports.md:138` mencatat kondisi tanpa kolom yang diizinkan, dan pesan persisnya ada di `table-report-core.md:32`.
  fix: Nyatakan bahwa rujukan mencakup status dan kondisi error. Tandai pesan tanpa kolom yang diizinkan sebagai rincian lokal.
- id: F2
  severity: low
  rule: "-"
  path: .agents/skills/export-csv/references/table-report-core.md:120
  evidence: Satu langkah memuat pemeriksaan batas keluaran dan pemeriksaan keanggotaan bersyarat. `supplier.service.ts:275` dan `:276` menunjukkan dua tindakan berurutan. Writing standard meminta satu instruksi per kalimat.
  fix: Pisahkan `assertReportSize(outputRowCount)` dan pemeriksaan keanggotaan `SELECTED` menjadi dua instruksi.
- id: F3
  severity: low
  rule: T02
  path: .agents/skills/export-csv/references/tests.md:32
  evidence: Satu butir menggabungkan 401 dan 403. Frasa “without a valid token” mencakup token kedaluwarsa, sedangkan T02 secara khusus meminta tes tanpa token.
  fix: Pisahkan 401 dan 403 menjadi dua butir. Sebutkan permintaan tanpa token untuk 401 dan token `is_system: false` tanpa izin rute untuk 403.

Coverage: Delta `ae2a8a740…2269f8bd9` pada `table-report-core.md` dan `tests.md`, serta disposisi F1–F7 putaran 2. Saya memeriksa Writing standard, Brief, Design, Decisions, Ledger, audit §B C1–C30, flow §6.2, L247, kontrak table report, `print-report` §2, katalog aturan, dan rute, layanan, serta tes rujukan.

Limitations: `team:whoami` gagal membaca `origin/main`. Bukti lokal untuk delta tersedia. Tes dan gate tidak dijalankan sesuai instruksi.

## Dispositions

F1: accepted — `table-report-core.md` names "statuses and conditions" as owned by `docs/modules/table-reports.md`; the no-permitted-column message is marked "Local detail".
F2: accepted — `table-report-core.md` service sketch splits `assertReportSize(outputRowCount)` (step 3) from the SELECTED membership check (step 3b).
F3: accepted — `export-csv/references/tests.md` splits the case: 401 for a request without a token (T02); 403 for an `is_system: false` token without the route key.
