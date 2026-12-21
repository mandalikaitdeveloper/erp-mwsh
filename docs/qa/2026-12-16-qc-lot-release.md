# QA: qc-lot-release

Date: 2026-12-16 · Branch: `feature/qc-lot-inspection` · Plan: [2026-12-16-qc-lot-quality-release](../plans/2026-12-16-qc-lot-quality-release.md)
Modules: [qc/lot-inspection](../modules/qc/lot-inspection/README.md), [qc/lot-release](../modules/qc/lot-release/README.md)
Head commit: `d3c138d9a` (later commits are docs only) · Team mode: team · QA holder: kujangga
Result: PASS · Sign-off: kujangga, 2026-12-17

Scope: lot-inspection (`S2`) BR36–BR42, BR44–BR57, AC42–AC54, AC56, AC59–AC67, AB5, AB9–AB17; lot-release (`S3`) BR1–BR22, AC1–AC29, AB1–AB10.

## Environment

- API: `127.0.0.1:3210` · Web: `localhost:3211` · Database: `flamboyan_qc_quality` (development copy, never production)
- File storage: a local fake. No file went to a real bucket.
- States: a conflict comes from a second user, and a lost answer is dropped after the server saved it. Four answers are simulated in the browser:
  a failed read (500), a failed photo storage, a stock opname, and a blocked pop-up.
- Accounts: `qa-system` (all keys), `qa-counter` (count, no decide), `qa-reader` (read only), `qa-buyer` (Purchasing), `qa-nothing` (no QC key).
- Tools: Chromium with Playwright, and an API script. The scripts and results are in `.design-board/qa/` (gitignored).

The release step ran on a copy of the development database (`flamboyan_qc_quality_release`), with the real script:
the dry run wrote nothing, `--apply` moved 1 lot and kept 2 with their reasons, and the second run moved nothing.
Earlier browser evidence of T37 covers 1440 px and 390 px: `.design-board/qa/qc-lot-visual/shots` and `prints`.

Complete suites. The web rows ran on `d3c138d9a`. The other rows ran on `38a18d5f6`, because only `apps/web` changed after it.
The 47 state checks ran again on `d3c138d9a`:

| Check | Result |
|---|---|
| `bun run --cwd apps/api test:serial` | 10,459 pass, 3 fail, all from this machine (below) |
| `bun run --cwd apps/api test:migration` (PostgreSQL 18) | 656 pass, 3 skip |
| `bun run --cwd apps/web test:ui` | 4,475 pass |
| `bun run --cwd apps/web gate` | exit 0; 5,024 logic tests pass |
| `bun run --cwd packages/shared gate` | exit 0; 2,602 pass |
| `bun run --cwd apps/api gate` | exit 0 |

The 3 failures: two isolation cases need the parallel runner, which accepts only PostgreSQL on port 5432.
The third one (`purchase-order.routes.test.ts`, AC37) expects no fragrance PO prefix. Without the local prefix its file gives 14 pass, 0 fail.

## Black box

