# CODE review r1 — purchase transaction control, fe-revision track

- Reviewed commit: `c253fbc141` (diff `9b05ef0511..c253fbc141`, 44 files)
- Reviewer: codex `gpt-6-luna`, effort high, read-only cli, detached review worktree `/tmp/purchase-revision/PU3/rv-fe-rev`; every log covers every diff line (read audit)
- Author: claude-sonnet-5-5 workers (T54–T59), orchestrated by claude-opus-5-5
- Slices: c4-s1 (BLOCKED: the reader did not finish the required reading; rerun as c4b-s1a, c4b-s1b), c4-s2, c4-s3, c4-s4
- Verdict: REVISE (c4-s4-F1 medium; c4b-s1b-F1 low)

## c4-s1

Verdict: BLOCKED  
Summary: [Certain] Saya belum dapat memastikan review lengkap sesuai cakupan wajib. Saya tidak menetapkan temuan karena bukti yang diperlukan belum seluruhnya diperiksa.

Findings:
- Tidak ada temuan yang dapat dilaporkan dengan bukti lengkap.

Coverage: Membaca diff `/tmp/purchase-revision/PU3/review/c4-s1.diff` melalui `sed` untuk rentang 1–200, 201–400, 401–600, 601–800, 801–1000, dan 1001–1198; membaca `.agents/prompt-review.md`, indeks aturan frontend, serta bagian awal `docs/DESIGN.md`.  
Limitations: Belum memeriksa penuh berkas yang disentuh, dokumen modul purchase, task T54–T56 beserta catatannya, kontrak `@erp/shared`, seluruh checklist code/security review, dan laporan OWASP. Karena cakupan wajib itu belum selesai, verdict tidak dapat APPROVED.

## c4b-s1a

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan medium atau high pada fokus T55 dan T56. Perilaku split, mode revisi menunggu, hasil/toast revisi, dan pengajuan pembatalan selaras dengan aturan dan kriteria yang diperiksa.

Findings:
- Tidak ada.

Coverage: Membaca seluruh diff `/tmp/purchase-revision/PU3/review/c4b-s1a.diff`, rentang 1–200, 201–400, 401–600, dan 601–785. Membaca `AGENTS.md` (skim), `.agents/prompt-review.md`, katalog frontend `rules.md`, checklist `frontend-code-review/SKILL.md` dan `frontend-security-review/SKILL.md`, serta `docs/DESIGN.md`. Membaca baris plan T55 dan T56 penuh; memeriksa bagian UI U8, U9, U20, mode menunggu, dan Batalkan Sisa; aturan BR21, BR23, BR24, BR28; AC27–AC29, AC32–AC34, AC38–AC40; serta bagian kontrak tentang payload split, `revision_outcome`, dan `PO_REVISION_PENDING`. Memeriksa file yang berubah dalam diff untuk drawer amend, state dan payload amend, baris harga, termin, blok split A/B, dan dialog pembatalan.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak menilai rute/backend yang tidak ada pada branch ini; penilaian dibatasi pada fokus slice frontend yang diminta.

## c4b-s1b

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice ini. Ada satu temuan low: schema form split tidak menolak `item_slug` duplikat seperti kontrak bersama.

Findings:
- id: c4b-s1b-F1
  severity: low
  rule: FF02
  path: apps/web/src/features/purchase/po/revision/amend-split-ab-form.schema.ts:23
  evidence: `split_lines` hanya menerapkan batas jumlah baris. Dua baris dengan `item_slug` sama lolos validasi form dan converter, tetapi `RequestPurchaseOrderAmendBaseSchema` menolak duplikasi melalui `uniqueBy` pada `packages/shared/src/purchase/po/amend/amend.schema.ts:79-80`. Akibatnya input lolos UI lalu ditolak kontrak saat dikirim.
  fix: Tambahkan validasi unik `item_slug` pada `split_lines` form agar duplikasi ditampilkan sebagai kesalahan form sebelum request.

Coverage: AGENTS.md (skim); `.agents/prompt-review.md`; diff penuh `/tmp/purchase-revision/PU3/review/c4b-s1b.diff` dibaca dengan rentang 1–200, 201–400, dan 401–413; task plan T54 dan T55 dibaca penuh; `revision.service.ts`, `revision.queries.ts`, `use.revision.ts`, `po-amend-calc.ts`, `po-amend-payload.ts`, dan `amend-split-ab-form.schema.ts`; aturan frontend FQ01, FQ03, FQ07, FQ08, FS10, FS12, FA02, FD02, FD05, FF02, serta checklist frontend security dan layanan unggah; kontrak amend dan revision terkait; bagian relevan README, `api.md`, `ui.md`, `data.md`, `flow.md`, dan `docs/DESIGN.md`.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa UI T55 dan berkas di luar fokus slice ini. Backend routes tidak tersedia pada branch ini; service diperiksa terhadap kontrak `@erp/shared` dan dokumentasi modul.

