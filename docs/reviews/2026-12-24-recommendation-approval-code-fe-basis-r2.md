# CODE review r2 — Recommendation approval, track fe-basis

- Reviewed commit: 9556746d2f (delta 81fe21aaf5..9556746d2f, branch feature/recommendation-approval-v3-fe-basis)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 2 parallel slices, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_29c75311595e
- Verdict: REVISE (S1: 3 medium, 3 low; S2: 1 medium, 1 low). Round 1: 12 fixed, 6 partly fixed, 0 not fixed
- Round: 2
- Review checkout: detached scratch checkout at 9556746d2f; `git status --short` empty before and after

## Slice S1

Verdict: REVISE
Summary: [Certain] Delta masih dapat menampilkan pratinjau persetujuan dan riwayat Priority yang usang. Perubahan guard juga dapat mengirim perintah yang masih antre setelah identitas unit berubah.

Findings:

- id: S1-R2-F1
  severity: medium
  rule: FD05
  path: apps/web/src/features/forecast/recommendation/use.recommendation.ts:90
  evidence: Invalidasi Priority kini memakai prefix terbatas yang melewatkan `forecast-rm/history`. Kueri tersebut membaca peristiwa `PRIORITY_UPDATED` sebagaimana ditetapkan di `api.md:219` dan `ui.md:143`. Riwayat yang sudah dimuat dapat melewatkan perubahan Priority hingga cache diperbarui.
  fix: Invalidasi prefix riwayat WO Forecast RM setelah Priority berhasil disimpan. Uji dengan observer aktif pada kueri riwayat.
- id: S1-R2-F2
  severity: medium
  rule: FD05
  path: apps/web/src/features/forecast/recommendation/recommendation.queries.ts:60
  evidence: Jika permintaan pratinjau pertama sudah membaca data dan responsnya masih tertunda saat approve tersimpan, invalidasi dapat memakai ulang respons lama itu. TanStack Query 5.104.0 `query.ts:594–608` memakai ulang permintaan yang sedang berjalan ketika cache belum memiliki data. `refresh()` di `use.recommendation-approval.ts:21` memiliki celah yang sama.
  fix: Batalkan permintaan pratinjau yang dimulai sebelum commit dan pastikan hasilnya tidak mengisi cache. Mulai pembacaan baru untuk pratinjau aktif. Uji commit saat respons pertama masih tertunda.
- id: S1-R2-F3
  severity: medium
  rule: FS12
  path: apps/web/src/hooks/use-command-outcome.ts:178
  evidence: Pengecualian identitas berlaku untuk fase `sending`, yang juga mencakup antrean offline (`use-command-attempt-slot.ts:22`). Jika pilihan berubah A → B → A selagi offline, slot bertahan dan pemeriksaan di `use-command-outcome.ts:111` meloloskan perintah lama saat koneksi pulih. Guard sesi yang sama juga dipakai sebelum pengiriman ulang otomatis setelah 401 (`api.ts:311–315`), sehingga perubahan unit selama refresh token tidak menghentikan pengiriman itu.
  fix: Bedakan antrean dari permintaan yang sudah dikirim. Terapkan pemeriksaan identitas penuh sebelum setiap pengiriman, termasuk setelah refresh token. Gunakan pemeriksaan sesi saat menerima respons.
- id: S1-R2-F4
  severity: low
  rule: FS06
  path: apps/web/src/features/forecast/recommendation/recommendation.errors.ts:111
  evidence: `api.md:267,271` mendokumentasikan `VALIDATION_ERROR` dan `NOT_FOUND`. Validasi umum dan proyeksi yang tidak ditemukan masih jatuh ke fallback pesan server. Tes di `recommendation.errors.test.ts:82` mengharapkan teks mentah `server NOT_FOUND`.
  fix: Tambahkan pesan lokal untuk kedua kode. Pertahankan pesan khusus lintas bulan dan fallback untuk kode di luar daftar sesuai disposisi.
- id: S1-R2-F5
  severity: low
  rule: FQ08
  path: apps/web/src/test/forecast/recommendation/signed-command-cases.tsx:170
  evidence: Tes yang menyebut perubahan sesi sebelum respons menunggu `submit()` selesai pada baris 173. Tes hanya memeriksa callback guard setelah respons sukses diproses.
  fix: Tahan respons, ubah sesi, lalu selesaikan respons. Verifikasi bahwa hook tidak meneruskan hasil atau menjalankan invalidasi.
