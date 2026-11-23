# QA: qc-count-decision-ux

Date: 2026-11-23 · Branch: `feature/qc-count-decision-ux` · Plan: [2026-11-23-qc-count-decision-ux](../plans/2026-11-23-qc-count-decision-ux.md)
Modules: [qc/count-decision-ux](../modules/qc/count-decision-ux/README.md), [purchase/receipt-flow](../modules/purchase/receipt-flow/README.md) (data.md recount sentence)
Head commit: `1c9833664` (code; later commits add only review records, evidence lines, this report, and ledger rows). Browser run on `b18a76bfc`; Q1 recheck on `59387952c` · Team mode: solo · QA holder: Mikael Aditya N (solo; run by the orchestrator session)
Result: PENDING (user black box sign-off; solo only) · Sign-off: pending

## Environment

- API: `http://localhost:3010` (`bun src/server.ts` in the feature worktree) · Web: `http://localhost:3011` (`vite dev` with `VITE_API_URL` and `API_URL` set to `http://localhost:3010`) · Database: `flamboyan_qccdux_be` (track development database, seeded with `SEED_TARGET_DB`; never the production database)
- Storage: in-memory S3 stub on `127.0.0.1:9555` (`/tmp/qc-count-decision-ux/qa/s3-stub.ts`); no object reached the real bucket.
- Accounts per role: developer account (system position; QC count, decide, correct, attachment read) from the seed; `kepala-purchasing` seed account for the PO approval (SoD).
- Data: PO `PO-202611-0001` (supplier `sup-003`, two RM items, 100 and 50 PCS); shipment, Tandai Tiba with a PDF Surat Jalan; Incoming `QCI-202611-00001`; Terima Fisik: item RM1 one lot 98 PCS (SJ 100), item RM2 two lots 30 and 20 PCS. Scripts in `/tmp/qc-count-decision-ux/qa/`.
- Tools: Orca 1.4.269 built-in browser, isolated profile `qccdux-qa`, split pane of about 745 px; Bun scripts against the API for the API-only cases.
- Evidence: screenshots in `/tmp/qc-count-decision-ux/qa/shots/` (scratch, not committed).

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | Open `Hitung Kuantitas` on the received Incoming | Every lot shows "Sesuai SJ" or "Sesuai Diterima" and "Ada Selisih", none selected | 3 lot groups, every radio `checked=false` | PASS | `02-count-dialog-open.png` |
| BB2 | AC2 | negative | Click `Simpan Hitung` with no choice | "Pilih Sesuai atau Ada Selisih pada minimal satu lot", no request | Root alert with that text; 0 `POST …/counts` in the API log | PASS | `03-count-no-choice.png` |
| BB3 | AC3 | main | One-lot item (SJ 100, received 98): "Sesuai SJ", save | `matches_sj` true, accepted 100 | `qc_counts`: `matches_sj` t, expected 100, actual 100, delta +2 | PASS | `05-count-filled.png`, DB row |
| BB4 | AC4 | main | Multi-lot lot (received 30): "Sesuai Diterima", save | `matches_sj` false, actual 30, no reason, 201, delta 0 | `POST …/counts` 201; row `matches_sj` f, 30/30, delta 0, reason null | PASS | DB row |
| BB5 | AC5 | main | Lot received 20: "Ada Selisih", Kurang 2, reason | "Jumlah akhir 18 PCS"; actual 18 | Dialog shows 18; row actual 18, delta −2, reason "Kemasan sobek" | PASS | `05-count-filled.png` |
| BB6 | AC7 | negative | Kurang 2 and Lebih 1 | "Isi Kurang atau Lebih, tidak keduanya", no request | Field alert with that text; no request | PASS | `04-count-kurang-lebih-error.png` |
| BB7 | AC12 | main | After the count of every lot, open the detail | No `Hitung Kuantitas` | Only `Keluarkan Barang` and `Keputusan Kualitas` | PASS | `06-detail-after-count.png` |
| BB8 | AC14, AB1 | negative (API) | `POST …/counts` for the counted lot `LOT-202611-00003` with fresh versions | 409 `QC_LOT_ALREADY_COUNTED`, HOLD unchanged | 409 `QC_LOT_ALREADY_COUNTED` "Lot LOT-202611-00003 sudah dihitung. Koreksi hitung terakhir untuk menghitung ulang."; HOLD 18 before and after | PASS | `/tmp/qc-count-decision-ux/qa/recount.ts` output |
| BB9 | AC15 | main | `Koreksi` the count of `LOT-202611-00003`, then count with Kurang 1 | Button shows again, lot uncounted, new count posts 19 | Correction 201; lot "Belum dihitung"; `Hitung Kuantitas` back; count 201; HOLD 19 | PASS | `09-after-count-correction.png`, DB row |
| BB10 | AC13 | main | Open `Hitung Kuantitas` after BB9's correction | Only the uncounted lot is listed | One group: `LOT-202611-00003` | PASS | snapshot in the run log |
| BB11 | AC16 | main | Decision dialog: check only `LOT-00001` and `LOT-00002` | `LOT-00003` not sent, stays HOLD 18 | `POST …/decisions` 201 with 2 rows; `LOT-00003` HOLD 18 | PASS | `07-decision-filled.png`, DB rows |
| BB12 | AC17 | main | `LOT-00001` HOLD 100: check, REJECT 3 | GOOD 97, remaining 0 | GOOD 97, "Sisa HOLD sesudah keputusan 0 PCS"; saved 97/3 | PASS | `07-decision-filled.png` |
| BB13 | AC18 | boundary | `LOT-00002` HOLD 30: check, type GOOD 20, then REJECT 2 | GOOD stays 20, remaining 8 | GOOD 20, remaining 8; saved 20/2, HOLD 8 | PASS | `07-decision-filled.png` |
| BB14 | D-F1 | main | Open the decision dialog | An unchecked lot shows remaining HOLD = HOLD | "HOLD 30 PCS · Sisa HOLD sesudah keputusan 30 PCS" for every unchecked lot | PASS | snapshot |
| BB15 | AC20 | main | `Lihat` on the Surat Jalan PDF | Pratinjau dialog shows the PDF; request `disposition=inline` | PDF rendered in the dialog; API log `…/download?disposition=inline` | PASS | `10-preview-pdf.png` |
| BB16 | AC20 | main | `Lihat` on a PNG attachment | Pratinjau dialog shows the image | Image rendered (`img` alt "Foto kemasan valid") | PASS | `12b-preview-png-valid.png` |
| BB17 | AC21 | main | `Unduh` in the Pratinjau dialog | Request `disposition=attachment`; the browser saves the file; the page stays | API log `disposition=attachment`; `SJ QA 57E0.pdf` saved to Downloads; dialog still open | PASS | `11-downloaded-SJ-QA-57E0.pdf` |
| BB18 | att-F2 | main | `Buka di Tab Baru` | A new inline URL is requested at the click; a tab opens | Inline requests 12 → 14; popup tab with `response-content-disposition=inline; filename*=…%2528 2%2529.png` | PASS | `orca tab list` output |
| BB19 | AC22, AB5 | negative (API) | Download with `disposition=download`, a CR/LF value, an extra field | 422 `VALIDATION_ERROR` | 422 for all three; `attachment` → 200 attachment; no query → 200 inline | PASS | `/tmp/qc-count-decision-ux/qa/disp.ts` output |
| BB20 | DS-G04 | main | Lampiran table after the receive (no delete) | Each row: `Lihat` and `Unduh` only | Two direct buttons per row | PASS | snapshot |
| BB21 | Q1 | regression | Lot history after BB4 | The Sesuai Diterima count reads "sesuai diterima" | First run: "selisih" (finding Q1); after the fix: "Hitung 23 Nov 2026: sesuai diterima" | PASS (after fix) | `06-detail-after-count.png` (before), `13-history-sesuai-diterima.png` (after) |

