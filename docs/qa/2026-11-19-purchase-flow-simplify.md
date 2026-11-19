# QA: Purchase flow simplify

Date: 2026-11-19 · Branch: `feature/purchase-flow-simplify`
Plan: [Purchase flow](../plans/2026-11-19-purchase-flow-simplify.md)
Modules: [Purchase flow requirements](../modules/purchase/flow-simplify/README.md)
Application code retested: `830b3530408342762bd13a5185861995aec3b2d9` · T25 source: `4ed5c687d` · T26 footer source: `6fd85366e` · T27 footer inset: `39a4be5f5`
Previous retest: `a9c9f7bb1e4a3ceef09d76ed533843089a15e7a9` · Report checkpoint: `6fbaef66a`
Previous application checkpoint: `81e675d8a08a862253bd2448783ebb429384e130` · FE correction: `a658bf7a0`
Team mode: solo · QA holder: Codex, dispatched QA session for Mikael
Result: PASS · Sign-off: Mikael (user black box), 2026-11-19, on `a8d52d7cb`, renewed on `c9c9901bc` after T30; full live E2E on `6f70f2ce9`

Q1 remains PASS. T25 browser retesting closes Q2 and Q3 on the integrated branch.
Desktop sticky alignment, all available mobile anchors, and mobile wizard overflow checks pass. User black-box sign-off remains pending.
T26 closes Q4: the wizard footer stays inside the form width. T27 closes Q5: no content shows below the stuck footer.
T19–T21 produced this report and the T25 retest below. Independent QA evidence review, user sign-off, and branch closure remain with the coordinator.
Initial task: `task_94ab69e39d56` · Dispatch: `ctx_c9497062d984`.
Retest task: `task_5a5c844bf6ec` · Dispatch: `ctx_18f5bd83aa01`.

## Initial session environment and context

- Web: `http://127.0.0.1:3331`, Vite. API: `http://127.0.0.1:3330`. Both returned HTTP 200 before testing.
- Coordinator-declared test fixture: database `flamboyan_purchase_flow_qa`, Redis 15. QA did not open a database connection or change services.
- Buyer: `qa-purchase-buyer@example.test`, QA Purchasing Staff, Local read/write/order/publish and arrival capability.
- Approver: `qa-purchase-approver@example.test`, QA Purchasing Manager, Local read/approve and `system:settings:manage`.
- Browser: Orca embedded Chromium, Chrome `150.0.7871.250`; viewport `1609 × 979` CSS pixels.
- Buyer page: `cb54eb09-7cff-4b60-98e6-f4cda38850ed`. Approver page: `0db6cce7-c80a-4111-974f-677e3b061064`.
- Both tabs were newly created for local QA. Every browser action used its pinned page ID.
- Tabs share refresh cookies. The second tab initially inherited the buyer session. QA logged out there, then logged in as approver.
- The existing buyer tab retained its in-memory buyer session for the stale-confirmation and arrival checks.
- Passwords entered through `cat <password-file> | orca fill --page <id> --element <ref> --value-stdin`. No secrets enter this report.
- Synthetic records: Pemasok Kemasan Uji, Botol PET Uji, Tutup Botol Uji, Gudang RM Uji, and Gudang QC Uji.
- `bun run team:whoami`: solo on origin/main, all positions. Plan mode 1; browser QA already approved.
- Job: feature, Full tier, QA track. No new discovery, plan, production patch, or review worker was started.
- Context read: lifecycle, product context, QA primer, QA README/template, plan T19–T21, and Purchase requirements/UI/API/flow.
- Primer: all BR1–BR22, AC1–AC34, and AB1–AB6 below; no neighbor code applies to QA.
- Lessons consulted: L015 (visible waits), L053 (API origin), L054 (limited roles), L058 (fixture integrations), L060, L152, and L165.
- Loaded review/testing skills: backend-testing, frontend-testing, backend-security-review, frontend-security-review, backend-code-review, frontend-code-review.

## Evidence provenance

`I` means existing integrated real HTTP/service/database evidence. It does not mean this QA session reran the test.
`F` means existing final frontend logic/UI suites with mocked lower layers. It does not prove real browser behavior.
`B` means browser observation in this session. `H` means an authorized local HTTP request in this session.
`Boundary` means an unchanged QC invariant. Different numeric fixtures are stated explicitly.

| Evidence | Observed result and provenance |
|---|---|
| I | `/tmp/purchase-flow-execute/o7-integrated-verify.log`: API 6,167 pass, 0 fail; shared 1,415 pass; migrations 265 pass, 3 skip, 0 fail. |
| I gates | Bun pin, Prisma validate/generate, both migration statuses, API conventions/architecture/types, shared, parity, web types, and security passed. |
| F0 | Previous checkpoint: `/tmp/purchase-flow-execute/o7-final-frontend.log`, 2,917 logic and 2,058 UI tests passed. |
| F | Current retest checkpoint: `/tmp/purchase-flow-execute/o7-layout-frontend.log`, 2,917 logic and 2,073 UI tests passed. Architecture 10 tests passed. Build passed. |
| F caveats | Two existing convention warnings: forecast 414-line component and integration-client local schema. Build emits third-party directive warnings. |
| Final scan | Current layout FE log: `security-quality: PASS (157 changed files, 2 security scope(s))`; strict parity: 0 error, 0 warn. |
| Source identity | `git merge-base --is-ancestor 81e675d8a08a HEAD` exited 0. `git diff --quiet 81e675d8a08a HEAD -- apps packages` exited 0. |
| BE continuity | Original BE continuity check was empty. Retest `git diff --quiet 81e675d8a08a a9c9f7bb1 -- apps/api packages/shared` also exited 0. |
| Retest source | `git merge-base --is-ancestor a9c9f7bb1 HEAD` and `git diff --quiet a9c9f7bb1 HEAD -- apps packages` exited 0. |
| B search | Ready search NO_QA_MATCH showed an empty message; Botol restored the 25-unit remainder. Independent draft search updated `search=Pemasok`. |
| H1 | `bun /tmp/purchase-flow-execute/browser/qa-api.ts`: exit 0. Ready Local scope 200; buyer settings PUT 403; blank reason 400; mode/revision unchanged. |
| H2 | `bun /tmp/purchase-flow-execute/browser/qa-extended.ts`: corrected probe exited 0. Missing auth 401, ready Import 403, take 101 gives 400, unmatched search empty. |
| H2 writes | Enabled policy; submitted linked draft to PENDING_APPROVAL; stale manager write 409; disabled policy; pending status/version unchanged. |
| H2 correction | Initial probe stopped at an incorrect 403 expectation for the PO list. Code returns 200 with empty items/total for an unreadable category. |
| H2 diagnosis | QA corrected only the scratch assertion to expect 200 and zero rows, then reran. No production change occurred. |
| H2 distinction | The script's “category IMPORT requests 403” message refers to ready WO. The PO list returned 200 with zero items and total. |

The initial browser/HTTP results above remain historical evidence. Only Q1 and layout checks below were rerun in the retest session.
The migration log contains a migration-only summary with other steps marked skipped. The earlier full summary in that log records their actual passes.
Read-only snapshots are saved as `qa-search.txt` and `qa-approver-pending.txt` under the browser evidence directory.
No full integration suite was rerun. No new network call targeted an external application.

Three existing migration skips remain unverified:

1. `actual selective open-lines data/count SQL avoids large full scans`.
2. `open-lines preserves independent search branches, deduplication, literal wildcards and scope`.
3. `actual open-by-rm SQL uses RM composite prefix and receipt lookup`.

These skips do not include E27, the changed PO supplier-name search plan. That measured test passed.

## Black box

Expected outcomes come from AC1–AC34. Suite-backed rows are acceptance evidence, not manual observations.
Screenshot names below are relative to `/tmp/purchase-flow-execute/browser/`.

