# QA: PO list infinite auto-load, PO form defaults, select placeholder

Date: 2026-11-23 · Branch: `bugfix/po-list-infinite-autoload` · Plans: [list](../plans/2026-11-23-po-list-infinite-autoload.md), [form](../plans/2026-11-23-po-form-defaults.md), [placeholder](../plans/2026-11-23-select-placeholder-id.md)
Modules: [purchase](../modules/purchase/README.md)
Head commit: `309ee6c3c` (code as of `d81bd64b8`) · Team mode: solo · QA holder: claude:opus-5.5 (coordinator, user request "coba black box dan whitebox nya Live orca")
Result: PENDING (user black box sign-off; open finding Q2) · Sign-off: pending

Tier Bug: `docs/qa/README.md` does not require this report; the user asked for it.

## Environment

- API: `localhost:3000` (another worktree, same base code; database `flamboyan_flow_qa`, not production)
- Web: `localhost:3021`, `vite dev` started from this worktree (port owner checked with `lsof`, L252)
- Accounts per role: the local session account "QA Purchasing" (QA Purchase · QA Staff); it reads LOCAL only, so IMPORT and FRAGRANCE stop at the access page
- Tools: Orca built-in browser (Chromium), `orca eval` with a `PerformanceObserver` on `/api/app/purchase/po` requests and a `console.error` hook; desktop 1600×900 and mobile 390×844
- No data was written: the form was tested up to its step validation, never saved

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | URL state | main | Open old bookmarks `/purchase/po/import?page=1&take=100&sort_by=created_at&sort_order=desc`, `/purchase/po/local?page=1&take=100…`, `/purchase/po/fragrance?page=2&take=50`, `/purchase/draft/local?page=3&take=50`, `/purchase/draft?take=500` | Final URL has no `page` or `take`; category and tab kept | `/purchase/po?sort_by=created_at&sort_order=desc&category=IMPORT&status=ORDERED` (access page, no IMPORT read); `…&category=LOCAL&status=ORDERED` "Menampilkan 25 dari 42"; `…category=FRAGRANCE&status=ORDERED…` (access page); `…category=LOCAL&status=DRAFT…` "Draf PO"; `/purchase/po?status=DRAFT…` | PASS | `orca eval` location per URL |
| BB2 | URL state | negative | Open `/purchase/po?page=2&take=500&scope=all` and `/purchase/po?take=abc&category=LOCAL` | Stale or invalid paging keys are dropped; no error page | `/purchase/po?scope=all&sort_by=created_at&sort_order=desc` "Menampilkan 25 dari 29"; `/purchase/po?category=LOCAL&sort_by=created_at&sort_order=desc` "Draf PO" | PASS | `orca eval` location |
| BB3 | Auto-load | main | Desktop, tab Semua (LOCAL, 29 PO), fresh cache; scroll the table box down in 250 px steps | Next page loads once near the end; counter and fallback button sit in the last row inside the table; button gone when all rows are loaded | Before: one `page=1` request, "Menampilkan 25 dari 29", "Muat lagi" inside the scroll box, no footer below the table. After step 7: one `page=2` request, "Menampilkan 29 dari 29", no button, last row `PRO20260716004`, 0 console errors | PASS | request log in the session |
| BB4 | Auto-load | boundary | Tab Selesai, Per Item (65 lines, 3 pages); scroll down in 300 px steps | One request per page; counter grows per page | Requests `page=1`, `page=2`, `page=3`, each once; "25 → 50 → 65 dari 65"; no button at the end; 0 console errors | PASS | screenshot: status row "Menampilkan 65 dari 65" inside the table frame |
| BB5 | Auto-load | main | Mobile 390×844, card list, tab Semua sort ascending (fresh cache); scroll `main` in 500 px steps | Next page loads at the end of the card list; status row is the last card | One `page=2` request, cards 25 → 29, "Menampilkan 29 dari 29" as the last card, button hidden at the end | PASS | screenshot: last card "Menampilkan 29 dari 29" |
| BB6 | No row loss | boundary | Load more than 250 rows | First rows stay | n/a live: the largest local list has 65 lines; covered by WB3 | n/a | – |
| BB7 | URL state | main | Search "PT" on Semua, then switch to tab Terbuka | URL keeps no `page`/`take`; each new query starts at page 1 | `?scope=all&category=LOCAL&sort_by=created_at&sort_order=desc&search=PT`, request `page=1`, "Menampilkan 15 dari 15"; Terbuka: `?scope=open…&search=PT`, request `page=1`, empty state "Belum ada item PO berstatus Dipesan" | PASS | request log |
| BB8 | Form defaults | main | Open `/purchase/po/new?category=LOCAL` | Currency placeholder Indonesian; Tanggal PO is today (WIB) | "Pilih opsi"; "23 November 2026"; no "Select an option" on the page | PASS | `orca eval` |
| BB9 | Form defaults | main | Pick supplier CV Anugerah Sejahtera, Lanjut to Material | Qty and price empty; price shows "—"; no fake 0.01 | Qty "", price "", "HARGA SATUAN —", "Subtotal: Rp0" | PASS | screenshot of step 2 |
| BB10 | Form validation | negative | On Material, press Lanjut with an empty line | Indonesian required messages | "Qty Pesan wajib diisi", "Harga Satuan wajib diisi"; RM shows "Too small: expected string to have >=1 characters" (Q1) | PASS (Q1 logged) | `orca eval` |
| BB11 | Master price | main | Pick RM "KEM-GIF - GIFT CARD" | Empty price is filled from the master price | Price "500" ("Rp500"); after qty 330 the subtotal is "Rp165.000" | PASS | `orca eval` |
| BB12 | Form validation | negative | After BB10, fill RM, qty, and price | The field errors clear when the values become valid | All three errors stay until the next Lanjut; Lanjut then validates and moves to step 3 (Q2) | FAIL | `orca eval`: qty "330" with "Qty Pesan wajib diisi" still shown |
| BB13 | Form defaults | boundary | Open the form between 00:00 and 06:59 WIB | Tanggal PO is the WIB day | n/a live (clock); covered by WB6 | n/a | – |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | Auto-load once | `apps/web/src/components/ui/table/use-load-more-sentinel.ts:36-44` | `called` latch: one call per intersection; reset on a not-intersecting entry and on a new observer | `data-table-load-more.test.tsx` → "several intersecting entries before a rerender call onLoadMore once (no double fetch)", "the sentinel leaving and entering again calls onLoadMore again" | PASS | live: one request per page (BB3–BB5) |
| WB2 | In-table status | `apps/web/src/components/ui/table/data.tsx` (`loadMore` → `LoadMoreStatus` inside the scroll container) | prop absent → no row; fetching → "Memuat..." disabled; no next page → no button | `data-table-load-more.test.tsx` → "renders the counter and the fallback button inside the scroll container", "shows Memuat... and disables the button while fetching", "hides the button when no page is left" | PASS | live DOM: status inside `div.overflow-auto`, one sentinel |
| WB3 | No row loss | `apps/web/src/features/purchase/po/po.queries.ts` (`feed`, `linesFeed`) | no `maxPages` | `po.queries.test.ts` → "uses page/take 25, getNextPageParam stops at total, keeps every page (AC4)", "linesFeed uses page/take 25, …keeps every page" | PASS | |
| WB4 | URL state | `apps/web/src/app/(application)/purchase/po/index.tsx` (`stripSearchParams(["page","take"])`), `po-list.schema.ts` (omit + drop) | direct load, legacy redirect, plain load | `po-list-url.test.ts` → "a direct load with stale page and take opens the list without them", "a plain load keeps the sort defaults and adds no page or take"; `po-list-search.test.ts` → "an old bookmark with page and take opens, and drops both keys" | PASS | live: BB1, BB2, BB7 |
| WB5 | Render cost | `use-column-pinning.ts` (`measure`), `po-infinite-lists.tsx` (`useMemo` rows) | reads before writes; stable rows | `use-column-pinning.test.ts` → "reads every cell color before it writes any pin property"; `po-infinite-lists.test.tsx` → "keeps the same rows array while the loaded pages do not change" | PASS | |
| WB6 | Form defaults | `po-editor-defaults.ts`, `apps/web/src/lib/utils/local-day.ts` | empty qty/price; local day | `po-editor-defaults.test.ts` → "a new line has an empty quantity and an empty price", "po_date is today in the user's time zone, not the UTC day (03:00 WIB is already the next day)" | PASS | |
| WB7 | Reason field | `po.form.schema.ts` (`manual_reason`) | empty or whitespace passes; 500 limit kept; payload sends `null` | `po-form-line-reason.test.ts` (6 tests, incl. "sends a cleared reason as null", "keeps the 500 character limit") | PASS | |
| WB8 | Line effect | `po-line-editor.tsx` (module-level empty RM list) | no supplier → no repeated `setValue` | `po-editor.test.tsx` → "with no supplier, a rerender does not call setValue again (the RM list is a stable empty list)" | PASS | |
| WB9 | Placeholder | `apps/web/src/components/ui/form/select.tsx` | default vs own placeholder | `select-placeholder.test.tsx` (3 tests) | PASS | live: BB8 |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-23-po-list-infinite-autoload-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-11-23-po-list-infinite-autoload-fe-security.md` | 0 | PASS |

CODE review (another model family): codex:gpt-6-luna medium, round 3, verdict APPROVED at `9829fcf43`, records
`docs/reviews/2026-11-23-po-list-infinite-autoload-code-branch-r1.md` … `-r3.md`. The code diff against `main` is unchanged after the merge `d81bd64b8`.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | BB10 | Supplier and RM required errors show the default Zod English text "Too small: expected string to have >=1 characters". Same on the `main` build (:3001), so not a regression. | FE | open — fix proposed on this branch |
| Q2 | medium | BB12 | Field errors from a failed "Lanjut" stay after the values become valid, until the next "Lanjut". The mechanism exists on `main` (the RM error stays after an RM is picked, :3001). This branch makes it reach Qty and Harga too, because they now start empty. | FE | open — fix proposed on this branch |

## Sign-off

- [ ] Every BB and WB row is PASS. (BB12 FAIL; BB6 and BB13 n/a live, covered by WB3 and WB6)
- [ ] No high or medium finding is open. (Q2 open)
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: pending. Black box sign-off (solo mode): pending (user).
