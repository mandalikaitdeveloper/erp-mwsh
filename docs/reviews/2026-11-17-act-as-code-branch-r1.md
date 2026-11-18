# CODE review r1 — act-as, whole branch

Reviewed commit: 615a7663c2617d17faec4ab00d780279ef864cfa (branch feature/act-as)
Reviewer: Codex CLI 0.169.0, model gpt-6-luna, effort high, `codex exec -s read-only`, 13 slices (≤ 10 files each), two batches
Author: claude:sonnet workers (code), claude-opus-5-5 orchestrator (records docs)
Target: `git diff e5b289ec8692e633c25318e26048e64904bd32a1..615a7663c2617d17faec4ab00d780279ef864cfa` without the metadata files (plan, review records, lessons)

## Slice fe-s1-auth

Files: apps/web/src/lib/api.ts apps/web/src/features/auth/auth.bridge.ts apps/web/src/features/auth/auth.guard.ts apps/web/src/features/auth/auth.store.ts apps/web/src/features/auth/use.auth.ts apps/web/src/features/me/act-as/use.act-as-session.ts apps/web/src/test/auth/act-as-session.test.ts apps/web/src/test/auth/use.auth.act-as.test.tsx apps/web/src/test/auth/use.auth.logout-act-as.test.tsx apps/web/src/test/lib/api.act-as.test.ts

Verdict: REVISE  
Summary: **[Certain]** Jalur start, resume, end, path, dan bentuk respons sesuai dengan kontrak API yang diperiksa. **[Likely]** Request yang menerima 401 setelah sesi act-as kedaluwarsa dapat mengakhiri sesi di UI tanpa menulis entri akhir sesi yang diwajibkan BR11.

Findings:
- id: F1
  severity: medium
  rule: BR11
  path: apps/web/src/features/auth/auth.bridge.ts:21
  evidence: Skenario: timer kedaluwarsa tertunda, lalu request dengan token act-as menerima 401. `onActAsEnded` hanya memanggil `endActAsAtom`; tidak ada DELETE ke server. Middleware auth mempertahankan key sesi saat `expires_at` lewat, sehingga tidak ada entri LOGOUT. Timer berikutnya juga dibersihkan setelah state lokal berakhir.
  fix: Pada jalur 401, panggil jalur server yang menghapus dan mencatat hanya sesi kedaluwarsa yang cocok. Pastikan operasi itu tidak dapat menghapus sesi baru milik aktor yang sama.

Coverage: Membaca 10 file slice yang ditentukan; task T16–T17 pada plan; README BR1–BR14, AC1–AC29, AB1–AB11 dan keputusan H04/S14; `ui.md`, `api.md`, `data.md`, `flow.md`, ADR 0007; aturan backend/frontend dan checklist review kode serta keamanan. Memeriksa seam web–API untuk path grant dan sesi, metode, schema bersama, status respons, kode error, alur sesi, identitas audit, serta entri Postman act-as. Menilai idempotency, race, dan N+1 untuk slice ini.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak membuka review records, security evidence, plan ledger, atau file slice lain sesuai batas review.

## Slice fe-s2-me-client

Files: apps/web/src/features/me/act-as/act-as-format.ts apps/web/src/features/me/act-as/act-as.queries.ts apps/web/src/features/me/act-as/act-as.service.ts apps/web/src/features/me/act-as/use.act-as.ts apps/web/src/test/me/act-as/act-as-format.test.ts apps/web/src/test/me/act-as/act-as.queries.test.ts apps/web/src/test/me/act-as/act-as.service.test.ts apps/web/src/test/me/act-as/use.act-as.test.tsx

Verdict: REVISE  
Summary: [Certain] Ada dua celah alur sesi setelah grant dicabut atau token kedaluwarsa. Kontrak juga tidak selalu mengembalikan kode `ACT_AS_ENDED`, dan beberapa path di dokumen tidak menunjuk ke lokasi implementasi.

Findings:
- id: F1
  severity: medium
  rule: S01, BR10, BR11
  path: apps/api/src/modules/application/me/act-as/act-as.route.ts:21
  evidence: `POST /session/resume` memakai `requireActAsCapability`. Setelah grant dicabut, guard di [act-as.ts](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/act-as/apps/api/src/middleware/act-as.ts:27) mengembalikan 403 `ACT_AS_NOT_ELIGIBLE` sebelum service resume dapat menghapus sesi dan mencatat akhir. Saat reload, status masih mengembalikan sesi; lifecycle tetap memanggil resume dan menelan error itu.
  fix: Gunakan guard resume yang hanya menolak token act-as. Biarkan service resume memeriksa kelayakan, mengakhiri sesi yang tidak lagi berhak, dan mencatat akhir.
