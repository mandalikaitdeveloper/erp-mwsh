# Work Order Candidates, Correction, Permissions, dan History

> **Superseded (2026-10-10):** Work Order approval and the correction proposal now live in Purchase Candidates (`/purchase/po/candidates/<bucket>/:rm_slug/work-order/approve` and `.../correction`, keys `purchase:po:<category>:candidate-approve|candidate-correction`). Forecast RM keeps create/edit/reset and history only. See CHANGELOG.

## Status dan sumber keputusan

Spec teknis untuk review pengguna; belum izin implementasi. Branch aktif:
`feature/work-order-candidates`, base `main`. Keputusan produk ada di
[agreed scope](2026-10-10-work-order-correction-agreed-scope.md).
Usulan teknis di bawah menjadi kontrak implementasi setelah spec disetujui.

Referensi aktual: `RMWorkOrder`, `POWorkOrderAllocation`, `PurchaseOrderChange`
di `apps/api/prisma/schema.prisma`; service/route Forecast RM dan Purchase
Candidates; `packages/shared/src/forecast/rm/rm-forecast.schema.ts`;
`packages/shared/src/purchase/po/candidates/candidates.schema.ts`;
`packages/shared/src/rbac/permissions.ts`; purchase PRD dan business-flow.

## 1. Outcome dan batas scope

WO DRAFT langsung tampil pada Candidates bersama APPROVED dalam satu daftar.
Detail dapat dibaca sebelum approval. Pilih Supplier dan Masuk Draft PO hanya
tersedia setelah APPROVED dan sesuai permission kategori purchase.

Correction adalah usulan quantity per RM/periode, terpisah dari recommendation
hasil hitung dan quantity WO. Pengguna tetap menyalin keputusan ke WO secara
manual. Correction tidak mempunyai approval sendiri, tidak menghitung ulang
forecast/recommendation, dan tidak otomatis membuat atau mengubah WO.
Alasan opsional. Nilai nol sah dan berbeda dari belum ada usulan.

Edit quantity WO APPROVED yang belum digunakan di PO mengembalikan status
ke DRAFT serta membersihkan `approved_by`/`approved_at`; perlu approval ulang.
Save tanpa perubahan quantity tidak membatalkan approval. Pembuat/editor boleh
approve jika memiliki permission approve.

WO dengan relasi penggunaan PO, termasuk draft, tidak dapat diedit atau direset.
Guard mempertahankan aturan reset saat ini: keberadaan relasi alokasi memblokir,
tanpa otomatis membuka edit hanya karena PO CANCELLED atau kuantitas alokasi
dibatalkan. Penghapusan draft yang memang menghapus relasi mengikuti lifecycle
PO yang ada. Ini bukan lock karena status APPROVED.

Correction tetap usulan yang terpisah; mengubahnya tidak mengubah PO atau WO.
Tidak menerapkan lock correction berdasarkan approval WO dalam scope ini.

Di luar scope: finalized Recommendation/Forecast RM, freeze hasil forecast,
approval correction, sinkronisasi otomatis quantity WO ke PO, dan rekonstruksi
hubungan PO lama tanpa bukti. Forecast FG finalized hanya referensi pembahasan
berikutnya, bukan perubahan yang diterapkan oleh fitur ini.

## 2. Temuan implementasi dan pendekatan

- Kandidat saat ini difilter `status: APPROVED`; payload belum membawa status
  atau ID WO. Field `approved_qty` saat ini sebenarnya berasal dari quantity WO.
- Save WO hanya mengizinkan DRAFT. Reset menghapus row dan menolak bila ada
  `POWorkOrderAllocation`; history tidak boleh ikut hilang saat reset.
- Kandidat add-to-draft saat ini menulis `manual_qty = qty` dengan allocations
  kosong. Akibatnya WO tidak terhubung dan reset tidak mengetahui penggunaannya.
- Create/replace PO sudah memiliki transaksi, validasi approval WO, batas alokasi,
  versi PO, dan guard reservasi RM lintas PO.
- Hak WO saat ini memakai `forecast:rm:adjust` dan `forecast:rm:finalize`, sehingga
  perlu dipisahkan dari hak mengubah/finalize forecast.

