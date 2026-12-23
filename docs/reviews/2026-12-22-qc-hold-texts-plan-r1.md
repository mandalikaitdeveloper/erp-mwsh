# Review — qc form templates, DESIGN r3 and PLAN r1

- Reviewed SHA: bef35f24d
- Reviewer: codex on Orca, model gpt-6.3-astra, effort high, detached review worktree `tuskfish-review`
- Author: claude-opus-5-6 (this session)
- Verdict: DESIGN REVISE (1 medium), PLAN REVISE (2 high, 10 medium, 2 low)

## Dispositions

All 15 findings are **accepted**. Task numbers are those of the revised plan.

| Finding | Fix |
|---|---|
| D1 | ui.md: two notices, one for no stored file and one with the count |
| P1 | T6 → T7 → T8 in order; T8 is the fork SHA and runs the complete checks |
| P2 | T21 owns both dialogs and the page; N8 |
| P3 | T18 holds the hook, both callers, the notice, and the replaced test. The notice stays in its places of today and names the BA number, so `waiting-actions.tsx` does not change |
| P4 | T20 (harness), T21 (`incoming-lots.test.tsx`), N10 |
| P5 | T19, T20 |
| P6 | T15 |
| P7 | T13, T14, T21 |
| P8 | T11, N9 |
| P9 | T8, T12, T23, T24 |
| P10 | T7, T10, N2 |
| P11 | Tasks split: T11–T15, T18–T21; separate self-review and hand-off rows |
| P12 | T29 and T30 start condition; the pointer is in final-decision/ui.md now; module index in T27; ownership rows |
| P13 | Paths written out, skills and anchors added |
| P14 | T3 names the hand-off note; ledger rows in the flow §7 form |

## Reply (verbatim)

Verdict DESIGN: REVISE
Verdict PLAN: REVISE
Summary: [Certain] All six round 2 fixes hold at bef35f24d, but the new stale notice misreports a partially committed upload. The plan leaves the fork ambiguous and misses affected callers, regression tests and recovery paths. Resolve the findings below before fan-out and present A6 and visual defects as Issue in the start bundle.

Findings:
- D1 / medium / BR6, AB7, DS-M07 / docs/modules/qc/form-templates/ui.md:82–87 / The unconditional “BA belum terunggah” can be false. File A commits at v8, another upload advances the lot to v9, then B gets STALE_VERSION. Each file commits separately (apps/web/src/features/qc/incoming/use.ba-upload.ts:80–86, apps/api/src/modules/application/qc/attachment/attachment.service.ts:258–283). A stays active and locks the texts. Penyerahan hides its upload action after one stored file (penyerahan/components/waiting-actions.tsx:66–74). / Use the current notice only for zero confirmed files. Otherwise name the confirmed count and the unsent remainder, reload the active files, and direct QC to review them before selecting only missing files. Keep the new close and reselect rule. Test a second-file 409 on both pages.