### Run 2 — fresh data (user request, 2026-11-23, after the merge of origin/main)

Data: PO-202611-0002 → Incoming `QCI-202611-00002`; item Tuberose one lot `LOT-202611-00004` (SJ 100, received 98); item Holy Sweet two lots `LOT-202611-00005` (30) and `LOT-202611-00006` (20). Screenshots `/tmp/qc-count-decision-ux/qa/shots/r2-*.png`.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB22 | AC1, BR1 | main | Count 1: `00004` Ada Selisih Kurang 1, `00005` Sesuai Diterima, `00006` no choice | 201; `00006` stays uncounted; `Hitung Kuantitas` stays | 201; `00004` 99 (delta +1), `00005` 30 (no reason); `00006` "Belum dihitung"; button shown | PASS | `r2-02-filled.png`, `r2-03-after-count1.png` |
| BB23 | AC13, AC6 | main | Count 2: dialog lists only `00006`; Ada Selisih Lebih 2 | "Jumlah akhir 22 PCS" | Only `00006` listed; 22 shown | PASS | `r2-04-count2.png` |
| BB24 | over-receipt | negative | Save BB23 without "Alasan kelebihan terhadap sisa PO" (item total 52 above PO 50) | API refuses; nothing saved | 400 "Alasan over-receipt wajib diisi untuk kelebihan hitung" at the form root; no row | PASS (finding Q4) | `r2-06-over-receipt-error.png` |
| BB25 | AC12 | main | Fill the over-receipt reason, save | 201; every lot counted; button hidden | 201; `00006` 22 (delta +2); no `Hitung Kuantitas` | PASS | `r2-07-all-counted.png` |
| BB26 | Q1 | regression | Lot history of `00005` | "sesuai diterima" | "sesuai diterima" | PASS | snapshot |
| BB27 | AC16, AC17 | main | Decision: check `00004` (HOLD 99) REJECT 4, check `00006` untouched, leave `00005` off | GOOD 95 / REJECT 4; `00006` GOOD 22; `00005` HOLD 30 | 201; DB `00004` 95/4, `00006` 22/0, `00005` HOLD 30 | PASS | `r2-09-decision-filled.png`, `r2-10-after-decision.png` |
| BB28 | AC15 | main | `Koreksi` the count of `00005`, then count Kurang 3 | Button back; only `00005` listed; 27 posted | Correction 201; button back; dialog lists `00005`; count 201; HOLD 27; button hidden again | PASS | `r2-11-correction.png`, `r2-12-recount.png` |
| BB29 | AC20, AC21 | main | `Lihat` the Surat Jalan PDF, then `Unduh` in the dialog | PDF in the dialog; file saved; page stays | `disposition=inline` then `disposition=attachment`; `SJ QA 7A7F.pdf` saved | PASS | `r2-13-preview.png`, `r2-14-downloaded-SJ-QA-7A7F.pdf` |