- id: F2
  severity: medium
  rule: BR11, FS08
  path: apps/web/src/features/auth/auth.bridge.ts:21
  evidence: Callback 401 hanya memanggil `endActAsAtom`. Untuk token kedaluwarsa, timer yang memanggil DELETE dibersihkan saat sesi lokal dihapus; backend menolak token kedaluwarsa dan mempertahankan key Redis untuk pencatatan akhir. Skenario: tab tertunda melewati `expires_at` → request mendapat 401 → sesi lokal berakhir → tidak ada DELETE atau entri akhir.
  fix: Pada jalur 401, pulihkan token sendiri lalu kirim DELETE sebelum membersihkan sesi lokal, atau pastikan backend mencatat akhir saat menolak sesi kedaluwarsa.
- id: F3
  severity: low
  rule: E01
  path: apps/api/src/middleware/auth.ts:69
  evidence: `decryptAccess` melempar untuk token PASETO kedaluwarsa, lalu middleware mengembalikan `UnauthorizedError("Invalid or expired access token")` dengan kode default `UNAUTHORIZED`. Dokumen API menjanjikan `ACT_AS_ENDED` untuk sesi act-as yang kedaluwarsa.
  fix: Petakan token act-as kedaluwarsa yang terverifikasi ke kode `ACT_AS_ENDED`, tanpa mengubah respons untuk token biasa.
- id: F4
  severity: low
  rule: -
  path: docs/modules/act-as/README.md:4
  evidence: README dan [ui.md](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/act-as/docs/modules/act-as/ui.md:3) menyebut `apps/web/src/features/act-as/`; [api.md](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/act-as/docs/modules/act-as/api.md:3) menyebut `packages/shared/src/act-as/`. Implementasinya berada di `apps/web/src/features/me/act-as/` dan `packages/shared/src/me/act-as/`.
  fix: Perbarui path pemilik fitur dan sumber kontrak pada dokumen modul.

Coverage: Delapan file slice FE yang disebutkan, diff slice, task T16–T17, README/ui/api/data/flow, ADR 0007, schema shared, route/controller/service backend, middleware auth, auth bridge/API client, hook sesi, auth store, Postman Act-as endpoints. Memeriksa kontrak path/metode/body/status dan error, alur start/resume/end/reload/expiry/revoke/logout, identitas audit, idempotensi DELETE, race start/end, dan N+1 target list. Tes serta gate tidak dijalankan sesuai instruksi.

Limitations: Saya tidak membuka review records/evidence terdahulu sesuai batasan metadata, dan tidak menjalankan browser. Postman diperiksa untuk endpoint Act-as; tes validasi koleksi tidak dijalankan.

## Slice fe-s3-grant-client

Files: apps/web/src/features/user/act-as-grant/act-as-grant.queries.ts apps/web/src/features/user/act-as-grant/act-as-grant.service.ts apps/web/src/features/user/act-as-grant/use.act-as-grant.ts apps/web/src/features/user/user.service.ts apps/web/src/test/user/act-as-grant/act-as-grant.queries.test.ts apps/web/src/test/user/act-as-grant/act-as-grant.service.test.ts apps/web/src/test/user/act-as-grant/use.act-as-grant.test.tsx apps/web/src/test/user/act-as-grant/user-list.service.test.ts

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan terbuka pada slice FE atau seam yang diperiksa. Path, metode, DTO, dan alur grant cocok dengan route API serta dokumen fitur.

Findings:
- None

Coverage: Seluruh 8 file slice FE; `AGENTS.md`, `CLAUDE.md`, tugas plan T16–T22, README dan dokumen `api.md`, `ui.md`, `data.md`, `flow.md`, ADR 0007; katalog aturan dan checklist review FE/BE; seam route grant, skema `@erp/shared`, daftar user, sesi start/resume/end/expiry/revoke/logout, kode error, dan Postman. Idempotency: PUT mengganti set Divisi; race: lock grantee dan transaksi; N+1: data daftar diambil dalam batch. Slice ini tidak menulis log; grant route dibatasi untuk akun system, sedangkan atribusi log saat act-as berada pada jalur BE yang telah ditinjau.
Limitations: Tes, gate, dan validasi Postman tidak dijalankan sesuai instruksi. Review ini menilai kode dan dokumen secara statis.

## Slice fe-s4-route-nav

