# CODE review r1 — purchase transaction control, be-revision track

- Reviewed commit: `a658a18184` (diff `8bed03f2a6..a658a18184`, T31–T36)
- Reviewer: codex `gpt-6-luna`, effort high, read-only cli; 10 slices of 348–864 diff lines; the read audit shows every range read
- Verdict: REVISE (r1-s8); open high: 0; medium: 1, fixed (r2)

## r1-s1

Verdict: APPROVED  
Summary: [Certain] I found no high or medium findings in the reviewed slice. The amendment classification, replay handling, revision snapshots, and `statusSlug` change match the reviewed rules and plan.

Findings:
- None.

Coverage: Read `AGENTS.md` (skim), `.agents/prompt-review.md`, all diff ranges `1–200`, `201–400`, `401–600`, and `601–764`, and plan rows T31–T36. Checked the transaction-control README, UI, API, data, and flow docs; backend rules and code/security review checklists; amendment service, helper, and shared classification/snapshot code; contract files named in the prompt; and OWASP coverage. Checked approval classification, immediate and pending outcomes, snapshots, replay scope, transaction ownership, `statusSlug`, idempotency, races, and N+1.

Limitations: Tests and gates were not run, as instructed. `bun run team:whoami` could not verify team mode because `origin/staging` was unreachable; this read-only review proceeded using the supplied scope and files.

## r1-s2

Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan medium atau high pada fokus amend request, klasifikasi field approval, race lock, dan amend sweep. Seluruh diff slice sudah dibaca.

Findings:
- none

Coverage: AGENTS.md (skim); `.agents/prompt-review.md`; rule catalogs backend dan frontend; checklist backend code review, security review, dan integrity; `docs/modules/purchase/transaction-control/` (termasuk bagian Revision classification di `api.md`); task row T31 dan ledger T31 di `docs/plans/2026-12-29-purchase-transaction-control.md`; diff lengkap `/tmp/purchase-revision/PU3/review/r1-s2.diff`, baris 1–200, 201–400, 401–600, 601–800, 801–864; seluruh berkas yang disentuh diff; `amendNowForTest`, klasifikasi revisi, dan lock helper terkait. Fokus mencakup kasus tiap field approval group, replay, held-lock races, serta makna tes amend sweep.

Limitations: **[Certain]** Tes dan gate tidak dijalankan sesuai instruksi. Tidak memakai Git.

## r1-s3

Verdict: APPROVED  
Summary: Tidak ada temuan high atau medium pada slice ini. Approve menjalankan ulang amend atau cancel di dalam transaksi; pemeriksaan status, replay, dan izin keputusan sesuai aturan yang saya periksa.

Findings:
- None.

Coverage: Membaca seluruh diff `/tmp/purchase-revision/PU3/review/r1-s3.diff`, rentang 1–200, 201–400, 401–600, dan 601–634; membaca `AGENTS.md` dan `.agents/prompt-review.md`; memeriksa baris plan T32–T36 serta catatan ledger T32; memeriksa konteks `purchase-order-revision.shared.ts` dan README, flow, API, data, serta UI module docs untuk aturan yang relevan; meninjau katalog backend dan checklist review/security yang tersedia. Fokus: amend approve dan newer-wins, cancel remainder, return, withdraw, dokumen bertanda tangan, replay, fixture, serta race D14 di `po.number-locks.test.ts`.  
Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Tidak memeriksa perilaku runtime atau bukti tes worker secara independen.

## r1-s4

Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan high atau medium pada slice r1-s4. Tes mencakup keputusan revisi, pemisahan tugas, replay, konflik, dan race dengan lock tertahan.

Findings:
- Tidak ada.

Coverage: Diff dibaca seluruhnya: baris 1–200, 201–400, dan 401–562. Diperiksa penuh task T32 dan catatan ledger T32; kedua file tes pada diff; `AGENTS.md` dan `.agents/prompt-review.md`; README, UI, API, data, dan flow modul; katalog backend, checklist code review dan security review, serta seluruh `owasp.md`. Pemeriksaan fokus: BR21–BR23, BR27, BR29; AC7, AC28, AC30–AC32, AC40–AC43, AB1, AB7; SoD, replay, konflik, dan held-lock. `statusSlug` pada helper lock basis diperiksa sebagai konteks.