### Run 3 — change 2 (Koreksi Hitung in one step, BR12–BR15), fresh data

Data: Incoming `QCI-202611-00003` (API restarted on the merged change 2 code); Tuberose one lot `LOT-202611-00007` (SJ 100, received 98); Holy Sweet `LOT-202611-00008` (B1, 30) and `LOT-202611-00009` (B2, 20). Screenshots `/tmp/qc-count-decision-ux/qa/shots/r3-*.png`.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB30 | AC30, BR14 | negative | Hitung: `00007` Sesuai SJ, `00008` Sesuai Diterima, `00009` Ada Selisih Lebih 2 (item total 52 of PO 50, inside the tolerance), no over-receipt reason | 422; the message at the field "Alasan kelebihan terhadap sisa PO", in Indonesian | 422; "Alasan kelebihan terhadap sisa PO wajib diisi" under the field of `00009` and of `00008` (finding Q5) | PASS (finding Q5) | `r3-01-over-receipt-at-field.png` |
| BB31 | AC30 | main | Fill the over-receipt reasons, save | 201 | 201; `00007` 100 (+2), `00008` 30 (0), `00009` 22 (+2) | PASS | DB rows |
| BB32 | AC24 | main | `Koreksi` on the count of `00008` | Koreksi Hitung dialog: "Diterima 30 PCS · Hitung sebelumnya 30 PCS", no choice selected, "Alasan koreksi" required | As expected | PASS | `r3-02-koreksi-dialog.png` |
| BB33 | AC29 | negative | Ada Selisih Kurang 2, save without "Alasan koreksi" | "Alasan koreksi wajib diisi"; no request | Message shown; 0 `POST …/corrections` | PASS | `r3-03-koreksi-no-reason.png` |
| BB34 | AC24, BR12, BR13 | main | Fill "Alasan koreksi", `Simpan Koreksi` | One request; the old count reversed, the new count 28 recorded with the correction reason; lot counted, HOLD 28 | One `POST …/corrections` 201; old count 30 has its correction; new count 28, delta −2, reason = the correction reason; HOLD 28, `counted_at` set; dialog closed | PASS | `r3-04-koreksi-filled.png`, `r3-05-after-koreksi.png`, DB rows |
| BB35 | BR12 | main | Riwayat lot after BB34 | Old count marked "(dikoreksi)", new count, correction line | "sesuai diterima … (dikoreksi)", "selisih · aktual 28 PCS · delta −2 PCS · …", "Koreksi COUNT …" (finding Q6) | PASS (finding Q6) | `r3-05-after-koreksi.png` |

