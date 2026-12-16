Reviewer: codex:gpt-6-luna, effort low (user, start bundle 2026-12-16), cli `codex exec -s read-only`, detached review checkouts; `git status --short` empty after each round.

# be CODE r1 (reviewed 3d6c44fe6)
## Slice b1
Verdict: APPROVED  
Summary: [Certain] Tidak ditemukan cacat pada perubahan slice yang ditinjau. Helper batch dan pemeriksaan loop sesuai tugas T8; batas review ini hanya tiga file yang diminta.

Findings:
- Tidak ada.

## Slice b2
Verdict: APPROVED  
Summary: [Certain] Review atas lima berkas slice dan tes terkait tidak menemukan cacat dalam implementasi S9a yang diperiksa. Guard keanggotaan Prodev dijalankan setelah item dikunci; import preview memberi kesalahan per baris, sementara eksekusi memeriksa ulang di bawah lock.

Findings:
- Tidak ada.

## Slice b3
Verdict: REVISE  
Summary: [Certain] Ada satu celah race yang melewati larangan mengubah Forecast Group milik Prodev. Pemeriksaan import dan konteks utama kode sudah ditinjau; tes tidak dijalankan sesuai instruksi.

Findings:
- id: F1
  severity: high
  rule: D12, D14
  path: apps/api/src/modules/application/forecast/settings/settings.service.ts:468
  evidence: `assertGroupNotInOpenProdev` memakai `FOR SHARE` pada baris Projection, tetapi `loadMemberRows` baru mengunci baris item pada baris 609–613. Alur: transaksi Settings memeriksa group saat Projection masih `OPEN`; transaksi finish lalu mengubah status menjadi `FINISHED` dan commit; Settings kemudian mengunci item, membaca keanggotaan `OPEN` yang kini kosong, lalu menulis perubahan group/role. Tidak ada lock group yang menyerialkan kedua jalur.
  fix: Kunci dan periksa Projection serta Forecast Group dengan urutan yang sama seperti jalur finish/edit sebelum validasi dan penulisan Settings. Tambahkan tes race deterministik yang menahan lock finish dan membuktikan Settings tidak dapat mengubah group/role melewati batas finish.

## Slice b4
Verdict: APPROVED  
Summary: [Certain] Saya tidak menemukan temuan pada berkas S9a yang ditinjau. Filter anggota lama dan item Trash, aturan kelayakan grup, paginasi, lookup komponen, serta izin route selaras dengan dokumen modul dan tugas T9.

Findings:
- none

## Slice b5
Verdict: REVISE  
Summary: [Certain] Temuan medium: penghapusan Projection tidak mengikuti BR20 dan dapat menimbulkan deadlock dengan perubahan status item. Route memiliki pemeriksaan izin dan validasi; daftar, detail, serta pembacaan anggota menyaring baris lama.

Findings:
- id: F1
  severity: medium
  rule: D14, BR20
  path: apps/api/src/modules/application/prodev/projection/projection.service.ts:777
  evidence: `destroy` mengunci Projection, Forecast Group, lalu item dan konversinya di baris 778–785, tetapi tidak mengambil `PRODUCTION_RECIPE_GRAPH`. Pengubah status item mengambil kunci item sebelum membaca keanggotaan Prodev. Jika penghapusan memegang kunci Projection sementara perubahan status memegang kunci item, lalu perubahan status menunggu Projection, penghapusan dapat menunggu item yang sama: siklus deadlock. Tes lock mencakup `update`, recipe save, dan status edit, tetapi tidak mencakup `destroy`.
  fix: Ambil `PRODUCTION_RECIPE_GRAPH` sebelum kunci Projection dalam transaksi penghapusan, lalu tambahkan tes race penghapusan Projection terhadap edit status anggota.

## Slice b6
Verdict: REVISE  
Summary: **[Certain]** Ada dua masalah pada kode yang ditinjau: baris koreksi ditambahkan dua kali ke batch, dan komponen yang dikeluarkan oleh filter Recommendation masih dapat menerima Work Order. `forecast.service.ts` dan `finish.service.ts` sudah dibuka; cakupan belum lengkap karena seluruh file slice dan tes terkait belum sempat diperiksa.

Findings:
- id: F1
  severity: high
  rule: D13
  path: apps/api/src/modules/application/prodev/recommendation/recommendation.service.ts:244
  evidence: Dalam loop koreksi, baris yang sama ditambahkan dua kali: `(current === 0 ? toCreate : toUpdate).push(row);` muncul dua kali berurutan. Koreksi baru mengirim duplikat `item_id` ke `createMany`, yang dapat melanggar unique constraint; koreksi lama mengirim duplikat ke `UPDATE ... FROM unnest`, sehingga jumlah baris yang diperbarui dapat berbeda dari `toUpdate.length` dan menghasilkan konflik.
  fix: Hapus salah satu pemanggilan `push(row)` agar setiap koreksi hanya masuk batch sekali.
