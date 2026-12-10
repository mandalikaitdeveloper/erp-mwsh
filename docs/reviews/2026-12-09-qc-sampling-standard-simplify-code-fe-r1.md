# CODE review r1 (track fe) — qc-sampling-standard-simplify

Reviewed SHA: b7006814e (diff 1b7a57979..b7006814e, `cusk-fe`)
Reviewer: codex:gpt-6.2-sol, effort high (Orca worker, detached review worktree `cusk-review`)
Builder: claude:claude-opus-5-5
Run: run_85b2f10a0210

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] Pada `b7006814e`, draft dapat menyimpan AQL baru dengan matriks lama. Dialog Keputusan Kualitas juga dapat mengonfirmasi rencana kedaluwarsa dan membawa alasan dari standar yang berbeda.

Findings:
- id: F1
  severity: medium
  rule: BR6, AC5, FU04
  path: apps/web/src/features/qc/sampling-standard/components/sampling-standard-edit-form.tsx:75
  evidence: SelectForm mengubah AQL sebelum konfirmasi. Saat GET matriks 1,0 masih berjalan, Escape menutup konfirmasi. closeRefill melihat refillConfirmed dan membiarkan AQL 1,0. Simpan aktif karena locked hanya mengikuti mutasi. PUT dapat mengirim AQL 1,0 dengan sel 4,0 yang tetap valid sebagai koreksi.
  fix: Simpan AQL calon di luar nilai form. Terapkan AQL dan matriks bersama setelah GET sukses. Tahan Simpan saat pengisian ulang berlangsung. Uji Escape dan respons yang tertunda.

- id: F2
  severity: medium
  rule: BR14, AC18, AC19, FU04
  path: apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx:132
  evidence: Setelah POST menolak standar yang diarsipkan, GET detail berhasil dan GET versi pilihan gagal dengan 503. plansReady hanya melihat isFetching. acceptPlans di baris 215 mengambil data lama, menghapus peringatan, lalu Simpan mengirim versi yang sama dan kembali menerima 409. Jalur 409 lain di baris 258 juga hanya memuat ulang detail, sehingga rencana pilihan bisa tertinggal saat jumlah lot berubah.
  fix: Muat detail dan versi pilihan bersama pada setiap pemuatan ulang. Izinkan konfirmasi setelah semua pembacaan berhasil atau memberi penolakan terminal yang memicu fallback. Tampilkan coba lagi bila pembacaan sementara gagal. Uji siklus 409, 503, lalu pemulihan.

- id: F3
  severity: medium
  rule: BR14, ui.md → Keputusan Kualitas: plan refresh
  path: apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx:177
  evidence: Pilih versi B, kembali ke default, lalu pilih B lagi setelah sesi lain mengarsipkannya. reads[B] melewati GET sehingga B langsung ditampilkan sebagai pilihan sah. use.incoming.ts:137 memakai refetchOnMount false, sehingga cache yang masih ada dapat mempertahankan rencana lama sampai POST ditolak.
  fix: Validasi kembali versi ketika pilihan efektif berubah. Gabungkan permintaan serentak untuk versi yang sama. Pertahankan pilihan sebelumnya jika pembacaan gagal. Uji pemilihan ulang setelah arsip.

- id: F4
  severity: medium
  rule: BR13, AC16, AC17
  path: apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx:162
  evidence: Alasan untuk B tetap ada ketika pengguna mengganti pilihan ke C. applyChoice menghapus error saja, lalu submit di baris 270 mengirim alasan lama bersama slug C. Jika B menjadi default saat dialog terbuka, acceptPlans di baris 218 juga mempertahankan slug dan alasan B meski versi yang ditampilkan kini berlabel Default.
  fix: Kaitkan alasan dengan slug yang dipilih dan kosongkan saat versi efektif berganti. Normalisasi pilihan yang menjadi default setelah pemuatan ulang, termasuk override per lot. Uji payload dan validasi alasan pada kedua skenario.

