# CODE review r4 — mutation-outcome-states (fix-only, last user-approved round)

- scope: fix-only
- Reviewed SHA: a3d009c79 (delta 9fad3bc14..a3d009c79, 22 files, 3 slices)
- Reviewer: Codex CLI 0.172.0, model `gpt-6.2-sol`, effort `xhigh`, `codex exec -s read-only` (user override of the family rule)
- Verdict: REVISE in all 3 slices; every round 3 finding reported fixed

## Slice a reply

Verdict: REVISE  
Summary: [Certain] Navigasi PO dan pergantian identitas dapat membuka Simpan dengan kunci baru saat pengiriman pertama mungkin sudah tercatat. BR15 mengizinkan pelepasan attempt pada kedua transisi, sehingga dua temuan high ini memerlukan keputusan ruang lingkup sebelum fitur dilanjutkan.

Round 3 status:  
R3-H1 → fixed  
R3-H2 → fixed  
R3-M1 → fixed  
R3-M2 → fixed

Findings:

- id: a-F1  
  severity: high  
  rule: FS10, FS12, BR15  
  path: `apps/web/src/hooks/use-command-attempt-slot.ts:93`  
  evidence: [Certain] Kirim pengiriman pada PO A dan tahan responsnya. Berpindah ke PO B lalu kembali ke A membuat slot kosong karena route memasang ulang `TrackingDetail` dengan `key={poSlug}` (`$poSlug/index.tsx:13`). TanStack tetap menjalankan mutasi lama setelah observer dilepas. Form baru dapat mengirim payload yang sama dengan UUID baru. Jika kuantitas cukup untuk kedua pengiriman, backend dapat mencatat keduanya (`tracking.service.ts:410`, `:635`).  
  fix: Pertahankan pengunci per PO di pemilik yang tetap terpasang selama navigasi. Uji A → B → A saat POST pertama masih berjalan dan saat responsnya hilang.

- id: a-F2  
  severity: high  
  rule: FS10, FS12, BR6, BR15  
  path: `apps/web/src/hooks/use-command-outcome.ts:145`  
  evidence: [Certain] `outside delta`. Pelepasan attempt saat identitas berubah sudah ada sebelum refaktor. Kirim sebagai A, mulai act-as, lalu kembali ke A. `tracking-detail.tsx:175–178` melepas attempt, dan `auth.store.ts:101–104` memulihkan akun A dengan generasi sesi baru. Jika POST lama sudah tercatat dan kuantitas masih cukup, A dapat mencatat pengiriman yang sama lagi dengan UUID baru.  
  fix: Pertahankan pengunci untuk attempt yang mungkin sudah tercatat, tanpa menampilkan draf atau mengizinkan resend di sesi lain. Selaraskan BR15 dan AC22 dengan keputusan ruang lingkup.

- id: a-F3  
  severity: medium  
  rule: FS10, FS12, BR7  
  path: `apps/web/src/hooks/use-command-outcome.ts:288`  
  evidence: [Certain] Setelah resend mendapat 429, hook menyimpan hasil sebagai `rejected` di baris 243. `acknowledge()` menerima status itu, melepas kunci, dan memungkinkan submit berikutnya memakai UUID baru. UI pilot memeriksa daftar kode sebelum memanggilnya, tetapi callback hook juga dapat melepas attempt lain dengan target yang sama.  
  fix: Wajibkan kunci attempt sebagai argumen `acknowledge`. Cocokkan kunci dan validasi ulang kode pasca-replay di dalam callback.

- id: a-F4  
  severity: medium  
  rule: FF06, BR11  
  path: `apps/web/src/hooks/use-command-outcome.ts:189`  
  evidence: [Certain] Buka kembali sheet saat Simpan pertama masih berjalan setelah pembacaan terminal. Jika POST mendapat 422, hook lama menyimpan error secara lokal lalu mengosongkan slot. Sheet yang dipulihkan kembali ke `idle` dengan drafnya, tanpa menerima pesan validasi.  
  fix: Simpan penolakan pertama beserta kunci dan payload sampai sheet yang dipulihkan dapat memetakan error ke field.

- id: a-F5  
  severity: medium  
  rule: BR9, BR13  
  path: `apps/web/src/lib/query-refresh.ts:32`  
  evidence: [Certain] Mulai refresh dua target. Batalkan target tanpa data cache, lalu selesaikan refetch penggantinya sebelum target kedua selesai. TanStack kini menelan `CancelledError`. Pemeriksaan `dataUpdateCount` menerima hasil pengganti, sehingga refresh awal dapat mengembalikan `true` meski salah satu bacaannya dibatalkan.  
  fix: Catat hasil setiap fetch saat selesai dan tangani penolakannya sejak awal. Uji pembatalan yang diikuti refetch pengganti.