- id: F2
  severity: medium
  rule: S10
  path: apps/api/src/modules/application/prodev/recommendation/recommendation.service.ts:37
  evidence: Daftar komponen mengecualikan SKU melalui `PLANNED_COMPONENT_SQL`, tetapi koreksi memakai validasi tersendiri. Work Order harus diperiksa karena rutenya menerima `item_id` dari request dan rencana T11 mengharuskan penolakan item yang bukan planned component. Jika Work Order tidak menerapkan filter yang sama, item excluded bisa dibuatkan Work Order meski tidak tampil di Recommendation.
  fix: Verifikasi validasi item pada service Work Order; terapkan filter komponen yang sama dan tambahkan kasus uji untuk SKU excluded bila belum ada.

## Slice b7
Verdict: REVISE  
Summary: [Certain] Ada celah balapan pada sign-off PRODEV: pemeriksaan bahwa Projection masih memakai item dilakukan di luar transaksi dan lock sign-off. Pemeriksaan wajib pada T7–T16 lain yang diminta tidak menunjukkan temuan tambahan pada tiga file slice ini.

Findings:
- id: F1
  severity: medium
  rule: D12, D14, S9a BR1
  path: apps/api/src/modules/application/prodev/sign-off/sign-off.service.ts:28
  evidence: `sign`, `revoke`, dan dua operasi approver memanggil `assertProjectionExists` sebelum memanggil helper sign-off. Jika anggota item terakhir dihapus atau dipindahkan setelah pemeriksaan itu, helper masih dapat membaca atau mengubah sign-off Projection lama. Pemeriksaan tersebut tidak memakai transaksi maupun lock yang sama dengan operasi sign-off.
  fix: Lakukan pemeriksaan anggota item di dalam transaksi sign-off, setelah memperoleh lock unit dan sebelum membaca atau mengubah sign-off. Pastikan penghapusan atau pemindahan anggota terserialisasi dengan pemeriksaan tersebut.

## Slice b8
Verdict: REVISE  
Summary: [Certain] Ada satu cacat perhitungan yang membuat indikator `need_buy` mengabaikan penyesuaian suplai Prodev. [Certain] Karena itu, item RM bisa ditandai perlu dibeli meski rekomendasi sudah menghitung suplai tersebut.

Findings:
- id: F1
  severity: medium
  rule: D09, D13
  path: apps/api/src/modules/application/forecast/rm/internal/rm-planning.read.shared.ts:134
  evidence: `applyRmPlanning` menghitung `calc` dengan `covering` yang memasukkan `prodev.adjustment` (baris 96–97), tetapi cabang `RM_ENGINE` menetapkan `need_buy` dengan membandingkan kebutuhan kumulatif hanya terhadap `stock - totalSafety` (baris 134). Pada item dengan kebutuhan kumulatif 100, stok 0, dan suplai Prodev selesai 100, rekomendasi memakai suplai 100 tetapi `need_buy` tetap `true`.
  fix: Gunakan ambang suplai yang sama seperti perhitungan planning, termasuk Open PO dan penyesuaian Prodev, saat menetapkan `need_buy`; tambahkan kasus RM_ENGINE yang memverifikasi perilaku tersebut.

## Slice b9
Verdict: APPROVED  
Summary: [Certain] Slice S9a memenuhi cakupan T14 yang ditinjau. Reader kandidat dan label PO menyertakan Work Order Prodev berbasis item, sementara baris lama berbasis `rm_id` tetap tersaring.

Findings:
- Tidak ada.