`expected` and `actual` hold the compared values of the script, for example `[counted quantity, Selisih]`. 177 cases.
QA ran 161 of them against the running app. The other 16 name a test as evidence, because they need a race, a storage failure, or data from before the release.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | S2 AC42 | main | lot of 1.000: n unit, Ac, Re | [80,7,8] | [80,7,8] | PASS | API, `qc-lot-quality-release/api.json` |
| BB2 | S2 AC42 | negative | no baris cacat and no tick | 422 | 422 VALIDATION_ERROR Isi cacat sampel atau pilih tidak ada cacat | PASS | API, `qc-lot-quality-release/api.json` |
| BB3 | S2 AC42 | boundary | cacat sampel of 81 of 80 | 422 80 | 422 VALIDATION_ERROR Jumlah cacat melebihi 80 unit yang diperiksa | PASS | API, `qc-lot-quality-release/api.json` |
| BB4 | S2 AC42 | permission | a role without the decide key | 403 | 403 FORBIDDEN "" Permission required: qc:incoming:decide | PASS | API, `qc-lot-quality-release/api.json` |
| BB5 | S2 AC42 | negative | nothing is saved | [0,[0,0,1000]] | [0,[0,0,1000]] | PASS | API, `qc-lot-quality-release/api.json` |
| BB6 | S2 AC42 | permission | Browser, 1440 px | a reader has no Keputusan Kualitas | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB7 | S2 AC43 | boundary | 4 and 3: 7 of 80 | [7,"ACCEPT"] | [7,"ACCEPT"] | PASS | API, `qc-lot-quality-release/api.json` |
| BB8 | S2 AC43 | boundary | 4 and 4: 8 of 80 | [8,"HOLD"] | [8,"HOLD"] | PASS | API, `qc-lot-quality-release/api.json` |
| BB9 | S2 AC43 | main | 8 cacat sampel in the form | HOLD in red, only "Tahan Lot" | as expected | PASS | `qc/incoming/incoming-decision-defects.test.tsx:52` → "AC43 7 cacat recommend Terima in green; 8 recommend HOLD in red and leave only Tahan Lot" |
| BB10 | S2 AC44 | main | 3 of 80, GOOD 997, REJECT 3, no other reason | [3,997,3,null] | [3,997,3,null] | PASS | API, `qc-lot-quality-release/api.json` |
| BB11 | S2 AC45 | main | 9 cacat sampel: HOLD, 1.000 undecided, no stock moves | ["HOLD",1000,[0,0,1000]] | ["HOLD",1000,[0,0,1000]] | PASS | API, `qc-lot-quality-release/api.json` |
| BB12 | S2 AC45 | main | Tolak Seluruh Lot without cacat sortir | [1000,"REJECT",0] | [1000,"REJECT",0] | PASS | API, `qc-lot-quality-release/api.json` |
| BB13 | S2 AC46 | negative | 3 cacat sampel and GOOD 1.000 without a reason | 422 deviation_reason | 422 VALIDATION_ERROR Alasan wajib diisi | PASS | API, `qc-lot-quality-release/api.json` |
| BB14 | S2 AC46 | negative | GOOD 991 and REJECT 9 without a typed reason | 422 deviation_reason | 422 VALIDATION_ERROR Alasan wajib diisi | PASS | API, `qc-lot-quality-release/api.json` |
| BB15 | S2 AC46 | main | with the reason | [991,9,"RELEASE"] | [991,9,"RELEASE"] | PASS | API, `qc-lot-quality-release/api.json` |
| BB16 | S2 AC47 | main | Riwayat: 9 of 80, HOLD, BA number, photo, reason | [9,"HOLD","BAH-202612-00019",1,"Sudah disortir"] | [9,"HOLD","BAH-202612-00019",1,"Sudah disortir"] | PASS | API, `qc-lot-quality-release/api.json` |
| BB17 | S2 AC47 | main | Browser, 1440 px | Riwayat shows 3 and 9 cacat dari 80 unit, the recommendation, and the BA number | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB18 | S2 AC48 | main | KG lot has no sampling plan | false | false | PASS | API, `qc-lot-quality-release/api.json` |
| BB19 | S2 AC48 | main | REJECT 5, GOOD 95, no recommendation | [5,95,null] | [5,95,null] | PASS | API, `qc-lot-quality-release/api.json` |
| BB20 | S2 AC49 | main | 400 stays undecided | 400 | 400 | PASS | API, `qc-lot-quality-release/api.json` |
| BB21 | S2 AC49 | main | the next decision has no new sample and no reason | [997,3,0,null] | [997,3,0,null] | PASS | API, `qc-lot-quality-release/api.json` |
| BB22 | S2 AC49 | main | The rest of 400 after 3 cacat sampel, in the form | starts with GOOD 400 and REJECT 0; the cacat sampel is read-only | as expected | PASS | `qc/incoming/incoming-decision-defects.test.tsx:250` → "AC49 a later decision shows the cacat sampel read-only and starts with GOOD 400 and REJECT 0" |
| BB23 | S2 AC50 | negative | the tick and a baris cacat together | 422 | 422 VALIDATION_ERROR Pilih tidak ada cacat atau isi baris cacat | PASS | API, `qc-lot-quality-release/api.json` |
| BB24 | S2 AC50 | main | the tick: 0 of 80, Terima | [0,"ACCEPT",1000] | [0,"ACCEPT",1000] | PASS | API, `qc-lot-quality-release/api.json` |
| BB25 | S2 AC51 | negative | baris cacat with number 0 | 422 defects | 422 VALIDATION_ERROR Too small: expected number to be >=0.01 | PASS | API, `qc-lot-quality-release/api.json` |
| BB26 | S2 AC51 | negative | baris cacat with no reason | 422 defects | 422 VALIDATION_ERROR Alasan wajib diisi | PASS | API, `qc-lot-quality-release/api.json` |
| BB27 | S2 AC51 | negative | baris cacat with no photo | 422 defects | 422 VALIDATION_ERROR Minimal 1 foto | PASS | API, `qc-lot-quality-release/api.json` |
| BB28 | S2 AC52 | main | 6 and 1 with two defects in one unit | [7,"ACCEPT"] | [7,"ACCEPT"] | PASS | API, `qc-lot-quality-release/api.json` |
| BB29 | S2 AC53 | negative | REJECT 60 without the cacat sortir | 422 | 422 VALIDATION_ERROR Jumlah REJECT melebihi cacat yang dicatat. Tambah cacat sortir | PASS | API, `qc-lot-quality-release/api.json` |
| BB30 | S2 AC53 | main | with cacat sortir 51 | [940,60,9,"HOLD"] | [940,60,9,"HOLD"] | PASS | API, `qc-lot-quality-release/api.json` |
| BB31 | S2 AC54 | main | Tindak Lanjut REJECT shows both baris cacat | [true,true] | [true,true] | PASS | API, `qc-lot-quality-release/api.json` |
| BB32 | S2 AC54 | main | the photo opens | 200 | 200 | PASS | API, `qc-lot-quality-release/api.json` |
| BB33 | S2 AC56 | main | REJECT 9, then 991, without cacat sortir | [1000,"REJECT"] | [1000,"REJECT"] | PASS | API, `qc-lot-quality-release/api.json` |
| BB34 | S2 AC59 | negative | HOLD of a KG lot without a reason | 422 deviation_reason | 422 VALIDATION_ERROR Alasan wajib diisi | PASS | API, `qc-lot-quality-release/api.json` |
| BB35 | S2 AC59 | main | with a reason | "HOLD" | "HOLD" | PASS | API, `qc-lot-quality-release/api.json` |
| BB36 | S2 AC60 | main | Browser, 1440 px | both counted lots say Belum diputuskan | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB37 | S2 AC60 | main | Browser, 1440 px | no lot without a HOLD decision is called HOLD | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB38 | S2 AC60 | main | Browser, 1440 px | the counted lot says Belum diputuskan 990; the lot with a HOLD says HOLD | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB39 | S2 AC61 | main | the BA data | [true,1000,9,80,7,8] | [true,1000,9,80,7,8] | PASS | API, `qc-lot-quality-release/api.json` |
| BB40 | S2 AC62 | negative | sort without a BA file | 409 | 409 QC_HOLD_BA_REQUIRED "" Upload Berita Acara yang sudah ditandatangani sebelum memutuskan lot LOT-202612-00205 | PASS | API, `qc-lot-quality-release/api.json` |
| BB41 | S2 AC62 | negative | a .docx file as BA | 400 | 400 DOCUMENT_FILE_INVALID "" File harus PDF, JPEG, PNG, atau WebP dan isinya sesuai format | PASS | API, `qc-lot-quality-release/api.json` |
| BB42 | S2 AC62 | permission | BA upload without the decide key | 403 | 403 FORBIDDEN "" One permission required: qc:incoming:create, qc:issue:write, qc:incoming:decide | PASS | API, `qc-lot-quality-release/api.json` |
| BB43 | S2 AC62 | negative | delete the BA after the sort (AB17) | 409 | 409 QC_ATTACHMENT_LOCKED "" BA hanya dapat dihapus selama lot masih HOLD | PASS | API, `qc-lot-quality-release/api.json` |
| BB44 | S2 AC63 | permission | samples without qc:issue:write | 403 | 403 FORBIDDEN "" Permission required: qc:issue:write | PASS | API, `qc-lot-quality-release/api.json` |
| BB45 | S2 AC63 | boundary | samples of 998 with GOOD 997 | 422 sampel | 422 VALIDATION_ERROR Jumlah sampel melebihi GOOD | PASS | API, `qc-lot-quality-release/api.json` |
| BB46 | S2 AC63 | negative | nothing is saved | 0 | 0 | PASS | API, `qc-lot-quality-release/api.json` |
| BB47 | S2 AC63 | main | samples QC 5 and Prodev 10 | [2,982,982] | [2,982,982] | PASS | API, `qc-lot-quality-release/api.json` |
| BB48 | S2 AC64 | main | purpose Prodev, loan and return | ["PRODEV",982] | ["PRODEV",982] | PASS | API, `qc-lot-quality-release/api.json` |
| BB49 | S2 AC65 | negative | correct the HOLD after a sort | 400 QC_DOWNSTREAM_EXISTS | 400 QC_DOWNSTREAM_EXISTS "" HOLD lot LOT-202612-00205 sudah dilanjutkan dengan keputusan lain. Koreksi keputusan itu dulu | PASS | API, `qc-lot-quality-release/api.json` |
| BB50 | S2 AC65 | main | correct the HOLD, then a new count of 990 | [990,true,"BAH-202612-00024",1000] | [990,true,"BAH-202612-00024",1000] | PASS | API, `qc-lot-quality-release/api.json` |
| BB51 | S2 AC66 | main | HOLD of the rest | 400 | 400 | PASS | API, `qc-lot-quality-release/api.json` |
| BB52 | S2 AC66 | negative | REJECT 400 without cacat sortir | 422 | 422 VALIDATION_ERROR Jumlah REJECT melebihi cacat yang dicatat. Tambah cacat sortir | PASS | API, `qc-lot-quality-release/api.json` |
| BB53 | S2 AC66 | main | with cacat sortir 400 | [600,400] | [600,400] | PASS | API, `qc-lot-quality-release/api.json` |
| BB54 | S2 AC67 | main | correct REJECT 9: 9 undecided, no HOLD | [9,false] | [9,false] | PASS | API, `qc-lot-quality-release/api.json` |
| BB55 | S2 AC67 | main | also correct REJECT 991: on HOLD again | ["HOLD",1000] | ["HOLD",1000] | PASS | API, `qc-lot-quality-release/api.json` |
| BB56 | S2 AB5 | abuse | the client sends sample_size | 422 | 422 VALIDATION_ERROR Unrecognized key:  | PASS | API, `qc-lot-quality-release/api.json` |
| BB57 | S2 AB5 | abuse | the client sends recommendation | 422 | 422 VALIDATION_ERROR Unrecognized key:  | PASS | API, `qc-lot-quality-release/api.json` |
| BB58 | S2 AB5 | abuse | the client sends sample_defect_qty | 422 | 422 VALIDATION_ERROR Unrecognized key:  | PASS | API, `qc-lot-quality-release/api.json` |
| BB59 | S2 AB7 | permission | a role of another PO category decides | 403 | 403 FORBIDDEN "" Permission required: purchase:po:local:read | PASS | API, `qc-lot-quality-release/api.json` |
| BB60 | S2 AB9 | main | Browser, 1440 px | a failed photo storage shows its message; both lines and both photos stay | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB61 | S2 AB9 | abuse | The storage fails for one photo | no decision, no stock; the other object is deleted | as expected | PASS | `qc/incoming/incoming.decision-defects.test.ts:157` → "AB9: the storage fails for one photo: the other object is deleted, and nothing is stored" |
| BB62 | S2 AB10 | abuse | a PDF with a photo extension | 400 | 400 DOCUMENT_FILE_INVALID Foto harus JPEG, PNG, atau WebP dan isinya sesuai format | PASS | API, `qc-lot-quality-release/api.json` |
| BB63 | S2 AB11 | abuse | the photo through another Incoming | 404 | 404 QC_DOCUMENT_NOT_FOUND "" Foto tidak ditemukan | PASS | API, `qc-lot-quality-release/api.json` |
| BB64 | S2 AB11 | abuse | a decision that links a photo of another lot | 422 | 422 QC_DEFECT_PHOTO_INVALID Foto lama harus dari keputusan lot ini yang sudah dikoreksi | PASS | API, `qc-lot-quality-release/api.json` |
| BB65 | S2 AB12 | permission | a photo link for another PO category | 403 | 403 FORBIDDEN "" Permission required: purchase:po:local:read | PASS | API, `qc-lot-quality-release/api.json` |
| BB66 | S2 AB13 | abuse | A sort and a rejection without a BA file | refused, no stock posting | as expected | PASS | `qc/incoming/incoming.decision-hold.test.ts:109` → "AC62, AB13: without an active BA file a sort and a rejection are refused; with one file the rejection of the whole lot i" |
| BB67 | S2 AB14 | permission | BA upload by another PO category | 403 | 403 FORBIDDEN "" Permission required: purchase:po:local:read | PASS | API, `qc-lot-quality-release/api.json` |
| BB68 | S2 AB15 | abuse | GOOD at 9 of 80 without a HOLD | 422 QC_HOLD_REQUIRED | 422 QC_HOLD_REQUIRED Jumlah cacat mencapai batas tolak. Simpan lot ini sebagai HOLD dulu | PASS | API, `qc-lot-quality-release/api.json` |
| BB69 | S2 AB16 | abuse | A decision with samples and a Goods Issue at the same time | one is refused; GOOD at 0 or above | as expected | PASS | `qc/incoming/incoming.decision-samples.test.ts:168` → "AB16: a decision with samples and a Goods Issue of the same lot at the same time: one is refused, and GOOD stays at 0 or" |
| BB70 | S2 AB17 | abuse | Delete of the last BA and a decision at the same time | exactly one is saved | as expected | PASS | `qc/incoming/incoming.decision-hold.test.ts:156` → "AB17: a delete of the last BA file and a decision at the same time: exactly one is saved" |
| BB71 | S2 session | permission | API without a token | POST /qc/incoming/x/decisions answers 401 | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB72 | S2 ui.md | state | Browser, 1440 px | the empty Cacat sortir says what it is for | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB73 | S2 ui.md | state | Browser, 1440 px | a photo that the browser cannot read | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB74 | S2 ui.md | state | Browser, 1440 px | a lost answer of a decision | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB75 | S2 ui.md | state | Browser, 1440 px | Kirim Ulang of the decision stores one decision with the same key | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB76 | S2 ui.md | state | A sixth photo in one line | refused at the line | as expected | PASS | `qc/incoming/incoming-decision-defects.test.tsx:169` → "refuses an unreadable file and a sixth photo at the line" |
| BB77 | S2 ui.md | state | A lost answer of Unggah BA | the same request goes again, also after the dialog closed | as expected | PASS | `qc/incoming/decision-ba-upload-dialog.test.tsx:123` → "FS10 FS12 a lost answer outlives the dialog: the same request goes again, then the rest of the files" |
| BB78 | S3 AC1 | main | after Terima Fisik: Gudang QC HOLD, RM warehouse | [1000,0] | [1000,0] | PASS | API, `qc-lot-quality-release/api.json` |
| BB79 | S3 AC2 | main | Open after the receive | 0 | 0 | PASS | API, `qc-lot-quality-release/api.json` |
| BB80 | S3 AC2 | main | count 990: HOLD 990, Open 10 | [990,10] | [990,10] | PASS | API, `qc-lot-quality-release/api.json` |
| BB81 | S3 AC3 | main | Gudang QC GOOD, REJECT, HOLD; RM warehouse | [[997,3,0],0] | [[997,3,0],0] | PASS | API, `qc-lot-quality-release/api.json` |
| BB82 | S3 AC4 | main | Di QC and recommendation before | [997,1003] | [997,1003] | PASS | API, `qc-lot-quality-release/api.json` |
| BB83 | S3 AC4 | main | after the Penyerahan | [0,1003] | [0,1003] | PASS | API, `qc-lot-quality-release/api.json` |
| BB84 | S3 AC5 | main | before: the decided lot is in the RM warehouse | [497,0] | [497,0] | PASS | API, `qc-lot-quality-release/release.json` |
| BB85 | S3 AC5 | main | a decided lot does not move and is not on the Penyerahan list | [497,0,0,false] | [497,0,0,false] | PASS | API, `qc-lot-quality-release/release.json` |
| BB86 | S3 AC6 | main | status | "RELEASE" | "RELEASE" | PASS | API, `qc-lot-quality-release/api.json` |
| BB87 | S3 AC6 | main | a rejected lot is not on the Penyerahan list | [0,[0,1000,0]] | [0,[0,1000,0]] | PASS | API, `qc-lot-quality-release/api.json` |
| BB88 | S3 AC7 | main | Browser, 1440 px | the SPK of one lot: 1.000, n unit 80, Ac 7 / Re 8 | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB89 | S3 AC7 | main | Browser, 1440 px | no other lot is on it | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB90 | S3 AC8 | main | Browser, 1440 px | after the count the SPK shows 990 | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB91 | S3 AC9 | main | Browser, 1440 px | the report shows 3 dari 80, GOOD 997, REJECT 3, and both lines | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB92 | S3 AC10 | main | Browser, 1440 px | a lot on HOLD has no label and no report | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB93 | S3 AC10 | main | Browser, 1440 px | 40 boxes start with 40 | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB94 | S3 AC10 | negative | Browser, 1440 px | 0 shows an error and prints nothing | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB95 | S3 AC10 | main | Browser, 1440 px | 39 labels are 39 pages of 2,5 × 2,5 cm | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB96 | S3 AC11 | main | a loan of 10 | 972 | 972 | PASS | API, `qc-lot-quality-release/api.json` |
| BB97 | S3 AC11 | main | after its return | 982 | 982 | PASS | API, `qc-lot-quality-release/api.json` |
| BB98 | S3 AC12 | main | the lot is on the list | ["RELEASE",982] | ["RELEASE",982] | PASS | API, `qc-lot-quality-release/api.json` |
| BB99 | S3 AC12 | main | a HOLD lot is on the list with its BA; filter HOLD and RELEASE | ["HOLD","BAH-202612-00026",1,0] | ["HOLD","BAH-202612-00026",1,0] | PASS | API, `qc-lot-quality-release/api.json` |
| BB100 | S3 AC12 | main | a lot without a decision is not on the list | 0 | 0 | PASS | API, `qc-lot-quality-release/api.json` |
| BB101 | S3 AC13 | negative | a direct request with a HOLD lot | 400 QC_STATE_INVALID | 400 QC_STATE_INVALID "" Lot LOT-202612-00219 masih HOLD. Putuskan HOLD itu dulu | PASS | API, `qc-lot-quality-release/api.json` |
| BB102 | S3 AC13 | main | the BA from the list | 1 | 1 | PASS | API, `qc-lot-quality-release/api.json` |
| BB103 | S3 AC13 | main | Browser, 1440 px | a lot on HOLD has Unduh BA and Unggah BA, and no Serahkan | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB104 | S3 AC14 | permission | hand over without the submit key | 403 | 403 FORBIDDEN "" Permission required: qc:penyerahan:submit | PASS | API, `qc-lot-quality-release/api.json` |
| BB105 | S3 AC14 | boundary | quantity 0 | 422 | 422 VALIDATION_ERROR Too small: expected number to be >=0.01 | PASS | API, `qc-lot-quality-release/api.json` |
| BB106 | S3 AC14 | main | hand over 400 | 582 | 582 | PASS | API, `qc-lot-quality-release/api.json` |
| BB107 | S3 AC14 | boundary | then 583 | 422 582 | 422 VALIDATION_ERROR Paling banyak 582 PCS | PASS | API, `qc-lot-quality-release/api.json` |
| BB108 | S3 AC14 | negative | nothing is saved | [582,400] | [582,400] | PASS | API, `qc-lot-quality-release/api.json` |
| BB109 | S3 AC14 | main | Browser, 1440 px | after 400 the row shows 597 left | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB110 | S3 AC14 | negative | Browser, 1440 px | 598 of 597 is refused at the line | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB111 | S3 AC15 | negative | one RM lot and one FG lot in one document | 400 QC_DESTINATION_MISMATCH | 400 QC_DESTINATION_MISMATCH "" Satu penyerahan hanya untuk satu gudang tujuan | PASS | API, `qc-lot-quality-release/api.json` |
| BB112 | S3 AC16 | main | all 982 handed over | [[0,3,0],982,0] | [[0,3,0],982,0] | PASS | API, `qc-lot-quality-release/api.json` |
| BB113 | S3 AC16 | main | Browser, 1440 px | the dialog starts with the rest | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB114 | S3 AC17 | boundary | 10,5 to an FG warehouse | 422 | 422 QC_FG_QTY_NOT_WHOLE Jumlah harus bilangan bulat | PASS | API, `qc-lot-quality-release/api.json` |
| BB115 | S3 AC17 | main | 500 to the FG warehouse | [[0,0,0],500,0] | [[0,0,0],500,0] | PASS | API, `qc-lot-quality-release/api.json` |
| BB116 | S3 AC18 | main | the document: number, lot, warehouse | [true,1,"QA Gudang RM",400] | [true,1,"QA Gudang RM",400] | PASS | API, `qc-lot-quality-release/api.json` |
| BB117 | S3 AC18 | main | Browser, 1440 px | the print has both signature boxes | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB118 | S3 AC19 | permission | reverse without the key | 403 | 403 FORBIDDEN "" Permission required: qc:penyerahan:reverse | PASS | API, `qc-lot-quality-release/api.json` |
| BB119 | S3 AC19 | main | reverse 400 | [400,582,"REVERSED"] | [400,582,"REVERSED"] | PASS | API, `qc-lot-quality-release/api.json` |
| BB120 | S3 AC19 | negative | a second reversal | 400 QC_STATE_INVALID | 400 QC_STATE_INVALID "" Penyerahan sudah dibatalkan | PASS | API, `qc-lot-quality-release/api.json` |
| BB121 | S3 AC19 | permission | Browser, 1440 px | a reader prints and cannot reverse | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB122 | S3 AC20 | negative | reverse 997 while the warehouse holds 900 | 400 STOCK_INSUFFICIENT | 400 STOCK_INSUFFICIENT "" Stok QA Gudang RM tidak mencukupi untuk membatalkan penyerahan ini | PASS | API, `qc-lot-quality-release/api.json` |
| BB123 | S3 AC20 | negative | no stock moves | [900,0] | [900,0] | PASS | API, `qc-lot-quality-release/api.json` |
| BB124 | S3 AC21 | negative | correct the count with a Penyerahan | 400 QC_DOWNSTREAM_EXISTS.*QCH-202612-00011 | 400 QC_DOWNSTREAM_EXISTS "" Lot sudah diserahkan dengan QCH-202612-00011, QCH-202612-00012. Batalkan penyerahan itu dulu. | PASS | API, `qc-lot-quality-release/api.json` |
| BB125 | S3 AC21 | negative | correct the decision with a Penyerahan | 400 QC_DOWNSTREAM_EXISTS.*QCH-202612-00011 | 400 QC_DOWNSTREAM_EXISTS "" Lot sudah diserahkan dengan QCH-202612-00011, QCH-202612-00012. Batalkan penyerahan itu dulu. | PASS | API, `qc-lot-quality-release/api.json` |
| BB126 | S3 AC21 | negative | correct the decision while the samples are out | 400 QC_DOWNSTREAM_EXISTS | 400 QC_DOWNSTREAM_EXISTS "" Keputusan ini punya permintaan sampel QCG-202612-00008, QCG-202612-00009. Balik Goods Issue itu dulu | PASS | API, `qc-lot-quality-release/api.json` |
| BB127 | S3 AC21 | main | after the reversals the decision and then the count are corrected | [975,[0,0,975]] | [975,[0,0,975]] | PASS | API, `qc-lot-quality-release/api.json` |
| BB128 | S3 AC22 | negative | hand over more than GOOD (with the REJECT 3) | 422 997 | 422 VALIDATION_ERROR Paling banyak 997 PCS | PASS | API, `qc-lot-quality-release/api.json` |
| BB129 | S3 AC23 | negative | the run without --apply writes nothing | [500,0,"DESTINATION"] | [500,0,"DESTINATION"] | PASS | API, `qc-lot-quality-release/release.json` |
| BB130 | S3 AC23 | main | RM warehouse loses 500, Gudang QC HOLD 500, PO Open the same | [0,500,0,"QC_WAREHOUSE"] | [0,500,0,"QC_WAREHOUSE"] | PASS | API, `qc-lot-quality-release/release.json` |
| BB131 | S3 AC23 | boundary | a second run moves nothing | true | true | PASS | API, `qc-lot-quality-release/release.json` |
| BB132 | S3 AC23 | main | the moved lot joins the new flow | [500,0,1] | [500,0,1] | PASS | API, `qc-lot-quality-release/release.json` |
| BB133 | S3 AC24 | main | a warehouse with 300: no move, the list names the lot | [300,0,true] | [300,0,true] | PASS | API, `qc-lot-quality-release/release.json` |
| BB134 | S3 AC24 | boundary | a second run with 600 in that warehouse | [600,0] | [600,0] | PASS | API, `qc-lot-quality-release/release.json` |
| BB135 | S3 AC24 | main | QC finishes the lot in the direct flow | [600,0] | [600,0] | PASS | API, `qc-lot-quality-release/release.json` |
| BB136 | S3 AC25 | main | Di QC in the next month without a posting | 997 | 997 | PASS | API, `qc-lot-quality-release/api.json` |
| BB137 | S3 AC26 | main | another paired FG now: no move, the list names the reason | [100,0,true] | [100,0,true] | PASS | API, `qc-lot-quality-release/release.json` |
| BB138 | S3 AC26 | main | QC counts 99: FG A 99, FG B the same | [99,0] | [99,0] | PASS | API, `qc-lot-quality-release/release.json` |
| BB139 | S3 AC27 | main | Kertas Tester 100 in Gudang QC and an old direct lot of 100 | Di QC 100 | as expected | PASS | `forecast/rm/rm-di-qc.test.ts:66` → "AC27: an old direct lot for an RM warehouse does not lower the value; a lot for an RM warehouse in Gudang QC does" |
| BB140 | S3 AC28 | main | A count that took FG B before the release is corrected | FG B rises by 1, FG A stays | as expected | PASS | `qc/incoming/incoming.direct-fg.test.ts:123` → "AC28: a count that took FG B before the release gives FG B back, and its replacement uses FG A" |
| BB141 | S3 AC28 | main | A loan that took FG B before the release returns | back to FG B | as expected | PASS | `qc/incoming/incoming.direct-fg.test.ts:134` → "AC28: a loan that took FG B before the release comes back to FG B, and a reversed return takes FG B again" |
| BB142 | S3 AC29 | negative | One save counted two lots, then the pairs were exchanged | refused, no stock moves | as expected | PASS | `qc/incoming/incoming.direct-fg.test.ts:192` → "AC29: after the pairs were exchanged the correction of an older count is refused, and no stock moves" |
| BB143 | S3 AB1 | abuse | One line above Dapat diserahkan | the whole document is refused; the error names the line | as expected | PASS | `qc/penyerahan/penyerahan.create.test.ts:72` → "AB1: one line above its limit refuses the whole document, and the error names that line" |
| BB144 | S3 AB2 | abuse | two documents of 997 at the same time | [1,1,997,0] | [1,1,997,0] | PASS | API, `qc-lot-quality-release/api.json` |
| BB145 | S3 AB3 | abuse | the same document three times (201,200,200) | [1,500] | [1,500] | PASS | API, `qc-lot-quality-release/api.json` |
| BB146 | S3 AB3 | main | Browser, 1440 px | the resend has the same key and body, and stores one document (two with the one of the other user) | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB147 | S3 AB4 | permission | hand over a lot of another PO category | 403 | 403 FORBIDDEN "" Permission required: purchase:po:local:read | PASS | API, `qc-lot-quality-release/api.json` |
| BB148 | S3 AB4 | permission | the list of another PO category | 0 | 0 | PASS | API, `qc-lot-quality-release/api.json` |
| BB149 | S3 AB4 | permission | Browser, 1440 px | a reader sees the lots, without Serahkan, Unggah BA, and selection | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB150 | S3 AB5 | abuse | the request names a warehouse | 422 | 422 VALIDATION_ERROR Unrecognized key:  | PASS | API, `qc-lot-quality-release/api.json` |
| BB151 | S3 AB6 | abuse | Goods Issue and Penyerahan of 600 at the same time (409,201) | [1,397] | [1,397] | PASS | API, `qc-lot-quality-release/api.json` |
| BB152 | S3 AB7 | abuse | a lot without a decision | 400 QC_STATE_INVALID | 400 QC_STATE_INVALID "" Lot LOT-202612-00220 tidak berstatus RELEASE, jadi tidak dapat diserahkan | PASS | API, `qc-lot-quality-release/api.json` |
| BB153 | S3 AB8 | abuse | decision correction and Penyerahan at the same time (400,201) | [1,1000] | [1,1000] | PASS | API, `qc-lot-quality-release/api.json` |
| BB154 | S3 AB9 | abuse | HTML in an item name on the five prints | prints as text | as expected | PASS | `qc/penyerahan/penyerahan-print.test.ts:31` → "AB9 prints HTML of a name as text" |
| BB155 | S3 AB10 | abuse | GOOD that an old draft still reserves | refused with the free quantity | as expected | PASS | `qc/penyerahan/penyerahan.create.test.ts:115` → "AB10: GOOD that a draft of the old handover still reserves is refused, not a database error" |
| BB156 | S3 ui.md | permission | Browser, 1440 px | an account without qc:penyerahan:read cannot open the page | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB157 | S3 ui.md | state | Browser, 1440 px | no match shows its own empty text | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB158 | S3 ui.md | state | Browser, 1440 px | a failed read shows an error with a way to try again | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB159 | S3 ui.md | state | Browser, 1440 px | a slow read shows a loading state | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB160 | S3 ui.md | state | Browser, 1440 px | the documents follow after it | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB161 | S3 session | permission | Browser, 1440 px | without a session /qc/penyerahan goes to the login page | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB162 | S3 session | permission | Browser, 1440 px | without a session /qc/penyerahan/:slug goes to the login page | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB163 | S3 session | permission | API without a token | GET /qc/penyerahan answers 401 | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB164 | S3 session | permission | API without a token | GET /qc/penyerahan/lots answers 401 | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB165 | S3 session | permission | API without a token | POST /qc/penyerahan answers 401 | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB166 | S3 session | permission | API without a token | POST /qc/penyerahan/x/reverse answers 401 | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB167 | S3 ui.md | state | Browser, 1440 px | 409: the message shows, the rest is 897, and the typed 500 stays | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB168 | S3 ui.md | state | Browser, 1440 px | a warehouse under stock opname: the message of the ledger shows in the form | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB169 | S3 ui.md | state | Browser, 1440 px | a lost answer of Serahkan | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB170 | S3 ui.md | state | Browser, 1440 px | the page keeps the alert after the dialog closes | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB171 | S3 ui.md | state | Browser, 1440 px | a blocked print window shows its message | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB172 | S3 ui.md | state | Browser, 1440 px | a failed read of Riwayat | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB173 | S3 ui.md | state | Browser, 1440 px | Riwayat can be read again | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB174 | S3 ui.md | state | Browser, 1440 px | Riwayat without a match | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB175 | S3 ui.md | state | Browser, 1440 px | no lot and no filter: the text that says when a lot appears | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB176 | S3 ui.md | state | Browser, 1440 px | no document and no filter | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB177 | S3 ui.md | state | A lost answer of Batalkan Penyerahan | read-only reason, the same request goes again | as expected | PASS | `qc/penyerahan/penyerahan-actions.test.tsx:94` → "FS12 a lost answer locks the reason through a close, and Kirim Ulang sends the same request" |