| ID | AC | Type/mechanism | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | B/H main | Allocate 100 Botol PET units from approved WO. Reopen merged draft. | Persist WO link. | `po-cad1e30f-04c` gained Botol PET, allocation 100; summary showed WO #1. Fixture began with 125 open. | PASS, fixture variation | `qa-summary-direct.png`; H2 |
| BB2 | AC2 | I negative | Request allocation for a DRAFT WO. | Refuse allocation. | Integrated test rejected it. No browser mutation of an unapproved WO. | PASS, suite | E1 |
| BB3 | AC3 | I currency | Add USD-linked material with IDR and USD drafts. | Only USD merges. | USD merge draft selected in real service test. | PASS, suite | E2 |
| BB4 | AC4 | B main | Record SJ quantity 60 on manual PO of 100. | Active arrival 60, supplier remainder 100. | Coverage showed 60 active, received QC 0, supplier remainder 100. | PASS | `qa-arrival.png`; E16 |
| BB5 | AC5 | I Boundary | Receive 60 against PO 100. | HOLD 60, remainder 40. | Exact quantities passed in existing QC receive test. | PASS, boundary suite | E17 |
| BB6 | AC6 | I Boundary | Count shortage of 2 after receipt. | Signed correction −2 and supplier remainder rises by 2. | Existing fixture uses 100→98, remainder 2. Exact 60→58 and remainder 42 were not replayed. | PASS, invariant; exact fixture unverified | E18 |
| BB7 | AC7 | I Boundary | Decide an uncounted lot. | Refuse decision. | Existing test returned QC_STATE_INVALID. | PASS, boundary suite | E20 |
| BB8 | AC8 | I Boundary | Split counted quantity into GOOD/REJECT. | Supplier coverage stays unchanged. | Existing 100-unit fixture used GOOD 80, REJECT 10, HOLD 5, consumption 5; supplier remainder stayed 0. | PASS, invariant; exact 55/3 fixture unverified | E21 |
| BB9 | AC9 | I negative | Submit with inactive supplier. | Completeness issue; retain draft. | Real completeness test named supplier. | PASS, suite | E3 |
| BB10 | AC10 | H main | Enable approval and submit complete linked draft. | Pending approval. | `po-cad1e30f-04c` became PENDING_APPROVAL, version 6. | PASS | H2; E6 |
| BB11 | AC11 | B main | Confirm current Terbitkan action as publisher. | Issue PO. | Manual `po-57ebd7d4-014` issued; arrival action became available. | PASS | B; `qa-arrival.png` |
| BB12 | AC12 | I permission | Submit in direct mode without publish key. | Refuse; keep draft. | Integrated service test returned 403. | PASS, suite | E7 |
| BB13 | AC13 | I Boundary | Receive follow-up shortage shipment. | Close supplier remainder; create separate HOLD receipt. | Existing follow-up 2-unit fixture closed remainder, kept two receipts and HOLD 100. Exact shipment 42 not replayed. | PASS, invariant; exact fixture unverified | E19 |
| BB14 | AC14 | B main | Save SJ QA-SJ-1911-60 with Gudang QC Uji. | Arrival linked to issued PO. | QCI-202611-00001 saved against manual PO; detail coverage refreshed. | PASS | `qa-arrival.png` |
| BB15 | AC15 | I Boundary | Receive saved arrival through QC. | Use recorded SJ. | Existing QC receive uses the saved Incoming item and posts receipt. | PASS, boundary suite | E17 |
| BB16 | AC16 | I Boundary | Count after receiving into HOLD. | Separate count event. | Existing test records count, preserves receipt quantity, adds correction. | PASS, boundary suite | E18 |
| BB17 | AC17 | B/I permission | Open pending detail as eligible approver with approval off. | Decision actions available. | Setujui PO and Minta Koreksi visible. No decision submitted. | PASS | `qa-pending-off.png`; E5 |
| BB18 | AC18 | B main | Open pending list/detail after disabling approval. | Dedicated approval sidebar hidden. | Approval PO absent; pending filter and detail actions remain. | PASS | `qa-pending-off.png` |
| BB19 | AC19 | B/F main | Open Buat PO menu; enter WO and manual paths. | Both entries available equally. | Both entries appeared. WO opened persisted edit; manual opened new wizard. Q1 is fixed in the retest below. | PASS for entry paths | `qa-draft-wo.png`; E28 |
| BB20 | AC20 | B main | Manager disables approval with reason; reload. | Saved mode remains disabled. | Nonaktif remained after reload. | PASS | `qa-policy-off.png` |
| BB21 | AC21 | H permission | Buyer PUTs policy. Inspect mode/revision. | 403, no change. | HTTP 403 and identical response data. Buyer sidebar also lacked settings entry. | PASS | H1; `qa-draft-wo.png` |
| BB22 | AC22 | H main | Disable mode after draft became pending. | Preserve status/version. | PENDING_APPROVAL version 6 remained. | PASS | H2; E13 |
| BB23 | AC23 | H main | Enable mode, then submit under returned revision. | Pending approval. | HTTP 200 PENDING_APPROVAL. | PASS | H2; E6 |
| BB24 | AC24 | B stale | Buyer keeps Ajukan dialog; manager disables policy; buyer confirms. | Keep draft; ask new Terbitkan confirmation. | Dialog changed to Terbitkan with explicit reconfirmation notice. A second click issued it. | PASS | `qa-stale-confirm.png`; E8 |
| BB25 | AC25 | B/H list | Open Local pending filter; open its row. | Only pending result; detail opens. | One pending linked draft appeared; issued manual PO absent; row opened. | PASS | B; `qa-approver-pending.txt`; E14 |
| BB26 | AC26 | H/I scope | Request pending Import list as Local buyer. | No disallowed rows. | HTTP 200, items empty, total 0. Populated foreign-category fixture covered by integration suite. | PASS | H2; E14 |
| BB27 | AC27 | I/F negative | Publish with invalid saved warehouse, then edit. | Name issue, open owning step, preserve values. | Real BE warehouse test and mocked FE completeness/value tests passed. No warehouse deactivated in browser. | PASS, suite composition | E4; E32; final FE reload correction |
| BB28 | AC28 | B/I audit | Manager changes mode with nonblank reason. | Save actor/reason/before/after history. | Browser save succeeded. History fields proved by real integration test, not browser inspection. | PASS, suite plus browser write | E10; `qa-policy-off.png` |
| BB29 | AC29 | B main | Open /purchase/po as buyer. | Draf & WO default; both groups. | WO above seeded Draf PO; default tab selected. | PASS | `qa-draft-wo.png` |
| BB30 | AC30 | B/H/I category | Inspect Local tab and ready query. | Both groups scoped. | Buyer had only Local. Ready returned only Local; foreign ready request refused. Multi-category filtering covered by E15/F. | PASS, mixed evidence | H1/H2; E15; F list suite |
| BB31 | AC31 | I/F stale | Confirm stale Terbitkan after enabling policy. | No publish; new Ajukan confirmation. | Both-direction real policy conflict and mocked UI passed. | PASS, suite | E9; E30 |
| BB32 | AC32 | I/F permission | Stale Ajukan becomes direct mode without publish. | Explain unavailable publication; keep draft. | Real 403 and mocked no-action explanation passed. | PASS, suite | E7; E31 |
| BB33 | AC33 | H/I/F concurrency | Reuse old settings revision after first manager write. | 409, reload proposal review. | Local stale write returned 409. UI reload/proposal behavior covered by mocked component. | PASS, mixed evidence | H2; E12; E34 |
| BB34 | AC34 | B/H/I validation | Save changed mode without reason; send whitespace reason. | Refuse write, no history. | Browser native required alert; local API 400 and unchanged revision. No-history assertion exists in I. | PASS | H1; E11 |
| BB35 | AC19 / UI DS-F05 | B retest | On manual create and new-draft edit, click Lanjut once at Biaya dan Termin. Then save separately. | Summary without write; explicit save persists. | Summary appeared; writes empty; draft count/version unchanged until save. POST 201 and PUT 200 followed separate save clicks. | PASS, fixed | Q1 retest evidence below |
| BB36 | AC1 / UI | B CSS | Inspect wizard fields at Material and direct summary URL. Navigate back. | One visible step; hidden controls remain hidden; values persist. | Original WO reference verified. Retest back retained quantity 13; hidden sections computed display none. | PASS | `qa-summary-direct.png`; retest metrics |
| BB37 | Layout DS-F06 | B mobile anchors | At 390px, click Baris PO on issued and draft details. | Target heading below sticky header. | T25: every available target heading clears the header on draft and issued details. Exact rects appear below. | PASS, fixed | Q2; `t25-{draft,issued}-*.{json,png}` |
| BB38 | Layout DS-L05 | B mobile wizard | Open summary at requested 390 × 844. Inspect document width and screenshot. | No page-level horizontal overflow. | T25: document clientWidth/scrollWidth 390/390; visual scale 1; stepper scroll stays inside its nav. | PASS, fixed | Q3; `t25-wizard-*.{json,png}` |

## White box