- id: S1-R2-F6
  severity: low
  rule: FQ08
  path: apps/web/src/test/purchase/po/recommendation-approval/use.recommendation-approval.test.tsx:47
  evidence: Kasus `RECOMMENDATION_NOT_EMPTY` memakai entri `SIGNED` dari baris 28. Kontrak pada `flow.md:295–303` menghasilkan kode tersebut untuk satu entri `EMPTY` yang kini memiliki WO dengan kuantitas di atas nol.
  fix: Gunakan entri `EMPTY` untuk kasus penolakan setelah replay. Pertahankan pemeriksaan bahwa `acknowledge()` melepas slot.

Round 1 status:

S1-R1-F1 — partly fixed. `recommendation.errors.ts:72–111` memetakan `RM_PERIOD_FINALIZED` dan menangani 5xx tak dikenal. Dua kode terdokumentasi masih memakai fallback.  
S1-R1-F2 — partly fixed. `staleTime: 0`, `refresh()`, dan invalidasi prefix sudah ada. Pembacaan pertama yang masih berjalan dapat dipakai ulang.  
S1-R1-F3 — fixed. `use.recommendation.ts:127–132` menambahkan `RECOMMENDATION_NOT_EMPTY`. Tes membuktikan slot dilepas setelah penolakan diakui, dengan kekurangan fixture pada S1-R2-F6.  
S1-R1-F4 — partly fixed. `signed-command-cases.tsx:146–167` memeriksa bahwa perubahan lifecycle saat menunggu respons tetap diikuti invalidasi. Pemeriksaan sebelum pengiriman memiliki celah pada S1-R2-F3.  
S1-R1-F5 — partly fixed. `use.recommendation.ts:63–76` mempersempit invalidasi RM, Prodev, Discontinue, dan PO. Prefix riwayat WO Forecast RM terlewat.  
S1-R1-F6 — fixed. `use.recommendation.ts:143–149` mengembalikan `null` saat dialog tertutup dan menyediakan key baru pada render pembukaan.  
S1-R1-F7 — fixed. `signed-command-cases.tsx:118–128` memeriksa hasil `replayed: true`. Tes approve pada baris 79–92 memeriksa tautan Draft PO dari hasil replay.  
S1-R1-F8 — fixed. `recommendation.queries.test.ts:74–89` memasang observer aktif dan memeriksa panggilan kedua ke `queryFn`.  
S1-R1-F9 — fixed. `use.recommendation.ts:171` mengekspor `useActionRecommendationCommand`, dan hook approve sudah memakainya.  
S1-R1-F10 — fixed. Kedua file tes Purchase memakai alias `@/test/forecast/recommendation/`.

Coverage: Review statis delta S1 untuk `9556746d2f`. Saya memeriksa sepuluh temuan putaran 1, pemetaan error, pratinjau, cakupan invalidasi termasuk AC53, guard pengiriman dan respons, serta perubahan tes terkait.

Limitations: Identitas commit mengacu pada artefak yang diberikan. Git, tes, dan gate tidak dijalankan. Integrasi dialog berada di luar delta ini.

## Slice S2

Verdict: REVISE
Summary: [Certain] Impor supplier dan fragrance kini menyegarkan Recommendation saat wizard menerima status akhir. Jika pengguna meninggalkan wizard sebelum status itu diterima, batch yang sudah tersimpan masih dapat membuat data persetujuan tampil usang.

Findings:

- id: S2-R2-F1
  severity: medium
  rule: FD05
  path: apps/web/src/features/suppliers/import/use.import.ts:53
  evidence: Invalidasi hanya berjalan dalam efek hook status. Hook itu hanya dipasang di wizard, yang mengizinkan pengguna menekan Kembali selama impor (`suppliers/import/components/index.tsx:29`, `:105`). Jika batch pertama memindahkan WO dan job gagal setelah pengguna keluar, status `failed` tidak diterima. Cache masih dapat menampilkan WO di unit asal. Impor fragrance memakai pola yang sama (`suppliers/fragrance/import/use.import.ts:53`).
  fix: Pantau job yang sudah diterima dari komponen yang tetap terpasang saat pengguna berpindah halaman. Invalidasi sekali per job pada `completed` atau `failed`. Uji perpindahan halaman sebelum job berakhir.

- id: S2-R2-F2
  severity: low
  rule: FQ01
  path: apps/web/src/test/qc/qc.render.tsx:29
  evidence: `invalidatedFilters` hanya membandingkan argumen pertama. Opsi panggilan kedua seperti `cancelRefetch` dapat berubah tanpa membuat tes gagal. Tes `add-to-draft` pada `apps/web/src/test/purchase/po/candidates/use.candidates.test.tsx:204` juga hanya memeriksa refetch Recommendation, sehingga tetap lulus jika invalidasi daftar PO hilang dari writer yang diubah.
  fix: Bandingkan seluruh `invalidateQueries.mock.calls` pada `QueryClient` baru. Pertahankan asersi refetch sebagai bukti tambahan.

