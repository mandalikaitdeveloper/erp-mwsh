# QA: Purchase ready WO endpoint removal

Date: 2026-11-20 · Branch: `bugfix/purchase-wo-ready-duplicate` · Plan: [2026-11-20-purchase-ready-wo-endpoint-removal](../plans/2026-11-20-purchase-ready-wo-endpoint-removal.md)
Modules: [purchase flow-simplify](../modules/purchase/flow-simplify/README.md)
Head commit: `4e5641e9d` (application code equal to `d8f9647b5`) · Base commit: `59d5e2216` · Team mode: solo · QA holder: claude:sonnet-5-5 (QA session, positions QA)
Result: PASS · Sign-off: Mikael Aditya N (user black box, solo), 2026-11-20, on `586435cd5`

Scope (plan N5): 29 Purchase examples and 17 Purchase rules. Fresh: AC1, AC2, AC3, AC29, AC30, AC35, AC36 and BR1, BR15, BR23. Carried: 22 ACs and 14 BRs from [2026-11-19-purchase-flow-simplify](2026-11-19-purchase-flow-simplify.md). The QA final review round is not part of this report. The orchestrator runs it.

## Environment

- API: `http://localhost:3000` · Web: `http://localhost:3001` (Vite, started by the coordinator; not started or stopped by QA) · Database: `flamboyan` (restored production dump, development only; no write action was made).
- The web server serves files from the worktree `ERP-FLAMBOYAN-purchase-ready-wo-be` (asset paths in the network log). **[Kemungkinan Besar]** its code equals the head: `git diff 389548f22 HEAD -- apps packages` shows only the Postman file (39 deletions).
- Account: `qa-purchasing@flamboyan.local` (Purchasing, read access to Fragrance, Impor, Lokal; no draft capability, so no "Buat PO" menu). No password in this report.
- Tools: Orca embedded browser (split pane beside the QA terminal), `orca eval` for one `fetch`, vitest. Screenshots: `/tmp/purchase-ready-wo-removal/qa/`.
- Periods used: Nov 2026 (default) and Okt 2026.
- Test evidence from the O7 baseline on `d8f9647b5` (not rerun, code unchanged): api test 6431 pass 0 fail; shared 1575 pass; web logic 2991 pass; web `test:ui` 2087 pass; parity strict 0 error; `check:security` PASS (35 files). QA reran one test file: `bun run --cwd apps/web test:ui src/test/purchase/po/components/po-list-page.test.tsx` → 46 pass, exit 0 (`/tmp/purchase-ready-wo-removal/qa/ui-test.log`). QA ran no API test (the API test slot belongs to another worktree).

## Black box

### Fresh cases

