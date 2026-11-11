# Review: po-discount — CODE branch r4 (slice C only)

- Reviewed commit: `63918069662c75c58701787e2d6bbc582f1bab96`. Its code equals `746aeef6`: the commits after `746aeef6` add only
  review records and ledger rows (`git diff 746aeef6..63918069 -- apps packages` is empty).
- Scope: slice C (frontend production code, 20 files). Slices A, B, and D are `APPROVED` at this code in round 3
  (`docs/reviews/2026-11-10-po-discount-code-branch-r3.md`).
- Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort `medium`, read-only, new session
- Branch verdict after this round: APPROVED (A, B, D in r3; C in r4). No high or medium finding is open.

## Reviewer reply — slice C

Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan high atau medium yang terbuka. Bukti RED menutup C-F1: ketiga kelompok menunjukkan tes gagal dengan nilai harapan dan hasil aktual. Saya mencatat satu temuan low untuk komponen ringkasan yang tidak digunakan.

Findings:
- id: F1
  severity: low
  rule: -
  path: apps/web/src/features/purchase/po/components/po-charge-scope-summary.tsx:8
  evidence: `rg` hanya menemukan definisi `PoChargeScopeSummary` di file ini. Perubahan diskon pada komponen tersebut tidak pernah tampil.
  fix: Hindari menambah perilaku pada komponen yang tidak digunakan; hapus perubahan ini atau gunakan komponen tersebut pada layar yang dimaksud.

Coverage: Membaca seluruh diff slice C (745 baris), AGENTS.md, CLAUDE.md, product context, dokumen modul, plan, disposisi review r3, dan bukti RED. Membuka file frontend yang berubah dan membandingkan preview dengan formula server untuk BR2–BR8, termasuk cap IDR berurutan dan snapshot amend BR8/BR9. Memeriksa allowlist payload amend, master category, editor, amend drawer, detail, print, rule catalog frontend, checklist code review/security/auth, DESIGN, testing policy, dan seluruh baris laporan OWASP.

### Coverage (owasp.md)


## Dispositions

- C-F1 of r3 (FQ01): closed by the RED evidence, confirmed by the reviewer.
- F1 (low): accepted risk, no change. `PoChargeScopeSummary` has no caller on `94d93237` either: it was dead code before
  this branch. The plan listed the file in T11 (a plan error of the orchestrator), so the builder added the "Diskon" line
  there. The line is correct and never renders. Removing the dead component is a separate cleanup (AGENTS.md → Surgical
  changes: mention dead code, do not delete it here). Listed in the PR body.

## Accepted risks (low only) of the whole-branch review

1. r3 B-F1: the replace tamper test sends no tampered `total_amount` (it sends `supplier_payable_amount`).
2. r4 C-F1: the unused `PoChargeScopeSummary` got a "Diskon" line.
3. r1 A-F1 (rejected, older than this change, confirmed by the r3 reviewer): draft create has no `idempotency_key`. Follow-up
   for the user to decide.