## White box

50 rows. A test path starts at the `test` folder of its app, or at `packages/shared/src`. All named tests are green in the suites above. A row names one test or more for each branch of its column.

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | S2 BR36 | `packages/shared/src/qc/incoming/decision-calculation.ts:127` | lines, tick, both, none, and more than n unit | `qc/incoming/decision-calculation.test.ts:187` → "with a plan the numbers are whole and at most n unit"<br>`qc/incoming/decision-calculation.test.ts:177` → "the first decision needs cacat sampel or the tick; cacat sortir alone are not enough"<br>`qc/incoming/incoming-decision.schema.test.ts:41` → "the tick and a baris cacat never come together (BR36, AC50)"<br>`qc/incoming/incoming.decision-defects.test.ts:65` → "S2 AC42: no baris cacat and no tick is refused on the field defects; nothing is stored"<br>`qc/incoming/incoming.decision-defects.test.ts:57` → "S2 AC50: the tick 'Tidak ada cacat' stores 0 and the recommendation Terima" | PASS | |
| WB2 | S2 BR37 | `packages/shared/src/qc/incoming/decision-calculation.ts:52` | 7 and 8 of Ac 7; no plan gives null | `qc/incoming/decision-calculation.test.ts:35` → "D1, D2: the limits Ac and Re"<br>`qc/incoming/decision-calculation.test.ts:47` → "a lot without a sampling plan has no recommendation (BR42)" | PASS | |
| WB3 | S2 BR38 | `packages/shared/src/qc/incoming/decision-calculation.ts:97` | after lines, after the tick, after a HOLD | `qc/incoming/decision-calculation.test.ts:53` → "D3: 3 cacat sampel"<br>`qc/incoming/decision-calculation.test.ts:58` → "D4: the tick"<br>`qc/incoming/decision-calculation.test.ts:69` → "D8: sorted after a HOLD" | PASS | |
| WB4 | S2 BR39 | `packages/shared/src/qc/incoming/decision-calculation.ts:87` | at or above Re only a HOLD; it moves no stock | `qc/incoming/incoming.decision-hold.test.ts:69` → "AB15: GOOD or REJECT at 9 of 80 is refused, also as the rejection of the whole lot"<br>`qc/incoming/decision-calculation.test.ts:169` → "at or above Re the first decision can only be a HOLD"<br>`qc/incoming/incoming.decision-hold.test.ts:240` → "a decision before an active HOLD is corrected only after that HOLD, because the BA names the undecided quantit" | PASS | |
| WB5 | S2 BR40 | `packages/shared/src/qc/incoming/decision-calculation.ts:113` | each direction against the recommendation | `qc/incoming/decision-calculation.test.ts:134` → "D5: GOOD above the lot without its baris cacat"<br>`qc/incoming/decision-calculation.test.ts:144` → "the rejection of the whole lot is against Terima"<br>`qc/incoming/decision-calculation.test.ts:139` → "D7, D17: after the recommendation HOLD each GOOD needs it, and the rejection of the lot does not"<br>`qc/incoming/incoming.decision-defects.test.ts:82` → "S2 AC46: 3 cacat sampel with GOOD 1.000 needs a typed reason, and the decision stores it" | PASS | |
| WB6 | S2 BR41 | `apps/api/src/modules/application/qc/incoming/internal/incoming-decision-photos.shared.ts:75` | insert only; a correction and a new default keep them | `qc/incoming/incoming.decision-view.test.ts:74` → "AC47: a new default standard and a decision correction do not change the stored decision"<br>`migration/qc-lot-quality.migration.test.ts:231` → "I10: a saved baris cacat or photo refuses an update and a delete (BR41, S13)" | PASS | |
| WB7 | S2 BR42 | `packages/shared/src/qc/incoming/decision-calculation.ts:52` | a lot with and without a plan | `qc/incoming/incoming.decision-defects.test.ts:97` → "S2 AC48: a KG lot has no plan and no recommendation; 5 'Basah' saves GOOD 95 and REJECT 5"<br>`qc/incoming/decision-calculation.test.ts:35` → "D1, D2: the limits Ac and Re"<br>`qc/incoming/decision-calculation.test.ts:47` → "a lot without a sampling plan has no recommendation (BR42)" | PASS | |
| WB8 | S2 BR44 | `packages/shared/src/qc/incoming/decision-calculation.ts:76` | first, later, and corrected first decision | `qc/incoming/incoming.decision-defects.test.ts:124` → "it asks for no cacat sampel and no reason, links the first decision, and stores a copy of its plan"<br>`qc/incoming/decision-calculation.test.ts:194` → "the first decision is open again after its correction"<br>`qc/incoming/decision-calculation.test.ts:182` → "a later decision has no tick and no cacat sampel" | PASS | |
| WB9 | S2 BR45 | `packages/shared/src/qc/incoming/incoming-decision.schema.ts:41` | 0, no reason, no photo, sixth photo | `qc/incoming/incoming-decision.schema.test.ts:46` → "a baris cacat has a number above 0, a reason, and 1 to 5 photos (BR45, AC51)"<br>`qc/incoming/incoming.decision-defects.test.ts:178` → "a photo above 10 MiB answers 413 before it is read"<br>`qc/incoming/incoming.decision-defects.test.ts:199` → "AB11: only a photo of a corrected decision of the same lot can be used again" | PASS | |
| WB10 | S2 BR46 | `apps/web/src/features/qc/incoming/components/incoming-decision-lot.tsx:82` | form text; one unit counts once | `qc/incoming/incoming-decision-defects.test.tsx:72` → "AC44 AC52 2 and 1 fill REJECT 3 and GOOD 997, and the save sends the lines with their photos" | PASS | |
| WB11 | S2 BR47 | `packages/shared/src/qc/incoming/decision-calculation.ts:92` | with and without cacat sortir; whole lot has no limit | `qc/incoming/decision-calculation.test.ts:107` → "D8, D9: above the cacat sampel, REJECT needs cacat sortir"<br>`qc/incoming/decision-calculation.test.ts:114` → "D10, D17: the whole lot is rejected, also in two saves"<br>`qc/incoming/decision-calculation.test.ts:120` → "D11: a GOOD part takes the exception away" | PASS | |
| WB12 | S2 BR48 | `apps/api/src/modules/application/qc/internal/decision-defect.shared.ts:6` | new decision shows lines, an old one its text | `purchase/po/po.reject-followup.test.ts:118` → "AC54: 2 'Tutup bocor' and 1 'Cetakan miring' with their photos; qc_reason joins the reasons, and each photo op"<br>`purchase/po/components/po-receipt-flow.test.tsx:209` → "AC54 shows 2 Tutup bocor and 1 Cetakan miring, and each photo opens through the PO" | PASS | |
| WB13 | S2 BR49 | `packages/shared/src/qc/incoming/decision-calculation.ts:113` | a HOLD below Re or without a plan needs the reason | `qc/incoming/incoming.decision-hold.test.ts:90` → "AC59: a KG lot without a plan needs a typed reason for a HOLD"<br>`qc/incoming/decision-calculation.test.ts:160` → "a HOLD with the recommendation HOLD needs none; a HOLD below Re, or of the rest, does"<br>`qc/incoming/decision-calculation.test.ts:153` → "without a plan only a HOLD needs it (AC59)" | PASS | |
| WB14 | S2 BR50 | `packages/shared/src/qc/incoming/decision-calculation.ts:168` | only an open HOLD is HOLD | `qc/incoming/incoming-lot-status.test.tsx:12` → "the status of a lot (lot-inspection BR50, lot-release BR6)"<br>`qc/incoming/decision-calculation.test.ts:217` → "a HOLD of the rest wins over the GOOD part; a lot without a decision has no status"<br>`qc/incoming/decision-calculation.test.ts:203` → "D15: a sorted lot is RELEASE, a rejected lot is REJECT" | PASS | |
| WB15 | S2 BR51 | `apps/api/src/modules/application/qc/incoming/incoming.decision.service.ts:223` | own number; a correction does not free it | `qc/incoming/incoming.decision-hold.test.ts:78` → "BA numbers follow each other, and a correction does not free a number"<br>`qc/incoming/incoming.decision-hold.test.ts:199` → "AC65: a new count of 990 after the correction keeps the held quantity 1.000 and the BA number" | PASS | |
| WB16 | S2 BR52 | `apps/api/src/modules/application/qc/attachment/attachment.route.ts:21` | type, size, sixth file, key, category | `qc/attachment/attachment.decision.test.ts:70` → "a .docx file, a file above 10 MiB, and a sixth file are refused before the object upload"<br>`qc/attachment/attachment.decision.test.ts:61` → "a missing document type is the BA; another type is refused, and so is a BA on another owner"<br>`qc/attachment/attachment.decision.test.ts:137` → "the upload needs the decide key and the PO category read key; the download needs the Incoming read key"<br>`qc/attachment/attachment.decision.test.ts:103` → "two equal uploads at the same time store one file on the HOLD (T08)" | PASS | |
| WB17 | S2 BR53 | `apps/api/src/modules/application/qc/incoming/internal/incoming-decision-rules.shared.ts:39` | without and with a BA; delete after the end refused | `qc/incoming/incoming.decision-hold.test.ts:109` → "AC62, AB13: without an active BA file a sort and a rejection are refused; with one file the rejection of the w"<br>`qc/attachment/attachment.decision.test.ts:150` → "works while the HOLD is open, and is refused after a later decision"<br>`qc/incoming/incoming.decision-hold.test.ts:218` → "AC56, AC67: REJECT 9 then 991; the HOLD stays ended while one is active, and opens again without both" | PASS | |
| WB18 | S2 BR54 | `packages/shared/src/qc/incoming/incoming-decision.schema.ts:75` | 0 to 10 lines, peminta QC or Prodev | `qc/incoming/incoming-decision.schema.test.ts:80` → "a sample names the peminta QC or Prodev, and the samples are at most GOOD (BR54, BR55, AC63)"<br>`qc/incoming/incoming.decision-samples.test.ts:68` → "ten samples change the lot once, and each one has its own posting group that QC can reverse alone"<br>`qc/incoming/incoming-decision-samples.test.tsx:91` → "BR54 ten lines are the most" | PASS | |
| WB19 | S2 BR55 | `apps/api/src/modules/application/qc/incoming/internal/incoming-decision-posting.shared.ts:71` | saved together or not at all; a parallel issue | `qc/incoming/incoming.decision-samples.test.ts:123` → "a refused second sample stores nothing: no decision, no Goods Issue, no stock"<br>`qc/incoming/incoming.decision-samples.test.ts:168` → "AB16: a decision with samples and a Goods Issue of the same lot at the same time: one is refused, and GOOD sta"<br>`qc/incoming/incoming.decision-samples.test.ts:193` → "is refused with the numbers until every sample is reversed, also when another decision gave enough GOOD" | PASS | |
| WB20 | S2 BR56 | `apps/web/src/features/qc/components/qc-labels.ts:76` | loan and return with the purpose Prodev | `qc/issue/issue.lot-place.test.ts:49` → "S3 AC11, S2 AC64: samples of 5 and 10 leave 982; a Prodev loan of 10 leaves 972, and its return gives 982 GOOD" | PASS | |
| WB21 | S2 BR57 | `apps/api/src/modules/application/qc/incoming/internal/incoming-decision-correction.shared.ts:36` | before and after a later decision | `qc/incoming/incoming.decision-hold.test.ts:180` → "AC65: the correction of a HOLD makes 1.000 undecided and moves no stock; after a sort it is refused"<br>`qc/incoming/incoming.decision-hold.test.ts:240` → "a decision before an active HOLD is corrected only after that HOLD, because the BA names the undecided quantit" | PASS | |
| WB22 | S3 BR1 | `apps/api/src/modules/application/qc/incoming/incoming.receive.service.ts:245` | RM and FG destination | `qc/incoming/incoming.count-place.test.ts:61` → "AC2: a count of 990 leaves HOLD 990 in Gudang QC and Open 10; the RM warehouse holds 0"<br>`qc/incoming/incoming.count-place.test.ts:83` → "a lot for an FG warehouse counts its RM in Gudang QC, and only whole numbers"<br>`qc/incoming/incoming.count-place.test.ts:114` → "S2 AB8: a direct lot with a stored place still counts and corrects at its destination" | PASS | |
| WB23 | S3 BR2 | `apps/api/src/modules/application/qc/incoming/internal/incoming-undecided-stock.shared.ts:10` | count and correction, in both places | `qc/incoming/incoming.count-place.test.ts:68` → "a count correction moves the same HOLD back, also with a new count"<br>`qc/incoming/incoming.count-place.test.ts:114` → "S2 AB8: a direct lot with a stored place still counts and corrects at its destination" | PASS | |
| WB24 | S3 BR3 | `apps/api/src/modules/application/qc/incoming/internal/incoming-decision-posting.shared.ts:19` | Gudang QC, and the direct flow | `qc/incoming/incoming.decision-defects.test.ts:35` → "the first decision"<br>`qc/incoming/incoming.count-place.test.ts:61` → "AC2: a count of 990 leaves HOLD 990 in Gudang QC and Open 10; the RM warehouse holds 0" | PASS | |
| WB25 | S3 BR4 | `apps/api/src/modules/application/forecast/internal/forecast.stock.shared.ts:151` | Di QC before, stock after the Penyerahan | `forecast/rm/rm-di-qc.test.ts:36` → "AC4: the GOOD in Gudang QC lowers the recommendation as Di QC, and after its Penyerahan as stock"<br>`forecast/rm/rm-di-qc.test.ts:66` → "AC27: an old direct lot for an RM warehouse does not lower the value; a lot for an RM warehouse in Gudang QC d" | PASS | |
| WB26 | S3 BR5 | `apps/api/src/modules/application/qc/internal/release-step.shared.ts:24` | undecided moves, decided stays, second run moves nothing | `scripts/release-qc-lots.test.ts:60` → "AC23: an RM lot leaves its warehouse and becomes HOLD in Gudang QC; PO Open stays; a second run moves nothing"<br>`scripts/release-qc-lots.test.ts:97` → "AC5: a decided lot stays, without an event"<br>`scripts/release-qc-lots.test.ts:86` → "a lot whose decision was corrected moves too" | PASS | |
| WB27 | S3 BR6 | `packages/shared/src/qc/incoming/decision-calculation.ts:168` | RELEASE, REJECT, HOLD, none | `qc/incoming/decision-calculation.test.ts:203` → "D15: a sorted lot is RELEASE, a rejected lot is REJECT"<br>`qc/incoming/decision-calculation.test.ts:217` → "a HOLD of the rest wins over the GOOD part; a lot without a decision has no status"<br>`qc/incoming/decision-calculation.test.ts:209` → "D16: the corrections after a HOLD" | PASS | |
| WB28 | S3 BR7 | `apps/web/src/features/qc/incoming/prints/spk-print.ts:14` | PCS with a plan, KG without | `qc/incoming/spk-print.test.ts:14` → "AC7 shows its own lot with 1.000, n unit 80, and Ac 7 / Re 8, and two empty tables"<br>`qc/incoming/spk-print.test.ts:35` → "a KG lot asks for the weight and has no sample" | PASS | |
| WB29 | S3 BR8 | `apps/web/src/features/qc/incoming/prints/spk-print.ts:14` | before and after the count | `qc/incoming/spk-print.test.ts:29` → "AC8 after a count of 990 it shows 990"<br>`qc/incoming/spk-print.test.ts:14` → "AC7 shows its own lot with 1.000, n unit 80, and Ac 7 / Re 8, and two empty tables" | PASS | |
| WB30 | S3 BR9 | `apps/web/src/features/qc/incoming/prints/quality-report-print.ts:32` | decision, HOLD and sort, corrected, reversed sample | `qc/incoming/quality-report-print.test.ts:17` → "AC9 shows 3 of 80, GOOD 997, REJECT 3, and each baris cacat"<br>`qc/incoming/quality-report-print.test.ts:28` → "a sort after a HOLD has its own block, the BA number, and the total of both"<br>`qc/incoming/quality-report-print.test.ts:37` → "a corrected decision and a reversed sample stay out" | PASS | |
| WB31 | S3 BR10 | `apps/web/src/features/qc/incoming/prints/lot-label-print.ts:17` | one page per label; only RELEASE | `qc/incoming/lot-label-print.test.ts:16` → "AC10 39 labels are 39 pages of 2,5 × 2,5 cm with the four texts in order"<br>`qc/incoming/lot-documents-menu.test.tsx:62` → "AC9 AC10 a RELEASE lot has its report and its labels"<br>`qc/incoming/lot-documents-menu.test.tsx:80` → "HOLD" | PASS | |
| WB32 | S3 BR11 | `apps/web/src/features/qc/incoming/components/lot-label-dialog.tsx:22` | 40, no boxes, 0, above the limit | `qc/incoming/lot-label-dialog.test.tsx:22` → "AC10 40 boxes start with 40; 39 prints 39 labels"<br>`qc/incoming/lot-label-dialog.test.tsx:33` → "0"<br>`qc/incoming/lot-label-dialog.test.tsx:42` → "1"], [0, "1"], [1200, "1.000"]])("BR11 a count with %s boxes starts with %s" | PASS | |
| WB33 | S3 BR12 | `apps/api/src/modules/application/qc/penyerahan/penyerahan.service.ts:312` | samples, loan, return, reserved GOOD | `qc/penyerahan/penyerahan.create.test.ts:52` → "AC11, AC14: a loan lowers the limit until its return; 400 leaves 582, and 583 is refused with the line and the"<br>`qc/penyerahan/penyerahan.list.test.ts:71` → "AC11: the quantities of a row follow the samples and a loan; a lot without GOOD left is not listed"<br>`qc/penyerahan/penyerahan.create.test.ts:115` → "AB10: GOOD that a draft of the old handover still reserves is refused, not a database error" | PASS | |
| WB34 | S3 BR13 | `apps/api/src/modules/application/qc/penyerahan/penyerahan.service.ts:180` | HOLD, RELEASE, REJECT, undecided, empty | `qc/penyerahan/penyerahan.list.test.ts:34` → "AC12: a HOLD lot and a RELEASE lot with GOOD left are listed; a REJECT lot and an undecided lot are not" | PASS | |
| WB35 | S3 BR14 | `apps/api/src/modules/application/qc/penyerahan/penyerahan.service.ts:305` | HOLD, no decision, REJECT, direct flow | `qc/penyerahan/penyerahan.create.test.ts:104` → "AC13, AC22, AB7: a lot on HOLD, without a decision, wholly REJECT, or of the direct flow is refused"<br>`qc/penyerahan/penyerahan.create.test.ts:33` → "AC16: 982 leave Gudang QC and arrive in the RM warehouse at once; REJECT 3 stays" | PASS | |
| WB36 | S3 BR15 | `apps/api/src/modules/application/qc/penyerahan/penyerahan.service.ts:312` | below, at, and above the limit; 50 lots | `qc/penyerahan/penyerahan.create.test.ts:52` → "AC11, AC14: a loan lowers the limit until its return; 400 leaves 582, and 583 is refused with the line and the"<br>`qc/penyerahan/penyerahan.schema.test.ts:20` → "accepts 1 to 50 lines, each lot once (BR15)"<br>`qc/penyerahan/penyerahan.create.test.ts:72` → "AB1: one line above its limit refuses the whole document, and the error names that line"<br>`qc/penyerahan/penyerahan.create.test.ts:33` → "AC16: 982 leave Gudang QC and arrive in the RM warehouse at once; REJECT 3 stays" | PASS | |
| WB37 | S3 BR16 | `apps/api/src/modules/application/qc/penyerahan/penyerahan.service.ts:325` | one, two, and no warehouse; archived or other role | `qc/penyerahan/penyerahan.create.test.ts:132` → "AC15: lots of two warehouses, of two Gudang QC, or without a warehouse are refused"<br>`qc/penyerahan/penyerahan.create.test.ts:147` → "a warehouse that is archived or that has another role now gets no stock"<br>`qc/penyerahan/penyerahan.create.test.ts:33` → "AC16: 982 leave Gudang QC and arrive in the RM warehouse at once; REJECT 3 stays" | PASS | |
| WB38 | S3 BR17 | `apps/api/src/modules/application/qc/penyerahan/penyerahan.service.ts:352` | RM to RM, RM to paired FG, fraction | `qc/penyerahan/penyerahan.create.test.ts:85` → "AC17: 500 of the RM leave Gudang QC, and 500 of the paired FG arrive; the line stores that FG"<br>`qc/penyerahan/penyerahan.create.test.ts:33` → "AC16: 982 leave Gudang QC and arrive in the RM warehouse at once; REJECT 3 stays"<br>`qc/penyerahan/hand-over-dialog.test.tsx:107` → "AC17 refuses 10,5 for an FG warehouse at the line, and names the paired FG" | PASS | |
| WB39 | S3 BR18 | `apps/api/src/modules/application/qc/penyerahan/penyerahan.service.ts:206` | posted and reversed; number and print | `qc/penyerahan/penyerahan.list.test.ts:144` → "BR18: the history shows posted and reversed documents, newest first, and filters by status"<br>`qc/penyerahan/penyerahan-print.test.ts:6` → "has the number, the date, both warehouses, the lot with 982, and the boxes QC and Penerima"<br>`qc/penyerahan/penyerahan-print.test.ts:26` → "marks a reversed document with DIBATALKAN, who, and why" | PASS | |
| WB40 | S3 BR19 | `apps/api/src/modules/application/qc/penyerahan/penyerahan.service.ts:459` | once, second refused, short warehouse refused | `qc/penyerahan/penyerahan.reverse.test.ts:48` → "AC20: a warehouse that holds less refuses the reversal, and no stock moves for any line"<br>`qc/penyerahan/penyerahan.reverse.test.ts:30` → "AC19: the quantity is GOOD in Gudang QC again, and a second reversal is refused"<br>`qc/penyerahan/penyerahan.reverse.test.ts:123` → "two reversals at the same time: one is saved" | PASS | |
| WB41 | S3 BR20 | `apps/api/src/modules/application/qc/internal/qc.shared.ts:344` | receive, count, and decision | `qc/penyerahan/penyerahan.reverse.test.ts:136` → "AC21: it is refused with the document number, then with the samples, and it works after both reversals"<br>`qc/incoming/incoming.count-place.test.ts:98` → "AC21: a Penyerahan refuses the correction with its number; after the reversals the count can be corrected"<br>`qc/penyerahan/penyerahan.reverse.test.ts:159` → "AB8: a correction and a Penyerahan at the same time: one is refused, and the balance stays correct" | PASS | |
| WB42 | S3 BR21 | `apps/api/src/modules/application/forecast/internal/forecast.stock.shared.ts:151` | month before, of, and after the receipt | `forecast/rm/rm-di-qc.test.ts:48` → "AC25: a lot without a later posting stays Di QC in the next months, and it is not there before its receipt" | PASS | |
| WB43 | S3 BR22 | `apps/api/src/modules/application/qc/internal/release-step.shared.ts:16` | short stock, other pair, waiting lot | `scripts/release-qc-lots.test.ts:116` → "AC24: its warehouse holds less; the result is final, also when the stock comes back"<br>`scripts/release-qc-lots.test.ts:149` → "AC26: its Kertas Tester has another FG now"<br>`scripts/release-qc-lots.test.ts:158` → "its warehouse is under stock opname: no event, and a run after the opname moves it"<br>`qc/incoming/incoming.direct-fg.test.ts:123` → "AC28: a count that took FG B before the release gives FG B back, and its replacement uses FG A" | PASS | |
| WB44 | S11 | `apps/api/src/modules/application/qc/penyerahan/penyerahan.service.ts:382` | replay, parallel replay, other body with the key | `qc/penyerahan/penyerahan.create.test.ts:207` → "AB3: the same request twice, also in parallel, gives one document; another body with its key is a conflict"<br>`qc/penyerahan/penyerahan.create.test.ts:229` → "AB4: a replay needs the category key too" | PASS | |
| WB45 | S11, T08 | `apps/api/src/modules/application/qc/incoming/incoming.decision.service.ts:158` | one key of two officers is two requests | `qc/incoming/incoming.decision-defects.test.ts:241` → "one key of two officers is two requests: each one stores and replays its own decision (T08)" | PASS | |
| WB46 | S19, AB9 | `apps/api/src/modules/application/qc/incoming/internal/incoming-decision-photos.shared.ts:75` | storage fails: objects are deleted, nothing is stored | `qc/incoming/incoming.decision-defects.test.ts:157` → "AB9: the storage fails for one photo: the other object is deleted, and nothing is stored" | PASS | |
| WB47 | S2 AB17 | `apps/api/src/modules/application/qc/attachment/attachment.service.ts:151` | delete and decision in parallel: one is saved | `qc/incoming/incoming.decision-hold.test.ts:156` → "AB17: a delete of the last BA file and a decision at the same time: exactly one is saved" | PASS | |
| WB48 | S2 AB16 | `apps/api/src/modules/application/qc/incoming/internal/incoming-decision-posting.shared.ts:71` | samples and a Goods Issue in parallel: one is refused | `qc/incoming/incoming.decision-samples.test.ts:168` → "AB16: a decision with samples and a Goods Issue of the same lot at the same time: one is refused, and GOOD sta" | PASS | |
| WB49 | S3 AB10 | `apps/api/src/modules/application/qc/penyerahan/penyerahan.service.ts:312` | GOOD that an old draft reserves | `qc/penyerahan/penyerahan.create.test.ts:115` → "AB10: GOOD that a draft of the old handover still reserves is refused, not a database error" | PASS | |
| WB50 | S3 AB9 | `apps/web/src/features/qc/penyerahan/penyerahan-print.ts:8` | HTML in a name prints as text | `qc/penyerahan/penyerahan-print.test.ts:31` → "AB9 prints HTML of a name as text" | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | [2026-12-16-qc-lot-quality-release-be-security](../reviews/2026-12-16-qc-lot-quality-release-be-security.md) | 0 | PASS |
| fe | [2026-12-16-qc-lot-quality-release-fe-security](../reviews/2026-12-16-qc-lot-quality-release-fe-security.md) | 0 | PASS |

CODE review (another model family): `codex:gpt-6.1-sol`, [whole branch r1](../reviews/2026-12-16-qc-lot-quality-release-code-branch-r1.md), round 2, verdict APPROVED.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | medium | security review BE | A Penyerahan did not subtract GOOD that an old draft reserves | BE | fixed before the CODE review (be-security record) |
| Q2 | medium | CODE review, branch-1 | An old lot whose loan returned as HOLD accepted a count correction while its decision was active | BE | fixed in `38a18d5f6` (L612) |
| Q3 | low | QA environment | `shipment-arrival.migration.test.ts:264` expects the error code of PostgreSQL 18 and fails on 16, the version of the CI job. The branch does not change this test | ARC | open, for the user |
| Q4 | low | QA states | Three web tests used the code `WAREHOUSE_FROZEN`; the API answers `STOCK_WAREHOUSE_FROZEN`. The app reads no wrong code | FE | fixed with this report (tests only) |

The black box pass found no high or medium defect of the app.

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: kujangga, 2026-12-17.
