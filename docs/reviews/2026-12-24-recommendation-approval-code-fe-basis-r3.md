# CODE review r3 — Recommendation approval, track fe-basis

- Reviewed commit: bc28e02079 (delta 9556746d2f..bc28e02079, branch feature/recommendation-approval-v3-fe-basis)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 2 parallel slices, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_29c75311595e
- Verdict: REVISE (S1: 3 medium; S2: 2 medium; 4 defects). Round 2: 7 fixed, 2 partly fixed
- Round: 3
- Review checkout: detached scratch checkout at bc28e02079; `git status --short` empty before and after

## Slice S1

Verdict: REVISE
Summary: [Certain] Detail persetujuan dan Draft PO masih bisa tampil usang setelah impor. Perubahan guard juga membuka celah saat dialog dipasang ulang dan saat refresh token gagal.

Findings:

- id: S1-R3-F1
  severity: medium
  rule: FD05
  path: apps/web/src/features/forecast/recommendation/use.recommendation.ts:35
  evidence: `useRecommendationUnit`, `useRecommendationDraftPos`, dan `useRecommendationHistory` hanya meneruskan `queryKey` dan `queryFn`. Opsi `staleTime: 0` yang ditambahkan di factory terbuang, sehingga mount ulang setelah impor bisa menampilkan cache lama selama 15 menit. `apps/web/src/lib/query.ts:7` juga menonaktifkan refetch saat jendela kembali aktif. Tes baru di `recommendation.queries.test.ts:58` memakai factory langsung, sehingga melewati hook produksi.
  fix: Teruskan opsi factory secara utuh dari ketiga hook. Aktifkan refetch saat jendela kembali aktif pada kueri Recommendation dan pratinjau yang tercakup dalam disposisi. Uji dengan hook produksi dan konfigurasi `QueryClient` aplikasi.

- id: S1-R3-F2
  severity: medium
  rule: FS12
  path: apps/web/src/hooks/use-command-outcome.ts:190
  evidence: Penanda bahwa permintaan sudah dikirim disimpan di `leftKeyRef` milik instance hook. Jika dialog A dilepas saat refresh token tertunda dan dialog B dipasang dengan slot yang sama, instance baru melihat penanda kosong dan melepas slot. Guard permintaan lama masih membaca identitas A dari ref dialog lama. Setelah refresh berhasil, `beforeSend` dapat meloloskan pengiriman ulang A meski dialog kini menampilkan B.
  fix: Simpan status pengiriman di slot yang tetap terpasang. Periksa kepemilikan percobaan dan identitas unit serta lifecycle terkini dari pemilik slot sebelum pengiriman ulang. Uji pemasangan ulang dialog saat refresh tertunda.

- id: S1-R3-F3
  severity: medium
  rule: FS12
  path: apps/web/src/lib/api.ts:320
  evidence: `assertCurrent(true)` berjalan meski refresh gagal. Jika refresh ditolak dengan 401 dan pengguna hanya berpindah unit, `beforeSend` melempar sebelum `onAuthFail()` di baris 326. Akibatnya, `clearSessionAtom` di `apps/web/src/features/auth/auth.bridge.ts:47` tidak dipanggil dan UI masih menganggap sesi aktif.
  fix: Pertahankan pemeriksaan sesi setelah refresh. Jalankan `beforeSend` di dalam cabang refresh berhasil, tepat sebelum pengiriman ulang. Uji refresh yang ditolak saat identitas unit berubah.

Round 1 status:

- S1-R2-F1 — fixed. `use.recommendation.ts:67` menambahkan prefix riwayat Forecast RM. Tes Priority di `use.recommendation.test.tsx:141` memeriksa pembacaan ulang oleh observer aktif.
- S1-R2-F2 — fixed. `recommendation.queries.ts:71` dan `use.recommendation-approval.ts:24` membatalkan pratinjau lama sebelum memulai pembacaan baru. Kedua tes menahan respons pertama dan memeriksa hasil kedua.
- S1-R2-F3 — partly fixed. Tes di `signed-command-cases.tsx:264` mencakup A → B → A saat offline. Guard memeriksa identitas penuh sebelum resend pada instance yang sama. S1-R3-F2 dan S1-R3-F3 masih terbuka.
- S1-R2-F4 — fixed. `recommendation.errors.ts:97` memetakan `VALIDATION_ERROR` dan `NOT_FOUND`. Pesan lintas bulan tetap dipilih lebih dulu di baris 113.
- S1-R2-F5 — fixed. `signed-command-cases.tsx:173` menahan respons hingga sesi berubah, lalu memeriksa bahwa hasil tidak diteruskan dan invalidasi tidak berjalan.
- S1-R2-F6 — fixed. `use.recommendation-approval.test.tsx:46` memakai entri `EMPTY` untuk `RECOMMENDATION_NOT_EMPTY`. Tes bersama tetap memeriksa pelepasan slot setelah `acknowledge()`.

