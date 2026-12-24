# DESIGN review r7 — PO cancel allocation unit fix

- Reviewed SHA: 53222d2f04 (delta from 0a5737e898; delta-only round)
- Reviewer: codex:gpt-6.2-sol (CLI, CODEX_HOME=~/.codex), effort high, read-only detached checkout; tree clean before and after
- Author: claude:opus-5-5 (Orca worker)
- Verdict: APPROVED (all slices)

## Slice D1

Verdict: APPROVED
Summary: [Certain] D1-R6-F1 sudah diperbaiki di README, API, dan flow. Ketiganya membedakan penolakan lokal AC7(3) dan AC32 dari respons BR16 pada AC8. Tersisa satu temuan rendah pada cakupan penjelasan parser.

Findings:
- id: D1-R7-F1
  severity: low
  rule: DF2, AB10
  path: docs/modules/purchase/po-cancel-allocation-unit/api.md:160
  evidence: Teks baru menyebut hanya dua kasus penolakan lokal. Pada baris dengan sisa `0.30` dan dua alokasi aktif `0.10` dan `0.20`, tombol “Batalkan sisa” mengisi entri kedua dengan `0.30 − 0.10 = 0.19999999999999998`. Totalnya tetap `0.30` dan kedua entri positif. Parser menolak entri kedua karena pembulatan dua desimal menghasilkan `0.20`. PATCH tidak terkirim. README AB10 baris 178 juga membatasi penolakan pada dua kasus. [cancel-dialog.tsx](/Users/mandalika/Library%20Application%20Support/orca/chat-scratch/bd89527b266345056d5f7cd38ed5a861/d9-review/apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx:59) · [po.schema.ts](/Users/mandalika/Library%20Application%20Support/orca/chat-scratch/bd89527b266345056d5f7cd38ed5a861/d9-review/packages/shared/src/purchase/po/po.schema.ts:147)
  fix: Jadikan AC7(3) dan AC32 contoh penolakan lokal. Jelaskan bahwa batas dua desimal juga berlaku pada setiap entri alokasi.

Coverage: Delta DESIGN D1 untuk `53222d2f04`, seluruh slice putaran 6, dan disposisi DF1–DF2. Pada AC7(3), alokasi `0` dan manual `0.01` gagal diparse. Pada AC32, `0.10 + 0.20 = 0.30000000000000004` juga gagal diparse. Pada AC8, `min(100, 2) + 0 = 2` lolos dan mencapai BR16. Sebagai kontrol RB1, pasangan tersimpan `(cancelled_line_qty, cancelled_qty)` untuk tiga kasus r25 adalah `[(0.01, 0.03), (0, 0), (0, 0)]`, `[(0.01, 0.02), (0, 0), (0, 0)]`, dan `[(0.01, 0.01), (0, 0.01), (0, 0), (0, 0)]`. Sisa reservasinya `0.17`, `0.10`, dan `0.08 kg`. Jika sisa baris `0.01` berada di bawah kapasitas alokasi pertama `0.20 ÷ 10 = 0.02`, penutupan menyimpan `[(0.01, 0.10), (0, 0)]` dan menyisakan reservasi `0.20 kg` dari total awal `0.30 kg`.

Limitations: Review statis terbatas pada delta dan konteks yang diperlukan. SHA mengikuti input pengguna. Perintah awal `team:whoami` memanggil `git fetch` secara internal dan gagal. Setelah itu saya hanya membaca berkas dan menghitung contoh. Tes, gate, dan rehearsal tidak dijalankan.
## Dispositions (orchestrator, 2026-12-25)

DESIGN and PLAN review close APPROVED at r7 (delta-only; 0 high, 0 medium in every slice). Rule "no deferred follow-ups": the
three lows are fixed on this branch before the start bundle, with no new review round (user decision 2026-12-24: APPROVED = no
high and no medium); the CODE review and QA check them during execution.
Directions labels: DG1–DG2

Directions:
- DG1 Old-dialog refusals are not a closed list (D1-R7-F1, P2-R7-F1): "Batalkan sisa" fills a later entry by subtraction
  (`cancel-dialog.tsx:64-67`), so 0.30 − 0.10 = 0.19999999999999998 fails the two-decimal parse in the browser too. State the
  rule, not a list: the old dialog sends a PATCH only when its local parse passes; any entry or total with more than two
  decimals after the float math, or an entry of 0, is refused in the browser. Keep the AC32 and AC7(3) examples and add this
  third example.
- DG2 Marker condition (P1-R7-F1): every sentence about the 422 says "a body with allocation entries and no marker"; a body
  without allocation entries (AC36 (2), manual cancels with an empty split) answers 200.
