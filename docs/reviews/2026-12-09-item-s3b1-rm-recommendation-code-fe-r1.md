# CODE review fe r1 — item S3b-1 RM Recommendation

- Reviewed commit: 7b9ce02d9 (fe track, diff from Fork SHA 179dacf52)
- Reviewer: Codex CLI 0.172.0, gpt-6-luna, effort medium, `codex exec -s read-only`; 10 slices of at most 10 files (`/tmp/item-s3b-rm-recommendation/fe-review/`)

## Slice 1

Verdict: APPROVED
Summary: [Certain] Tidak ditemukan temuan tingkat tinggi atau sedang pada slice ini. Ada satu ketidakakuratan label berprioritas rendah: dialog horizon menyebut semua item terpilih sebagai RM, padahal daftar dapat mencakup item FG.

Findings:
- id: F1
  severity: low
  rule: FU08
  path: apps/web/src/features/forecast/rm/components/bulk-horizon-dialog.tsx:38
  evidence: Validasi menyebut “RM” untuk `item_ids`; baris 45 dan 51 juga menampilkan jumlah item terpilih sebagai RM. Dialog menerima item terencana, termasuk FG, sehingga teksnya dapat keliru.
  fix: Gunakan “item” atau “SKU” pada pesan validasi, ringkasan jumlah, dan keterangan cakupan.

Coverage: AGENTS.md (frontend rules), `.agents/skills/frontend-dev-flow/references/rules.md`, bagian Screen Patterns di `docs/DESIGN.md`, `docs/conventions/testing-policy.md`, `docs/modules/forecast/rm-items/README.md` (BR1–BR21), `ui.md`, `api.md`, plan T17–T21 dan N3, serta seluruh `/tmp/item-s3b-rm-recommendation/fe-review/slice1.diff` (termasuk konteks file terkait).
Limitations: Tidak membuka file terhapus sesuai instruksi. Tidak menjalankan tes atau gate. Tidak meninjau berkas di luar daftar slice.

## Slice 2

Verdict: REVISE  
Summary: [Certain] Ada satu temuan medium: cetak rekomendasi grup menghilangkan kolom SKU, padahal kontrak dan `ui.md` mensyaratkan identitas item pada laporan.

Findings:
- id: F1
  severity: medium
  rule: FD02
  path: apps/web/src/features/forecast/rm/components/index.tsx:200
  evidence: `recommendationPrintColumns` memfilter kolom `"sku"`, lalu dipakai untuk cetak tab grup di baris 207. Dokumen `ui.md` dan kontrak laporan menetapkan `sku` serta `name` sebagai kolom identitas.
  fix: Jangan keluarkan `"sku"` dari kolom cetak rekomendasi grup. Tambahkan assertion bahwa laporan cetak grup menyertakan `sku` dan `name`.

Coverage: AGENTS.md (bagian frontend), frontend rules, DESIGN.md (indeks aturan DS), testing-policy.md, README BR1–BR21 dan AC1–AC26b, ui.md, api.md, plan T17–T21 dan N3, skema `rm-forecast.schema.ts`, diff slice 2, serta bagian terkait di `index.tsx`.
Limitations: Tidak membaca seluruh file target; pemeriksaan mengikuti diff dan konteks yang relevan. Tidak menjalankan tes, gate, atau Git sesuai instruksi.

## Slice 3

Verdict: REVISE  
Summary: [Certain] Dialog rekomendasi mengirim `item_id` ke alur Purchase yang masih mengharapkan RM slug. Teks judul dialog juga masih berbahasa Inggris.

Findings:
- id: F1
  severity: medium
  rule: BR15, FD01
  path: apps/web/src/features/forecast/rm/components/recommendation-work-order-dialog.tsx:34
  evidence: Dialog meneruskan `row.item_id` sebagai `rmSlug`. Alur Purchase membentuk endpoint dari nilai itu, misalnya `candidates.service.ts:74`, sementara kontrak S3b menyatakan Work Order item belum masuk Kandidat WO sampai S4. Tindakan approve atau koreksi dari dialog ini dapat mengirim item ID ke endpoint lama yang mengharapkan RM slug.
  fix: Hapus aksi approve dan koreksi Purchase untuk Work Order item sampai S4, atau sediakan endpoint dan kontrak item-aware sebelum mengirim `item_id`.
