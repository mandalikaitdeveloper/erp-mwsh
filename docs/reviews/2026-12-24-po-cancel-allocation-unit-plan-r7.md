# PLAN review r7 — PO cancel allocation unit fix

- Reviewed SHA: 53222d2f04 (delta from 0a5737e898; delta-only round)
- Reviewer: codex:gpt-6.2-sol (CLI, CODEX_HOME=~/.codex), effort high, read-only detached checkout; tree clean before and after
- Author: claude:opus-5-5 (Orca worker)
- Verdict: APPROVED (all slices)

## Slice P1

Verdict: APPROVED
Summary: **[Certain]** P1-R6-F1 dan P1-R6-F2 sudah diperbaiki. Satu temuan rendah tersisa pada redaksi AB10. Tidak ada temuan tinggi atau sedang yang terbuka.

Findings:

- id: P1-R7-F1
  severity: low
  rule: BR16, AB10
  path: docs/modules/purchase/po-cancel-allocation-unit/README.md:178
  evidence: Kalimat baru “A body that passes the parse and holds no marker gets 422” tidak menyebut syarat adanya entri alokasi. Kontrol AC36 (2) pada baris 159 mengirim dua pembatalan manual masing-masing 1 ROLL, dengan split kosong dan tanpa marker. Keduanya mendapat 200 dan total pembatalan tersimpan naik dari 0 ke 1 lalu 2 ROLL. T9 sudah memuat kondisi dan hasil yang benar.
  fix: Batasi kalimat 422 pada request yang lolos parse, memuat setidaknya satu entri alokasi, dan tidak membawa `cancel_unit`.

Coverage: Saya memeriksa delta R7 pada `53222d2f04`, semua slice R6, serta DF1 dan DF2. Syarat selesai QA di plan baris 49 kini mengikuti T26 pada baris 104 dan memakai baris bukti terbaru per berkas. Saya mencocokkan T9 dan BR16 dengan kode dialog lama. AC7 (3) mengisi alokasi 0 dari sisa 0,01 ROLL dan berhenti sebelum PATCH. Pada input ketik AC32, `0.10 + 0.20` menghasilkan `0.30000000000000004` dan juga berhenti sebelum PATCH. AC8 mengirim entri `min(100, 2) = 2` dan mencapai penolakan BR16. N10 dan disposisi Recommendation yang terkait D9 dipakai sebagai acuan untuk memeriksa regresi delta.

Limitations: Pemeriksaan statis dan terbatas pada delta. Identitas commit dan base mengikuti input pengguna. Git, tes, gate, dan rehearsal tidak dijalankan.
## Slice P2

Verdict: APPROVED
Summary: [Certain] P2-R6-F1 sudah diperbaiki. Syarat selesai QA memakai baris `Re-review:` terbaru per berkas sesuai T26, dengan kecocokan berdasarkan cakupan kode. P2-R6-F2 juga sudah diperbaiki karena AB10 membedakan entri yang diisi di form dari PATCH yang dikirim setelah parse lokal lolos. Ada satu temuan rendah pada uraian baru tentang kegagalan parse.

Findings:
- id: P2-R7-F1
  severity: low
  rule: AB10, DF2
  path: docs/modules/purchase/po-cancel-allocation-unit/api.md:160
  evidence: `api.md:160–161` dan `README.md:178` menyebut dua kasus kegagalan parse. Ada kasus lain ketika “Batalkan sisa” membagi `open_qty` 0,30 ke alokasi aktif 0,10 dan 0,20. Pengurangan di `cancel-dialog.tsx:64–67` menghasilkan bucket kedua `0.19999999999999998`. Kedua entri positif dan total JavaScript tetap `0.3`, tetapi parser menolak bucket kedua karena `PurchaseQuantitySchema` juga berlaku untuk entri alokasi (`po.schema.ts:27–28, 147–155`).
  fix: Sebut dua kasus DF2 sebagai contoh, atau jelaskan bahwa batas dua desimal berlaku pada total baris dan setiap entri alokasi.

Coverage: Saya memeriksa delta PLAN P2 untuk `53222d2f04`, semua slice ronde 6, disposisi DF1–DF2, dan perubahan pada hand-off QA, AB10, Notes, serta ledger. Saya menelusuri AC7(3), AC8, dan AC32 ke dialog lama dan skema bersama. Tugas frontend, integrasi, rehearsal, QA, PRD, Ownership, Execution Context, dan pemindahan pekerjaan D9 dari Recommendation dipakai sebagai konteks untuk memeriksa dampak delta.

Limitations: Review statis baca-saja. Identitas commit dan base mengikuti input pengguna. Git, tes, gate, mutasi, browser, dan rehearsal tidak dijalankan. Bagian yang tidak berubah tidak diaudit ulang.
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
