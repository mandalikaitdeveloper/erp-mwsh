# QA: termin-tracking S2 — production start and Open PO estimate

Date: 2026-12-12 · Branch: `feature/purchase-termin-tracking-s2` · Plan: [2026-12-11-termin-tracking-s2-s3](../plans/2026-12-11-termin-tracking-s2-s3.md)
Modules: [purchase/termin-tracking](../modules/purchase/termin-tracking/README.md), [purchase/tracking](../modules/purchase/tracking/README.md)
Head commit: `cc438ae35` (final code; later commits add records only) · Team mode: team · QA holder: Mikael
Result: PASS · Sign-off: Mikael (QA), 2026-12-12

## Environment

- Automated black box: API route and service tests through `app.request` on real PostgreSQL and Redis
  (`flamboyan_ptt2_*_test`, Redis 6384 and the parallel test Redis 6380), `@erp/shared` contract tests, and jsdom UI tests (Vitest).
  `T/` = `apps/api/src/test/`, `S/` = `packages/shared/src/`, `W/` = `apps/web/src/test/`.
- Live browser QA: web `http://localhost:3121` and API `:3120` from the slice worktree; database `flamboyan_ptt2_s2_qa` (a clone of the
  development database plus the S2/S3 contract migration). In that clone only, the role "Staff Purchase EXIM" got
  `purchase:tracking:write` and `purchase:tracking:read` (no development account holds them, S4 QA Q1, L552), and three accounts got a
  QA-only password that lives outside the repo. Redis 6384 index 11. Orca embedded browser. Runner: Haiku subagent; the orchestrator
  checked the screenshots. No credential is in this report.
- Never the production database.

## Black box