Files: apps/web/src/app/(application)/route.tsx apps/web/src/app/(application)/user/index.tsx apps/web/src/components/layout/sidebar.config.ts apps/web/src/components/layout/use.navigation.ts apps/web/src/features/user/user-access.ts apps/web/src/test/layout/sidebar.act-as.test.ts apps/web/src/test/user/user.route-guard.test.ts apps/web/src/test/layout/topbar.test.tsx apps/web/src/test/qc/handover/handover-receive-dialog.test.tsx apps/web/src/test/qc/handover/use.surrender-options.test.tsx

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium. Ada dua temuan low: capability sidebar dapat sesaat tertinggal saat act-as dimulai, dan beberapa path source di docs tidak sesuai dengan lokasi aktual.

Findings:
- id: F1
  severity: low
  rule: FS01
  path: apps/web/src/components/layout/use.navigation.ts:18
  evidence: `useNavigation` membaca `actAsCanStartAtom` tanpa memeriksa `isActAsAtom`. `beginActAsAtom` tidak mengubah capability itu, sementara lifecycle baru menyetelnya ke `false` lewat effect. Saat act-as dimulai untuk target tanpa `user:read`, tautan “Manajemen User” dapat tampil sesaat; route guard kemudian mengarahkannya kembali ke `/`.
  fix: Sembunyikan item saat `isActAsAtom` aktif, lalu tambahkan kasus tes transisi act-as pada navigasi.

- id: F2
  severity: low
  rule: -
  path: docs/modules/act-as/README.md:4
  evidence: README menunjuk contract ke `packages/shared/src/act-as/` dan frontend ke `apps/web/src/features/act-as/`. Lokasi aktualnya `packages/shared/src/me/act-as/` dan `apps/web/src/features/me/act-as/`. Path contract yang sama juga salah di `docs/modules/act-as/api.md:3`; path fitur salah di `docs/modules/act-as/ui.md:3`.
  fix: Perbarui path source pada README, API, dan UI docs agar cocok dengan lokasi implementasi.

Coverage: Membaca seluruh 10 file slice, plan tasks, README BR/AC/AB dan SOP, ui/api/data/flow docs, ADR 0007, serta Postman path. Memeriksa seam route dan schema untuk grant serta `/me/act-as`; menelusuri start, `/api/auth/me`, resume, end, expiry, revoke, logout, dan error codes. Meninjau identitas audit; skenario idempotency/end berulang dan race sesi; serta paging targets tanpa query per baris.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Postman diperiksa berdasarkan path, tanpa menjalankan validator.

## Slice fe-s5-ui

Files: apps/web/src/features/me/act-as/components/act-as-banner.tsx apps/web/src/features/me/act-as/components/act-as-start-confirm.tsx apps/web/src/features/me/act-as/components/act-as-target-table.tsx apps/web/src/features/user/act-as-grant/components/act-as-grant-dialog.tsx apps/web/src/features/user/components/index.tsx apps/web/src/features/user/components/table/columns.tsx apps/web/src/test/me/act-as/act-as-banner.test.tsx apps/web/src/test/me/act-as/act-as-start-confirm.test.tsx apps/web/src/test/user/act-as-grant-dialog.test.tsx apps/web/src/test/user/user-act-as-views.test.tsx

Verdict: REVISE
Summary: [Certain] Tiga seam belum memenuhi BR10, BR11, dan BR12: sesi tidak selalu ditutup atau dicatat saat resume gagal atau token kedaluwarsa, dan log resume tidak memakai prefiks audit yang diwajibkan.

Findings:
- id: F1
  severity: medium
  rule: BR11, FS08
  path: apps/web/src/features/auth/auth.bridge.ts:21-23
  evidence: Jika timer browser tertunda dan permintaan pertama setelah `expires_at` mendapat 401, callback hanya menjalankan `endActAsAtom`. Middleware mempertahankan Redis key kedaluwarsa untuk menunggu `DELETE`; efek `ended` di `useActAsLifecycle` hanya membersihkan cache, menampilkan notifikasi, lalu navigasi. Akibatnya, tidak ada log akhir dan key tinggal sampai TTL.
  fix: Pada jalur 401 act-as, pulihkan token actor lalu kirim `DELETE /me/act-as/session` dengan token itu sebelum atau saat menyelesaikan sesi di UI.

- id: F2
  severity: medium
  rule: BR10, BR11
  path: apps/api/src/modules/application/me/act-as/act-as.route.ts:21
  evidence: Jika grant dicabut saat browser tertutup, `GET /me/act-as` masih dapat melaporkan sesi Redis. Saat reload, UI memanggil resume, tetapi `requireActAsCapability` menolak actor yang grant-nya dicabut sebelum handler berjalan. `resume()` menelan error; key sesi tidak dihapus dan tidak ada log akhir.
  fix: Tangani ketidaklayakan pada alur resume dengan compare-and-delete berdasarkan `sid`, tulis satu log akhir jika penghapusan berhasil, lalu kembalikan error sesi berakhir.

