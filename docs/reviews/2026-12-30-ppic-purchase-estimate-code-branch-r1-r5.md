# CODE review — whole branch, rounds 1–5

- Reviewer: codex:gpt-6-luna, effort high, `codex exec -s read-only`, review worktree rv (detached)
- Round 1 at `25125bec6b` (diff `abb5cda1d3..25125bec6b`, tests excluded, deleted files by name): w1 contract and data, w2 backend modules, w3 Estimasi Pembelian page, w4 web take-down, w5 docs. w1–w4 APPROVED with 0 findings; w5 REVISE with 2 medium docs findings.
- Rounds 2–5 on the docs delta only: r2 at `9d51dfd735` (1 medium: legacy endpoint table), r3 at `051612fef5` (1 medium: prose around it), r4 at `5860ca7876` (1 finding labeled high; orchestrator disposition low by impact: a history note in the PU1 PRD row), r5 at `2aa6a672ec` APPROVED.
- Fixes: `9d51dfd735`, `051612fef5`, `34180e0eec`, `5860ca7876`, `2aa6a672ec` (docs only; the orchestrator owns the docs track, plan §Ownership).

## c1wb-w1

Verdict: APPROVED  
Summary: [Certain] Saya tidak menemukan temuan high atau medium pada kontrak, migrasi, skrip pemindahan legacy, atau penghapusan kandidat WO dalam cakupan slice ini.

Findings:
- Tidak ada.

Coverage: AGENTS.md (skim); `.agents/prompt-review.md`; seluruh diff: baris 1–200, 201–400, 401–600, dan 601–712. Membaca penuh baris plan T6, T7, T13, T14, T15, T16, T37, dan T39. Memeriksa module docs `README.md`, `ui.md`, `api.md`, `data.md`, `flow.md`; file kontrak yang berubah; migrasi M1–M4; `recommendation-legacy-move.ts`; helper alur legacy; dan pencarian repo-wide untuk import atau route kandidat yang tersisa. Meninjau aturan backend terkait D/J/S, checklist backend code review dan security review, serta ketentuan idempotensi, race, dan N+1.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan ini tidak menggantikan bukti hasil tes worker; file tes tidak dibaca karena tidak termasuk diff tersimpan dan tidak diperlukan untuk mendukung temuan.
## c1wb-w2

Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan high atau medium pada fokus lintas modul yang diperiksa. Batas baris estimasi, akses route, kalkulasi harga, reset WO, dan penghapusan endpoint lama selaras dengan aturan yang ditinjau.

Findings:
- Tidak ada.

Coverage: AGENTS.md (skim); `.agents/prompt-review.md`; aturan dan checklist backend; seluruh diff `/tmp/ppic-purchase-totals/review/c1wb-w2.diff`, dibaca dalam rentang 1–200, 201–400, 401–600, 601–800, 801–1000, 1001–1200, 1201–1400, dan 1401–1446; module docs `README.md`, `ui.md`, `api.md`, `data.md`, `flow.md`; plan rows T8, T9, T10, T11, T14, T17, T18, T39; jalur estimate service/controller/route, reset WO, dan pencarian referensi production source untuk berkas yang dihapus. Fokus BR1–BR15, A02, A08, validasi dan izin route, batas 2.000 baris, query harga/alokasi, money rounding, serta alur legacy diperiksa.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak melakukan pemeriksaan penuh setiap baris OWASP atau membaca seluruh berkas yang disentuh; penilaian dibatasi pada fokus slice dan konteks yang diperlukan.
## c1wb-w3

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan medium atau high pada slice ini. Halaman, ekspor, print, dan route guard selaras dengan kontrak serta spesifikasi yang diperiksa.

Findings:
- Tidak ada.

Coverage: AGENTS.md (skim); `.agents/prompt-review.md`; diff lengkap: baris 1–200, 201–400, 401–600, 601–800, 801–935; `docs/modules/forecast/purchase-estimate/README.md` dan `ui.md`; plan rows T24, T25, T26, T27, T42; katalog frontend dan checklist `frontend-code-review`; bagian FS01, FS03, FU01–FU10, FQ04, DS-P01 dan aturan print/CSV; route, service, query, hook, search, format, state, komponen, CSV, dan print yang tercantum pada diff. Pencarian repo-wide tidak menemukan impor atau route aktif ke halaman Kandidat WO yang dihapus; referensi yang tersisa ada di tes dan dokumentasi Purchase PO.  

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa bukti runtime atau visual; T42 mencatat pemeriksaan visual dilakukan pada live QA.
## c1wb-w4

Verdict: APPROVED  
Summary: [Certain] Saya tidak menemukan temuan high atau medium pada slice ini. Penghapusan aksi legacy konsisten dengan aturan unit legacy selesai yang read-only; pemutusan invalidasi Kandidat WO konsisten dengan penghapusan layar dan query-nya.