- id: a-F6  
  severity: medium  
  rule: FS10, FS12  
  path: `apps/web/src/hooks/use-command-outcome.ts:100`  
  evidence: [Certain] `submit` mengklaim K1 sebelum antre, lalu `mutationFn` menghitung kunci lagi. Pada hook bersama, perubahan nilai identitas A → B → A saat offline dapat melepas K1 dan mereset key layer. Saat koneksi pulih, pemeriksaan identitas lolos dan mutasi mengirim K2 tanpa pengunci. Jika respons hilang, `markUncertain(K1)` tidak dapat mencatatnya.  
  fix: Teruskan kunci yang diklaim ke `mutationFn`. Sebelum mengirim, pastikan slot masih memegang attempt tersebut dalam fase `sending`.

Coverage: Delta slice a, seluruh delapan berkas yang disebut, dan jalur terkait pada sheet, route PO, pemeriksaan identitas, replay backend, serta TanStack Query. Saya memeriksa pemisahan hasil Simpan, refresh setelah commit, dan Periksa Data.

Limitations: Review statis dan hanya baca. SHA dan hasil gate mengacu pada bukti penulis. Skenario temuan ditelusuri dari kode tanpa menjalankan Git, tes, atau browser.
## Slice b reply

Verdict: REVISE  
Summary: [Certain] Kembali ke PO yang sama atau kembali ke akun asal dapat membuka Simpan dengan kunci baru saat POST pertama mungkin sudah commit. BR15 mengizinkan pelepasan percobaan pada kedua batas itu, sehingga aturan tersebut perlu diselaraskan dengan syarat keselamatan ronde ini sebelum fitur dilanjutkan.

Round 3 status: R3-H1 → fixed  
R3-H2 → fixed  
R3-M1 → partly fixed

Findings:

- id: b-F1  
  severity: high  
  rule: FS10, FS12  
  path: apps/web/src/app/(application)/purchase/tracking/$poSlug/index.tsx:13  
  evidence: [Certain] Mulai POST pada PO A, pindah ke PO B, lalu kembali ke A sebelum hasil POST pertama diketahui. `key={poSlug}` melepas halaman A beserta slotnya di `tracking-detail.tsx:165`. Halaman A yang baru menerima Simpan dengan UUID baru. `tracking.service.ts:411` mencari replay berdasarkan PO, aktor, dan kunci. Jika kuantitas tersisa cukup, kedua POST dapat membuat pengiriman. Uji di `tracking-detail-send-lock.test.tsx:238` berhenti di B dan tidak menguji kembali ke A.  
  fix: Setelah batas BR15 disepakati, simpan pengunci percobaan aktif dan belum pasti pada pemilik yang bertahan saat navigasi. Uji A → B → A dengan POST pertama belum selesai.

- id: b-F2  
  severity: high  
  rule: FS10, FS12  
  path: apps/web/src/features/purchase/tracking/components/tracking-detail.tsx:177  
  evidence: [Certain] Mulai POST sebagai akun asal, masuk act-as saat respons masih tertunda, lalu akhiri act-as untuk kembali ke akun asal. Efek di baris 177 melepas percobaan saat identitas berubah. `auth.store.ts:99` memulihkan pengguna asal dengan generasi baru. Akun asal kini dapat mengirim payload yang sama dengan kunci baru. Jika POST pertama sudah commit dan kuantitas masih cukup, backend dapat membuat pengiriman kedua. Pemeriksaan identitas saat kirim mencegah replay lintas identitas, tetapi tidak mencegah Simpan baru ini.  
  fix: Setelah batas BR15 disepakati, pertahankan pengunci untuk aktor asal saat identitas berganti. Sembunyikan draf dan blokir replay selama identitas aktif berbeda. Uji kembali ke aktor asal sebelum hasil POST pertama diketahui.

- id: b-F3  
  severity: medium  
  rule: FS12, BR7  
  path: apps/web/src/features/purchase/tracking/components/tracking-shipment-form-body.tsx:222  
  evidence: [Certain] Saat hasil Simpan belum pasti, batalkan PO lalu muat ulang detail melalui “Periksa Data”. Backend memberi mode `READ_ONLY` untuk PO batal (`tracking.shared.ts:41`). Jika “Kirim Ulang” mendapat `PO_NOT_EDITABLE`, efek memetakan pesan ke `root` lalu melepas percobaan. Cabang hanya-baca di baris 269 kemudian menyembunyikan pesan itu karena `root` hanya dirender di baris 330. Uji di `tracking-detail-send-lock.test.tsx:338` mempertahankan PO yang dapat diedit.  
  fix: Tampilkan pesan penolakan yang sudah dikonfirmasi di bagian sheet yang dirender juga untuk mode hanya-baca. Uji replay setelah PO beralih ke `READ_ONLY`.