- id: F3
  severity: medium
  rule: BR12
  path: apps/api/src/modules/application/me/act-as/act-as.controller.ts:42
  evidence: `resumeSessionHandler` memanggil `logActivityFor(actor.email, ...)`, sehingga logger menerima email biasa dan tidak menambahkan `[act-as <target email>]`. Ini bertentangan dengan BR12 dan `flow.md` bagian Activity log identity yang menetapkan prefiks untuk log selama act-as.
  fix: Berikan audit identity yang memuat email actor dan email target kepada logger untuk log resume.

Coverage: Membaca AGENTS.md, CLAUDE.md, task T19–T20 pada plan, seluruh dokumen modul act-as yang disebut, ADR 0007, diff slice, dan seluruh 10 berkas slice. Memeriksa hook, service, auth bridge, token store, API client, shell, route, controller, dan service backend pada seam; menilai kontrak path, metode, respons, error, resume, expiry, revoke, logout, audit, idempotensi, race, dan N+1. Idempotensi tidak diwajibkan untuk operasi ini oleh S11; penggantian sesi memakai Redis script atomik, dan daftar target memakai query halaman tanpa pemeriksaan per baris.

Limitations: Tidak membaca berkas slice lain atau metadata review yang dikecualikan. Tidak menjalankan tes atau gate sesuai instruksi.

## Slice be-b1-core

Files: apps/api/src/lib/paseto.ts apps/api/src/types/index.ts apps/api/src/middleware/auth.ts apps/api/src/lib/rbac/act-as-scope.ts apps/api/src/lib/rbac/act-as-session.ts apps/api/src/test/middleware/auth.act-as.test.ts apps/api/src/test/rbac/act-as-scope.test.ts apps/api/src/test/rbac/act-as-session.test.ts

Verdict: REVISE  
Summary: Jalur normal, resume, revoke, dan logout cocok dengan kontrak API, web, serta Postman. Ada celah pada kedaluwarsa: request pertama setelah token habis dapat melewati kode `ACT_AS_ENDED` dan tidak mencatat akhir sesi.

Findings:
- id: F1
  severity: medium
  rule: BR11
  path: apps/api/src/middleware/auth.ts:71
  evidence: Saat `decryptAccess(token)` menolak token act-as yang kedaluwarsa, handler melempar `UNAUTHORIZED` tanpa mengakhiri sesi atau menulis log. Web menangani setiap 401 dengan menghapus sesi lokal (`apps/web/src/lib/api.ts:184-187`); perubahan sesi membatalkan timer expiry sebelum timer mengirim DELETE. Skenario: timer browser tertunda → request memakai token kedaluwarsa → sesi lokal hilang, tetapi key Redis dan log akhir tetap tidak tersentuh. Ini juga berbeda dari kontrak `ACT_AS_ENDED` untuk sesi kedaluwarsa.
  fix: Pastikan jalur 401 karena expiry tetap mengakhiri sesi secara atomik dan menulis satu log akhir, misalnya dengan mengirim DELETE menggunakan token aktor sebelum menghapus state lokal.

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, tugas T7–T8, README, API, data, flow, UI, ADR 0007, diff slice, dan kedelapan file slice. Memeriksa aturan backend/frontend dan checklist review keamanan, seam API-web untuk path, method, bentuk respons, kode error, start/resume/end/logout, serta entry Postman. Meninjau idempotensi akhir sesi, race parallel end dan revoke, dan N+1 melalui kode serta tes terkait.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Slice lain dan catatan review/ledger tidak diperiksa.

## Slice be-b2-guards

Files: apps/api/src/middleware/act-as.ts apps/api/src/modules/application/me/address/address.route.ts apps/api/src/modules/application/me/me.route.ts apps/api/src/modules/application/me/signature/signature.route.ts apps/api/src/modules/application/me/sso/sso.route.ts apps/api/src/modules/application/purchase/po/approval/approval.route.ts apps/api/src/modules/application/purchase/po/candidates/candidates.route.ts apps/api/src/modules/application/qc/handover/handover.route.ts apps/api/src/test/middleware/forbid-act-as.routes.test.ts

Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan high atau medium pada slice ini. Ada satu temuan dokumentasi berseverity rendah tentang path direktori yang sudah tidak sesuai.

Findings:
- id: F1
  severity: low
  rule: -
  path: docs/modules/act-as/README.md:4
  evidence: README mencantumkan `packages/shared/src/act-as/` dan `apps/web/src/features/act-as/`; implementasi memakai `packages/shared/src/me/act-as/` dan `apps/web/src/features/me/act-as/`. Path frontend serupa juga tertulis di `docs/modules/act-as/ui.md:3`.
  fix: Perbarui path kontrak dan fitur frontend pada README serta `ui.md` agar menunjuk direktori implementasi.

