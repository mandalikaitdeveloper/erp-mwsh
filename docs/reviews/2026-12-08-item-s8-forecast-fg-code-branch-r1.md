# CODE review whole branch r1 — item S8 Forecast FG on items

Reviewed commit: 2a8132bcb (base staging f8edaf640). Scope: the seams between tracks (each track had its own CODE review).
Reviewer: Codex gpt-6-luna, effort medium, cli row `codex exec -s read-only`. First attempt of x1–x3 BLOCKED (truncated reads); rerun with the diffs split into chunks of 140 lines.
Review worktree `git status` before and after: clean

## Slice x1

Verdict: APPROVED

Summary: [Certain] Seam review tidak menemukan mismatch high atau medium antara API, `@erp/shared`, UI, dan dokumentasi utama. Ada satu contoh Postman lama yang tidak lolos validasi query.

Findings:
- id: F1
  severity: low
  rule: H01
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:12748
  evidence: Contoh report memakai `sortBy: "code"`. Skema forecast hanya menerima `"sku"` atau `"need_produce"` ([forecast.schema.ts:59](packages/shared/src/forecast/forecast.schema.ts:59)); contoh itu akan menghasilkan 422.
  fix: Ganti nilai contoh `sortBy` menjadi `"sku"`.

Coverage: AGENTS.md; `.agents/skills/backend-dev-flow/references/rules.md`; `.agents/skills/frontend-dev-flow/references/rules.md`; `docs/modules/forecast/fg-items/{README,ui,api,data,flow}.md`; ADR 0029; plan; delapan potongan diff x1; route forecast, shared forecast schema, sales analytics schema, Postman collection, dan OpenAPI terkait.

Limitations: Tidak menjalankan tes sesuai instruksi. Review dibatasi pada slice x1 dan pembacaan berkas; tidak memeriksa setiap baris branch secara terpisah.

## Slice x2

Verdict: REVISE

Summary: **[Certain]** Kolom Grup Forecast pada daftar item FG selalu menampilkan “—”: endpoint daftar tidak memuat atau memetakan data grup. **[Certain]** Koleksi Postman juga masih menjelaskan pengaturan forecast pada master FG lama.

Findings:

- id: F1
  severity: medium
  rule: BR12
  path: `apps/api/src/modules/application/item/shared/item.shared.ts:88`
  evidence: `ITEM_INCLUDE` tidak menyertakan `forecast_params`, dan `mapItem` tidak memetakan `forecast`. Hanya `ITEM_DETAIL_INCLUDE` dan `mapItemDetail` menambahkan forecast. Namun, kolom daftar membaca `row.original.forecast?.group?.name` di `apps/web/src/features/item/components/table/columns.tsx:75`. Karena daftar memakai pemetaan dasar, nama grup tidak muncul.
  fix: Sertakan parameter forecast pada query daftar FG dan petakan grup ke respons daftar, tanpa menambahkan field forecast untuk item RM.

- id: F2
  severity: low
  rule: H06
  path: `apps/api/docs/postman/erp-flamboyan.postman_collection.json:16318`
  evidence: Deskripsi request PATCH `/api/app/inventory/fg/:slug` masih menyatakan bahwa `z_value` dan parameter forecast lain dapat diubah dengan izin forecast. Request contoh di baris 16316 mengirim `z_value`. Dokumen API menyatakan field tersebut telah dihapus dari kontrak master FG lama dan nilainya tidak ditulis.
  fix: Perbarui deskripsi dan contoh Postman agar tidak menyarankan perubahan parameter forecast pada master FG lama.

Coverage: AGENTS.md; README, ui, api, data, flow, dan plan modul; katalog aturan backend dan frontend; `branch.stat`; seluruh chunk diff `part-00`–`part-16`; pemetaan dan kolom item FG; skema integrasi forecast group; bagian OpenAPI dan Postman terkait.

Limitations: Tidak menjalankan tes, sesuai instruksi. Tidak membaca setiap file branch di luar chunk diff dan sumber yang diperlukan untuk memeriksa temuan.

## Slice x3

Verdict: REVISE

Summary: [Certain] Ada satu ketidaksesuaian dokumentasi Postman yang masih terbuka. [Certain] Kontrak OpenAPI mengizinkan status member yang tidak dapat dihasilkan service integrasi setelah perpindahan ke FG items.

Findings:

- id: F1
  severity: medium
  rule: H06
  path: `apps/api/docs/postman/erp-flamboyan.postman_collection.json:113`
  evidence: Variabel koleksi `fg_slug` masih ada di luar folder Discontinue, Prodev, atau Inventory. Slice mensyaratkan nama ini hanya tersisa di tiga folder tersebut; dokumen API mengganti identitas forecast menjadi `item_id` (BR18).
  fix: Hapus variabel yang tidak lagi dipakai atau ubah referensi forecast terkait ke `item_id`. Pastikan `fg_slug` hanya tersisa di folder yang dikecualikan.

- id: F2
  severity: medium
  rule: H01
  path: `docs/integration/openapi.v1.json:3514`
  evidence: Enum OpenAPI untuk `IntegrationForecastGroupMember.status` mencakup `PENDING` dan `FAVOURITE`. Schema bersama memakai `FG_STATUS` (`forecast-group.schema.ts:35`), sementara service memetakan `f.status` dari `items` (`forecast-group.service.ts:144`). Status item yang didokumentasikan untuk BR14 adalah `ACTIVE`, `NEW_LAUNCHING`, dan `DISCONTINUE`; jadi OpenAPI menyatakan nilai wire yang tidak berlaku untuk endpoint ini.
  fix: Perbarui OpenAPI agar enum status member mencerminkan status item yang dihasilkan kontrak dan service.

Coverage: AGENTS.md; `README.md`, `api.md`, `ui.md`, `data.md`, `flow.md`; ADR 0029; plan dan ledger; aturan backend/frontend; kelima route yang diminta; schema integrasi, service integrasi, OpenAPI, Postman, hasil pencarian recipe dan field forecast master lama.

Limitations: Tidak membaca diff seluruh branch atau memeriksa setiap service/schema frontend di luar titik yang diperlukan untuk slice x3. Tidak menjalankan tes atau Git sesuai instruksi.

## Dispositions

- x1 F1 (low, Postman forecast report `sortBy: "code"`): accepted; fixed in the records commit (forecast and Others reports → `sku`; RM reports unchanged).
- x2 F1 (medium, BR12, FG item list has no `forecast`): accepted, a real bug (the list used `mapItem` without the forecast params); fixed 3d87c6ee8 (FG list maps `forecast`; RM list has none; RED → GREEN; one query per page).
- x2 F2 (low, Postman old FG PATCH still documents forecast fields): accepted; the "Update FG" body and description no longer name them; the four "Edit FG — … group" requests are removed (BR13).
- x3 F1 (medium, collection variable `fg_slug`): rejected with evidence. The variable is global and still used by the Forecast/Discontinue, Prodev, and Inventory requests, which move in S9 and S12 (rg `{{fg_slug}}` in the collection).
- x3 F2 (medium, OpenAPI member `status` enum includes PENDING, FAVOURITE): rejected. A wider response enum does not break a client; the service sends only item statuses (BR14). Narrowing it changes the published wire document without a need; it goes with the removal of `FG_STATUS` (S11/S12).

Candidate lessons: the cli reviewer printed whole diff files over ~900 lines and lost the review; give chunk files of <= 140 lines and a read rule.
