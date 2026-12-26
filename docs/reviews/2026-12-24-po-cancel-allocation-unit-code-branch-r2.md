# CODE branch review r2 — PO cancel allocation unit (D9, T27)

- Reviewed commit: 2c17446c73 (delta 74e2963530..2c17446c73, without the fixture file)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Verdict: APPROVED (no high, no medium; 3 low)
- Round: 2
- Review checkout: detached scratch checkout at 2c17446c73; `git status --short` empty before and after

## Slice S

Verdict: APPROVED  
Summary: [Certain] Delta `2c17446c73` menutup temuan high ronde 1 tentang urutan cutover Release 1. Tiga temuan low masih terbuka pada tampilan kirim ulang, metrik rehearsal, dan contoh Postman.

Findings:

- id: R2-F1  
  severity: low  
  rule: DS-M07, AC23  
  path: apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx:210  
  evidence: Jika PATCH 1 ROLL tidak tersimpan dan GET mengembalikan versi yang sama, `adopt` mereset input ke 0 ROLL. Setelah GET selesai, “Kirim Ulang” kembali aktif dan mengirim 1 ROLL dari `attempt.payload` (`apps/web/src/hooks/use-command-outcome.ts:239`).  
  fix: Tampilkan kuantitas dari payload yang masih dapat dikirim ulang bersama hasil GET. Uji GET yang mengembalikan versi yang sama, lalu klik “Kirim Ulang”.

- id: R2-F2  
  severity: low  
  rule: T23, BR12  
  path: /tmp/po-cancel-allocation-unit/rehearsal/metrics.sql:4  
  evidence: `eligible_scope` masih menghitung alokasi pada baris tertutup. SQL migrasi mengecualikan `closed_ids` dari hitungan konversi (`migration.sql:127–136`). `metrics-after.sql:4–5` mencatat cakupan rasio dan perubahan pada kedua kolom, tetapi belum memisahkan hitungan konversi dan replay. Ketiga log terbaru menunjukkan cakupan rasio nol.  
  fix: Catat hitungan kandidat konversi dan baris replay dengan kriteria migrasi. Cocokkan total perubahan kedua jalur dengan jumlah baris audit.

- id: R2-F3  
  severity: low  
  rule: T24  
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:18067  
  evidence: Contoh 422 sekarang memakai `pcdlg-line-11` dan versi `1`, tetapi URL masih memakai `{{purchase_po_slug}}`. Jika variabel menunjuk PO lain, request tidak mereproduksi C11. Fixture menetapkan PO C11 sebagai `pcdlg-po-11` (`apps/api/src/test/purchase/po/po.cancel-dialog.fixture.json:10494`).  
  fix: Pakai `pcdlg-po-11` pada URL contoh C11.

Round 1 status:

- X1-R1-F1: partly fixed. Kedua tombol terkunci selama GET atau resend berjalan. Setelah GET sukses, `adopt` masih mereset input sebelum resend berikutnya (`cancel-dialog.tsx:197–213`).
- X1-R1-F2: fixed. Tes memuat batas 100 PCS, mengirim PATCH, dan memeriksa pesan 422 C11 pada baris yang dituju (`po.cancel-dialog.integration.test.tsx:278–302`).
- X1-R1-F3: fixed. T21 membandingkan GET dan PATCH (`po.cancel-dialog.integration.test.ts:403–413`). T22 memakai `detail_after` terpisah, tersedia pada semua 17 langkah 200.
- X1-R1-F4: fixed. Pemetaan C1–C13 dicatat, termasuk batas cakupan C1. Langkah kedua G1 tercakup di suite golden (`po.cancel-dialog.integration.test.ts:31–46`).
- X1-R1-F5: fixed. Pesan konflik kini berbunyi “Versi PO ini sudah berubah.” (`po-conflict-notice.tsx:13`).
- X1-R1-F6: fixed. Deskripsi Postman mencantumkan HTTP 400 untuk `reason` yang hilang atau kosong (`erp-flamboyan.postman_collection.json:17979`).
- X2-R1-F1: fixed. D9 mengikuti runbook Release 1. API dan worker mulai setelah `item:migrate --apply`. Kegagalan migrasi mengikuti prosedur perbaikan maju (`data.md:193–200`, `runbook.md:63–79, 168–177`).
- X2-R1-F2: fixed. Skrip mensyaratkan tepat satu folder dengan sufiks D9, lalu memakai namanya untuk cutoff, injeksi, dan recovery (`rehearse.sh:4–5, 12–29`).
- X2-R1-F3: partly fixed. Audit kini menghitung perubahan pada salah satu dari kedua kolom. Metrik masih belum membedakan kandidat konversi dari baris replay (`metrics.sql:4`, `metrics-after.sql:4–5`).
- X2-R1-F4: fixed. Koleksi mendeklarasikan `forecast_work_order_id` dan menjelaskan sumber ID numeriknya (`erp-flamboyan.postman_collection.json:259–261`).
- X2-R1-F5: fixed. Deskripsi menempatkan izin sebelum validasi body. Respons contoh C11 memuat `requestId` (`erp-flamboyan.postman_collection.json:17979, 18089`).
- X2-R1-F6: fixed. L657 kini berupa satu kalimat perintah. Checklist meminta perbandingan nama sebelum rename, rehearsal, atau release PR (`L657-compare-prod-migration-names-before-release.md:16`, `branch-finish/SKILL.md:61`).
- X2-R1-F7: fixed. Bukti P3018 merujuk ledger T23. Skrip menyimpan log per percobaan (`L657-compare-prod-migration-names-before-release.md:24`, `rehearse.sh:6`).

Coverage: Delta ronde 2, 13 temuan ronde 1, fixture GET/PATCH, contoh Postman, runbook Release 1 §4 dan §8, bukti L657, serta log terbaru ketiga clone.

Limitations: Review statis berdasarkan diff dan checkout yang diberikan. Git, tes, gate, dan rehearsal tidak dijalankan. Log P3018 pertama tertimpa, sehingga bukti percobaan itu berasal dari ledger T23.

## Dispositions (orchestrator, ARC and QA)

Decision "Lewati ronde low-only" (2026-12-25) applies: the lows are fixed without another round.

- R2-F1 (low): accepted. Show the quantity of the payload that "Kirim Ulang" sends next to the GET result. Test a GET with the same version, then "Kirim Ulang".
- R2-F3 (low): accepted. Use `pcdlg-po-11` in the URL of the C11 example.
- R2-F2 (low): no change. Both repair kinds read only lines with a ratio other than 1. The three clones hold 0 such lines
  (`ratio_scope` 0 in each newest log), so the conversion count and the replay count are 0 by definition. The scratch script serves this rehearsal only.