Code locations below use repository-relative paths. Evidence IDs expand to exact test files and titles in the next table.
Every BR and abuse case has a row. Q1 overrides the passing mocked summary test for the actual browser requirement.

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:485` | Approved WO guard under write transaction | E1; ready eligibility test | PASS | B allocation also persisted. |
| WB2 | BR2 | `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:504` | Link currency, supplier draft merge, stale currency | E2 | PASS | USD-specific fixture exists in I. |
| WB3 | BR3 | `apps/api/src/modules/application/purchase/po/approval/approval.service.ts:29` | Shared runPublishChecks in submit/approve | E3; `po.completeness-gate.test.ts` → “AC19: a pending PO that became incomplete stays pending with its approval row PENDING” | PASS | Existing optional warehouse rule preserved. |
| WB4 | BR4 | `apps/api/src/modules/application/qc/incoming/incoming.service.ts:553` | Reserve arrival; no stock/receipt | E16 | PASS | Browser exact 60/100. |
| WB5 | BR5 | `apps/api/src/modules/application/qc/incoming/incoming.service.ts:748` | Receive posts HOLD and coverage | E17 | PASS, boundary | QC service unchanged. |
| WB6 | BR6 | `apps/api/src/modules/application/qc/incoming/incoming.service.ts:949` | Signed count correction | E18 | PASS, boundary | Numeric fixture differs from AC6. |
| WB7 | BR7 | `apps/api/src/modules/application/qc/incoming/incoming.service.ts:1403` | Refuse null counted_at | E20 | PASS, boundary | Both counted and uncounted lots. |
| WB8 | BR8 | `apps/api/src/modules/application/qc/incoming/incoming.service.ts:1379` | Reclassify HOLD without supplier obligation | E21 | PASS, boundary | Coverage assertion inspected. |
| WB9 | BR9 | `apps/api/src/modules/application/purchase/po/approval/approval.service.ts:129` | Persisted mode, completeness, publish permission | E6; E7; `po.flag-off-publish.test.ts` → “a complete DRAFT becomes ORDERED with a PO number and an auto-published approval row” | PASS | Local publish and pending both observed. |
| WB10 | BR10 | `apps/web/src/features/purchase/po/components/po-detail-actions.tsx:149` | Purchase arrival entry | E16; `po-detail.test.tsx` → “AC14: the arrivals recorded against this PO are listed for a reader of QC Incoming” | PASS | B saved arrival. |
| WB11 | BR11 | `apps/api/src/modules/application/qc/incoming/incoming.service.ts:748` | Separate physical receipt | E17 | PASS, boundary | No new QC receipt performed. |
| WB12 | BR12 | `apps/api/src/modules/application/qc/incoming/incoming.service.ts:949` | Separate count after receipt | E18 | PASS, boundary | Immutable receipt quantities. |
| WB13 | BR13 | `apps/api/src/modules/application/purchase/po/approval/approval.service.ts:269` | Pending remains decidable with mode off | E5 | PASS | B actions visible. |
| WB14 | BR14 | `apps/web/src/components/layout/sidebar.config.ts:748` | Approval menu requires active mode | E35; B | PASS | Pending remains findable. |
| WB15 | BR15 | `apps/web/src/features/purchase/po/components/index.tsx:43` | Equal entries, shared Local list and ready WO | E28; E15 | PASS for entries | Wizard save requirement passes the Q1 retest in WB29. |
| WB16 | BR16 | `apps/api/src/modules/application/purchase/po/settings/settings.route.ts:17` | Manage permission, forbidActAs, validation, rollout gate | E10–E12; policy route 401/403/503 tests | PASS | User identity comes from session. |
| WB17 | BR17 | `apps/api/src/modules/application/purchase/po/settings/settings.service.ts:34` | Policy transaction leaves POs untouched | E13 | PASS | H2 status/version checked. |
| WB18 | BR18 | `apps/api/src/modules/application/purchase/po/approval/approval.service.ts:121` | Shared lock, effective mode after lock | E6; E24–E26 | PASS | Shared/exclusive lock key 7302001; transaction releases locks. |
| WB19 | BR19 | `apps/web/src/features/purchase/po/components/actions/submit-dialog.tsx:75` | Observed revision; stale revision blocks action | E8; E9; E30; E31 | PASS | Rejected revision stays blocked during failed reload. |
| WB20 | BR20 | `apps/api/src/modules/application/purchase/po/po.service.ts:438` | Authorized categories before list query | E14; E15; `po.routes.test.ts` → “status=DRAFT and status=PENDING_APPROVAL are exact” | PASS | Unreadable PO category returns empty page. |
| WB21 | BR21 | `apps/web/src/features/purchase/po/components/form/po-editor.tsx:103` | Error path to step; retained form on refresh failure | E4; E32; E36; final CODE r3 | PASS, suite | Inactive/invalid warehouse and cached-data recovery inspected. |
| WB22 | BR22 | `apps/api/src/modules/application/purchase/po/settings/settings.service.ts:53` | Atomic history with actor, trimmed reason, transition | E10; E11 | PASS | Append-only service; no DB immutability trigger, existing accepted low note. |
| WB23 | AB1 | `apps/api/src/modules/application/qc/incoming/incoming.service.ts:748` | Idempotent receipt and conflicting payload | E22 | PASS, boundary | One stock effect; no new destructive replay. |
| WB24 | AB2 | `apps/api/src/modules/application/qc/incoming/incoming.service.ts:1403` | Out-of-sequence receive/decision | E20; E22 | PASS, boundary | Invalid transitions refused. |
| WB25 | AB3 | `apps/api/src/modules/application/purchase/po/approval/approval.service.ts:133` | PO version; Incoming version; retained edits | E22; `po.decision.routes.test.ts` → “409 STALE_PURCHASE_ORDER_VERSION for another version”; F reload tests | PASS | Both service conflict and frontend preservation evidence. |
| WB26 | AB4 | `apps/api/src/modules/application/qc/incoming/incoming.service.ts:545` | Direct category scope | E33; E14 | PASS | HTTP middleware plus service checks. |
| WB27 | AB5 | `apps/api/src/modules/application/purchase/po/settings/settings.route.ts:19` | Buyer cannot write policy | `approval-policy.routes.test.ts` → “returns 403 without the settings key and preserves the mode”; H1 | PASS | No frontend authority assumption. |
| WB28 | AB6 | `apps/api/src/modules/application/purchase/po/approval/approval.service.ts:130` | Stale confirmation; replay first | E8; E9; E23 | PASS | B stale Ajukan requires second click. |
| WB29 | AC19 / UI DS-F05 | `apps/web/src/features/purchase/po/components/form/po-wizard-chrome.tsx:30` | Distinct keyed Next/Save controls and explicit save intent | E29; E37; E38; native browser retest | PASS, fixed | Q1 no longer reproduces. |
| WB30 | BR18 / D14 | `apps/api/src/modules/application/purchase/internal/purchase-approval-policy.shared.ts:15` | Exclusive writer/shared submit ordering | E24; E25; E26 | PASS | Transaction-scoped advisory locks release on commit/rollback; no manual finally needed. |
| WB31 | BR20 / S22 | `apps/api/src/modules/application/purchase/po/po.service.ts:438` | Selective supplier lookup then bound supplier-ID union | E27 | PASS | Real normal-planner measurements; no repeated migration run. |
| WB32 | Layout DS-F06 | `apps/web/src/features/purchase/po/components/po-detail-header.tsx:60` | Measured header height supplies the section scroll margin | B target-heading geometry and screenshots after T25 | PASS, fixed | Q2, every available draft and issued anchor. |
| WB33 | Layout DS-L05 | `apps/web/src/components/ui/stepper.tsx:49` | Purchase wizard positions the completed-step labels within its wrapper | B fresh navigation, document geometry, and internal stepper scroll | PASS, fixed | Q3; Purchase wrapper at po-wizard-chrome.tsx:12. |

## Exact test evidence catalog

All API entries below have `(pass)` records in I, inspected in this QA session.
Frontend catalog entries belong to the passing final F suites. Those suites use mocked lower layers.

| ID | File, line, and exact test title | Mechanism |
|---|---|---|
| E1 | `apps/api/src/test/purchase/po/candidates/candidates.service.test.ts:268` → “includes DRAFT Work Orders as candidates but rejects adding them to PO” | BE/shared/migration log |
| E2 | `apps/api/src/test/purchase/po/candidates/candidates.link-currency.test.ts:60` → “AC10a: the supplier compare shows the USD draft as merge_draft and Add To PO merges into it” | BE/shared/migration log |
| E3 | `apps/api/src/test/purchase/po/po.completeness-gate.test.ts:88` → “AC27: an inactive supplier is listed; a missing warehouse and no term are not” | BE/shared/migration log |
| E4 | `apps/api/src/test/purchase/po/po.completeness-gate.test.ts:148` → “AC40: a destination warehouse in trash is listed” | BE/shared/migration log |
| E5 | `apps/api/src/test/purchase/po/po.decision.routes.test.ts:492` → “an eligible approver still decides a pending PO” | BE/shared/migration log |
| E6 | `apps/api/src/test/purchase/po/po-approval-policy-race.test.ts:171` → “a persisted enabled mode stops at pending approval over a disabled deployment flag” | BE/shared/migration log |
| E7 | `apps/api/src/test/purchase/po/po-approval-policy-race.test.ts:183` → “a persisted disabled mode refuses a submitter without the publish key” | BE/shared/migration log |
| E8 | `apps/api/src/test/purchase/po/po-approval-policy-race.test.ts:98` → “a revision from the enabled mode is rejected after the mode turns off; the draft stays” | BE/shared/migration log |
| E9 | `apps/api/src/test/purchase/po/po-approval-policy-race.test.ts:108` → “a revision from the disabled mode is rejected after the mode turns on; the draft stays” | BE/shared/migration log |
| E10 | `apps/api/src/test/purchase/po/settings/approval-policy.routes.test.ts:132` → “saves the mode, writes one history row, and logs the activity after success” | BE/shared/migration log |
| E11 | `apps/api/src/test/purchase/po/settings/approval-policy.routes.test.ts:195` → “rejects a blank, missing, or over-long reason and writes no history” | BE/shared/migration log |
| E12 | `apps/api/src/test/purchase/po/settings/approval-policy.routes.test.ts:183` → “serializes two writes on one revision: one wins and one conflicts” | BE/shared/migration log |
| E13 | `apps/api/src/test/purchase/po/settings/approval-policy.routes.test.ts:226` → “keeps the status and version of a pending PO” | BE/shared/migration log |
| E14 | `apps/api/src/test/purchase/po/po.routes.test.ts:1332` → “the pending filter hides a PO outside the viewer's category scope” | BE/shared/migration log |
| E15 | `apps/api/src/test/purchase/po/candidates/ready.routes.test.ts:185` → “counts and pages only the viewer's authorized categories” | BE/shared/migration log |
| E16 | `apps/api/src/test/qc/incoming/incoming.service.test.ts:26` → “creates one PO/SJ arrival with an allocation and no stock or receipt” | BE/shared/migration log |
| E17 | `apps/api/src/test/qc/incoming/incoming.receive.test.ts:44` → “receive 60 of PO 100 posts HOLD at the QC warehouse and keeps 40 open” | BE/shared/migration log |
| E18 | `apps/api/src/test/qc/incoming/incoming.count.test.ts:84` → “count 98 of 100 reopens 2 on the PO without legacy missing and keeps the receipt quantity” | BE/shared/migration log |
| E19 | `apps/api/src/test/qc/incoming/incoming.count.test.ts:108` → “a follow-up delivery of 2 on the same PO closes the shortage without duplicating the receipt (QC-07)” | BE/shared/migration log |
| E20 | `apps/api/src/test/qc/incoming/incoming.decision.test.ts:94` → “a counted lot is decided while another lot is still in QUANTITY_CHECK; an uncounted lot is refused” | BE/shared/migration log |
| E21 | `apps/api/src/test/qc/incoming/incoming.decision.test.ts:61` → “received 100, consumption 5, GOOD 80, REJECT 10 leaves HOLD 5 and reconciles to 100” | BE/shared/migration log |
| E22 | `apps/api/src/test/qc/incoming/incoming.receive.test.ts:144` → “an identical retry returns the first receipt; key reuse, stale versions, and a second receive are rejected” | BE/shared/migration log |
| E23 | `apps/api/src/test/purchase/po/po-approval-policy-race.test.ts:194` → “an exact replay returns the stored first response after the policy changed” | BE/shared/migration log |
| E24 | `apps/api/src/test/purchase/po/po-approval-policy-race.test.ts:232` → “a submit waits for an in-flight policy write and then rejects the old revision” | BE/shared/migration log |
| E25 | `apps/api/src/test/purchase/po/po-approval-policy-race.test.ts:261` → “a policy write waits for an in-flight submit” | BE/shared/migration log |
| E26 | `apps/api/src/test/purchase/po/po-approval-policy-race.test.ts:287` → “concurrent submits share the lock and do not block each other” | BE/shared/migration log |
| E27 | `apps/api/src/test/migration/purchase-index-plans.test.ts:408` → “actual PO list supplier-name search: selective plan, no duplicates, scoped, equal to the Prisma oracle” | BE/shared/migration log |
| E28 | `apps/web/src/test/purchase/po/components/po-list-page.test.tsx:330` → “both entries are in the menu with equal weight: Buat PO dari WO and Buat PO Manual” | Final FE suite; mocked lower layer |
| E29 | `apps/web/src/test/purchase/po/components/po-editor.wizard.integration.test.tsx:205` → “saves only from the summary and hands the saved draft to onSaved” | Final FE suite; mocked lower layer |
| E30 | `apps/web/src/test/purchase/po/components/submit-dialog.policy.test.tsx:96` → “AC31: saw Terbitkan, approval is now on: the draft stays until the buyer confirms the refreshed Ajukan” | Final FE suite; mocked lower layer |
| E31 | `apps/web/src/test/purchase/po/components/submit-dialog.policy.test.tsx:111` → “AC32: a buyer without publish access sees why, gets no action, and the draft is unchanged” | Final FE suite; mocked lower layer |
| E32 | `apps/web/src/test/purchase/po/components/po-editor.wizard.integration.test.tsx:237` → “a server completeness gap opens the step that owns the field and shows its message (AC27)” | Final FE suite; mocked lower layer |
| E33 | `apps/api/src/test/qc/incoming/incoming.routes.test.ts:235` → “create, its replay, edit, cancel, and receive return 403 without the category read key” | BE/shared/migration log |
| E35 | `apps/web/src/test/layout/sidebar-nav.test.tsx:115` → “hides the inbox when approval is off, even with pending POs (AC18)” | Final FE suite; mocked lower layer |
| E36 | `apps/web/src/test/purchase/po/components/po-wizard-page.test.tsx:236` → “with cached data the editor stays mounted, typed values survive, and a note offers a retry” | Final FE suite; mocked lower layer |
| E34 | `apps/web/src/test/purchase/po/settings/approval-policy-page.test.tsx:117` → “a revision conflict keeps the proposal, names the saved mode and needs a new apply (AC33)” | Final FE suite; mocked lower layer |
| E37 | `apps/web/src/test/purchase/po/components/po-editor.wizard.integration.test.tsx:382` → “QA Q1: the click on Lanjut at Biaya dan Termin cannot save; only a click on Simpan Draf does” | Current F suite; mocked lower layer; B corroborates |
| E38 | `apps/web/src/test/purchase/po/components/po-editor.wizard.integration.test.tsx:398` → “QA Q1: for a manual draft too, Lanjut never creates” | Current F suite; mocked lower layer; B corroborates |

## Security and CODE review

| Track | Evidence file | High/medium open in review | Result |
|---|---|---|---|
| BE | `docs/reviews/2026-11-19-purchase-flow-simplify-be-security.md` | 0 | PASS |
| FE | `docs/reviews/2026-11-19-purchase-flow-simplify-fe-security.md` | 0 | PASS |

QA found Q1 after the earlier reviews. Round 4 and the current native browser evidence close Q1.
Q2 and Q3 were found during the earlier layout retest. The T25 browser evidence below closes both findings.
Policy reasons stay in policy history. Operational logs omit reason text. Actor identity and revision are server-set.
The strict PUT body requires a trimmed reason of 1–500 characters. CAS conflicts do not write history.
Submit replay occurs before policy revision validation. A different revision under the same key conflicts.
Ready WO applies category scope before count and paging. SQL uses bound tagged templates and escaped literal wildcards.
The indexed PO search plan passed E27. Broad supplier-ID transfer and transient read snapshots remain documented low review notes.
QC services, routes, receipt, count, and decision behavior remain unchanged. The frontend addition is an optional arrival-created callback.

CODE reviewer: AGY / Gemini Hydrogen High, different family from builder Claude Sonnet Medium.
Round 1 requested changes. Round 2 approved `54e6a7d0f`; round 3 approved `bf21a05d3` and closed O7-F11.
Round 4 approved `a658bf7a0` for Q1 and layout corrections; its merge was `a9c9f7bb1`.
Records: `docs/reviews/2026-11-19-purchase-flow-simplify-code-branch-r{1,2,3,4}.md`.
The round-4 low note requested a mobile anchor-clearance check. Q2 retains the historical failure.
Round 5 approved T25 source `4ed5c687d`; integrated merge `830b35304` is retested below.
Record: `docs/reviews/2026-11-19-purchase-flow-simplify-code-branch-r5.md`. Browser evidence closes its requested geometry checks.
Round 6 approved T26 at `69cdb9700` with two low notes. Record: `docs/reviews/2026-11-19-purchase-flow-simplify-code-branch-r6.md`.
Round 7 (Codex `gpt-6-luna`) approved T27 and T28 at `a8d52d7cb` with one low note. Record: `docs/reviews/2026-11-19-purchase-flow-simplify-code-branch-r7.md`.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | medium | BB35 / WB29 | Charges-step Lanjut saved before explicit summary review. | FE | fixed in `a658bf7a0`; native retest PASS |
| Q2 | medium | BB37 / WB32 | Mobile section-anchor targets land beneath the sticky PO detail header. | FE | fixed by T25 in `4ed5c687d`; integrated native retest PASS |
| Q3 | medium | BB38 / WB33 | Wizard summary expands the mobile document to 469px at requested width 390px. | FE | fixed by T25 in `4ed5c687d`; integrated native retest PASS |
| Q4 | medium | BB38 / report after T25 (reporter not recorded) | The wizard footer used negative side margins, so its right edge and the Lanjut button were clipped. | FE | fixed by T26 in `6fd85366e`; screenshot retest PASS |
| Q5 | low | T26 screenshot | Sticky footer stops at the scroll container padding. Form content shows in the 16px (mobile) or 24px (desktop) strip below it. Existed before T26. | FE | fixed by T27 in `39a4be5f5`; browser retest PASS |

### Q1 original reproduction and impact — historical failure

1. Sign in as the test buyer.
2. Open `/purchase/po/po-cad1e30f-04c/edit?step=supplier` while the fixture remains a draft.
3. Click Lanjut to Material.
4. Click Lanjut to Biaya dan Termin.
5. Click Lanjut once.

Expected: display Ringkasan without writing. Save only after a separate Simpan Draf action.
Actual: navigate to PO detail with “Draf PO berhasil disimpan” and increment the saved version.
Repeated edits advanced versions 2→3, 3→4, and 4→5 during QA. The direct summary URL rendered correctly before the third reproduction.
A manual new draft also saved after the step-three Lanjut click, creating `po-57ebd7d4-014`.
This bypasses the agreed read-only review point. It persists purchasing data without the separate action the label promises.
It does not itself issue a PO or bypass backend authorization.

Location: `po-wizard-chrome.tsx:43` changes the same footer button from `type="button"` to `type="submit"` when the step changes.
`po-editor.tsx:265` advances the step asynchronously; `po-editor.tsx:271` accepts submit when the step is summary.
Likely mechanism: the click's native default submission sees the reused button after its type changes.
This mechanism is an inference from source and browser behavior. The repeated save and skipped review are observed facts.
The initial QA session made no fix. FE corrected it in `a658bf7a0`; the native browser retest below corroborates the correction.
Screenshots: `qa-q1-before.png` and `qa-q1-after.png`. Both were opened for visual inspection.

## Unverified cases and limitations

- AC3: no local browser USD/IDR merge comparison. E2 supplies real service evidence.
- AC6: exact 60→58 count and remainder 42 not replayed. E18 supplies the −2 invariant with 100→98.
- AC8: exact 55 GOOD / 3 REJECT / remainder 42 not replayed. E21 checks unchanged supplier coverage with different numbers.
- AC9: no browser supplier deactivation. E3 supplies real negative evidence.
- AC12: no local order-only account without publish. E7 supplies real service evidence.
- AC13: exact second shipment 42 not replayed. E19 supplies the follow-up shortage invariant with 2 units.
- AC15: receiver browser workflow not run. E17 supplies unchanged QC receive boundary evidence.
- AC16: QC count browser workflow not run. E18 supplies unchanged count boundary evidence.
- AC27: no live invalid-warehouse edit/recovery. E4 and E32 supply server and mocked UI evidence.
- AC28: this QA session did not query history directly. E10 supplies real actor/reason/transition assertions.
- AC30: no multi-category local user. E15 and F list tests supply that matrix; buyer exposes only Local.
- AC31: reverse stale-mode browser flow not run. E9/E30 supply real server and mocked UI evidence.
- AC32: order-only stale-mode browser flow not run. E7/E31 supply real server and mocked UI evidence.
- AC33: local API conflict ran. Two simultaneous manager browser forms were not used; E12/E34 supply those branches.
- Error/loading/empty screens: initial loading and ready-search empty states observed; draft empty state also appeared after submission. Failure/retry screens rely on F suites.
- Mobile layout and a limited Enter/back flow were retested below. A complete keyboard-only, screen-reader, or dark-mode walkthrough was not run.
- K6: skipped, not requested. No full integration or migration rerun occurred in QA.
- The three existing migration skips are listed above. They are not claimed as passing checks.
- This report adds no code coverage measurement. Suite counts do not prove all possible paths.

## Commands, actual conditions, and retained resources

Commands observed in this session: `bun run team:whoami`, source identity git checks, localhost curl reachability, H1, H2, and pinned Orca browser commands.
H1 exited 0 twice. H2 initially exited 1 on the wrong list-status assertion, then exited 0 after diagnosis and scratch correction.
Browser commands used goto, snapshot, click, fill, eval for read-only CSS/user-agent inspection, screenshot, and reload.
No test runner, migration, seed, external app API, push, PR, merge, or service-control command ran in this QA session.
The report is the only allowed repository edit. The coordinator remains the only ledger writer.

Initial session synthetic state, retained as history:

- Approval policy disabled. The browser manager change and H2 enable/disable changes appended test policy history.
- `po-cad1e30f-04c`: PENDING_APPROVAL, version 6, two 100-unit lines, Botol PET line allocated to WO #1.
- `po-57ebd7d4-014`: issued manual PO, 100 Tutup Botol units, SJ QA-SJ-1911-60, arrival QCI-202611-00001 for 60.
- No physical receipt, stock posting, QC count, or QC decision was performed during this browser session.
- Coordinator-owned web/API processes and test data remain running and retained.
- Buyer tab remains on Draf & WO with `wo_search=Botol&search=Pemasok`; approver tab remains on the pending PO detail.
- The original tabs were later unavailable in the retest tab inventory. Current retained page IDs are listed below.
- Screenshots and scratch evidence remain under `/tmp/purchase-flow-execute/browser/`.

## Earlier native Q1 retest and layout verification — historical checkpoint

Retest application: `a9c9f7bb1e4a3ceef09d76ed533843089a15e7a9`; FE `a658bf7a0`.
Task `task_5a5c844bf6ec`; dispatch `ctx_18f5bd83aa01`. Fresh browser tab IDs are used below.
Local web and API both returned HTTP 200. `team:whoami` returned solo mode, all positions.
No source, plan, dependency, QC UI, or service configuration changed during retest.

- Buyer tab: `21b96028-96bc-4657-8a06-4200e82fea9b`.
- Manager tab: `7d22bf69-2fd3-45bb-a10c-864718a3dbfa`.
- Accounts match the initial synthetic accounts. Passwords were piped into Orca fill through stdin.
- Browser: the same Orca embedded Chromium. Native `orca click` and `orca keypress` events exercised the form.
- Desktop wizard: actual `1609 × 979`. Other desktop layout checks: actual `1440 × 900`.
- Narrow mobile: requested `390 × 844`, scale factor 1, mobile enabled.
- List, detail, and settings measured actual `390 × 844` with document client/scroll widths `390/390`.
- Wizard summary measured layout clientWidth 390, document scrollWidth 469, inner size `469 × 1013`, visual scale about 0.8333.
- That wizard mismatch is Q3. It was reproduced after a fresh mobile navigation; it is not reported as a passing 390px screenshot.
- Screenshots, metrics JSON, scripts, and sanitized state logs are stored in `/tmp/purchase-flow-execute/browser/`.

### Q1: manual create and edit

A passive fetch wrapper recorded method, path, and status only. It recorded no request body, headers, token, or password.
`apiFetch` uses fetch at `apps/web/src/lib/api.ts:173`. The wrapper passed each request to the original fetch unchanged.
The wrapper was armed before each form walk. The empty-write evidence below applies to those armed walks.
Later layout-only pages with no wrapper are not used as proof of absent requests.
Read-only local API checks independently inspected draft count, saved version, notes, quantity, and prior PO status.

| Case | Native action and expected behavior | Actual observation | Result | Evidence under browser directory |
|---|---|---|---|---|
| Manual create | Fill supplier, warehouse, Tutup Botol quantity 12, and note. Click charges-step Lanjut once. | Ringkasan visible; URL remained `/purchase/po/new?category=LOCAL`; write list empty; persisted draft count still 0. | PASS | `retest-manual-summary.json`, `.png`; `retest-before-create.log` |
| Manual save | Click Buat Draf separately from Ringkasan. | One POST `/api/app/purchase/po`, HTTP 201; new `po-2be8b520-b90`, DRAFT version 1, quantity 12, saved note. | PASS | `retest-manual-saved.json`; `retest-after-create.log` |
| Edit | Open that new draft. Set quantity 13 and a new note. Click charges-step Lanjut once. | Ringkasan visible; URL remained `/purchase/po/po-2be8b520-b90/edit?step=supplier`; write list empty. Saved version stayed 1, quantity stayed 12. | PASS | `retest-edit-summary.json`; `retest-before-replace.log` |
| Edit save | Click Simpan Draf separately. | One PUT `/api/app/purchase/po/po-2be8b520-b90`, HTTP 200. DRAFT version became 2; quantity 13 and new note persisted. | PASS | `retest-edit-saved.json`; `retest-after-replace.log` |
| Back and keyboard | Press Enter in quantity; use Lanjut, Kembali, and Lanjut. | Enter left Material selected and made no write. Back retained quantity 13. Forward reached charges, then summary. | PASS for no-save and value retention | Armed edit monitor; browser snapshots; `retest-edit-summary.json` |

Enter in the quantity field did not advance automatically in this browser. The documented explicit Next/Back workflow remained usable.
No complete keyboard accessibility claim is made. Only the stated field and Back flow were observed.
The earlier pending and issued POs were read only. Their status and version did not change during retest.

### Layout matrix

Root width means the page root inside main, excluding the app-shell padding and vertical scrollbar.
The width measurements show full-width page roots. Inner tables and the stepper may scroll within their own containers.
Each page had exactly one h1 in the DOM. A heading scrolled outside the viewport still counts as one h1.

| Page / viewport | Main clientWidth / page-root width | Document clientWidth / scrollWidth | Other actual behavior | Result | Evidence prefix |
|---|---|---|---|---|---|
| Draf & WO desktop, 1440 × 900 | 1173 / 1125, 24px padding each side | 1440 / 1440 | One h1; ready WO and Draf groups; table scroll contained. | PASS | `retest-list-desktop` |
| Draf & WO mobile, 390 × 844 | 390 / 358, 16px padding each side | 390 / 390 | One h1; Local category; both sections present; tabs/table scroll internally. | PASS | `retest-list-mobile` |
| Wizard desktop, 1609 × 979 | 1353 / 1305, 24px padding each side | 1609 / 1609 | One h1; summary read-only; footer y890–955, inside viewport. | PASS | `retest-manual-summary`, `retest-edit-summary` |
| Wizard mobile, requested 390 × 844 | 390 / 358, 16px padding each side | 390 / 469 | One h1; footer y763–828 stays visible at main scrollTop 0 and 213. Document expands and zooms out. | FAIL, Q3 | `retest-wizard-mobile`, `retest-wizard-mobile-fresh`, `retest-wizard-mobile-wheel` |
| Issued detail desktop, 1440 × 900 | 1173 / 1125, 24px padding each side | 1440 / 1440 | One h1; main actually scrolled 650px. PO number, status, Catat Kedatangan, and section links remained visible. | PASS | `retest-detail-desktop` |
| Draft detail mobile, 390 × 844 | 390 / 358, 16px padding each side | 390 / 390 | Main actually scrolled 650px. Heading, DRAF/payment status, Terbitkan, and Ubah Draf stayed visible. Anchor clearance fails separately. | PASS for sticky header; Q2 below | `retest-detail-mobile-wheel` |
| Issued detail mobile, 390 × 844 | 390 / 358, 16px padding each side | 390 / 390 | Heading/status/arrival action visible. Clicking Baris PO hides the destination heading. | FAIL, Q2 | `retest-issued-mobile-anchor` |
| Pengaturan System desktop, 1440 × 900 | 1184 / 1136, 24px padding each side | 1440 / 1440 | One h1; full-width page and card; narrower inner form; controls visible. No setting write. | PASS | `retest-settings-desktop` |
| Pengaturan System mobile, 390 × 844 | 390 / 358, 16px padding each side | 390 / 390 | One h1; inputs, required reason, and Terapkan visible. Saved mode remained Nonaktif. | PASS | `retest-settings-mobile` |

Each evidence prefix has a `.json` metrics file and a `.png` screenshot unless marked otherwise.
`retest-edit-summary` and `retest-wizard-mobile-wheel` have metrics only. The matching summary/mobile screenshots show the same page state.
Representative screenshots were opened for visual inspection: desktop summary, mobile wizard, both list/settings sizes, desktop detail, and both mobile anchor cases.
The initial `retest-detail-mobile-scroll` and `retest-detail-desktop-wheel` attempts did not prove their intended scroll/viewport.
Their metrics showed unchanged main scrollTop or a reset viewport. The matrix uses subsequent wheel checks with confirmed geometry.
Orca's general scroll command did not scroll the nested main. Native mouse wheel events over main did; measured scrollTop proves this.

### Q2: mobile section anchor hides its heading — historical failure

1. Open the issued PO `po-57ebd7d4-014` at 390 × 844.
2. Click Baris PO in the sticky section navigation.
3. Inspect the destination and sticky header bounds.

Expected: the section title and first content remain below the sticky header.
Actual: `#po-lines` begins at y215.98; the issued header ends at y253. The Baris PO title is covered.
The draft reproduces with target y216.48 and header bottom y280.5, covering about 64px of the target.
The header, PO status, and actions themselves remain visible during scrolling.
Source: `po-detail-header.tsx:60` uses fixed `scroll-mt-40` (160px), while the mobile header wraps to 181–208.5px.
This is a navigation defect on the requested narrow layout. FE owns it; no source fix was made.
Evidence: `retest-issued-mobile-anchor.{json,png}` and `retest-mobile-anchor-lines.{json,png}`.

