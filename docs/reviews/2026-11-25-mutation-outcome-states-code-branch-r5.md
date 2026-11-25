# CODE review r5 — mutation-outcome-states (narrow fix-only round on the r4 fixes)

- scope: fix-only (narrow); AB5 and AB6 out of scope by the user's decision
- Reviewed SHA: e63654426 (delta a3d009c79..e63654426, 15 files, 2 slices)
- Reviewer: Codex CLI 0.172.0, model `gpt-6.2-sol`, effort `xhigh`, `codex exec -s read-only` (user override of the family rule)
- Verdict: REVISE in both slices; no high finding

## Slice a reply

Verdict: REVISE  
Summary: [Certain] Refresh masih bisa menghitung fetch pengganti sebagai hasilnya sendiri. Sheet yang dipulihkan juga bisa melepas slot sebelum alasan penolakan terlihat, atau memakai kunci baru saat mengulang payload yang sama.

Round 4 status: R4-M1 → fixed  
R4-M2 → partly fixed  
R4-M3 → partly fixed  
R4-M4 → fixed  
R4-M5 → fixed  
R4-M6 → fixed  
R4-L1 → fixed  
Teks `failed` dengan `Buka Form` dan `Periksa Akses` → fixed

Findings:

- id: a-F1  
  severity: medium  
  rule: BR9, BR13  
  path: `apps/web/src/lib/query-refresh.ts:17`  
  evidence: [Certain] Pada TanStack Query 5.104.0, `query.fetch()` mengikuti promise pengganti setelah pembatalan `silent` (`query.ts:779–782`). Saat `queryClient.refetchQueries()` mengganti fetch dengan data cache, token helper tetap sama. Hasil pengganti dapat menaikkan `dataUpdateCount` dan membuat refresh awal mengembalikan `true`. Dua pemanggilan helper bersamaan juga bisa melewati pembatalan sebelum salah satunya memulai fetch. Pemanggilan kedua lalu menempel pada fetch pertama dan mengganti tokennya. Tes `query-refresh.test.ts:74` hanya mengganti fetch melalui helper yang sama, setelah fetch pertama berjalan.  
  fix: Tangkap promise retryer yang benar-benar dimulai oleh setiap refresh. Catat hasilnya saat selesai. Uji penggantian melalui `refetchQueries()` dan dua pemanggilan yang masuk sebelum fetch dimulai.

- id: a-F2  
  severity: medium  
  rule: BR11  
  path: `apps/web/src/hooks/use-command-outcome.ts:315`  
  evidence: [Certain] Kirim K1, pulihkan sheet melalui `Buka Form`, lalu terima 422. `acknowledge` melepas slot, sedangkan `useCommandKey` pada sheet yang dipulihkan masih memiliki ref kosong (`use-command-key.ts:8–13`). Simpan ulang dengan payload identik menghasilkan K2. Tes integrasi mengubah kuantitas sebelum mencoba lagi (`tracking-detail-send-lock.test.tsx:232`).  
  fix: Pindahkan kunci dan payload ke hook yang mengakui kegagalan pertama sebelum melepas slot. Uji percobaan ulang dengan payload identik dan dengan payload yang berubah.

- id: a-F3  
  severity: medium  
  rule: FF06, DS-M06, BR11  
  path: `apps/web/src/features/purchase/tracking/components/tracking-shipment-form-body.tsx:216`  
  evidence: [Certain] Jika penolakan 422 berisi `items[0].quantity` dan PO sudah menjadi hanya-baca saat sheet dibuka, `fail()` menaruh pesan pada field kuantitas. Cabang hanya-baca di baris 264–270 hanya merender `errors.root`. Efek tetap mengakui penolakan dan melepas slot tanpa menampilkan alasannya. Tes R4-M5 memakai `PO_NOT_EDITABLE`, yang masuk ke `root`.  
  fix: Tampilkan rincian penolakan sebagai pesan tingkat sheet saat field tersembunyi. Akui penolakan setelah pesan tersebut dirender.

