# Forecast — Signatures — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/forecast/rm/`,
`apps/web/src/features/forecast/discontinue/`, `apps/web/src/features/prodev/`,
`apps/web/src/features/purchase/po/candidates/`. QA report: `docs/qa/2026-11-23-wo-recommendation-signature.md`.

The change adds one region to four existing screens and changes no floorplan. `api.md` lists
the endpoints. Rules and examples: [README.md](README.md).

Task: a planner signs the Recommendation of one unit about once a month; every reader sees and
prints the signatures of the planner and of the Work Order approvers.

## Screen flow

```mermaid
flowchart LR
  rm["/forecast/rm?group (RM Recommendation)"] -->|"Tandatangani"| sign{{"Sign dialog"}}
  prodev["/prodev/$id tab rekomendasi"] -->|"Tandatangani"| sign
  disc["/forecast/discontinue tab material"] -->|"Tandatangani"| sign
  sign -->|"Tandatangani"| rm
  rm -->|"Batalkan tanda tangan"| revoke{{"Revoke dialog"}}
  revoke -->|"Batalkan tanda tangan"| rm
  rm -->|"Print PDF"| print[["Print host"]]
  prodev -->|"Cetak / PDF"| print
  disc -->|"Cetak / PDF"| print
  cand["/purchase/po candidates card"] -->|"Cetak / PDF"| print
  profile["/me profile"] -.->|"Unggah TTD"| sign
```

Entry points: the planner enters at RM Recommendation or Discontinue; the Prodev manager at the
Prodev detail; the WO approver and the purchasing reader at the candidates card. The sign and
revoke dialogs and the RM entry stand for all three Recommendation screens.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/forecast/rm?group=…` (`app/(application)/forecast/rm.tsx`) | RM Recommendation of one group, read month `start_month`/`start_year` | `forecast:rm:read` | sign, revoke (`forecast:rm:finalize`); print (`forecast:rm:read`) | implemented |
| `/prodev/$id`, tab `rekomendasi` | Prodev Recommendation of one Projection, month "Periode WO" | `prodev:read` | sign, revoke (`prodev:manage`); print (`prodev:read`) | implemented |
| `/forecast/discontinue`, tab `material` | Discontinue Work Orders of one month | `forecast:rm:read` | sign, revoke (`forecast:rm:finalize`); print (`forecast:rm:read`) | implemented |
| `/purchase/po` draft tab, candidates card per category | Kebutuhan dari WO of one month (`wo_month`/`wo_year`) | `purchase:po:<category>:read` | print (existing) | implemented |

## Elements

### Signature panel (shared region)

Floorplan: none of its own. It is the last region of each Recommendation screen, below the
table and its pagination, inside the existing Card. It is a display region with two actions,
not a form. One component serves the three Recommendation screens; the candidates card uses
its approver part only.

```wireframe
Tanda tangan @primary
[Dibuat Oleh | image | Nama | 23 Nov 2026 10:15] [Diketahui Oleh | image | Nama C | 22 Nov 2026] [Disetujui Oleh | ( Direktur / CSCO )]
Tandatangani @secondary | Batalkan tanda tangan @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Dibuat Oleh" box, signed | `status = VALID`, `signer_name`, `signature_url`, `signed_at` | read → `GET <unit>/sign-off` | read key of the screen | AC1, AC7, AC28 |
| "Dibuat Oleh" box, no image | `signer_name`, `signed_at`, `signature_url = null` | read → `GET <unit>/sign-off` | read key | AC2 |
| "Dibuat Oleh" box, unsigned | `status = UNSIGNED`: text "Belum ditandatangani" | read → `GET <unit>/sign-off` | read key | AC18 |
| "Dibuat Oleh" box, stale | `status = STALE`: text "Belum ditandatangani — isi berubah setelah ditandatangani", no name, no image | read → `GET <unit>/sign-off` | read key | AC14, AC15, AC30 |
| "Diketahui Oleh" box | the approver sign-off of the unit (`approver_sign_off`: name, image, time, BR15, BR26); without it only the caption "( Head Dept / Manager )". `approvers[]` is audit data only | read → `GET <unit>/sign-off` | read key | AC24, AC33 |
| "Disetujui Oleh" box | the fixed text "( Direktur / CSCO )", no name, no image (wet signature) | – | read key | AC33 |
| Tandatangani (outline button) | shown when `status` is `UNSIGNED` or `STALE` | → Sign dialog | sign key of the unit | AC1, AC31 |
| Batalkan tanda tangan (ghost button) | shown when `status` is `VALID` or `STALE` | → Revoke dialog | sign key of the unit | AC11 |