### Q3: mobile wizard expands the document — historical failure

1. Open `/purchase/po/po-2be8b520-b90/edit?step=summary`.
2. Set the Orca viewport to width 390, height 844, scale 1, mobile enabled.
3. Inspect document width, visual viewport, and the screenshot.

Expected: document scrollWidth equals clientWidth; the page fills the narrow viewport without extra canvas.
Actual: clientWidth 390 and scrollWidth 469. The screenshot shows extra canvas to the right and a smaller rendered page.
The visual viewport expanded to about 468px at scale 0.8333. Main itself stayed 390px wide.
The stepper navigation measured clientWidth 358 and internal scrollWidth 601; internal scrolling is expected.
A completed-step sr-only label was positioned absolutely at x466.8–467.8 outside the narrow layout.
Its ancestors, including the scrollable navigation, were statically positioned.
Relevant source: `components/ui/stepper.tsx:49` and `po-wizard-chrome.tsx:11`.
The escaped absolute label is the likely cause. This is an inference; document overflow and visual scaling are directly observed.
The defect reproduced after fresh navigation and during the edit walk. List, detail, and settings stayed at document width 390.
FE owns Q3. No DOM styles or source were modified to hide the overflow.
Evidence: `retest-wizard-mobile-fresh.{json,png}` and `retest-wizard-mobile.{json,png}`.