Coverage: Membaca AGENTS.md, CLAUDE.md, task T10 dan konteks plan, docs modul act-as, ADR 0007, diff, serta kesembilan file slice. Memeriksa aturan backend/frontend dan checklist code/security; path, method, kontrak `@erp/shared`, error, alur start/resume/end, expiry, revoke, logout, audit identity, dan Postman. Idempotency: permintaan act-as pada route terjaga ditolak sebelum efek; race: dua pemanggilan guard tidak mengubah state; N+1: guard tidak menambah query per baris.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa slice lain atau menjalankan browser dan runtime.

## Slice be-b3-me-act-as

Files: apps/api/src/modules/application/me/act-as/act-as.controller.ts apps/api/src/modules/application/me/act-as/act-as.route.ts apps/api/src/modules/application/me/act-as/act-as.schema.ts apps/api/src/modules/application/me/act-as/act-as.service.ts apps/api/src/test/me/act-as/act-as.fixtures.ts apps/api/src/test/me/act-as/act-as.route.test.ts apps/api/src/test/me/act-as/act-as.service.test.ts

Verdict: REVISE  
Summary: [Certain] Ada tiga celah pada alur sesi terintegrasi: pengakhiran sesi dapat mengenai sesi pengganti, resume setelah pencabutan tidak membersihkan sesi, dan expiry dapat berakhir tanpa catatan logout.

Findings:
- id: F1
  severity: medium
  rule: S05
  path: apps/api/src/modules/application/me/act-as/act-as.controller.ts:48
  evidence: Handler hanya meneruskan `actor.id`. Jika request DELETE dengan token sesi A lolos autentikasi sebelum sesi B menggantikannya, `endSession` membaca sid B lalu menghapusnya di `act-as.service.ts:181-183`.
  fix: Teruskan `act.sid` untuk request dari token act-as dan hapus hanya sesi dengan sid tersebut. Token milik aktor dapat tetap mengakhiri sesi aktif saat ini.
- id: F2
  severity: medium
  rule: S05
  path: apps/api/src/modules/application/me/act-as/act-as.route.ts:21
  evidence: Setelah grant dicabut, `requireActAsCapability` menolak resume dengan 403 `ACT_AS_NOT_ELIGIBLE` sebelum service berjalan (`middleware/act-as.ts:27-30`). Akibatnya sesi Redis tidak dihapus dan tidak mendapat catatan akhir; UI juga menelan error resume (`use.act-as-session.ts:113`).
  fix: Biarkan service resume memeriksa kelayakan setelah autentikasi dan larangan nesting. Saat pemeriksaan BR10 gagal, hapus sesi secara atomik, catat akhir, lalu kembalikan kode akhir sesi sesuai kontrak.
- id: F3
  severity: medium
  rule: S02
  path: apps/web/src/features/auth/auth.bridge.ts:21
  evidence: Saat request token act-as menerima 401 expiry, callback hanya menjalankan `endActAsAtom`. Middleware API sengaja mempertahankan key Redis saat expiry (`apps/api/src/middleware/auth.ts:28-29`), sehingga request yang menang sebelum timer dapat menghapus timer lokal tanpa memanggil DELETE atau menulis catatan akhir.
  fix: Pastikan penanganan 401 expiry juga mengirim DELETE dengan token aktor sebelum sesi lokal dibuang, atau sediakan jalur cleanup yang tetap berjalan setelah timer dibatalkan.

Coverage: Membaca AGENTS.md, CLAUDE.md, plan, README, ui, api, data, flow, ADR 0007, diff, dan ketujuh file slice; memeriksa route mount, shared schema, middleware autentikasi, service FE, alur auth, serta logout. Memeriksa rule catalog dan checklist backend/frontend. Meninjau idempotency sebagai tidak berlaku untuk mutasi sesi ini, race pada start/end, dan N+1 pada daftar target.
Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Perilaku runtime dan timing konkurensi belum diverifikasi lewat eksekusi.

## Slice be-b4-grant-user

Files: apps/api/src/modules/application/user/act-as-grant/act-as-grant.controller.ts apps/api/src/modules/application/user/act-as-grant/act-as-grant.route.ts apps/api/src/modules/application/user/act-as-grant/act-as-grant.schema.ts apps/api/src/modules/application/user/act-as-grant/act-as-grant.service.ts apps/api/src/modules/application/user/user.route.ts apps/api/src/modules/application/user/user.schema.ts apps/api/src/modules/application/user/user.service.ts apps/api/src/test/user/act-as-grant.route.test.ts apps/api/src/test/user/act-as-grant.service.test.ts apps/api/src/test/user/user.act-as-flags.test.ts

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium. Jalur grant, schema bersama, path Postman, audit identity, dan alur sesi yang diperiksa cocok dengan implementasi.

