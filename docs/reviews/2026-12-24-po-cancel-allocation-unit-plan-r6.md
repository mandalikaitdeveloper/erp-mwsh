# PLAN review r6 — PO cancel allocation unit fix

- Reviewed SHA: 0a5737e898 (delta from e8a9f73a5d)
- Reviewer: codex:gpt-6.2-sol (CLI, CODEX_HOME=~/.codex), effort high, read-only detached checkout; tree clean before and after
- Author: claude:opus-5-5 (Orca worker)

## Slice P1

Verdict: REVISE  
Summary: **[Certain]** T26 sudah memakai baris `Re-review:` terbaru, tetapi syarat selesai QA masih mewajibkan semua baris cocok. T9 membuktikan urutan BR15 → BR16 → versi. Dokumentasi dialog lama masih menggeneralisasi kapan PATCH terkirim.

Findings:
- id: P1-R6-F1
  severity: medium
  rule: DE4, DD8, O7
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:49
  evidence: Syarat selesai QA masih berbunyi “every `Re-review:` line matched”, sedangkan T26 pada baris 104 hanya membandingkan baris terbaru per berkas. Setelah perubahan FE digabung, SHA pemindaian BE lama tetap berbeda dari SHA integrasi pada `apps/web/`. Menambah baris baru dapat meluluskan T26, tetapi syarat selesai QA tetap gagal jika dibaca sesuai tabel.
  fix: Ubah syarat selesai QA agar merujuk langsung ke hasil T26. Cocokkan hanya baris `Re-review:` terbaru per berkas bukti.

- id: P1-R6-F2
  severity: low
  rule: DE2, AB10, BR9
  path: docs/modules/purchase/po-cancel-allocation-unit/api.md:156
  evidence: Klaim bahwa PATCH terkirim jika semua entri positif terlalu luas. Pada input AC32, satu entri alokasi `0.10` dan nilai manual `0.20` membuat dialog lama menghitung `cancel_qty = 0.30000000000000004` (`cancel-dialog.tsx:123–127`). `PurchaseQuantitySchema` menolaknya karena hasil pembulatan dua desimal adalah `0.30` (`po.schema.ts:27–28`, `decimal.ts:3–4`). Parse lokal berjalan sebelum PATCH (`cancel-dialog.tsx:163–176`), sehingga tidak ada request. Klaim yang sama muncul di `flow.md:94` dan `README.md:178`.
  fix: Batasi klaim 422 BR16 pada body yang lolos parse lokal. Pertahankan contoh AC8 yang terkirim dan contoh AC7 (3) yang ditolak di browser.

Coverage: PLAN P1 pada `0a5737e898`. Saya memeriksa delta R6, seluruh slice R5 dan DE1–DE5, serta bagian D9 dari Recommendation R21–R25. Cakupan meliputi kontrak, migrasi dua fase dan pemulihan, kepemilikan dan dependensi, grup peluncuran L215, pemetaan BR/AC, cancel dan amend, detail PO, golden fixtures, N18, race R1–R4, penjagaan versi, batching, SQL berparameter, serta checkpoint keamanan dan CODE review. Perhitungan ulang RB1 menghasilkan sisa reservasi AC13–AC15 sebesar `0.17`, `0.10`, dan `0.08` kg.

Limitations: Review statis baca-saja. SHA dan base mengikuti input pengguna. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Tidak ada berkas yang diubah. SQL D9 final dan dump produksi belum tersedia untuk diperiksa.
## Slice P2

Verdict: REVISE
Summary: [Certain] T26 sudah membatasi pemeriksaan ke baris `Re-review:` terbaru, tetapi syarat hand-off QA masih mewajibkan semua baris cocok. AB10 juga masih menyebut bahwa dialog lama selalu mengirim entri alokasi, meski kasus entri nol berhenti sebelum PATCH.

Findings:
- id: P2-R6-F1
  severity: medium
  rule: O7, DD8, DE4
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:49
  evidence: Syarat selesai QA berbunyi “with every `Re-review:` line matched”. T26 pada baris 104 hanya membandingkan baris terbaru per berkas. Setelah trek FE digabung, SHA pada baris historis trek BE tetap berbeda dari SHA integrasi pada `apps/web`. Menambahkan bukti baru memenuhi T26 tanpa membuat baris historis itu cocok, sehingga syarat hand-off masih bisa menahan QA.
  fix: Ubah syarat selesai QA agar merujuk pada kecocokan baris `Re-review:` terbaru per berkas sesuai T26.

- id: P2-R6-F2
  severity: low
  rule: AB10, DE2
  path: docs/modules/purchase/po-cancel-allocation-unit/README.md:178
  evidence: AB10 menyebut “it always sends allocation entries”, lalu menyatakan bahwa entri nol menghentikan pengiriman. Pada AC7(3), sisa baris adalah `3 − 2,99 = 0,01 ROLL`. Dialog mengisi alokasi `min(0, 0,01) = 0` dan manual `0,01 − 0 = 0,01 ROLL`. Parser lokal menolak entri nol sebelum `cancel.mutate` (`cancel-dialog.tsx:163–176`), sehingga jumlah PATCH adalah nol.
  fix: Nyatakan bahwa dialog lama selalu mengisi entri alokasi pada form dan mengirim PATCH setelah body lolos parser lokal.

Coverage: Saya memeriksa delta ronde 6, semua slice ronde 5, DE1–DE5, dan pemindahan pekerjaan D9 dari Recommendation R21–R25. Pemeriksaan mencakup kontrak `@erp/shared`, shadcn, `apiFetch`, pengiriman ulang dengan versi yang sama, fixture rute dan dialog, tampilan hasil, mutasi N18, golden fixtures, rehearsal dan hitungan repair, QA, PRD, Ownership, ledger, serta roster dan urutan merge. T28 tetap mensyaratkan persetujuan pengguna sebelum pemeriksaan browser.

Limitations: Review statis dan baca-saja. Identitas commit dan base mengikuti input pengguna. Git, tes, gate, mutasi, browser, dan rehearsal tidak dijalankan. SQL final dan dump produksi belum tersedia untuk memverifikasi hasil deploy dan hitungan aktual.
## Dispositions (orchestrator, 2026-12-25)

DESIGN slice D1 APPROVED. PLAN slices P1 and P2: one medium (the same QA done-condition wording). D9 is now stable: the next
round is delta-only (user rule 2026-12-24: full reviews until stable). Every finding is ACCEPTED; the lows are fixed now.
Directions labels: DF1–DF2

Directions:
- DF1 QA done condition (P1-R6-F1, P2-R6-F1): the QA hand-off condition and every other "every `Re-review:` line matched" text say
  "the newest `Re-review:` line of each evidence file matches the integration head" (DE4, T26 line 104); older lines are history.
- DF2 Old-dialog send claims (D1-R6-F1, P1-R6-F2, P2-R6-F2): the old dialog sends a PATCH only when its local parse passes. It
  refuses in the browser (no PATCH) when an entry is 0 or when `cancel_qty` has more than two decimals after the float sum (AC32:
  0.10 + 0.20 = 0.30000000000000004, `cancel-dialog.tsx:123-127`, `po.schema.ts:27-28`). Rewrite AB10, the api.md note, and
  every "always sends" or "every positive entry sends a PATCH" claim with these two browser refusals; recompute AC32 and AC7(3)
  for an old tab from the code.
- PS Rerun the sweep.