- id: F5
  severity: medium
  rule: BR20, AC32, FS12
  path: apps/web/src/features/qc/sampling-standard/use.sampling-standard.ts:142
  evidence: Tes sampling-standard-page.test.tsx mensimulasikan kedua pengiriman dalam bundel baru. Pada skenario AC32, tab lama kehilangan respons Terbitkan dan masih menjalankan bundel 1b7a57979 ketika mengirim ulang setelah deploy. RecoveryNotice lama tetap menawarkan Kirim Ulang dan Periksa Data. Kode untuk Muat Ulang hanya ada di bundel baru, sementara percobaan hidup di memori tab lama.
  fix: Sertakan penanganan 409 tersebut dalam rilis kompatibilitas sebelum perubahan API. Verifikasi tab dari rilis sebelumnya, respons hilang, dan pengiriman ulang setelah deploy.

- id: F6
  severity: low
  rule: FD06, FQ07
  path: apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx:119
  evidence: useQueries tetap mengamati versi pilihan setelah dialog ditutup. Unggah lampiran pada Incoming yang sama menginvalidasi prefiks detail melalui use.attachment.ts:29. Setiap versi yang tadi dipilih ikut meminta rencana seluruh lot, meski dialog tertutup.
  fix: Aktifkan observer hanya saat dialog terbuka dan izin memilih berlaku. Pertahankan payload pengiriman ulang melalui slot yang sudah ada. Uji jumlah panggilan saat dialog ditutup dan detail diinvalidasi.

- id: F7
  severity: medium
  rule: FU06, FU04, DS-O02
  path: apps/web/src/features/qc/incoming/components/incoming-sampling-standard-combobox.tsx:49
  evidence: Server mengembalikan hasil pencarian, lalu SelectFilter di components/ui/form/select.tsx:251 memfilter ulang label dengan toLowerCase. Nama “ΟΣ” dapat dikembalikan untuk “Σ” tetapi disembunyikan karena JavaScript membentuk sigma akhir pada label. Selama GET istilah nonkosong berjalan, isLoading di baris 52 juga selalu false. Bila GET gagal, Simpan hanya mengamati error daftar tanpa istilah di incoming-decision-dialog.tsx:135.
  fix: Gunakan mode pencarian server pada primitif combobox tanpa penyaringan lokal. Tampilkan pemuatan dan kegagalan untuk istilah aktif. Terapkan aturan Simpan dari ui.md pada kegagalan pencarian itu.

- id: F8
  severity: low
  rule: ui.md → Keputusan Kualitas: comparison
  path: apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx:234
  evidence: Lot memakai versi C dan kunci rencana C tetap sama. Default berubah dari A ke B. differs di baris 106 membandingkan kunci default untuk semua lot, sehingga lot yang tetap memakai C mendapat tanda Rencana berubah.
  fix: Bandingkan kunci versi efektif setiap lot. Pertahankan pemeriksaan perubahan versi lot, saldo HOLD, dan keanggotaan daftar lot yang bisa diputuskan.

- id: F9
  severity: low
  rule: README.md → Coverage C10
  path: apps/web/src/features/qc/incoming/components/incoming-decision-standard.tsx:49
  evidence: Kolom alasan di tingkat dialog dan lot tidak memuat peringatan data pribadi. Alasan bebas tersebut tampil kembali di Riwayat untuk pembaca Incoming.
  fix: Tambahkan petunjuk “Jangan isi data pribadi” pada kedua kolom alasan dan kaitkan dengan input.

- id: F10
  severity: low
  rule: D10, FD04
  path: docs/modules/qc/sampling-standard-simplify/README.md:201
  evidence: Tabel SOP masih membatasi pilihan ke 500 versi. Desain yang disetujui memberi akses ke setiap versi melalui pencarian nama dan paginasi. Implementasi mengikuti desain tersebut.
  fix: Betulkan baris SOP pada T21. Catat batas jendela per pencarian dan urutan kecocokan nama tepat dari api.md.

Coverage: Diff frontend `1b7a57979..b7006814e`, 52 file berubah termasuk tes. Dokumen modul dan baseline, rencana lengkap T4 serta T16–T19 dan kelanjutannya, bukti keamanan, kontrak @erp/shared, katalog frontend, DESIGN.md, dan kebijakan tes diperiksa.