Findings:
- Tidak ada.

Coverage: Diff lengkap `/tmp/ppic-purchase-totals/review/c1wb-w4.diff`, dibaca pada rentang 1–200, 201–400, 401–600, 601–800, 801–1000, 1001–1200, 1201–1400, 1401–1600, dan 1601–1754. Membaca `AGENTS.md` secara ringkas, `.agents/prompt-review.md`, katalog aturan frontend, checklist frontend code review dan security review, serta `docs/DESIGN.md`. Membaca kelima dokumen `docs/modules/forecast/purchase-estimate/` dan baris plan T21, T29, T30, T31, T42 secara penuh. Menelusuri referensi sisa untuk berkas dan simbol legacy yang dihapus; hanya menemukan string key literal pada tes, tes rute not-found, dan mock tes lama yang memeriksa ekspor sudah tiada. Memeriksa alur tanda tangan read-only, sidebar, scope izin, invalidasi query, serta dampak lintas Forecast RM, Discontinue, Prodev, PO, dan QC.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan meliputi diff yang diberikan dan pencarian repo-wide pada `apps/web/src`; tidak memverifikasi perilaku runtime.
## c1wb-w5

Verdict: REVISE  
Summary: [Certain] Dua bagian dokumentasi masih bertentangan dengan status dan perubahan yang sudah dicatat di branch. Keduanya perlu diselaraskan sebelum review disetujui.

Findings:
- id: c1wb-w5-F1
  severity: medium
  rule: -
  path: docs/modules/forecast/README.md:35
  evidence: Baris modul masih menyebut `designed (plan PENDING)`, sedangkan README fitur dan indeks modul menyebut implementasi selesai. T46 juga meminta status `implemented` pada setiap baris dokumentasi modul.
  fix: Ubah status baris ini menjadi implemented dan tautkan ke plan yang disetujui.
- id: c1wb-w5-F2
  severity: medium
  rule: -
  path: docs/modules/forecast/recommendation-approval/api.md:49
  evidence: Baris 46–48 menyatakan enam key kandidat telah dihapus dari registry dan role, tetapi baris 49–51 masih mengatakan key tersebut tetap di registry dan akan dihapus oleh chore Q38.
  fix: Hapus atau perbarui catatan lama agar sesuai dengan penghapusan pada job ini.

Coverage: Membaca AGENTS.md dan `.agents/prompt-review.md`; seluruh diff `/tmp/ppic-purchase-totals/review/c1wb-w5.diff` pada rentang 1–200, 201–400, 301–400, 401–600, 601–800, 801–1000, 1001–1200, dan 1201–1355; membaca baris plan T5, T7, T46; memeriksa status README forecast, README purchase-estimate dan runbook-nya, delta docs recommendation-approval dan draft-po-management, PRD, product-context, serta rujukan endpoint, key, error, dan batas baris pada kontrak dan implementasi.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa ulang bukti tes worker; laporan tes per-track tidak termasuk dalam cakupan ini.
## c2wb-w5

Verdict: REVISE
Summary: Dua temuan ronde pertama sudah diperbaiki, dan catatan Q38 kini jelas ditandai sebagai sejarah. Namun, tabel endpoint `recommendation-approval/api.md` masih menggambarkan beberapa POST sign-off yang telah dihapus sebagai endpoint aktif.

Findings:
- id: c2wb-w5-F1
  severity: medium
  rule: -
  path: docs/modules/forecast/recommendation-approval/api.md:262
  evidence: Tabel endpoint masih mencantumkan POST maker sign/revoke dan POST approver sign/revoke di baris 263 tanpa status “removed”; teks baru di baris 45–46 menyatakan rute POST tersebut sudah dihapus.
  fix: Tandai baris-baris POST sign-off sebagai dihapus atau hapus dari tabel endpoint aktif. Pertahankan keterangan bahwa hanya GET sign-off view yang tersisa.

Coverage: Membaca diff `/tmp/ppic-purchase-totals/review/c2wb-w5.diff` rentang 1–200 (mencakup seluruh diff 54 baris); membaca `AGENTS.md` dan `.agents/prompt-review.md`; membaca temuan serta disposisi pada `/tmp/ppic-purchase-totals/review/c1wb-w5.out`; membaca `docs/modules/forecast/purchase-estimate/README.md`, `ui.md`, `api.md`, `data.md`, dan `flow.md`; membaca baris plan T46 secara penuh; memeriksa perubahan pada recommendation-approval README dan API, termasuk keterangan BR14/BR15, riwayat Q38, dan tabel endpoint. Memastikan F1 dan F2 ronde sebelumnya telah diperbaiki.

Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Tidak membaca ulang implementasi atau laporan bukti tes worker karena cakupan ronde ini berfokus pada perubahan dokumentasi.
## c3wb-w5

