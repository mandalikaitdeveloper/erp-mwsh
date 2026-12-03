# PO number format per PO category — UI

Status: implemented ([numbering plan](../../../plans/2026-12-02-po-number-format.md), [form redesign](../../../plans/2026-12-03-po-edit-fiori.md))

Requirements: [README.md](README.md) (BR1–BR17, AC1–AC74). Floorplans follow `docs/DESIGN.md` →
Screen Patterns and `frontend-design`. No new screen and no new dialog. The change touches the PO
detail header, the section "Tanggal dan Nomor PO" of the "Ubah PO" sheet, and the approve and
submit dialogs. All three write surfaces adopt the uncertain outcome of a lost answer.

Design decisions (`frontend-design` steps 1–8):

- Task: a Purchasing user with the amend key corrects the PO date or the PO number of one
  `ORDERED` PO. It is a rare correction, not a daily task.
- Floorplan: the object page `/purchase/po/$slug` stays (DS-F01). The edit stays in the "Ubah PO"
  sheet (user decision D1). The sheet holds line items, so DS-F04 asks for a page; this is an
  existing deviation that the user kept, not a new one.
- Actions: one icon-only pencil at the PO title opens the sheet (DS-B05: "edit" is known to every
  user; it has an `aria-label` and a `Tooltip`). "Simpan Perubahan" is the primary action in the sheet footer (DS-B01).
- Control: the radio group displays up to three choices at once (DS-O02, approved mockup).
  The manual field groups the fixed prefix and editable sequence.
- Messages: a number error with a field is a field error; an error without a field is an `Alert`
  in the sheet or the dialog; a lost answer is the uncertain state of DS-M07 (user Q22, Q24).

## Screen flow

```mermaid
flowchart LR
    A[Setujui or Terbitkan dialog] -->|PO becomes ORDERED with a number in the format of its PO category, BR1| D[PO detail]
    D -->|Pencil at the PO number, display rule below| S[Sheet Ubah PO, section Tanggal dan Nomor PO]
    D -->|Ubah PO, key amend| S
    S -->|Simpan with Catatan amend| D
    S -->|Answer lost| U[Read-only, Status penyimpanan belum pasti]
    A -->|Answer lost| U
    U -->|Kirim Ulang, same key| D
    D -->|Refetch hides the open form while an attempt is uncertain| B[Warning Alert with Buka Form]
    B -->|Buka Form| U
```

Entry per role: an approver enters at "Setujui"; a user with `order` and `publish` at
"Terbitkan" when the PO approval is off; a user with the `amend` key at the pencil or at "Ubah PO".

## Screens

| Screen | Floorplan | Change |
|---|---|---|
| PO detail (`/purchase/po/$slug`) — header | Object page (existing) | Pencil icon at the right of the PO title; warning `Alert` with "Buka Form" for an uncertain attempt |
| PO detail — sheet "Ubah PO" | Sheet (existing) | Section "Tanggal dan Nomor PO": number choice, 3-digit manual input, new texts; uncertain state |
| PO detail — dialogs "Setujui" and submit ("Ajukan" or "Terbitkan") | Dialog (existing) | Error mapping by code; uncertain state |

## Command attempt

