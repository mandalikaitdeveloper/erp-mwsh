# Item purchase data (S2) — CODE review fe r2

Reviewed commit: 23e2fa11f (delta 121b435bc..23e2fa11f)
Reviewer: codex gpt-6-luna, effort medium, cli reviewer row `codex exec -s read-only` (Codex 0.172.0)
Previous round: [r1](2026-11-29-item-purchase-code-fe-r1.md)
Review worktree detached at 23e2fa11f; `git status --short` empty before and after.

## Reply

Verdict: APPROVED  
Summary: The delta fixes F1a-1, F1a-2, F1a-3, F2-2, and F4-1. F2-1’s key can still collide for inline suppliers with the same name; this is a low-severity issue.

Findings:
- id: R2-1
  severity: low
  rule: FT08
  path: apps/web/src/features/item/fg/builder/components/fg-builder-step-review.tsx:70
  evidence: Inline supplier rows use the editable supplier name as their key. Two rows with the same name produce duplicate React keys.
  fix: Use a stable, unique row identifier for each supplier row.

Coverage: Reviewed all 12 files in the delta. Confirmed the inline supplier schema and request fields use shared types, the converted price hint is removed, inline creation updates row currency, editors lock during saves, and the filter has an accessible name. Checked the security review evidence update.
Limitations: Did not run tests, as requested. Review was limited to the delta.

## Result

APPROVED. R2-1 (low): accepted risk. Two inline rows with the same supplier name are an invalid form state that the contract refuses (README BR4, `RequestItemSuppliersSchema` duplicate check), so a duplicate React key lasts only until the field error shows.