### Coverage (owasp.md)
- Idempotency: not found — tes replay, konflik, dan efek tunggal untuk approve serta withdraw.
- Race conditions: not found — tes held-lock untuk receipt versus approve, approve versus withdraw, dan dua approve.
- N+1: n/a — diff hanya menambah tes; tidak ada query produksi atau list endpoint baru.
- A01 Access control / API1 / API5 / API7: not found — tes requester, creator, permission, act-as, dan revision milik PO lain; tidak ada URL fetch baru.
- A02 Misconfiguration / API8: n/a — tidak mengubah konfigurasi.
- A03 Supply chain: n/a — tidak mengubah dependensi.
- A04 Cryptography: n/a — tidak mengubah autentikasi atau kriptografi.
- A05 Injection: not found — SQL tes memakai tagged template; tidak ada input SQL dinamis.
- A06 Insecure design / API6: not found — tes SoD, guard terkini, cancel room, serta replay.
- A07 Authentication / API2: n/a — tidak mengubah autentikasi.
- A08 Data integrity: not found — tes status, versi, history, dokumen, dan write tunggal pada race.
- A09 Logging and alerting: not found — tes memastikan aktivitas approve/withdraw dan tidak ada log saat guard gagal.
- A10 Exceptional conditions: not found — tes refusal 403, 404, 409, 422, serta pembersihan objek pada guard gagal.
- API3 Object properties: n/a — tidak mengubah schema atau pemetaan response.
- API4 Resource consumption: n/a — tidak menambah endpoint atau input produksi.
- API9 Inventory: n/a — tidak menambah route.
- API10 Third-party APIs: n/a — tidak menambah integrasi pihak ketiga.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi review; bukti verifikasi berasal dari laporan worker, bukan eksekusi ulang.

## r1-s5

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice r1-s5. Split request, movable quantity, pembagian biaya, terms PO B, dan penguncian nomor sesuai bukti yang diperiksa.

Findings:
- Tidak ada.

Coverage: AGENTS.md (skim); `.agents/prompt-review.md`; diff lengkap, rentang 1–200, 201–400, 401–614; seluruh empat file yang berubah; seluruh file docs `docs/modules/purchase/transaction-control/` (README.md, ui.md, api.md, data.md, flow.md); baris plan T33 dan T34; `revision.classify.shared.ts`, `revision.service.ts`, dan schema split yang dirujuk; backend rules, code-review, security-review, auth, serta `owasp.md`. Checked integrity: idempotency—key terlihat pada request test dan service context; race—request dijalankan dalam amend transaction setelah lock/version gates, approve lock behavior berada di basis yang disebut user; N+1—query shipment dikelompokkan dan detail menerima coverage rows. OWASP: A01/API1/API5/API7 not found pada endpoint yang diperiksa; A02 n/a; A03 n/a; A04 n/a; A05 not found pada tagged SQL; A06/API6 not found pada validasi request dan abuse cases yang dicakup; A07/API2 n/a; A08 not found pada jalur request yang tidak mengubah PO; A09 not found pada activity/change row yang diuji; A10 not found pada error bisnis yang diperiksa; API3 not found pada validasi schema dan nilai server-side; API4 not found pada batas array schema serta query agregat; API9 n/a; API10 n/a.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Review mengikuti scope slice; bukti eksekusi tes berasal dari worker dan tidak diverifikasi di sini.

## r1-s6

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice r1-s6. Pemeriksaan mencakup penomoran keluarga PO, guard seri, pemindahan alokasi, dan penguncian ulang saat approve split.

Findings:
- Tidak ada.

Coverage: AGENTS.md (skim); `.agents/prompt-review.md`; seluruh diff `/tmp/purchase-revision/PU3/review/r1-s6.diff`, baris 1–200, 201–400, 401–600, dan 601–631; `.agents/skills/backend-dev-flow/references/rules.md`; `.agents/skills/backend-code-review/SKILL.md`; `.agents/skills/backend-security-review/SKILL.md`; `docs/modules/purchase/transaction-control/README.md`, `flow.md`, dan `data.md`; baris tugas `T34` penuh dalam `docs/plans/2026-12-29-purchase-transaction-control.md`; `revision.service.ts` pada jalur approve split. Memeriksa D19, langkah family lock, pemilihan huruf berikutnya, guard seri, pembuatan PO B, alokasi, charge, terms, dokumen, history, serta race dan series-guard tests.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa bukti hasil gate dari worker. Diff slice tidak memuat perubahan frontend atau contract, jadi aturan frontend, `docs/DESIGN.md`, serta schema dan enum shared tidak diterapkan pada perubahan slice ini.

## r1-s7

Verdict: APPROVED  
Summary: [Certain] Saya tidak menemukan cacat tingkat tinggi atau sedang pada slice ini. Pemeriksaan mencakup seluruh diff dan perubahan test untuk T34 serta sweep PO.

Findings:
- Tidak ada.

Coverage: Diff `/tmp/purchase-revision/PU3/review/r1-s7.diff`, rentang 1–200, 201–400, 401–600, dan 601–684; seluruh file yang berubah dalam diff; AGENTS.md; `.agents/prompt-review.md`; backend rule catalog dan checklist review/security; `docs/modules/purchase/transaction-control/` (README.md, ui.md, api.md, data.md, flow.md); baris plan T34, T35, dan T36; helper `purchase-order-revision.shared.ts`, termasuk pemeriksaan `statusSlug`; fixture `revision.ts`; pemeriksaan idempotency, race, N+1, dan data stale pada lingkup slice.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Saya tidak memverifikasi klaim eksekusi dari laporan worker.