`PurchaseOrderDetailPage` (`po-detail-page.tsx`) owns one command attempt slot per PO, above its
loading and error switch (ADR 0015 §8). The attempt names its command: amend, approve, or submit.
The rules of the slot and the codes that end an uncertain resend are in
[flow.md](flow.md#lost-answer-in-the-po-detail-br17-ds-m07-fs12).

- While the slot is taken, the write actions of the other two commands are hidden.
- When the form is not on screen, the page shows a warning notice in every branch: with "Buka
  Form" when the PO is loaded (AC65); without PO data while it loads; and without PO data with
  "Periksa Akses" when the load fails or the read is denied, also by the client capability check
  (AC72, AC73). The table of branches is in `flow.md`.
- "Tutup" in "Tutup tanpa memastikan status?" is a confirmed close: it ends the attempt.
- After an identity change, or a 401, 403, or 404 answer to a resend, "Kirim Ulang" is hidden and
  the form shows the blocked reason of the outcome layer.

## Elements

### PO detail — header

```wireframe
Kembali ke Daftar @muted
POL20261126001 | Pensil | ORDERED | Ubah PO @muted | Cetak @muted
Supplier · kode · Tanggal PO
Nomor lama: PO-202611-000124
```

| Element | Data shown or sent | Action | Endpoint | Permission | AC |
|---|---|---|---|---|---|
| Pencil icon button, at the right of the PO title | `aria-label` and tooltip "Ubah tanggal dan nomor PO". Display rule below | Opens the sheet "Ubah PO" with the section "Tanggal dan Nomor PO" in view and the focus on "Tanggal PO" | `GET /api/app/purchase/po/:slug` (`category`, `status`, `number_change_block`, `number_series`) | `purchase:po:<category>:amend` | AC23, AC52, AC55, AC63 |
| PO title (existing) | The current `po_number` in any stored form | — | `GET /api/app/purchase/po/:slug` | `read` | AC37 |
| "Nomor lama" (existing) | `retired_po_numbers`, oldest first | — | `GET /api/app/purchase/po/:slug` | `read` | AC17, AC23 |
| Warning notice "Status penyimpanan PO belum pasti." | Shown while an attempt is uncertain and its form is hidden. "Buka Form" when the PO is loaded; "Periksa Akses" without PO data when the load fails or the read is denied | "Buka Form" opens the command in the slot state; "Periksa Akses" refetches the detail | `GET /api/app/purchase/po/:slug` | "Buka Form": the key of the command. "Periksa Akses": none, it is shown after a denial | AC65, AC72, AC73 |

Pencil display rule: the viewer holds the amend key of the PO `category`, `status` is `ORDERED`,
`number_change_block` is null, `number_series` is present and not null, and no attempt of another
command holds the slot. Otherwise the pencil is hidden, not disabled (DS-O03).

"Ubah PO" keeps its existing rule: shown for `ORDERED` and `PARTIALLY_RECEIVED` with the amend
key (`po-detail-actions.tsx:95`). On a blocked PO it opens with the blocked note in the section,
and the other sections stay editable (AC52).

### PO detail — sheet "Ubah PO", section "Tanggal dan Nomor PO"

```wireframe
Ubah PO PO-202611-000124 @primary
Tanggal dan Nomor PO
Tanggal PO * | 26 Nov 2026
Penomoran PO | ○ Pertahankan nomor · ○ Pakai format baru · ● Isi urutan manual
Urutan PO | POL20261126 [050]
Nomor setelah disimpan | POL20261126050
Catatan perubahan *
Batal @muted | Simpan Perubahan @primary
```

| Element | Data shown or sent | Action | Endpoint | Permission | AC |
|---|---|---|---|---|---|
| Date picker `po_date` (existing) | Current `po_date`; allowed range from `po_date_rule` | Pick a day; sent only when it differs | `PATCH /api/app/purchase/po/:slug/amend` | `amend` | AC17, AC19, AC20, AC21 |
| Radio group "Penomoran PO" | The options below; the default is the first option | Choose one | — | `amend` | AC23, AC27, AC62 |
| Read-only preview "Nomor setelah disimpan" | The number that the save gives, from the shared number functions, `number_series`, `po_number`, `po_date`, and `retired_po_numbers` (table below) | — | `GET /api/app/purchase/po/:slug` | `read` | AC17, AC20, AC23, AC40 |
| Manual input "Urutan PO" | Fixed text: the preview text of the series and the picked date. The user types 3 digits. Sends `po_number_change` `{ mode: "MANUAL", sequence }` | Type | `PATCH .../amend` | `amend` | AC27, AC28, AC29, AC31–AC33, AC42 |
| Missing-prefix note | Shown when `number_series` is null. The date and number controls are hidden | — | `GET /api/app/purchase/po/:slug` | `read` | AC55 |
| Reload note | Shown when `number_series` is absent (an older API). The date and number controls are hidden | — | `GET /api/app/purchase/po/:slug` | `read` | AC63 |
| Blocked note (existing) | `number_change_block` → the existing texts; the date and number controls are hidden | — | `GET /api/app/purchase/po/:slug` | `read` | AC34, AC35, AC52, AC53 |
| Catatan perubahan (existing) | `reason`, required, max 500 | Type | `PATCH .../amend` | `amend` | AC17, AC23 |
| Simpan Perubahan (primary) | `expected_version`, the `idempotency_key` of the attempt, the changed fields, and `po_number_change` when the option is "Pakai format baru" or "Isi urutan manual" | Submit | `PATCH .../amend` | `amend` | AC22, AC43, AC44 |
| Field errors | `PURCHASE_ORDER_NUMBER_TAKEN` with a field, and a 400 or 422 on `po_number_change` or `po_number_change.sequence` → at the radio group or the manual input | — | `PATCH .../amend` | — | AC26, AC31–AC33, AC41, AC42, AC66 |
| Sheet `Alert` (error) | An error without a field: `PURCHASE_ORDER_NUMBER_TAKEN` of an automatic number, `PURCHASE_ORDER_NUMBER_EXHAUSTED`, `PURCHASE_FRAGRANCE_PREFIX_NOT_SET`, and unmapped paths. The sheet stays open | — | `PATCH .../amend` | — | AC50, AC56, AC66 |

Options in the "Penomoran PO" radio group:

| Option | Shown when | Sends |
|---|---|---|
| "Pertahankan nomor" | The picked date equals the stored PO date | Nothing for the number |
| "Buat nomor otomatis" (in the place of "Pertahankan nomor") | The picked date differs from the stored PO date | Nothing for the number; the server applies BR9 or BR10 |
| "Pakai format baru" | The picked date equals the stored PO date and the stored number is a non-conforming number | `{ mode: "AUTOMATIC" }` |
| "Isi urutan manual" | Always, while `number_series` is present and not null | `{ mode: "MANUAL", sequence }` |

When the user picks another date while "Pakai format baru" is chosen, the radio group switches to
"Buat nomor otomatis", so the form never sends `AUTOMATIC` with a date change (AC41, AC62).

Read-only preview:

| Case | Text |
|---|---|
| "Pertahankan nomor" | The stored number |
| "Buat nomor otomatis", `POI` or `POL` PO | "`POL20261120…` (nomor baru otomatis saat disimpan)" |
| "Buat nomor otomatis", fragrance PO, same year, stored number in the fragrance format of its prefix, and the new text is not in `retired_po_numbers` | "`FOM20092026-026` (urutan tetap bila belum dipakai PO lain)" |
| "Buat nomor otomatis", fragrance PO, other cases | "`FOM22092026-…` (nomor baru otomatis saat disimpan)" |
| "Pakai format baru" | "`POL20261126…` (nomor baru otomatis saat disimpan)" |
| "Isi urutan manual" | The fixed prefix plus a valid sequence, for example `POL20261126050`. Empty while the sequence is invalid. |

The amend summary (`amend-summary.tsx`) keeps its rows "Tanggal PO" and "Nomor PO" (before →
after). An automatic number shows the outcome line text until the server answers; after the
save, the detail shows the saved number.

### PO detail — dialogs "Setujui" and submit

The layout does not change. Two parts change:

| Element | Data shown or sent | Action | Endpoint | Permission | AC |
|---|---|---|---|---|---|
| Error mapping | `STALE_PURCHASE_ORDER_VERSION` → the existing reload flow. `PURCHASE_ORDER_NUMBER_EXHAUSTED`, `PURCHASE_FRAGRANCE_PREFIX_NOT_SET`, `PURCHASE_ORDER_NUMBER_TAKEN` → the server message in the dialog `Alert`, no reload | — | `POST /api/app/purchase/po/:slug/approve`, `POST /api/app/purchase/po/:slug/submit` | `approve`; `order` and `publish` | AC15, AC51, AC61 |
| Uncertain state | The state of DS-M07 (next section) with the same key | "Kirim Ulang" | same | same | AC57–AC60 |

### Uncertain state (DS-M07), the same in the sheet and in both dialogs

```wireframe
Ubah PO PO-202611-000124 @primary
Status penyimpanan belum pasti | Periksa Data @muted
Semua field hanya-baca
Tutup @muted | Kirim Ulang @primary
```

| Element | Data shown or sent | Action | Endpoint | Permission | AC |
|---|---|---|---|---|---|
| Warning `Alert` | Title "Status penyimpanan belum pasti"; body "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali." When the resend is blocked, the body shows the blocked reason of the outcome layer instead, and "Tutup" is the only footer action | "Periksa Data" refetches the detail | `GET /api/app/purchase/po/:slug` | `read` | AC46, AC59 |
| Kirim Ulang (primary) | The same `idempotency_key` and body. Hidden after an identity change or a 401, 403, or 404 answer to a resend | Resend | the command endpoint | the key of the command | AC44, AC46, AC59, AC60 |
| Close | Asks "Tutup tanpa memastikan status?" with "Tutup" and "Batal" | Close | — | — | AC46 |
| Saved, refresh failed | Success toast; the form closes; the detail shows the warning `Alert` "PO tersimpan. Data terbaru gagal dimuat." with "Muat Ulang" | "Muat Ulang" | `GET /api/app/purchase/po/:slug` | `read` | AC68 |

## UI text

| Place | Text |
|---|---|
| Pencil tooltip and `aria-label` | "Ubah tanggal dan nomor PO" |
| Radio group label | "Penomoran PO" |
| Options | "Pertahankan nomor", "Buat nomor otomatis", "Pakai format baru", "Isi urutan manual" |
| Manual input label | "Urutan PO" |
| Manual input helper | "Masukkan 3 digit dari 001 sampai 999." |
| Manual input error (form) | "Isi 3 digit urutan (001–999)" |
| Missing-prefix note | "Prefix nomor PO fragrance belum diatur. Hubungi administrator sistem." |
| Reload note | "Muat ulang halaman untuk mengubah tanggal dan nomor PO." |
| Access changed in the session | "Akses Anda berubah. Muat ulang halaman untuk melihat PO ini." with "Muat Ulang Halaman" |
| Number taken (server) | "Nomor PO sudah dipakai" |
| Conforming number (server) | "Nomor PO sudah sesuai format" |
| Format baru with a date change (server) | "Format baru hanya bisa dipilih tanpa mengubah Tanggal PO" |
| Sequence exhausted, `POI` or `POL` (server) | "Urutan nomor PO untuk tanggal ini sudah habis (maksimal 999). Pilih Tanggal PO lain." |
| Sequence exhausted, fragrance (server) | "Urutan nomor PO fragrance tahun ini sudah habis (maksimal 999). Hubungi administrator sistem." |

## Permission matrix

Every role in the rows below, except the last row, also holds the `read` key of the PO category.
The status in each column header is a precondition of the action.

| Role \ action | See the PO number and "Nomor lama" | See the pencil; change the date and number (`ORDERED`, no block) | Approve (`PENDING_APPROVAL`) | Submit with the PO approval off (`DRAFT`) |
|---|---|---|---|---|
| Category `read` only | allow | deny | deny | deny |
| Category `amend` holder | allow | allow | deny | deny |
| Category `approve` holder, not the creator or submitter of the PO | allow | deny | allow | deny |
| Category `approve` holder who created or submitted the PO | allow | deny | deny | deny |
| Category `order` holder without `publish` | allow | deny | deny | deny |
| Category `order` and `publish` holder | allow | deny | deny | allow |
| A key of another PO category only (no `read` of this category) | deny | deny | deny | deny |

The `<Can>` check and the hidden pencil are UX only. The server checks the keys, the status, the
creator and submitter rule, and the change block again (BR15, AB5, AC47, AC48).

### PO list — column "Nomor PO" (no code change)

The list screen does not change. The new numbers appear in its existing column and sort.

| Element | Data shown or sent | Action | Endpoint | Permission | AC |
|---|---|---|---|---|---|
| Column "Nomor PO" (`po-list-table.tsx`) | `po_number` in any stored form, in the order of the endpoint | None on the column: the list passes no `onSortingChange` (`po-list-table.tsx:159-171`). The order comes from the URL search `sort_by=po_number&sort_order=asc` (`po-list-tabs.ts:61-74`): the text order of `po_number_sort` (ASSUMPTION A4), inside the one category that the list shows | `GET /api/app/purchase/po` | category `read` | AC71 |

## List loading mode

N/A: no new list screen.

## Forms

The existing amend form (react-hook-form) changes two form-only fields:

- `numberMode`: `KEEP`, `AUTOMATIC`, or `MANUAL`; default `KEEP`. It replaces the toggle "Isi
  nomor manual". `KEEP` shows as "Pertahankan nomor" or "Buat nomor otomatis". A date change resets `AUTOMATIC` to `KEEP`.
- `sequence`: 3 digits, used with `MANUAL`. It has the name of the wire field.

The converter (`po-amend-payload.ts`) changes: it no longer sends `po_number`; it sends `po_date`
only when it changed, `po_number_change` only for `AUTOMATIC` and `MANUAL`, and the attempt key as
`idempotency_key`; its list of changed fields gets `po_number_change`. The form never builds the
saved number: the server does (S10).

Error mapping of the sheet, by code first: `STALE_PURCHASE_ORDER_VERSION` → the existing reload
dialog; `PURCHASE_ORDER_NUMBER_TAKEN` with a field → the number field, without a field → the sheet
`Alert`; `PURCHASE_ORDER_NUMBER_EXHAUSTED` and `PURCHASE_FRAGRANCE_PREFIX_NOT_SET` → the sheet
`Alert`; a 400 or 422 → `handleApiFormError`, with `po_number_change` and
`po_number_change.sequence` mapped to the number field and other unmapped paths to the sheet
`Alert`.

## States

| State | Behavior |
|---|---|
| Detail loading | Existing skeleton |
| Blocked (`number_change_block` not null) | Pencil hidden; blocked note in the section; other amend sections stay active |
| No fragrance prefix (`number_series` null) | Pencil hidden; missing-prefix note in the section; other amend sections stay active |
| Older API (`number_series` absent) | Pencil hidden; reload note in the section; other amend sections stay active |
| Client check still denies after "Periksa Akses" | Notice "Akses Anda berubah. Muat ulang halaman untuk melihat PO ini." with "Muat Ulang Halaman" (`flow.md`) |
| Saving | Existing busy state on the primary action |
| Number error | Error text at the number field, or the `Alert` for an error without a field; the form stays open |
| Exhausted, missing prefix | Error `Alert` in the sheet or the dialog; it stays open |
| Answer lost | Uncertain state (above) |
| Saved, refresh failed | Success toast; the form closes; warning `Alert` with "Muat Ulang" on the detail |
| 409 stale | Existing reload dialog |