Rekomendasi: simpan correction terpisah, history append-only per RM/periode,
dan gunakan alokasi WO yang sudah ada untuk aksi kandidat. Alternatif correction
langsung di quantity WO ditolak karena menimpa keputusan manual. Alternatif
history hanya di activity log ditolak karena tidak menjamin before/after yang
atomik dan tidak menyediakan riwayat domain yang tetap tersedia setelah reset.

## 3. Persistence dan migration

### RMWorkOrder

Tambah `version Int @default(1)`. Perubahan quantity/status meningkatkan versi.
Record CREATE pada history menyimpan quantity awal; perubahan berikutnya tidak
mengubah record tersebut. Tidak perlu menduplikasi initial quantity di WO.
WO lama mendapat version 1, tanpa mengarang nilai sebelum fitur ini tersedia.

### RMRecommendationCorrection (baru)

Field: `id` UUID; `rm_id` FK RawMaterial; `month` SmallInt; `year` SmallInt;
`quantity` nullable Decimal(18,2); `reason` nullable VarChar(500); `version` Int
default 1; `created_by`/`updated_by` VarChar(100); timestamps.

- Unique `(rm_id, month, year)`; index `(year, month, rm_id)` untuk list periode.
- FK RawMaterial RESTRICT; tidak bergantung pada keberadaan WO.
- `quantity = null` berarti belum ada/dikosongkan. Clear mempertahankan row dan
  versi untuk deteksi konflik; history tetap mencatat nilai lama.
- Correction berlaku untuk anchor month yang dipilih, bukan seluruh horizon.
- Run/reset forecast atau reset WO tidak diam-diam menghapus correction.

### RMWorkOrderChange (baru, history gabungan)

Field: `id` UUID; `rm_id` FK RawMaterial RESTRICT; `month`/`year` SmallInt;
`work_order_id` nullable Int sebagai identitas historis, **tanpa FK ke row WO**;
`type` enum; `before`/`after` Json dengan schema snapshot eksplisit;
`reason` nullable VarChar(500); `created_by` VarChar(100); `created_at`.

Jenis event: `CREATED`, `QUANTITY_UPDATED`, `APPROVED`, `RESET`,
`CORRECTION_UPDATED`, `CORRECTION_CLEARED`, `PO_ALLOCATED`.
History diurutkan `created_at desc, id desc`; index
`(rm_id, year, month, created_at, id)` dan `(work_order_id, created_at)`.
Snapshot menyimpan WO quantity/status/version/approver atau correction
quantity/reason/version sesuai jenis event. PO_ALLOCATED menyimpan PO slug,
item identity, ID WO, allocated quantity, serta actor.

Mutation domain dan history ditulis dalam transaksi yang sama. Gagal menulis
history berarti mutation rollback. History tidak mempunyai endpoint edit/delete.
Reset WO menyimpan snapshot lalu menghapus WO; history tetap bisa dibaca dengan
key RM/periode. Clear correction tidak menghapus history.

Migration hanya additive: versi WO dan dua tabel/enum/index/relasi RawMaterial.
Tidak mengubah quantity/status/nomor PO lama. Historical before/after sebelum
fitur ini tidak tersedia; UI menjelaskan bahwa pencatatan dimulai saat fitur
aktif. RawMaterial clean yang terhalang history dipetakan ke conflict domain,
bukan cascade menghapus audit. Tambah cleanup urut anak dahulu di test setup.

## 4. State, guard, dan concurrency

| Aksi | Prasyarat | Hasil |
| --- | --- | --- |
| Create WO | permission write, RM/periode valid, belum ada WO | DRAFT + CREATE history |
| Edit WO DRAFT | versi cocok, tidak ada alokasi PO | quantity baru + versi naik + history |
| Edit WO APPROVED | versi cocok, tidak ada alokasi PO | DRAFT, approval cleared + history |
| Approve WO | permission approve, DRAFT, versi cocok | APPROVED + approver/time + history |
| Reset WO | permission write, versi cocok, tidak ada alokasi PO | hapus WO + RESET history |
| Correction | permission correction, RM/periode valid, versi correction cocok | usulan disimpan; WO tetap |
| Add kandidat | purchase category write, WO APPROVED, versi cocok, kategori/RM sesuai | PO item dengan alokasi WO + history |