## r1-s8

Verdict: REVISE  
Summary: **[Certain]** Pembacaan revisi biasa dan daftar sesuai kontrak. Namun, detail split yang sudah diterapkan dapat menampilkan kalkulasi PO B yang salah karena snapshot tidak memuat kategori biaya.

Findings:
- id: r1-s8-F1
  severity: medium
  rule: D07
  path: apps/api/src/modules/application/purchase/po/revision/revision.compare.shared.ts:77
  evidence: `viewOfSnapshot` tidak menyalin kategori biaya ke `ViewCharge`. Pada pembacaan split `APPLIED`, `revision.read.shared.ts:160-168` mengirim `snapshots.before` ke `planSplitProposal`; fungsi itu memakai `DEFAULT_CATEGORY` di `revision.proposed.shared.ts:188`. Skenario: biaya bertipe `DISCOUNT` atau `INPUT_VAT` di PO A masuk snapshot, lalu detail revisi split dibaca. Kalkulasi totals untuk PO B memperlakukan biaya itu sebagai `LANDED_COST`, sehingga `proposed_b` bisa berbeda dari hasil split yang sebenarnya.
  fix: Simpan kategori biaya dalam snapshot dan pulihkan ke `ViewCharge`, atau muat kategori historis yang sesuai sebelum menghitung proposal split dari snapshot.

Coverage: Dibaca penuh: `/tmp/purchase-revision/PU3/review/r1-s8.diff` baris 1–200, 201–400, 401–600, dan 601–626; `AGENTS.md` (skim); `.agents/prompt-review.md`; `docs/modules/purchase/transaction-control/README.md`, `ui.md`, `api.md`, `data.md`, `flow.md`; plan rows T35 dan T36; katalog backend rules; checklist `backend-code-review` dan `backend-security-review`; `revision.compare.shared.ts`, `revision.proposed.shared.ts`, `revision.read.shared.ts`, `revision.snapshot.shared.ts`, `split-ab.charges.shared.ts`, dan kalkulasi biaya di `purchase-order.shared.ts`. Memeriksa fokus compare builder, proposed state, reads list/detail, D09, nama, close reason, child PO, serta kategori biaya dan dampaknya pada totals.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memverifikasi OWASP secara lengkap atau eksekusi database; review terbatas pada diff dan konteks yang dibaca.

## r1-s9

Verdict: APPROVED  
Summary: [Certain] Tidak ditemukan temuan high atau medium pada scope `r1-s9`. Urutan route, permission, validasi multipart, logging, dan skenario route yang diwajibkan sesuai bukti yang diperiksa.

Findings:
- Tidak ada.

Coverage: Membaca diff lengkap pada rentang 1–200, 201–400, dan 401–533. Membaca penuh baris plan T36; `revision.controller.ts`, `revision.route.ts`, `revision.schema.ts`, `revision.routes.test.ts`, `amend.route.ts`, `po.route.ts`, `signed-document.upload.shared.ts`, dan `packages/shared/src/purchase/po/revision/revision.schema.ts`. Memeriksa `AGENTS.md`, `.agents/prompt-review.md`, aturan backend API, arsitektur, data, security, testing, serta skill backend code-review dan security-review. Memeriksa README, `api.md`, `data.md`, `flow.md`, dan `ui.md` modul transaction-control untuk aturan terkait.  
Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Review hanya mencakup slice dan fokus yang diminta; laporan tes worker tidak tersedia untuk pemeriksaan independen.

## r1-s10

Verdict: APPROVED  
Summary: [Certain] Tidak ada finding high atau medium pada slice ini. Test mencakup compare revision, hasil usulan tanpa write, split read, akses, serta pertumbuhan jumlah query.

Findings:
- None.

Coverage: Diff dibaca penuh: baris 1–200 dan 201–348. Dibaca `AGENTS.md` (skim), `.agents/prompt-review.md`, test baru `apps/api/src/test/purchase/po/revision/revision.read.test.ts`, implementasi `revision.read.shared.ts`, helper split dan snapshot terkait, aturan backend code review dan security review, serta bagian relevan dari docs transaction-control. Dibaca penuh baris plan T35 dan T36; diperiksa `statusSlug` pada jalur approve T34.

Limitations: Tidak menjalankan test atau gate sesuai instruksi. Tidak memeriksa output gate atau security evidence worker.

## Dispositions

- r1-s8-F1 (medium): accepted. Fixed in `f7760ca230`: the snapshot keeps `category_id`, `treatment`, and `billed_by` per charge; `viewOfSnapshot` throws when a category is missing; `DEFAULT_CATEGORY` is removed.