### Retest conditions, unchanged records, and limitations

- `retest-before-state.log`: previous pending PO PENDING_APPROVAL v6; previous issued PO ORDERED v3; zero drafts.
- `retest-before-create.log`: still zero drafts after manual Next reached summary.
- `retest-before-replace.log`: new draft still DRAFT v1, quantity 12, original note after edit Next reached summary.
- `retest-final-state.log`: previous pending remains PENDING_APPROVAL v6; previous issued remains ORDERED v3; new draft is DRAFT v2, quantity 13.
- The new draft note is “QA Q1 retest edited only on save”. No old PO, policy mode, arrival, stock, count, or QC decision was written.
- No full integration or frontend suite was rerun by QA. I and current F are coordinator-owned evidence, read in this session.
- Initial AC limitations and three migration skips remain as listed above. Their evidence scope has not expanded.
- The initial automated text wait used the wrong case; another wait expected “dibuat” while the actual toast said “disimpan”.
- QA stopped those waits and used the actual DOM, selector waits, network metadata, and saved-state checks. These were probe issues, not application failures.
- Source checks found no BE/shared delta since the earlier integrated evidence and no application delta after the reviewed merge.
- No external application resource, helper worker, merge, push, PR, dependency, seed, or service-control action was used in retest.
- Current tabs remain open: buyer `21b96028-96bc-4657-8a06-4200e82fea9b` on issued detail; manager `7d22bf69-2fd3-45bb-a10c-864718a3dbfa` on settings.
- The manager login replaced the shared refresh cookie. Per-tab in-memory sessions were checked through their visible actor and authorized actions.
- Coordinator services and test data remain running. The coordinator remains the only plan-ledger writer.