One case per AC clause (L268). Every automated case below ran green on the branch verify.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC16 | main | PO date + lead times 30 and 45 | Estimate = PO date + 30 | As expected | PASS | `T/purchase/po/po.list-estimate.test.ts` → "AC16: PO date 2026-03-01 with lead times 30 and 45 gives 2026-03-31" |
| BB2 | AC16 | screen | Tab `Terbuka` | Column `Estimasi Selesai` after `Tanggal PO`, `dd/MM/yyyy` | As expected | PASS | `W/purchase/po/components/po-list-table.test.tsx` → "AC16: tab Terbuka shows the date as dd/MM/yyyy after Tanggal PO"; live L1 |
| BB3 | AC17 | negative | Lead times empty and 0 | Null → "LT belum diisi" | As expected | PASS | `T/.../po.list-estimate.test.ts` → "AC17: empty and 0 lead times give null"; `W/.../po-list-table.test.tsx` → "AC17: a null estimate shows LT belum diisi" |
| BB4 | BR14 | boundary | Lead time of another supplier on the same RM; other tabs | Ignored; column only on `Terbuka` | As expected | PASS | `T/.../po.list-estimate.test.ts` → "BR14: the lead time of another supplier on the same RM is ignored"; `W/.../po-list-table.test.tsx` → "the other tabs do not show the column"; live L1 |
| BB5 | AC18 | main | First payment; A has history 28 and 33 days, B none | A `IN_PRODUCTION`, start = payment date, 31 days; B start, empty days | As expected | PASS | `T/purchase/po/payment/payment.auto-start.test.ts` → "AC18: A from history 28 and 33 days gets 31 days; B without history gets empty days; both start on the payment date"; live L3 |
| BB6 | BR16 | boundary | Other supplier or RM history; unfinished rows; average rounding to 0 | Ignored; empty days | As expected | PASS | `T/.../payment.auto-start.test.ts` → the two "BR16: …" cases |
| BB7 | AC19 | negative | Item already in production | Keeps start and days | As expected | PASS | `T/.../payment.auto-start.test.ts` → "AC19: an item already in production keeps its start and days" |
| BB8 | AC20 | negative | Second payment | No production row changes | As expected | PASS | `T/.../payment.auto-start.test.ts` → "AC20: a second payment changes no production row" |
| BB9 | AC20, BR15 | boundary | First payment cancelled, then a new payment | Started rows keep their values; a waiting row starts | As expected | PASS | `T/.../payment.auto-start.test.ts` (CODE branch r1 k2 case) |
| BB10 | AC21 | main | Start 2027-03-05 + 30 days | Finish 2027-04-04 stored | As expected | PASS | `T/purchase/tracking/tracking.write.test.ts` → "AC21: start 2027-03-05 plus 30 days stores the finish 2027-04-04 and the days" |
| BB11 | AC21 | screen | Dialog with start and 30 days | Estimate text 04/04/2027; no date input for it | As expected | PASS | `W/purchase/tracking/tracking-production-dialog.test.tsx` → "AC21: start 05/03/2027 and 30 days show the estimate 04/04/2027 as text, with no date input for it"; live L4 |
| BB12 | AC22 | negative | Days 0, 1000, days without a start | 422 at `production_days`; form errors | As expected | PASS | `T/purchase/tracking/tracking.routes.test.ts` (AC22 cases with `details[].path`); `W/.../tracking-production-dialog.test.tsx` → "days without a start date ask for Mulai Produksi first"; live L4 |
| BB13 | T26 | negative | A production body with `planned_finish_date` | 422; nothing stored | As expected | PASS | `T/.../tracking.routes.test.ts` (post-T26 route case); `S/purchase/tracking/tracking.schema.test.ts` (T26 case) |
| BB14 | AC23 | main | Migration: planned 2027-01-01 to 2027-01-31 | 30 days; dates unchanged | As expected | PASS | `T/migration/tracking-days.migration.test.ts` → "AC23: planned 2027-01-01 to 2027-01-31 gives 30 days and keeps both dates", "every backfilled row still passes every CHECK on a no-op update" |
| BB15 | BR19 | boundary | Legacy row (days null, finish stored) saved without date change | Finish kept | As expected | PASS | `T/.../tracking.write.test.ts` → "BR19: a legacy row (days null, finish stored) keeps its finish when the request leaves its dates" |
| BB16 | AC24 | negative | Cancel the first payment | Production rows keep their values | As expected | PASS | `T/.../payment.auto-start.test.ts` → "AC24 and BR20: cancelling the first payment keeps the production rows" |
| BB17 | AC35 | main (screen) | Holder of the three keys records a payment | Banner with link to the PO Tracking detail, inside the card `Termin Pembayaran` (Q3) | As expected | PASS | `W/purchase/po/components/po-detail-payment-banner.test.tsx`; `W/.../payment-saved-banner.test.tsx` → "AC35: a holder of the three keys sees the text and a link to the PO Tracking detail of the PO"; live L2, L3 |
| BB18 | AC35 | permission | User without tracking write | No banner | As expected | PASS | `W/.../po-detail-payment-banner.test.tsx` (no tracking write case); live L6 |
| BB19 | A20 | negative | `RECEIVED` PO | No banner | As expected | PASS | `W/.../payment-saved-banner.test.tsx` → "A20: no banner for a RECEIVED PO, because the payment starts no production" |
| BB20 | AC36 | main | Auto-started item | Badge `Cek Produksi`; note in the dialog | As expected | PASS | `W/purchase/tracking/tracking-detail.test.tsx` → "AC36: an auto-started item shows the badge Cek Produksi, and the badge is gone after the production save"; `W/.../tracking-production-dialog.test.tsx` → "shows the note with the payment date while check_required is true"; live L3, L4 |
| BB21 | AC36 | main | Save clears the flag; a no-change save with the flag | Flag false; one `SET` row | As expected | PASS | `T/.../tracking.write.test.ts` → "BR30: a save clears check_required", "AC36 (service part): a save with no value change but check_required true writes one SET row and raises the revision"; live L4 |
| BB22 | AC42 | negative | `RECEIVED` PO first payment | No production row | As expected | PASS | `T/.../payment.auto-start.test.ts` → "AC42 and A17: a RECEIVED PO starts nothing" |
| BB23 | A18 | negative | Item with net quantity 0 | Skipped | As expected | PASS | `T/.../payment.auto-start.test.ts` → "A18: an item with net quantity 0 is skipped" |
| BB24 | BR15, S11 | abuse | Replay; parallel identical first payments; parallel different keys | One set of `AUTO_START` rows; loser stale, retry starts nothing | As expected | PASS | `T/.../payment.auto-start.test.ts` → "S11: a replay of the first payment writes no second change row", the two "auto-start races" cases |
| BB25 | BR30 | main | Change history | One `AUTO_START` row per started item with the payment actor; label "Produksi dimulai otomatis dari pembayaran" | As expected | PASS | `T/.../payment.auto-start.test.ts` → "BR30 and D13: one AUTO_START change row per started item, written with the payment actor"; `W/purchase/tracking/tracking-change.test.ts`; live L5 |
| BB26 | D14 | abuse | Two parallel production saves at one revision | One stored, one 409 `STALE_VERSION`, one journal row | As expected | PASS | `T/purchase/po/payment/` race (CODE branch r1 k3 case) |