AC1–AC3 are write cases. No write action ran in the browser. They use the automated tests and the 2026-11-19 browser evidence.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | Allocate 100 units from an approved WO; reopen the merged draft | Draft keeps the WO reference | Not repeated in the browser (write). 2026-11-19 BB1: draft gained the line, allocation 100, WO #1. Changed code does not touch the allocation service; the candidate list service test still passes in the O7 baseline | PASS (carried browser + suite) | 2026-11-19 BB1; `apps/api/src/test/purchase/po/candidates/candidates.service.test.ts` → “includes DRAFT Work Orders as candidates but rejects adding them to PO” |
| BB2 | AC2 | negative | Request allocation of a DRAFT WO | System rejects it | Same test asserts the rejection (`ForbiddenError`). The DRAFT rows of Lokal Nov 2026 are listed in the card, and their action is approve, not add | PASS (suite) | same test; 2026-11-19 BB2; `/tmp/purchase-ready-wo-removal/qa/ac30-lokal.png` (rows with status DRAFT) |
| BB3 | AC3 | boundary | One supplier with IDR and USD drafts; add a USD-linked RM | Only the USD draft is eligible | Suite only; not in the diff | PASS (suite) | `apps/api/src/test/purchase/po/candidates/candidates.link-currency.test.ts` → “AC10a: the supplier compare shows the USD draft as merge_draft and Add To PO merges into it”; 2026-11-19 BB3 |
| BB4 | AC29 | main | Log in, open `/purchase/po` (tab Draf & WO, Semua kategori) | Two sections only: "Kebutuhan dari WO" (one card per category) and "Draf PO"; no "WO Siap Dibeli" | Sections `Kebutuhan dari WO`, `Draf PO`. H2: Kebutuhan dari WO (Fragrance), (Impor), (Lokal), Draf PO. Text "WO Siap Dibeli" absent | PASS | `/tmp/purchase-ready-wo-removal/qa/ac29-two-sections.png` |
| BB5 | AC29 | boundary (UI test) | Component test of the page | Two regions, no ready section | 46 tests pass | PASS | `apps/web/src/test/purchase/po/components/po-list-page.test.tsx` → “the page renders Kebutuhan dari WO and Draf PO, and no WO Siap Dibeli” |
| BB6 | AC30 | main | Select tab Lokal (Nov 2026) | Both sections show only Lokal | Heading "Kebutuhan dari WO (Lokal)": 18 data rows, all LOCAL, all DRAFT. "Draf PO" shows the empty state "Belum ada draf PO" (no Lokal draft in the dump) | PASS | `/tmp/purchase-ready-wo-removal/qa/ac30-lokal.png` |
| BB7 | AC30 | boundary | Select Lokal, period Okt 2026 | Only Lokal rows | 19 rows, all LOCAL (17 DRAFT, 2 APPROVED). Fragrance and Impor rows absent | PASS | `/tmp/purchase-ready-wo-removal/qa/br23-okt-draft-approved.png` |
| BB8 | AC30 | permission | Component test: card per readable category | Cards only for readable categories | Passing | PASS | `po-list-page.test.tsx` → “Semua kategori shows one card per readable category, above Draf PO”, “a chosen category shows only its card” |
| BB9 | AC35 | negative | From the logged-in page, `fetch` `GET /api/app/purchase/po/candidates/ready?month=10&year=2026` with the Lokal read token | 404, code `NOT_FOUND` | Status 404, body `{"success":false,"error":"Not Found",…,"code":"NOT_FOUND","path":"/api/app/purchase/po/candidates/ready"}`. Same token, `general/local` → 200 | PASS | `/tmp/purchase-ready-wo-removal/qa/ac35-response.json`; route test `apps/api/src/test/purchase/po/candidates/candidates.routes.test.ts:119` → “AC35: 404 NOT_FOUND for a token with the Lokal read key” |
| BB10 | AC35 | permission | No session | 401 | Not run. A removed route returns 404 for every caller; the 401 path of the remaining routes is unchanged (`requirePerm` on all 21 routes, BE security review) | PASS (review) | `docs/reviews/2026-11-20-purchase-ready-wo-endpoint-removal-be-security.md` |
| BB11 | AC36 | main | Lokal, Okt 2026: card lists DRAFT and APPROVED rows | Both WO statuses listed with the "Status WO" badge | 17 DRAFT and 2 APPROVED rows in one card | PASS | `/tmp/purchase-ready-wo-removal/qa/br23-okt-draft-approved.png` |
| BB12 | AC36 | boundary | Filter status WO = APPROVED | Card narrows to APPROVED | Filter options: Semua status WO, DRAFT, APPROVED. After APPROVED: 2 rows, all APPROVED, all LOCAL | PASS | `/tmp/purchase-ready-wo-removal/qa/br23-filter-approved.png` |
| BB13 | AC36 | main (route test) | DRAFT and APPROVED Lokal WOs with remaining quantity; list Lokal candidates | Both appear | Passing (regression guard, plan N2) | PASS | `candidates.routes.test.ts:131` → “AC36: lists a DRAFT and an APPROVED Work Order that still have remaining quantity” |
| BB14 | AC29 (menu) | main | "Buat PO dari WO" focuses "Kebutuhan dari WO" | Section gets focus | **Not run in the browser.** The account has no draft capability, so the "Buat PO" menu is hidden (`index.tsx:85,162`). Test passes. The sibling focus path "Ke Draf PO" ran in the browser: focus moved to `#po-draft-section` ("Draf PO") | PASS (suite) + PASS (sibling in browser) | `po-list-page.test.tsx:111` → “Buat PO dari WO focuses the Kebutuhan dari WO section”; `/tmp/purchase-ready-wo-removal/qa/focus-ke-draf-po.png`. See Q1 |
| BB15 | AC29 (old link) | negative | Open `/purchase/po?wo_search=x&wo_page=2` | Page opens without an error | Heading "Pesanan Pembelian (PO)", both sections shown, no error text. The address bar keeps the two keys; the route drops them before the strict parse | PASS | `/tmp/purchase-ready-wo-removal/qa/old-link-wo-search.png`; `po-list-page.test.tsx:118` → “an old URL with wo_search or wo_page still opens the page, without those keys” |