## Integrated T25 browser retest — 2026-11-19

Application HEAD: `830b3530408342762bd13a5185861995aec3b2d9`. Source fix: `4ed5c687d`, Gemini O7 round 5 APPROVED.
Task: `task_140bc868c0be`. Dispatch: `ctx_e7fd724e084e`. QA: Codex, solo mode, all positions.
Only this report changed in the repository. No source, plan, API, shared contract, or synthetic business data changed.
The earlier failure sections remain historical evidence. This section records the current disposition.

### Environment and observation scope

- Local synthetic web `http://127.0.0.1:3331` and API `http://127.0.0.1:3330` remained coordinator-owned.
- Browser: Orca embedded Chromium. New pinned page: `481c8a8b-3453-4fc4-9650-02cab18b7aa8`.
- Existing retest tabs were absent. The restored cookie initially authenticated the synthetic approver.
- QA used native logout and buyer login before testing. Password entry used stdin; no credential appears in evidence.
- Auth logout/login calls changed session state only. These are separate from the zero business API writes reported below.
- Desktop viewport: actual 1368 × 900 CSS pixels, device scale 1, mobile disabled.
- Mobile viewport: actual 390 × 844 CSS pixels, device scale 1, mobile enabled after every navigation.
- Browser actions used native anchor clicks and mouse-wheel input. No DOM style or layout override was applied.
- Each page was armed with the passive fetch monitor before the tested actions. It recorded method, path, and status only.
- Every `t25-*.json` records `writes: []` for non-GET `/api/app/` requests during the armed observation.
- Navigation/bootstrap preceded each monitor. Therefore the monitor does not claim complete network capture across document reloads.
- No save, publish, approval, policy, arrival, stock, count, or QC action was submitted.
- Prior integrated suites and Q1 explicit-save evidence remain unchanged. No build, test suite, migration, or seed ran here.
- Evidence files are under `/tmp/purchase-flow-execute/browser/`. Each screenshot prefix below has matching JSON and PNG.

### Desktop screenshot case: PASS

The issued detail was opened fresh at 1368 × 900. Native wheel input scrolled the main container to 650px.
Main rect: x256, top56, width1112, height844, bottom900. Main clientWidth/scrollWidth: 1101/1101.
Header rect: x256, top56, width1101, height141, bottom197. Header.top equals main.top at 56px.
The facts rect moved to top−433, bottom−267.34. No facts appeared above the sticky header in the inspected screenshot.
The PO title, DIPESAN/BELUM DIBAYAR badges, Catat Kedatangan action, and section navigation remained visible.
Document clientWidth/scrollWidth: 1368/1368. Exactly one h1 remained.
Evidence: `t25-issued-desktop-before.json` and `t25-issued-desktop-scroll.{json,png}`.