- id: F2
  severity: low
  rule: FU08
  path: apps/web/src/features/forecast/rm/components/recommendation-work-order-dialog.tsx:27
  evidence: Judul dialog menampilkan “Review Work Order”, yang bukan teks berbahasa Indonesia.
  fix: Ganti judul dengan padanan Indonesia, misalnya “Tinjau Work Order”.

Coverage: AGENTS.md (frontend rules), `.agents/skills/frontend-dev-flow/references/rules.md`, `docs/DESIGN.md`, `docs/conventions/testing-policy.md`, README, ui.md, api.md, plan T17–T21 dan N3, seluruh diff slice3, `recommendation-work-order-dialog.tsx`, `candidate-work-order-panel.tsx`, `candidates.service.ts`, `rm.queries.ts`, dan tes dialog Open PO.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak membaca file terhapus atau meninjau slice lain; tidak memeriksa diff di luar slice3.

## Slice 4

Verdict: REVISE  
Summary: [Certain] Ada satu temuan medium pada identitas item di dialog Run Forecast. Saya tidak menjalankan tes atau gate, sesuai instruksi.

Findings:
- id: F1
  severity: medium
  rule: FU10
  path: apps/web/src/features/forecast/rm/components/run-dialog.tsx:98
  evidence: Dialog menampilkan nama saja, tanpa SKU; teks di baris 101 menyebut “RM ini”. Kontrak run menerima item, dan `ui.md` meminta dialog menyebut item dengan SKU dan nama. Ini juga salah untuk item FG.
  fix: Tambahkan `sku` dan `item_type` pada props. Tampilkan nama serta SKU, dan gunakan teks yang tidak menyebut semua item sebagai RM.

Coverage: `docs/modules/forecast/rm-items/README.md` (BR/AC), `ui.md`, `api.md`; plan T17–T21 dan N3; aturan frontend, DESIGN, testing policy; kontrak `rm-forecast.schema.ts`; seluruh isi `slice4.diff` untuk 9 file yang tercantum di `slice4.files`; serta konteks penuh `run-dialog.tsx` dan tes Work Order.

Limitations: Tidak menjalankan tes, gate, atau pemeriksaan visual/browser karena instruksi review melarangnya.

## Slice 5

Verdict: REVISE  
Summary: [Likely] Perubahan yang ditinjau memakai `item_id` dan menampilkan SKU serta nama sesuai kontrak. Satu tes komponen melanggar batas mock yang ditetapkan aturan frontend.

Findings:
- id: F1
  severity: low
  rule: FQ03
  path: apps/web/src/test/forecast/rm/note/components/rm-note-dialog.conflict.test.tsx:11
  evidence: Tes komponen `RmNoteDialog` mem-mock `rm-note.service`, sementara aturan FQ03 menetapkan mock modul hook untuk tes komponen. Tes ini menjalankan hook nyata dan menegaskan argumen `save`, tetapi tidak menguji komponen melalui batas hook yang ditentukan.
  fix: Mock modul hook note pada tes komponen. Uji pemetaan permintaan item di tes service terpisah.

Coverage: `docs/modules/forecast/rm-items/README.md`, `ui.md`, `api.md`; tugas T17–T21 dan N3 di rencana; seluruh `slice5.diff`; sepuluh berkas dalam `slice5.files`; aturan frontend, desain, dan kebijakan tes.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Pemanggilan awal `bun run team:whoami` gagal karena `origin/staging` tidak terjangkau; setelah itu tidak menjalankan perintah Git.

## Slice 6

