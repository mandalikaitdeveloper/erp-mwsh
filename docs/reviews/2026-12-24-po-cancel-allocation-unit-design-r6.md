# DESIGN review r6 — PO cancel allocation unit fix

- Reviewed SHA: 0a5737e898 (delta from e8a9f73a5d)
- Reviewer: codex:gpt-6.2-sol (CLI, CODEX_HOME=~/.codex), effort high, read-only detached checkout; tree clean before and after
- Author: claude:opus-5-5 (Orca worker)

## Slice D1

Verdict: APPROVED
Summary: [Certain] Perbaikan D1 dari ronde 5 sudah diterapkan untuk penolakan entri nol di dialog lama dan penggantian nama migrasi setelah deploy lokal. Satu temuan rendah tersisa pada penjelasan validasi dialog lama.

Findings:
- id: D1-R6-F1
  severity: low
  rule: DE2, BR16, AB10
  path: docs/modules/purchase/po-cancel-allocation-unit/api.md:156
  evidence: Dokumen menyatakan setiap body lama dengan entri alokasi positif akan mengirim PATCH dan menerima 422. Pada AC32, alokasi `0.10` dan manual `0.20` memberi `cancel_qty = 0.30000000000000004` di `cancel-dialog.tsx:123–127`. Parser menolaknya sebelum PATCH karena `po.schema.ts:27–28` membatasi kuantitas ke dua desimal. Klaim yang sama muncul di `flow.md:94` dan `README.md:178`. Contoh AC8 tetap benar karena `min(100, 2) = 2` dan `2 + 0 = 2`.
  fix: Nyatakan di ketiga dokumen bahwa body lama yang lolos validasi lokal mencapai pemeriksaan BR16. Pertahankan contoh AC8 untuk HTTP 422 dan AC7(3) untuk penolakan lokal.

Coverage: Saya memeriksa lima dokumen D1, BR1–BR16, AC1–AC36, AB1–AB10, Coverage, Clarifications, kedua catatan ronde 5, dan disposisi DE1–DE5 terhadap delta. Saya membandingkan aturan D9 dengan sumber Recommendation, menelusuri pembaca dan penulis kedua kolom, serta memeriksa presisi amend, urutan pemeriksaan marker dan versi, backfill, audit repair, dan urutan deploy mandiri di staging. Untuk pasangan `(cancelled_line_qty, cancelled_qty)`, tiga kasus r25 menyimpan `[(0.01, 0.03), (0, 0), (0, 0)]`, `[(0.01, 0.02), (0, 0), (0, 0)]`, dan `[(0.01, 0.01), (0, 0.01), (0, 0), (0, 0)]`. Sisa reservasinya masing-masing `0.17`, `0.10`, dan `0.08 kg`. Untuk baris `0.03 unit` pada rasio `10 kg/unit`, dengan alokasi `0.20` dan `0.10 kg` serta penerimaan `0.02 unit`, penutupan `0.01 unit` berada di bawah kapasitas alokasi pertama sebesar `0.02 unit`. Nilai tersimpan `[(0.01, 0.10), (0, 0)]`, pembatalan baris `0.01 unit`, dan sisa reservasi `0.20 kg`.

Limitations: Review statis atas checkout dan delta yang diberikan. SHA mengikuti input pengguna. Git, tes, gate, dan rehearsal tidak dijalankan. SQL D9 final dan dump produksi belum tersedia untuk memverifikasi deploy.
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