### Q2: every available mobile section anchor — PASS

Each row represents a native click on the named section link at actual 390 × 844.
Main rect stayed top56, bottom844, width390. Document clientWidth/scrollWidth stayed 390/390.
Heading rects measure the visible card title inside each target section, rather than the section wrapper alone.
All measured heading tops exceed header.bottom. Every target heading remains within the viewport.

| Detail / visible target heading | Main scrollTop | Header top–bottom | Section top | Heading top–bottom | Clearance | Evidence prefix |
|---|---:|---:|---:|---:|---:|---|
| Draft / Baris PO | 307 | 56.00–264.50 | 281.48 | 302.48–322.48 | 37.98 | `t25-draft-lines` |
| Draft / Rincian Akuntansi | 784 | 56.00–264.50 | 281.36 | 302.36–322.36 | 37.86 | `t25-draft-charges` |
| Draft / Riwayat | 857 | 56.00–264.50 | 730.36 | 751.36–771.36 | 486.86 | `t25-draft-history` |
| Issued / Baris PO | 308 | 56.00–237.00 | 252.98 | 273.98–293.98 | 36.98 | `t25-issued-lines` |
| Issued / QC Incoming dan Sisa Supplier | 654 | 56.00–237.00 | 252.53 | 273.53–293.53 | 36.53 | `t25-issued-receiving` |
| Issued / Rincian Akuntansi | 995 | 56.00–237.00 | 252.53 | 273.53–293.53 | 36.53 | `t25-issued-charges` |
| Issued / Riwayat Persetujuan | 1422 | 56.00–237.00 | 347.53 | 368.53–388.53 | 131.53 | `t25-issued-approval` |
| Issued / Riwayat | 1422 | 56.00–237.00 | 568.53 | 589.53–609.53 | 352.53 | `t25-issued-history` |

The draft exposes Baris PO, Biaya dan Termin, and Riwayat. It exposes no Penerimaan or Persetujuan navigation link.
The issued detail exposes all five links. Short remaining content limits scrolling for the final anchors; their headings remain visible.
Draft header height is 208.5px; issued height is 181px. Computed section scroll margins are 225px and 197px respectively.
Title, status, and available actions stayed visible. Draft actions remained Terbitkan PO and Ubah Draf; neither was submitted.

### Q3: fresh mobile wizard summary — PASS

Fresh URL: `/purchase/po/po-2be8b520-b90/edit?step=summary`. Actual viewport: 390 × 844.
Document clientWidth/scrollWidth stayed 390/390 before and after horizontal and vertical wheel input.
Visual viewport remained 390 × 844 at scale 1. Exactly one h1 remained in all three observations.
Stepper nav rect: x16–374, top172–248. Its clientWidth/scrollWidth: 358/601.
Horizontal wheel input moved nav.scrollLeft from 0 to 243 while document width and main.scrollTop remained unchanged.
The horizontal overflow remained inside the nav. The page did not expand or zoom out.
Vertical wheel input then moved main.scrollTop from 0 to 213. Footer rect remained x0–390, top763–828.
Kembali rect: x16–109.38, top776–816. Simpan Draf rect: x253.31–374, top776–816.
Both controls remained enabled and inside the viewport. Native Kembali was exercised in the Q1 no-save check below.
Simpan Draf was not clicked. The development-tools launcher overlaps its far-right edge; its left and center remain exposed.
Evidence: `t25-wizard-fresh`, `t25-wizard-stepper-scroll`, and `t25-wizard-main-scroll`, each with JSON and PNG.

### Q1 quick no-save check and retained fixture

At 390 × 844, QA opened the saved draft summary, clicked Kembali, then clicked Lanjut once.
Charges returned to Ringkasan without saving. Other wizard steps computed display none; the summary showed supplier, material, and charges.
The armed monitor recorded no business API write. The draft stayed DRAF, version 2, with quantity 13 and total Rp27.300.
Evidence: `t25-q1-charges.json`, `t25-q1-summary.{json,png}`, and `t25-q1.log`.
This supplements the earlier Q1 PASS. It does not repeat manual creation or explicit-save testing.

| Synthetic PO | Prior retained status/version | Final browser status/version | Result | Evidence |
|---|---|---|---|---|
| `po-2be8b520-b90` | DRAFT v2 | DRAF v2, quantity 13 | unchanged | `t25-draft-mobile-before.json`; `t25-final-draft.json` |
| `po-57ebd7d4-014` | ORDERED v3 | DIPESAN v3 | unchanged | `t25-issued-desktop-before.json`; `t25-final-issued.json` |
| `po-cad1e30f-04c` | PENDING_APPROVAL v6 | MENUNGGU PERSETUJUAN v6 | unchanged | prior `retest-final-state.log`; `t25-final-pending.json` |

Final states were read from rendered status badges and the Fakta utama version field. QA opened no direct database connection.
The pending baseline comes from prior retained evidence; its final status/version matches that evidence.
Screenshots were inspected for desktop scroll, both mobile Baris PO targets, and fresh/scrolled wizard summary.
All anchor metrics and screenshots were retained. The browser tab remains on the draft detail as the synthetic buyer.
The first scratch driver stopped while formatting an empty draft approval section. No application action failed.
QA corrected only the scratch formatter, then resumed the draft checks. The trace remains in `t25-results.log`.
The scratch scripts and evidence remain outside the repository. Services and synthetic purchasing records remain preserved.

## T26 wizard footer check — 2026-11-19

Source: `6fd85366e` removes `-mx-4 md:-mx-6` and the matching side padding from the footer. It adds `w-full min-w-0`.
Browser: local synthetic app, Chromium. Codex took the screenshots; Claude Code inspected them for this record.
No geometry JSON was saved for T26. The result below comes from the screenshots only.

| Viewport | Step | Observation | Result | Evidence |
|---|---|---|---|---|
| 1368 × 900 | Material | Footer spans the form card. Kembali and Lanjut are fully inside the viewport. | PASS | `t26-wizard-footer-desktop.png` |
| 390 × 844 | Supplier dan Tujuan | Footer spans the form card. Kembali and Lanjut are fully inside the viewport. | PASS | `t26-wizard-footer-mobile.png` |

The development-tools launcher overlaps the right corner of Lanjut on desktop. It exists only in the dev build.
Both screenshots show a strip below the footer where form content scrolls (Q5, low).
No save action ran in this check.

## T27 wizard footer inset check — 2026-11-19

Application HEAD: `a1850465f`. Local synthetic app: web `127.0.0.1:3331`, API `127.0.0.1:3330`, DB `flamboyan_purchase_flow_qa`, Redis 15.
Browser: Orca embedded Chromium, new page `b8013d05-0901-42da-9ed7-9549593c3723`, synthetic buyer session.
Page: draft `po-2be8b520-b90`, step `material`. Native wheel input only; no DOM style override. No save action ran.
The shorter viewport makes the footer stick mid-scroll. A case scrolled to the end does not prove the inset.

| Viewport | Main scrollTop / max | Footer bottom | Main bottom | Gap | Document client/scroll width | Result | Evidence |
|---|---:|---:|---:|---:|---|---|---|
| 1368 × 600 | 120 / 327 | 600 | 600 | 0 | 1368 / 1368 | PASS | `t27-after-mid-desktop` |
| 390 × 600 | 120 / 376 | 600 | 600 | 0 | 390 / 390 | PASS | `t27-after-mid-mobile` |
| 1368 × 900 | 27 / 27 (end) | 900 | 900 | 0 | 1368 / 1368 | PASS | `t27-after-desktop` |
| 390 × 844 | 132 / 132 (end) | 844 | 844 | 0 | 390 / 390 | PASS | `t27-after-mobile` |

Kembali and Lanjut stay inside the viewport in every case. Evidence files are under `/tmp/purchase-flow-execute/finish/browser/`, each with JSON and PNG.
Before T27, the T25 mobile retest measured footer bottom 828 at viewport height 844 (gap 16px), and the T26 desktop screenshot shows a 24px strip.

## T28 main-inherited web tests — 2026-11-19

Seven web tests failed on `origin/main` `79c87c4f7` and on the merged branch. T28 (`a1850465f`) adds docs copy for two integration endpoints and updates three tests.
Coordinator rerun at `a8d52d7cb`: web logic 3,002 of 3,002 and UI 2,097 of 2,097 pass. This is outside the Purchase acceptance scope.

## Full live browser E2E and full code review fixes — 2026-11-19

