# PLAN review r1 — po-number-format

- Reviewed commit: `0b50d03a8` (plan `docs/plans/2026-12-02-po-number-format.md` and the module docs)
- Stage: PLAN, round 1 (whole target)
- Reviewer: Codex CLI 0.172.0 through Orca 1.4.283 (`worker-start`, detached review worktree `po-number-format-review`), model `gpt-6.2-sol`, effort `high`
- Author: Claude Code, `claude-opus-5-5`
- Orca: run `run_58e7ed838c7f`, task `task_62e24c37f0f2`, dispatch `ctx_6d1bd89c9716`, message `msg_0bff204baf9b`
- `git status --short` in the feature worktree and in the review worktree: empty before and after the review

## Reviewer reply (verbatim)

```text
Verdict: REVISE
Summary: [Certain] T7 dapat memutus pemanggil amend sebelum T8. Rencana juga belum menugaskan beberapa pengujian route, UI, dan kompatibilitas kontrak, serta menempatkan verifikasi integrasi terlalu akhir.

Findings:
- id: P1-F1
  severity: medium
  rule: G13, L319
  path: docs/plans/2026-12-02-po-number-format.md:49
  evidence: N3 (baris 95–100) menghapus formatter PO di T7. `purchase-order.shared.ts:778–785` masih meneruskan tipe `PO | RECEIPT` ke formatter. `amend.service.ts:111` masih memanggilnya dengan `PO`. T8 baru mengganti pemanggil ini. Penyempitan signature di T7 mematahkan typecheck T7, sedangkan menghapus cabang PO saja mematahkan amend lintas bulan.
  fix: Pertahankan formatter PO di T7. Pindahkan penyempitan formatter dan penghapusan helper lama ke T8. Tambahkan file formatter ke daftar T8.

- id: P1-F2
  severity: medium
  rule: H06, L212, L246
  path: docs/plans/2026-12-02-po-number-format.md:68
  evidence: T4 mempertahankan `po_number` hingga T16. N4 menghapus helper amend lama di T8, sementara flow.md:90–118 hanya memproses `po_number_change`. Kontrak sementara masih menerima nomor lama bersama perubahan tanggal kirim. Rencana belum menetapkan apakah T8 menerapkan nomor itu atau menolak seluruh permintaan.
  fix: Tetapkan perilaku `po_number` lama dan kombinasi kedua field untuk rentang T8–T16. Tambahkan tes bahwa permintaan lama tidak menghasilkan penyimpanan sebagian yang diam-diam mengabaikan nomor.

- id: P1-F3
  severity: medium
  rule: D13, D14, E02, T07, L234
  path: docs/plans/2026-12-02-po-number-format.md:49
  evidence: `po.approval.test.ts:229–268` menguji konflik guard dan rollback dengan menaruh nomor kandidat sebelum approve. Query N3 sekarang melewati nomor yang sudah ada, sehingga fixture itu tidak lagi mencapai guard. Jika penulis SQL mengambil kandidat setelah query, `approval.service.ts:87–89` memakai `numberTakenError()`, yang masih menaruh error pada `po_number` (purchase-order.shared.ts:788–790). api.md:102 mensyaratkan 409 tanpa field untuk nomor otomatis.
  fix: Tugaskan pemetaan 409 tanpa field untuk approve dan submit pada T7. Ganti fixture konflik dengan tes yang memicu guard setelah pembacaan kandidat, lalu periksa kode, field, rollback, dan nilai yang dipilih saat retry.

- id: P1-F4
  severity: medium
  rule: T01, T02, T07, T11, L268
  path: docs/plans/2026-12-02-po-number-format.md:50
  evidence: README.md:352 mensyaratkan tes route AC56 dan tes UI. T12 hanya menamai tes UI, sedangkan T8 melewatkan AC56. README.md:381 mensyaratkan AB4 pada dua lapisan. T4 menamai tes SQL, sedangkan T8 melewatkan AB4 pada route. Tes SQL tidak memeriksa respons HTTP 409 ketika dua amend fragrance memakai `030` pada tanggal berbeda.
  fix: Petakan AC56 dan bagian route AB4 ke tes amend yang dijalankan T8. Periksa rollback saat seri penuh serta tepat satu pemilik nilai setelah dua permintaan paralel.

- id: P1-F5
  severity: medium
  rule: L007, L217, L268
  path: docs/plans/2026-12-02-po-number-format.md:55
  evidence: `ui.md:79–81` menautkan AC23 ke pencil dan teks `Nomor lama`, serta AC37 ke nomor tersimpan di judul. AC23 dipetakan ke T12, tanpa pemeriksaan header yang dimiliki T13. AC37 hanya muncul di Verification T8. Untuk AC71, T7 memeriksa urutan API dan T13 memeriksa pemetaan URL, tanpa tes render kolom yang dirujuk ui.md:214.
  fix: Petakan setiap hasil yang dirender ke tes UI di T13. Tentukan assertion untuk pencil dan alias AC23, nomor lama dan legacy AC37, serta nilai dan urutan kolom AC71.

- id: P1-F6
  severity: medium
  rule: S11, FS10, FQ07, L121
  path: docs/plans/2026-12-02-po-number-format.md:54
  evidence: N6 memindahkan pengiriman kunci amend ke converter, tetapi tidak mencantumkan `po-amend-flags.test.ts:12–30`. Tes ini memanggil converter tanpa kunci dan memakai persamaan payload penuh. Menambah input wajib atau menambahkan kunci pada hasil converter mematahkan panggilan atau assertion tersebut. T16 menjalankan seluruh logic PO belakangan, ketika kepemilikan T16 melarang perubahan file FE.
  fix: Tugaskan perubahan dan eksekusi tes tersebut pada T12. Petakan juga tes kunci untuk amend non-penomoran, termasuk amend yang hanya mengubah flag.

- id: P1-F7
  severity: medium
  rule: FS12, FQ08
  path: docs/plans/2026-12-02-po-number-format.md:53
  evidence: flow.md:169–179 mewajibkan pemeriksaan setiap kode yang mengakhiri status tidak pasti sebelum implementasi. T11 menamai jalur FQ08 1–4, tetapi tidak menugaskan pemeriksaan daftar kode atau uji resend yang mengakhiri status. Contohnya, resend setelah submit sukses dapat menerima `FORBIDDEN` sebelum replay (approval.service.ts:131–134). Respons itu tidak membuktikan bahwa efek awal gagal.
  fix: Tetapkan pemilik dan bukti pemeriksaan daftar kode per command. Uji satu kode yang hanya muncul setelah replay dan satu penolakan sebelum replay, dengan status akhir yang sesuai.

- id: P1-F8
  severity: medium
  rule: D01, D13, L085
  path: docs/plans/2026-12-02-po-number-format.md:81
  evidence: T4 memverifikasi database dev dan test, tetapi rencana belum menugaskan rehearsal pada clone produksi yang diminta data.md:151–153. O4 juga mewajibkan pembandingan checksum migrasi terpasang dengan file SQL (orchestrator/SKILL.md:121–123). `migrate status` saja tidak mencatat pembandingan itu.
  fix: Tambahkan pembandingan checksum ke T4. Beri pemilik dan bukti untuk rehearsal clone yang diotorisasi, termasuk kesetaraan nomor tersimpan sebelum dan sesudah migrasi.

- id: P1-F9
  severity: medium
  rule: flow §1.8, orchestrator O7
  path: docs/plans/2026-12-02-po-number-format.md:36
  evidence: Rencana menempatkan full gate di `branch-finish`. T22 meminta CODE branch APPROVED dan T24 baru menjalankan `branch-finish`. O7 (orchestrator/SKILL.md:201–222) mewajibkan baseline kedua verify skill dan parity strict sebelum CODE branch review. Tanpa baseline itu, review dapat mendahului deteksi regresi pada kode hasil integrasi.
  fix: Jalankan baseline O7 sesudah T16 dan commit records, sebelum CODE branch review. Pakai ulang buktinya pada `branch-finish` sesuai aturan perubahan metadata.

- id: P1-F10
  severity: low
  rule: D09, T09
  path: docs/plans/2026-12-02-po-number-format.md:50
  evidence: N3 menetapkan satu query alokasi dan flow.md:124–125 menetapkan `number_series` dari supplier yang sudah dimuat. Verification T8 belum membuktikan bentuk query pada detail dengan satu dan banyak baris sebagaimana testing-policy.md:15. Tes nilai respons dapat tetap lulus jika mapper menambah lookup per baris.
  fix: Catat pemeriksaan D09 pada T8. Buktikan bahwa detail memakai supplier yang sudah dimuat, query tidak bertambah per baris, dan list tidak memuat `number_series`.

- id: P1-F11
  severity: low
  rule: DS-A02, FU05
  path: docs/plans/2026-12-02-po-number-format.md:55
  evidence: T13 memeriksa komponen terhadap Elements dan matriks izin. T21 meminta hasil black box per AC. Keduanya belum meminta bukti visual desktop dan mobile (DESIGN.md:869–874). Contohnya, tes keberadaan pencil dapat lulus saat fokus keyboard gagal pindah ke Tanggal PO atau sheet terpotong pada layar sempit.
  fix: Tambahkan verifikasi fokus keyboard dan bukti visual desktop serta mobile pada tugas FE atau QA. Jika memakai browser, ikuti persetujuan dalam testing-policy.md:67–74.

Coverage: [Certain] Saya meninjau commit `0b50d03a8`, seluruh rencana, lima dokumen modul, dan delta setelah DESIGN r6. Saya memeriksa BR1–BR17, AC1–AC74, AB1–AB13, kepemilikan, urutan task, aturan backend dan frontend, DESIGN.md, testing-policy, dan flow §5, §6.2–6.4, §7. Saya memeriksa kode approve, submit, amend, registry, replay, kontrak, detail UI, pemanggil, dan konfigurasi suite. T4 mempertahankan field lama dan membuat field respons baru opsional. Kedua track bergantung pada T6, dan glob suite cocok dengan file tes yang disebutkan. Pemeriksaan integritas mencakup replay per aktor, lock dan konflik penomoran, serta bentuk query alokasi dan detail.
Limitations: Review statis dan baca-saja. Uji runtime, gate, smoke, dan rehearsal migrasi berada di luar lingkup.
```

