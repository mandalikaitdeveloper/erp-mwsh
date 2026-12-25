# CODE review r3 — Recommendation approval, track fe-purchase

- Reviewed commit: 28ef3237ca (delta 2be1db0e49..28ef3237ca, apps only, branch feature/recommendation-approval-v3-fe-purchase)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 2 parallel slices, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_b7cabefe563f
- Verdict: REVISE (P1: 1 high, 2 medium, 3 low; P2: 5 medium, 2 low). The loop did not converge; the user chose to simplify the recovery paths
- Round: 3
- Review checkout: detached scratch checkout at 28ef3237ca; `git status --short` empty before and after

## Slice P1

Verdict: REVISE
Summary: [Certain] Pengiriman ulang DELETE tetap memakai slug asal, tetapi konfirmasi awal masih bisa mengambil slug PO lain setelah validasi. Kirim Ulang Tambah ke PO belum memeriksa penolakan akses supplier saat permintaan benar-benar dikirim. Observer dialog Hapus Draf juga dapat menggagalkan pembacaan ulang detail PO.

Findings:
- id: P1-R3-F1
  severity: high
  rule: FS12, DS-M07
  path: apps/web/src/features/purchase/po/use.po-delete-draft.ts:133
  evidence: `po-delete-draft-dialog.tsx:86–95` membentuk body dari draf A setelah validasi asinkron. Jika rute sudah berpindah ke B, `start()` mengambil `currentSlug.current` dan mengirim body A ke B. Server dapat menghapus B jika versi cocok dan izin mengizinkan.
  fix: Teruskan slug yang dikonfirmasi bersama body. Tolak konfirmasi yang selesai setelah halaman berpindah ke slug lain.

- id: P1-R3-F2
  severity: medium
  rule: FS01, FS12, R37
  path: apps/web/src/features/purchase/po/candidates/components/add-to-po-outcome.tsx:55
  evidence: Izin dan 403 supplier hanya menentukan tampilan tombol. Jika Kirim Ulang menunggu koneksi dan GET supplier menjawab 403 sebelum POST berangkat, `use.candidates.ts:114–116` tetap menjalankan POST. Guard bersama memeriksa identitas dan slot. Endpoint POST hanya mensyaratkan izin tulis.
  fix: Periksa izin baca, izin tulis, dan 403 supplier tepat sebelum pengiriman. Pertahankan percobaan dan tampilkan alasan jika akses ditolak.

- id: P1-R3-F3
  severity: medium
  rule: FD05
  path: apps/web/src/features/purchase/po/components/po-delete-draft-dialog.tsx:47
  evidence: Observer dialog memasang `skipToken` pada query key detail yang juga aktif di halaman. TanStack Query 5.104.0 menyalin opsi observer ke query bersama. Jika opsi dialog yang terakhir terpasang, `invalidateQueries` dapat gagal dengan `Missing queryFn` tanpa mengirim GET detail.
  fix: Gunakan opsi `poQueries.detail(po.slug)` dengan `enabled: false` untuk observer dialog. Pertahankan fungsi baca yang dipakai query bersama.

- id: P1-R3-F4
  severity: low
  rule: FS12, DS-M07
  path: apps/web/src/features/purchase/po/candidates/components/add-to-po-outcome.tsx:104
  evidence: Jika Kirim Ulang dari tab lain mendapat penolakan yang memastikan hasil, panel masih berjudul “Status Tambah ke PO belum pasti”. Hanya sheet Kandidat WO yang memanggil `acknowledge` di `rm-supplier-compare-dialog.tsx:227–235`, sehingga hasil baru diselesaikan ketika pengguna kembali.
  fix: Tampilkan penolakan final dan bebaskan slot di komponen pemilik percobaan yang tetap terpasang.

