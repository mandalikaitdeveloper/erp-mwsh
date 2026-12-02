# DESIGN review r6 — po-number-format

scope: fix-only

- Reviewed commit: `f86b5ff45` (delta `7d102abe7..f86b5ff45`)
- Stage: DESIGN, round 6, fix-only after the review cap of 5 (`orchestrator/references/review-loop.md` step 7; previous: [r5](2026-12-01-po-number-format-design-r5.md))
- Reviewer: Codex CLI 0.172.0 through Orca 1.4.283 (`worker-start`, detached review worktree `po-number-format-review`), model `gpt-6.2-sol`, effort `high`
- Author: Claude Code, `claude-opus-5-5`
- Orca: run `run_58e7ed838c7f`, task `task_525757dfeab1`, dispatch `ctx_5c002d0e09d9`, message `msg_bb033a7e8cd8`
- `git status --short` in the feature worktree and in the review worktree: empty before and after the review

## Reviewer reply (verbatim)

```text
Verdict: APPROVED
Summary: [Certain] Ketujuh temuan putaran 5 ditutup pada commit f86b5ff45. Satu temuan rendah tersisa pada penjelasan hasil setelah muat ulang. Deskripsi tersebut perlu membedakan data PO saat ini dari hasil percobaan sebelumnya.

Findings:
- id: R6-F1
  severity: low
  rule: FS12
  path: docs/modules/purchase/po-number-format/flow.md:160
  evidence: Paragraf ini menjanjikan detail setelah muat ulang menunjukkan hasil percobaan dan kiriman baru dengan versi lama selalu mendapat 409 stale. Amend dapat tersimpan dengan respons hilang, lalu amend berikutnya dapat mengganti tanggal atau nomor sebelum detail dimuat ulang (flow.md:69–85). Submit yang sudah menerbitkan PO juga memicu invalidStatus saat dikirim dengan kunci baru karena status diperiksa sebelum versi (approval.service.ts:131–140).
  fix: Nyatakan bahwa muat ulang menampilkan data PO terkini. Jelaskan bahwa kiriman baru dengan versi lama tidak dapat mengulang penulisan yang sudah berhasil dan dapat ditolak oleh pemeriksaan status lebih dahulu.

Round 5 check:
R5-F1: fixed — AC71 memakai scope=all dan pembaca tiga kategori. po-list-tabs.ts:22,39 memetakan tab dan kuerinya ke all. AC71 meminta tes pemetaan URL dan urutan layanan.
R5-F2: rejection holds — auth.store.ts:96–107 membatasi refetch /me biasa ke features. Bootstrap memakai replaceUser: true (auth.shell.ts:98–105). Tracking me-refetch detail (tracking-detail.tsx:229), dan ADR 0015 §8 mengakhiri percobaan saat muat ulang. AC73 serta flow.md:156–160 menutup bagian yang diterima dengan aksi “Muat Ulang Halaman”.
R5-F3: fixed — api.md:13 meletakkan order sebelum replay dan publish saat approval off pada percobaan baru, sesuai approval.service.ts:131–147.
R5-F4: fixed — flow.md:174–175 menetapkan Alert untuk approve dan mempertahankan checklist submit. approve-dialog.tsx:64–67,148 memperlihatkan pesan umum. submit-dialog.tsx:91–97 membaca rincian item yang belum lengkap.
R5-F5: fixed — data.md:128–134 menonaktifkan delete guard dan series guard ketika tes mengulang backfill dalam transaksi. Backfill memasukkan ulang setiap PO bernomor (migration.sql:36–41). Rollback pada migration test:104–105 memulihkan kedua guard.
R5-F6: fixed — AC57–AC58 menetapkan tanggal, baris sequence yang belum ada, dan nilai 001 yang bebas untuk kedua seri (README.md:353–354).
R5-F7: fixed — baris penolakan kiriman pertama berada di tabel Recovery sebelum paragraf capability check (flow.md:144–153).

Coverage: Delta 7d102abe7..f86b5ff45 pada README.md, api.md, data.md, flow.md, dan ui.md. Disposisi R5-F1–R5-F7 serta bagian terkait pada pemetaan tab, auth store dan bootstrap, tracking, ADR 0015 §8, layanan submit, dialog approve dan submit, tes migrasi, dan SQL backfill.
Limitations: Review baca-saja pada delta dan rujukannya. Tes dan gate berada di luar lingkup, sehingga perilaku runtime belum diuji.
```

## Dispositions (author, `claude:claude-opus-5-5`)

The verdict is `APPROVED` on `f86b5ff45`; the DESIGN loop is closed. No high or medium finding is open.

| ID | Severity | Disposition | Evidence and fix |
|---|---|---|---|
| R6-F1 | low | Accepted | The paragraph of `flow.md` → "Lost answer in the PO detail" promised too much. Fix with the plan commit (a low finding starts no round): a reload shows the current PO data, not the result of one attempt; a new send with an old version cannot repeat a write that succeeded, and the status check may reject it first (`approval.service.ts:131-140`). The PLAN review covers the module docs at its commit |