## Dispositions (author, `claude:claude-opus-5-5`)

Every claim was checked against the code. No fix changes a business rule or the scope; the
user's start bundle answer (2026-12-02: approval, execution mode 1) stays valid.

| ID | Severity | Disposition | Evidence and fix |
|---|---|---|---|
| P1-F1 | medium | Accepted | Confirmed: `amend.service.ts:111` calls `takePurchaseDocumentNumber(tx, "PO", ...)`. Fix: N3 keeps the `PO` branch in T7; T8 narrows the formatter and lists `purchase-document-number.shared.ts` |
| P1-F2 | medium | Accepted | Fix: N4 fixes the T8–T16 window: the amend service refuses any request with the root `po_number` with 400 and no write; T8 tests that no partial save happens |
| P1-F3 | medium | Accepted | Confirmed the fixture at `po.approval.test.ts:229-268` and the field of `numberTakenError()`. Fix: N3: T7 maps the automatic guard conflict to 409 without a field and replaces the fixture with a held-lock test that reaches the guard after the search, with rollback and retry |
| P1-F4 | medium | Accepted | Fix: T8 runs AC56 at the route and the route part of AB4 with one owner of `030` |
| P1-F5 | medium | Accepted | Fix: T13 asserts AC23 (pencil and "Nomor lama"), AC37 (title of an old and a legacy number), and the AC71 column order (`po-list.test.tsx`) |
| P1-F6 | medium | Accepted | Confirmed `po-amend-flags.test.ts:12-30`. Fix: T12 owns it and tests the key on a flags-only amend |
| P1-F7 | medium | Accepted | Fix: T11 first checks the code list against each service and records it; its tests cover one ending code and a `FORBIDDEN` resend that stays uncertain |
| P1-F8 | medium | Accepted | Fix: T4 compares the migration checksum (O4); new task T25 rehearses the migration on a local restore of the development clone and records AC36 before and after |
| P1-F9 | medium | Accepted | Fix: N7 places the O7 baseline (both verify skills, parity strict) after T16 and T19 and before the CODE branch review; T22 needs it |
| P1-F10 | low | Accepted | Fix: N4 adds the D09 query count of the detail (one line and many lines) and the list without `number_series` |
| P1-F11 | low | Accepted | Fix: T13 tests the focus on "Tanggal PO"; T21 records desktop and 375 px evidence, with a browser run only after the user says yes |

Candidate lessons: none new. P1-F1 is the rule of L104 (list every caller before a shared function changes).
