# CODE review r1 — act-as, track fe

Reviewed commit: 5ce8f6e0b3916b43c7b6f3591edacc2a1246131a (branch feature/act-as-fe)
Reviewer: Codex CLI 0.169.0, model gpt-6-luna, effort high, `codex exec -s read-only`, five slices in parallel (≤ 10 files each)
Author: claude:sonnet worker (Orca)
Target: `git diff fa6926c7b..5ce8f6e0b3916b43c7b6f3591edacc2a1246131a -- apps/web docs` (46 files)

## Slice s1-auth

Files: apps/web/src/lib/api.ts apps/web/src/features/auth/auth.bridge.ts apps/web/src/features/auth/auth.guard.ts apps/web/src/features/auth/auth.store.ts apps/web/src/features/auth/use.auth.ts apps/web/src/features/me/act-as/use.act-as-session.ts apps/web/src/test/auth/act-as-session.test.ts apps/web/src/test/auth/use.auth.act-as.test.tsx apps/web/src/test/auth/use.auth.logout-act-as.test.tsx apps/web/src/test/lib/api.act-as.test.ts

Verdict: REVISE  
Summary: [Certain] Ada race yang dapat membuat klien memakai token act-as setelah sesi berakhir atau logout. Pemeriksaan lain pada irisan ini tidak menemukan temuan terbuka.

Findings:
- id: F1
  severity: medium
  rule: -
  path: apps/web/src/features/me/act-as/use.act-as-session.ts:52
  evidence: Skenario: mulai act-as → permintaan `startMutation` masih berjalan → logout menyelesaikan `clearSession()` di [use.auth.ts:99-107] → respons start tiba. `start()` tetap memanggil `begin(response)` tanpa memeriksa apakah sesi aktor masih aktif; fungsi itu memasang token act-as dan pengguna target di [use.act-as-session.ts:34-42]. Klien dapat kembali memakai sesi act-as setelah logout.
  fix: Batalkan atau tandai operasi start saat logout/end dimulai, lalu validasi generasi sesi sebelum `begin()`. Jika respons datang setelah sesi aktor berakhir, tutup sesi server yang baru dibuat.

Coverage: [Certain] Membaca diff yang ditentukan; AGENTS.md, CLAUDE.md, tugas T16–T21, N1/N5, Ownership, dokumen act-as README/ui/api/flow, skema bersama, serta checklist frontend-dev-flow, frontend-code-review, frontend-security-review, frontend-auth, dan testing-policy. Membuka semua file irisan yang disebut, termasuk seluruh bagian file yang melebihi 150 baris. Memeriksa alur token, start/resume/end/logout, 401 terlambat, cache, kontrak, tes, dan skenario integritas. Tidak menjalankan tes atau gate sesuai instruksi.

Limitations: [Certain] Rute backend tidak tersedia di worktree ini; semantik server untuk urutan start/end perlu diverifikasi setelah penggabungan track BE. UI `.tsx` berada di slice lain dan tidak ditinjau.

## Slice s2-me-client

Files: apps/web/src/features/me/act-as/act-as-format.ts apps/web/src/features/me/act-as/act-as.queries.ts apps/web/src/features/me/act-as/act-as.service.ts apps/web/src/features/me/act-as/use.act-as.ts apps/web/src/test/me/act-as/act-as-format.test.ts apps/web/src/test/me/act-as/act-as.queries.test.ts apps/web/src/test/me/act-as/act-as.service.test.ts apps/web/src/test/me/act-as/use.act-as.test.tsx docs/reviews/2026-11-17-act-as-fe-security.md

Verdict: REVISE  
Summary: **[Certain]** `search` dapat memuat nama atau email dan dikirim sebagai query URL. Ini melanggar FS11 untuk data personal.

Findings:
- id: F1
  severity: medium
  rule: FS11
  path: apps/web/src/features/me/act-as/act-as.queries.ts:15
  evidence: Input `search: "sari@example.test"` menjadi bagian query key di baris 15 dan dikirim lewat `searchParams: params` di [act-as.service.ts:23-24]. API docs menetapkan pencarian target berdasarkan nama dan email; akibatnya email dapat tersimpan di URL.
  fix: Jangan kirim nama atau email sebagai nilai query URL. Ubah kontrak pencarian agar memakai filter yang tidak memuat data personal.
  
