# QA: count upload review and extreme differences

Date: 2026-12-28 · Branch: `feature/so-upload-review` · Plan: [2026-12-28-so-upload-review](../plans/2026-12-28-so-upload-review.md)
Modules: [warehouse/stock-opname](../modules/warehouse/stock-opname/README.md)
Head commit: `324e634033` · Team mode: team · QA holder: Mikael (mikaeladityan), with codex:gpt-6-luna as the final reviewer
Result: PASS · Sign-off: Mikael (QA position), 2026-12-28, after the QA final review round

## Environment

- API: `localhost:3000` (feature worktree) · Web: `localhost:3001` (Vite dev) · Database: `flamboyan_sour_qa`, a clone of the local development database (never the production database)
- Accounts per role: system position account (PJ and approver; BR60 lets the ITEM PJ approve with the key)
- Tools: Orca embedded browser (live screenshots by a Haiku QA agent, checked by the orchestrator), Bun `fetch` scripts against the API
- Screenshots: `/tmp/so-upload-review/qa/shots/` (outside the repository)
- State set by hand in the QA clone only: SO-202612-00006 moved to COUNTING round 2 to show the round 2 preview, because the PJ cannot return its own opname (BR18, expected).

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC41 | main | Round 1 opname SO-202612-00007; upload a CSV with 6 known SKUs and 1 unknown SKU | Valid rows table: Baris, SKU, Nama, Dihitung; no Sistem, Selisih, or Ekstrem column | "Preview: 6 baris valid \| 1 baris ditolak"; headers BARIS, SKU, NAMA, DIHITUNG; rejected row 8 `TIDAK-ADA` | PASS | `08-preview-round1.png` |
| BB2 | AC41 | negative (BR10) | API preview in round 1 (SO-202612-00006 before finish) | Valid row has `line`, `name`, no system fields | `{"line_id":…,"sku":"A10M-GOR","counted_qty":0,"line":2,"name":"GORGEOUS TUBEROSE"}` | PASS | `/tmp/so-upload-review/qa/setup.ts` output |
| BB3 | AC42 | main | Round 2 preview; type "A10M" in "Cari SKU atau nama" | Only A10M rows show; the preview count still names every valid row | Only A10M-GOR and A10M-HOL; "Preview: 51 baris valid" unchanged | PASS | `07-preview-search.png` |
| BB4 | AC43 | boundary | Opname with A10M-GOR 4,054 → 0 (−100 %), A10M-HOL 4,785 → 14,355 (+200 %), one item +1 | 2 extreme items, 3 outside the tolerance | Summary `outside_count` 3, `extreme_count` 2; filter shows exactly those 2 with badge "Ekstrem" | PASS | `01-detail-summary.png`, `02-filter-extreme.png` |
| BB5 | AC44, AC45 | main | Finish with extreme items | WAITING_APPROVAL | Both scenario opnames finished as WAITING_APPROVAL | PASS | API output in `/tmp/so-upload-review/qa/bb.log` |
| BB6 | AC46 | main | Round 2 preview of SO-202612-00006 | Sistem, Selisih, Ekstrem columns; badge on 2 rows | Headers BARIS, SKU, NAMA, DIHITUNG, SISTEM, SELISIH, EKSTREM; A10M-GOR (4,054 / −4,054) and A10M-HOL (4,785 / 9,570) marked "Ekstrem" | PASS | `06-preview-round2.png` |
| BB7 | AC47 | negative | API approve of SO-202612-00008 (1 extreme item) without `extreme_confirmed_count`, then with 0 | 422 `STOCK_OPNAME_EXTREME_UNCONFIRMED`, nothing posts | 422 with "Konfirmasi item selisih ekstrem tidak cocok. Muat ulang dan periksa 1 item."; 422 for 0 | PASS | `bb.log` |
| BB8 | AC47 | main | API approve with `extreme_confirmed_count` 1 | 200, POSTED | 200, status POSTED | PASS | `bb.log` |
| BB9 | AB12 | negative | PJ post while the opname holds an extreme item | 409 `STOCK_OPNAME_STATUS_CONFLICT` | 409 `STOCK_OPNAME_STATUS_CONFLICT` | PASS | `bb.log` |
| BB10 | AC49 | main | Open "Approve" on SO-202612-00006 | Alert "2 item selisih ekstrem…", list SKU/Nama/Sistem/Dihitung/Selisih, checkbox unticked, Approve disabled | As expected; after the tick Approve is enabled; "Batal" closes it without a post | PASS | `03-approve-dialog.png`, `04-approve-ticked.png` |
| BB11 | AC48 | main | Opname without extreme items | Approve dialog unchanged; body sends count 0 | Covered by UI test `extreme-review.test.tsx` → "zero extreme items: the dialog stays unchanged and sends count 0" and route test `extreme-approve.routes.test.ts:96` (AC48, without the field and with 0) | PASS | tests (baseline) |
| BB12 | – | permission | PJ opens its own WAITING_APPROVAL opname | No "Kembalikan" (BR18, unchanged) | No "Kembalikan" in the header | PASS | QA agent report |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR29 | `apps/api/src/modules/application/warehouse/stock-opname/stock-opname.shared.ts:132` | system 0 and counted > 0; \|rounded %\| ≥ 100; uncounted; 99.95 % | `apps/api/src/test/warehouse/stock-opname/extreme.service.test.ts` → "marks the five AC43 cases", "an uncounted line is never extreme, and the rounded percent decides at the edge" | PASS | SQL twin at `stock-opname.shared.ts:156` → "the item list marks is_extreme, filters extreme_only in SQL…" |
| WB2 | BR10, BR28 | `stock-opname.shared.ts:272`, `:307`; `count/count.service.ts:326` | hidden → null or absent | `extreme.service.test.ts` → "round 1 hides the mark, the count, and ignores extreme_only and the sort"; `preview-review.test.ts` → "the route leaks no system quantity, difference, or extreme mark (AB10)" | PASS | |
| WB3 | BR31 | `count/count.service.ts:326` | visible → system, difference, mark | `preview-review.test.ts` → "adds the system quantity, the difference, and the extreme mark per valid row" | PASS | one query each, D09 test |
| WB4 | BR30 | `count/count.service.ts:194` | outside OR extreme → WAITING_APPROVAL; neither → COUNTED | `extreme-status.service.test.ts` → AC44, AC45, "finish with no outside and no extreme item stays COUNTED", "a correction that removes the last extreme item…" | PASS | |
| WB5 | BR30, AB12 | `decision/decision.service.ts:120` | post with extreme > 0 → 409 | `extreme-approve.routes.test.ts` → AB12, "the PJ posts a COUNTED opname with no extreme item" | PASS | |
| WB6 | BR32, AB11 | `decision/decision.service.ts:121` | confirmed ≠ server count → 422 | `extreme-approve.routes.test.ts` → AC47, "a confirmed count of 1 on 0 extreme items answers 422" | PASS | |
| WB7 | BR32, S11 | `decision/decision.service.ts:46-47` | hash covers the count | `extreme-approve.routes.test.ts` → "S11: a replay with the same key and count answers replayed; another count answers 409 IDEMPOTENCY_CONFLICT" | PASS | count 0 keeps the old hash shape |
| WB8 | BR32, D12 | `decision/decision.service.ts:119` (after `lockOpname`) | correction first, approve with the old count | `extreme-approve.routes.test.ts` → "the correction that makes an item extreme runs first; the approve with the old count then answers 422" | PASS | held-lock test |
| WB9 | BR28, BR31 | `apps/web/src/features/warehouse/stock-opname/components/detail/upload-preview-table.tsx` | round 1 vs round 2 columns, search | `upload-dialog.test.tsx` → AC41, AC42 (two cases), AC46 | PASS | |
| WB10 | BR32 | `components/detail/approve-dialog.tsx:72` | all pages loaded, no error, total within the window | `extreme-review.test.tsx` → AC49, "…until every page is loaded", "…when the list failed to load…", "…above the list window" | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-28-so-upload-review-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-12-28-so-upload-review-fe-security.md` | 0 (finding 1 low fixed in `883b3542f8`) | PASS |

CODE review (another model family): `codex:gpt-6-luna`, round 1, verdict APPROVED (c4 F1 rejected with evidence), record
`docs/reviews/2026-12-28-so-upload-review-code-branch-r1.md`.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | BB6 | At a viewport near 736 px the round 2 preview table needs a horizontal scroll to show Sistem, Selisih, and Ekstrem | FE | accepted (table scrolls; desktop width shows all columns) |
| Q2 | low | BB1 | The rejected rows table header still reads "Kode" for an ITEM opname; ui.md names it "SKU". The label predates this change (`origin/staging`) | FE | accepted, not in scope |
| Q3 | low | CODE r1 | `plan/plan.service.ts:194` lacks a space after `=` | BE | accepted (formatting only) |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael (QA position), 2026-12-28, after the QA final review round.