## c4-s2

Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan high atau medium pada slice ini. Komponen sesuai fokus T57–T58; pemeriksaan tidak mencakup integrasi backend karena routes BE tidak ada di branch ini.

Findings:
- Tidak ada.

Coverage: AGENTS.md (skim); `.agents/prompt-review.md`; diff `/tmp/purchase-revision/PU3/review/c4-s2.diff` dibaca seluruhnya dalam rentang 1–200, 201–400, 401–600, 601–800, 801–1000, dan 1001–1065. Membaca penuh baris plan T57, T58, dan T59; docs modul `README.md`, `ui.md`, `api.md`, `data.md`, dan `flow.md` untuk aturan revisi terkait. Memeriksa rule catalog frontend, checklist `frontend-code-review` dan `frontend-security-review`, serta `docs/DESIGN.md`. Meninjau file komponen yang diubah, kontrak shared revisi/PO yang dirujuk, dan security evidence file. Cek fokus: banner, section, compare panel dan cetak usulan; dialog approve/return/withdraw; pemetaan kegagalan; idempotency, kondisi balapan, N+1, serta gating UI `viewer_can_decide`, `viewer_can_withdraw`, dan act-as.

Limitations: Routes backend tidak tersedia pada branch ini, jadi otoritas izin, separation of duties, validasi upload, serta perilaku transaksi tidak diverifikasi langsung. Tes dan gate tidak dijalankan sesuai instruksi.

## c4-s3

Verdict: APPROVED  
Summary: **[Certain]** T55 dan T56 punya tes untuk perilaku yang dicakup slice, termasuk isi payload, penolakan input, respons, toast, dan pengiriman ulang dengan key yang sama. Tidak ada temuan terbuka pada cakupan ini.

Findings:
- Tidak ada.

Coverage: AGENTS.md (skim); `.agents/prompt-review.md`; diff penuh, dibaca dengan `sed` pada rentang 1–200, 201–400, 401–600, 601–800, dan 801–914; file tes yang disentuh diff; baris plan T55 dan T56; docs modul purchase transaction control yang diperiksa untuk konteks aturan. Memeriksa cakupan tes T55/T56, payload split, hasil amend/cancel, key saat retry, dan skenario stale version yang disentuh tes.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Safemode membatasi audit keamanan operasional, jadi checklist keamanan dan OWASP tidak saya jalankan; backend route tidak tersedia pada branch ini.

## c4-s4

Verdict: REVISE  
Summary: **[Certain]** T54 covers the outcome-layer paths, but its UI tests do not prove the required lost-answer hand-off from a dialog to the page that stays mounted. The other reviewed T54, T57, and T58 test coverage has no finding.

Findings:
- id: c4-s4-F1
  severity: medium
  rule: FQ08
  path: apps/web/src/test/purchase/po/revision/use.revision.test.tsx:101
  evidence: The hook tests cover rejection, lost answer and resend, rejected resend, identity change, and refresh failure. The dialog tests cover successful submits and confirmed refusals, but none simulate a lost answer through a dialog and verify that its uncertain UI stays read-only and “Kirim Ulang” resends the same payload and key. FQ08 requires that UI hand-off test for each write hook.
  fix: Add UI coverage for the uncertain hand-off, including disabled editing, “Kirim Ulang”, and reuse of the same key and payload.

Coverage: Read `AGENTS.md` (skim), `.agents/prompt-review.md`, the frontend rule catalog, and the frontend code-review and security-review skills. Read diff ranges 1–200, 201–400, 401–600, 601–800, 801–1000, and 1001–1172 in full. Read plan rows T54, T57, and T58 individually; read the transaction-control module docs (`README.md`, `ui.md`, `api.md`, `data.md`, `flow.md`); reviewed the revision hook, approve dialog, and shared enum references. Checked test coverage for T54, T57, T58, FQ07, FQ08, and FD05.

Limitations: Tests and gates were not run, as instructed. Backend routes are absent from this branch; no route-side verification was attempted.

## Dispositions

- c4-s4-F1 (medium, FQ08): accepted; fixed in `43016ab4f3`.
- c4b-s1b-F1 (low, FF02): accepted; fixed in `3f2d7000ad`.
- c4-s1: BLOCKED is not a verdict on the code; the rerun slices c4b-s1a and c4b-s1b cover its files: APPROVED.