Coverage: Semua file slice yang ditentukan; kontrak `@erp/shared`; tugas T16–T21, N1, N5; README BR/AC/AB dan SOP decisions; `ui.md`, `api.md`, `flow.md`; aturan frontend-dev-flow, checklist frontend-code-review, frontend-security-review, frontend-auth, `DESIGN.md`, dan testing policy. Memeriksa skenario double submit, start/end bersamaan, 401 terlambat, logout saat act-as, serta N+1 berdasarkan kode slice dan bukti security review.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memverifikasi route backend karena berada di track lain; pemeriksaan layanan memakai kontrak shared dan `api.md`.

## Slice s3-grant-client

Files: apps/web/src/features/user/act-as-grant/act-as-grant.queries.ts apps/web/src/features/user/act-as-grant/act-as-grant.service.ts apps/web/src/features/user/act-as-grant/use.act-as-grant.ts apps/web/src/features/user/user.service.ts apps/web/src/test/user/act-as-grant/act-as-grant.queries.test.ts apps/web/src/test/user/act-as-grant/act-as-grant.service.test.ts apps/web/src/test/user/act-as-grant/use.act-as-grant.test.tsx apps/web/src/test/user/act-as-grant/user-list.service.test.ts

Verdict: APPROVED
Summary: **[Certain]** Tidak ditemukan bug atau pelanggaran sedang/tinggi pada slice ini. Kontrak `@erp/shared`, pemanggilan API, query key, invalidasi cache, dan kasus uji yang tersedia sesuai dengan aturan yang diperiksa.

Findings:
- Tidak ada.

Coverage: Delapan file slice yang disebutkan; kontrak `@erp/shared` untuk grant dan item daftar user; BR1–BR4 dan BR13–BR14 serta AC1–AC3, AC25–AC28 yang terkait; plan T16–T21, N1, N5, Ownership; module docs README, ui.md, api.md, flow.md; aturan frontend FA, FT, FD, FS, FQ; checklist frontend-code-review, frontend-security-review, frontend-auth; skenario grant save/revoke berulang, invalidasi daftar, query 404, dan kemungkinan N+1. Panggilan daftar memuat flag act-as dalam satu respons daftar, bukan panggilan per baris.

Limitations: Route backend tidak tersedia di worktree ini, jadi kecocokan `requirePerm` dan `requireSystem` serta dampak duplikasi pada log perlu dikonfirmasi setelah merge BE. Tes dan gate tidak dijalankan sesuai instruksi. Skenario start, 401 terlambat, dan logout berada di luar file slice; bukti security review yang dibaca mencatat perbaikan sebelumnya untuk ketiganya.

## Slice s4-route-nav

Files: apps/web/src/app/(application)/route.tsx apps/web/src/app/(application)/user/index.tsx apps/web/src/components/layout/sidebar.config.ts apps/web/src/components/layout/use.navigation.ts apps/web/src/features/user/user-access.ts apps/web/src/test/layout/sidebar.act-as.test.ts apps/web/src/test/user/user.route-guard.test.ts apps/web/src/test/layout/topbar.test.tsx apps/web/src/test/qc/handover/handover-receive-dialog.test.tsx apps/web/src/test/qc/handover/use.surrender-options.test.tsx

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan CODE terbuka pada slice ini. Guard route dan sidebar sesuai AC25–AC27; bukti security yang tersedia berstatus PASS dan mencatat F1–F3 sudah diperbaiki.

Findings:
- None.

Coverage: Semua file slice yang disebutkan; diff; tasks T16–T21, N1, N5, dan Ownership; README BR/AC/AB dan SOP decisions; `ui.md`, `api.md`, `flow.md`; rules frontend-dev-flow; checklist frontend-code-review, frontend-security-review, dan frontend-auth; `DESIGN.md`; testing policy; bukti security.
Limitations: Route backend tidak tersedia di worktree ini, jadi tidak diverifikasi. Tes, gate, dan browser tidak dijalankan sesuai instruksi.