Round 1 status:

- S2-R1-F1 — partly fixed. Kedua hook menginvalidasi pada `completed` dan `failed` selama wizard terpasang. Tes mencakup kedua status di `use.supplier-recommendation.test.tsx:107`. Skenario keluar dari wizard masih terbuka.
- S2-R1-F2 — fixed. `use.po-command.ts:47` mempertahankan `refetchType: "none"` untuk Kandidat WO. Tes memeriksa daftar lengkap dan memastikan Kandidat WO hanya ditandai usang (`use.po-command.test.tsx:73`, `:89`).
- S2-R1-F3 — fixed. `use.sign-off.ts:35` memanggil helper Recommendation hanya saat sukses. Tes `SIGN_OFF_NO_WORK_ORDER` memeriksa dua invalidasi lama (`use.sign-off.test.tsx:179`).
- S2-R1-F4 — fixed. `use.incoming.ts:36` memulihkan Kandidat WO ke `INCOMING_PURCHASE_KEYS`. Receipt, count, correction, dan decision mempertahankan panggilan `{ queryKey }` untuk daftar lama.
- S2-R1-F5 — fixed. Koreksi melepas refresh Recommendation dari hasil yang ditunggu (`use.incoming.ts:327`). Tes membiarkan refresh tertunda dan memeriksa bahwa koreksi selesai (`use.incoming.test.tsx:213`).
- S2-R1-F6 — partly fixed. Tes lifecycle PO membandingkan seluruh panggilan pada klien baru (`use.po-recommendation-reads.test.tsx:110`, `:125`). Tes QC kini membandingkan filter, tetapi mengabaikan argumen kedua. Bukti per writer Kandidat WO juga belum lengkap.
- S2-R1-F7 — fixed. Observer `draftPos` memakai key produksi dan ikut diperiksa saat refetch (`recommendation-reads.ts:83`, `:101`).
- S2-R1-F8 — fixed. Skenario `REPLACE` berawal dari unit `APPROVED` tanpa blocker, lalu tetap `APPROVED` dengan `PO_OPEN_QTY` (`use.po-reject-followup.test.tsx:114`, `:136`).

Coverage: Delta S2 pada `9556746d2f`, termasuk helper, invalidasi pratinjau Setujui, writer yang terdampak, arah impor, dan tes terkait. Skema pencarian Prodev berada di T18 dan tidak berubah dalam delta ini.

Limitations: Review statis berdasarkan delta yang disediakan. SHA dan hasil runtime tidak diverifikasi secara independen. Git, tes, dan gate tidak dijalankan.

## Dispositions (orchestrator, ARC)

All findings are accepted. The fix owner is the fe-basis track. Lows are fixed too.

- S1-R2-F1 (medium): accepted. After a Priority save, invalidate the Forecast RM WO history prefix too (it reads `PRIORITY_UPDATED`, api.md:219). Test with an active history observer.
- S1-R2-F2 (medium): accepted. After a commit, cancel an in-flight preview request that started before the commit, so its result never fills the cache, then start a new read for an active preview (for example `cancelQueries` then `refetchQueries`, or `resetQueries`). `refresh()` uses the same path. Test: the commit lands while the first preview response is pending; the cache ends with the second response.
- S1-R2-F3 (medium): accepted. Separate a queued (offline) attempt from a sent request. Run the full unit and lifecycle identity check before every send, also before the automatic resend after a 401 refresh. Keep the session-only check for the response of a request that was really sent (S1-R1-F4). Tests: A → B → A while offline does not send the old command; a unit change during the token refresh stops the resend.
- S2-R2-F1 (medium): accepted with this direction. A job watcher outside the wizard is out of proportion. Instead, the Recommendation reads (unit list, unit detail, summary, Draft PO links, Setujui preview) use `staleTime: 0`, so every mount and window focus reads fresh data. Then a user who leaves the import wizard before the job ends sees current data when the Recommendation screen opens. Keep the wizard refresh on `completed` and `failed`. Test the query options of these reads.
- S1-R2-F4 (low): accepted. Local messages for `VALIDATION_ERROR` and `NOT_FOUND` (api.md:267,271).
- S1-R2-F5 (low): accepted. Hold the response, change the session, then resolve; assert no result and no invalidation.
- S1-R2-F6 (low): accepted. Use an `EMPTY` entry for the `RECOMMENDATION_NOT_EMPTY` case.
- S2-R2-F2 (low): accepted. Compare all `invalidateQueries.mock.calls` arguments (both arguments) in the QC helper and in the add-to-draft test.
