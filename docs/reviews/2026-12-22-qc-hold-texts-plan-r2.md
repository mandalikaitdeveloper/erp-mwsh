# Review — qc form templates, DESIGN r4 and PLAN r2

- Reviewed SHA: cf01c78d2 (delta from bef35f24d)
- Reviewer: codex on Orca, model gpt-6.3-astra, effort high, detached review worktree `tuskfish-review`
- Author: claude-opus-5-6 (this session)
- Verdict: DESIGN REVISE (1 medium), PLAN REVISE (5 medium, 2 low)

## Dispositions

All 8 findings are **accepted**.

| Finding | Fix |
|---|---|
| D2 | ui.md: both messages count only this choice of files; T18 cases |
| P1 | Contract SHA = Fork SHA = T8, with the PRD status in T8; T9 records it |
| P5 | T19: zero requests after a changed account, new key after a confirmed refusal |
| P7 | T14: corrected Hold with a file gives 400, reopened Hold with a file gives 409 |
| P8 | T11: no history key in a stored result or a replay |
| P15 | Permission cells split over T21, T22, and T24 |
| P16 | T15: 2.000 characters stored and returned |
| P13 | Anchors in N4 and N11 |

## Reply (verbatim)

Verdict DESIGN: REVISE
Verdict PLAN: REVISE
Summary: [Certain] At cf01c78d2 the second-file refusal now has a count, but a first-file refusal can still misstate the BA status. The plan separates the work well, but O5 still selects a different commit from T9 and several verification cases remain incomplete.

Findings:
- D2 / medium / BR6, AB7, DS-M07 / docs/modules/qc/form-templates/ui.md:84–93 and plan:53 / Two users open the same unsigned BA at v7. One uploads a file at v8. The other gets STALE_VERSION on file one with sent=0, yet the BA is already uploaded. Incoming also permits adding files to a signed BA. See apps/web/src/features/qc/incoming/use.ba-upload.ts:80–86,112–114, components/lot-ba-section.tsx:54 and apps/api/src/modules/application/qc/attachment/attachment.service.ts:258–273. The new zero notice says “BA <number> belum terunggah” and directs another upload. / Scope both counts to this selection. For zero, say “Tidak ada file dari pilihan ini yang terunggah.” Ask QC to check stored files and compare the latest BA before choosing missing files. In T18 test another uploader winning before file one on both pages, plus an existing file on Incoming. Keep the 1-of-2 case.
- P1 / medium / O5, flow §6.2, docs/team.md:344 / plan:41–44,109–111 / T6 → T7 → T8 now serializes correctly. T9 still sets Contract SHA = T6 and Fork SHA = T8. Under .agents/skills/orchestrator/SKILL.md:144–149 the fork equals the contract SHA when O4 runs. Following O5 would drop the reset and calculation. The T8 tree also lacks the PRD hand-off status required by .agents/skills/feature-execute/SKILL.md:54–57. / Keep T6 as the additive schema and migration commit. Set the PRD status and Next in T8, allow that ARC edit, and record both SHAs as T8 in T9. Keep T6 as an ancestor reference.
- P5 / medium / FQ08, FS10, FS12 / plan:54–55 / “A changed session ends it” can pass if the UI clears while an offline resend later runs under another account. A new opening does not exercise a corrected payload in the same dialog. T20 checks a field message only. / In T19 assert zero further requests after identity changes before an online resend and during a queued offline resend. Assert a confirmed first rejection unlocks editing and a corrected request gets a fresh key. Use apps/web/src/test/qc/incoming/use.incoming-supplier-batch.test.tsx:157–189 as the model.
- P7 / medium / BR6, BR8, AB1, L268 / plan:48–49 / T13 checks attachment deletion. T14 tests a reopened Hold with a file and a corrected Hold separately. Correcting a later check reopens the original Hold. Correcting the signed Hold itself closes it. A PATCH checking files first could return 409 for the latter and pass both tests. See form-templates/flow.md:20–22,39 and apps/api/src/test/qc/attachment/attachment.decision.test.ts:155–170. / For both owners, retain an active file, correct the Hold itself, then assert PATCH returns 400 QC_STATE_INVALID with unchanged rows. Keep 409 QC_HOLD_ACTION_LOCKED for the reopened Hold.
- P8 / medium / BR10, S22, D10 / plan:46–47 / The delta removes the explicit assertion that stored answers omit hold_action_changes. T11 checks timeline sources and the list. T12 checks inspection_form. Both detail and stored answers use projectIncoming via incoming.service.ts:213, internal/incoming-read.shared.ts:368–378 and internal/incoming-lock.shared.ts:103–106. Copying 20 changes per lot to every saved answer passes those checks and violates form-templates/api.md:40–41. / In T11 seed edits, compare detail with a real stored mutation result, and assert the history key is absent from storage and replay. Retain the new event exclusions and T12 form exclusion.
- P15 / medium / feature-plan task rules 1, 3, 9, L230 / plan:56–59 / T21 requires UI tests for every permission cell. The matrix covers history and inspection printing (form-templates/ui.md:163–166). Those components first receive the features in T22 and T24, so T21 cannot turn green as specified. / Test the edit, read and existing BA actions in T21. Assign history grants to T22 and inspection print grants to T24. Keep the complete final comparison in T24.
- P16 / low / AC14, L268 / plan:41,50,55 / T6 accepts 2,000 in the schema and T20 saves through a UI test double. T15 specifies only the 2,001 rejection for AC14. A service that truncates an accepted text can pass. / Send a 2,000-character text in the existing minimum-grant 200 case for both PATCH paths. Assert its exact stored and returned value.
- P13 / low / L227 / plan:77,89–90 / N4 identifies the document but lacks the code anchor. N11 still names only print-report.ts. / Cite apps/api/src/modules/application/qc/incoming/internal/incoming-read.shared.ts:120–136 for the bounded read precedent and apps/web/src/lib/utils/print-report.ts:486 for flex-end.

