# CODE review — QC count and tracking, changes 2 and 3, web half

- Base `f4f4d6b29`, reviewed HEAD `e7822b50e` (later commits up to `79de50ab7` change only docs).
- Builder of the web half: Codex `gpt-6-luna` high. Reviewer: Claude Opus high, `claude -p --tools Read,Grep,Glob` (different family). The AGY attempt (round 2) returned 429 before a verdict.
- Verdict: REVISE (1 medium, 7 low). All accepted; the fixes go to Claude Sonnet (user roster change, 2026-11-23), and the fix delta goes to Codex `gpt-6-luna` high for review.
  - F1 (medium, testing policy, FD10): `useIncomingCorrectCount` (`apps/web/src/features/qc/incoming/use.incoming.ts:106`) has no hook test for its session idempotency key and invalidation.
  - F2 (low): after a successful Koreksi Hitung the dialog shows "Hitung sumber tidak tersedia atau sudah dikoreksi." until it closes.
  - F3 (low, DS-W): the correction dialog shows the many-lot root message "Pilih Sesuai atau Ada Selisih pada minimal satu lot".
  - F4 (low, FF06): a 422 detail at top-level `reason` does not land on "Alasan koreksi".
  - F5 (low, a11y, BR14): the over-receipt reason field is not marked `required` when shown (count and correction dialogs).
  - F6 (low): unreachable COUNT branch in `incoming-detail.tsx:236`; duplicate labels in `incoming-lots.tsx:682`, `:700`.
  - F7 (low): stale "Sisa Kirim" comment in `tracking-shipment-sheet.tsx:50`.
  - F8 (low, DRY): `useIncomingCorrect` and `useIncomingCorrectCount` differ only in the fingerprint.
- Raw reply: `/tmp/qc-count-decision-ux/c23-fe-out.txt`.
- Review history: [round 1](2026-11-23-qc-count-decision-ux-change23-code-branch-r1.md), [round 2](2026-11-23-qc-count-decision-ux-change23-code-branch-r2.md).