- id: b-F4  
  severity: medium  
  rule: FS12, BR11  
  path: apps/web/src/features/purchase/tracking/components/tracking-shipment-form-body.tsx:106  
  evidence: [Certain] Pulihkan sheet lewat “Buka Form” saat POST pertama masih berjalan, lalu kembalikan 422 dengan rincian kuantitas. `use-command-outcome.ts:188` melepas slot dan menyimpan kegagalan pada hook pengirim. Sheet yang dipulihkan hanya menerima hasil sukses atau penolakan pasca-replay. Draf tetap terbuka dan dapat diedit tanpa pesan penolakan. Uji di `tracking-detail-send-lock.test.tsx:223` menyelesaikan 422 tanpa membuka kembali sheet.  
  fix: Teruskan kegagalan Simpan pertama beserta kuncinya ke sheet yang dipulihkan. Petakan rincian 422 ke draf tersebut dan pertahankan kunci untuk percobaan ulang dengan payload yang sama.

- id: b-F5  
  severity: medium  
  rule: FS10, FS12, BR7  
  path: apps/web/src/features/purchase/tracking/components/tracking-shipment-form-body.tsx:222  
  evidence: [Certain] Efek membawa `rejection.key`, tetapi memanggil `acknowledge()` tanpa kunci. Guard di `use-command-outcome.ts:288` membaca percobaan saat ini dan menerima setiap hasil `rejected`, termasuk 429. Pada tingkat hook, urutan resend 429 → `acknowledge()` → `submit()` melepas kunci lama dan mengizinkan kunci baru. Jalur klik sheet saat ini menyaring kode sebelum memanggil aksi itu.  
  fix: Teruskan kunci penolakan yang ditampilkan. Lepas slot hanya jika kunci dan kode pasca-replay masih cocok dengan hasil yang tersimpan.

Coverage: Enam berkas slice b, delta ronde 4, serta jalur terkait pada slot, hook, API, dan tes penulis. Saya memeriksa penguncian sebelum antre, pemulihan sheet, navigasi, identitas saat kirim, kode pasca-replay, serta pemisahan refresh dan “Periksa Data” dari hasil Simpan.

Limitations: Review statis dan baca-saja. SHA dan hasil gate berasal dari bukti penulis. Git, tes, dan gate tidak dijalankan.
## Slice c reply

Verdict: REVISE
Summary: [Certain] Pengguna dapat mengirim pengiriman yang sama dengan kunci baru jika kembali ke PO asal sebelum hasil simpan diketahui. Temuan high ini memerlukan pembahasan cakupan karena BR15 mengakhiri percobaan saat navigasi atau pergantian identitas.

Round 3 status:  
R3-H1 → fixed  
R3-H2 → fixed  
R3-M1 → fixed  
R3-M2 → fixed  
R3-M3 → fixed  
R3-M4 → fixed

Findings:

- id: c-F1
  severity: high
  rule: FS10, FS12, BR15
  path: apps/web/src/app/(application)/purchase/tracking/$poSlug/index.tsx:13
  evidence: `outside delta`. Kirim pengiriman di PO A, pindah ke PO B saat POST masih berjalan, lalu kembali ke A. `key={poSlug}` melepas halaman A beserta slotnya. TanStack tetap menjalankan mutasi setelah observer dilepas. Halaman A yang baru menerima payload yang sama dengan kunci baru. Jika kuantitas tersisa cukup, backend dapat membuat dua pengiriman karena cek replay memakai kunci (`tracking.service.ts:411,635–650`). Pergantian identitas melepas slot dengan efek yang sama saat akun asal kembali (`tracking-detail.tsx:175–179`). Tes navigasi baru berhenti di B (`tracking-detail-send-lock.test.tsx:238–270`).
  fix: Selaraskan BR15 dengan syarat keselamatan putaran ini. Pertahankan pengunci PO yang belum terselesaikan di memori lintas navigasi dan pergantian identitas. Batasi `Kirim Ulang` pada identitas semula. Uji kembali ke PO A saat pengiriman pertama masih berjalan atau terjeda.