Plan lines below refer to docs/plans/2026-12-22-qc-hold-texts-and-inspection-form.md. Module paths refer to docs/modules/qc/form-templates/. Web feature paths start at apps/web/src/features/qc/. API feature paths start at apps/api/src/modules/application/qc/.
- P1 / high / flow §6.2, O4–O5, L111 / plan:40–44,118–119 / T6 calls itself the lock commit. T7 and T8 both depend only on T6. Forking that SHA omits resetDatabase support and inspection-form-calculation.ts required by T10 and T11. T9 records two SHAs without identifying which commit contains both changes. / Keep the additive schema and migration together. Serialize T7 and T8, identify the final integrated ARC commit as the hand-off and fork SHA, and run the complete lock checks on that tree. Record its SHA in the subsequent metadata commit.
- P2 / high / FS12, DS-M07, L229 / plan:49–50 / After an uncertain text save closes, an already open follow-up can still submit. incoming/components/incoming-decision-dialog.tsx:86–90,125–127 guards only the upload and decision. incoming/components/count-lot-dialog.tsx:173–193,215–230 submits via the form and checks upload uncertainty on the button. Neither caller is assigned. incoming/components/incoming-detail.tsx:91,345–398 separately controls page writes and recovery. / Assign both dialogs and the page to T16. Keep the attempt above both openers. Guard submit, recheck, BA upload and deletion while uncertain, including keyboard submits. Test closing into each live follow-up, blocking other writes and reopening the original attempt.
- P3 / medium / AB7, L103, L234 / plan:49–50,72–75 / T15 changes the stale retry but T16 owns the contradictory test at apps/web/src/test/qc/incoming/decision-ba-upload-dialog.test.tsx:183–194. The shared dialog unmounts on close. The only Penyerahan download is in penyerahan/components/waiting-actions.tsx:54–75. Neither that file nor incoming/components/ba-upload-provider.tsx:17–34, which renders the page notice, is assigned. / Group the hook, both callers, stale notice and replacement UI test in one upload task. Render the notice for the affected Hold beside its download and keep a page fallback if the row disappears. Run logic and UI tests in that task, including D1 and the unchanged uncertain resend.
- P4 / medium / L055, L174, L217 / plan:50 / apps/web/src/test/qc/incoming/incoming-lots.test.tsx:227–245 expects exactly three items for an authorized, unsigned Hold. The fourth edit action breaks that assertion. The harness at :31–32 and lot-documents-menu.test.tsx:25–30 mount only WithBaUpload. / Assign incoming-lots.test.tsx and the shared ba-upload.render.tsx harness to the UI task. Mount the editor provider for isolated consumers, retain the locked negative assertion and test the added action using the real grants.
- P5 / medium / FQ07, FQ08, FS10, FS12 / plan:49–50 / T15 covers a lost response and four definite codes. It omits generic 422 and 429 resends, identity changes during an offline retry, key reset, and failed or paused refresh. T16 lacks the closed-dialog hand-off of ui.md:174–183. / Assert exact apiFetch method, path, body and call count for both targets. Add the missing hook cases, confirmed rejection, reload after success without resubmission, and page-level recovery. Test no-op saves, locked or corrected read-only copying, field-level server errors and the 2,000-character save separately.
- P6 / medium / BR9, S05, T02, T08, AB3, AB6 / plan:46–47 / AC11 removes decide. AC12 removes category receive while keeping count. A route accidentally missing incomingCount can pass both. Same-key duplicates and a generic stale request also miss actor isolation and same-Hold payload conflicts. / For each PATCH use app.request with a non-system actor, exact minimum grants, 401 and each missing grant independently. Test the same UUID across actors, changed text or version on the same Hold, replayed:true, and two real accounts editing from one version. Assert no extra revision, version, event or log.
- P7 / medium / BR6–BR8, T07, L268 / plan:46–47,50 / AC6 exercises one file. A guard that unlocks after deleting one of two files passes it. flow.md:12–22 permits deletion again after correcting a later Release. An ended Hold with a remaining file must stay locked. / Cover both owner types, two active files, first versus last deletion, ended and reopened Holds, and a correction with a file still present. Assert the exact refusal code and unchanged rows, plus the conditional deletion hint and edit visibility.
- P8 / medium / BR10, S22, D10 / plan:45–47,51 / incoming/internal/incoming-read.shared.ts:97–103 excludes only QC_SUPPLIER_BATCH. A new INCOMING_UPDATED per edit still grows the timeline and stored results even if the two new fields are absent. T11 checks query count but misses that exclusion and SQL bounds. / Assign the new source exclusion to T11. Seed interleaved events and assert only the two dedicated sources disappear, including in stored answers. Verify SQL bounds, equal-time selection across owners, oldest-first rendering of exactly 20 changes, and the predecessor outside the window.
- P9 / medium / BR12–BR16, BR18, BR20, BR22, BR24, L007, L268 / plan:42,45,53 / The AC ranges miss a surplus, quality-only eligibility, sample deductions without quality defects, and simultaneous Holds. A renderer fixture cannot prove the server picked the right notes, date or boxes (flow.md:66–77). AC26 alone checks only the quantity report. / Add shared cases for Lebih, quality only, RECHECK with another active check, both BA numbers, count release reason versus box and surplus reasons, final-note exclusion, sample reuse and corrected or replaced rows. Verify inspected_on, box fallbacks and unchanged status after sample or stock movements against real rows. Assert menu visibility, no legend, and both existing reports unchanged.
- P10 / medium / D13, I3–I5, L290 / plan:41,44,65–66 / T10 requires named failures for 2,001 characters. VARCHAR(2000) fails with SQLSTATE 22001, as apps/api/src/test/migration/qc-lot-batch-changes.migration.test.ts:209–210 documents. The listed negatives omit whitespace-only text and duplicate owner revisions. T7 already fixes resetDatabase before T10 expects reset failures. / Assert 22001 for overflow, named checks for whitespace and a first all-null row, and uniqueness for both owners. Prove a later clear succeeds. Keep resetDatabase RED in T7, then show cleanupQcRows RED and both resets GREEN in T10. Document cleanupQcRows first for tracked POs with revisions before apps/api/src/test/purchase/tracking/tracking.fixture.ts:75–78 deletes owners. Preserve that fixture's scoped cleanup.
- P11 / medium / feature-plan task rules 0, 1, 3, 6, L215 / plan:46–50,54 / T12 combines shared lock extraction, attachment regression, both services, both routes, logging and negative tests. T15–T16 mix two independent command lifecycles. T13 lists checks without a failing-first step. T14 and T20 combine holder self-review, gates and hand-off, leaving no separate track PR step. / Split lock reuse, transactional write and HTTP wiring into ordered commits with their own tests. Separate upload recovery from text editing and page integration. Name the first failing race assertions. Give each track separate holder self-review and hand-off rows. Run security and peer CODE review between them and record ARC's PR merge and built status.
- P12 / medium / docs/team.md:288–300, O7–O7b / plan:29,55–60,96–100 / The plan places the full gate only at finish and permits T23 and T24 immediately after T22. QA needs the integration baseline and approved branch CODE review before the report. T21 assigns an editorial pointer in final-decision/ui.md to ARC despite its status-only limit. docs/modules/README.md:36 still says planned and lies outside the ownership row. / State the O7 prerequisite before both QA tasks and reuse eligible evidence at finish. Give SA the UI pointer during design. Add the module index to ARC records and verification. Scope the ownership rows to allow T5 approval and T9 status and SHA recording before the track merges.
- P13 / low / feature-plan task columns, L120, L227 / plan:40,42,45–47,50,63–79 / incoming.hold-action.{routes,}.test.ts expands to a double dot for the service test. The print contract and read tasks omit print-report. The attachment extraction, race and upload UI tasks omit file-upload. Several notes lack an owning task or line reference. / Spell out incoming.hold-action.test.ts and incoming.hold-action.routes.test.ts. Add the cross-track skills and task-specific source anchors. Keep the existing script filters.
- P14 / low / flow §7 / plan:37,129–135 / T3 requires a hand-off SA row. The ledger has only self-review SA and the two design rounds. Their Exit cells show 0 instead of the verdict, reviewed SHA and open high/medium counts. / Reference the actual SA hand-off note or record its row. Use review-DESIGN, the round in Task, and the reviewed SHA, verdict and counts in Exit.