Findings:
- id: F1
  severity: low
  rule: G07
  path: apps/api/src/modules/application/user/act-as-grant/act-as-grant.service.ts:31
  evidence: `sorted[0]!.created_at` memakai non-null assertion tanpa pemeriksaan di dalam `toGrantDTO`.
  fix: Periksa elemen pertama dan tangani daftar kosong, atau nyatakan prasyarat non-kosong dalam tipe.
- id: F2
  severity: low
  rule: G14
  path: apps/api/src/modules/application/user/act-as-grant/act-as-grant.service.ts:60
  evidence: Fungsi service publik `getGrant` dapat melempar `ForbiddenError` dan `NotFoundError`, tetapi tidak memiliki JSDoc.
  fix: Tambahkan JSDoc yang menjelaskan fungsi dan kondisi error-nya.

Coverage: Sepuluh file slice dibaca, termasuk test; diperiksa BR1–BR2, BR13–BR14, S01, S02, S05, S14, D09, D13, D14, H04, H06, kecocokan kontrak dan error web/API, alur start/resume/end/expiry/revoke/logout, audit identity, module docs, plan tasks, ADR 0007, dan endpoint Postman terkait.

Limitations: Test dan gate tidak dijalankan sesuai instruksi. Review ini memeriksa kode serta test yang ada, bukan perilaku runtime.

## Slice be-b5-audit-a

Files: apps/api/src/lib/activity-logger.ts apps/api/src/modules/application/activity-log/activity-log.controller.ts apps/api/src/queues/activity-log.processor.ts apps/api/src/queues/activity-log.queue.ts apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts apps/api/src/test/lib/activity-logger.act-as.test.ts apps/api/src/modules/application/forecast/forecast.controller.ts apps/api/src/modules/application/forecast/forecast.service.ts apps/api/src/modules/application/forecast/internal/forecast.reset.shared.ts apps/api/src/modules/application/forecast/run/run.service.ts

Verdict: APPROVED  
Summary: [Certain] Saya tidak menemukan temuan pada slice ini atau pada seam yang diperiksa. Jalur audit yang disentuh mencatat email aktor sebenarnya dan prefix target sesuai BR12.

Findings:
- none

Coverage: Membaca AGENTS.md, CLAUDE.md, tugas T9 dan T13, README serta ui.md, api.md, data.md, flow.md, dan ADR 0007. Memeriksa seluruh 10 file slice; kontrak endpoint, service frontend, route API, alur token dan logout, schema job, serta path Act-as di Postman. Meninjau BR11–BR12, H02–H05, S01–S05, S10–S14, J04, J06, D09–D14, serta skenario idempotensi, race, dan N+1.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan bersifat statis; hasil runtime tidak diverifikasi.

## Slice be-b6-audit-b

Files: apps/api/src/modules/application/forecast/rm/internal/rm-forecast.reset.shared.ts apps/api/src/modules/application/forecast/rm/rm-forecast.controller.ts apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts apps/api/src/modules/application/forecast/rm/run/queue/run.worker.ts apps/api/src/modules/application/forecast/rm/run/run.controller.ts apps/api/src/modules/application/forecast/rm/run/run.schema.ts apps/api/src/modules/application/forecast/rm/run/run.service.ts apps/api/src/modules/application/forecast/run/queue/run.worker.ts apps/api/src/modules/application/forecast/run/run.controller.ts apps/api/src/modules/application/forecast/run/run.schema.ts

Verdict: REVISE  
Summary: [Certain] Saya menemukan satu temuan medium pada jalur expiry: respons 401 dan pencatatan akhir sesi tidak selalu mengikuti kontrak BR9/BR11. Rute grant, sesi, dan antrean forecast cocok pada jalur dan payload yang saya periksa.

Findings:
- id: F1
  severity: medium
  rule: BR9, BR11
  path: apps/api/src/middleware/auth.ts:71
  evidence: `decryptAccess` menolak token saat `exp` tercapai, lalu middleware mengembalikan `UNAUTHORIZED`, bukan `ACT_AS_ENDED`. Untuk 401 act-as, `api.ts:184-187` hanya memanggil handler lokal; handler itu membersihkan state tanpa `DELETE /me/act-as/session`. Jika permintaan pertama setelah expiry mendapat 401 sebelum timer expiry mengirim DELETE, sesi Redis tetap ada dan entri `LOGOUT` tidak tercatat.
  fix: Pastikan expiry token act-as menghasilkan `ACT_AS_ENDED`. Saat menerima 401 act-as, kirim DELETE dengan token akun sendiri agar sesi kedaluwarsa dibersihkan dan entri akhir tercatat.