Verdict: REVISE  
Summary: [Certain] Laporan Recommendation menggabungkan SKU ke kolom nama, sehingga SKU bisa tampil dua kali dan label “Nama” tidak sesuai rancangan. [Certain] Tes service catatan memakai nilai slug, jadi tidak membuktikan request memakai `item_id`.

Findings:
- id: F1
  severity: medium
  rule: FU10
  path: apps/web/src/features/forecast/rm/planning-report.ts:84
  evidence: Pada laporan Recommendation, kolom `name` diberi label “Material / SKU”; di baris 119, nilainya juga menambahkan `row.sku`. Jika kolom `sku` ikut dipilih, SKU tercetak dua kali. Rancangan menetapkan identitas sebagai kolom “SKU”, lalu “Nama”.
  fix: Tampilkan `name` sebagai “Nama” dan hanya nama item di kolom itu. Biarkan SKU muncul di kolom `sku`.
- id: F2
  severity: low
  rule: FQ07
  path: apps/web/src/test/forecast/rm/note/rm-note.service.test.ts:20
  evidence: Tes mengirim `"rm-alkohol"` sebagai `item_id` dan mengharapkan nilai itu diteruskan ke path pada baris 24. Nilai tersebut berbentuk slug, bukan UUID sesuai kontrak, sehingga tes tidak menangkap regresi pemetaan slug.
  fix: Gunakan UUID contoh untuk input dan ekspektasi path pada tes `save` dan `history`.

Coverage: `AGENTS.md`; `frontend-dev-flow/references/rules.md`; `docs/DESIGN.md`; `docs/conventions/testing-policy.md`; README BR1–BR21 dan AC1–AC26b; `ui.md`; `api.md`; plan T17–T21 dan N3; seluruh `slice6.diff` dan file saat ini `planning-report.ts`, `rm-note.service.test.ts`; skema shared `rm-forecast.schema.ts`.

Limitations: Tidak membuka tes atau menjalankan test/gate sesuai instruksi. Skema yang dibuka hanya bagian identitas item; tidak ada field lain pada diff ini yang membutuhkan pemeriksaan `rm-planning.schema.ts`.

## Slice 7

Verdict: REVISE  
Summary: [Certain] Request dan path utama pada file slice memakai `item_id` sesuai kontrak. Dua temuan terbuka: tes query masih memakai slug, dan perubahan layanan cetak tidak memiliki uji pemetaan yang memadai.

Findings:
- id: F1
  severity: medium
  rule: FQ07
  path: apps/web/src/test/forecast/rm/rm.queries.test.ts:121
  evidence: Tes key dan delegasi untuk `openPo` serta `modelHistory` memakai `"kain-katun"`, bukan UUID item. Karena itu, tes yang diubah tidak membuktikan identitas item memakai ID sesuai kontrak.
  fix: Ganti input tes dengan UUID valid dan verifikasi UUID yang sama menjadi bagian query key serta argumen service.

- id: F2
  severity: low
  rule: FQ01
  path: apps/web/src/features/forecast/rm/rm.service.ts:237
  evidence: Layanan cetak kini menambahkan `model_used` saat kolom `name` dipilih. Kontrak mensyaratkan kolom itu bergantung pada `name`, tetapi tes slice hanya memeriksa CSV; tidak ada uji request cetak untuk pemetaan ini atau kasus tanpa `name`.
  fix: Tambahkan uji layanan yang memeriksa request cetak dengan dan tanpa `name`, termasuk query `is_others`.

Coverage: AGENTS.md (frontend rules), frontend-dev-flow rule catalog, DESIGN.md (tokens dan Screen Patterns), testing-policy.md, README.md (BR1–BR21 dan AC1–AC26b), ui.md, api.md, plan T17–T21 dan N3, shared `rm-forecast.schema.ts` serta `rm-planning.schema.ts`, seluruh diff slice 7, dan file penuh `rm.service.ts`, `rm.queries.ts`, `planning.service.ts`, `recommendation-state.ts`, `use.planning.ts`, `use.rm.ts`, serta tes planning, state, queries, dan service.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. File yang ditandai sebagai file terhapus tidak dibuka. Perubahan UI pada slice lain dan perilaku backend tidak dinilai di sini.