`<unit>` is `/api/app/forecast/rm` (query `group`, `month`, `year`), `/api/app/prodev/projections/:id`
(query `month`, `year`), or `/api/app/forecast/discontinue` (query `month`, `year`). A failed image
shows the name and time without the image, refetches the sign-off once, then shows the text
"TTD tidak dapat dimuat" (pattern of `features/me/signature/use.signature.ts:51-78`).

### Sign dialog

Floorplan: confirmation dialog (DS-F04: no fields).

```wireframe
Tandatangani Rekomendasi FFO November 2026? @primary
Your signature preview | or Alert: Anda belum punya TTD. Hanya nama dan waktu yang tersimpan. Unggah di Profil.
Batal @muted | Tandatangani @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Preview | own `signature.url` | read → `GET /api/app/me/signature` | authenticated | AC1 |
| Alert without signature | own signature `null` | link "Unggah di Profil" → `/me` | authenticated | AC2 |
| Tandatangani | sends the unit and the `fingerprint` from the last read | `POST <unit>/sign-off` | sign key of the unit | AC1, AC9, AC13, AC32 |

Messages: success → toast "Rekomendasi ditandatangani". 409 stale → the dialog stays open with an
`Alert` "Isi rekomendasi berubah. Muat ulang, lalu tanda tangani lagi." and a "Muat ulang"
button that refetches the screen and the sign-off. 409 signed → toast error, refetch. 422 no
Work Order → toast error "Belum ada Work Order untuk ditandatangani". 403 under act-as → toast
error "Tanda tangan tidak bisa dilakukan saat act-as".

### Revoke dialog

Floorplan: confirmation dialog. Revoke removes the signature from the documents, so it confirms
(DS-M03).

```wireframe
Batalkan tanda tangan Rekomendasi FFO November 2026? @primary
Tanda tangan Nama A tidak lagi tampil di layar dan print.
Batal @muted | Batalkan tanda tangan @destructive
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Batalkan tanda tangan | `signer_name` | `POST <unit>/sign-off/revoke` | sign key of the unit | AC11, AC12 |

Success → toast "Tanda tangan dibatalkan". 404 → toast error, refetch.

### RM Recommendation `/forecast/rm?group=…`

Floorplan: list report (unchanged). The signature panel goes below the `DataTable`, before the
Card closes (`features/forecast/rm/components/index.tsx:297`). The unit is the group of the
route and the read month (`start_month`, `start_year`). Master RM (no `group`) has no panel.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Signature panel | see Signature panel | `GET /api/app/forecast/rm/sign-off?group&month&year` | `forecast:rm:read` | AC1, AC33 |
| Print PDF (existing) | the report rows plus the panel data | existing `POST /api/app/forecast/rm/report/print`, then a fresh `GET …/sign-off` | `forecast:rm:read` | AC28 |

### Prodev Recommendation `/prodev/$id` tab `rekomendasi`

Floorplan: object page tab (unchanged). The panel goes after `DataTablePagination`. The unit is
the Projection and the "Periode WO" month. New toolbar button "Cetak / PDF" (outline), after the
month picker.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Signature panel | see Signature panel | `GET /api/app/prodev/projections/:id/sign-off?month&year` | `prodev:read` | AC4 |
| Cetak / PDF (new) | the shown rows, then the panel | existing `GET /api/app/prodev/projections/:id/recommendation`, fresh `GET …/sign-off` | `prodev:read` | AC34 |

### Discontinue `/forecast/discontinue` tab `material`

