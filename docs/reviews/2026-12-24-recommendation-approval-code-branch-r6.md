# CODE branch review r6 — Recommendation approval (T85)

- Reviewed commit: e0826dd944 (delta df3ba474db..e0826dd944: the round 5 lows, fix5 `d80b83ccb9`)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Verdict: REVISE (1 medium, 2 low)
- Round: 6
- Review checkout: detached scratch checkout at e0826dd944; `git status --short` empty before and after

## Slice S

Verdict: REVISE
Summary: [Certain] Refresh simpan A yang gagal setelah dialog B dibuka dapat membuat dialog B menampilkan pesan “Tersimpan” sebelum B dikirim. Daftar Sheet memakai status error dan tombol “Coba Lagi” milik query yang tampil.

Findings:
- id: R6-F1
  severity: medium
  rule: DS-M07, FS12
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:288
  evidence: Simpan A berhasil dan dialognya menutup saat refresh masih berjalan. Buka dialog B sebelum refresh A gagal. `openDialog` dan `onClose` mereset `savedStale`, tetapi `lastSave.current` masih menunjuk A. Callback A lolos pemeriksaan dan menampilkan peringatan simpan A di dialog B.
  fix: Kosongkan `lastSave.current` saat membuka atau menutup dialog, termasuk jalur “Buka Dialog”. Tambahkan tes yang menahan refresh A hingga dialog B terbuka.

- id: R6-F2
  severity: low
  rule: FQ08
  path: apps/web/src/test/forecast/recommendation/recommendation-sheet.test.tsx:1362
  evidence: Tes pengganti hanya memeriksa kenaikan jumlah request. Tes lama memeriksa bahwa retry membaca Januari saat Sheet menampilkan Februari. Perilaku lintas bulan masih ada di `recommendation-sheet.tsx:246–264`. Asersi negatif di baris 1404 dan 1477 juga dapat lulus setelah dialog otomatis menutup, sekalipun refresh meminta bulan yang seharusnya dikecualikan.
  fix: Pertahankan kasus lintas bulan di dialog “Hasil” dan periksa kunci query yang dikirim saat retry. Periksa juga kunci query pada kedua kasus pengecualian.

- id: R6-F3
  severity: low
  rule: FT03
  path: apps/web/src/test/forecast/recommendation/recommendation-sheet.test.tsx:80
  evidence: `wire<T>` mengklaim hasilnya bertipe `T`. Pada `unitsAnswer`, `maker.signed_at` sudah berupa string ISO setelah serialisasi, sementara tipe hasil skema menyatakannya sebagai `Date`.
  fix: Kembalikan `unknown` dari helper JSON dan hapus anotasi DTO hasil parse dari `unitsAnswer`.

Round 5 status:
- R5-F1: partly fixed. Pencatatan lintas simpan sudah dihapus. Callback lama masih dapat mengubah dialog baru sebelum simpan berikutnya dikonfirmasi (`recommendation-sheet.tsx:177–180`, `274–289`).
- R5-F2: fixed. Peringatan gabungan di Sheet sudah dihapus. “Coba Lagi” pada daftar memanggil `units.refetch()` untuk query yang tampil (`recommendation-sheet.tsx:240`, `345–351`).
- R5-F3: fixed. Mock default untuk daftar menserialisasi hasil skema ke JSON sehingga `maker.signed_at` tiba sebagai string ISO (`recommendation-sheet.test.tsx:79–93`, `127–130`).

Coverage: Seluruh `delta-r6.diff`, tiga temuan putaran 5, dan kode pendukung untuk siklus dialog, retry daftar, serta bentuk JSON mock. Dua tes persistensi peringatan tingkat Sheet yang dihapus mencakup perilaku yang memang dihentikan.

Limitations: Pemeriksaan statis berdasarkan diff dan sumber lokal. SHA checkout dan perilaku runtime belum diverifikasi. Git, tes, dan gate tidak dijalankan sesuai instruksi.
## Dispositions (orchestrator, ARC)

- R6-F1 (medium): confirmed in `recommendation-sheet.tsx:177-180` and `:274-289`. `openDialog` and `onClose` reset `savedStale` but keep `lastSave.current`, so a failed
  refresh of save A shows "Tersimpan" in dialog B before B is sent. Unlike R5-F1, the wrong notice sits inside the dialog of an unsent action: the user can close B
  and believe it was saved, so an approval or a reject can stay undone. Kept medium. Fix: clear `lastSave.current` on every dialog open and close, with a test that
  holds refresh A until dialog B opens.
- R6-F2, R6-F3 (low): accepted; fixed in the same dispatch (fix6), with the query keys asserted and the JSON helper typed `unknown`.