Approval ulang pada APPROVED tidak mengganti identitas/waktu approval atau
menciptakan history palsu; stale version tetap conflict. Request no-op WO atau
correction tidak menghasilkan event perubahan domain.

Gunakan optimistic version untuk update/approve/reset WO dan correction.
Request create memakai expected WO identity null; update memakai ID dan versi
yang dibaca, sehingga reset lalu create ulang tidak menerima request WO lama.
Correction pertama memakai expected_version 0; berikutnya versi row aktif.
Concurrent initial create diserialkan memakai lock RM, lalu diperiksa ulang.

Urutan resource pada jalur WO/correction: lock RawMaterial lalu WO; pemeriksaan
alokasi dilakukan setelah lock WO. Jalur PO tetap lock PO/supplier/resource RM
lalu lock WO menurut urutan ID yang sudah ada; jangan memperkenalkan lock WO
luar transaksi kemudian masuk transaksi PO. Semua path alokasi termasuk create,
replace, delete draft, dan submit/approve harus di-review agar tidak ada writer
alokasi tanpa lock WO atau urutan yang berlawanan.

Add kandidat harus memvalidasi WO **di transaksi PO yang melakukan write**.
Recheck ID, RM, periode, status APPROVED, versi, kategori supplier, dan kuota.
Concurrent edit/reset vs add: bila edit menang, add ditolak; bila add menang,
edit/reset ditolak. Tidak boleh membentuk PO dari stale approval.

## 5. Perbaikan Candidates → Draft PO

Tambahkan `work_order_id` dan `expected_work_order_version` pada request aksi.
Kirim identitas dari row kandidat, tidak memilih WO berdasarkan bulan saat ini.
Di create item baru: ordered_qty = qty, manual_qty = 0,
allocations = [{ work_order_id, allocated_qty: qty }]. Di append/merge:
pertahankan item lain dan manual_qty lama; tambah ordered_qty dan alokasi WO
yang sesuai, gabungkan bila ID WO sama agar tidak duplikat.

Seluruh qty dari aksi **berasal dari WO**; qty harus positif dan tidak melebihi
sisa kuota WO. Jangan otomatis menjadikan overflow sebagai pembelian manual.
Pembelian tambahan tetap memakai jalur manual PO yang sudah ada. Source PO
dihitung existing service: FORECAST_WORK_ORDER atau MIXED bila terdapat item
manual lain. BR-1 PO aktif berbasis WO dan batas alokasi tetap berlaku.

Gunakan create/replace draft yang ada beserta validasi currency/exchange rate,
harga, versi, totals dan termin. Tambahkan verifikasi kandidat dan event
PO_ALLOCATED dalam transaksi yang sama; jangan menulis history setelah PO commit.
Lock supplier draft yang ada tetap boleh dipakai untuk seleksi draft, tetapi
tidak menggantikan transaksi/lock WO untuk integritas.

WO yang sudah memasuki PO aktif berbasis WO hilang dari Candidates mengikuti
aturan kandidat yang ada; WO/manual tambahan tidak dicampurkan. Daftar WO tetap
menampilkan status penggunaan dan referensi PO untuk menjelaskan larangan edit.

PO lama yang berasal dari Candidates tetapi tidak mempunyai allocations tetap
MANUAL; jangan infer hubungan dari RM/periode atau ubah source/quantity. Guard
berdasarkan relasi hanya menjamin PO yang memang punya alokasi, termasuk semua
aksi kandidat setelah perbaikan. Audit/remediasi data lama memerlukan bukti
dan scope terpisah; tidak menyatakan celah legacy sudah teratasi retroaktif.

## 6. Shared contract dan API

Source semua schemas/DTO/enums: `packages/shared`; BE hanya re-export, FE
import langsung. Quantity memakai constraint Decimal18x2 yang ada, nonnegatif
dan finite; request JSON strict, maksimal dua desimal; query memakai
`zQueryNumber`, response date `zDate`. Tidak ada Prisma runtime di shared/FE.

