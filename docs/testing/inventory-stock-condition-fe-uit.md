# Inventory Stock Condition FE UIT

Status: browser run on 17 October 2026 stopped at U30 (Fail). See [Results (17 October 2026)](#results-17-october-2026).
The S09 API evidence is separate: `docs/superpowers/reviews/2026-10-16-stock-condition-verification.md` §S09.

FE source of the controls in this document: branch `feature/qc-incoming-po-fe`, commit `7caee011`.
If a control or a message changes after that commit, mark the case `TBD <!-- verify after FE implementation -->` and check it again.

## Scope and environment

- FE routes: `/inventory/fg/stock`, `/inventory/fg/stock/summary`, `/inventory/fg/stock/import`, `/inventory/rm/stock`, `/inventory/rm/stock/summary`, `/inventory/rm/stock/import`, `/warehouse`, `/warehouse/$slug`, `/outlet/stock`.
- FE: Vite dev server on port 3001 (`bun run dev` in `apps/web`). API: the configured origin.
- Database: a disposable test database with an exclusive slot. Do not use the development or production database for write cases.
- Storage: an S3-compatible target for attachments. If no storage target is available, the upload and download cases are blocked.
- API contracts: [stock condition](../../apps/api/docs/application/inventory/stock-condition/frontend-integration.md), [FG reject](../../apps/api/docs/application/inventory/fg/stock/reject/frontend-integration.md).

## Actors and permissions

Use non-system accounts for permission cases. A system position passes every check, so it cannot prove a 403 or a hidden control.

| Actor | Permission keys | Use |
| --- | --- | --- |
| A1 Reader | `inventory:fg-stock:read`, `inventory:rm-stock:read`, `outlet:stock:read` | Read only. No Adjust, Reject, or history controls. |
| A2 Rejecter | A1 + `inventory:fg-stock:reject` | Create reject, history, detail, upload, download |
| A3 Reverser | A2 + `inventory:fg-stock:reverse-reject` | A2 + reverse |
| A4 Stock writer | A1 + `inventory:fg-stock:write`, `inventory:rm-stock:write` | Adjust and import |
| A5 Warehouse writer | `warehouse:read`, `warehouse:create`, `warehouse:update` | `stock_role` |
| A6 No access | none of the keys above | Route guard and 403 |

Permission dependency (17 October 2026 run, U07 attempt 1): the reject and adjust dialogs load location options with `GET /warehouse` and `GET /outlet`. Give A2, A3, and A4 also `warehouse:read` and `outlet:read`. Without these keys, the `LOKASI` list is empty and the user cannot write. Issue #111 tracks automatic permission dependencies.

`inventory:stock-condition:read` has no FE consumer at `7caee011`. Do not test a stock-condition page.

## Fixtures

Create the fixtures through the API or a seed script on the test slot. Use the prefix `UIT-SC-` for codes and names.

| ID | Fixture |
| --- | --- |
| F1 | FG `UIT-SC-FG1`. FG warehouses W1 and W2 (`STANDARD`). Outlets O1 and O2. |
| F2 | F1 balances in the current month: W1 GOOD 50, W2 GOOD 20 and REJECT 3, O1 GOOD 10, O2 GOOD 5 and REJECT 1 |
| F3 | RM `UIT-SC-RM1`. RM warehouse R1 (`STANDARD`) with GOOD 10, HOLD 2, REJECT 1. RM warehouse Q1 (`QC_INCOMING`) with GOOD 4. |
| F4 | CSV files: RM old format `BARCODE,LOCATION,QTY`; RM new format with one GOOD, one HOLD, one REJECT, one `QTY 0` row, and one Q1 row; FG new format with one REJECT row and one HOLD row |
| F5 | Attachments: valid PDF (< 1 MiB), valid PNG, a 51 MiB PDF, a `.txt` file renamed to `.pdf`, a file with a name longer than 120 characters |
| F6 | A second browser session of A3 for the conflict case |

Record the start balances of F2 and F3 before each write case.

## Case matrix

State values: `Not run`, `Pass`, `Fail`, `Blocked`.

| ID | ST | Actor | Steps | Expected UI | Expected API (Network) | State |
| --- | --- | --- | --- | --- | --- | --- |
| U01 | ST-03, ST-14 | A1 | Open `/inventory/fg/stock`. Find `UIT-SC-FG1`. | Columns `GOOD`, `REJECT`, `TERSEDIA`, `TOTAL`, one column per location. No `HOLD` column. W2 shows 23, O2 shows 6. `TOTAL` 89, `GOOD` 85, `REJECT` 4, `TERSEDIA` 85. | `GET /inventory/fg/stock` 200; item has `good_qty`, `reject_qty`, `physical_qty`, `available_qty`; no `hold_qty` | Not run |
| U02 | ST-01, ST-08, ST-14 | A1 | Open `/inventory/rm/stock`. Find `UIT-SC-RM1`. | Columns `GOOD`, `HOLD`, `REJECT`, `TERSEDIA`, `TOTAL`. `GOOD` 14, `HOLD` 2, `REJECT` 1, `TERSEDIA` 10 (Q1 GOOD not available), `TOTAL` 17. | `GET /inventory/rm/stock` 200; `available_qty` 10 | Not run |
| U03 | ST-01 | A1 | Open the FG filter dialog. Open the `Kondisi` select. Then do the same on RM. | FG options: `GOOD`, `REJECT`. RM options: `GOOD`, `HOLD`, `REJECT`. | Query `stock_condition=REJECT` 200 | Not run |
| U04 | ST-14 | A1 | Open both summary pages. | Each month shows `Fisik`, `Avail`, and `G`/`R` (FG) or `G`/`H`/`R` (RM). | `GET .../summary` 200 with condition fields in `months[]` | Not run |
| U05 | ST-12 | A1 | Open `/inventory/fg/stock`. | No `Adjust` button, no `Reject` button, no `Riwayat Reject` button | No POST requests | Not run |
| U06 | ST-12 | A2 | Open `/inventory/fg/stock`. | `Reject` row button and `Riwayat Reject` show. No `Adjust` button. | — | Not run |
| U07 | ST-02, ST-13 | A2 | On W1 row FG, click `Reject`. Set `TIPE LOKASI` WAREHOUSE, `LOKASI` W1, qty 3, reason. Click `Simpan Reject`. | Dialog closes. Detail opens with `GOOD (Berkurang)` 50 → 47 and `REJECT (Bertambah)` 0 → 3. The table shows W1 total 50 (unchanged), `GOOD` 82, `REJECT` 7. | `POST /inventory/fg/stock/rejects` 201; then list `GET /inventory/fg/stock` refetch | Not run |
| U08 | ST-03 | A2 | Create a reject of 1 at O1 (`TIPE LOKASI` OUTLET). | O1 REJECT changes. O2 and W2 do not change. | 201; `location.type` `OUTLET` | Not run |
| U09 | ST-04 | A2 | Create a reject at W2 with qty 25 (GOOD is 20). | The dialog stays open and shows the API message `Saldo kondisi stok tidak mencukupi`. Balances do not change. | 400 `STOCK_INSUFFICIENT` | Not run |
| U10 | ST-05 | A2 | In DevTools, set the network to offline after submit, then retry the same form. Alternative: resend the request from the Network panel. | One document only in `Riwayat Reject` | First 201, retry 200 with the same `slug` | Not run |
| U11 | ST-07 | A3 | Open the U07 document from `Riwayat Reject`. Click `Balik Dokumen (Reverse)`. Leave the reason empty, then confirm. Then type a reason and confirm. | Empty reason: `Alasan pembalikan wajib diisi`. With reason: dialog closes; history shows the original as `REVERSED` and a new `RJR-` document. | Empty: no request. Then `POST .../reverse` 201 | Not run |
| U12 | ST-07, ST-12 | A2 | Open a `POSTED` reject detail. | No `Balik Dokumen (Reverse)` button | — | Not run |
| U13 | ST-05 | A3 | Open the same `POSTED` detail in two sessions (F6). Reverse in session 1. Reverse in session 2. | Session 2 shows the API message in the reverse box | Session 2: 409 `STALE_VERSION` or `STOCK_DOCUMENT_REVERSED` | Not run |
| U14 | ST-12 | A6 | Open `/inventory/fg/stock` and `/inventory/rm/stock` by URL. | Route guard denies the page. TBD <!-- verify after FE implementation: exact denied-page text --> | No stock GET with 200 | Not run |
| U15 | ST-12 | A2 | In DevTools, send `POST .../reverse` with the A2 token. | — | 403 `FORBIDDEN` | Not run |
| U16 | ST-12 | any | Clear the session, then open `/inventory/fg/stock`. | Redirect to login | 401 then refresh flow | Not run |
| U17 | — | A2 | Create a reject with the valid PDF from F5. | Detail lists the file. `Unduh` opens a new tab. | `POST .../attachments` 201 with `expected_version` 1; download 200 with an `https` URL | Not run |
| U18 | — | A2 | Select the 51 MiB file, then the renamed `.txt`. | 51 MiB: `Ukuran file melebihi batas maksimum 50 MB`, no request. Renamed `.txt`: the FE accepts the extension; the upload then fails and shows `Dokumen reject berhasil disimpan, namun file lampiran gagal diunggah`. | 51 MiB: none. `.txt`: create 201, upload 400 `DOCUMENT_FILE_INVALID` | Not run |
| U19 | — | A2 | Create a reject with the file whose name is longer than 120 characters. | Upload failure message as in U18 | Upload 422 (`title` maximum 120) | Not run |
| U20 | ST-15 | A4 | On `/inventory/rm/stock/import`, upload the old-format file. | Error toast through `FetchError`. TBD <!-- verify after FE implementation: toast shows the API message `Format file harus BARCODE/LOCATION/CONDITION/QTY...` --> | Preview 400 `BAD_REQUEST` | Not run |
| U21 | ST-15 | A4 | Upload the new RM file. Check the preview. Execute for the current month. | Preview shows the `CONDITION` column. The Q1 row has an error about `QC_INCOMING`. After execute: only the listed conditions change; the `QTY 0` condition shows 0. | Preview 201, execute 202, status 200 `completed` | Not run |
| U22 | ST-15, ST-01 | A4 | Upload the FG file on `/inventory/fg/stock/import`. | The HOLD row shows `CONDITION wajib GOOD atau REJECT`. | Preview 201, `invalid` 1 | Not run |
| U23 | ST-05 | A4 | Open `Adjust Stok FG`. Submit IN 5 with a reason. Resend the same request from the Network panel. | One change of 5 only | First 201 `replayed:false`; resend 200 `replayed:true` | Not run |
| U24 | ST-05 | A4 | Open `Adjust Stok RM` for R1 or Q1. Select Q1 if it shows. Submit. | Error message from the API | 400 `WAREHOUSE_STOCK_ROLE_INVALID` | Not run |
| U25 | — | A5 | Create a warehouse with type `FINISH_GOODS` and role `QC Incoming`. Then edit Q1 to `STANDARD`. | Error toast with the API message for each | 400 `WAREHOUSE_STOCK_ROLE_INVALID`; 400 `WAREHOUSE_STOCK_ROLE_LOCKED` | Not run |
| U26 | ST-14 | A1 | Open `/outlet/stock` and an outlet detail. | Columns for GOOD, REJECT, and available show. TBD <!-- verify after FE implementation: exact column labels --> | 200 with `good_qty`, `reject_qty`, `available_qty` | Not run |
| U27 | ST-14 | A1 | Throttle the network to Slow 3G. Load the FG stock page. Then block the stock request. Then search a text with no match. | Loading: table skeleton. Error: `Gagal memuat data stok. Silakan coba lagi.` with `Coba Lagi`. Empty: TBD <!-- verify after FE implementation: empty table text --> | — | Not run |
| U28 | ST-14 | A2 | Open `Riwayat Reject` with no reject documents, then with a blocked request. | Empty: `Tidak ada dokumen reject yang ditemukan.` Loading: `Memuat riwayat reject...` Error: TBD <!-- verify after FE implementation --> | — | Not run |
| U29 | — | A2, A3 | Repeat U01, U07, U11 at 375 px and at 1440 px width. | No horizontal page scroll. The table scrolls inside its card. Dialogs fit the viewport and the footer buttons show. | — | Not run |
| U30 | — | A3 | Use the keyboard only in the reject dialog and the reverse box. | Focus order follows the fields. `Esc` closes the dialog. | — | Not run |

ST-06 (concurrency), ST-09 (carry-forward), ST-10 (old writers), and ST-11 (migration) have no UI control. Their evidence is in the API tests.

## Network proof

For each case, record:

- The page URL and the viewport.
- The request method, path, query, and status. For a write, record the `idempotency_key` and `expected_version` in the body.
- The response `code` for an error, and the `slug`, `version`, and `status` for a document.
- The rendered quantities before and after.
- A screenshot, and the console and page errors.

Do not record the `Authorization` header, cookies, tokens, or presigned URL query strings.

## Viewports

- Mobile: 375 × 812.
- Tablet: 768 × 1024.
- Desktop: 1440 × 900.

## Cleanup

1. Reverse each reject document that a case created, if the case did not reverse it.
2. Do not delete documents or attachments through SQL on a shared database. Documents stay for audit.
3. On a disposable test database, delete the `UIT-SC-` fixtures in this order: movements, attachments, reversal documents, documents, balances, items, warehouses, outlets.
4. Delete the storage objects under `stock-condition-documents/` that the run created.
5. Record the test slot release in the verification report.

## Mutation risk

- Every write case (U07–U13, U17–U25) changes balances, documents, or storage. Run them only on the disposable test slot.
- A reject and a reversal are permanent audit records. The cleanup on a shared database is a reversal, not a delete.
- The import writes the absolute balance of each listed condition for the target month. A wrong file can set a balance to 0.
- An attachment upload writes an object to storage before the database row. A failed upload deletes its object. A replay deletes the second object.
- A `stock_role` change is locked after stock history exists. Use a new warehouse for U25.

## Known FE observations at `7caee011`

- The reject dialog default date uses the browser time zone. The API checks the date in Asia/Jakarta. Run the cases in a browser set to Asia/Jakarta, or set the date by hand.
- The history search placeholder names "alasan", but the API search does not match the reason.
- The detail dialog has no attachment upload or delete control.

## Sign-off

| Area | Result |
| --- | --- |
| Automated API (S09 live check) | See the verification report §S09 |
| Browser and visual | Partial run on 17 October 2026: 21 Pass, 1 Fail (U30), 8 Not run. See Results. |
| Business acceptance | Pending user assessment |

## Results (17 October 2026)

Run by the Integration B worker (task `task_e27d58ba9748`, dispatch `ctx_f7cd322dff8a`) on branch `feature/qc-incoming-po` at `ea1ac2f5`.

Environment:

- API `bun src/server.ts` on `localhost:3000`, import workers, and a local S3 stub on `127.0.0.1:9555`.
- Database `flamboyan_stock_test`, Redis db 4. The project seed ran first (`SEED_TARGET_DB=flamboyan_stock_test`).
- FE `bun run dev` on port 3001 with `VITE_API_URL=http://localhost:3000`. The Vite `/api` proxy returned the app 404 page, so the browser called the API directly (CORS allows `localhost:3001`).
- Chromium headless (Playwright), time zone `Asia/Jakarta`, locale `id-ID`, viewport 1440 × 900.
- Actors A1–A6: non-system positions and users made through `POST /rbac/positions` and `POST /users`. Fixtures F1–F3: warehouses through `POST /warehouse`; items, outlets, and opening balances through a seed script with `postStockEntries`.

The run stopped at the first product Fail (U30), as the task instructions require. Screenshots are in [`docs/superpowers/reviews/assets/stock-condition-uit/`](../superpowers/reviews/assets/stock-condition-uit/). Network values are the browser requests under `/api/app`.

| ID | State | Evidence (screenshot) | Network (method path → status) and notes |
| --- | --- | --- | --- |
| U01 | Pass | `u01-fg-stock-a1-1440.png` | `GET /inventory/fg/stock` → 200. Item has `good_qty`, `reject_qty`, `physical_qty`, `available_qty`, no `hold_qty`. No `HOLD` column. GOOD 85, REJECT 4, TERSEDIA 85, TOTAL 89. W2 23, O2 6. No horizontal scroll at 1440. |
| U02 | Pass | `u02-rm-stock-a1-1440.png` | `GET /inventory/rm/stock` → 200, `available_qty` 10. GOOD 14, HOLD 2, REJECT 1, TERSEDIA 10, TOTAL 17. |
| U03 | Pass | `u03-fg-kondisi-options.png`, `u03-rm-kondisi-options.png` | FG options GOOD, REJECT. RM options GOOD, HOLD, REJECT. `GET /inventory/fg/stock?stock_condition=REJECT…` → 200. |
| U04 | Pass | `u04-fg-summary.png`, `u04-rm-summary.png` | `GET /inventory/{fg,rm}/stock/summary` → 200 with condition fields in `months[]`. October: FG `Fisik 89, Avail 85, G 85, R 4`; RM `Fisik 17, Avail 10, G 14, H 2, R 1`. |
| U05 | Pass | `u05-fg-a1-no-write-controls.png` | No `Adjust`, `Reject`, or `Riwayat Reject`. No POST to `/api/app`. |
| U06 | Pass | `u06-fg-a2-controls.png` | `Reject` and `Riwayat Reject` show. No `Adjust`. |
| U07 attempt 1 | Fail (setup, see note 1) | `u07-attempt1-fail-empty-location.png` | `GET /warehouse` → 403, `GET /outlet` → 403. The `LOKASI` list was empty. No data was written. |
| U07 | Pass | `u07-reject-dialog-filled.png`, `u07-reject-detail.png`, `u07-table-after.png` | `POST /inventory/fg/stock/rejects` → 201 (`RJF-202610-00001`), then list `GET` refetch → 200. Detail `GOOD (Berkurang) 50 → 47`, `REJECT (Bertambah) 0 → 3`. Table W1 50, GOOD 82, REJECT 7. |
| U08 | Pass | `u08-table-after-outlet-reject.png` | `POST …/rejects` → 201, `location.type` `OUTLET`. O1 total stays 10 (REJECT changes). O2 6 and W2 23 do not change. REJECT 8. |
| U09 | Pass | `u09-insufficient.png` | `POST …/rejects` → 400 `STOCK_INSUFFICIENT`. The dialog stays open with `Saldo kondisi stok tidak mencukupi`. W2 stays 23. |
| U10 | Pass | `u10-after-network-failure.png`, `u10-after-retry.png` | The first POST reached the API (201) and the browser got a network failure. The retry used the same `idempotency_key` → 200 with the same `slug`. One document only; REJECT 9. |
| U11 | Pass | `u11-empty-reason.png`, `u11-history-after-reverse.png` | Empty reason: `Alasan pembalikan wajib diisi`, no request. `POST …/reverse` (`expected_version` 1) → 201 `RJR-202610-00001`. History shows `RJF-202610-00001` as `REVERSED`. |
| U12 | Pass | `u12-a2-no-reverse.png` | A2 on a `POSTED` detail: no `Balik Dokumen (Reverse)`. |
| U13 | Pass | `u13-session2-conflict.png` | Session 1 `POST …/reverse` → 201. Session 2 → 409 `STALE_VERSION`; the box shows `Versi dokumen sudah berubah, muat ulang data`. |
| U14 | Pass | `u14-a6-fg-redirect.png`, `u14-a6-rm-redirect.png` | Both routes redirect to `/` (Dashboard). There is no denied page. No stock GET in the browser. |
| U15 | Pass | — | `POST …/rejects/:slug/reverse` with the A2 token, sent outside the page → 403 `FORBIDDEN`. |
| U16 | Pass | `u16-no-session-login.png` | No session: redirect to `/login?next=%2Finventory%2Ffg%2Fstock…`. |
| U17 | Pass | `u17-detail-attachment.png` | Create 201, `POST …/attachments` → 201, download → 200. `Unduh` opens a new tab. The URL is `http://127.0.0.1:9555/…` (local S3 stub), not `https`. |
| U18 | Pass | `u18-51mib-message.png`, `u18-txt-upload-failed.png` | 51 MiB: `Ukuran file melebihi batas maksimum 50 MB`, no request. Renamed `.txt`: create 201, upload 400 `DOCUMENT_FILE_INVALID`, toast `Dokumen reject berhasil disimpan, namun file lampiran gagal diunggah`. |
| U19 | Pass (expectation changed, see note 2) | `u19-long-name-uploaded.png` | File name 133 characters. Create 201, upload 201. |
| U26 | Pass | `u26-outlet-stock-list.png`, `u26-outlet-detail-o2.png` | `GET /outlet/stock` → 200 and `GET /outlet/stock/uit-sc-o2` → 200 with `good_qty`, `reject_qty`, `available_qty`. Columns `GOOD`, `REJECT`, `TERSEDIA`, `TOTAL FISIK`. O2: 5, 1, 5, 6. |
| U28 | Pass | `u28-history-empty.png`, `u28-history-loading.png`, `u28-history-error.png` | Empty: `Tidak ada dokumen reject yang ditemukan.` Loading: `Memuat riwayat reject...`. Blocked request: `Gagal memuat riwayat dokumen reject.` with `Coba Lagi`. |
| U30 | **Fail** | `u30-fail.png`, `u30-reject-focus.png`, `u30-reverse-box-focus.png` | Reject dialog focus order: `TIPE LOKASI` → `LOKASI` → `TANGGAL KEJADIAN` → `JUMLAH REJECT` → `ALASAN REJECT` → `CATATAN` → `Batal` → `Simpan Reject` → `Close`. The `LAMPIRAN` control (`Pilih File Dokumen`) is not in the Tab order. A keyboard user cannot add an attachment. `Esc` closes the dialog. The reverse box: `Enter` opens it, `Batal` and `Konfirmasi Balik Dokumen` are in the Tab order. |
| U20–U25, U27, U29 | Not run | — | The run stopped after the U30 Fail. |

Notes:

1. U07 attempt 1: the coordinator classified the empty `LOKASI` list as an actor setup gap, not a regression of this branch. The actors A2, A3, and A4 then got `warehouse:read` and `outlet:read` through `PUT /rbac/positions/:id/permissions`. See the permission dependency under Actors.
2. U19: since `464ab2f4`, the FE cuts the attachment `title` to 120 characters. The upload succeeds. The expected 422 in the case matrix applies to `7caee011` only.
3. U30 source: `reject-dialog.tsx` renders the file input with `className="hidden"` and a `<label>` as the visible control. Neither element can receive focus.

Observations (not case failures):

- A1 (read only) gets 403 on `GET /warehouse`, `GET /outlet`, and `GET /inventory/rm` from the option lookups of the stock pages. The pages still show the stock data. The `Lokasi` filter has no options for A1.
- The Vite dev proxy (`vite.config.ts`, `/api` → `localhost:3000`) did not forward `/api` requests in this run. They returned the app 404 page.

Final balances before cleanup: W1 GOOD 46, REJECT 4; W2 GOOD 20, REJECT 3; O1 GOOD 10, REJECT 0; O2 GOOD 5, REJECT 1. Documents: 6 `RJF-`, 2 `RJR-`, 2 attachments.

Cleanup: the `UIT-SC-` fixtures were deleted in the order of the Cleanup section. Then the UIT users, positions, and division were deleted through the API. The S3 stub kept objects in memory only and stopped at the end of the run.