Floorplan: list report tab (unchanged). The panel goes after the `DataTable`. The unit is the
period of the page. New toolbar button "Cetak / PDF" (outline), next to CSV.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Signature panel | see Signature panel | `GET /api/app/forecast/discontinue/sign-off?month&year` | `forecast:rm:read` | AC34 |
| Cetak / PDF (new) | the shown rows, then the panel | existing `GET /api/app/forecast/discontinue/materials`, fresh `GET …/sign-off` | `forecast:rm:read` | AC34 |

### Candidates card (Purchase)

Floorplan: worklist card (unchanged). The signature panel with the three boxes ("Dibuat Oleh" from BR20, "Diketahui Oleh", "Disetujui Oleh")
goes after the "Estimasi Pembayaran" block (`features/purchase/po/candidates/components/candidates-list.tsx:207-244`).
No sign action.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Dibuat Oleh" box | `sign_off` of the main RM group (BR20): VALID → `signer_name`, `signature_url`, `signed_at`; else "Belum ditandatangani" | `GET /api/app/purchase/po/candidates/{fragrance,general/local,general/import}/approvers?month&year` | `purchase:po:<category>:read` | AC36, AC37 |
| "Diketahui Oleh", "Disetujui Oleh" boxes | `approver_sign_off` of the main RM group (BR15); "( Direktur / CSCO )" | `GET /api/app/purchase/po/candidates/{fragrance,general/local,general/import}/approvers?month&year` | `purchase:po:<category>:read` | AC19, AC20, AC23, AC24 |
| Cetak / PDF, Cetak terpilih (existing) | the rows plus the approver boxes of the whole list | fresh `GET …/approvers` | `purchase:po:<category>:read` | AC24, AC25 |

### Print

All four prints and the screen panel show three boxes in one row (DS-P01): "Dibuat Oleh",
"Diketahui Oleh", "Disetujui Oleh". "Dibuat Oleh" holds the sign-off in the Recommendation
prints, and the sign-off of the main RM group in the candidates print (BR20). "Diketahui Oleh" holds the
approver sign-off of the unit (BR15, BR26); without it the box shows no name, only the role caption
"( Head Dept / Manager )". "Disetujui Oleh" holds the fixed text "( Direktur / CSCO )" and no
signer: a wet signature for now (user, QA round 2, 2026-11-24). "Dibuat Oleh" and a filled
"Diketahui Oleh" show the image (when present, height 48 px, grayscale not forced), the name,
and the date; "Disetujui Oleh" shows only its fixed text. The prints fetch the
signature data just before they open, so the presigned URLs are fresh. The print host waits for
`load` (images included) before `print()` (BR17).
Image source rule (screen and print): an image `src` is only a `signature_url` from the API
response, and only an `https:` URL, or an `http:` URL when the app page itself is served over
`http:` (local development with an `http` S3 such as MinIO). `javascript:`, `data:`, and `blob:`
URLs are refused. Production runs on `https:`, so it accepts only `https:` images (user, QA round 2,
2026-11-24).
When the printed table holds only part of the unit ("Cetak terpilih", one page, or a filter),
the signature area adds the line "Tanda tangan berlaku untuk seluruh Rekomendasi, bukan hanya
baris yang dicetak." The sign-off covers the fingerprint of the whole unit (fe security review
F2, 2026-11-24).

## Permission matrix

| Action (permission) | RM planner | Prodev manager | WO approver | Purchasing reader | Other reader |
|---|---|---|---|---|---|
| see RM and Discontinue panels (`forecast:rm:read`) | allow | deny | deny | deny | deny |
| sign, revoke RM and Discontinue (`forecast:rm:finalize`) | allow | deny | deny | deny | deny |
| see Prodev panel (`prodev:read`) | deny | allow | deny | deny | deny |
| sign, revoke Prodev (`prodev:manage`) | deny | allow | deny | deny | deny |
| see candidates approver boxes (`purchase:po:<category>:read`) | deny | deny | allow | allow | deny |
| print each screen (its read key) | allow | allow | allow | allow | deny |
| any sign or revoke under act-as | deny | deny | deny | deny | deny |

The roles are the default holders of each key; a role with several keys gets the union.

## States