Requested by the user after PR #355 opened. Application code: `6f70f2ce9` for the E2E run; fixes T30 in `018555870`, `2c8f2e678`, `c9c9901bc`.
Browser: Orca embedded Chromium through the Orca browser CLI. QA agent: Claude Sonnet. Database `flamboyan_purchase_flow_qa`, Redis 15.
The agent ran its own API (3340) and web (3341) on the same QA database, with `PURCHASE_PO_APPROVAL_POLICY_WRITES_ENABLED` on; the coordinator's 3330 API had the gate off. It stopped both at the end.
Extra synthetic fixtures: accounts `qa-purchase-nopub` and `qa-purchase-multi`; suppliers QA-SUP-MIX, QA-SUP-OFF, QA-SUP-NEW; RMs QA-004..QA-010, QA-101..QA-110; drafts per AC (`/tmp/purchase-flow-execute/e2e/fixtures.json`). The approval policy was restored to Nonaktif.
A second manager in AC24, AC31–AC33 acted through the API, because Orca tabs share one cookie jar. Refusal checks for AC2, AC9, AC12, AC21, AC34 were also made with direct requests.
QC-only AC5–AC8, AC13, AC15, AC16 were out of scope. Full report: `/tmp/purchase-flow-execute/e2e/REPORT.md`; evidence `ac*-*.{png,json}` in the same folder.

| AC | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|
| AC1 | Ready WO QA-110 (100) > Pilih supplier > Tambah ke PO > Lanjut x3 > Simpan Draf | Draft keeps WO ref | Wizard opened "Dari WO"; summary "WO #7"; only POST add-to-draft then one PUT on Simpan | PASS | ac1-* |
| AC2 | WO QA-007 (DRAFT) | Not allocatable | Absent from list; direct POST add-to-draft = 403 (generic "tidak memiliki akses") | PASS (API for refusal) | ac2-* |
| AC3 | USD RM QA-005, IDR RM QA-004, supplier with IDR+USD drafts | Only same-currency draft | USD -> po-1fac5fe8 (kurs 16.000); IDR -> po-2172ffbc; merge persisted in USD draft | PASS | ac3-* |
| AC4 | Issued PO 100, Catat Kedatangan SJ 60 | active 60, remainder 100 | Coverage table 60 / 100 | PASS | ac14-* |
| AC9 | Draft, supplier soft-deleted, open Terbitkan | Names supplier, stays draft | Dialog + banner "Supplier tidak aktif atau belum dipilih", confirm disabled; API 422 PO_INCOMPLETE | PASS | ac9-* |
| AC10 | Mode on, Ajukan Persetujuan | Pending | MENUNGGU PERSETUJUAN | PASS | ac10-* |
| AC11 | Mode off, Terbitkan PO | Issued | PO-202611-0003 DIPESAN | PASS | ac11-* |
| AC12 | No-publish buyer, mode off | Stays draft | No submit button, "Anda tidak punya akses menerbitkan PO"; API 403, draft | PASS | ac12-* |
| AC14 | SJ QA-SJ-E2E-60, Gudang QC Uji | Arrival linked | Toast "Kedatangan QCI-202611-00002 (SJ ...) tersimpan"; coverage refreshed | PASS | ac14-* |
| AC17 | Approver, mode off, pending detail | Approval actions | Setujui PO, Minta Koreksi | PASS | ac17-* |
| AC18 | Approver sidebar mode off vs on | Menu hidden off | Off: no "Approval PO"; on: "Approval PO 3" | PASS | ac18-* |
| AC19 | Buat PO menu | Both paths | "Buat PO dari WO" (focuses WO section) and "Buat PO Manual" (wizard) | PASS | ac19-* |
| AC20 | Settings UI: enable, then disable with reason, reload | Disabled persists | "Mode saat ini: Nonaktif" after reload | PASS | ac20-* |
| AC21 | Buyer: /system-settings, direct PUT | Refused | UI redirects to Dashboard, no menu; PUT 403, policy unchanged (API for the PUT) | PASS | ac21-* |
| AC22 | UI disable with 3 pending POs | Status kept | All PENDING_APPROVAL, versions unchanged | PASS | ac22-* |
| AC23 | Mode on, buyer Ajukan | Pending | Pending | PASS | ac23-* |
| AC24 | Ajukan dialog open, mode flipped off (API, other manager), confirm | Stays draft, ask Terbitkan | Draft; dialog became "Terbitkan PO" with reconfirm notice; 2nd confirm issued | PASS | ac24-* |
| AC25 | Pending tab (buyer, approver) | Only pending, opens | Only pending POs; row opens detail | PASS | ac25-* |
| AC26 | Local-only buyer vs Import pending PO | Absent | Absent; multi-category user sees it under Impor | PASS | ac26-*, ac30-views |
| AC27 | Saved warehouse soft-deleted | Detail names issue; wizard highlights, keeps values | Detail "Gudang tujuan wajib dipilih"; wizard step 1 shows error under field and raw slug | PASS with defects (below) | ac27-* |
| AC28 | UI change with reason | History actor/reason/before/after | DB row rev 11: approver, reason, true->false (no UI to view history) | PASS (DB read) | ac28-history.json |
| AC29 | /purchase/po | Draf & WO both groups | Default tab; WO above Draf PO | PASS | ac29-ac30-list-desktop |
| AC30 | Multi-category user: Lokal / Impor | Scoped groups | Lokal: 3 WO + local drafts; Impor: QA-003 + import draft | PASS | ac30-* |
| AC31 | Terbitkan dialog open, mode on, confirm | Stays draft, Ajukan | Draft; dialog "Ajukan Approval" with reconfirm notice | PASS | ac31-* |
| AC32 | No-publish buyer, stale Ajukan, mode off | Reason shown, draft unchanged | "Anda tidak punya akses menerbitkan PO", no confirm button | PASS | ac32-* |
| AC33 | Settings page stale, other manager (API) saves, UI Terapkan | Conflict, reload | Alert, mode reloaded to Aktif, reason kept (27/500) | PASS (2nd manager via API) | ac33-* |
| AC34 | Blank / spaces reason | Refused, no history | Native required bubble; spaces -> "Alasan perubahan wajib diisi"; API 400; no history row | PASS | ac34-* |

### Findings from this run

| ID | Severity | Finding | Status |
|---|---|---|---|
| Q6 | medium | AC27: the wizard showed an inactive saved warehouse as a raw slug with "wajib dipilih" and no invalid state. | fixed by T30; coordinator browser recheck PASS on `c9c9901bc` |
| Q7 | low | AC34: an empty reason showed the native English bubble. | fixed by T30 (`noValidate`); browser recheck PASS |
| Q8 | low | The submit confirm did nothing about 1.5 s after opening. | not a defect: the button is disabled with "Memuat pengaturan..." until the policy loads |
| Q9 | low | Policy writes returned 503 on an API without the rollout gate. | not a defect: documented rollout (`api.md:52`); PR rollout note |

### Coordinator browser rechecks of T30 (Orca tabs, visible to the user)

| Check | Commit | Result | Evidence |
|---|---|---|---|
| AC27 inactive warehouse label, message, invalid state | `018555870` | PASS | `/tmp/purchase-flow-execute/finish/browser/t30-ac27-wizard.*` |
| Summary shows "Tanpa biaya tambahan" and "Non-PPN" (S09-F1) | `018555870` | PASS | `t30-summary.*` |
| AC34 empty reason: "Alasan perubahan wajib diisi", no native bubble, no PUT | `018555870` | PASS | `t30-ac34.*` |
| Neutral "(tidak tersedia)" label; another warehouse clears the error (R2-F2, R2-F3) | `2c8f2e678` | PASS | `t30r2-*` |
| Back to the rejected warehouse restores the error (R3-F2) | `c9c9901bc` | PASS | `t30r3-*` |

No save or publish ran in the coordinator rechecks.

User black-box sign-off renewed on `c9c9901bc`: Mikael answered `ya` after T30, 2026-11-19.

## Self-review and hand-off

- [x] AC1–AC34 retain acceptance evidence; original numeric and browser limitations remain explicit.
- [x] BR1–BR22 and AB1–AB6 retain white-box evidence.
- [x] Q1 remains PASS; the additional no-save check leaves the draft unchanged.
- [x] T25 desktop geometry confirms header.top equals main.top at 56px after actual scrolling.
- [x] Every available draft and issued mobile anchor clears the sticky header.
- [x] Fresh mobile wizard document width stays 390px; stepper scroll remains internal; footer controls remain usable.
- [x] Q2 and Q3 are closed by integrated browser evidence. No high or medium finding remains open.
- [x] Q4 is closed by T26 screenshots. Q5 is closed by T27 browser measurements.
- [x] No business API write was observed during armed checks. All three retained PO status/version pairs remain unchanged.
- [x] Evidence distinguishes historical failures, current browser checks, integrated suites, and mocked frontend suites.
- [x] User black-box sign-off received: Mikael answered `ya` at the end stop, 2026-11-19, after T27 and T28.

QA self-review: Codex, 2026-11-19; T26–T28 checks by Claude Code. Result: PASS after the user black-box sign-off.
T19–T21 browser retesting passes on `830b35304`. Q1, Q2, and Q3 have no remaining observed failure.
Independent QA evidence review and branch closure remain with the coordinator. Do not sign on the user's behalf.
