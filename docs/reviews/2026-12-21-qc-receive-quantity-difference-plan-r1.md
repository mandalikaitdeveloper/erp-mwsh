# PLAN review r1 — qc receive quantity difference

- Reviewed commit: `7b588aba7`
- Reviewer: Codex CLI, model gpt-6.3-astra, effort high, `codex exec -s read-only`
- Author: Claude Code (claude:claude-opus-5-5)

## Reply

Verdict: REVISE

Summary: [Certain] Rencana pada commit `7b588aba7` memiliki dua temuan high yang menghambat implementasi notifikasi. Kontrak `NotificationSource` belum mendukung receipt, dan N4 tidak mengambil snapshot referensi yang diperlukan BR1 serta BR8. Urutan verifikasi, cakupan pengujian, dan prosedur serah terima juga perlu diperbaiki.

Findings:
- id: F1
  severity: high
  rule: A08, L167, L585, flow §6.3
  path: docs/plans/2026-12-21-qc-receive-quantity-difference.md:50
  evidence: [Certain] T8 memanggil `notifyAccounts` dengan sumber `receipt_id`. `apps/api/src/lib/notification.ts:8-13` hanya menerima `payment_id` atau `count_id`. T8 dan tabel Ownership baris 117 tidak mencantumkan file tersebut. Pemanggilan baru gagal typecheck.
  fix: Tambahkan `apps/api/src/lib/notification.ts` ke T8 dan `May write` BE. Perluas `NotificationSource` dengan sumber receipt. Verifikasi ketiga sumber melalui tes dan typecheck API.

- id: F2
  severity: high
  rule: BR1, BR4, BR8, S13, AC20, AC25
  path: docs/plans/2026-12-21-qc-receive-quantity-difference.md:98-100
  evidence: [Certain] N4 menyebut `sj_qty` dan `allocated_qty` dalam nested select, tetapi melewatkan `receive_reference_qty`. `data.md:51-61` mewajibkan snapshot tersebut. `incoming.receive.service.ts:309-318` mengosongkan alokasi. Dengan SJ 150, alokasi 100, dan penerimaan 80, referensi yang benar adalah 100. Kedua kolom dalam N4 menghasilkan selisih yang salah.
  fix: Pilih `receive_reference_qty` untuk setiap item. Gunakan snapshot tersebut untuk menghitung selisih dan mendeteksi item yang tidak datang. Pilih juga `tracking_shipment.slug` dan pertahankan urutan item Incoming sesuai `internal/incoming-read.shared.ts:63-64`.

- id: F3
  severity: medium
  rule: L007, L268, feature-plan Task rules 1 dan 3
  path: docs/plans/2026-12-21-qc-receive-quantity-difference.md:50-51
  evidence: [Certain] T8 harus membuktikan AC6, AC7, AC15, AC20, dan AC25 sebelum T9 mengimplementasikan pembacaan notifikasi. `notification.service.ts:68-77` belum mengembalikan `receive_difference`. Tabel notifikasi hanya menyimpan sumber. Isi notifikasi berasal dari pembacaan tersebut.
  fix: Pisahkan verifikasi penulisan dan pembacaan. T8 membuktikan penerima, sumber, jumlah baris, transaksi, dan replay. T9 membuktikan seluruh nilai DTO untuk AC6, AC7, AC15, AC20, AC23, dan AC25. Jalankan kembali tes terkait setelah T9.

- id: F4
  severity: medium
  rule: H01, FT02, FD01, BR3
  path: docs/plans/2026-12-21-qc-receive-quantity-difference.md:55
  evidence: [Certain] `apps/web/src/features/qc/incoming/incoming.service.ts:51-57` memilih field item secara eksplisit. Daftar tersebut tidak memuat `confirm_over_tolerance`. `use.incoming.ts:87` menurunkan tipe payload dari service itu. T13 tidak mencantumkan service maupun tes multipart. Backend juga mempunyai tipe eksplisit `ReceiveIncomingInput` pada `incoming.receive.service.ts:59-74`.
  fix: Tambahkan `incoming.service.ts` dan `incoming.service.test.ts` ke T13. Perbarui kedua tipe input dari kontrak shared. Uji JSON pada bagian multipart `payload` untuk setiap batch yang dikonfirmasi dan item yang tidak memerlukan konfirmasi.

