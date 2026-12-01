# CODE review fe r1 — issuance-mode

- Reviewed commit: 685c17362 (diff 093f0e29b..685c17362, apps/web), 12 slices of at most 5 files, run in parallel
- Reviewer: Codex CLI 0.172.0 `codex exec -s read-only`, model `gpt-6-luna`, effort `medium`
- Builder: Claude Code (`claude-sonnet-5-5`)
- Review worktree `git status --short` before and after: empty (review valid)

| Slice | Verdict |
|---|---|
| auth-core | REVISE |
| auth-tests | APPROVED |
| nav-settings | APPROVED |
| nav-settings-tests | APPROVED |
| rm-routes | APPROVED |
| rm-components | APPROVED |
| rm-hooks-import | REVISE |
| rm-tests-a | REVISE |
| rm-tests-b | APPROVED |
| forecast-fg | APPROVED |
| rbac-src | REVISE |
| rbac-tests | APPROVED |

Verdict: REVISE (4 slices)

## Findings and dispositions

### Slice auth-core

- id: FE-AUTHCO-1
  severity: medium
  rule: N6
  path: apps/web/src/features/auth/auth.shell.ts:143
  evidence: `disableRmIssuance` langsung memanggil `rmIssuanceDisabledAtom` tanpa memeriksa sesi peminta. Jalur `use.issuance.ts:50-52` memanggilnya untuk 409 atau status worker. Jika sesi A menerima 409, lalu mode berubah menjadi nonaktif dan pengguna masuk sebagai B sebelum handler berjalan, flag B menjadi `false`; refetch `/me` yang gagal mempertahankan nilai keliru itu.
  fix: Ikat respons penolakan ke identitas sesi saat operasi dimulai. Terapkan flag dan ubah cache hanya jika sesi tersebut masih aktif.

  - Disposition FE-AUTHCO-1: **accepted** — bind the authoritative false to the session that started the request (session generation captured at mutation/query start); apply the flag and the `/me` cache write only when that session is still live.

### Slice nav-settings

- Tidak ada.

### Slice nav-settings-tests

- none

### Slice rm-routes

- Tidak ada.

### Slice rm-components

- Tidak ada.

### Slice rm-hooks-import

- id: FE-RMHOOK-1
  severity: medium
  rule: FT05
  path: apps/web/src/features/inventory/issuance/rm/import/use.import.ts:84-87
  evidence: Saat status worker menunjukkan `RM_ISSUANCE_DISABLED`, efek memanggil `disabled.fromWorker()`. Callback itu memanggil `refreshMeFeatures()` di `use.issuance.ts:50-52`, yang melakukan request `/api/auth/me` di `auth.shell.ts:128-133`. FT05 melarang penggunaan `useEffect` untuk mengambil data.
  fix: Pindahkan pemanggilan refetch ke mekanisme event atau query yang sesuai aturan FT05, sambil mempertahankan pembaruan flag false dan guard sesi N6.

  - Disposition FE-RMHOOK-1: **accepted** — FT05 forbids a fetch from `useEffect` (`use.import.ts:84-87`). Move the worker-status handling into the status query path (the query function or the polling result handler outside an effect), keep the authoritative false and the N6 session guard.

### Slice rm-tests-a

- id: FE-RMTEST-1
  severity: medium
  rule: FQ02
  path: apps/web/src/test/inventory/issuance/rm/components/rm-issuance-disabled.test.tsx:175
  evidence: T16 meminta tes untuk preview 409 dan execute 409 tanpa `jobId`, yang mengubah flag menjadi false dan menampilkan info page. Di file ini, tes preview hanya mengubah flag secara langsung (baris 175–186), sedangkan tes AC36 mengubah flag setelah status worker gagal (baris 188–215). Tidak ada skenario respons 409 dari kedua aksi import tersebut.
  fix: Tambahkan tes ketika preview dan execute masing-masing menerima `RM_ISSUANCE_DISABLED`; untuk execute, pastikan respons tidak memiliki `jobId`. Periksa flag menjadi false dan halaman menampilkan info page.

  - Disposition FE-RMTEST-1: **accepted** (rm-tests-a, medium) — add UI tests: preview answers 409 `RM_ISSUANCE_DISABLED`, and execute answers 409 without a `jobId`; each sets the flag false and the page shows the info page.

### Slice rm-tests-b

- id: FE-RMTESTB-1
  severity: low
  rule: FQ02
  path: apps/web/src/test/inventory/issuance/rm/components/bulk-save-dialog.test.tsx:208
  evidence: Tes memastikan dialog ditutup dan pesan alert tidak muncul, tetapi tidak merender halaman induk atau memastikan info page tampil seperti klaim nama tes dan AC28. Tes lock dialog juga hanya memeriksa penutupan dialog.
  fix: Tambahkan tes integrasi UI yang merender halaman RM Issuance dan memastikan info page tampil setelah respons 409.

  - Disposition FE-RMTESTB-1: **rejected** (rm-tests-b, low; reviewer id FE-RMTEST-1 in that slice) — the page-level AC28 path (save, lock, unlock through the real dialogs, info page shown) is in `rm-issuance-flow.test.tsx` (slice rm-tests-a).

### Slice forecast-fg

- none

### Slice rbac-src

- id: FE-RBACSR-1
  severity: high
  rule: FT05
  path: apps/web/src/features/rbac/role/use.permission-editor.ts:110
  evidence: Effect ini memanggil `setSelected` ketika `rmScopeHidden` berubah. FT05 melarang `useEffect` untuk menyalin atau menurunkan state dari nilai lain.
  fix: Pindahkan reset ke alur perubahan mode yang memperbarui state auth, atau atur state editor agar perubahan mode tidak memerlukan sinkronisasi lewat effect.
- id: FE-RBACSR-2
  severity: medium
  rule: FQ01
  path: apps/web/src/test/rbac/permission-selection.test.ts:4
  evidence: Tes baru hanya menguji `isRmIssuanceKey` dan `pinRmIssuanceKeys`. Tidak ada tes untuk hook/dialog yang memeriksa perubahan mode, aksi pilih semua saat scope tersembunyi, atau salin role yang jawabannya datang setelah mode berubah—kasus yang diwajibkan T19.
  fix: Tambahkan tes hook atau dialog untuk kasus transisi mode dan salin role yang tercantum di T19.

  - Disposition FE-RBACSR-1: **accepted** — FT05 (`rules.md:64`) forbids a `useEffect` that derives or copies state. Replace the mode-transition reset effect (`use.permission-editor.ts:110`) with render-time adjustment (store the last seen mode in state and reset during render when it differs) or derive the effective selection without a state copy.

  - Disposition FE-RBACSR-2: **rejected** — the hook tests exist in `apps/web/src/test/rbac/use.permission-editor.test.tsx:574-640` (Pilih semua, Kosongkan semua, mode turns inactive before save, transition reset, copy cases); that file was in slice `rbac-tests` (APPROVED).

### Slice rbac-tests

- none
