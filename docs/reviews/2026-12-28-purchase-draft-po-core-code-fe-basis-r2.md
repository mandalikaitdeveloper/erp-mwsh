# CODE review — purchase-draft-po-core track fe-basis — round 2 (delta)

- Reviewed commit: `ef50602f8d` (diff `235226e713..ef50602f8d`)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high (detached review worktree, slices in parallel)
- Author: claude:sonnet (Orca dispatch ctx_6d3133db8985)

## Reply — pu1-febasis-c2

Verdict: REVISE  
Summary: The refresh reporting gap is fixed, and all three components now use named props types. One accepted test case remains missing: identity change while a send is waiting offline.

Fix check:
- s1-F1 / s2-F1: fixed — `apps/web/src/features/purchase/po/use.po-bulk-submit.ts:64-67`
- s3-F1: fixed — `apps/web/src/components/ui/blocker-strip.tsx:15-24`; badge props types are also named in their changed files.
- s3-F2 and accepted FQ08 cases: not fixed — `apps/web/src/test/purchase/po/use.po-bulk-submit.test.tsx:252-262` checks identity change before resend, but not identity change while a send is waiting offline.

Findings:
- id: pu1-febasis-c2-F1
  severity: medium
  rule: FQ08; FS12
  path: apps/web/src/test/purchase/po/use.po-bulk-submit.test.tsx:252
  evidence: The added identity test changes identity after the attempt becomes uncertain, then confirms resend sends no request. It does not exercise an initial send waiting offline when identity changes, which the accepted round-one disposition included.
  fix: Add a test that starts a submit while offline, changes identity before the request leaves, then verifies no request is sent and the attempt is handled as specified.

Coverage: Read the prior review and dispositions, the full saved delta, and the changed files at the reviewed commit. Checked the outcome refresh implementation and relevant query key definitions.  
Limitations: Did not run tests or gates, as instructed.

## Dispositions

- Fix check: s1-F1/s2-F1 fixed, s3-F1 fixed (reviewer).
- c2-F1 (medium, FQ08): ACCEPTED. The round-one disposition named an identity change during an offline send; only the resend case was added. Fix dispatch ctx_5825d60c45a9 (one test, hook fix if it fails). Next: r3 fix-only delta.