### Coverage (owasp.md)
- Idempotency: found: F5 untuk pemulihan lintas deploy. Slot dan tes statis menunjukkan key serta payload tetap sama selama pengiriman ulang.
- Race conditions: found: F1–F4. Slot membatasi kirim bersamaan dan mutasi versi membawa expected_version. Lock, constraint, dan tes paralel server menunggu integrasi.
- N+1: found: F6. Tes layanan memeriksa panggilan apiFetch. Pembacaan rencana dideduplikasi per versi saat dialog terbuka.
- A01 Access control / API1 / API5 / API7: not found: guard route, sidebar, aksi, prasyarat pilih, dan scope sesi sesuai kontrak. Tenant n/a (S09). Tidak ada URL tujuan dari input.
- A02 Misconfiguration / API8: n/a: perubahan tidak menyentuh CORS, header, debug, atau konfigurasi deploy.
- A03 Supply chain: n/a: paket dan lockfile tidak berubah.
- A04 Cryptography: n/a: token, cookie, dan pengelolaan kunci tidak berubah.
- A05 Injection: not found: nama dan alasan dirender sebagai teks React, slug dienkode, dan parameter pencarian dikirim melalui apiFetch.
- A06 Insecure design / API6: found: F1, F4, F9. Pemeriksaan transaksi dan pembatasan laju server menunggu integrasi.
- A07 Authentication / API2: not found: layanan memakai apiFetch yang sudah ada. Sesi baru memisahkan pembacaan dan percobaan tulis.
- A08 Data integrity: found: F1–F5 dan F8. Status dan rencana tetap dihitung server sesuai kontrak.
- A09 Logging and alerting: n/a: frontend tidak menambah logging. Activity log dan alerting server belum diverifikasi.
- A10 Exceptional conditions: found: F2, F5, F7 pada kegagalan pembacaan dan pemulihan.
- API3 Object properties: not found: permintaan mengambil field kontrak dan respons baru diparse terhadap @erp/shared. Pemeriksaan field server menunggu integrasi.
- API4 Resource consumption: found: F6. Debounce, batas 100 karakter, dan batas jendela daftar diperiksa.
- API9 Inventory: not found: endpoint baru yang dipakai frontend tercantum di api.md. Pembaruan Postman dijadwalkan di T21.
- API10 Third-party APIs: n/a: tidak ada API pihak ketiga baru.

Limitations: Review statis baca-saja. Tes, gate, dan browser tidak dijalankan. Bukti T19 berasal dari author. Worktree ini belum memuat track BE, sehingga route, otorisasi aktual, log aktivitas, lock, constraint, dan perilaku DB dinilai dari kontrak saja.

## Dispositions

| Finding | Disposition | Reason or fix owner |
|---|---|---|
| F1 | accepted | fe fix dispatch: candidate AQL outside the form value, apply AQL and matrix together after the GET, Simpan held during the refill, tests for Escape and a pending answer |
| F2 | accepted | fe fix dispatch: reload detail and chosen-version plans together; confirm only after all reads succeed or a terminal refusal; retry on a temporary failure; test 409 → 503 → recovery |
| F3 | accepted | fe fix dispatch: revalidate a version when the effective choice changes; dedupe; keep the previous choice on a failed read; test re-pick after archive |
| F4 | accepted | fe fix dispatch: tie the reason to the chosen slug; clear it on a change; normalize a choice that became the default, also per lot; payload tests |
| F5 | rejected with evidence; doc clarification accepted | The tab of the old bundle cannot be changed after the fact. Its outcome layer keeps every resend refusal outside its post-replay list as `uncertain` (`apps/web/src/hooks/use-command-outcome.ts:246-251` at 1b7a57979), so it never shows a false success or failure, and the server refuses the replay (BR20). A compatibility release before the API change is out of the approved scope. T21 states in AC32 that a tab on the new bundle shows "Muat ulang halaman untuk memeriksa hasil" and a tab on the old bundle keeps its own uncertain state |
| F6 | accepted | fe fix dispatch: enable the plan observers only while the dialog is open and the choose permission holds |
| F7 | accepted | fe fix dispatch: server search mode in the combobox primitive without local filtering; loading and failure for the active term; Simpan rule of ui.md on a search failure |
| F8 | accepted | fe fix dispatch: compare the plan key of each lot's effective version |
| F9 | accepted | fe fix dispatch: "Jangan isi data pribadi" hint on both reason fields |
| F10 | accepted | T21 records task: fix the SOP row of README (search window per query, exact name first) |
