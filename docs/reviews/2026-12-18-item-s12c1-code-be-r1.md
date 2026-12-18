# Item S12c-1 — CODE review be r1

Reviewed SHA: 19ff2daa7 (track feature/item-s12c-gap-be) · codex gpt-6-luna high · Diff: git diff e3aa05c77..19ff2daa7 -- apps/ (22 files) in 5 slices · Verdict: REVISE

## Slice s1

Verdict: REVISE  
Summary: [Likely] Ada satu kasus lintas grup yang dapat membuat nama unit tersimpan tidak sesuai maknanya. Saya tidak menjalankan tes atau Git sesuai instruksi.

Findings:
- id: F1
  severity: medium
  rule: D13
  path: apps/api/scripts/item-migration/anchor-conversion.ts:101
  evidence: Pemeriksaan slug hanya mencakup satu grup. Dua grup dapat menghasilkan slug sama dari nama berbeda, misalnya “Pcs 1.5 per Lembar” dan “Pcs 15 per Lembar”. Di tahap tulis, `wanted.set` memakai slug yang sama dan menimpa salah satu nama. Kedua konversi lalu memakai unit dengan nama yang sama, sehingga nama unit yang tampil salah untuk setidaknya satu grup.
  fix: Lacak nama unit yang direncanakan berdasarkan slug di seluruh grup. Tolak rencana jika slug sama memiliki nama berbeda; izinkan jika nama ternormalisasinya sama.

Coverage: Membaca AGENTS.md, testing policy, checklist backend code dan security, dokumen rilis serta RM items, rencana T8b–T8h, bukti keamanan, ketiga potongan diff berurutan, dan tes migrasi anchor. Meninjau konversi unit, penulisan KT, control totals, idempotensi, race, dan N+1 secara statis.  
Limitations: Tidak menjalankan tes atau Git. Cakupan kode langsung terbatas pada diff slice s1; implementasi gate, RM run, dan BOM tidak ada dalam potongan diff yang diberikan.

## Slice s2

Verdict: REVISE
Summary: **[Certain]** Aturan X1 dapat menghapus GAP yang tidak berasal dari pembulatan per baris. Bukti keamanan juga belum mencatat hasil scan pada commit yang ditinjau.

Findings:
- id: F1
  severity: high
  rule: T8/N2
  path: apps/api/scripts/item-gate/intended-relations.ts:163-166
  evidence: Aturan hanya memastikan nilai A bilangan bulat dan selisih B−A berada di bawah batas jumlah baris dan bulan. Selisih yang tidak terkait pembulatan, seperti 0.2 pada satu bulan dengan dua baris resep, tetap lolos dan bisa tersembunyi sebagai intended difference.
  fix: Hitung nilai A dan B yang diharapkan dari forecast serta kuantitas tiap baris resep. Hapus GAP hanya jika kedua nilai cocok dengan hasil perhitungan itu, termasuk untuk total dan rekomendasi.
- id: F2
  severity: medium
  rule: backend-security-review evidence protocol
  path: docs/reviews/2026-12-18-item-s12c1-be-security.md:48-49
  evidence: Catatan menyebut tes dan typecheck pada head `c17e96c2d`, lalu menyatakan orchestrator akan menjalankan `check:security` pada head yang sudah di-commit. Hasil scan tidak tercatat, tetapi status bukti tetap `PASS`.
  fix: Catat hasil `check:security` pada commit yang ditinjau di bagian re-review, lalu tetapkan status sesuai hasilnya.

Coverage: Membaca AGENTS.md, checklist backend code dan security review, delapan potongan diff berurutan, dokumen modul, plan, bukti keamanan, tes terkait, serta kode konversi anchor. Meninjau aturan X1 dan relasi gate lain, ekspor open PO, Others, unit konversi, baris resep KT, total kontrol, idempotensi, race, dan N+1.
Limitations: Tes dan scan keamanan tidak dijalankan sesuai instruksi. Evaluasi tes dan scan didasarkan pada berkas bukti yang tersedia.

## Slice s3

Verdict: REVISE  
Summary: [Certain] X1 dapat menghapus GAP numerik yang tidak terbukti berasal dari pembulatan per baris. [Certain] Bukti keamanan menyatakan pemeriksaan keamanan masih menunggu, tetapi berstatus PASS.

Findings:
- id: F1
  severity: high
  rule: T8/N2
  path: apps/api/scripts/item-gate/intended-relations.ts:166
  evidence: Relasi X1 hanya memastikan nilai A bilangan bulat dan selisih B−A positif serta lebih kecil dari jumlah baris dikali rentang bulan. Contoh A=100 dan B=101.5 dengan dua baris lolos, meski selisih itu belum dibuktikan sebagai hasil pembulatan resep. Tes terkait hanya memastikan GAP pada field lain tetap terlihat; tes tidak menguji selisih salah pada field yang sama.
  fix: Hitung selisih yang diharapkan dari nilai forecast dan setiap baris resep, lalu hapus GAP hanya jika kedua nilai cocok dengan hasil itu. Tambahkan tes yang mempertahankan selisih salah pada field yang sama meskipun selisihnya di bawah batas.