### Carried cases

Each row keeps its PASS result from `2026-11-19-purchase-flow-simplify.md`. The BB id is the id in that report. The full gate in `branch-finish` §2 is the regression run for all of them. Reason column: files of the diff are listed in the Change brief of the plan (candidate route, controller, `ready.service.ts`, shared ready schemas, `po/index.tsx` route, `components/index.tsx`, `po-list-tabs.ts`, `po-list.schema.ts`, candidate queries/service/hook, the removed `ready-work-order-section.tsx`).

| AC | BB id (2026-11-19) | Result | Reason the diff does not touch it |
|---|---|---|---|
| AC4 | BB4 | PASS | Arrival coverage on PO detail and QC service. No file in the diff |
| AC9 | BB9 | PASS | `approval.service.ts` completeness gate. Not in the diff |
| AC10 | BB10 | PASS | Submit and approval service. Not in the diff |
| AC11 | BB11 | PASS | Publish on submit. Not in the diff |
| AC12 | BB12 | PASS | Publish permission check in the approval service. Not in the diff |
| AC14 | BB14 | PASS | Arrival form and `po-detail-actions.tsx`. Not in the diff |
| AC17 | BB17 | PASS | PO detail actions with approval off. Not in the diff |
| AC18 | BB18 | PASS | `sidebar.config.ts`. Not in the diff |
| AC19 | BB19, BB35 | PASS | **Partly touched**: the "Buat PO" menu is in `components/index.tsx`. See Q2. The PO list test run (46 pass) covers both menu entries (`po-list-page.test.tsx:360`, `:367`, `:392`) |
| AC20 | BB20 | PASS | Settings page. Not in the diff |
| AC21 | BB21 | PASS | Settings route 403. Not in the diff |
| AC22 | BB22 | PASS | Policy service. Not in the diff |
| AC23 | BB23 | PASS | Approval service lock. Not in the diff |
| AC24 | BB24 | PASS | `submit-dialog.tsx`. Not in the diff |
| AC25 | BB25 | PASS | **Partly touched**: the list page and `po-list-tabs.ts` changed (candidate card and the ready search keys only). See Q2. Covered by `po-list-page.test.tsx:275` → “Menunggu Persetujuan queries only pending POs, without the WO cards, for a reader with no write access” |
| AC26 | BB26 | PASS | PO list service scope filter (`po.service.ts`). Not in the diff. The web side is the same list page as AC25 (Q2) |
| AC27 | BB27 | PASS | Completeness error mapping in the editor. Not in the diff |
| AC28 | BB28 | PASS | Policy history. Not in the diff |
| AC31 | BB31 | PASS | Stale-confirm in `submit-dialog.tsx`. Not in the diff |
| AC32 | BB32 | PASS | Same dialog. Not in the diff |
| AC33 | BB33 | PASS | Settings revision conflict. Not in the diff |
| AC34 | BB34 | PASS | Policy validation. Not in the diff |

Out of scope, deferred QC boundary examples (AC5–AC8, AC13, AC15, AC16; 2026-11-19 BB5–BB8, BB13, BB15, BB16). QC services are not in the diff. The extra rows BB36–BB38 (wizard CSS, mobile anchors, mobile wizard) belong to files that the diff does not touch.

## White box

