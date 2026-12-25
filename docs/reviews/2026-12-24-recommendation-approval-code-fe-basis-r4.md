# CODE review r4 — Recommendation approval, track fe-basis

- Reviewed commit: 53f9c3d4df (delta bc28e02079..53f9c3d4df, branch feature/recommendation-approval-v3-fe-basis)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice (the whole delta), delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_29c75311595e
- Verdict: REVISE (2 medium, 1 low). Round 3: 4 fixed, 1 partly fixed
- Round: 4
- Review checkout: detached scratch checkout at 53f9c3d4df; `git status --short` empty before and after

## Slice R4

Verdict: REVISE
Summary: [Certain] Delta memperbaiki pembacaan ulang Recommendation dan jalur logout saat refresh ditolak. Guard pengiriman ulang masih memiliki celah saat dialog dilepas, dan penolakan dari guard baru dapat menghapus kunci idempotensi untuk transaksi yang hasilnya belum diketahui.

Findings:
- id: R4-F1
  severity: medium
  rule: FS12
  path: apps/web/src/hooks/use-command-outcome.ts:89
  evidence: `mountedRef` baru berubah menjadi `false` saat cleanup `useEffect`. Jika React sudah mengganti dialog A dengan dialog B dan refresh selesai sebelum cleanup pasif A, guard di baris 100 masih melihat A sebagai terpasang, membaca identitas A dari ref lama, dan mengizinkan pengiriman ulang A. Slot memang masih memegang percobaan A pada saat itu.
  fix: Catat pergantian pemilik slot pada fase commit. Periksa pemilik aktif serta identitas unit dan lifecycle sebelum pengiriman ulang.
- id: R4-F2
  severity: medium
  rule: FS10, FS12
  path: apps/web/src/hooks/use-command-outcome.ts:295
  evidence: Pengiriman pertama pembuatan shipment dapat tersimpan meski responsnya hilang. Jika pengguna memilih “Kirim Ulang”, menerima 401, lalu form dilepas selama refresh, guard baru menolak pengiriman ulang walau sesi dan target tetap sama. Cabang ini melepas slot dan mereset kunci. Form yang dibuka kembali dapat mengirim perintah dengan kunci baru ketika hasil pengiriman pertama masih belum diketahui. `apps/web/src/features/purchase/tracking/components/tracking-shipment-sheet.tsx:44` menunjukkan jalur yang mengganti form dengan tampilan galat sementara slot halaman tetap tersedia.
  fix: Bedakan penolakan pengiriman ulang karena form dilepas dari perubahan sesi. Jika sesi dan target tetap sama, kembalikan slot ke `uncertain` dengan payload dan kunci yang sama agar form berikutnya dapat melanjutkan.
- id: R4-F3
  severity: low
  rule: "-"
  path: apps/web/src/lib/api.ts:319
  evidence: Setelah refresh berhasil, `assertCurrent()` lalu `assertCurrent(true)` memanggil pemeriksaan identitas dan sesi dua kali. Versi sebelumnya memanggilnya sekali pada titik itu. Selisih ini juga berlaku untuk guard tanpa `beforeSend`, seperti guard baca Tracking di `apps/web/src/features/purchase/tracking/tracking.service.ts:74`. Tidak ditemukan perubahan hasil permintaan pada pemanggil tersebut.
  fix: Gunakan satu panggilan `assertCurrent(refreshed)` sebelum cabang pengiriman ulang. Tambahkan asersi jumlah panggilan guard tanpa `beforeSend`.

Round 1 status:
- S1-R3-F1 — fixed. Ketiga hook meneruskan opsi factory dan mempertahankan `skipToken`. Tes pembukaan ulang dan fokus memakai `MakeQueryClient` di `apps/web/src/test/forecast/recommendation/use.recommendation.test.tsx:141`.
- S1-R3-F2 — partly fixed. Slot menyimpan `left`, dan tes pergantian dialog mencakup penolakan setelah cleanup. Guard masih dapat membaca pemilik lama sebelum cleanup pasif berjalan. Lihat R4-F1 dan `apps/web/src/test/forecast/recommendation/signed-command-cases.tsx:284`.
- S1-R3-F3 — fixed. `beforeSend` hanya diperiksa setelah refresh berhasil. Tes refresh 401 memeriksa bahwa `onAuthFail()` tetap dipanggil di `apps/web/src/test/lib/api.outcome.test.ts:95`.
- S2-R3-F1 — fixed. Hook unit, Draft PO, dan riwayat mempertahankan `staleTime: 0` dari factory. Tes membuka kembali setiap hook dengan cache terisi di `apps/web/src/test/forecast/recommendation/use.recommendation.test.tsx:143`.
- S2-R3-F2 — fixed. Semua kueri Recommendation dan pratinjau Setujui mengaktifkan `refetchOnWindowFocus`. Tes mencakup kedua kelompok kueri aktif di `apps/web/src/test/forecast/recommendation/use.recommendation.test.tsx:153` dan `apps/web/src/test/purchase/po/recommendation-approval/use.recommendation-approval.test.tsx:147`.

Coverage: Seluruh delta ronde 4 untuk `53f9c3d4df`, kelima temuan ronde 3, dan regresi terkait cache, slot percobaan, serta refresh 401 dengan dan tanpa `beforeSend`.

Limitations: Review statis berdasarkan delta yang diberikan. SHA tidak diverifikasi secara independen. Git, tes, dan gate tidak dijalankan.

## Dispositions (orchestrator, ARC)

All findings are accepted. R4-F2 shows that the r3 guard changed the shared outcome hook for every caller; the fix also narrows it.

- R4-F2 (medium): accepted. The owner and mounted guard before a resend is opt-in: only the Recommendation signed commands pass it. Every other caller of `useCommandOutcome` (for example the shipment creation of Tracking) behaves exactly as at a419ff4fc8; add a regression test for one non-opt-in caller. A resend that the guard refuses only because the form unmounted, while the session and target stay the same, keeps the slot `uncertain` with the same payload and key, so the next form continues the same attempt.
- R4-F1 (medium): accepted. Record the slot owner change in the commit phase (for example `useLayoutEffect` or a ref set during commit), and check the active owner plus the current unit and lifecycle before a resend. Test the replacement of dialog A by dialog B with the refresh ending before the passive cleanup of A.
- R4-F3 (low): accepted. One `assertCurrent(refreshed)` call before the resend branch; assert the guard call count of a caller without `beforeSend`.