- id: F5
  severity: medium
  rule: BR2, BR3, S10, AB2
  path: docs/plans/2026-12-21-qc-receive-quantity-difference.md:85-91
  evidence: [Certain] N2 mengatakan pemeriksaan alasan tetap berjalan lebih dahulu. `purchase.coverage.utils.ts:59-62` justru mengembalikan `OVER_TOLERANCE` sebelum memeriksa `hasReason`. Urutan pemeriksaan hasil classifier pada service tidak mengubah hasil itu. Jika 125 kg dikonfirmasi tanpa alasan, pemeriksaan konfirmasi saja dapat meloloskan permintaan.
  fix: Tetapkan urutan classifier secara eksplisit. Periksa referensi, lalu alasan setiap batch, kemudian toleransi. Uji 125 kg tanpa alasan dengan flag true dan tanpa flag. Keduanya harus menghasilkan 400 tanpa receipt.

- id: F6
  severity: medium
  rule: T02, T08, L268, AC4, AC17, AC18, AC24, AC27
  path: docs/plans/2026-12-21-qc-receive-quantity-difference.md:49-50
  evidence: [Certain] T7 hanya mencantumkan dua suite service. `incoming.receive.test.ts:158-162` dan `incoming.direct-receive.test.ts:287` memanggil service langsung. `incoming.controller.ts:61-72` memvalidasi multipart sebelum service. Pengujian service tidak membuktikan flag diterima parser, batas schema, atau bentuk respons HTTP 422. README menetapkan route test untuk kasus tersebut.
  fix: Tambahkan `apps/api/src/test/qc/incoming/incoming.routes.test.ts` ke Files dan Verification. Gunakan `app.request` untuk memeriksa status, kode, `details.items`, konfirmasi parsial, konflik replay, pecahan FG, dan batas maksimum. Pertahankan kasus 401 dan 403.

- id: F7
  severity: medium
  rule: S11, T07, T08, L464, AB1
  path: docs/plans/2026-12-21-qc-receive-quantity-difference.md:49-50
  evidence: [Certain] T7 menyebut AC18 dan T8 menyebut AC12 serta AB1 secara berkelompok. Tidak ada kasus bernama untuk kompatibilitas hash sebelum perubahan. `api.md:34-35` mewajibkan hash lama tetap berlaku. Tes replay yang membuat kedua permintaan dengan implementasi baru tetap lulus jika hash lama berubah.
  fix: Tambahkan fixture hash lama untuk permintaan tanpa flag. Uji flag false, perubahan flag true menjadi tidak ada, replay serial, dan dua permintaan paralel identik. Periksa satu receipt, satu posting stok, satu notifikasi per penerima, dan nilai `replayed`.

- id: F8
  severity: medium
  rule: BR5, S05, S09, L268, AB4
  path: docs/plans/2026-12-21-qc-receive-quantity-difference.md:50-51
  evidence: [Certain] AC9 mencakup aktor, akun suspended, dan akun tanpa izin kategori. Kasus tersebut tidak membuktikan pengecualian orang di balik act-as pada penerimaan. `incoming.count-notification.test.ts:100-106` hanya membuktikannya untuk count. AB4 juga dapat lulus dengan daftar kosong karena penerima tidak pernah memperoleh baris.
  fix: Tambahkan kasus penerimaan act-as dengan kedua akun memenuhi izin penerima. Tambahkan akun dengan izin kategori tanpa `tracking:read`. Untuk AB4, buat notifikasi yang sah, cabut izin kategori, lalu periksa daftar, unread count, dan penolakan mark-read tanpa perubahan data.

- id: F9
  severity: medium
  rule: L007, L217, L268, L471, AB3
  path: docs/plans/2026-12-21-qc-receive-quantity-difference.md:55-58
  evidence: [Certain] AB3 hanya muncul dalam kelompok `AB1–AB5` pada T21. README:185 meminta logic test untuk salah input 1000 terhadap 100. T14 dan T15 juga belum memetakan tampilan AC7, AC19, AC20, dan AC25 secara lengkap. `ui.md:114-117` menetapkan empat keadaan tanpa kasus verifikasi tersendiri.
  fix: Beri setiap kasus nama dan hasil yang dapat diperiksa. Sertakan salah input 1000, dialog setelah resend 422, kekurangan, item absen tanpa shipment, unit kosong, kondisi sibuk, dan penolakan selain konfirmasi. Uji juga pengiriman setelah `Simpan` serta ketiadaan permintaan sebelum konfirmasi.