## Slice 8

Verdict: APPROVED  
Summary: **[Certain]** Tidak ditemukan temuan high atau medium pada slice 8. Perubahan yang ditinjau memakai identitas item dan mempertahankan invalidasi cache pada mutasi perencanaan.

Findings:
- Tidak ada.

Coverage: Diff slice 8; `use.planning-report.ts`, `use.planning.ts`, `use.recommendation-bulk.ts` dan file tes yang berubah; `README.md`, `ui.md`, `api.md`, tugas T17–T21 dan N3; kontrak bersama terkait report dan perencanaan; aturan frontend, desain, dan kebijakan tes.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak meninjau file di luar slice 8 atau perilaku UI melalui browser.

## Slice 9

Verdict: APPROVED  
Summary: [Certain] Tidak ditemukan bug berprioritas tinggi atau sedang pada slice ini. Ada satu celah kecil pada tes catatan kosong.

Findings:
- id: F1
  severity: low
  rule: FQ02
  path: apps/web/src/test/forecast/discontinue/components/material-note-readonly.test.tsx:45
  evidence: Tes berjudul “shows a dash” hanya memeriksa tidak adanya tombol riwayat. Tes tetap lulus jika tanda pisah untuk catatan kosong tidak ditampilkan.
  fix: Tambahkan assertion yang memastikan tanda pisah tampil pada sel Catatan.

Coverage: `AGENTS.md`; `.agents/skills/frontend-dev-flow/references/rules.md`; `docs/DESIGN.md`; `docs/conventions/testing-policy.md`; `docs/modules/forecast/rm-items/README.md`, `ui.md`, `api.md`; task T17–T21 dan N3 pada plan; seluruh `slice9.diff`; file saat ini `use.rm.ts`, `use.rm.test.tsx`, `use.settings.ts`, `material-tab.tsx`, dan `material-note-text.tsx`.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memakai Git dan tidak membuka file yang ditandai untuk tidak dibuka.

## Slice 10

Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan high atau medium pada diff slice 10. Perubahan yang diperiksa hanya memperbarui fixture dan ekspektasi tes untuk identitas item dan kolom laporan.

Findings:
- Tidak ada.

Coverage: `docs/modules/forecast/rm-items/README.md` (BR1–BR21, AC1–AC26), `ui.md`, `api.md`; T17–T21 dan N3 di plan; kontrak `rm-forecast.schema.ts` dan `rm-planning.schema.ts`; seluruh 9 file dalam `slice10.files`; seluruh diff slice 10.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Slice ini tidak memuat berkas implementasi UI atau service, sehingga perilaku layar dan interaksi aktual tidak dinilai.

## Dispositions

- S2 F1 (medium): accepted. Group print drops `sku`; ui.md and the report contract name `sku` and `name`.
- S3 F1 (medium): accepted; scope decision by the user 2026-12-09: item approve and correction endpoints under `/forecast/rm` (BR13, AC17b, api.md). be T11 adds the routes; fe switches the Review Work Order dialog to them.
- S3 F2 (low): accepted ("Tinjau Work Order").
- S4 F1 (medium): accepted. Run dialog shows SKU and name and does not call every item "RM".
- S5 F1 (low): accepted (FQ03: component tests mock the hook module).
- S6 F1 (medium): accepted. Report column `name` = "Nama" with the name only; SKU in its own column.
- S6 F2 (low): accepted (UUID in note service tests).
- S7 F1 (medium): accepted (UUID in query key tests).
- S7 F2 (low): accepted (print request test with and without `name`).
- S1 F1 (low): accepted ("item" wording in the bulk horizon dialog).
- S9 F1 (low): accepted (assert the dash in the read-only note cell).

## Candidate lessons

- A screen action that calls another module's endpoint (Review Work Order → Purchase candidates) moves with the screen; the design listed only the module's own endpoints. Lesson after the fix is confirmed.
