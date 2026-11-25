# CODE review r6 — mutation-outcome-states (final narrow round on the r5 fixes)

- scope: fix-only (narrow), final round; AB5 and AB6 out of scope by the user's decision
- Reviewed SHA: 901326d00 (delta e63654426..901326d00, 13 files, 2 slices)
- Reviewer: Codex CLI 0.172.0, model `gpt-6.2-sol`, effort `xhigh`, `codex exec -s read-only` (user override of the family rule)
- Verdict: REVISE in both slices; no high finding

## Slice a reply

Verdict: REVISE  
Summary: [Certain] Refresh yang dibatalkan masih bisa dilaporkan berhasil atau menunggu fetch pengganti yang sedang offline. Slot penolakan juga masih bisa terkunci ketika sheet pengiriman lain gagal dimuat. Temuan medium ini memerlukan keputusan pengguna sesuai aturan ronde final.

Round 5 status: R5-M1 → partly fixed  
R5-M2 → fixed  
R5-M3 → fixed  
R5-M4 → partly fixed  
R5-M5 → fixed  
R5-L1 → fixed  
R5-L2 → fixed

Findings:

- id: a-F1  
  severity: medium  
  rule: BR9, BR13  
  path: apps/web/src/lib/query-refresh.ts:17  
  evidence: [Certain] Mulai refresh, tulis cache dengan `setQueryData`, lalu batalkan dengan `cancelQueries`. TanStack Query menyimpan state hasil tulis manual sebagai state pemulihan, termasuk `fetchMeta` milik refresh dan `dataUpdateCount` yang naik. Pembatalan memulihkan state itu dengan status `idle`, lalu `query.fetch()` mengembalikan data cache. Semua kondisi di baris 18–21 dapat lulus meski request dibatalkan. (`query-core/src/query.ts:730–735,783–790,848–861`)  
  fix: Tangkap promise retryer yang dimulai oleh pemanggilan ini dan hitung sukses hanya setelah fetch tersebut menulis hasilnya ke cache. Uji pembatalan setelah `setQueryData`.

- id: a-F2  
  severity: medium  
  rule: BR9, BR13  
  path: apps/web/src/lib/query-refresh.ts:26  
  evidence: [Certain] Mulai refresh dengan data cache, ubah koneksi menjadi offline, lalu panggil `refetchQueries` untuk target yang sama. TanStack Query membatalkan fetch awal secara `silent`, lalu promise awal mengikuti fetch pengganti yang `paused`. Pemeriksaan di baris 26 hanya berjalan saat fetch awal dimulai. Hasil refresh tertahan sampai koneksi kembali. (`query-core/src/query.ts:601–608,779–782`)  
  fix: Selesaikan target sebagai gagal segera saat retryer awal dibatalkan. Uji penggantian dengan fetch yang masih `paused`.

- id: a-F3  
  severity: medium  
  rule: BR11, BR15  
  path: apps/web/src/features/purchase/tracking/components/tracking-shipment-sheet.tsx:36  
  evidence: [Certain] Mulai POST pengiriman baru, lalu pulihkan akses PO setelah terminal read menutup sheet. Buka pengiriman lain lewat `Lihat` dan biarkan GET pengiriman itu gagal dengan 500 tanpa cache. Saat POST ditolak 422, cabang galat hanya menyediakan `Coba lagi` karena targetnya berbeda. `tracking-detail.tsx:102` menyembunyikan `Buka Form` selama editor lain terbuka, sehingga penolakan tetap tidak bisa diakui jika GET terus gagal.  
  fix: Sediakan `Tutup` pada galat pemuatan editor lain tanpa melepas slot. Setelah editor ditutup, tampilkan kembali `Buka Form` untuk percobaan yang ditolak.

- id: a-F4  
  severity: low  
  rule: "-"  
  path: apps/web/src/lib/query-refresh.ts:10  
  evidence: [Certain] Komentar `Nothing outlives the call` keliru. TanStack Query menyimpan `fetchMeta` pada objek query setelah sukses. Map per hash memang sudah dihapus. (`query-core/src/query.ts:842–858`)  
  fix: Jelaskan bahwa helper tidak menyimpan entri per hash dan marker berada pada state query.

Coverage: Sembilan berkas slice a, delta ronde 6, disposisi ronde 5, kode pemilik slot, tes regresi terkait dari slice b, dan sumber lokal TanStack Query 5.104.0. Teks fallback dan tombol `Tutup` sesuai keputusan pengguna.

Limitations: Review statis dan baca-saja. SHA serta hasil gate, tes, build, parity, dan security mengacu pada bukti penulis. Git, tes, build, dan browser tidak dijalankan.
## Slice b reply