### Fresh rows

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 / AC2 | `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:485` | Write transaction: `workOrder.status !== "APPROVED"` throws `ForbiddenError`. Both sides: APPROVED allocates, DRAFT is refused | `apps/api/src/test/purchase/po/candidates/candidates.service.test.ts:285` → “includes DRAFT Work Orders as candidates but rejects adding them to PO” | PASS | Line 296 (`status IN ('DRAFT','APPROVED')`) keeps both statuses in the list. The diff leaves this file unchanged (`git diff 59d5e2216..HEAD` has no entry) |
| WB2 | BR1 / AC1 | same, `:485` and its transaction | Approved WO, allocation 100 persists the WO link | same suite; 2026-11-19 WB1 | PASS | Unchanged file |
| WB3 | BR15 / AC29 | `apps/web/src/features/purchase/po/components/index.tsx:197,208` | Two `<section>` elements ("Kebutuhan dari WO", "Draf PO") with static ids at `:45-46`. No third section | `apps/web/src/test/purchase/po/components/po-list-page.test.tsx:101` → “the page renders Kebutuhan dari WO and Draf PO, and no WO Siap Dibeli” | PASS | Browser BB4 agrees |
| WB4 | BR15 / AC30 | `index.tsx:84-93,155` | `readableCategories` filters both sections; `candidateCategories` follows the chosen category | `po-list-page.test.tsx:149` → “Semua kategori shows one card per readable category, above Draf PO”; `:159` → “a chosen category shows only its card”; `:197` → “the chosen category scopes the draft feed and the cards together” | PASS | Browser BB6, BB7 agree |
| WB5 | BR15 / menu | `index.tsx:85,162,185` | Menu only when `draftCategories.length > 0`; "Buat PO dari WO" sets `menuTarget`, then `goToSection(NEED_SECTION_ID)` on menu close (`:122-139`) | `po-list-page.test.tsx:111` → “Buat PO dari WO focuses the Kebutuhan dari WO section”; `:360`; `:367`; `:381` → “the Buat PO menu needs the draft capability of a category” | PASS | Browser BB14: menu hidden for the read-only account, as designed |
| WB6 | BR15 / old link | `apps/web/src/features/purchase/po/po-list.schema.ts` (`parsePurchaseOrderListSearch`, `REMOVED_SEARCH_KEYS`); route `apps/web/src/app/(application)/purchase/po/index.tsx` `validateSearch` | Object input: drop `wo_search`, `wo_page`, then strict parse. Non-object input: strict parse. Unknown other key still throws | `po-list-page.test.tsx:118`; `apps/web/src/test/purchase/po/po-list-search.test.ts` (changed in the diff) | PASS | Browser BB15 agrees |
| WB7 | BR23 / AC35 | `apps/api/src/modules/application/purchase/po/candidates/candidates.route.ts` (no `/ready` registration; 21 routes, each starts with `requirePerm`); `candidates.controller.ts` (no `listReadyHandler`); `ready.service.ts` deleted | Request falls to the app `NOT_FOUND` handler | `candidates.routes.test.ts:119` → “AC35: 404 NOT_FOUND for a token with the Lokal read key” | PASS | RED 200, then GREEN 404 (ledger, T7). Browser BB9 agrees. `grep -rn ReadyWorkOrder apps packages scripts` → no hit (BE security review) |
| WB8 | BR23 / AC36 | `candidates.service.ts:296` (`wo.status IN ('DRAFT','APPROVED')`), `:375` (`work_order_status`), `apps/web/src/features/purchase/po/candidates/components/table/columns.tsx:128-143` (badge), `candidates-list.tsx:161-168` (filter) | List returns both statuses. Badge shows `DRAFT` or `APPROVED`. Filter narrows | `candidates.routes.test.ts:131` → “AC36: lists a DRAFT and an APPROVED Work Order that still have remaining quantity” | PASS | Browser BB11, BB12 agree |
| WB9 | BR23 / contract | `packages/shared/src/purchase/po/candidates/candidates.schema.ts` (three ready schemas deleted); `apps/web/src/features/purchase/po/candidates/candidates.service.ts`, `candidates.queries.ts`, `use.candidates.ts` (ready consumers deleted) | No consumer left. Typecheck compiles | Shared tests of the three schemas deleted with them; `apps/web/src/test/purchase/po/candidates/use.candidates.test.tsx`; O7 baseline: shared gate 0 error, web gate 0 error, parity strict 0 error | PASS | Baseline from `d8f9647b5` |

### Carried rows

The row keeps its PASS result and its WB id from `2026-11-19-purchase-flow-simplify.md`. No file named in its code location changed between `59d5e2216` and `4e5641e9d` (the diff lists 24 files; none is a location below).