## Live browser QA (2026-12-12)

Runner: Haiku subagent in the Orca embedded browser (split pane of the orchestrator worktree); the orchestrator checked the
screenshots and re-ran L2 and L1 (narrow) itself after the Q3 and Q4 fixes. Screenshots stay outside the repo.

| ID | Steps | Expected | Actual | Result |
|---|---|---|---|---|
| L1 | Payer opens tab `Terbuka` (1440 px) | Column `Estimasi Selesai` after `Tanggal PO`; PO-202611-0014 (PO date 11/11/2026, smallest lead time 110) shows 01/03/2027; "LT belum diisi" where no lead time; other tabs without the column | As expected; four PO show "LT belum diisi" | PASS |
| L1b | Same tab at the user's pane width (741 px, card list) | The card shows the estimate | First run: the card showed no estimate (Q4). After a69bfeb3e: "Estimasi Selesai 01/03/2027" | PASS (after fix) |
| L2 | Payer records 1.000 on PO-202611-0014 | Toast "Pembayaran dicatat"; banner with `Buka PO Tracking` and `Tutup` in view | First run: the banner rendered at the page top, out of view after the save (Q3). After 588f16260: the banner shows inside the card `Termin Pembayaran` under its header | PASS (after fix) |
| L3 | `Buka PO Tracking` | `/purchase/tracking/po-bea8ae09-6a1`; every item `Diproduksi supplier` with badge `Cek Produksi` | As expected (3 items) | PASS |
| L4 | Production dialog of one item | Auto-start note; start = payment day; days empty and estimate "—"; 0 → "Isi bilangan bulat 1 sampai 999."; 30 → estimate 11/01/2027; save clears the badge; cell "Mulai 12 Des 2026 · 30 hari · ETA 11 Jan 2027" | As expected | PASS |
| L5 | Change history | Three "Produksi dimulai otomatis dari pembayaran" rows and one save row | As expected | PASS |
| L6 | Account without tracking and PO read | No banner (the PO page itself is denied) | Access screen; no banner | PASS |

## White box

