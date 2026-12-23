# QC full inspection on main: CODE review FE, round 1

- Reviewed commit: 18570b918 (`git diff origin/main..18570b918 -- apps/web`, origin/main 0369fc96a)
- Reviewer: codex:gpt-6.3-astra, effort high (Orca worker, detached review worktree, read-only; tree clean after the review)
- Author: claude:claude-opus-5-6
- Verdict: REVISE (1 high, 3 medium, 2 low)

## Dispositions

- F1: Accepted (BR20, AC45, FS12). `incoming-final-dialog.tsx` falls back to `rows[0]` with `sent` of the other lot, and its mount effect copies `sent.values` without a check of the lot.
- F2: Accepted (BR20, final-decision BR21). The notice has no `busy` check.
- F3: Accepted (BR20). `openLot` calls `startDecisionValues`, which copies the lines of a corrected check. AB11 stays for a plain correction without a refused draft.
- F4: Accepted (FS10). `useIncomingCountPart.open` and `useFullInspectionMovePart.open` do not discard the key. The same rule applies to the count and its correction.
- F5: Accepted. New text: "(14 sebelum sortir + 6 sortir)", also in `ui.md`.
- F6: Accepted. The builder proves both cases by mutation; the result goes into the ledger.

## Reply

Verdict: REVISE
Summary: [Certain] Keputusan Akhir dapat memasukkan isian lot A ke lot B ketika detail berubah selama pengiriman pertama. Perhitungan BR19 menghasilkan GOOD 993 dan REJECT 7, lalu 998 dan 2 untuk contoh penggantian melalui Cek lagi. Perbaiki pemisahan draf, penguncian formulir, dan siklus kunci sebelum persetujuan.

Findings:
- id: F1
  severity: high
  rule: BR20, AC45, FS12, FF06
  path: apps/web/src/features/qc/incoming/components/incoming-final-dialog.tsx:42-53,73,111-127,152-158
  evidence: [Certain] A dan B siap diputuskan. Kirim sampel A sementara pembacaan ulang detail berlangsung. Pengguna lain sudah menyelesaikan A. Detail menyisakan B sebelum jawaban POST A tiba. Hanya replay yang mengunci baris. rows[0] memasang B dengan sent milik A. form.reset(sent.values) menyalin sampel, tujuan, dan catatan A. sending melewati pembacaan draf B di use.qc-draft.ts:142-154. Setelah 409, B dapat dikirim dengan isian A dan versi B. Tanpa B, CountDoneDialog menggantikan komponen yang harus menerima penolakan.
  fix: Pertahankan baris kiriman selama seluruh attempt, termasuk penolakan yang belum ditampilkan. Pulihkan sent hanya untuk slug yang cocok. Tampilkan penolakan A sebelum membuka B melalui pembacaan draf B. Uji pembaruan detail sebelum 409 dengan dan tanpa B, termasuk draf B yang sudah tersimpan.
- id: F2
  severity: medium
  rule: BR20, final-decision BR21, FS12, DS-M07
  path: apps/web/src/features/qc/incoming/components/incoming-final-dialog.tsx:185-192
  evidence: [Certain] Pulihkan draf lalu klik Simpan. Selama pengiriman pertama, busy benar dan uncertain salah. Mulai dari awal tetap aktif karena notice berada di luar fieldset terkunci di lot-dialog-frame.tsx:81,120. Klik itu menghapus draf dan mengosongkan formulir. Jika jawaban hilang, dialog menampilkan isian kosong sementara Kirim Ulang mengirim sampel lama. Jika ditolak, isian untuk koreksi sudah hilang.
  fix: Sembunyikan atau nonaktifkan Mulai dari awal selama busy atau uncertain, seperti pada kedua dialog cek. Uji draf pulihan dengan pengiriman tertunda, penolakan, dan jawaban hilang.
- id: F3
  severity: medium
  rule: BR20, ui.md States, M7
  path: apps/web/src/features/qc/incoming/use.incoming-decision-form.ts:100-102,164-168,177-180,231-239,278-280
  evidence: [Certain] A meninggalkan draf sebelum cek pertama. B menyimpan Release dengan 3 issue visual, lalu petugas mengoreksi Release itu. Basis berubah. decisionEntriesFor menolak draf A, tetapi incoming-decision-forms.ts:255-278 mengisi 3 issue, alasan, dan foto dari Release yang dikoreksi. A membaca “Isian dari cek sebelumnya tidak dipakai.” dengan formulir berisi. openLot mengulangnya setelah A menerima versi baru. incoming-decision-base.test.tsx:74-110 hanya menguji koreksi dengan RECHECK sebagai cek terakhir.
  fix: Bedakan pembukaan koreksi biasa dari reset akibat perubahan basis. Kosongkan baris, jumlah, dan foto pada reset tersebut. Pertahankan perilaku AB11 untuk koreksi biasa tanpa konflik draf. Uji pembukaan ulang dan penerimaan versi baru.