- id: c-F2
  severity: medium
  rule: FQ01
  path: apps/web/src/test/purchase/tracking/use.tracking.test.tsx:877
  evidence: Kedua pemanggilan `checkData()` masuk ke `cancelQueries` sebelum refetch pertama dimulai (`query-refresh.ts:24–34`). Tes lalu mengaktifkan koneksi pada giliran yang sama. Tes tidak memicu pembatalan refetch pertama yang sudah terjeda, yaitu kondisi R3-M2.
  fix: Tunggu pemeriksaan pertama selesai saat offline. Pastikan refetch masih terjeda tanpa data, lalu jalankan pemeriksaan kedua sebelum mengaktifkan koneksi.

- id: c-F3
  severity: medium
  rule: FS12, BR7
  path: .agents/skills/frontend-api-client/references/client.md:359
  evidence: Aturan mewajibkan transisi menyebut kunci percobaannya. Namun, `acknowledge()` membaca kunci saat dipanggil dan melepas hasil `rejected` tanpa memeriksa kode (`use-command-outcome.ts:288–295`). Pemanggilan langsung setelah respons 429 melepas slot. Sheet saat ini memanggilnya hanya untuk kode yang diizinkan, dan tes juga melewati pemanggilan pada kasus negatif (`use.tracking.test.tsx:1000–1003`).
  fix: Terima kunci dari hasil yang ditampilkan. Periksa kunci dan kode pasca-replay di `acknowledge` sebelum melepas slot. Uji pemanggilan dengan kunci lama, 429, dan `VALIDATION_ERROR`.

- id: c-F4
  severity: low
  rule: FQ02
  path: apps/web/src/test/purchase/tracking/tracking-shipment-sheet.test.tsx:1207
  evidence: Tes mengklaim memeriksa `Batal` setelah penolakan replay membuka kunci, tetapi mock sejak awal berstatus `idle`. Tes integrasi edit yang menerima `REASON_REQUIRED` memeriksa pesan dan draf, tetapi berhenti sebelum menekan `Batal` (`tracking-detail-send-lock.test.tsx:355–381`).
  fix: Pada tes integrasi edit, tekan `Batal` setelah `REASON_REQUIRED` dan pastikan dialog `Buang perubahan?` muncul.

Coverage: Seluruh delta slice c, disposisi putaran 3, dan jalur kode terkait untuk penguncian, identitas, replay, refresh setelah simpan, serta `Periksa Data`.
Limitations: Review statis dan hanya baca. SHA, hasil gate, dan hasil uji mutasi berasal dari bukti builder. Saya tidak menjalankan Git atau pengujian, dan tidak mengubah berkas.
## Dispositions (author)

Checked at a3d009c79. Duplicates merged: R4-H1 = a-F1, b-F1, c-F1 (navigation part); R4-H2 = a-F2, b-F2, c-F1
(identity part); R4-M1 = a-F3, b-F5, c-F3; R4-M2 = a-F4, b-F4.

| ID | Findings | Severity | Disposition | Evidence |
|---|---|---|---|---|
| R4-H1 | a-F1, b-F1, c-F1 | high | Valid; conflicts with approved BR15 | `$poSlug/index.tsx:13` remounts `TrackingDetail` per PO; navigating A → B → A during an in-flight or uncertain save drops the slot. BR15 (user, review r1 F3) states that "a navigation away from the PO detail" ends the pending attempt |
| R4-H2 | a-F2, b-F2, c-F1 | high | Valid; conflicts with approved BR15 and AC22 | `tracking-detail.tsx:175-179` releases the slot on an identity change; act-as start and end returns the first account with an empty slot. BR15 and AC22 state that an identity change drops the attempt |
| R4-M1 | a-F3, b-F5, c-F3 | medium | Accepted | `use-command-outcome.ts:288-295` `acknowledge()` takes no key and releases any `rejected` result, a 429 included |
| R4-M2 | a-F4, b-F4 | medium | Accepted | A first-send 422 lands in the sending hook only; a restored sheet stays idle with an editable draft and no message |
| R4-M3 | a-F5 | medium | Accepted | `query-refresh.ts:32` can count a replacement fetch as fresh after the original target was cancelled |
| R4-M4 | a-F6 | medium | Accepted | `mutationFn` recomputes the key; an offline identity A → B → A path can send K2 without the slot holding it |
| R4-M5 | b-F3 | medium | Accepted | A `PO_NOT_EDITABLE` resend rejection on a PO that became read-only is mapped to `root`, which the read-only branch does not render |
| R4-M6 | c-F2 | medium | Accepted | The offline double "Periksa Data" test does not hold the first refetch paused before the second check |
| R4-L1 | c-F4 | low | Accepted | The "Batal asks after a post-replay unlock" path is not exercised end to end |

The two high findings are scope questions: they ask to extend BR15 beyond what the user approved. Per the user's
decision before r4, the feature stops here for a scope talk.