| ID | BR / AB | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR14 | `apps/api/src/modules/application/purchase/po/po.service.ts` (`list`, `loadSmallestLeadTimeByPo`) | MIN lead time ≥ 1 of the PO supplier per page; null without | BB1–BB4 | PASS | one grouped query per page (N4) |
| WB2 | BR15, BR20, A17, A18 | `apps/api/src/modules/application/purchase/internal/tracking-auto-start.shared.ts`; call in `payment-term.service.ts` | only a new payment with 0 ACTIVE before; active PO; candidates WAITING without actual dates; net > 0 | BB5, BB7–BB9, BB16, BB22–BB24 | PASS | candidate rule "no actual finish" added in build (flow.md) |
| WB3 | BR16 | `tracking-auto-start.shared.ts` (`historicalDaysByRm`) | average of finished rows of supplier × RM, half up; 1–999 else null | BB5, BB6 | PASS | BE-SEC-02 accepted (volume) |
| WB4 | BR17, BR19, BR30 | `apps/api/src/modules/application/purchase/tracking/tracking.service.ts` (`runSetProduction`) | finish = start + days; legacy finish kept; flag cleared; hash and equality cover days | BB10–BB15, BB20, BB21, BB26 | PASS | |
| WB4b | BR18 | `apps/api/src/modules/application/purchase/tracking/tracking.service.ts` (`runSetProduction`: `planned_finish_date` = start + days); `apps/web/src/features/purchase/tracking/components/tracking-items-table.tsx` (cell "Mulai … · N hari · ETA …") | production ETA = the estimated finish; production ATA = `actual_finish_date` as entered | BB10, BB11; `T/purchase/tracking/tracking.write.test.ts` → "AC21: start 2027-03-05 plus 30 days stores the finish 2027-04-04 and the days"; `T/purchase/tracking/tracking.write.test.ts` → "BR18: the production ATA is the entered actual finish date"; `W/purchase/tracking/tracking-production-dialog.test.tsx` → "BR18: Selesai Aktual sends actual_finish_date"; `W/purchase/tracking/tracking-detail.test.tsx` → "BR18: the item shows the ETA and the ATA"; live L4 | PASS | QA final r1 F1, r2 F1 |
| WB5 | BR17, BR19, BR27 | `apps/api/prisma/migrations/20261211190000_tracking_days/migration.sql` | backfill in range only; range and coherence CHECKs (NOT NULL dates); operation `AUTO_START` | BB14; `T/migration/tracking-days.migration.test.ts` | PASS | L548 |
| WB6 | BR29, A20 | `apps/web/src/features/purchase/po/components/payment/payment-saved-banner.tsx`, `po-detail.tsx` | three keys; ORDERED or PARTIALLY_RECEIVED; page state | BB17–BB19 | PASS | |
| WB7 | BR30, AC36 | `apps/web/src/features/purchase/tracking/components/tracking-items-table.tsx`, `tracking-production-dialog.tsx` | badge and note while `check_required` | BB20 | PASS | |
| WB8 | BE-SEC-05 | `apps/api/src/modules/application/purchase/po/payment-term/payment-term.controller.ts` | activity line names the started rows | `T/.../payment.routes.test.ts` (BE-SEC-05 case) | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-11-termin-tracking-s2-be-security.md` | 0 (BE-SEC-01, -05 fixed; -02, -03, -04 low, risk accepted) | PASS |
| fe | `docs/reviews/2026-12-11-termin-tracking-s2-fe-security.md` | 0 (F1 low rejected for the frontend with evidence) | PASS |

`bun run check:security -- --base <merge-base> --head HEAD`: `security-quality: PASS (93 changed files, 2 security scope(s))` on the final verify (`cc438ae35`, 104 changed files).

CODE review (another model family): `codex:gpt-6-luna` medium. Track fe: round 2 APPROVED (`docs/reviews/2026-12-12-termin-tracking-s2-code-fe-r2.md`).
Track be: round 2 APPROVED (`docs/reviews/2026-12-12-termin-tracking-s2-code-be-r2.md`). Whole branch: round 4 APPROVED at `cc438ae35` (`docs/reviews/2026-12-12-termin-tracking-s2-code-branch-r4.md`).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | info (rollout prerequisite) | live QA setup | The banner (BR29) and the badge readers need `purchase:tracking:write` and `purchase:tracking:read`; no active development account holds them (same as S4 Q1, L552) | user (RBAC administrator) | rollout note in the PR |
| Q3 | medium | live L2 | The payment banner rendered at the page top, out of view while the user is in the card `Termin Pembayaran` after the save | FE | fixed in `588f16260`; ui.md updated `a684fe9c7` |
| Q4 | low | live L1b | The narrow-screen PO card of tab `Terbuka` showed no `Estimasi Selesai` | FE | fixed in `a69bfeb3e` |
| Q2 | low | O7 baseline | `W/qc/sampling-standard/sampling-standard-edit.test.tsx` timed out at 30 s in the full `test:ui` while the host ran parallel reviews; the file alone passed 70/70 | - | flake under host load (L201), no change |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open (Q3 fixed; Q1 is a rollout prerequisite).
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael (QA), 2026-12-12.