Extend kontrak WO: ID, version, quantity/status, approved_by/at, can_edit,
can_reset, dan referensi PO yang boleh dibaca actor. Correction projection:
quantity nullable, reason nullable, version (0 bila belum ada), updated_by/at.
Tambahkan correction projection pada response Recommendation untuk tiap row.
History snapshot memakai discriminated schema sesuai jenis event, bukan JSON
bebas tanpa validasi. Existing WO Request memakai field expected identity/version
untuk aksi WO; derivasi `.pick()`/`.required()` dilakukan di route consumer.

Candidates response membawa WO ID, version, status, `work_order_quantity`, dan
`can_add_to_draft`. Pertahankan `approved_qty` untuk kompatibilitas sementara,
tetapi FE menampilkan work_order_quantity sebagai Quantity WO agar nilai DRAFT
tidak dilabeli approved. Supplier-detail query menerima ID WO/periode; response
memuat status/versi terbaru untuk menghindari tombol aktif dari list cache lama.
Permission purchase tetap tidak memberi akses mutation Forecast RM.

Path berikut relatif ke base route `/forecast/rm` yang ada; kandidat mengikuti
ketiga kategori FRAGRANCE, LOCAL, IMPORT yang sudah ada.

| Method/path | Contract | Permission | Sukses |
| --- | --- | --- | --- |
| PUT /workorder (existing) | key, qty, expected identity/version → WO | workOrderWrite | 200 upsert |
| PATCH /workorder/approve (existing) | key, ID, expected version → WO | workOrderApprove | 200 |
| DELETE /workorder/:rm_slug (existing) | periode, ID, expected version query → snapshot WO | workOrderWrite | 200 |
| PUT /correction/:rm_slug (new) | periode, qty nullable, optional reason, expected version → correction | workOrderCorrection | 200 upsert |
| GET /workorder/:rm_slug/history (new) | periode, page/take → paginated event DTO | forecastRm.read | 200 |
| GET Candidates (existing) | periode → item DTO[] DRAFT/APPROVED | purchase category read | 200 |
| GET candidate suppliers (existing) | WO key → supplier detail + WO status | purchase category read | 200 |
| POST candidate add-to-draft (existing) | supplier/qty/currency + WO ID/version → PO | purchase category write | 200 existing action |

Correction submodule: `forecast/rm/correction/correction.{schema,service,controller,route}.ts`;
history submodule: `forecast/rm/history/history.{schema,service,controller,route}.ts`.
Route mounting preserves the public paths above. GET history exports Query,
Param, Response pairs only; correction exports Request, Param, Response and
Query only if used. Pagination uses existing GetPagination and
PaginatedResponse<ResponseDTO, QueryDTO>, stable ordering, take max 100.

Errors: 401 unauthenticated; 403 missing action/category permission; 400 invalid
quantity/key/state/unapproved WO; 404 missing WO/RM; 409 stale version,
WO already used by PO (`WORK_ORDER_HAS_PURCHASE_ALLOCATIONS`), or allocation
overflow (`WORK_ORDER_ALLOCATION_OVERFLOW`). Preserve existing candidate
scope-denial behavior, including 403 for forbidden/unknown candidate scope.

## 7. RBAC dan compatibility

New registry entries in forecastRm:

| Property/key | Capability |
| --- | --- |
| workOrderWrite / forecast:rm:workorder-write | create, edit, reset WO |
| workOrderApprove / forecast:rm:workorder-approve | approve WO |
| workOrderCorrection / forecast:rm:workorder-correction | isi/ubah/clear correction |

Read recommendation/WO/history memakai forecast:rm:read. Permission write,
approve, correction masing-masing berdiri sendiri; tidak mengimplikasikan yang
lain. Navigasi existing tetap read-gated. Dialog memakai action permission;
API memeriksa permission spesifik, bukan fallback adjust/finalize.

Compatibility role: migration menambahkan workOrderWrite hanya ke posisi yang
sudah memiliki adjust, dan workOrderApprove hanya ke posisi yang sudah memiliki
finalize. Permission lama tetap ada untuk forecast, bukan alternatif guard WO.
Correction adalah capability baru: **tidak otomatis diberikan ke posisi biasa**;
admin mengaturnya melalui RBAC. System bypass tetap mengikuti mekanisme existing.
Seed system enumeration menggunakan ALL_PERM_KEYS. Token lama perlu refresh
agar claims mendapat key baru; koordinasikan rollout FE/API/registry/migration.

