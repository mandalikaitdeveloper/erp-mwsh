# CODE review r1 (track fe) — po-number-edit

- Reviewed SHA: 355bcc4eb (`git diff 0c05c6ed4..355bcc4eb -- apps/web docs/reviews`, 18 files)
- Reviewer: codex:gpt-6-luna, effort high, Orca worker (dispatch ctx_f34aaad92d0e; full reply ctx_bf58191aa808)
- Builder: claude:haiku
- Verdict: REVISE (0 high, 1 medium, 2 low)

## Reply

```text
Verdict: REVISE
Summary: [Certain] Most frontend changes follow the shared contract and keep the existing date picker behavior. One gap in manual-input validation and UI assertion gaps for AC15, AC16, and part of AC25.

Findings:
- id: F1
  severity: medium
  rule: DS-O04
  path: apps/web/src/features/purchase/po/components/actions/amend-po-number.tsx:75
  evidence: The input limits length and filters characters but accepts 0–3 digits. On save, the schema rejects the payload locally; amend-drawer.tsx:112-114 shows the generic "Periksa data amend", not a field message.
  fix: Validate exactly four digits before building the payload; show the message on the field; test empty and 1–3 digits.
- id: F2
  severity: low
  rule: FQ02
  path: apps/web/src/test/purchase/po/components/amend-po-number.test.tsx:102
  evidence: The blocked-state test uses only HAS_RECEIPT; no test for STATUS (AC15) or HAS_QC_INCOMING (AC16).
  fix: Add tests for STATUS and HAS_QC_INCOMING; controls hidden, other amend sections active.
- id: F3
  severity: low
  rule: FQ02
  path: apps/web/src/test/purchase/po/components/po-number-history.test.tsx:42
  evidence: The AC25 test checks label, date, number, and reason, but not the actor or time the timeline renders.
  fix: Assert the rendered actor and time of the amend entry.

Coverage: all 18 diff files incl. tests and security evidence; shared schemas; 17 DatePickerForm callers (optional prop, no change); no local wire schema copy, no component API call, no stale/number-taken mix-up. OWASP block: idempotency n/a (amend uses expected_version); races and N+1 none in fe; A01–A10, API1–API10 not found or n/a (see the worker reply).
Limitations: no tests, gates, or browser run.
```

## Dispositions

- F1 accepted. Verified `amend-drawer.tsx:112-114`: a payload-builder error becomes the generic form error. Fix: inline field error "Isi 4 digit nomor PO" when the toggle is on and the digits are not exactly four; block submit; tests for empty and 1–3 digits.
- F2 accepted (low, cheap): tests for STATUS and HAS_QC_INCOMING texts.
- F3 accepted (low, cheap): assert actor and time on the AC25 entry.