Coverage: Reviewed the six-file delta bef35f24d..cf01c78d2 against docs/reviews/2026-12-22-qc-hold-texts-plan-r1.md. Plan lines refer to docs/plans/2026-12-22-qc-hold-texts-and-inspection-form.md. Module references use docs/modules/qc/form-templates/. Backend Incoming references use apps/api/src/modules/application/qc/incoming/. D1 passes its original partial-upload case. P2, P3, P4, P6, P9, P10, P11, P12 and P14 are resolved. P1, P5, P7, P8 and P13 remain partial. No outside-delta finding.
P3 needs no waiting-actions.tsx change. penyerahan/components/index.tsx:47–58 renders BaUploadNotice above the tabs even after a row disappears. The BA number identifies the operation. [Likely] T14, T15 and T21 each fit one dedicated session with the revised assertion split. T14 can share the owner fixtures and held-lock cases. T15 has one route matrix. T21 integrates one provider across the menu and both follow-ups. Keep separate launches.
Checked T1–T32, dependency order, ownership, existing paths, planned files, API serial filters, migration runner, Vitest globs and ledger counts. No concurrent BE/FE file overlap. BR1–BR11 and AC1–AC14 map to T6, T10–T11, T13–T15, T18–T23. BR12–BR24 and AC15–AC29 map to T8, T12, T21, T23–T24. AB1–AB4 and AB6–AB8 map to T14–T15 and T18–T21. AB5 maps to T22–T24. All IDs have tasks and test paths, subject to the clause gaps above. I1–I6 map to T6, T7 and T10. T29–T30 require O7 and branch CODE approval. Fixed choices and deferred fields stand.
### Coverage (owasp.md)
- Idempotency: found P5. Checked actor scope, request conflicts, replay, duplicate sends and key lifetime.
- Race conditions: found D2 and P7. Checked Incoming then lot locks, correction precedence and upload ordering.
- N+1: not found. T11 compares one and five lots. T19 checks exact calls.
- A01 Access control / API1 / API5 / API7: found P15 in test order. Checked minimum grants, category keys and nested owners. No new URL fetch. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: not found. Existing body limit and transport apply.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no cryptographic change.
- A05 Injection: not found. Checked AB5 escaping in both BA prints, history and inspection.
- A06 Insecure design / API6: found D2 and P7. Checked AB1–AB8.
- A07 Authentication / API2: found P5 in resend identity coverage. Authentication itself stays unchanged.
- A08 Data integrity: found P1, P7 and P16. Checked immutable revisions, version increments and stock invariants.
- A09 Logging and alerting: not found. T15 checks both body omissions and single text-free activity logging. No alerting change.
- A10 Exceptional conditions: found D2 and P5. Checked stale, partial, uncertain and failed refresh paths.
- API3 Object properties: not found. Strict nullable keys and server-owned revision metadata.
- API4 Resource consumption: found P8. Checked text, body and history bounds.
- API9 Inventory: not found. Both PATCH paths have consumers and T27 Postman coverage.
- API10 Third-party APIs: n/a, no integration change.
Limitations: Static delta review only. No edits, builds, tests, gates or browser runs. HEAD stayed cf01c78d2 with a clean worktree. team:whoami could not reach origin/main. I used docs/team.md at the reviewed SHA for ownership. Worker duration and implementation behavior remain unverified.
