# QA: Purchase flow simplify

Date: 2026-11-19 · Branch: `feature/purchase-flow-simplify`
Plan: [Purchase flow](../plans/2026-11-19-purchase-flow-simplify.md)
Modules: [Purchase flow requirements](../modules/purchase/flow-simplify/README.md)
Application ancestry and report checkpoint: `eceaabd233a7f2ee69c49bbc94b6bd33fbe7ae04` · Application code: `81e675d8a08a862253bd2448783ebb429384e130`
Team mode: solo · QA holder: Codex, dispatched QA session for Mikael
Result: FAIL · Sign-off: pending

One medium finding blocks the QA gate. Clicking “Lanjut” on wizard step three saves before the summary is reviewed.
T19–T21 produced this report. T22, independent Gemini QA review, user sign-off, push, and PR remain with the coordinator.
Task: `task_94ab69e39d56` · Dispatch: `ctx_c9497062d984`.

## Environment and context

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
| F | `/tmp/purchase-flow-execute/o7-final-frontend.log`: 2,917 logic and 2,058 UI tests passed. Architecture 10 tests passed. Production build passed. |
| F caveats | Two existing convention warnings: forecast 414-line component and integration-client local schema. Build emits third-party directive warnings. |
| Final scan | Same final FE log: `security-quality: PASS (150 changed files, 2 security scope(s))`; strict parity: 0 error, 0 warn. |
| Source identity | `git merge-base --is-ancestor 81e675d8a08a HEAD` exited 0. `git diff --quiet 81e675d8a08a HEAD -- apps packages` exited 0. |
| BE continuity | `git diff ed5ce43c8663 81e675d8a08a -- apps/api packages/shared --stat` was empty. Existing integrated BE evidence applies to this source. |
| B search | Ready search NO_QA_MATCH showed an empty message; Botol restored the 25-unit remainder. Independent draft search updated `search=Pemasok`. |
| H1 | `bun /tmp/purchase-flow-execute/browser/qa-api.ts`: exit 0. Ready Local scope 200; buyer settings PUT 403; blank reason 400; mode/revision unchanged. |
| H2 | `bun /tmp/purchase-flow-execute/browser/qa-extended.ts`: corrected probe exited 0. Missing auth 401, ready Import 403, take 101 gives 400, unmatched search empty. |
| H2 writes | Enabled policy; submitted linked draft to PENDING_APPROVAL; stale manager write 409; disabled policy; pending status/version unchanged. |
| H2 correction | Initial probe stopped at an incorrect 403 expectation for the PO list. Code returns 200 with empty items/total for an unreadable category. |
| H2 diagnosis | QA corrected only the scratch assertion to expect 200 and zero rows, then reran. No production change occurred. |
| H2 distinction | The script's “category IMPORT requests 403” message refers to ready WO. The PO list returned 200 with zero items and total. |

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
| BB19 | AC19 | B/F main | Open Buat PO menu; enter WO and manual paths. | Both entries available equally. | Both entries appeared. WO opened persisted edit; manual opened new wizard. Summary save has Q1. | PASS for entry paths | `qa-draft-wo.png`; E28 |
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
| BB35 | AC19 / UI DS-F05 | B wizard | Enter valid draft; reach Biaya dan Termin; click Lanjut once. | Show Ringkasan; save only after explicit save. | Directly saved and navigated to detail. Repeated on edit and manual create. | FAIL | Q1; `qa-q1-before.png`, `qa-q1-after.png` |
| BB36 | AC1 / UI | B CSS | Inspect wizard fields at Material and direct summary URL. Navigate back. | One visible step; hidden controls remain hidden; values persist. | Hidden sections computed display none. Summary had zero visible editable controls and retained WO #1. Back retained entered data. | PASS | `qa-summary-direct.png`; browser CSS read |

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
| WB15 | BR15 | `apps/web/src/features/purchase/po/components/index.tsx:43` | Equal entries, shared Local list and ready WO | E28; E15 | PASS for entries | Wizard save requirement fails separately in WB29. |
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
| WB29 | AC19 / UI DS-F05 | `apps/web/src/features/purchase/po/components/form/po-wizard-chrome.tsx:43` | Charges→summary button changes type | E29 passes in mocked UI; browser B fails | FAIL | Q1. Mocked UI did not reproduce native default submission. |
| WB30 | BR18 / D14 | `apps/api/src/modules/application/purchase/internal/purchase-approval-policy.shared.ts:15` | Exclusive writer/shared submit ordering | E24; E25; E26 | PASS | Transaction-scoped advisory locks release on commit/rollback; no manual finally needed. |
| WB31 | BR20 / S22 | `apps/api/src/modules/application/purchase/po/po.service.ts:438` | Selective supplier lookup then bound supplier-ID union | E27 | PASS | Real normal-planner measurements; no repeated migration run. |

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