## 8. Frontend dan cache

Recommendation: kolom Correction per item di dekat Recommendation/WO; kosong
ditampilkan sebagai dash, 0 tetap 0. Dialog usulan berisi quantity, alasan
opsional, simpan/clear sesuai permission correction. Tidak memakai correction
sebagai default quantity WO atau menghitung recommendation baru.

WO dialog menampilkan quantity WO, status, correction sebagai referensi,
dan History yang dapat dibaca read-permitted user. Edit APPROVED yang belum
dipakai PO menjelaskan bahwa penyimpanan quantity baru perlu approval ulang.
Jika dipakai PO, quantity/reset tidak tersedia dan tampilkan penjelasan;
referensi detail PO hanya ditautkan jika actor punya read kategori PO.

History satu timeline per RM/periode, event WO dan correction dibedakan labelnya;
nilai before/after, actor, waktu, dan alasan bila ada ditampilkan sebagai teks
biasa. History tetap tersedia ketika WO dihapus atau belum dibuat.

Candidates tetap satu daftar dengan badge DRAFT/APPROVED. Detail DRAFT dapat
dibuka untuk membaca kebutuhan dan informasi supplier, tetapi tidak mempunyai
kontrol pemilihan supplier atau aksi Masuk Draft PO. APPROVED dengan permission
purchase write menampilkan aksi setelah detail terbaru ter-load. Loading/error
tidak pernah dianggap approved. Submit error konflik refetch data dan meminta
pengguna meninjau ulang, tanpa auto-submit ulang.

Transport melalui apiFetch SSR-safe; queryOptions satu sumber untuk query/hook
dan loader; WRITE/ACTION hooks dengan generic DTO/ApiClientError eksplisit.
Key mencakup RM/periode/ID WO untuk detail; tidak reuse state dari periode lain.
Mutation WO invalidates recommendation, list WO, candidates/supplier detail,
history. Correction invalidates recommendation/correction/history. Add kandidat
invalidates PO, candidates, WO coverage/guards, recommendation dan history.

Pakai shadcn, semantic tokens dari styles.css, Poppins, layout full-width,
mobile-first, keyboard/focus yang jelas. docs/DESIGN.md belum tersedia;
frontend-ui-design dan SOP frontend adalah baseline operasional, tidak mengklaim
design-guide/otomasi yang belum ada. Tambah Correction pada registry kolom serta
report/print terpilih agar nilai yang ditampilkan tidak hilang ketika dicetak;
tidak membuat endpoint export/import baru atau mengganti format yang ada.

## 9. Acceptance dan verification

1. WO DRAFT periode terpilih tampil dalam bucket supplier yang benar; Detail
   terbuka tanpa aksi pilih/add. APPROVED membuka aksi sesuai permission.
2. API direct add DRAFT/stale/mismatched WO ditolak dan tidak membuat PO/history.
3. Create/append/merge kandidat menghasilkan alokasi WO benar; item/manual lain
   tetap utuh, totals/currency/source sesuai existing invariants.
4. Quantity over-allocation ditolak; parallel add tidak menghasilkan reservasi
   melebihi WO atau dua PO aktif yang melanggar BR-1.
5. Setelah add kandidat, edit/reset WO ditolak; direct API sama dengan UI.
6. Edit quantity APPROVED yang belum dipakai PO menjadi DRAFT dan approval lama
   cleared; correction tidak mengubah quantity/status/forecast/PO.
7. RBAC write-only, approve-only, correction-only, read-only dibuktikan dengan
   token non-system; 401/403 diuji. Creator boleh approve dengan key approve.
8. History CREATE/UPDATE/APPROVE/RESET/correction/PO allocation memuat nilai
   actor/time yang benar, rollback saat gagal, dan bertahan setelah reset.
9. Correction berbeda per RM/periode; nilai 0, null, dua desimal, invalid/stale,
   serta clear diuji. Request lama setelah reset/recreate WO ditolak.
10. Race add vs edit/reset, approve vs edit, dan concurrent correction tidak
    menghasilkan stale approval, lost update, deadlock, atau history yatim.