Coverage: Delta S1 untuk `bc28e02079`, enam temuan ronde 2, serta dampak perubahan pada pratinjau, cache, slot, dan refresh 401. Secara statis, pemanggil API tanpa `beforeSend` tetap mengikuti alur pemeriksaan sesi dan refresh sebelumnya.

Limitations: Identitas commit mengacu pada artefak yang diberikan. Git, tes, dan gate tidak dijalankan.

## Slice S2

Verdict: REVISE
Summary: [Certain] Dua celah masih dapat membuat data persetujuan tampil usang setelah impor. Hook detail membuang `staleTime: 0`, dan konfigurasi produksi menonaktifkan pembacaan ulang saat jendela kembali aktif.

Findings:
- id: S2-R3-F1
  severity: medium
  rule: FD05
  path: apps/web/src/features/forecast/recommendation/use.recommendation.ts:35
  evidence: Hook detail unit, Draft PO, dan riwayat hanya meneruskan `queryKey` dan `queryFn` pada baris 35, 41, dan 47. Ketiganya masih memakai `staleTime` produksi 15 menit dari `apps/web/src/lib/query.ts:15`. Jika impor selesai setelah pengguna meninggalkan wizard, membuka kembali detail unit dalam periode itu dapat menampilkan data lama tanpa permintaan baru. Tes pembukaan ulang memakai `QueryObserver` langsung pada factory sehingga melewati ketiga hook.
  fix: Teruskan seluruh opsi factory ke `useQuery` dan pertahankan `skipToken`. Uji pembukaan ulang ketiga hook dengan cache terisi pada `MakeQueryClient`.
- id: S2-R3-F2
  severity: medium
  rule: FD05
  path: apps/web/src/features/forecast/recommendation/recommendation.queries.ts:30
  evidence: Factory menetapkan `staleTime: 0`, tetapi `apps/web/src/lib/query.ts:7` menetapkan `refetchOnWindowFocus: false`. Factory pratinjau Setujui juga mewarisi pengaturan itu. Jika layar dibuka sebelum batch impor tersimpan, kembali ke tab yang masih terbuka dapat tetap menampilkan status persetujuan atau Draft PO lama.
  fix: Aktifkan `refetchOnWindowFocus` pada kueri Recommendation dan pratinjau Setujui. Uji perpindahan fokus dengan kueri aktif pada `MakeQueryClient`.

Round 1 status:
- S2-R2-F1 — partly fixed. Daftar meneruskan `staleTime: 0` dan pratinjau sudah memakainya saat dibuka kembali. Kedua wizard tetap menginvalidasi pada `completed` dan `failed`. Detail unit, Draft PO, riwayat, dan pembacaan ulang saat fokus masih memiliki celah di atas.
- S2-R2-F2 — fixed. `apps/web/src/test/qc/qc.render.tsx:32` membandingkan filter dan argumen opsi. `apps/web/src/test/purchase/po/candidates/use.candidates.test.tsx:227` membandingkan seluruh `mock.calls` pada klien baru, termasuk invalidasi daftar PO untuk `add-to-draft`.

Coverage: Delta S2 pada `bc28e02079`, termasuk penerapan opsi kueri, perubahan helper invalidasi pratinjau, serta asersi invalidasi QC dan Kandidat WO. Kode writer dan skema Prodev dibaca hanya untuk menelusuri dampak delta.

Limitations: Review statis berdasarkan artefak yang diberikan. SHA dan perilaku runtime belum diverifikasi secara independen. Git, tes, dan gate tidak dijalankan.

## Dispositions (orchestrator, ARC)

All findings are accepted. S1-R3-F1 and S2-R3-F1 are one defect.

- S1-R3-F1, S2-R3-F1 (medium): accepted. The unit, Draft PO, and history hooks pass the whole factory options to `useQuery` (keep `skipToken`). Test the reopen of each production hook with a filled cache on the app `QueryClient` (`MakeQueryClient`).
- S2-R3-F2 (medium): accepted. The app default is `refetchOnWindowFocus: false` (`apps/web/src/lib/query.ts:7`), so the r2 direction needs it explicitly: the Recommendation reads and the Setujui preview set `refetchOnWindowFocus: true`. Test a focus change with an active query on `MakeQueryClient`.
- S1-R3-F2 (medium): accepted. Keep the sent state of an attempt in the mounted slot, not in the hook instance. Before a resend, check that the attempt still owns the slot and that the current unit and lifecycle of the slot owner match. Test a dialog remount while the token refresh is pending.
- S1-R3-F3 (medium): accepted. Run `beforeSend` only in the refresh-succeeded branch, right before the resend. A refused refresh keeps its old path (`onAuthFail()`, the session clear). Test a refused refresh while the unit identity changed.
