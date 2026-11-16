# QA final review r1 — erp-sso-provider

- Reviewed commit: a87a9c36
- Reviewer: Codex CLI 0.169.0, model gpt-6-luna, effort medium, `codex exec -s read-only`, new session

## Reviewer reply

Verdict: REVISE
Summary: **[Certain]** White box rows, QA report structure, security evidence, and plan ledger meet the stated checks. Two Abuse cases are marked implemented, but their cited tests do not cover the satellite-side behavior each case claims.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/sso/README.md:230
  evidence: AB9 expects DRP to refuse a forged logout token. The cited `sso-session.queue.test.ts` test only verifies that ERP’s signed logout token verifies with ERP’s JWKS; it does not test DRP rejecting a forged token.
  fix: Mark AB9 as pending satellite-side verification, or cite an existing DRP test that exercises rejection of a token not signed by ERP’s JWKS.
- id: F2
  severity: medium
  rule: -
  path: docs/modules/sso/README.md:231
  evidence: AB10 expects the satellite app to reject a callback with unrecognized `state`. Its cited ERP token test checks PKCE; the README identifies the `state` check as a DRP rule, and cites documentation rather than a test for that behavior.
  fix: Mark the satellite-side `state` check as pending verification, or cite an existing DRP test that rejects a callback with unrecognized `state`.

Coverage: Checked `docs/qa/README.md`; BB coverage for AC1–AC22 and the additional ACs; WB1–WB18 cited code and test references; security evidence files; report findings and sensitive evidence; plan self-review and review ledger rows; and all AB1–AB10 test references in the module delta.
Limitations: Did not run tests or Git, as instructed. The DRP repository and its runtime behavior were not available in the reviewed files.

## Dispositions

- F1 (AB9) and F2 (AB10): accepted. Both are satellite-side rules. README rows now say "ERP side implemented; DRP side pending" and the QA report records Q3 (the DRP repo must test both before DRP goes live).

Verdict r1: REVISE (2 medium, fixed in docs).
