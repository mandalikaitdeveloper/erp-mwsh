# CODE review, round 2, fe track: QC automatic SJ number

Reviewed commit: `867348324` (delta from `6194be193`) · Reviewer: Codex CLI, `gpt-6.3-astra`, effort high (Orca) · Date: 2026-12-22

Verdict: APPROVED
Summary: I agree with the C1 rejection because the current final-decision/ui.md:220 explicitly ends the receive attempt on confirmed close. The delta addresses the reported C2–C13 scenarios. Two low-severity issues remain with the date picker.
Findings:
- id: C14
  severity: low
  rule: FU03
  path: apps/web/src/features/qc/incoming/components/incoming-batch-fields.tsx:42
  evidence: Selecting Tanggal SJ asli now exposes Hapus tanggal. The selector in lot-fields.ts:4 enlarges only the calendar trigger. The clear button has a 16 px icon and 4 px padding per side (apps/web/src/components/ui/form/date-picker.tsx:99,116). A tap 16 px above the icon center opens the calendar instead of clearing the date. The touch target in lot-inspection/ui.md:365 is 44 px.
  fix: Give the clear button a 44 px touch area on phones and reserve space for it inside the date field. Check both actions at phone width.
  disposition: accepted; FE fix dispatch. The whole-branch review covers it
- id: C15
  severity: low
  rule: FU05, DS-O04
  path: apps/web/src/components/ui/form/date-picker.tsx:164
  evidence: Two mounted forms with a date field named sj_date and different errors both emit sj_date-error. The second trigger can announce the first form’s message. The new shared test asserts a literal ID for one instance and misses the collision.
  fix: Call React.useId at the top of DatePickerForm. Render two same-name pickers in the test and assert each accessible description and its removal on correction.
  disposition: accepted; FE fix dispatch. The whole-branch review covers it
Coverage: Reviewed 6194be193..867348324 for apps/web and the FE security record against the round-one dispositions, T12–T16 and the 2026-12-22 design. Traced the assertions against the old failure paths for delayed refusal, generic 422, shipment restoration, date clearing, focus, lot conflicts, AC100–AC101, dated suggestions, multipart calls, history and row clicks. Checked identifier wrapping and touch sizing in source. The author reports passing web gate, UI suite and verification greps at cb33a7d68. Only the security record changed afterward.
### Coverage (owasp.md)
- Idempotency: not found. Checked confirmed close, retained attempts, same-key resend and refusal acknowledgement.
- Race conditions: not found. Checked cancellation during resend, shipment restoration after receipt and competing lot edits.
- N+1: not found. No per-row calls added. Checked exact multipart and suggestion calls.
- A01 Access control / API1 / API5 / API7: not found. Checked receive and PO category guards and resend eligibility. No URL target added. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: n/a. No configuration or header change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No cryptographic change.
- A05 Injection: not found. React renders SJ identifiers, history and field errors as text.
- A06 Insecure design / API6: not found. Checked marked receipt fields and the revised server validation evidence.
- A07 Authentication / API2: not found. Checked the session callback and unchanged authentication flow.
- A08 Data integrity: not found. Checked expected batch values, received SJ snapshots and separation of replay data.
- A09 Logging and alerting: not found. No new logging. Checked account and time in history.
- A10 Exceptional conditions: not found. Checked delayed rejection, uncertain resend, field validation and conflict recovery.
- API3 Object properties: not found. Checked omitted SJ fields, batch-only and combined requests.
- API4 Resource consumption: not found. No new loops over network calls or automatic retries.
- API9 Inventory: n/a. No new endpoint.
- API10 Third-party APIs: n/a. No integration change.
Limitations: Static review only. The dispatch prohibited tests, builds, gates and edits. I could not verify rendered phone layouts or assistive technology behavior. Verify backend enforcement after merge. Team identity was unavailable because team:whoami could not reach origin/main.