11. Migration menjaga data legacy dan permission lama, tidak menebak relasi
    PO manual; fixture cleanup dan FK RESTRICT memiliki error yang terkontrol.

Backend/shared/FE transport-hooks-logic wajib RED/GREEN sesuai testing-policy.
Gunakan real Postgres/Redis test dengan target tervalidasi, backup dan satu
owner test slot. Jalankan affected regression dahulu, broad gates setelah
stabil; migration suite terpisah. Uji existing purchase lifecycle dan forecast
reset/coverage yang terdampak, bukan hanya tombol baru.

Frontend meaningful permission/state logic diuji di service/hooks/helpers;
presentasi memakai visual/browser evidence dan existing UI suites. Buat UIT
matrix untuk permission/status/periode/history/error/mobile sebelum browser.
Browser opsional mengikuti izin eksplisit frontend-testing; jika tidak tersedia,
catat evidence yang belum ada dan jangan klaim UI terverifikasi.

Quality gates: shared/API/web conventions, architecture, typecheck, scoped tests,
mandatory CI/migration/FE UI, BE/FE security review, code review dan whole-branch
review. Dokumentasi purchase PRD/business-flow, module contracts, Postman, UIT
dan security evidence diperbarui bersama implementasi. Saat ini hanya dokumen:
workflow/reference/diff checks, tidak menjalankan aplikasi/tests/build.

## 10. SOP Compliance — Backend

| Rule | Applies | Design |
| --- | --- | --- |
| Shared-only schema / R005, CS1 | yes | §6, BE re-export; FE direct import |
| Base schema pairs / R005 | yes | §6; consumer derives; read-only history omits unused Request |
| Mutation logActivity / R002 | yes | semua mutation handler log setelah service sukses; domain history tetap atomik |
| Multi-write transaction / R003 | yes | §3–5 mutation + history + allocation satu tx |
| Prisma error mapping / R007 | yes | P2025/P2002 narrowed, FK RESTRICT mapped conflict |
| sendSuccess / R004 | yes | thin controller named sendSuccess |
| Route default / R006 | yes | Hono routes default export dan validated payload |
| Prisma isolation / D1 | yes | hanya service akses DB |
| Direction/naming/cycles L1-L3,N1/N2,B1,C1/C2,S1 | yes | §6 folders; tidak menambah cross-feature service import; extend jalur PO existing |
| Indexes | yes | §3 composite keys, history/periode indexes |
| Raw SQL safety | yes | parameterized typed rows, lock order §4 |
| HTTP codes | yes | §6 sukses dan error matrix |
| Type safety / R001,R008 | yes | explicit DTO/Prisma tx/raw row types; typed history schemas |
| No coerce / R009,F007 | yes | §6 strict JSON + shared boundary helpers |
| Unit/integration testing | yes | §9 real DB, auth/race/rollback/legacy |
| Import pipeline | N/A | tidak ada import file/queue baru |
| CSV export pipeline | N/A | tidak ada endpoint export baru; existing report projection saja |

## 11. SOP Compliance — Frontend

| Rule | Applies | Design |
| --- | --- | --- |
| Type safety / F001 | yes | DTO imports, no any/casts; schema-validated response |
| Specific return / F006 | yes | service explicit Promise DTO/PaginatedResponse |
| Mutation naming / F002 | yes | WRITE useForm, ACTION useAction |
| Component size / F003 advisory | yes | focused correction/history components, split if >400 lines |
| Mutation generic / F004 | yes | DTO, ApiClientError, request generic explicit |
| No mirror / F005 blocking | yes | §6 direct shared imports |
| No coerce / F007 blocking | yes | form numeric conversion before apiFetch |
| No cross-feature service / FS1 | yes | cache uses shared query factories/hooks, not cross-feature transport imports |
| Layer direction / FL1-FL3 | yes | service → queries → hooks → components |
| Leaf prefix / FN1 | yes | correction/history folders mirror BE |

## 12. Review status

Self-review: user decisions are retained, finalized excluded, correction/WO/PO
quantities are distinct, historical records survive reset, PO legacy limitation
explicit, all SOP rows addressed. No application code modified. Spec awaits
user review before writing the implementation plan; execution mode remains
unselected until that plan is approved.