- id: P1-R3-F5
  severity: low
  rule: FS12, DS-M07
  path: apps/web/src/features/purchase/po/candidates/use.candidates.ts:104
  evidence: Deteksi kegagalan hanya membaca status `error` pada query Kandidat dan PO yang masih aktif. Pembacaan yang tertunda karena offline dan kegagalan pembacaan Rekomendasi dapat melewati peringatan. Aksi “Muat Ulang” juga hanya memeriksa target Kandidat dan PO.
  fix: Laporkan hasil pembacaan ulang untuk seluruh target yang relevan, termasuk yang tertunda. Gunakan target yang sama saat pengguna memilih “Muat Ulang”.

- id: P1-R3-F6
  severity: low
  rule: FS12, DS-M07
  path: apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx:323
  evidence: Saat percobaan WO A masih dipegang halaman, sheet WO B memblokir tombol tambah. Kolom Qty dan kurs WO B masih dapat diedit karena `addUncertain` hanya berlaku pada baris asal.
  fix: Jadikan Qty dan kurs baca-saja selama slot bersama terisi. Tampilkan nilai percobaan tersimpan pada baris asal.

Round 1 status:
P1-R2-F1: fixed. `components/index.tsx:165–167` menempatkan pemulihan di halaman. Tes statis mencakup baris hilang, pembacaan 403, dan perpindahan kategori.  
P1-R2-F2: partly fixed. `use.candidates.ts:159–167` menyembunyikan Kirim Ulang setelah 403 terlihat. Pemeriksaan saat kirim masih kurang, sesuai P1-R3-F2.  
P1-R2-F3: partly fixed. `use.po-delete-draft.ts:91,146–155` mengikat pengiriman ulang ke slug asal. Konfirmasi awal masih memiliki celah pada P1-R3-F1.  
P1-R2-F4: fixed. `bulk-approve-dialog.tsx:40–47,116–123` menonaktifkan pemicu dan konfirmasi saat act-as, termasuk pada kedua pemanggil Forecast.  
P1-R2-F5: fixed. `rm-supplier-compare-dialog.tsx:144–146,322–324,351–360` memakai Qty dan kurs percobaan dalam mode baca-saja serta meminta konfirmasi sebelum sheet ditutup.  
P1-R2-F6: partly fixed. `add-to-po-outcome.tsx:94–101` menampilkan “Muat Ulang” untuk kegagalan yang terdeteksi. Cakupan pembacaan masih kurang, sesuai P1-R3-F5.  
P1-R2-F7: fixed. `candidates-card.tsx:71–73` memakai ringkasan pada daftar campuran. `table/columns.tsx:199` membatasi petunjuk pada baris draf legacy.

Coverage: Delta P1 untuk `28ef3237ca`, tujuh temuan ronde 2, pemanggil Forecast, penggunaan hook bersama, dan reset cache Kandidat sebagai konteks. Berkas delta tidak memuat hunk untuk `auth.cross-tab.ts` maupun `use-command-outcome.ts`.

Limitations: Review statis. Identitas checkout tidak diverifikasi secara independen. Git, tes, gate, dan browser tidak dijalankan.

## Slice P2

Verdict: REVISE
Summary: [Certain] Delta P2 mengikat replay DELETE ke slug asal dan mempertahankan pemulihan Tambah ke PO saat baris hilang. Konfirmasi hapus masih dapat memakai versi yang belum ditinjau, dan beberapa jalur pemulihan masih salah menangani hasil atau akses.

Findings:
- id: P2-R3-F1  
  severity: medium  
  rule: FS12, DS-M07  
  path: apps/web/src/features/purchase/po/use.po-delete-draft.ts:110  
  evidence: Setiap 404 dengan body mengakhiri replay sebagai `gone`. Handler rute umum juga mengembalikan 404 `NOT_FOUND` dengan body saat endpoint tidak tersedia, meski PO masih ada (`apps/api/src/app.ts:159`).  
  fix: Selesaikan replay hanya dengan respons domain yang membuktikan hasil DELETE. Pertahankan percobaan untuk 404 rute umum dan 400, 409, atau 422 yang tidak membuktikan hasil.