- id: F2
  severity: high
  rule: gate-protocol.md §Security evidence and scan loop
  path: docs/reviews/2026-12-18-item-s12c1-be-security.md:48
  evidence: Bukti mencatat tes pada `c17e96c2d` dan menyatakan `check:security` akan dijalankan pada commit yang sudah dikomit; hasil pemindaian tidak tercantum. Karena commit yang ditinjau adalah `19ff2daa7`, berkas ini tidak membuktikan siklus pemindaian keamanan selesai pada commit tinjauan, meskipun baris 49 menyatakan PASS.
  fix: Jalankan siklus `check:security` pada commit tinjauan, catat hasil pemindaian dan re-review pada bukti, lalu tetapkan PASS setelah hasil memenuhi prosedur.

Coverage: Saya membaca seluruh chunk diff, aturan Backend dan kebijakan tes, checklist backend-code-review serta backend-security-review, dokumen item release dan forecast RM, T8–T10 dan N1–N4 pada rencana, bukti keamanan, serta relasi dan tes gate terkait. Saya meninjau idempotensi, risiko balapan, N+1, perubahan Others RM/FG, netting open PO, dan cakupan nilai aturan gate.

Limitations: Saya tidak menjalankan tes atau perintah Git, sesuai instruksi. `team:whoami` gagal karena `origin/staging` tidak terjangkau, sehingga posisi tim tidak dapat diverifikasi.

## Slice t1

Verdict: REVISE  
Summary: [Certain] Tes T8c memverifikasi bahwa RM run membuat forecast untuk FG Others, tetapi belum membuktikan bahwa run mempertahankan FG Forecast yang sudah ada. Saya tidak menjalankan tes, sesuai instruksi.

Findings:
- id: F1
  severity: medium
  rule: -
  path: apps/api/src/test/forecast/rm/rm-forecast.run.shared.test.ts:804
  evidence: Tes tidak membuat baris `forecast` untuk `fgO` sebelum run, lalu hanya memastikan jumlahnya tetap nol. Implementasi yang mengubah atau menghapus FG Forecast yang sudah ada masih dapat lolos, padahal BR26 dan plan T8c mensyaratkan FG Forecast tetap dikelola secara manual.
  fix: Buat baris FG Forecast sebelum run, simpan nilai awalnya, lalu pastikan nilainya tetap sama setelah run global dan targeted.

Coverage: Membaca AGENTS.md, aturan backend, testing policy, checklist backend code review dan security review, dokumen modul dan plan yang disebutkan, security evidence, serta seluruh tiga chunk diff sesuai urutan. Meninjau tes BOM need, RM run Others, dan ekspor gate; menilai idempotency, races, dan N+1 berdasarkan cakupan slice.
Limitations: Tidak menjalankan tes atau scan. Review terbatas pada diff slice t1 yang diberikan; tidak memverifikasi ulang hasil gate atau seluruh perubahan di commit.

## Slice t2

Verdict: REVISE
Summary: [Certain] X1 dapat menghapus selisih BOM yang tidak dijelaskan data sumber. [Certain] Bukti security menyatakan pemindaian belum berjalan, tetapi tetap berstatus PASS.

Findings:
- id: F1
  severity: high
  rule: N2, BR21
  path: apps/api/scripts/item-gate/intended-relations.ts:157
  evidence: `wholeUnitFloor` hanya mensyaratkan A bilangan bulat dan `0 < B − A < jumlah baris × rentang`. Dengan dua baris dan satu bulan, A=5635 serta B=5636.9 lolos tanpa dicocokkan ke kuantitas resep atau forecast sumber. Aturan ini dapat menyembunyikan GAP yang tidak dijelaskan.
  fix: Hitung nilai B yang diharapkan dari kuantitas resep dan forecast sumber, lalu cocokkan nilai aktual secara tepat. Tambahkan kasus selisih dalam batas yang tetap harus menjadi GAP.

- id: F2
  severity: high
  rule: L158
  path: docs/reviews/2026-12-18-item-s12c1-be-security.md:20
  evidence: Re-review menyatakan pemindaian belum berjalan; baris 48 hanya menyebut pemindaian akan dijalankan, tetapi baris 49 menetapkan `Status: PASS`. Bukti tidak memuat hasil `check:security` untuk head yang ditinjau.
  fix: Jalankan pemindaian pada head yang ditinjau dan catat hasilnya pada Re-review sebelum menetapkan PASS.

Coverage: Pemeriksaan mencakup unit conversion, unit dan kuantitas baris KT, control totals, perilaku Others dan netting open PO, aturan intended-difference, serta skenario idempotensi, race, dan N+1. OWASP: idempotensi dan race diperiksa dari transaksi serta lock; N+1 dari query batch; A01–A10 dan API1–API10 ditinjau sesuai relevansi, dengan temuan F1 dan F2.
Limitations: Saya tidak menjalankan tes, pemindaian, atau `git`, sesuai instruksi. Karena itu, saya tidak memverifikasi hash commit maupun keluaran pemindaian di luar bukti yang dibaca.

## Dispositions

- X1 rule (s2-F1, s3-F1, t2-F1, high): accepted; compute the expected side A and side B values from the forecast and each recipe line (whole-unit floor per line on side A), match exactly; add a same-field wrong-difference test that stays a GAP.
- Security evidence scan (s2-F2, s3-F2, t2-F2): accepted; the orchestrator ran `check:security` at 19ff2daa7: `security-quality: PASS (31 changed files, 1 security scope(s))`; the fix records it with a Re-review line after the fixes.
- s1-F1 (medium): accepted; track planned unit names by slug across all groups; refuse a slug with two names.
- t1-F1 (medium): accepted; seed an FG Forecast row first and assert it is unchanged after global and targeted runs.