Verdict: REVISE  
Summary: [Certain] Ronde ini menandai baris tabel sebagai dihapus dan memperbaiki temuan F1 sebelumnya. Namun, teks di sekitarnya masih menyebut endpoint dan aksi lama seolah aktif.

Findings:
- id: c3wb-w5-F1
  severity: medium
  rule: -
  path: docs/modules/forecast/recommendation-approval/api.md:251-260
  evidence: Setelah menyatakan tabel sebagai sejarah pada baris 249–250, teks menyebut “The old endpoints keep their keys” dan menjelaskan perilaku endpoint aktif pada baris 252–260. Baris 266–267 juga mengatakan lookup supplier dan panggilan add-to-draft berhasil. Ini bertentangan dengan keterangan bahwa endpoint tersebut dihapus dan menjawab 404.
  fix: Tandai paragraf dan kalimat setelah tabel sebagai sejarah, atau hapus klaim perilaku aktif yang sudah tidak berlaku. Periksa juga bagian dokumentasi terkait yang masih menyebut halaman atau endpoint tersebut aktif.

Coverage: Membaca `AGENTS.md` secara skim dan `.agents/prompt-review.md`; membaca seluruh diff `/tmp/ppic-purchase-totals/review/c3wb-w5.diff`, rentang 1–55; membaca disposisi F1 di `/tmp/ppic-purchase-totals/review/c2wb-w5.out`; membaca baris plan T46 secara penuh; memeriksa bagian `Legacy endpoints` yang berubah pada `docs/modules/forecast/recommendation-approval/api.md`, serta hasil pencarian rute dan halaman lama pada dokumen `recommendation-approval` dan `draft-po-management`. OWASP: n/a, slice hanya mengubah dokumentasi. Idempotensi, race, dan N+1: n/a, tidak ada perubahan implementasi pada slice.

Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Tidak memeriksa implementasi dan bukti tes worker karena ronde ini berfokus pada delta dokumentasi.
## c4wb-w5

Verdict: REVISE  
Summary: [Certain] Banner sejarah pada `api.md` sudah diperbaiki. Satu baris PRD di luar banner masih menyatakan halaman Kandidat WO lama dipertahankan.

Findings:
- id: c4wb-w5-F1
  severity: high
  rule: -
  path: docs/prd/README.md:146
  evidence: Baris aktif berstatus `qa` menyebut “old Kandidat WO page kept read-only”, padahal purchase-estimate BR14 menyatakan halaman dan rutenya dihapus. Baris ini berada di luar banner sejarah.
  fix: Perbarui baris PRD agar menyatakan halaman lama dihapus dan estimasi tersedia melalui alur baru.

Coverage: Membaca `AGENTS.md` secara skim dan `.agents/prompt-review.md`; membaca seluruh diff `/tmp/ppic-purchase-totals/review/c4wb-w5.diff` pada rentang 1–200 dan 201–400; membaca disposisi F1 di `/tmp/ppic-purchase-totals/review/c3wb-w5.out`; membaca baris T46 penuh di `docs/plans/2026-12-29-ppic-purchase-estimate.md`; memeriksa `docs/modules/forecast/purchase-estimate/README.md`, `api.md`, dan hasil pencarian rujukan halaman, endpoint, serta key lama di dokumen terkait. Banner dan tautan yang ditambahkan mengarah ke plan dan README purchase-estimate. Temuan sebelumnya pada paragraf endpoint lama tertutup oleh blok History. Aturan frontend/backend, UI, keamanan, serta integritas data tidak berlaku pada perubahan dokumentasi ini.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa ulang implementasi dan bukti tes worker; scope ronde ini adalah delta dokumentasi.
## c5wb-w5

Verdict: APPROVED  
Summary: [Certain] Temuan c4wb-w5-F1 sudah diperbaiki: baris PU1 kini menandai keterangan “kept read-only” sebagai riwayat dan menunjuk ke baris Estimasi Pembelian. Delta tidak menambah kontradiksi aktif berkeparahan tinggi.

Findings:
- Tidak ada.

Coverage: Membaca `AGENTS.md` (skim), `.agents/prompt-review.md`, seluruh diff `/tmp/ppic-purchase-totals/review/c5wb-w5.diff` pada rentang 1–200 (13 baris), dan disposisi `/tmp/ppic-purchase-totals/review/c4wb-w5.out`. Membaca penuh baris T46 di `docs/plans/2026-12-29-ppic-purchase-estimate.md`, lima dokumen `docs/modules/forecast/purchase-estimate/{README,ui,api,data,flow}.md`, serta konteks baris PRD terkait di `docs/prd/README.md`. Memeriksa status dan aturan BR12/BR14 serta keterangan PU1 yang diperbarui. Pemeriksaan aturan kode, keamanan, UI, dan integritas tidak berlaku pada delta dokumentasi ini.

Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Tidak memeriksa ulang implementasi maupun bukti tes worker; cakupan ronde ini adalah delta dokumentasi.