Coverage: Berkas slice forecast RM/FG yang tercantum, termasuk worker, controller, schema, service, dan reset helper; route forecast sebagai seam; activity logger dan tes audit logger; rute/controller/service sesi act-as, middleware auth, API client dan auth bridge, logout hook, serta layanan web. Saya cocokkan Plan T9, docs act-as README BR1–BR14 dan AC1–AC29, `api.md`, `flow.md`, `data.md`, `ui.md`, ADR 0007, dan entri Postman untuk path, metode, payload, kode error, logging, status, idempotensi, race, dan N+1.

Limitations: Saya tidak menjalankan tes atau gate, sesuai instruksi. Saya tidak meninjau slice lain, metadata review, atau menjalankan validasi Postman.

## Slice contract

Files: apps/api/prisma/migrations/20261117085533_act_as_grant_divisions/migration.sql apps/api/prisma/schema.prisma packages/shared/src/me/act-as/act-as.schema.test.ts packages/shared/src/me/act-as/act-as.schema.ts packages/shared/src/user/act-as-grant.schema.test.ts packages/shared/src/user/act-as-grant.schema.ts

Verdict: REVISE  
Summary: [Certain] Dua temuan medium masih terbuka: sesi yang kedaluwarsa dapat tidak tercatat sebagai berakhir, dan pencarian target tidak memiliki batas panjang.

Findings:
- id: F1
  severity: medium
  rule: BR11
  path: apps/api/src/middleware/auth.ts:29
  evidence: Jika token kedaluwarsa digunakan sebelum timer browser berjalan, middleware hanya mengembalikan `ACT_AS_ENDED`. Bridge web menghapus token lokal tanpa memanggil endpoint end, sedangkan `getStatus` mengembalikan `session: null` untuk sesi kedaluwarsa. Skenario: browser dibuka kembali setelah masa sesi berakhir → tidak ada entri log akhir dan kunci Redis tetap sampai TTL.
  fix: Finalisasi sesi kedaluwarsa dengan compare-and-delete dan tulis log akhir pada jalur autentikasi serta status, atau pastikan klien memanggil endpoint end menggunakan token aktor.
- id: F2
  severity: medium
  rule: H03
  path: packages/shared/src/me/act-as/act-as.schema.ts:26
  evidence: `search` hanya memakai `z.string().optional()` tanpa batas panjang. Nilainya diteruskan ke tiga filter `contains` di `act-as.service.ts:101-103`. Skenario: pemegang capability mengirim query pencarian sangat panjang → validasi menerima nilai itu dan meneruskannya ke pencarian basis data.
  fix: Trim nilai pencarian dan tetapkan batas panjang pada schema bersama; tambahkan kasus batas dan nilai yang melebihi batas ke tes schema.

Coverage: Membaca keenam file slice, AGENTS.md, CLAUDE.md, tugas kontrak dan eksekusi terkait dalam plan, README BR1–BR14/AC1–AC29/AB1–AB11 serta keputusan H04/S14, ui.md, api.md, data.md, flow.md, dan ADR 0007. Memeriksa migrasi, relasi Prisma, kontrak shared, route dan service API, middleware autentikasi, alur token/reload/akhir/logout web, kode error, pencatatan audit, dan entri Postman. Meninjau skenario replay grant, start/end bersamaan, dan pola query daftar untuk idempotency, race, serta N+1.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. File dan temuan slice lain tidak ditinjau karena dialokasikan kepada reviewer lain.

## Slice docs-records

Files: apps/api/docs/postman/erp-flamboyan.postman_collection.json docs/architecture/0007-act-as-session-token.md docs/architecture/README.md docs/modules/README.md docs/modules/act-as/README.md docs/modules/act-as/api.md docs/modules/act-as/data.md docs/modules/act-as/flow.md docs/modules/act-as/ui.md docs/prd/README.md

Verdict: REVISE  
Summary: [Certain] Ada dua jalur sesi yang gagal menutup sesi dan mencatat akhir setelah masa berlaku atau hak akses berakhir. Dokumen juga menunjuk beberapa direktori fitur dan kontrak yang tidak sesuai dengan kode.