- id: P2-R3-F2  
  severity: medium  
  rule: FD05, DS-M07  
  path: apps/web/src/features/purchase/po/components/po-delete-draft-dialog.tsx:90  
  evidence: Buka dialog pada versi 3, lalu biarkan refetch versi 5 selesai sebelum klik pertama. `shown` sudah versi 5, sehingga pemeriksaan lolos dan DELETE langsung memakai versi 5 tanpa meminta konfirmasi baru.  
  fix: Simpan detail saat dialog dibuka. Jika versinya berubah, tampilkan perubahan dan minta konfirmasi ulang sebelum mengirim DELETE.

- id: P2-R3-F3  
  severity: medium  
  rule: FS12  
  path: apps/web/src/features/purchase/po/use.po-delete-draft.ts:169  
  evidence: Mulai Periksa Data untuk A, pindah ke B, lalu konfirmasi hapus B. Jika GET A selesai setelah B mengambil slot, nilai `mine` dari sebelum `await` masih benar dan hasil A dapat menghapus percobaan B. Jika jawaban DELETE B hilang, pemulihan B tidak tampil.  
  fix: Terapkan hasil pemeriksaan hanya jika slot masih memegang percobaan yang diperiksa. Ikat juga pesan dan status pemeriksaan ke percobaan itu.

- id: P2-R3-F4  
  severity: medium  
  rule: FS12, DS-M07  
  path: apps/web/src/features/purchase/po/candidates/components/add-to-po-outcome.tsx:104  
  evidence: Pindah ke tab Daftar PO saat POST berjalan, lalu terima penolakan pasti. Halaman menyimpan percobaan berstatus `failure`, tetapi hanya sheet yang memanggil `acknowledge`. Halaman tidak menampilkan hasil dan slot tetap memblokir Tambah ke PO sampai kartu dipasang kembali atau halaman ditinggalkan.  
  fix: Tangani penolakan pasti dan lepaskan slot dari halaman saat sheet asal sudah lepas.

- id: P2-R3-F5  
  severity: medium  
  rule: R37, FS01  
  path: apps/web/src/features/purchase/po/candidates/use.candidates.ts:165  
  evidence: GET supplier yang menjawab 403 memblokir replay. Jika Periksa Data berikutnya menjawab 503, error terbaru menggantikan 403 dan Kirim Ulang aktif kembali selama key lokal masih tercatat. Endpoint POST hanya mensyaratkan key tulis.  
  fix: Pertahankan penolakan baca sampai GET supplier berhasil atau sesi berganti. Periksa kembali akses saat replay dikirim.

- id: P2-R3-F6  
  severity: low  
  rule: DS-M07, FQ08  
  path: apps/web/src/features/purchase/po/candidates/use.candidates.ts:109  
  evidence: Peringatan muncul untuk query aktif Kandidat atau PO yang berstatus `error`. Refetch yang tertunda karena offline dapat tetap berstatus `success` dengan data lama, sehingga peringatan tidak muncul.  
  fix: Gunakan hasil refetch dari lapisan outcome agar refetch tertunda juga dihitung sebagai data yang belum segar.

- id: P2-R3-F7  
  severity: low  
  rule: FF02  
  path: apps/web/src/features/purchase/po/delete-draft-form.schema.ts:12  
  evidence: Alasan terisi divalidasi oleh field kontrak bersama, tetapi skema form kini dibangun dari `z.object` baru. Batas `maxLength={500}` juga masih ditetapkan di dialog.  
  fix: Turunkan skema form dari skema request bersama dan gunakan satu sumber untuk batas panjang alasan.

