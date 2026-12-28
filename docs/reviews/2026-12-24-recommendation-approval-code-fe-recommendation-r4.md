# CODE review r4 — Recommendation approval, track fe-recommendation

- Reviewed commit: 263848cebe (delta 950da213be..263848cebe)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_2af514b47ad7
- Verdict: REVISE (2 medium, 3 low; no high)
- Round: 4
- Review checkout: detached scratch checkout at 263848cebe; `git status --short` empty before and after

## Slice R4

Verdict: REVISE
Summary: [Certain] Dua temuan medium masih terbuka. Sheet dapat kembali memakai data pilihan lama, dan Coba Lagi dapat memuat periode yang berbeda dari periode yang gagal dimuat.

Findings:
- id: R4-F1
  severity: medium
  rule: BR8, BR13, FD05
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:158
  evidence: Pilih unit di Siap, lalu muat ulang hingga unit pindah ke Belum Siap. Membuka Belum Siap memakai baris terbaru dan menghapus `verdict`, tetapi `entry.row` masih menyimpan baris lama. Pindah ke Kosong. Fallback di baris 170 mengaktifkan kembali Setujui dan membuat Tolak memakai fingerprint lama.
  fix: Simpan baris terbaru dan waktu baca per unit terpilih. Gunakan data itu lintas tab dan abaikan cache yang lebih lama.
- id: R4-F2
  severity: medium
  rule: FS12, FD05
  path: apps/web/src/features/forecast/recommendation/components/recommendation-unit-panel.tsx:159
  evidence: Setelah simpan Januari berhasil dan muat ulang gagal, buka lalu batalkan dialog Februari. `openAction` menimpa `originUnit` di baris 162. Coba Lagi kemudian memuat Februari dan dapat menghapus peringatan Januari.
  fix: Simpan unit yang gagal dimuat bersama peringatannya. Hapus peringatan unit itu setelah pembacaannya berhasil.
- id: R4-F3
  severity: low
  rule: FQ02
  path: apps/web/src/test/forecast/recommendation/recommendation-sheet.test.tsx:867
  evidence: Dialog tetap terpasang selama Coba Lagi, sehingga `findByRole` dapat selesai sebelum pembacaan pulih. Pemeriksaan langsung di baris 869 dapat berjalan saat pesan masih menunjukkan kegagalan atau proses pemuatan. Tes lama di baris 609–614 memiliki asumsi yang sama.
  fix: Tunggu pesan “Perbarui pratinjau dulu” di kedua tes, lalu periksa bahwa Setujui tetap nonaktif.
- id: R4-F4
  severity: low
  rule: FQ02
  path: apps/web/src/test/forecast/recommendation/recommendation-sheet.test.tsx:909
  evidence: Tes memeriksa parameter dari `data-search` pada elemen `a` buatan mock. Tes memasang Sheet sendiri, sehingga perpindahan dari grup dan periode awal pada rute Forecast RM belum diuji.
  fix: Pasang Sheet pada rute Forecast RM dengan router dalam memori. Klik Buka, lalu periksa perubahan parameter rute dan penutupan Sheet.
- id: R4-F5
  severity: low
  rule: FQ02
  path: apps/web/src/test/forecast/recommendation/recommendation-sheet.test.tsx:874
  evidence: Tes memeriksa Kirim Ulang dan hasil replay campuran. Pemblokiran pengiriman baru saat daftar gagal dimuat disebut dalam nama tes, tetapi belum diperiksa.
  fix: Picu kegagalan pembacaan sebelum pengiriman pertama. Periksa bahwa Setujui nonaktif dan panggilan approve tetap nol.

Round 1 status:
- S1-R3-F1: fixed. `recommendation-sheet-dialogs.tsx:66–94` mempertahankan dialog untuk Hasil. `recommendation-approve-dialog.tsx:181–187` memblokir pengiriman baru saat pembacaan gagal.
- S1-R3-F2: fixed. `use.recommendation-slots.ts:34–41` memisahkan slot per unit. Tes di `recommendation-signed-dialogs.test.tsx:875` memeriksa aksi periode keempat.
- S1-R3-F3: partly fixed. `recommendation-unit-panel.tsx:144–148` mempertahankan target setelah dialog ditutup. Membuka dialog lain masih mengganti target itu, seperti pada R4-F2.
- S1-R3-F4: fixed. `recommendation-approve-dialog.tsx:325–326` menampilkan pengelompokan payload sebagai teks saat radio hilang.
- S1-R3-F5: fixed. `prodev/components/recommendation/index.tsx:43–47` mengosongkan pilihan setiap kali periode URL berubah.
- S2-R3-F1: partly fixed. `recommendation-sheet.tsx:155–175` mempertahankan status belum terverifikasi lintas tab dan memakai baris Belum Siap saat tampil. Tab berikutnya masih dapat memulihkan snapshot lama, seperti pada R4-F1.
- S2-R3-F2: fixed. `recommendation-sheet-dialogs.tsx:66–94` mempertahankan dialog setelah pembacaan ulang gagal. `recommendation-approve-dialog.tsx:116–121` menjaga cakupan pratinjau terakhir.
- S2-R3-F3: fixed. `recommendation-sheet.tsx:155–178` menghitung peringatan hanya dari pilihan aktif. Jumlah menjadi nol ketika pilihan dikosongkan di baris 263.
- S2-R3-F4: partly fixed. `recommendation-sheet.test.tsx:919–924` memeriksa parameter tujuan RM dan penutupan Sheet. Navigasi pada rute yang sama belum diuji.
- S2-R3-F5: fixed. `rm/components/index.test.tsx:497–517` memicu 409 dari aksi dialog dan memeriksa penutupan setelah pembacaan ulang. `recommendation-ui-sweep.test.tsx:210` memasang renderer dialog produksi.

Coverage: Seluruh delta ronde 4 yang diberikan untuk `263848cebe`, 10 temuan ronde 3, dan regresi langsung pada jalur yang berubah.  
Limitations: Review statis dalam sandbox baca-saja. Commit dinilai dari delta yang diberikan. Git, tes, gate, dan browser tidak dijalankan.

## Dispositions (orchestrator, ARC)

All findings are accepted with the fix line of each finding as the direction, inside the decisions of round 1.

- R4-F1 (medium): accepted. When a reload moves a selected unit to another tab, replace the stored row of the selection with the newest row (or drop the selection); no tab falls back to a stale `entry.row`. Test the Siap → Belum Siap → Kosong path.
- R4-F2 (medium): accepted. The refresh warning keeps its own origin unit; opening or cancelling another dialog never overwrites it; "Coba Lagi" reloads the origin unit only.
- R4-F3 to R4-F5 (low): accepted as their fix lines say.