- id: a-F4  
  severity: medium  
  rule: BR11, BR15  
  path: `apps/web/src/hooks/use-command-outcome.ts:198`  
  evidence: [Certain] Saat PATCH tertunda, GET pengiriman dapat mengembalikan 404 sementara GET detail PO kembali sukses. `TrackingShipmentSheet` tetap merender galat inline tanpa aksi tutup (`tracking-shipment-sheet.tsx:37–39`). Jika PATCH kemudian ditolak, slot masuk fase `failed`, tetapi form yang dapat mengakuinya tidak terpasang. Editor masih aktif, sehingga detail juga menyembunyikan `Buka Form` dan tetap mengunci penulisan (`tracking-detail.tsx:102,112,142`).  
  fix: Sediakan cara menampilkan dan mengakui penolakan terkonfirmasi dari galat pemuatan sheet. Gunakan pesan umum ketika akses ke data pengiriman belum terkonfirmasi.

- id: a-F5  
  severity: low  
  rule: BR9  
  path: `apps/web/src/lib/query-refresh.ts:42`  
  evidence: [Certain] Pemanggilan langsung `query.fetch()` memuat ulang target dengan observer `staleTime: "static"` dan bisa melaporkan `true`. Jalur sebelumnya memakai `refetchQueries()`, yang menyaring `query.isStatic()` (`queryClient.ts:517`).  
  fix: Pertahankan penyaringan target statis. Hitung target yang dilewati sebagai belum segar.

- id: a-F6  
  severity: low  
  rule: -  
  path: `apps/web/src/lib/query-refresh.ts:7`  
  evidence: [Certain] Map menyimpan setiap `queryHash` selama `QueryClient` hidup. Saat cache membuang query lama, entri hash tetap tersimpan. Refresh pada PO, halaman hasil, dan scope baru terus menambah entri.  
  fix: Simpan identitas fetch per pemanggilan. Jika pelacakan bersama masih diperlukan, gunakan referensi lemah ke objek `Query`.

Coverage: Delapan berkas slice a, catatan putaran 4, aturan BR dan ADR, tes terkait dari slice b, serta sumber lokal TanStack Query 5.104.0. Teks dan aksi fase `failed` cocok pada detail PO dan layar penolakan akses.

Limitations: Review statis dan baca-saja. SHA dan hasil gate mengacu pada bukti penulis. Git, tes, build, dan browser tidak dijalankan.
## Slice b reply

Verdict: REVISE
Summary: [Certain] Sheet yang dipulihkan menampilkan penolakan pertama saat masih dapat diedit, tetapi retry dengan payload yang sama mendapat kunci baru. Penolakan dengan rincian field masih bisa hilang di sheet hanya-baca, dan refresh masih bisa menghitung fetch pengganti sebagai hasilnya sendiri.

Round 4 status:  
R4-M1 → fixed  
R4-M2 → partly fixed  
R4-M3 → partly fixed  
R4-M4 → fixed  
R4-M5 → fixed  
R4-M6 → partly fixed  
R4-L1 → fixed  
Teks fase `failed` dan tombol `Buka Form` serta `Periksa Akses` → fixed

Findings:

- id: b-F1
  severity: medium
  rule: BR11, FQ07
  path: apps/web/src/test/purchase/tracking/tracking-detail-send-lock.test.tsx:250
  evidence: [Certain] Tes mengganti kuantitas dari `5` ke `4` sebelum retry. Jika pengguna langsung menekan `Simpan` dengan payload yang sama, `acknowledge` melepas slot tanpa memindahkan kunci ke hook yang baru (`use-command-outcome.ts:310–319`). Hook itu membuat UUID baru lewat `keyFor` (`use-command-key.ts:10–16`).
  fix: Pertahankan kunci percobaan pertama di hook penerima untuk retry dengan payload yang sama. Uji bahwa payload yang sama memakai kunci lama dan payload yang berubah memakai kunci baru.