- id: F10
  severity: medium
  rule: L120, L174, L217, AC21
  path: docs/plans/2026-12-21-qc-receive-quantity-difference.md:57
  evidence: [Certain] T15 mencantumkan `notification-bell.badge.test.tsx`, tetapi perintahnya hanya memilih `notification-bell.test.tsx`. `apps/web/src/test/layout/topbar.test.tsx:23-25,44-51` juga masih menetapkan `tracking:write` dan belum memiliki pemilik dalam rencana. Mock `has` pada `notification-bell.test.tsx:17-18` mengabaikan key. Tes tersebut dapat lulus meski komponen masih memeriksa key lama.
  fix: Tambahkan tes topbar ke T15 serta Ownership FE. Jalankan ketiga file melalui `test:ui`. Gunakan mock yang memeriksa key aktual. Pisahkan akun read-only, write-only, tanpa izin, serta jumlah unread nol dan satu.

- id: F11
  severity: medium
  rule: L091, flow §6.4
  path: docs/plans/2026-12-21-qc-receive-quantity-difference.md:46
  evidence: [Certain] Checkout ini merupakan Git worktree. T4 membatasi `test:setup` pada checkout utama, tetapi tidak memberikan perintah migrasi database uji worktree. `docs/ai-development-flow.md:370-371` menjelaskan bahwa Prisma menggunakan `.env`. Akibatnya, `test:migration` dapat membaca database uji yang belum menerima kedua migrasi.
  fix: Nyatakan target database development dan `_test` secara terpisah. Jalankan `env DATABASE_URL=<worktree-test-url> bunx prisma migrate deploy` dari `apps/api` sebelum `test:migration`. Verifikasi status migrasi kedua target.

- id: F12
  severity: medium
  rule: D11, D13, L268, L471, L483, L527
  path: docs/plans/2026-12-21-qc-receive-quantity-difference.md:52
  evidence: [Certain] T10 menyebut tiga cabang CHECK secara umum. Tidak ada kasus bernama untuk sumber ganda, sumber kosong, kombinasi tipe yang salah, atau data lama. `notifications.migration.test.ts:5-8` berjalan setelah migrasi diterapkan. Suite itu sendiri tidak membuktikan keberhasilan upgrade dengan baris lama.
  fix: Pertahankan BE sebagai pemilik tes migrasi. Tambahkan matriks sumber valid dan invalid, FK lintas PO, Restrict, keunikan, indeks, serta referensi null, nol, dan negatif. Tambahkan bukti upgrade pada schema sementara yang berisi notifikasi payment dan count lama.

- id: F13
  severity: medium
  rule: flow §6.2 langkah 2, L111, L290
  path: docs/plans/2026-12-21-qc-receive-quantity-difference.md:46,67-69
  evidence: [Certain] T4 memasukkan `apps/api/src/test/setup.ts` ke commit contract lock. `docs/team.md:283` memang menetapkan ARC sebagai pemilik file tersebut. Namun, `docs/ai-development-flow.md:326-327` melarang penulisan di bawah `apps/api/src/` dalam lock. Kepemilikan file dan batas commit merupakan dua aturan berbeda.
  fix: Pertahankan migrasi, enum, dan schema shared dalam satu commit T4. Tambahkan tugas ARC terpisah untuk reset database setelah lock dan sebelum pengujian yang menghasilkan notifikasi receipt. Verifikasi urutan penghapusan terhadap FK Restrict.

- id: F14
  severity: medium
  rule: docs/team.md Hand-offs, L477, flow §5 dan §7
  path: docs/plans/2026-12-21-qc-receive-quantity-difference.md:35-37,46-48,54-61
  evidence: [Certain] Rencana menyatakan tidak ada branch dan PR per track. `docs/team.md:299-306,343-345` mewajibkan keduanya dalam team mode. Pengecualian pemegang posisi yang sama pada `docs/team.md:105-109` mengatur reviewer. Rencana juga melewatkan commit persetujuan dan pemilik transisi PRD `planned`, `contract-locked`, serta `built`.
  fix: Selaraskan eksekusi inline dengan serah terima team mode. Rencanakan branch dan PR per track dari SHA kontrak. Tambahkan tugas ARC untuk commit persetujuan, perubahan status PRD, dan integrasi kedua track. Hormati keputusan `stop before push` pada langkah yang memerlukan publikasi.

- id: F15
  severity: medium
  rule: docs/team.md Hand-offs, flow §7
  path: docs/plans/2026-12-21-qc-receive-quantity-difference.md:35,61-65,131
  evidence: [Certain] T20 dan T21 sama-sama bergantung langsung pada T19. CODE branch review ditempatkan dalam T21, sedangkan full gate dijadwalkan melalui `branch-finish` setelah sign-off T23. `docs/team.md:300` menetapkan urutan records, full gate QA, CODE branch review, kemudian laporan QA.
  fix: Jadikan full gate QA dan persetujuan CODE branch review sebagai prasyarat T20 dan T21. Catat hasilnya dalam ledger. Gunakan kembali hasil tersebut pada `branch-finish` jika hanya metadata yang berubah.