Coverage: DESIGN b26035a00..bef35f24d under docs/modules and both prior records. F1, F7, F8, F12, F16 and F17 are resolved for their original scenarios. D1 concerns new notice wording. PLAN bef35f24d covers all five module documents, BR1–BR24, AC1–AC29, AB1–AB8, I1–I6, T1–T26, ownership, scripts and filters. The new table and optional response fields are additive. The shared export wildcard covers the new files. API serial paths, migration directory, Vitest logic and UI globs match the intended suites. No concurrent BE/FE source overlap found. The fixed roster, fresh implementation, optional texts, one form per lot and deferred fields stand.
### Coverage (owasp.md)
- Idempotency: found P5, P6. Checked actor scope, replay, conflicts and retry identity.
- Race conditions: found D1, P1–P3, P6–P7. Checked Incoming then lot locks, correction and signature orders.
- N+1: found verification gaps P5, P8. Checked batched reads and the single BA photo request.
- A01 Access control / API1 / API5 / API7: found P6. Checked action keys, nested owners and category scope. No new URL fetch.
- A02 Misconfiguration / API8: not found. Existing 2 MiB limit and transport apply.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no cryptographic change.
- A05 Injection: not found. AB5 separates escaped BA, history and inspection sources.
- A06 Insecure design / API6: found D1, P2–P3, P5–P9. Checked all eight abuse cases.
- A07 Authentication / API2: n/a, unchanged authentication. P5 covers session transitions.
- A08 Data integrity: found P1, P6–P10. Checked immutable owners, revisions, stock and projection.
- A09 Logging and alerting: not found for AB8. Both path omissions and activity tests are planned. P8 concerns timeline growth.
- A10 Exceptional conditions: found D1, P2–P5. Checked stale, partial, uncertain and refresh-failed outcomes.
- API3 Object properties: not found. Strict nullable keys and server-owned metadata.
- API4 Resource consumption: found P8. Checked body, text and history bounds.
- API9 Inventory: not found. Both PATCH routes have consumers and Postman tasks.
- API10 Third-party APIs: n/a, no integration change.
Limitations: Static review only. No edits, tests, builds, gates or browser runs. HEAD remained bef35f24d and git status was clean. team:whoami could not reach origin/main. I used docs/team.md at the reviewed commit for the ownership review. No implementation or physical signatures were available.
