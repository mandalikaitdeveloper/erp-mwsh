# QA final review r1 — data-retention

Reviewed commit: e269f332e · Reviewer: Codex CLI 0.172.0, gpt-6-luna, effort high, read-only (+ read of .design-board/qa/data-retention)

## Reply

Verdict: REVISE  
Summary: **[Certain]** Ada dua temuan medium: cakupan black box belum mencakup semua status UI dan izin layar, serta ledger belum mencatat self-review QA. Temuan high dan medium sebelumnya pada review branch sudah ditutup atau ditolak dengan bukti.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/qa/2026-11-24-data-retention.md:35
  evidence: Black box AC11 mencakup dialog, validasi batas, konfirmasi, dan hasil selesai. Tidak ada kasus izin ditolak untuk aksi layar, padahal matriks izin di `docs/modules/activity-log/ui.md:74-77` mensyaratkan aksi ditolak bagi pemegang izin baca saja. Tidak ada bukti status pemrosesan atau error pada dialog, yang tercantum di `docs/modules/activity-log/ui.md:85-87`; README QA meminta status loading dan error untuk setiap AC.
  fix: Tambahkan kasus black box untuk aksi tersembunyi bagi role tanpa `activity_log:clean`, status pemrosesan, dan status error; tautkan bukti untuk tiap kasus.
- id: F2
  severity: medium
  rule: -
  path: docs/plans/2026-11-24-data-retention.md:247
  evidence: T21 mewajibkan baris ledger `self-review QA`, tetapi ledger berakhir dengan baris `qa | T19, T20` di baris 359. Tidak ada catatan self-review QA dengan commit dan hasil.
  fix: Tambahkan baris ledger `self-review QA` dengan commit yang ditinjau, checklist, hasil, dan bukti.

Coverage: Saya memeriksa laporan QA, README dan template QA, cakupan AC8–AC11, baris WB1–WB9 terhadap lokasi kode dan nama tes, bukti JSON, lima screenshot, `dev.log`, `bb.py`, ledger, seluruh review branch, bukti keamanan, BR31/AC57–AC60, ADR 0011, serta Q1–Q3. Q1–Q3 sesuai diklasifikasikan sebagai temuan rendah di luar perubahan: file proxy dan `ConfirmDialog` tidak berubah, dan `bun.lock` tidak berubah. Saya memeriksa bahwa harness hanya mencetak status/kode error; laporan dan bukti yang dibaca tidak menampilkan password, token, cookie, atau tautan reset.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Screenshot dan hasil harness membuktikan kasus yang tercatat saja; keduanya tidak membuktikan status layar yang tidak diuji.
## Dispositions

- F1 (medium): ACCEPTED. BB15 (processing), BB16 (error 409), BB17 (no read key), BB18 (read key only) added with screenshots. The ui.md toast text now matches the screen.
- F2 (medium): ACCEPTED. Ledger row `self-review QA` added.