| Region | Loading | Empty | Error | Busy |
|---|---|---|---|---|
| Signature panel | skeleton of the boxes | "Belum ditandatangani"; "Diketahui Oleh" without a name when no WO is APPROVED | inline `Alert` "Tanda tangan tidak dapat dimuat" with "Coba lagi" | the clicked button only |
| Sign and revoke dialogs | – | – | see the dialog messages | the confirm button |
| New prints | button busy while the data loads | prints the empty table text of the screen | toast error, no print window | the print button only |

## Workflow change (2026-11-24, BR21–BR30)

### Signature panel (Recommendation screens)

- A stage pill above the boxes: "Draf" (DRAFT), "Diajukan" (DIAJUKAN), "Dirilis" (DIRILIS).
- "Dibuat Oleh": maker sign-off as before. "Tandatangani" for the maker key when DRAFT; "Batalkan tanda tangan" when DIAJUKAN; hidden when DIRILIS (the maker revoke is refused, BR23).
- "Diketahui Oleh": approver sign-off (name, image, time) or the caption "( Head Dept / Manager )". For a user with the mapped candidate-approve key: "Tandatangani" when DIAJUKAN and `all_approved`; when DIAJUKAN and not all approved, the button is disabled with the hint "Semua WO harus disetujui dulu"; "Batalkan tanda tangan" when DIRILIS. The approver sign dialog is the same confirmation dialog as the maker sign ("Tandatangani Rekomendasi <unit>? sebagai Diketahui").
- "Disetujui Oleh": "( Direktur / CSCO )" as before.
- WO dialog and WO actions on the RM Recommendation, Prodev, and Discontinue screens: when the unit is DIAJUKAN or DIRILIS, the save, reset, and discard actions are disabled with the hint "Rekomendasi sudah diajukan. Batalkan tanda tangan dulu." (the server 409 is the authority).

### Kandidat WO (Purchase)

- Above the table: "Status unit" region (one row per unit of the month that has WOs in this category: main group, Kertas Tester, Prodev Projections, Discontinue). A DIAJUKAN or DIRILIS row: label, stage pill, "x dari y WO disetujui", and for an approver the actions "Tandatangani" (Diketahui) or "Batalkan tanda tangan" as in the panel rules. A DRAFT row: label, stage pill, "y WO", and the text "<unit> belum diajukan pembuat"; no approval count and no action (BR24).
- A DRAFT unit row shows "<unit> belum diajukan pembuat"; its WOs are not in the table (BR24).
- "Tambah ke PO" and the supplier compare draft action are enabled only for WOs of DIRILIS or legacy units; otherwise disabled with "Menunggu rilis (TTD approver)" (the server 422 is the authority). The check is per Work Order, from the bucket field `work_order_released` (api.md), never per category.
- The signature panel (three boxes) shows the main group: "Dibuat Oleh" maker sign-off (BR20), "Diketahui Oleh" approver sign-off of the main group (BR15), "Disetujui Oleh" ( Direktur / CSCO ).

Messages: approver sign success → toast "Rekomendasi diketahui"; approver revoke → toast "Tanda tangan approver dibatalkan"; 422 not all approved → toast "Semua WO harus disetujui dulu"; 409 has PO → toast "Sudah ada PO untuk WO unit ini"; 409 locked → toast "Rekomendasi sudah diajukan. Batalkan tanda tangan dulu."; 422 not released → toast "WO belum dirilis ke Purchase".

| Element | Data | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Stage pill | `stage` | read → `GET <unit>/sign-off` or candidates approvers `units[]` | read key | AC38, AC43 |
| Diketahui "Tandatangani" | `stage`, `all_approved` | `POST <unit>/sign-off/approver` | mapped candidate-approve key | AC43, AC44 |
| Diketahui "Batalkan tanda tangan" | `stage` | `POST <unit>/sign-off/approver/revoke` | same | AC45 |
| Status unit region | `units[]` | per-unit approver actions as above | `purchase:po:<category>:read` (+ approve key for actions) | AC38, AC43 |
| WO lock hint | `stage` | – | – | AC40 |

Permission matrix additions: approver sign and revoke — WO approver (mapped key) allow; RM planner, Prodev manager, reader, purchasing reader without the key deny; under act-as deny.