- id: F4
  severity: medium
  rule: FS10, FS12, FQ07
  path: apps/web/src/features/qc/incoming/components/full-inspection-move-card.tsx:127-145
  evidence: [Certain] Kirim pemindahan COUNT, terima penolakan pasti 400 QC_STATE_INVALID, tutup, lalu buka dan kirim lagi dengan versi dan isi sama. use-command-outcome.ts:308-318 mengadopsi kunci lama. Hook halaman tetap hidup dan open tidak mereset kunci. use-command-key.ts:13-19 mengembalikan UUID lama. Pola yang sama berlaku pada hitung dan koreksi di use.incoming-count.ts:71-83. Aturan satu kunci per pembukaan tidak terpenuhi. Tidak ada bukti efek ganda.
  fix: Saat membuka dialog baru, reset kunci hanya jika tidak ada attempt, seperti incoming-final-dialog.tsx:69. Uji kunci sama untuk percobaan ulang dalam dialog, kunci baru setelah penolakan pasti dan buka ulang, serta kunci tetap untuk hasil belum pasti.
- id: F5
  severity: low
  rule: BR19, AC38
  path: apps/web/src/features/qc/incoming/components/incoming-decision-lot.tsx:258-260
  evidence: [Certain] Dengan 5 issue terdahulu, 9 pada sampel Hold, dan 6 hasil sortir, total 20 benar. sort-result-form.tsx:33 menyebut 9 issue sampel, tetapi footer menyebut “14 sampel + 6 sortir”. Angka 14 mencakup 5 terdahulu, bahkan jika cek itu tanpa rencana sampel.
  fix: Gunakan “14 sebelum sortir + 6 sortir” atau pisahkan 5 terdahulu, 9 sampel, dan 6 sortir. Uji teks bersama sisa 986.
- id: F6
  severity: low
  rule: T20, L009
  path: docs/plans/2026-12-22-qc-full-inspection-main.md:63,235 (feature/qc-full-inspection)
  evidence: [Certain] Ledger mencatat AC42 detail PO dan AC43 10 dari 10 langsung lulus tanpa mutasi. Keduanya menguji perilaku yang sudah ada. Persyaratan bukti gagal T20 masih terbuka. Laporan penulis juga menyebut kegagalan awal AC43 7 dari 7 berasal dari fixture.
  fix: Buktikan kegagalan dengan menghilangkan satu baris PO atau menukar slug foto, lalu ubah batas Cek ulang agar nilai tepat sama lolos. Catat kasus yang gagal serta hasil setelah pemulihan di ledger.

Coverage: [Certain] HEAD 18570b918, diff origin/main 0369fc96a, seluruh 86 berkas web termasuk 44 berkas pengujian dan pendukung. Saya membaca AGENTS.md, CLAUDE.md, konteks produk, modul lengkap, SOP decisions, UI dan ledger terbaru, rencana lengkap, bukti keamanan FE, aturan FE, DESIGN, kebijakan tes, dan checklist CODE, keamanan, serta auth. Saya menelusuri T15–T21, M1–M7, BR1–BR20, AC dan abuse cases terkait FE, matriks izin, kontrak bersama, komponen pemanggil, dan konflik merge.
- BR19. Lot 1.000 tanpa selisih hitung atau pengambilan tambahan. recheckIssues memberi carried dan waiting 5. Cek 2 mulai tanpa baris lama, menampilkan 5 terpisah dan lot rencana 995 dari API. Untuk sampel 80 dengan 2 issue, footer cek menunjukkan 78 dan 2. incoming-decision-forms.ts:201-247,451-459 dan incoming-final-form.schema.ts:59 memakai aturan bersama. startDecisionQuantities dan summarizeFinalDecision menghasilkan 993 dan 7. Setelah DECIDED, waiting menjadi 0. Tidak ada tambahan 5 kedua.
- Cek lagi. incoming-decision-forms.ts:222 menetapkan kedua angka ke 0 secara eksplisit sesuai data.md:132. Setelah penggantian, carriedRechecks mengecualikan cek lama. Dua issue baru menghasilkan 998 dan 2. Riwayat memakai carriedRechecks, rejectDefects, sumDefects dan angka DECIDED tersimpan di incoming-decision-history.tsx:44,78,93-101. Laporan memakai blok issue 5 dan 2 serta total keputusan tersimpan 7 di prints/quality-report-print.ts:56-62,101-144. Tidak semua angka dihitung ulang oleh helper bersama. Nilai rencana berasal dari API, total cetak menjumlahkan keputusan aktif secara lokal. Tidak ada kehilangan atau penghitungan ganda pada contoh tersebut.
- AC42. po-reject-followups.test.tsx:75-83 membuktikan tampilan 3 + 2, kedua alasan, pemanggilan po-a/photo-2, dan gambar. Asal RECHECK dan izin URL sebenarnya merupakan bukti API terpisah. AC43. incoming-recheck-issues.test.tsx:133-142 membuktikan pilihan nonaktif dan pesan pada 10/10 serta aktif pada 9/10. Kasus 7/7 setelah 3 juga ada. Bukti perilaku FE memadai, bukti gagal dibahas di F6.
- T18 F4. [Likely] Terima bukti untuk risiko draf setelah kirim ulang dari halaman. incoming-count-stage.test.tsx:682-719 mencakup jawaban sebelum dan sesudah pembacaan, serta pemeriksaan setelah 350 ms. Log mutasi m-f4-page-keeps-draft dan m-f4-close-writes-again masing-masing menunjukkan dua kegagalan yang tepat. Kasus lama diperkuat di 3d4eb4884. Catatan r4 tidak menamai tes sehingga identitas historisnya tidak dapat dipastikan.
- Pilihan UI. Pesan issue sebelumnya pada Hasil Sortir 100% dan Tindak Lanjut Hold sesuai selama issue masih dihitung. Pesan hilang pada Cek lagi. Blok issue tersendiri tepat karena RECHECK tidak memindahkan stok dan bukan keputusan aktif. Label footer perlu F5.
- Merge. incoming-final-dialog.test.tsx:78-130,392-398 dan incoming-lot-drafts.test.tsx:136-208 mempertahankan fokus sesudah baca, fokus kesalahan pertama, satu baris QC tetap, Prodev dan Marketing sebagai OTHER, batas sepuluh, dan pemetaan 422. Tidak ditemukan regresi resolusi konflik.