## Dispositions
| Slice | Finding | Disposition |
|---|---|---|
| b1 | – | APPROVED (retry after an OpenAI "prompt flagged" error on the first run) |
| b2, b4, b9 | – | APPROVED |
| b3 | F1 (high) | rejected — `assertGroupNotInOpenProdev` (settings.service.ts:468-475) throws 409 when the Projection of the group is OPEN, so no Settings write passes while it is OPEN; after a finish the members are ACTIVE and BR14 allows the Settings write. The member guard (loadMemberRows) now locks the items first (3d6c44fe6). No state is written that BR14 forbids |
| b5 | F1 (medium) | rejected — the status writer takes only item locks: `findOpenProdevMembers` is a plain SELECT with no Projection lock (`apps/api/src/lib/recipe-write.ts:69-74`), so destroy (Projection → Group → items, projection.service.ts:778-785) and a status edit (items) cannot wait in a cycle; destroy writes no recipe, so it needs no PRODUCTION_RECIPE_GRAPH lock |
| b6 | F1 (high) | rejected — the push runs once per row (`recommendation.service.ts:240`); there is no duplicate line |
| b6 | F2 (medium) | rejected — the Work Order upsert applies the same `PLANNED_COMPONENT_SQL` (`work-order.service.ts:107`) |
| b7 | F1 (medium) | rejected — an item Projection cannot become an old one: no writer sets a member `item_id` to NULL and the owner CHECK refuses a member without a key (migration 20261216150000); `assertProjectionExists` answers for the Projection kind, which never changes |
| b8 | F1 (medium) | rejected — out of S9 scope: the RM_ENGINE `need_buy` (rm-planning.read.shared.ts:134) compares the need with `stock - totalSafety` and ignores Open PO too (S3b design); the Prodev supply follows the same rule as Open PO |

# be CODE r2 (same SHA 3d6c44fe6)
## Slice b3
Verdict: APPROVED  
Summary: **[Certain]** Penolakan temuan b3 didukung oleh kode: Settings menolak grup dari Projection yang masih `OPEN`, dan finish menyerialkan perubahan melalui lock Projection. Setelah finish, perubahan Settings yang diizinkan BR14 dapat berjalan.

Findings:
- Tidak ada.

## Slice b5
Verdict: APPROVED  
Summary: [Certain] Penolakan temuan b5 didukung kode: pengubah status mengunci item, lalu membaca keanggotaan Prodev tanpa mengambil lock pada Projection. Karena itu, siklus lock yang dilaporkan tidak terbentuk pada alur tersebut. Penghapusan juga tidak menulis recipe, jadi temuan tentang `PRODUCTION_RECIPE_GRAPH` tidak terbukti.

Findings:
- Tidak ada.

## Slice b6
Verdict: APPROVED  
Summary: [Certain] Kedua penolakan b6 didukung kode pada commit yang ditinjau. Koreksi hanya menambahkan setiap baris sekali, dan Work Order menerapkan `PLANNED_COMPONENT_SQL` saat memvalidasi item.

Findings:
- Tidak ada.

## Slice b7
Verdict: REVISE  
Summary: [Certain] Penolakan b7 tidak membantah temuan: `item_id` tidak perlu diubah menjadi NULL agar pemeriksaan keanggotaan menjadi salah. Penghapusan anggota terakhir menghapus baris tersebut, sementara pemeriksaan sign-off dan transaksi sign-off tidak diserialisasi dengan edit Projection.

Findings:
- id: F1
  severity: medium
  rule: D12, D14, S9a BR1
  path: apps/api/src/modules/application/prodev/sign-off/sign-off.service.ts:15
  evidence: Projection dengan anggota item dapat kehilangan anggota terakhir: `updateInTransaction` menghapus baris anggota di `projection.service.ts:715`. Jika `assertProjectionExists` di baris 29 lolos sebelum penghapusan commit, `signOff` lalu mengambil unit lock dan memproses Projection tanpa memeriksa ulang anggota di dalam transaksi. Input: sign untuk Projection yang masih punya satu anggota, bersamaan dengan edit yang menghapus anggota terakhir → sign-off dapat dibuat setelah Projection menjadi “old” menurut BR1/AC28.
  fix: Validasi keberadaan anggota item di dalam transaksi sign-off setelah lock yang menyerialisasi perubahan anggota; gunakan urutan lock yang sama dengan edit Projection.

## Slice b8
Verdict: APPROVED  
Summary: [Certain] Penolakan b8 benar. Bukti aturan dan kode menunjukkan `need_buy` pada mode `RM_ENGINE` memang membandingkan kebutuhan kumulatif dengan stok bersih saja; dampak terhadap Open PO sudah ada sebelum S9a, sehingga temuan itu bukan cacat dalam delta S9a.

Findings:
- Tidak ada.

## Dispositions
| b7 | F1 (medium) | rejected — an edit cannot remove the last member: the request schema requires members `.min(1)` (packages/shared/src/prodev/projection.schema.ts:65-67), and every member of the body is an item member (a new SKU or an item_id), so after any edit the Projection keeps at least one item member; the delete path removes the Projection itself (and its sign-off rows go with it). |

## Round 3 (b7 rejection check)
Verdict: APPROVED
Summary: [Certain] Penolakan b7 didukung oleh kode. Skema edit mewajibkan setidaknya satu anggota, dan setiap anggota yang dikirim adalah anggota item; karena itu edit tidak dapat membuat Projection menjadi “old” menurut BR1.

Findings:
- Tidak ada.

