# Review: qc-sj-file-required, CODE branch r1

- Reviewed SHA: 8b70e4923
- Reviewer: codex gpt-6-luna, effort high (user choice 2026-12-24), `codex exec -s read-only`
- Verdict: REVISE with one low finding, which counts as APPROVED (`review-loop.md` step 6)
- Disposition: F1 accepted: the service test now sends the Surat Jalan file. The same sweep corrected W21 in the README.

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] Backend and form validation now require a Surat Jalan file with either SJ-number mode, and the service preserves replay behavior for already-saved receives. One existing frontend service test still describes and sends a marked receive without that file.

Findings:
- id: F1
  severity: low
  rule: -
  path: apps/web/src/test/qc/incoming/incoming.service.test.ts:221
  evidence: The AC89 test calls `incomingService.receive` with only `packing_list_files`, then asserts the multipart form contains only `payload` and `packing_list_files` at lines 228–235. This still models a receive without the now-required Surat Jalan file.
  fix: Include an SJ file in the request and assert both file fields are sent. Update the test description to match BR66.

Coverage: Read `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, the full plan mini, the security evidence, the changed final-decision module documentation rows, the diff, and the backend rule catalog. Checked the receive service’s replay lookup, active stored-file count, frontend document validation, and remaining optional-file references in the QC incoming scope. No tests or gates were run.

Limitations: I did not inspect every referenced rule detail file or every OWASP catalog row. The security evidence records an OWASP summary, but does not copy the full report block. I did not run Git, tests, or gates, as requested.
