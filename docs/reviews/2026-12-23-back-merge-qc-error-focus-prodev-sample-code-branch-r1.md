# CODE review r1 — back-merge QC error focus and Prodev sample removal

Reviewed commit: `d7af2d5209` (diff `3fd981070a..d7af2d5209`)
Reviewer: Codex CLI through Orca workers, model gpt-6-luna, effort medium, 5 parallel slices (user roster at the Plan stop, 2026-12-23)
Review worktree: detached at `d7af2d5209`
Result: APPROVED (all 5 slices; S3 after the rejection of S3-F1 in round 2)

| Slice | Files | Verdict |
|---|---|---|
| S1 | focus hook, receive dialog, arrival files, attachment preview, qc-ui | APPROVED |
| S2 | issue, issue return, penyerahan receive and reverse dialogs | APPROVED |
| S3 | final samples, final form schema, their tests, final-decision docs | REVISE (r1) → APPROVED (r2) |
| S4 | receive-focus test (port), issue and penyerahan tests | APPROVED |
| S5 | feature-plan skill, lessons, plan mini, security evidence | APPROVED |

### Slice S1 (ctx_0e194ce5e884)

Verdict: APPROVED
Summary: [Certain] Saya memeriksa kelima berkas pada commit d7af2d5209, hunks diff, plan staging, aturan frontend, DS-O04/DS-M07, serta pelajaran L646 dan L647. Port staging memakai nama delivery_note dan jalur items secara konsisten pada slice ini; tidak ada temuan high atau medium yang didukung bukti.

Findings: none

Coverage: use.focus-first-error.ts; incoming-receive-dialog.tsx; arrival-files.tsx; attachment-preview-dialog.tsx; qc-ui.tsx; plan dan rujukan yang diwajibkan.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi; hasil verifikasi yang disediakan penulis tidak dijalankan ulang.

### Slice S2 (ctx_488207ba25b9)

Verdict: APPROVED
Summary: [Certain] Empat dialog staging yang ditugaskan memakai hook fokus dan mempertahankan pemetaan field staging. Tidak ada temuan high atau medium yang didukung bukti.

Findings: none

Coverage: apps/web/src/features/qc/issue/components/issue-dialog.tsx, issue-return-dialog.tsx, penyerahan/components/receive-dialog.tsx, reverse-dialog.tsx; perubahan diff, use.focus-first-error, plan mini.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi; file docs/DESIGN.md, aturan frontend, dan testing policy tidak sempat diperiksa penuh.

Author note: the limitation is accepted. The four dialog diffs are byte-equal to the `main` diff of #1069 (author check: `git diff 3fd981070a...0369fc96a9 -- apps` against `git diff 3fd981070a 689b5b824c -- apps`), which `main` reviewed against those rules in `docs/reviews/2026-12-22-qc-error-focus-code-r1.md` to r3.

### Slice S3 (ctx_b2a004ac5530), round 1

Verdict: REVISE
Finding S3-F1: docs/modules/qc/final-decision/ui.md:282 retains AC16 wording that explicitly requires a Prodev line, while the same changed UI removes the dedicated Prodev line and only offers OTHER/SAMPLING; this conflicts with the new behavior. Update AC16 and dependent AC18 examples to use a manually added OTHER sample with typed recipient, matching the UI test.
Limitations: I did not run tests or gates as instructed.

Disposition S3-F1: rejected. `ui.md:282` is the Tindak Lanjut Hold row, and `ui.md` has no Prodev text. AC16 (`README.md:380`) reads "an added line for Prodev of 10", which is the new BR16 behavior (`README.md:282`: "A sample for Prodev is an added line with a typed recipient"). AC18 (`README.md:382`) only refers to AC16. Main's plan `docs/plans/2026-12-22-qc-remove-prodev-sample.md` keeps AC16 on purpose. The evidence went to the reviewer for round 2.

### Slice S4 (ctx_a02928472de8, format follow-up ctx_4363599f46da)

The first reply had no Verdict line; the follow-up restated it in the required format.

Verdict: APPROVED
Summary: Tidak ada temuan terbuka berseverity tinggi atau sedang pada slice ini. Test yang ditambahkan memeriksa target fokus untuk penolakan form dan server.

Findings: none

Coverage: `incoming-receive-focus.test.tsx`, `issue-dialog.test.tsx`, `issue-return.test.tsx`, `penyerahan-actions.test.tsx`, `penyerahan-receive.test.tsx`; fixture `wireIncoming` dan `wireItemFields`; hook `use.focus-first-error.ts`; diff port terhadap `main`; aturan frontend, desain DS-O04 dan DS-M07, kebijakan testing, dan plan.
Limitations: Gate dan test tidak dijalankan sesuai instruksi review.

### Slice S5 (ctx_80caa17d9d99)

Verdict: APPROVED
Summary: [Certain] Saya meninjau seluruh slice yang ditugaskan pada commit d7af2d5209. Tidak ada temuan medium atau high; teks L456 tetap tercakup melalui aturan di feature-plan dan indeks L456.

Findings: none

Coverage: .agents/skills/feature-plan/SKILL.md Plan mini step 2; docs/lessons/README.md hunks L456/L646/L647; lessons L646 dan L647; keseluruhan plan beserta ledger; seluruh security evidence; referensi frontend-design step 6, lessons script format, plan-mini template, testing-policy, dan DESIGN.md DS-O04/DS-M07 Known Deviations.
Limitations: Tidak membaca file aplikasi atau menjalankan tests/gates, sesuai batasan slice dan instruksi review.

### Slice S3, round 2 (ctx_29f462fd3331)

Verdict: APPROVED
Summary: [Certain] The rejected finding is invalid because it cited ui.md:282, which is a Tindak Lanjut Hold row and contains no Prodev text; ui.md has no Prodev reference. AC16 at README.md:380 intentionally retains its numbers and describes Prodev as an added line with a typed recipient, matching BR16 at README.md:282 and the main plan Design. No defect remains in the evidence raised; nothing is left for this finding.

## Candidate lessons

None new. The S3-F1 wrong line citation and the S4 missing Verdict line are reviewer output errors; the author checked each against the files before the disposition.