## Slice s5-ui

Files: apps/web/src/features/me/act-as/components/act-as-banner.tsx apps/web/src/features/me/act-as/components/act-as-start-confirm.tsx apps/web/src/features/me/act-as/components/act-as-target-table.tsx apps/web/src/features/user/act-as-grant/components/act-as-grant-dialog.tsx apps/web/src/features/user/components/index.tsx apps/web/src/features/user/components/table/columns.tsx apps/web/src/test/me/act-as/act-as-banner.test.tsx apps/web/src/test/me/act-as/act-as-start-confirm.test.tsx apps/web/src/test/user/act-as-grant-dialog.test.tsx apps/web/src/test/user/user-act-as-views.test.tsx

Verdict: REVISE  
Summary: [Certain] Dua temuan medium tersisa: dialog grant menyamakan kegagalan pemuatan dengan grant kosong, dan aksi grant hilang untuk akun suspended. Saya tidak menjalankan tes atau gate sesuai instruksi.

Findings:
- id: F1
  severity: medium
  rule: FU04
  path: apps/web/src/features/user/act-as-grant/components/act-as-grant-dialog.tsx:68
  evidence: `const loadingGrant = grant.isLoading;` Setelah loading, UI hanya membedakan `grant.data` dan status loading. Skenario: GET grant gagal selain 404 → form kosong muncul → admin dapat menyimpan Divisi tanpa melihat grant yang sudah ada dan menggantinya.
  fix: Perlakukan hanya 404 sebagai grant kosong. Tampilkan error dan nonaktifkan aksi simpan untuk kegagalan lain.
- id: F2
  severity: medium
  rule: BR14
  path: apps/web/src/features/user/components/table/columns.tsx:143
  evidence: Cabang `user.status === "SUSPENDED"` hanya menampilkan aktifkan kembali dan hapus permanen. Skenario: akun non-system yang suspended masih memiliki grant → system account melihat badge grant, tetapi tidak dapat membuka Atur act-as untuk mengubah atau mencabutnya.
  fix: Tampilkan Atur act-as untuk baris suspended non-system dengan syarat `isSystem` dan `user:update`.

Coverage: File target dan diff slice; plan T16–T21, N1, N5, Ownership; README BR13–BR14 dan AC25–AC28; ui.md untuk halaman, dialog, banner, izin, dan mode paged; api.md, flow.md; aturan frontend, checklist code review, security review, frontend-auth, DESIGN.md, testing-policy.md; alur double submit, akhir/start sesi, late 401, logout saat act-as, dan jumlah panggilan per halaman.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Bukti visual browser tidak tersedia; pemeriksaan visual langsung tidak dilakukan.

## Dispositions

- s1-auth F1 (medium): accepted. A start response that arrives after logout or end installs the act-as token again. Fix: a session generation counter; `start()` checks it before `begin()`; a stale response ends the new server session (best effort, own token). Test first.
- s2-me-client F1 (medium, FS11): rejected with evidence. The target view reuses Manage User (user decision Q16), whose list already keeps the free-text `search` in the URL and the query key (`apps/web/src/app/(application)/user/index.tsx:9`, `QueryUserSchema.search` in `packages/shared/src/user/user.schema.ts`). The same search contract is fixed in `@erp/shared` since the contract lock (`QueryActAsTargetSchema.search`). Removing a free-text search from URLs is a cross-module decision, not an act-as defect; it goes to the user as an open question in the session-2 report.
- s3-grant-client: APPROVED, no findings.
- s4-route-nav: APPROVED, no findings.
- s5-ui F1 (medium): accepted. Only a 404 means "no grant"; any other error shows an error state and disables Simpan and Cabut hak. Test first.
- s5-ui F2 (medium): accepted. A suspended non-system row also shows "Atur act-as" for a system account with `user:update` (BR14), so its grant can be changed or revoked. Test first.

Candidate lessons: none new. s1 F1 is a race in new code found by review; s5 F1 and F2 are missing states. The fixes carry the tests.