- id: b-F2
  severity: medium
  rule: FF06, BR11
  path: apps/web/src/test/purchase/tracking/tracking-detail-send-lock.test.tsx:292
  evidence: [Certain] Tes membuka kembali PO yang dapat diedit. Jika akses baca pulih dengan mode `READ_ONLY` dan respons pertama adalah 422 untuk kuantitas, efek memetakan pesan ke field lalu melepas slot. Cabang hanya-baca hanya merender `errors.root`, sehingga pengguna menekan `Buka Form` tanpa melihat alasan penolakan (`tracking-shipment-form-body.tsx:211–218,264–270`).
  fix: Tampilkan pesan penolakan pada tingkat form ketika field tidak dirender. Uji bahwa pesan terlihat di sheet hanya-baca setelah `Buka Form`.

- id: b-F3
  severity: medium
  rule: BR9, BR13, FQ01
  path: apps/web/src/test/lib/query-refresh.test.ts:90
  evidence: [Certain] Tes mengganti fetch `a` melalui helper yang sama, sehingga token ikut berubah. Jika `queryClient.refetchQueries` mengganti fetch `a` yang sudah memiliki data cache, TanStack menyelesaikan `query.fetch()` awal dengan promise penggantinya. Token helper tetap sama. Jika pengganti selesai sebelum `b`, cek `dataUpdateCount` dapat membuat refresh awal mengembalikan `true` (`query-refresh.ts:14–23,47–57`, TanStack `query.ts:779–789`).
  fix: Ikat hasil tiap target ke promise fetch yang benar-benar dimulai oleh refresh tersebut. Tambahkan tes yang mengganti `a` lewat `queryClient.refetchQueries` saat `b` masih berjalan.

- id: b-F4
  severity: medium
  rule: FQ01
  path: apps/web/src/test/purchase/tracking/use.tracking.test.tsx:881
  evidence: [Certain] `fetchStatus: "paused"` dan `data: undefined` sudah berlaku sebelum pemeriksaan pertama. Tes masih bisa lulus jika kedua pemeriksaan memakai kembali fetch awal dan tidak membatalkan apa pun. Jeda tetap 20 ms juga tidak membuktikan bahwa fetch kedua selesai, dan asersi yang gagal sebelum baris 893 meninggalkan listener global terpasang.
  fix: Bandingkan identitas promise query sebelum dan sesudah tiap pemeriksaan. Tunggu fetch kedua selesai lewat status query, lalu lepas listener di `finally`.

Coverage: Tujuh berkas tes dalam delta slice b, disposisi Round 4, dan jalur terkait pada slot, hook, sheet, halaman detail, serta TanStack Query 5.104.0.

Limitations: Review statis dan hanya baca. SHA dan hasil gate mengacu pada bukti penulis. Git, tes, build, dan browser tidak dijalankan.
## Dispositions (author)

Checked at e63654426. Merged: R5-M1 = a-F1, b-F3; R5-M2 = a-F2, b-F1; R5-M3 = a-F3, b-F2; R5-M4 = a-F4; R5-M5 = b-F4.

| ID | Findings | Severity | Disposition | Evidence |
|---|---|---|---|---|
| R5-M1 | a-F1, b-F3 | medium | Accepted | `query-refresh.ts:14-23,47-57`; a fetch replaced through `refetchQueries` keeps the helper token |
| R5-M2 | a-F2, b-F1 | medium | Accepted | `acknowledge` releases the slot without handing the key to the receiving hook; an identical retry gets K2 (BR11) |
| R5-M3 | a-F3, b-F2 | medium | Accepted | Field-level 422 messages are not rendered in the read-only branch (`tracking-shipment-form-body.tsx:211-218,264-270`) |
| R5-M4 | a-F4 | medium | Accepted | A shipment GET 404 during a pending PATCH leaves a `failed` slot that no mounted form can acknowledge |
| R5-M5 | b-F4 | medium | Accepted | The offline double check test does not prove a replaced promise and leaves a global listener on failure |
| R5-L1 | a-F5 | low | Accepted | Direct `query.fetch()` refetches a `staleTime: "static"` target |
| R5-L2 | a-F6 | low | Accepted | The per-hash Map in `query-refresh.ts` grows for the life of the `QueryClient` |

User decision: fix all, then one narrow round r6. Stop rule: only low findings in r6 → APPROVED; any medium left in r6
goes to the user to accept as a risk; no round 7.
