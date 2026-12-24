# CODE review r3 — PO cancel allocation unit (D9), track be

- Reviewed commit: dcd1a00ebe (delta ebf0b1e1b3..dcd1a00ebe, apps and packages, branch bugfix/po-cancel-allocation-unit-be)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_f9f9ceb61a0b
- Verdict: APPROVED (0 high, 0 medium, 1 low). Round 2: 6 of 6 fixed
- Round: 3
- Review checkout: detached scratch checkout at dcd1a00ebe; `git status --short` empty before and after

## Slice R3

Verdict: APPROVED
Summary: [Certain] Keenam temuan putaran 2 sudah diperbaiki. Audit mencatat satu baris per alokasi yang diperbarui oleh konversi atau replay, termasuk perubahan yang hanya menyentuh `cancelled_line_qty`. Satu temuan low tersisa pada komentar satuan audit.

Findings:
- id: R3-F1
  severity: low
  rule: BR12
  path: apps/api/prisma/migrations/20261224120000_po_allocation_cancel_unit/migration.sql:42
  evidence: Komentar baru menyebut `old_cancelled_qty` dan `new_cancelled_qty` sebagai “two item-unit values”. Pada rasio 100 PCS per ROLL, nilai lama `1` berarti 1 ROLL dan nilai baru `100` berarti 100 PCS.
  fix: Jelaskan bahwa `old_cancelled_qty` menyimpan nilai lama dalam unit baris PO dan `new_cancelled_qty` menyimpan hasil perbaikan dalam unit item.

Round 2 status:

- M-R2-F1: fixed. Kasus 200 ROLL mencatat `cancelled_line_qty` 100 → 200 ROLL dan `cancelled_qty` 100 → 100 kg. Pada fixture gabungan, `NOTICE` menghitung 3 konversi dan 12 replay, total 15 baris audit.
- M-R2-F2: fixed. Tiga alokasi pertama memakai `0,001 + 0,004 + 0,004 = 0,009` unit. Fill parsial `0,01 − 0,009 = 0,001` tersimpan sebagai `0,00`. Satu sen tersisa diberikan ke ID 61, yang lebih kecil dari ID 62 pada pecahan dan timestamp yang sama, meski ID 62 dimasukkan lebih dulu.
- M-R2-F3: fixed. Fixture sebelum `COUNT` dan receipt dengan reversal menyisakan 6 ROLL, sehingga memakai konversi. Koreksi `COUNT` memberi `10 − 4 − 6 = 0`, dan legacy `missing_qty` memberi `10 − 4 − 2 − 4 = 0`, sehingga keduanya memakai replay.
- T-R2-F1: fixed. Satu langkah G12 menjalankan guard manual dengan batas `max(0, 0 − (50 − 0)) = 0`, lalu menyimpan pembatalan 100 PCS. Close 150 PCS tetap menjadi kontrol.
- T-R2-F2: fixed. Timestamp fixture berselisih satu detik dan menempatkan alokasi 0,01 kg sebelum alokasi 0,03 kg.
- T-R2-F3: fixed. Fixture memakai ID unit PCS untuk item dan ID unit ROLL untuk baris PO. Tes memeriksa 1 ROLL tersimpan sebagai 100 PCS pada rasio beku 100/1.

Coverage: Delta `dcd1a00ebe` mencakup kedua jalur audit, dua kolom baru, hitungan `NOTICE`, model Prisma, dan perubahan tes. Pemeriksaan memakai keputusan Q-D9-2 dan aturan RA1/RB1.

Limitations: Pemeriksaan statis berdasarkan delta yang diberikan. Tes, gate, dan migrasi tidak dijalankan. Saya menjalankan `team:whoami` saat pemeriksaan awal. Perintah itu memanggil Git secara tidak langsung dan percobaan fetch `origin/staging` gagal.

## Dispositions (orchestrator, ARC)

APPROVED. Per the user decision of 2026-12-25 ("Lewati ronde low-only"), the low is fixed without another per-track round; the branch CODE review (T27) covers the head.

- R3-F1 (low): accepted. Fix the comment: `old_cancelled_qty` holds the old value in the PO line unit, `new_cancelled_qty` the repaired value in the item unit. The comment is in the migration file, so the checksum changes; the orchestrator recreates the track databases afterwards.
