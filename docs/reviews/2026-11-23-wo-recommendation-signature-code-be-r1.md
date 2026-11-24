# Code review be r1 — wo-signature

- Reviewed SHA: 24598a172a3d79dc635049ba40a9a5a0be51e6f0 (track `feature/wo-recommendation-signature-be`, diff from fork `8bd56b2c73f34c0f54f9d4dfe1f7df5b62630325`)
- Reviewer: codex:gpt-6-luna, effort medium, read-only, 5 slices (rule 8)
- Date: 2026-11-24
- Result: REVISE (be1: 1 medium); be2–be5 APPROVED; 1 low (be4)

## Slice be1

Verdict: REVISE  
Summary: [Certain] Ada satu temuan medium: fingerprint RM_GROUP memasukkan koreksi RM yang tidak memiliki Work Order dalam unit. Ini membuat perubahan koreksi di luar isi unit dapat mengubah fingerprint dan menandai tanda tangan stale.

Findings:
- id: F1
  severity: medium
  rule: BR9
  path: apps/api/src/modules/application/forecast/internal/sign-off/sign-off-content.shared.ts:56
  evidence: Query mengambil semua koreksi bulan itu, lalu baris Work Order dan koreksi difilter hanya berdasarkan planning group di baris 91. Contoh: RM A memiliki Work Order di FFO, RM B juga masuk FFO tetapi tidak punya Work Order; koreksi RM B ikut fingerprint. Ini bertentangan dengan flow.md baris 37 dan BR9, yang membatasi koreksi ke RM dari Work Order unit.
  fix: Batasi query koreksi RM_GROUP pada RM yang memiliki Work Order General dalam bulan tersebut, lalu tambahkan tes bahwa koreksi RM tanpa Work Order tidak mengubah fingerprint.

Coverage: Diff dibaca lebih dahulu. Saya memeriksa AGENTS.md, plan T7–T13, BR9 dan tabel unit di module docs, aturan backend yang relevan, security evidence, serta keenam file slice. Saya meninjau idempotency, race conditions, N+1, pemakaian kontrak shared, dan cakupan tes slice.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Tes route untuk 401/403 dan otorisasi berada di slice lain, sehingga tidak saya nilai sebagai temuan slice ini.

## Slice be2

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice BE2. Route, kontrak bersama, activity log, dan cakupan test yang diperiksa sesuai dengan rencana dan aturan terkait.

Findings:
- none

Coverage: [Certain] Membaca diff lebih dulu; memeriksa AGENTS.md, plan T7–T13, katalog rules, checklist backend-code-review/backend-security-review/backend-auth, serta bagian relevan README, ui.md, api.md, dan flow.md. Membuka setiap berkas slice, termasuk implementasi sign-off bersama untuk menilai fingerprint, replay, race, dan query; memeriksa test 401/403, act-as, validasi, dan activity log.

Limitations: Tidak menjalankan test atau gate sesuai instruksi. Review terbatas pada slice BE2; slice lain ditinjau terpisah.

## Slice be3

Verdict: APPROVED  
Summary: **[Certain]** Tidak ditemukan temuan high atau medium pada slice Discontinue. Route memakai permission yang sesuai, menolak act-as pada operasi tulis, dan mendelegasikan integritas tanda tangan ke layanan bersama.

Findings:
- Tidak ada.

Coverage: `discontinue.route.ts`, seluruh berkas `sign-off` pada slice, dan tes route; plan T9 dan aturan BR3, BR6–BR9, BR16, BR18–BR19 serta AB1–AB4; katalog backend-dev-flow dan checklist backend-code-review, backend-security-review, backend-auth. Saya juga menelusuri implementasi dan tes layanan bersama untuk race paralel, revoke, serta akses data approver tanpa N+1.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa slice BE lain atau keseluruhan branch.

## Slice be4

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice ini. Ada satu temuan low terkait nilai email aktor dalam teks log aktivitas; tes dan gate tidak dijalankan sesuai instruksi.

Findings:
- id: F1
  severity: low
  rule: S26 (L139)
  path: apps/api/src/modules/application/prodev/sign-off/sign-off.controller.ts:30
  evidence: `actor.email` disisipkan langsung ke string deskripsi aktivitas di baris 30 dan 39. Aturan S26 meminta nilai pengguna tidak dimasukkan ke teks pesan log.
  fix: Hapus karakter kontrol dari email sebelum membentuk deskripsi, atau simpan email sebagai metadata log.

Coverage: Membaca diff lebih dulu, keenam file slice, AGENTS.md, baris T7–T13, README BR1–BR19/AC1–AC35/AB1–AB6, serta bagian relevan ui.md, api.md, dan flow.md. Meninjau aturan backend-dev-flow, checklist backend-code-review, backend-security-review, dan backend-auth. Memeriksa autentikasi 401/403, permission, act-as, kontrak bersama, aktivitas log, skenario idempotensi, race condition, dan N+1 menggunakan kode slice serta security evidence track.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak meninjau slice track lain; security evidence yang dibaca adalah bukti track, bukan verifikasi independen.

## Slice be5

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice be5. Rute approver memakai permission dan validasi query; perubahan snapshot mengikuti BR11 dan BR13.

Findings:
- No findings.

Coverage: [Certain] Membaca diff terlebih dahulu; AGENTS.md; plan T11–T13; bagian BR11, BR13–BR16, AC19–AC25, AB4, serta bagian API dan flow yang relevan; security evidence track; aturan backend dan checklist CODE, security, serta auth. Memeriksa seluruh tujuh file sumber dan tiga file tes slice yang disebutkan. Meninjau otorisasi, kontrak shared, idempotensi, race conditions, N+1, dan cakupan tes 401/403.

Limitations: [Certain] Tidak menjalankan tes, gate, atau security scan sesuai instruksi. Review terbatas pada slice be5; slice lain tidak diperiksa.

## Dispositions

- be1 F1 (medium): accepted. flow.md limits correction tuples to the RMs of the unit Work Orders; the code reads every correction of the month. Fix dispatch: restrict the read, same check on PRODEV, test first.
- be4 F1 (low, S26): accepted and widened to the three sign-off controllers. `logActivity` already stores the actor (`lib/activity-logger.ts` `auditIdentityOf`); the description drops the email.