Findings:
- id: F1
  severity: medium
  rule: S02 / BR11
  path: apps/api/src/middleware/auth.ts:28-29; apps/web/src/features/auth/auth.bridge.ts:21-23
  evidence: Token act-as diterbitkan dengan `exp` tepat pada `expires_at` (`act-as.service.ts:52-60`). Setelah kedaluwarsa, dekripsi token gagal sebelum pemeriksaan sesi dan menghasilkan 401 `UNAUTHORIZED` (`auth.ts:68-72`). Jika permintaan ini tiba sebelum timer web mengirim `DELETE`, bridge hanya menghapus token di memori; timer dibatalkan dan kunci Redis serta entri `LOGOUT` tertinggal sampai TTL habis. Tes auth memakai token yang masih berlaku untuk sesi kedaluwarsa, sehingga tidak mencakup token aktual yang `exp`-nya sama dengan `expires_at`.
  fix: Pastikan jalur kedaluwarsa token tetap mengakhiri sesi secara atomik dan mencatat `LOGOUT`, termasuk saat 401 tiba sebelum timer. Kembalikan kode yang sesuai dengan kontrak `ACT_AS_ENDED`.
- id: F2
  severity: medium
  rule: BR10 / BR11
  path: apps/api/src/middleware/act-as.ts:27-30; apps/web/src/features/me/act-as/use.act-as-session.ts:109-114
  evidence: Skenario: Budi memulai sesi, Dev mencabut grant terakhir, lalu Budi memuat ulang halaman. `GET /me/act-as` masih melaporkan sesi aktif; middleware `requireActAsCapability` menolak permintaan resume dengan `ACT_AS_NOT_ELIGIBLE` sebelum `resumeSession` dapat menghapus kunci atau mencatat akhir. Web menelan error resume. Sesi Redis tetap ada tanpa entri akhir.
  fix: Saat resume mendapati kapabilitas atau kelayakan hilang, akhiri sesi dengan compare-and-delete dan tulis satu entri `LOGOUT` sebelum mengembalikan penolakan.
- id: F3
  severity: low
  rule: -
  path: docs/modules/act-as/README.md:4; docs/modules/act-as/api.md:3-4; docs/modules/act-as/ui.md:3-4
  evidence: Dokumen menyebut `packages/shared/src/act-as/` dan `apps/web/src/features/act-as/`. Implementasi memakai `packages/shared/src/me/act-as/` dan `apps/web/src/features/me/act-as/`.
  fix: Perbarui referensi direktori agar menunjuk ke lokasi implementasi sebenarnya.

Coverage: AGENTS.md, CLAUDE.md, plan T1–T28, seluruh dokumen slice act-as, ADR 0007, indeks arsitektur/modul/PRD, bagian Postman yang ditambahkan; kontrak shared, route dan middleware API, layanan sesi/grant, alur auth web, klien API, serta jalur audit dan batching yang terkait.
Limitations: Tidak menjalankan tes, gate, atau validasi Postman sesuai instruksi.

## Dispositions

The findings overlap across slices. Each group below names its slice findings.

- A — expired act-as token (fe-s1-auth F1; fe-s2-me-client F2, F3; fe-s5-ui F1; be-b1-core F1; be-b3-me-act-as F3; be-b6-audit-b F1; contract F1; docs-records F1). Accepted. Server: `authenticate` decrypts a token whose only fault is the expiry, reads the `act` claim, ends the session with the compare-and-delete on its `sid`, writes one `LOGOUT` "… (waktu habis)" entry when the delete wins, and answers 401 `ACT_AS_ENDED`. Web: on every 401 of an act-as token, also send `DELETE /me/act-as/session` with the own token (best effort, safe to repeat). Tests on both sides.
- B — resume after revoke (fe-s2-me-client F1, fe-s5-ui F2, be-b3-me-act-as F2, docs-records F2). Accepted. `POST /me/act-as/session/resume` drops `requireActAsCapability`; the service checks BR10, ends the session with the compare-and-delete, writes one end entry, and answers 403 `ACT_AS_NOT_ELIGIBLE`. The route keeps "own token only". `api.md` updated.
- C — DELETE with an older token (be-b3-me-act-as F1). Accepted. With an act-as token, the end deletes only the session of that token's `sid`; with the own token it ends the current session.
- D — resume entry without the prefix (fe-s5-ui F3). Rejected with evidence: resume runs with the actor's own token, as start does; both entries carry the actor's email and name the target in the text (`docs/modules/act-as/flow.md` → Session lifecycle). BR12 covers requests made with an act-as token.
- E — unbounded `search` (contract F2). Accepted. `QueryActAsTargetSchema.search` gets a maximum of 100 characters (contract change after the lock, `be` in solo mode).
- F — `act-as-grant.service.ts` (be-b4-grant-user F1, F2, low). Accepted: no non-null assertion; JSDoc on `getGrant` with its errors.
- G — module doc paths (fe-s2-me-client F4, docs-records F3, low). Accepted; the orchestrator fixes the docs.

Candidate lessons: L184 for A and B (an end-of-session cleanup ran only on the normal path; the 401 expiry path and a failed guard skipped it).