Verdict: REVISE  
Summary: [Certain] R5-M1 masih sebagian diperbaiki. Refresh awal masih bisa menunggu fetch pengganti yang berhenti saat offline, atau melaporkan data segar setelah fetch sendiri dibatalkan.

Round 5 status:  
R5-M1 → partly fixed  
R5-M2 → fixed  
R5-M3 → fixed  
R5-M4 → fixed  
R5-M5 → fixed  
R5-L1 → fixed  
R5-L2 → fixed

Findings:

- id: b-F1  
  severity: medium  
  rule: BR9, BR13  
  path: apps/web/src/test/lib/query-refresh.test.ts:119  
  evidence: [Certain] Tes menyelesaikan fetch pengganti sebelum memeriksa hasil refresh awal. Jika koneksi putus sebelum `refetchQueries()` mengganti fetch, fetch pengganti berhenti menunggu koneksi. TanStack `query.ts:779–782` membuat promise awal mengikuti penggantinya. `query-refresh.ts:17–26` hanya memeriksa status `paused` saat fetch awal dimulai, sehingga `Periksa Data` tetap dinonaktifkan sampai koneksi pulih.  
  fix: Pantau promise fetch awal dan kembalikan `false` saat fetch itu dibatalkan. Uji bahwa hasil tersebut tersedia ketika fetch pengganti masih offline.

- id: b-F2  
  severity: medium  
  rule: BR9, BR13  
  path: apps/web/src/test/lib/query-refresh.test.ts:103  
  evidence: [Certain] Jalankan `setQueryData()` saat fetch refresh masih berjalan, lalu panggil `cancelQueries()`. TanStack `query.ts:847–861` menyimpan pembaruan manual dengan `fetchMeta` awal dan `dataUpdateCount` yang sudah naik. Pembatalan mengembalikan state itu dengan status `idle` dan menyelesaikan promise dengan data cache. Semua syarat di `query-refresh.ts:18–21` terpenuhi meski fetch awal dibatalkan.  
  fix: Gunakan hasil promise fetch yang benar-benar dimulai oleh refresh. Tambahkan tes yang menulis ke cache, membatalkan fetch, dan memeriksa hasil `false`.

- id: b-F3  
  severity: low  
  rule: FQ07  
  path: apps/web/src/test/hooks/use.command-outcome.test.tsx:694  
  evidence: [Certain] Asersi `later.mock.calls[0]?.[1]` lulus jika retry tidak mengirim request. Dalam kondisi itu nilainya `undefined`, yang berbeda dari kunci pertama.  
  fix: Pastikan `later` dipanggil tepat sekali dengan payload yang sama dan kunci baru yang terisi.

Coverage: Empat delta tes, catatan ronde 5, aturan BR terkait, jalur refresh dan pengakuan penolakan, serta sumber lokal TanStack Query 5.104.0. Tes R5-M4 memeriksa teks yang disetujui, aksi `Tutup`, dan terbukanya kembali aksi `Tambah Pengiriman`. Bukti mutasi penulis menunjukkan tes R5-M5 gagal ketika pembatalan fetch dihapus.

Limitations: Review statis dan hanya baca. SHA `901326d00365785c9353361a28a70234d5222239` dan hasil gate mengacu pada bukti penulis. Git, tes, build, dan browser tidak dijalankan.
## Dispositions (author and user)

Checked at 901326d00. Merged: R6-M1 = a-F1, b-F2; R6-M2 = a-F2, b-F1. The stop rule of the user applies (no round 7):
the medium findings went to the user, who accepted them as risks.

| ID | Findings | Severity | Status | Evidence |
|---|---|---|---|---|
| R6-M1 | a-F1, b-F2 | medium | accepted by the user (2026-11-25) | A manual `setQueryData` during a refresh, then a cancel, can leave a state that `query-refresh.ts:18-21` reads as fresh (`query-core/src/query.ts:847-861`); tracking writes no cache data during a refresh. Backlog B9 |
| R6-M2 | a-F2, b-F1 | medium | accepted by the user (2026-11-25) | A fetch replaced by a paused offline fetch keeps the refresh result pending until online (`query.ts:779-782`); "Periksa Data" stays disabled meanwhile. Backlog B9 |
| R6-M3 | a-F3 | medium | accepted by the user (2026-11-25) | The load error of another shipment's sheet has no close action (`tracking-shipment-sheet.tsx:37-39`); while that read keeps failing, "Buka Form" for a waiting rejection stays hidden until a navigation. Backlog B9 |
| R6-L1 | a-F4 | low | accepted risk | Comment "Nothing outlives the call" at `query-refresh.ts:10` overstates; `fetchMeta` stays on the query |
| R6-L2 | b-F3 | low | accepted risk | `use.command-outcome.test.tsx:694` passes when the retry sends nothing |

Loop result: no high finding open; no medium finding open (three accepted by the user); low findings listed for the PR.