- id: F16
  severity: low
  rule: L007, L167, L174, L227
  path: docs/plans/2026-12-21-qc-receive-quantity-difference.md:90-97,150
  evidence: [Certain] Ledger ARC hanya menyatakan cakupan BR1–BR8 dan AC1–AC15. Desain yang disetujui memiliki BR9 dan AC16–AC28. N2 juga melewatkan assertion lama pada `incoming.receive.test.ts:155-165` dan `incoming.direct-receive.test.ts:350-358`. N3 menunda pencatatan caller, padahal keduanya sudah terlihat pada `incoming.count.service.ts:84` dan `incoming-count-posting.shared.ts:372`.
  fix: Perbarui catatan self-review berdasarkan desain terakhir. Sebutkan kedua assertion 400 yang harus berubah menjadi 422. Catat kedua caller count dan pengujian yang mempertahankan perilaku koreksi.

Coverage: [Certain] Commit `7b588aba7`. Saya memeriksa seluruh rencana T1–T23, N1–N6, Ownership, Execution Context, dan Ledger. Saya membaca kelima dokumen desain serta memetakan BR1–BR9, AC1–AC28, dan AB1–AB5. Pemeriksaan mencakup `AGENTS.md`, `CLAUDE.md`, Path ownership, Hand-offs, flow §5, §6.2–§6.4, §7, `feature-plan` dan `plan-checks.md`. Saya membaca seluruh file dan rentang kode yang diminta. Saya juga memeriksa helper notifikasi, classifier, Prisma, controller multipart, service frontend, fixture, tes terkait, script paket, dan konfigurasi Vitest. L111, sifat aditif L212, perintah typecheck L247, dependensi FE setelah T6, serta kepemilikan tes migrasi oleh BE sudah sesuai. Semua baris tugas memiliki kolom REQUIRED SKILL dan Verification.

Limitations: [Certain] Review ini bersifat statis. CodeGraph dan indeks lokal tidak tersedia, sehingga saya menelusuri caller melalui pencarian sumber. Sesuai instruksi, saya tidak menjalankan tes, gate, migrasi, atau browser. Saya tidak mengubah, membuat, atau menghapus file.
## Dispositions

All 16 findings were checked against the code and the team rules and accepted. The plan is rewritten (T1–T28, N1–N8).

- F1: accepted. T9 owns `apps/api/src/lib/notification.ts` and adds the receipt source (N3).
- F2: accepted. N4 reads `receive_reference_qty`, the shipment slug, and the Incoming item order.
- F3: accepted. T11 proves the rows; T12 proves the DTO values.
- F4: accepted. T16 owns the web `incoming.service.ts` and its multipart test; N2 and N6 name both input types.
- F5: accepted. N2 sets the classifier order: reference, reason, then tolerance. AB2 runs with and without the flag.
- F6: accepted. T10 adds `incoming.routes.test.ts` for the HTTP cases, 401 and 403 kept.
- F7: accepted. T10 replays an old-hash request; T11 runs serial and parallel replays.
- F8: accepted. T11 adds act-as and a category key without `purchase:tracking:read`; T12 runs AB4 on a real row.
- F9: accepted. T16 and T17 name each UI case (AB3, AC19, AC27, AC28, busy, refusal, no request before "Simpan").
- F10: accepted. T18 runs three files, owns `topbar.test.tsx`, and uses a key-aware mock.
- F11: accepted. T6 and N8 migrate the worktree databases with `env DATABASE_URL`; no `test:setup`.
- F12: accepted. T13 and N5 add the source matrix and the upgrade case.
- F13: accepted. The test reset moves to its own ARC task T7 after the lock T6.
- F14: accepted. Track branches and worktrees per team mode; ARC tasks for approval (T5), integration (T21), and the PRD
  statuses. The track PR conflicts with `Finish: stop before push`; the start bundle asks the user (`Track PR mode`).
- F15: accepted. T24 runs the full gate and the CODE branch review before the QA report tasks.
- F16: accepted. The ARC self-review row covers BR1–BR9 and AC1–AC28 and names the old assertions and the count callers.

Candidate lessons: F1 (a plan that extends a lib type without owning the lib file). Covered by L167 (grep the write repo-wide); no new lesson.