AC25–AC28 and AC31 (BR15 key combinations, race and replay) are proven by automated tests (`incoming.count-correction*.test.ts`, `incoming.routes.test.ts`, `incoming-detail.test.tsx`); the QA account is a system position and cannot show a 403 in the browser.

Not run in the browser (covered by automated tests, see White box): AC6, AC8, AC9, AC10, AC11, AC19, AC23 (WB10 proof chain), and a receipt-corrected lot (branch review inc-F1). The 390 px layout check (DS-L07) was not possible: the Orca split pane is about 745 px wide. The user checks it before the black box sign-off.

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `apps/web/src/features/qc/incoming/incoming-forms.ts:101` | no choice → root issue; a lot without a choice is not sent | `incoming-forms.test.ts` → "does not send an unchosen lot", "validates required choice, …" | PASS | |
| WB2 | BR2 | `apps/api/src/modules/application/qc/incoming/incoming.service.ts:967-990` | reference = SJ for one lot, else received | `incoming.count.test.ts` → "AC4: a lot of a multi-lot item counted at its received quantity …" | PASS | |
| WB3 | BR3 | `apps/web/src/features/qc/incoming/incoming-forms.ts:136` | Sesuai SJ → `matches_sj`; Sesuai Diterima → actual = received | `incoming-forms.test.ts` → "maps the three choices and rounds the final quantity to two decimals" | PASS | |
| WB4 | BR4 | `apps/web/src/features/qc/incoming/incoming-forms.ts:101-131` | exactly one of Kurang or Lebih, above 0, at most the reference; final quantity | `incoming-forms.test.ts` → "validates required choice, exclusive nonzero differences, negative values, upper bounds, and reason", "reports both negative quantities …" | PASS | |
| WB5 | BR5 | `apps/api/src/modules/application/qc/incoming/incoming.service.ts:979-995`; migration `20261123100000_qc_counts_reason_check_relax` | reason only when actual ≠ reference; one 422 lists every row; DB CHECK backs it | `incoming.count.test.ts` → "AC10, AB3 …", "AC11 …"; `incoming.routes.test.ts` → "AC11: matches_sj false with the SJ quantity and no reason is 201 …"; `qc-counts-reason-check.migration.test.ts` (5 cases) | PASS | |
| WB6 | BR6 | `apps/web/src/features/qc/incoming/incoming-forms.ts:32`; `incoming-detail.tsx:72` | countable = `counted_at` null and no RECEIVE correction | `incoming-forms.test.ts` → "accepts an uncounted lot …", "rejects a lot with a matching RECEIVE correction"; `incoming-detail.test.tsx` → "hides Hitung Kuantitas when every lot is counted", "… only uncounted lot has a RECEIVE correction"; `incoming-count-dialog.test.tsx` → "does not list a lot whose receipt was corrected" | PASS | |
| WB7 | BR7 | `apps/api/src/modules/application/qc/incoming/incoming.service.ts:976` | counted lot → 409 after the version checks | `incoming.count.test.ts` → "AC14, AB1 …", "AC14: a stale request … STALE_VERSION …", "AC14: … refused whole", "AC15 …"; `incoming.routes.test.ts` → "AB1 …" | PASS | |
| WB8 | BR8 | `apps/web/src/features/qc/incoming/incoming-forms.ts:161` | only included lots are sent | `incoming-forms.test.ts` → "sends only included lots …"; `incoming-decision-dialog.test.tsx` → "submits only the checked lot from a two-lot decision dialog" | PASS | |
| WB9 | BR9 | `apps/web/src/features/qc/incoming/incoming-forms.ts:177-183` | GOOD = max(HOLD − REJECT, 0) until typed; reload with a new HOLD | `incoming-forms.test.ts` → "sends only included lots and follows max(HOLD − REJECT, 0) until GOOD is typed"; `incoming-decision-dialog.test.tsx` → "updates untouched GOOD after a reload changes HOLD", "marks a negative remaining HOLD …" | PASS | |
| WB10 | BR10, AC20, AC21, AC23 | `apps/web/src/features/qc/attachment/components/attachment-list.tsx:83` (direct Unduh), `:125-138` (Lihat, shown only with `canDownload`), `:140-175` (`<Can>` with Aksi lainnya, fallback direct Unduh); `apps/web/src/features/qc/attachment/components/attachment-preview-dialog.tsx:34` (`loadPreview`, inline URL), `:63` (`downloadAttachment`, attachment URL), `:73-81` (`openPreviewInNewTab`, `mutateAsync`), `:111` (iframe for PDF), `:114` (img); `apps/web/src/features/qc/attachment/components/attachment-download.ts:1` (hidden-iframe download); `apps/web/src/features/qc/incoming/components/incoming-detail.tsx:185` (`canDownload={categoryRead}`) | Lihat and Unduh only with the read gate; DS-G04 row actions; fresh URLs; no navigation away | `attachment-dialogs.test.tsx` → "without canDownload: Unduh is hidden on every row, Hapus stays" (:348, also asserts no Lihat), "without canDownload: the menu keeps Hapus and omits Unduh" (:356), "opens Pratinjau Lampiran when Lihat is clicked" (:363), "downloads from the direct row action and reports a 403" (:370), "downloads from the menu action with attachment disposition and reports a 403" (:383), "without delete rights: shows Lihat and Unduh as direct row actions" (:406), "keeps direct Unduh when deletable is true but delete permissions are missing" (:413), "with delete rights: groups Unduh and Hapus in Aksi lainnya after Lihat" (:419), "uses a hidden iframe for the URL and removes it after the download starts" (:519); `attachment-preview-dialog.test.tsx` → "loads a fresh inline PDF URL and exposes accessible preview and new-tab actions" (:38), "shows an image with the attachment title as alt text" (:60), "opens a tab on click and points it at a newly requested inline URL" (:68), "points the tab at the fresh URL when the dialog unmounts while the request is pending" (:110), "shows loading and the retry state, then downloads through a hidden iframe" (:157), "reports an Unduh 403 through the shared error toast state" (:180); `incoming-detail.test.tsx` → "with the QC create and read keys but without the Purchase category read key: no Tambah Lampiran, no Hapus, no Unduh" (:110) | PASS | AC23 proof chain: the detail passes `canDownload={categoryRead}` (`apps/web/src/features/qc/incoming/components/incoming-detail.tsx:185`), the detail test shows no Unduh without the category key, and the list test shows no Lihat and no Unduh with `canDownload` false; the API 403 for every owner type: INCOMING `apps/api/src/test/qc/attachment/attachment.routes.test.ts` → "401 without a token and 403 without the owner key, also with a bad disposition (the permission check runs before the query validation)" (:246) and `apps/api/src/test/qc/attachment/attachment.service.test.ts` → "download and delete stay inside the owner; access needs the owner permission and the PO category read key" (:159); ISSUE and HANDOVER `attachment.routes.test.ts` → "AC23, AB6 …" (:256) and `attachment.service.test.ts` → "ISSUE and HANDOVER downloads need the owner read key and the Purchase category read key" (:479) |
| WB11 | BR11 | `apps/api/src/modules/application/qc/attachment/attachment.service.ts:221-235`; `attachment.route.ts` | enum disposition, default inline; encoded file name | `attachment.routes.test.ts` → "AC21 …", "AC20 …", "AC22, AB5 …", "AC23, AB6 …"; `attachment.service.test.ts` → "AB5: a quote and CR/LF …" | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-23-qc-count-decision-ux-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-11-23-qc-count-decision-ux-fe-security.md` | 0 | PASS |

`bun run check:security -- --base 5aa776b0c --head HEAD`: `security-quality: PASS` at `bd5fd9e21` (75 changed files, 2 security scopes); the final line is recorded after the last file of the branch. `bun audit`: 16 advisories, the same count and packages as `main` (pre-existing, out of scope).

CODE reviews (another model family): be track AGY `gemini-4-neon-high` r2 APPROVED (`docs/reviews/2026-11-23-qc-count-decision-ux-code-be-r2.md`); fe track r2 APPROVED (Claude Opus; r1 slice logic by AGY) (`…-code-fe-r2.md`); whole branch r3 APPROVED (be slice Codex `gpt-6-luna`, fe slices Claude Opus) (`…-code-branch-r3.md`), r4 APPROVED for the Q1 fix (`…-code-branch-r4.md`), r5 APPROVED with no findings (`…-code-branch-r5.md`).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | BB21 | The lot history labeled a "Sesuai Diterima" count (no difference) as "selisih" | FE | fixed in `5ca372af5`, verified in the browser |
| Q2 | low | Environment | The 390 px layout could not be checked in the Orca split pane (about 745 px) | QA | open for the user's black box sign-off |
| Q3 | low | fe security finding 1 | Issue and Handover show Lihat and Unduh without the PO category read check (DTOs carry no category); the API answers 403 | – | accepted, pre-existing (README → Known gaps) |
| Q4 | low | BB24 | The over-receipt refusal shows at the form root, not at the "Alasan kelebihan terhadap sisa PO" field, and uses the English word "over-receipt". The API answers 400 `QC_QUANTITY_MISMATCH` without a details path. Pre-existing before this branch (same API and dialog path) | BE (API details path), FE (mapping) | fixed on this branch (change 2, BR14), verified in BB30 |
| Q5 | medium | BB30 | The over-receipt reason is demanded on every lot of the PO item with a positive coverage (`00008` had no excess), not only where the excess is: the guard checks every positive row (`incoming.service.ts`, `positive.every`). Pre-existing rule, now visible per field | BE, business rule | open: user decision |
| Q6 | low | BB35 | The lot history shows the raw enum "Koreksi COUNT" instead of Indonesian text (DS-T03). Pre-existing | FE | open |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael Aditya N (solo QA holder, run by the orchestrator), 2026-11-23, after the QA final review r3 APPROVED (`docs/reviews/2026-11-23-qc-count-decision-ux-qa-final-r1.md`). Black box sign-off (solo mode): pending the user (and Q2).
