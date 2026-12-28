# CODE review r1 — PU1 be-basis

- Reviewed commit: `a6369e844e` (diff `bf7ec251bb..a6369e844e`)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high (detached review worktree, slices in parallel)
- Author: claude:sonnet (be-basis worker)

## Reply — pu1-bebasis-c1-s1

Verdict: APPROVED  
Summary: [Certain] I found no high or medium findings in the be-basis slice. The changed gate tests replace the removed optional-date, terms, and WO-note cases with cases matching BR6 and BR9.

Findings:
- None.

Coverage:
- Idempotency: not found; checked the scope’s migration test for the bulk-request unique key and nullable response claim. Bulk endpoint replay behavior is outside this slice.
- Race conditions: not found; checked the focused service changes and migration constraints. No new check-then-act or state mutation was introduced in the reviewed code.
- N+1: not found; checked `readCompletenessInput` uses batched reads and no query-per-item loop.
- A01 Access control / API1 / API5 / API7: n/a; this slice changes no routes or scope checks, and adds no outbound URL fetch.
- A02 Misconfiguration / API8: n/a; no configuration, middleware, or deployment changes.
- A03 Supply chain: n/a; no dependency changes.
- A04 Cryptography: n/a; no credential or cryptographic changes.
- A05 Injection: not found; checked changed code for SQL, user-controlled log text, and HTML output; none was added.
- A06 Insecure design / API6: not found; checked gate rules and tests for server-derived completeness, Priority behavior, and the planned integrity cases.
- A07 Authentication / API2: n/a; no authentication changes.
- A08 Data integrity: not found; checked history parsing and timeline handling. Draft history types are excluded from the timeline, and malformed history rows return no parsed changes.
- A09 Logging and alerting: n/a; no new logs or alerting behavior.
- A10 Exceptional conditions: not found; malformed history rows are handled without throwing; no new fire-and-forget work.
- API3 Object properties: n/a; no request or response contract change in this slice.
- API4 Resource consumption: not found; the changed completeness reads batch item data and the migration test uses rollback for scratch rows.
- API9 Inventory: n/a; no routes or API inventory changes.
- API10 Third-party APIs: n/a; no third-party API calls.
- Module docs and plan: checked the purchase draft PO docs, full plan, be-basis ownership and T8–T11 ledger/tasks; matched the inspected AC11, AC27, AC28, AC37, AB5, BR6, BR9, BR13, BR19 expectations.
- Changed files and diff: reviewed the supplied diff and the focus files in depth; inspected the remaining listed changes for context, including migration and history tests.

Limitations: I did not run tests or gates, as requested.

## Reply — pu1-bebasis-c1-s2

Verdict: BLOCKED  
Summary: [Certain] I could not complete the required security review or OWASP coverage assessment under the active review constraints. I found no correctness or test-coverage finding in the focus files I inspected, but that is not enough evidence for approval.

Findings:
- id: pu1-bebasis-c1-s2-F1
  severity: high
  rule: -
  path: apps/api/src/test/purchase/po/po.blockers.test.ts
  evidence: The requested S01/S05 authorization and IDOR assessment, and the required OWASP row-by-row review, remain incomplete.
  fix: Have an eligible reviewer complete the security checklist and OWASP coverage review.

Coverage: Inspected the focus test files `po.blockers.test.ts`, `po.completeness-gate.test.ts`, `po.detail-extras.test.ts`, `po.history-snapshot.test.ts`, `po.priority-read.test.ts`, `po.timeline-old-audit.test.ts`, and `setup.ts`; inspected the rule index, OWASP mapping, review skills, testing policy, and portions of the supplied diff and plan.  
Limitations: I could not finish reading every required file or the entire diff and plan. I did not run Git, tests, or gates. The required security-specific assessment and complete OWASP report block are not provided.

## Reply — pu1-bebasis-c1-s3

Verdict: REVISE

Summary: [Certain] Ketiga helper sesuai aturan utama dan kasus null yang ditinjau. Label AC pada tes gate mengacu ke acceptance criteria yang berbeda, sehingga bukti cakupannya keliru.

Findings:
- id: pu1-bebasis-c1-s3-F1
  severity: medium
  path: apps/api/src/test/purchase/po/po.completeness-gate.test.ts:84
  evidence: Dua tes berlabel AC6 menguji Payment Terms dan ETA. README AC6 menguji perubahan harga serta alokasi tetap; AC7 menguji penolakan perubahan alokasi. Tes baris 112 juga memakai label AC7 untuk perilaku manual_reason. Kasus tersebut tidak membuktikan AC yang tertulis di label.
  fix: Ganti label yang keliru dengan BR9 atau BR6, atau AC yang benar-benar cocok. Jangan menandai AC6/AC7 sebagai tercakup oleh tes gate ini.

Coverage: Membaca seluruh file yang diminta, diff base–HEAD untuk file scope, dan bagian terkait README, `api.md`, `data.md`, testing policy, serta task T8–T11. Tidak menjalankan tes.

## Dispositions

- s1: APPROVED, no finding.
- s2: no verdict (the reviewer refused the wide slice); replaced by the narrow slice s3 on the same files (the review-loop rule for a refused slice).
- pu1-bebasis-c1-s3-F1 (medium): accepted. Labels changed to BR9 / BR6 in `e51a45a922` (labels only, 20 tests before and after). Delta round r2 APPROVED.