| BR | WB id (2026-11-19) | Code location | Reason |
|---|---|---|---|
| BR2 | WB2 | `candidates.service.ts:514-545` area (link currency, merge draft) | The diff deletes only `ready.service.ts` in this module and leaves `candidates.service.ts` unchanged |
| BR3 | WB3 | `approval.service.ts:29` | Not in the diff |
| BR4 | WB4 | `incoming.service.ts:553` | Not in the diff |
| BR9 | WB9 | `approval.service.ts:129` | Not in the diff |
| BR10 | WB10 | `po-detail-actions.tsx:149` | Not in the diff |
| BR13 | WB13 | `approval.service.ts:269` | Not in the diff |
| BR14 | WB14 | `sidebar.config.ts:748` | Not in the diff |
| BR16 | WB16 | `settings.route.ts:17` | Not in the diff |
| BR17 | WB17 | `settings.service.ts:34` | Not in the diff |
| BR18 | WB18, WB30 | `approval.service.ts:121`, `purchase-approval-policy.shared.ts:15` | Not in the diff |
| BR19 | WB19 | `submit-dialog.tsx:75` | Not in the diff |
| BR20 | WB20, WB31 | `po.service.ts:438` (API scope). Web list: `po-list-tabs.ts` | API file not in the diff. **Web side partly touched** (Q2); the 46-test run covers the pending tab |
| BR21 | WB21 | `po-editor.tsx:103` | Not in the diff |
| BR22 | WB22 | `settings.service.ts:53` | Not in the diff |

Not carried as separate rows: BR5–BR8, BR11, BR12 (deferred QC rules), AB1–AB6, WB29, WB32, WB33 (their files are not in the diff).

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-20-purchase-ready-wo-endpoint-removal-be-security.md` | 0 (one informational note, the Postman item, closed in T11) | PASS |
| fe | `docs/reviews/2026-11-20-purchase-wo-ready-duplicate-fe-security.md` | 0 | PASS |

`check:security` (O7 baseline, `d8f9647b5`): `security-quality: PASS (35 changed files, 2 security scope(s))`.

CODE review (another model family): `codex:gpt-6-luna medium`.

- Branch changes of the bug fix: round 2, verdict APPROVED, record `docs/reviews/2026-11-20-purchase-wo-ready-duplicate-code-branch-r2.md` (r1 record: `…-code-branch-r1.md`).
- Endpoint removal, track be: round 1, verdict APPROVED, record `docs/reviews/2026-11-20-purchase-ready-wo-endpoint-removal-code-be-r1.md`.
- Endpoint removal, whole branch: round 2, verdict APPROVED, record `docs/reviews/2026-11-20-purchase-ready-wo-endpoint-removal-code-branch-r2.md` (r1 REVISE, 1 medium fixed in `fa5491315`).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | BB14 | The "Buat PO dari WO" focus case did not run in the browser. The QA account has no draft capability, so the menu is hidden. The component test covers it. The sibling "Ke Draf PO" focus ran in the browser and passed | QA | accepted: no code defect; user may run it with a drafting account in the end stop |
| Q2 | low | Carried cases | Plan N5 says the diff does not touch the carried rows. It touches the PO list page (`components/index.tsx`, `po-list-tabs.ts`, `po-list.schema.ts`), which hosts AC19, AC25, AC26, and BR20 (web side). Their rows keep the 2026-11-19 PASS and add the 46-test run of `po-list-page.test.tsx` (exit 0) | QA | accepted: covered by the test rerun; user confirms in the black box sign-off |
| Q3 | low | BB15 | After an old link opens, the address bar keeps `wo_search` and `wo_page`. The page works and ignores them. No expected result in the AC names the URL | FE | accepted: cosmetic, no AC |

No high or medium finding.

## Sign-off

- [x] Every BB and WB row is PASS (BB14 PASS by suite plus sibling browser check; see Q1).
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence. The `fetch` in BB9 used a short-lived token in memory; it is not recorded.

Black box limits: AC1–AC3 ran as tests and carried evidence, not as new browser writes (the user asked for read-only browser cases). The AC35 call used the page session through `fetch`. The refresh call of that step may rotate the refresh cookie of the QA account.

QA self-review (`docs/qa/README.md` checklist): every Purchase AC (29) has a BB case (7 fresh, 22 carried, QC deferred listed); every Purchase BR (17) has a WB row (3 fresh, 14 carried); every finding has a status. QA final review round: run by the orchestrator, not here.

QA sign-off: QA final review r1 APPROVED (`docs/reviews/2026-11-20-purchase-ready-wo-endpoint-removal-qa-final-r1.md`). Black box sign-off (solo mode): the user answered "Ya" at the end stop, 2026-11-20.