Round 1 status:  
P2-R2-F1: fixed — replay memakai `attempt.slug` dan diblokir pada detail slug lain. Balapan Periksa Data tercatat di P2-R3-F3.  
P2-R2-F2: partly fixed — respons tanpa body mempertahankan percobaan. Body generik masih dapat dianggap bukti penghapusan.  
P2-R2-F3: partly fixed — cache yang mendahului render memicu konfirmasi ulang. Perubahan yang sudah dirender sebelum klik masih lolos.  
P2-R2-F4: fixed — `po-delete-draft-outcome.tsx:43` menjalankan `onDeleted()` setelah replay berhasil.  
P2-R2-F5: fixed — `AddToPoProvider` mempertahankan key, payload, dan panel pemulihan saat baris atau sheet hilang.  
P2-R2-F6: partly fixed — kedua kontrol replay memeriksa key baca, key tulis, dan 403 terbaru. Error berikutnya dapat menghapus penolakan baca.  
P2-R2-F7: fixed — `po-delete-draft-dialog.tsx:127` memakai `ConfirmDialog` varian `destructive`.  
P2-R2-F8: partly fixed — field kontrak memvalidasi alasan terisi. Derivasi skema form dan batas input masih terpisah.  
P2-R2-F9: partly fixed — kegagalan baca yang terdeteksi menampilkan Muat Ulang. Refetch yang tertunda masih luput.  
P2-R2-F10: fixed — `rm-supplier-compare-dialog.tsx:322` menampilkan Qty tersimpan dalam mode baca saja. Baris 351 menampilkan kurs dari payload percobaan.

Coverage: Delta P2, sepuluh temuan ronde 2, pemanggil hook outcome dan hapus, serta pemanggil persetujuan massal di Purchase dan Forecast. Implementasi hook outcome bersama berada di luar delta. Reset cache Kandidat dan approvers diperiksa pada sumber `auth.cross-tab.ts`, yang tidak muncul dalam diff ronde 3.

Limitations: Review statis atas diff dan sumber lokal. SHA checkout dan perilaku runtime tidak diverifikasi. Git, tes, gate, dan browser tidak dijalankan.

## Dispositions (orchestrator, ARC) — user decision 2026-12-25: "Sederhanakan pemulihan"

The loop did not converge (r1 1 high and 10 medium, r2 1 high and 6 medium, r3 1 high and 7 medium), and every finding sat in the custom recovery paths of Hapus Draf and Tambah ke PO. The user chose to simplify. Direction for the fix owner:

1. Both dialogs use the standard primitive only, exactly as the DS-M07 reference does (the tracking shipment sheet, FS12): `use-command-outcome` inside the dialog or sheet, with the read-only fields, the warning Alert "Status penyimpanan belum pasti", "Periksa Data", "Kirim Ulang", and the close confirmation "Tutup tanpa memastikan status?". The attempt lives as long as its dialog. Remove the page-level providers and the extra state machines (`AddToPoProvider`, the page-level delete flow, the recovery strips outside the dialog).
2. The slug, the version, and the reason (delete) and the payload and idempotency key (Tambah ke PO) are captured once at the confirmation and are the only source of every send and resend (this closes P1-R3-F1, P2-R3-F2, P2-R3-F3).
3. "Kirim Ulang" checks the current read and write access right before the send and blocks with the access reason (P1-R3-F2, P2-R3-F5).
4. Classify every outcome with `classifyMutationOutcome`; only a documented domain answer ends the uncertain state (a route-level 404 does not) (P2-R3-F1).
5. The dialog observer uses `poQueries.detail(slug)` with `enabled: false`, never `skipToken` on the shared key (P1-R3-F3).
6. When the user closes the dialog through the confirmation, the attempt ends; the server keeps the data safe (409 on a stale version, the idempotency key on a replay). Findings that ask for a recovery outside the dialog lifetime (P1-R3-F4, P2-R3-F4, P1-R3-F5, P2-R3-F6, P1-R3-F6) are closed by this direction: no page-level recovery is kept.
7. P2-R3-F7 (low): derive the form schema from the shared request schema; one source for the 500 limit.

Every r1 and r2 behavior that this direction keeps stays tested; the tests of the removed page-level paths are removed with them. Next: one review round on the simplified code.