### Coverage (owasp.md)
- Idempotency: found F4. POST membawa kunci, replay mempertahankan payload dan identitas. Reset lintas pembukaan belum lengkap.
- Race conditions: found F1–F3. Diperiksa perubahan detail, pengiriman, penolakan, pemulihan, dan urutan tulis serta hapus draf.
- N+1: not found. incoming.service.test.ts:308-315 memeriksa satu panggilan persis. Riwayat dan cetak memakai data detail tanpa permintaan per baris.
- A01 Access control / API1 / API5 / API7: not found pada FE. Diperiksa guard rute, sidebar, Can, kunci kategori PO, release, count, decide, issueWrite dan akses foto. Isolasi tenant n/a S09.
- A02 Misconfiguration / API8: n/a untuk perubahan konfigurasi. Tidak ada perubahan header, debug atau env. Keterbatasan CSP FS08 tetap.
- A03 Supply chain: n/a tanpa perubahan dependensi atau lockfile.
- A04 Cryptography: n/a tanpa perubahan kriptografi, kredensial atau token.
- A05 Injection: not found. Teks React, slug terenkode dan escaping cetak diperiksa.
- A06 Insecure design / API6: found F1–F3 pada pemisahan lot dan cek. Diperiksa peran, Hold, koreksi dan batas sisa.
- A07 Authentication / API2: not found pada FE. apiFetch, perubahan akun, sesi offline, 401 dan 403 diperiksa.
- A08 Data integrity: found F1–F4. Diperiksa basis draf, kunci akun dan lot, payload, versi, replay, serta riwayat. Outbox n/a J02.
- A09 Logging and alerting: n/a untuk log dan alarm server. Tidak ada pencatatan rahasia baru di FE.
- A10 Exceptional conditions: found F1–F2. Diperiksa penolakan, hilang jawaban, gagal baca dan refresh pascasimpan.
- API3 Object properties: not found. DTO bersama dan pemetaan eksplisit membatasi payload. origin dan base tetap lokal.
- API4 Resource consumption: not found pada perubahan FE. Batas foto, sampel, ukuran payload dan permintaan detail diperiksa.
- API9 Inventory: not found. Path full-inspections, metode, konsumen, dan kode replay cocok dengan api.md.
- API10 Third-party APIs: n/a tanpa integrasi eksternal baru.

Limitations: [Certain] Review statis khusus FE. Saya tidak mengubah berkas atau menjalankan tes, gate, maupun browser. Otorisasi server, transaksi, log aktivitas, serta pengujian paralel backend masuk review terpisah. Bukti penulis di HEAD mencatat 1.262 tes logika QC lulus, typecheck bersih, dan 1.485/1.488 UI lulus saat beban tinggi. Tiga kasus Penyerahan lulus terpisah dua kali dan juga bermasalah pada baseline. Bukti conventions, arch dan check:security berasal dari 8e1707240. Tampilan sempit, cetak fisik dan fokus visual belum diverifikasi.
