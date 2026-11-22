# PO approval general — CODE fe review r1

- Reviewed commit: `ca5e424b9` (branch `feature/po-approval-general-fe`); diff `d4486040a..ca5e424b9`
- Reviewer: Codex CLI `gpt-6-luna`, effort `high`, `codex exec -s read-only`

## Reviewer reply

```text
Verdict: REVISE  
Summary: [Certain] Submit-dialog wording is role-neutral and follows the requested action wording. The arrival test checks the exact server message, but PO print views still show a fixed approval hierarchy.

Findings:
- id: CF1-F1
  severity: medium
  rule: N2 / BR11
  path: apps/web/src/features/purchase/po/components/po-print.ts:292
  evidence: The PO print template still shows “Head Dept / Manager” and “Direktur / COO” as fixed signatories. The PO candidate print template repeats those roles at `apps/web/src/features/purchase/po/candidates/candidates-print.ts:210,215`, implying a hierarchy after approval authority changed to the category permission.
  fix: Remove the fixed role labels or replace them with neutral signatory labels consistent with the permission-based approval flow.

Coverage: Reviewed the T7/T8 plan rows, BR11/AC16, the Tandai Tiba dialog error path and messages, the changed files, and hierarchy-related UI strings under `apps/web/src`. The T8 test asserts that the alert text exactly equals the supplied `ApiClientError.message`, so locally constructed replacement text would fail the assertion.
Limitations: Did not run tests or gates, as requested.
```

## Dispositions

- CF1-F1 (medium): Rejected by the user's decision (2026-11-22, "Tetap seperti sekarang"). BR11 sets who may decide a PO in the system; the signatory boxes on the printed PO and PO candidate ("Head Dept / Manager", "Direktur / COO") are the company's wet-signature convention on a supplier document and do not claim system approval authority. Changing them is a document decision outside F1 (review-loop step 4, L022: a fix that changes an approved rule goes to the user first).
- No other finding: the fe track code review gate closes at this round (the only finding is rejected with evidence).