## Security and CODE review

| Track | Evidence file | High/medium open in review | Result |
|---|---|---|---|
| BE | `docs/reviews/2026-11-19-purchase-flow-simplify-be-security.md` | 0 | PASS |
| FE | `docs/reviews/2026-11-19-purchase-flow-simplify-fe-security.md` | 0 | PASS |

QA found Q1 after those reviews. Their PASS verdicts do not close Q1.
Policy reasons stay in policy history. Operational logs omit reason text. Actor identity and revision are server-set.
The strict PUT body requires a trimmed reason of 1–500 characters. CAS conflicts do not write history.
Submit replay occurs before policy revision validation. A different revision under the same key conflicts.
Ready WO applies category scope before count and paging. SQL uses bound tagged templates and escaped literal wildcards.
The indexed PO search plan passed E27. Broad supplier-ID transfer and transient read snapshots remain documented low review notes.
QC services, routes, receipt, count, and decision behavior remain unchanged. The frontend addition is an optional arrival-created callback.

CODE reviewer: AGY / Gemini Hydrogen High, different family from builder Claude Sonnet Medium.
Round 1 requested changes. Round 2 approved `54e6a7d0f`; round 3 approved `bf21a05d3` and closed O7-F11.
Records: `docs/reviews/2026-11-19-purchase-flow-simplify-code-branch-r{1,2,3}.md`.
The branch contains the reviewed FE delta through merge `81e675d8a08a`.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | medium | BB35 / WB29 | Charges-step Lanjut saves immediately, bypassing explicit review and save from summary. | FE | open |

### Q1 reproduction and impact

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
No fix was made. FE must reproduce with real native browser submission, fix it, and request QA retest.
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
- Mobile, keyboard-only, screen-reader, and dark-mode walkthroughs were not run.
- K6: skipped, not requested. No full integration or migration rerun occurred in QA.
- The three existing migration skips are listed above. They are not claimed as passing checks.
- This report adds no code coverage measurement. Suite counts do not prove all possible paths.

## Commands, actual conditions, and retained resources

Commands observed in this session: `bun run team:whoami`, source identity git checks, localhost curl reachability, H1, H2, and pinned Orca browser commands.
H1 exited 0 twice. H2 initially exited 1 on the wrong list-status assertion, then exited 0 after diagnosis and scratch correction.
Browser commands used goto, snapshot, click, fill, eval for read-only CSS/user-agent inspection, screenshot, and reload.
No test runner, migration, seed, external app API, push, PR, merge, or service-control command ran in this QA session.
The report is the only allowed repository edit. The coordinator remains the only ledger writer.

Final synthetic state:

- Approval policy disabled. The browser manager change and H2 enable/disable changes appended test policy history.
- `po-cad1e30f-04c`: PENDING_APPROVAL, version 6, two 100-unit lines, Botol PET line allocated to WO #1.
- `po-57ebd7d4-014`: issued manual PO, 100 Tutup Botol units, SJ QA-SJ-1911-60, arrival QCI-202611-00001 for 60.
- No physical receipt, stock posting, QC count, or QC decision was performed during this browser session.
- Coordinator-owned web/API processes and test data remain running and retained.
- Buyer tab remains on Draf & WO with `wo_search=Botol&search=Pemasok`; approver tab remains on the pending PO detail.
- Buyer and approver tabs remain open at the IDs above. No external resource or helper worker is held.
- Screenshots and scratch evidence remain under `/tmp/purchase-flow-execute/browser/`.

## Self-review and hand-off

- [x] AC1–AC34 each have a black-box evidence row.
- [x] BR1–BR22 and AB1–AB6 each have a white-box row.
- [x] Evidence mechanisms distinguish local browser, local HTTP, real integrated suites, and mocked frontend suites.
- [x] Findings include severity, reproduction, expected/actual behavior, source location, and owner.
- [x] Skipped tests and unverified browser/numeric cases are stated individually.
- [x] No password, token, cookie, reset link, or unrelated account screenshot appears in the report evidence.
- [ ] Every BB and WB row is PASS: Q1 remains open.
- [ ] No high or medium finding is open: Q1 is medium.
- [ ] User black-box sign-off received.

QA report self-review: Codex, 2026-11-19. Result remains FAIL, not PENDING sign-off.
Hand off this report to the coordinator for independent Gemini QA evidence review and FE correction of Q1.
T22/O8 and user sign-off must wait for correction, verification, and QA retest. Do not sign on the user's behalf.
Lessons: no production correction made; Q1 and the scratch assertion diagnosis are recorded here for coordinator disposition.
